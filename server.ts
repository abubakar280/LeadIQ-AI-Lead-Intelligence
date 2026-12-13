import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { parseAndValidateCustomerCsv, serializeCustomersToCsv } from './src/ml/csvUtils';
import {
  DEFAULT_SETTINGS,
  explainCustomerPrediction,
  runDisengagementSimulation,
  scoreSingleCustomer,
} from './src/ml/mlEngine';
import { validateAndCleanDataset } from './src/ml/cleaningAndFeatures';
import { generateSyntheticDataset } from './src/ml/datasetGenerator';
import type {
  AppSettings,
  CustomerRecord,
  EnquiryCategory,
  InteractionEvent,
  ModelType,
} from './src/ml/types';
import { leadiqDb } from './server/db';
import {
  GeminiServiceError,
  generateReactivationStrategy,
  isGeminiConfigured,
} from './server/geminiService';

async function startServer() {
  // Initialize SQLite & ensure >= 5,000 customer dataset + trained ML models are ready
  leadiqDb.initializeIfEmpty();

  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '25mb' }));

  // 1. Health Check
  app.get('/api/health', (_req, res) => {
    const bundle = leadiqDb.getBundle();
    res.json({
      status: 'ok',
      service: 'LeadIQ Intelligence Engine',
      timestamp: new Date().toISOString(),
      geminiConfigured: isGeminiConfigured(),
      datasetRecords: bundle.qualityStats.totalRecords,
      modelsTrainedAt: bundle.evaluation.trainedAt,
    });
  });

  // 2. Dashboard Analytics (dynamic, filtered by category and date range)
  app.get('/api/dashboard', (req, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category : 'ALL';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : '';
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : '';

    let customers = leadiqDb.getAllEnrichedCustomers();
    if (category && category !== 'ALL') {
      customers = customers.filter((c) => c.enquiry_category === category);
    }
    if (startDate) {
      customers = customers.filter((c) => c.enquiry_date >= startDate);
    }
    if (endDate) {
      customers = customers.filter((c) => c.enquiry_date <= endDate);
    }

    const settings = leadiqDb.getSettings();
    const total = customers.length;
    let hotLeads = 0;
    let warmLeads = 0;
    let coldLeads = 0;
    let dormantOrDisengaged = 0;
    let predictedConversions = 0;
    let actualConversions = 0;

    const probBins = [
      { label: '0–20%', min: 0, max: 20, count: 0 },
      { label: '21–40%', min: 20.001, max: 40, count: 0 },
      { label: '41–60%', min: 40.001, max: 60, count: 0 },
      { label: '61–80%', min: 60.001, max: 80, count: 0 },
      { label: '81–100%', min: 80.001, max: 100, count: 0 },
    ];

    const categoryMap = new Map<
      EnquiryCategory,
      { category: EnquiryCategory; total: number; hot: number; actualConversions: number; predictedConversions: number }
    >();
    const categories: EnquiryCategory[] = [
      'Product enquiry',
      'Service enquiry',
      'Pricing enquiry',
      'Consultation',
      'General enquiry',
    ];
    for (const cat of categories) {
      categoryMap.set(cat, { category: cat, total: 0, hot: 0, actualConversions: 0, predictedConversions: 0 });
    }

    const activityCounts = {
      ACTIVE: 0,
      AT_RISK: 0,
      DORMANT: 0,
      DISENGAGED: 0,
      INCOMPLETE_HISTORY: 0,
      UNKNOWN: 0,
    };

    let phoneCallsTotal = 0;
    let whatsappTotal = 0;
    let emailTotal = 0;
    let websiteTotal = 0;

    // Trend buckets
    const monthlyMap = new Map<string, { period: string; sumEng: number; count: number; conversions: number }>();
    const weeklyMap = new Map<string, { period: string; sumEng: number; count: number; conversions: number }>();
    const dailyMap = new Map<string, { period: string; sumEng: number; count: number; conversions: number }>();

    for (const c of customers) {
      const prob = settings.useCalibratedProbabilities
        ? c.calibrated_probability
        : c.raw_probability;

      if (c.lead_priority === 'HOT') hotLeads++;
      else if (c.lead_priority === 'WARM') warmLeads++;
      else coldLeads++;

      if (c.customer_activity_status === 'DORMANT' || c.customer_activity_status === 'DISENGAGED') {
        dormantOrDisengaged++;
      }
      if (c.predicted_class === 1) predictedConversions++;
      if (c.conversion_status === 1) actualConversions++;

      for (const bin of probBins) {
        if (prob >= bin.min && prob <= bin.max) {
          bin.count++;
          break;
        }
      }

      const catEntry = categoryMap.get(c.enquiry_category);
      if (catEntry) {
        catEntry.total++;
        if (c.lead_priority === 'HOT') catEntry.hot++;
        if (c.conversion_status === 1) catEntry.actualConversions++;
        if (c.predicted_class === 1) catEntry.predictedConversions++;
      }

      activityCounts[c.customer_activity_status] =
        (activityCounts[c.customer_activity_status] ?? 0) + 1;

      phoneCallsTotal += c.total_calls ?? 0;
      whatsappTotal += (c.total_messages_sent ?? 0) + (c.total_messages_replied ?? 0);
      emailTotal += (c.email_open_count ?? 0) + (c.email_click_count ?? 0);
      websiteTotal += c.website_visits ?? 0;

      const eng = c.engagement_score ?? 0;
      const dStr = c.last_interaction_date || c.enquiry_date;
      const monthKey = dStr.slice(0, 7);
      const mBucket = monthlyMap.get(monthKey) ?? { period: monthKey, sumEng: 0, count: 0, conversions: 0 };
      mBucket.sumEng += eng;
      mBucket.count++;
      mBucket.conversions += c.conversion_status;
      monthlyMap.set(monthKey, mBucket);

      // Weekly bucket (YYYY-Www approx by 7-day blocks)
      const ms = Date.parse(`${dStr}T00:00:00Z`);
      if (!Number.isNaN(ms)) {
        const weekStart = new Date(ms - ((new Date(ms).getUTCDay() + 6) % 7) * 86400000)
          .toISOString()
          .slice(0, 10);
        const wBucket = weeklyMap.get(weekStart) ?? { period: weekStart, sumEng: 0, count: 0, conversions: 0 };
        wBucket.sumEng += eng;
        wBucket.count++;
        wBucket.conversions += c.conversion_status;
        weeklyMap.set(weekStart, wBucket);

        const dBucket = dailyMap.get(dStr) ?? { period: dStr, sumEng: 0, count: 0, conversions: 0 };
        dBucket.sumEng += eng;
        dBucket.count++;
        dBucket.conversions += c.conversion_status;
        dailyMap.set(dStr, dBucket);
      }
    }

    const toSeries = (m: Map<string, { period: string; sumEng: number; count: number; conversions: number }>, limit: number) =>
      Array.from(m.values())
        .sort((a, b) => a.period.localeCompare(b.period))
        .slice(-limit)
        .map((b) => ({
          period: b.period,
          avgEngagement: Number((b.sumEng / Math.max(1, b.count)).toFixed(1)),
          interactions: b.count,
          conversions: b.conversions,
        }));

    const bundle = leadiqDb.getBundle();

    res.json({
      kpis: {
        totalCustomers: total,
        hotLeads,
        warmLeads,
        coldLeads,
        dormantCustomers: dormantOrDisengaged,
        predictedConversions,
        actualConversions,
        overallConversionRate: total > 0 ? Number(((actualConversions / total) * 100).toFixed(1)) : 0,
      },
      priorityDistribution: [
        { name: 'Hot', count: hotLeads, color: '#16A34A' },
        { name: 'Warm', count: warmLeads, color: '#F59E0B' },
        { name: 'Cold', count: coldLeads, color: '#DC2626' },
      ],
      conversionAnalysis: [
        { name: 'Actual Conversions', count: actualConversions },
        { name: 'Predicted Conversions', count: predictedConversions },
        { name: 'Non-Converted', count: total - actualConversions },
      ],
      engagementTrends: {
        daily: toSeries(dailyMap, 21),
        weekly: toSeries(weeklyMap, 16),
        monthly: toSeries(monthlyMap, 12),
      },
      probabilityDistribution: probBins.map((b) => ({ range: b.label, count: b.count })),
      categoryAnalysis: Array.from(categoryMap.values()),
      dormantAnalysis: [
        { status: 'Active', count: activityCounts.ACTIVE, key: 'ACTIVE' },
        { status: 'At Risk', count: activityCounts.AT_RISK, key: 'AT_RISK' },
        { status: 'Dormant', count: activityCounts.DORMANT, key: 'DORMANT' },
        { status: 'Disengaged', count: activityCounts.DISENGAGED, key: 'DISENGAGED' },
        {
          status: 'Incomplete / Unknown',
          count: activityCounts.INCOMPLETE_HISTORY + activityCounts.UNKNOWN,
          key: 'INCOMPLETE_HISTORY',
        },
      ],
      interactionChannels: [
        { channel: 'Phone Calls', count: phoneCallsTotal },
        { channel: 'WhatsApp', count: whatsappTotal },
        { channel: 'Email', count: emailTotal },
        { channel: 'Website Enquiries', count: websiteTotal },
      ],
      modelSummary: {
        preferredModel: settings.preferredModel,
        trainedAt: bundle.evaluation.trainedAt,
        rfAuc: bundle.evaluation.randomForest.rocAuc,
        lrAuc: bundle.evaluation.logisticRegression.rocAuc,
      },
    });
  });

  // 3. Paginated Customers
  app.get('/api/customers', (req, res) => {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 25;
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const priority = typeof req.query.priority === 'string' ? req.query.priority : 'ALL';
    const category = typeof req.query.category === 'string' ? req.query.category : 'ALL';
    const activityStatus = typeof req.query.activityStatus === 'string' ? req.query.activityStatus : 'ALL';
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'calibrated_probability';
    const sortDir = req.query.sortDir === 'asc' ? 'asc' : 'desc';

    const result = leadiqDb.queryCustomers({
      page,
      limit,
      search,
      priority,
      category,
      activityStatus,
      sortBy,
      sortDir,
    });
    res.json(result);
  });

  // 4. Individual Customer Profile + Interactions + Explanations + Reactivation Logs
  app.get('/api/customers/:id', (req, res) => {
    const customer = leadiqDb.getCustomerById(req.params.id);
    if (!customer) {
      res.status(404).json({ error: `Customer ${req.params.id} not found.` });
      return;
    }
    const interactions = leadiqDb.getCustomerInteractions(customer.customer_id);
    const bundle = leadiqDb.getBundle();
    const settings = leadiqDb.getSettings();
    const modelParam = req.query.model === 'logistic_regression'
      ? 'logistic_regression'
      : req.query.model === 'random_forest'
        ? 'random_forest'
        : settings.preferredModel;

    const explanation = explainCustomerPrediction(
      customer,
      interactions,
      bundle,
      modelParam,
      settings
    );
    const reactivationLogs = leadiqDb.getReactivationLogs(customer.customer_id);

    res.json({
      customer,
      interactions,
      explanation,
      reactivationLogs,
    });
  });

  // 5. Standalone Prediction Endpoint (What-if or Direct Scoring)
  app.post('/api/predict', (req, res) => {
    const body = req.body as Partial<CustomerRecord> & { model?: ModelType };
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ error: 'Request body must be a JSON object of customer features.' });
      return;
    }

    const toNumOrNull = (val: unknown, min = 0, max = 100000): number | null => {
      if (val === null || val === undefined || val === '') return null;
      if (typeof val !== 'number' && typeof val !== 'string') return null;
      const n = Number(val);
      if (!Number.isFinite(n)) return null;
      return Math.max(min, Math.min(max, n));
    };

    const toIsoDateOrNull = (val: unknown): string | null => {
      if (typeof val !== 'string') return null;
      const trimmed = val.trim().slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) && !Number.isNaN(Date.parse(trimmed))
        ? trimmed
        : null;
    };

    const validCats: EnquiryCategory[] = [
      'Product enquiry',
      'Service enquiry',
      'Pricing enquiry',
      'Consultation',
      'General enquiry',
    ];
    const cat: EnquiryCategory = validCats.includes(body.enquiry_category as EnquiryCategory)
      ? (body.enquiry_category as EnquiryCategory)
      : 'Product enquiry';

    const syntheticInput: CustomerRecord = {
      customer_id: typeof body.customer_id === 'string' && body.customer_id.trim() ? body.customer_id.trim().slice(0, 64) : 'ADHOC-PRED',
      customer_name: typeof body.customer_name === 'string' && body.customer_name.trim() ? body.customer_name.trim().slice(0, 120) : 'Prospect',
      email: typeof body.email === 'string' ? body.email.trim().slice(0, 160) : 'prospect@example.com',
      phone: typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : 'N/A',
      enquiry_category: cat,
      enquiry_date: toIsoDateOrNull(body.enquiry_date) ?? '2026-11-20',
      total_calls: toNumOrNull(body.total_calls),
      average_call_duration: toNumOrNull(body.average_call_duration),
      total_messages_sent: toNumOrNull(body.total_messages_sent),
      total_messages_replied: toNumOrNull(body.total_messages_replied),
      email_open_count: toNumOrNull(body.email_open_count),
      email_click_count: toNumOrNull(body.email_click_count),
      average_response_time_minutes: toNumOrNull(body.average_response_time_minutes),
      follow_up_count: toNumOrNull(body.follow_up_count),
      successful_follow_ups: toNumOrNull(body.successful_follow_ups),
      website_visits: toNumOrNull(body.website_visits),
      product_interest_level: toNumOrNull(body.product_interest_level, 0, 10),
      last_interaction_date: toIsoDateOrNull(body.last_interaction_date),
      days_since_last_interaction: toNumOrNull(body.days_since_last_interaction),
      engagement_score: null,
      customer_activity_status: 'UNKNOWN',
      conversion_status: 0,
      is_synthetic: false,
    };

    const settings = leadiqDb.getSettings();
    const chosenModel: ModelType =
      body.model === 'logistic_regression' || body.model === 'random_forest'
        ? body.model
        : settings.preferredModel;

    const tempSettings: AppSettings = { ...settings, preferredModel: chosenModel };
    const bundle = leadiqDb.getBundle();
    const scored = scoreSingleCustomer(syntheticInput, [], bundle, tempSettings);
    const explanation = explainCustomerPrediction(syntheticInput, [], bundle, chosenModel, tempSettings);

    res.json({
      prediction: scored,
      explanation,
    });
  });

  // 6. Add Customer Interaction & Recalculate Features + ML Prediction
  app.post('/api/customers/:id/interactions', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const allowedChannels = ['phone', 'whatsapp', 'email', 'website'];
    const allowedDirections = ['inbound', 'outbound'];
    const allowedOutcomes = ['completed', 'replied', 'opened', 'clicked', 'missed', 'unanswered', 'visited'];

    const channel = String(body.channel || '');
    const direction = String(body.direction || 'outbound');
    const outcome = String(body.outcome || '');

    if (!allowedChannels.includes(channel)) {
      res.status(400).json({ error: `Invalid channel. Allowed: ${allowedChannels.join(', ')}` });
      return;
    }
    if (!allowedDirections.includes(direction)) {
      res.status(400).json({ error: `Invalid direction. Allowed: ${allowedDirections.join(', ')}` });
      return;
    }
    if (!allowedOutcomes.includes(outcome)) {
      res.status(400).json({ error: `Invalid outcome. Allowed: ${allowedOutcomes.join(', ')}` });
      return;
    }

    const result = leadiqDb.addInteractionAndRecalculate(req.params.id, {
      channel: channel as InteractionEvent['channel'],
      direction: direction as InteractionEvent['direction'],
      outcome: outcome as InteractionEvent['outcome'],
      duration_minutes: Number(body.duration_minutes) || 0,
      response_time_minutes:
        body.response_time_minutes !== null && body.response_time_minutes !== undefined && body.response_time_minutes !== ''
          ? Number(body.response_time_minutes)
          : null,
      notes: typeof body.notes === 'string' ? body.notes.slice(0, 500) : '',
      followUpSuccessful: Boolean(body.followUpSuccessful),
    });

    if (!result) {
      res.status(404).json({ error: `Customer ${req.params.id} not found.` });
      return;
    }

    const interactions = leadiqDb.getCustomerInteractions(req.params.id);
    const settings = leadiqDb.getSettings();
    const explanation = explainCustomerPrediction(
      result.customer,
      interactions,
      leadiqDb.getBundle(),
      settings.preferredModel,
      settings
    );

    res.status(201).json({
      customer: result.customer,
      interaction: result.interaction,
      explanation,
    });
  });

  // 7. Recalculate Single Customer Prediction
  app.post('/api/customers/:id/recalculate', (req, res) => {
    const updated = leadiqDb.recalculateSingleCustomer(req.params.id);
    if (!updated) {
      res.status(404).json({ error: `Customer ${req.params.id} not found.` });
      return;
    }
    res.json({ customer: updated });
  });

  // 8. Model Evaluation Metrics
  app.get('/api/models/evaluation', (_req, res) => {
    const bundle = leadiqDb.getBundle();
    const settings = leadiqDb.getSettings();
    res.json({
      evaluation: bundle.evaluation,
      preferredModel: settings.preferredModel,
      useCalibratedProbabilities: settings.useCalibratedProbabilities,
    });
  });

  // 9. Train / Retrain Models
  app.post('/api/models/train', (req, res) => {
    const seed = Number(req.body?.seed) || 20261212;
    const bundle = leadiqDb.retrainOnExistingData(seed);
    res.json({
      message: 'Random Forest and Logistic Regression retrained on current dataset.',
      evaluation: bundle.evaluation,
      qualityStats: bundle.qualityStats,
    });
  });

  // 10. Dormant & Disengaged Customers
  app.get('/api/dormant-customers', (req, res) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'ALL_INACTIVE';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 25));

    const all = leadiqDb.getAllEnrichedCustomers();
    const summary = {
      ACTIVE: 0,
      AT_RISK: 0,
      DORMANT: 0,
      DISENGAGED: 0,
      INCOMPLETE_HISTORY: 0,
      UNKNOWN: 0,
    };

    for (const c of all) {
      summary[c.customer_activity_status] = (summary[c.customer_activity_status] ?? 0) + 1;
    }

    let filtered = all.filter((c) => {
      if (statusFilter === 'ALL_INACTIVE') {
        return c.customer_activity_status !== 'ACTIVE';
      }
      if (statusFilter === 'ALL') return true;
      return c.customer_activity_status === statusFilter;
    });

    if (search) {
      filtered = filtered.filter(
        (c) =>
          c.customer_id.toLowerCase().includes(search) ||
          c.customer_name.toLowerCase().includes(search) ||
          c.enquiry_category.toLowerCase().includes(search)
      );
    }

    // Sort highest prior value/interest at-risk customers near top or by inactivity
    filtered.sort((a, b) => (b.days_since_last_interaction ?? -1) - (a.days_since_last_interaction ?? -1));

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const items = filtered.slice((safePage - 1) * limit, safePage * limit).map((c) => {
      const eng = c.engineered_features;
      // Estimate historical baseline probability before inactivity decay for comparison
      const inactiveBoost = c.days_since_last_interaction && c.days_since_last_interaction > 15
        ? Math.min(35, c.days_since_last_interaction * 0.45)
        : 0;
      const previousProb = c.has_incomplete_history
        ? null
        : Number(Math.min(96, c.calibrated_probability + inactiveBoost).toFixed(1));
      const unansweredFollowUps = Math.max(0, (c.follow_up_count ?? 0) - (c.successful_follow_ups ?? 0));

      return {
        ...c,
        previous_probability: previousProb,
        unanswered_follow_ups: unansweredFollowUps,
        message_response_rate: eng ? Number((eng.message_response_rate * 100).toFixed(1)) : null,
      };
    });

    res.json({
      summary,
      items,
      total,
      page: safePage,
      limit,
      totalPages,
    });
  });

  // 11. Gemini AI Reactivation Generator
  app.post('/api/reactivation/generate', async (req, res) => {
    const body = req.body as {
      customer_id?: string;
      approach?: string;
      tone?: string;
      customGoal?: string;
    };

    if (typeof body?.customer_id !== 'string' || !body.customer_id.trim()) {
      res.status(400).json({ error: 'customer_id must be a non-empty string.' });
      return;
    }

    const cleanCustomerId = body.customer_id.trim().slice(0, 64);
    const customer = leadiqDb.getCustomerById(cleanCustomerId);
    if (!customer) {
      res.status(404).json({ error: `Customer ${cleanCustomerId} not found.` });
      return;
    }

    const recentInteractions = leadiqDb.getCustomerInteractions(customer.customer_id);
    try {
      const generated = await generateReactivationStrategy({
        customer,
        recentInteractions,
        approach: typeof body.approach === 'string' && body.approach.trim() ? body.approach.trim().slice(0, 80) : 'Friendly follow-up',
        tone: typeof body.tone === 'string' && body.tone.trim() ? body.tone.trim().slice(0, 80) : 'Consultative & Warm',
        customGoal: typeof body.customGoal === 'string' && body.customGoal.trim() ? body.customGoal.trim().slice(0, 300) : undefined,
      });
      const saved = leadiqDb.saveReactivationLog(generated);
      res.json({ strategy: saved });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unexpected error generating reactivation strategy.' });
    }
  });

  app.get('/api/reactivation/logs', (req, res) => {
    const cid = typeof req.query.customer_id === 'string' ? req.query.customer_id : undefined;
    res.json({ logs: leadiqDb.getReactivationLogs(cid) });
  });

  app.patch('/api/reactivation/:id', (req, res) => {
    const raw = req.body as Record<string, unknown>;
    const sanitizedUpdates: {
      used?: boolean;
      whatsapp_message?: string;
      email_subject?: string;
      email_body?: string;
    } = {};
    if (typeof raw?.used === 'boolean') sanitizedUpdates.used = raw.used;
    if (typeof raw?.whatsapp_message === 'string') sanitizedUpdates.whatsapp_message = raw.whatsapp_message.slice(0, 2000);
    if (typeof raw?.email_subject === 'string') sanitizedUpdates.email_subject = raw.email_subject.slice(0, 300);
    if (typeof raw?.email_body === 'string') sanitizedUpdates.email_body = raw.email_body.slice(0, 6000);

    const updated = leadiqDb.updateReactivationLog(req.params.id, sanitizedUpdates);
    if (!updated) {
      res.status(404).json({ error: 'Reactivation recommendation not found.' });
      return;
    }
    res.json({ strategy: updated });
  });

  // 12. Advanced Challenge: Dynamic Customer Disengagement Simulation
  app.post('/api/simulation/disengagement', (req, res) => {
    const customerId = typeof req.body?.customer_id === 'string' && req.body.customer_id
      ? req.body.customer_id
      : 'CUST-1024';

    const customer = leadiqDb.getCustomerById(customerId);
    if (!customer) {
      res.status(404).json({ error: `Customer ${customerId} not found.` });
      return;
    }

    const events = leadiqDb.getCustomerInteractions(customerId);
    const bundle = leadiqDb.getBundle();
    const settings = leadiqDb.getSettings();
    const report = runDisengagementSimulation(customer, events, bundle, settings);

    res.json({ simulation: report });
  });

  // 13. Dataset Management Endpoints
  app.get('/api/data/stats', (_req, res) => {
    const bundle = leadiqDb.getBundle();
    const preview = leadiqDb.queryCustomers({ page: 1, limit: 15, sortBy: 'customer_id', sortDir: 'asc' });
    res.json({
      stats: bundle.qualityStats,
      preview: preview.items,
      trainedAt: bundle.evaluation.trainedAt,
    });
  });

  app.post('/api/data/generate', (req, res) => {
    const requestedCount = Number(req.body?.count) || 5500;
    const count = Math.max(5000, Math.min(10000, requestedCount));
    const seed = Number(req.body?.seed) || Math.floor(Date.now() % 1000000);
    const result = leadiqDb.generateAndTrain(count, seed);
    const bundle = leadiqDb.getBundle();
    res.json({
      message: `Generated ${result.totalCustomers} synthetic customers and ${result.totalInteractions} interaction events, and retrained both ML models.`,
      stats: bundle.qualityStats,
      evaluation: bundle.evaluation,
    });
  });

  app.post('/api/data/clean', (_req, res) => {
    const raw = leadiqDb.getAllRawCustomers();
    const { cleaned, stats } = validateAndCleanDataset(raw);
    const intMap = leadiqDb.getAllInteractionsMap();
    const allEvents: InteractionEvent[] = [];
    for (const arr of intMap.values()) allEvents.push(...arr);
    leadiqDb.replaceDatasetAndTrain(cleaned, allEvents, 20261212);
    res.json({
      message: `Dataset cleaned (${stats.duplicateIdsRemoved} duplicates removed, ${stats.invalidNumericFixes} numeric anomalies fixed) and models retrained.`,
      stats: leadiqDb.getBundle().qualityStats,
    });
  });

  app.post('/api/data/upload', (req, res) => {
    const csvText = typeof req.body?.csvText === 'string' ? req.body.csvText : '';
    const confirmOverwrite = Boolean(req.body?.confirmOverwrite);

    if (!csvText.trim()) {
      res.status(400).json({ error: 'No CSV content provided.' });
      return;
    }

    const parsed = parseAndValidateCustomerCsv(csvText);
    if (!parsed.valid) {
      res.status(400).json({
        error: parsed.errors.join(' '),
        missingColumnNames: parsed.missingColumnNames,
        validation: parsed,
      });
      return;
    }

    const { cleaned, stats } = validateAndCleanDataset(parsed.records);

    if (!confirmOverwrite) {
      res.json({
        previewOnly: true,
        requiresConfirmation: true,
        warnings: parsed.warnings,
        stats,
        previewRows: cleaned.slice(0, 12),
      });
      return;
    }

    // Generate baseline interaction records for uploaded customers so timeline works cleanly
    const interactions: InteractionEvent[] = cleaned.map((c) => ({
      id: `EVT-${c.customer_id}-INIT`,
      customer_id: c.customer_id,
      timestamp: `${c.last_interaction_date || c.enquiry_date}T10:00:00Z`,
      channel: 'email',
      direction: 'outbound',
      outcome: (c.email_open_count ?? 0) > 0 ? 'opened' : 'unanswered',
      duration_minutes: 0,
      response_time_minutes: c.average_response_time_minutes,
      notes: 'Imported baseline interaction record from CSV upload',
    }));

    leadiqDb.replaceDatasetAndTrain(cleaned, interactions, 20261212);
    const bundle = leadiqDb.getBundle();

    res.json({
      previewOnly: false,
      message: `Imported ${cleaned.length} customer records and retrained ML models.`,
      stats: bundle.qualityStats,
      evaluation: bundle.evaluation,
    });
  });

  app.get('/api/data/export', (req, res) => {
    const priority = typeof req.query.priority === 'string' ? req.query.priority : 'ALL';
    const category = typeof req.query.category === 'string' ? req.query.category : 'ALL';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    let customers = leadiqDb.getAllEnrichedCustomers();
    if (priority && priority !== 'ALL') {
      customers = customers.filter((c) => c.lead_priority === priority);
    }
    if (category && category !== 'ALL') {
      customers = customers.filter((c) => c.enquiry_category === category);
    }
    if (search) {
      customers = customers.filter(
        (c) =>
          c.customer_id.toLowerCase().includes(search) ||
          c.customer_name.toLowerCase().includes(search) ||
          c.email.toLowerCase().includes(search)
      );
    }

    const csv = serializeCustomersToCsv(customers);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="leadiq_customers_export.csv"');
    res.send(csv);
  });

  app.get('/api/data/sample-csv', (_req, res) => {
    const { customers } = generateSyntheticDataset(5000, 999);
    const sample = serializeCustomersToCsv(customers.slice(0, 25));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="leadiq_sample_template.csv"');
    res.send(sample);
  });

  app.post('/api/data/reset', (req, res) => {
    if (!req.body?.confirmReset) {
      res.status(400).json({ error: 'Confirmation required: pass { confirmReset: true } to reset application data.' });
      return;
    }
    leadiqDb.saveSettings({ ...DEFAULT_SETTINGS });
    const result = leadiqDb.generateAndTrain(5500, 20261212);
    res.json({
      message: `Application reset to default 5,500-customer synthetic dataset and default settings.`,
      totalCustomers: result.totalCustomers,
    });
  });

  // 14. Settings
  app.get('/api/settings', (_req, res) => {
    res.json({
      settings: leadiqDb.getSettings(),
      geminiConfigured: isGeminiConfigured(),
    });
  });

  app.put('/api/settings', (req, res) => {
    const incoming = req.body as Partial<AppSettings>;
    const current = leadiqDb.getSettings();
    const updated: AppSettings = {
      preferredModel:
        incoming.preferredModel === 'logistic_regression' || incoming.preferredModel === 'random_forest'
          ? incoming.preferredModel
          : current.preferredModel,
      useCalibratedProbabilities:
        typeof incoming.useCalibratedProbabilities === 'boolean'
          ? incoming.useCalibratedProbabilities
          : current.useCalibratedProbabilities,
      hotThreshold: Math.max(50, Math.min(95, Number(incoming.hotThreshold ?? current.hotThreshold))),
      warmThreshold: Math.max(15, Math.min(70, Number(incoming.warmThreshold ?? current.warmThreshold))),
      activeMaxDays: Math.max(3, Math.min(30, Number(incoming.activeMaxDays ?? current.activeMaxDays))),
      atRiskMaxDays: Math.max(10, Math.min(60, Number(incoming.atRiskMaxDays ?? current.atRiskMaxDays))),
      dormantMaxDays: Math.max(20, Math.min(120, Number(incoming.dormantMaxDays ?? current.dormantMaxDays))),
      theme: incoming.theme === 'dark' || incoming.theme === 'light' ? incoming.theme : current.theme,
    };

    if (updated.warmThreshold >= updated.hotThreshold) {
      res.status(400).json({ error: 'Warm lead threshold must be strictly lower than Hot lead threshold.' });
      return;
    }

    leadiqDb.saveSettings(updated);
    const rescoredCount = leadiqDb.rescoreAllWithCurrentSettings();

    res.json({
      settings: updated,
      rescoredCount,
    });
  });

  // Vite / Static Frontend Serving
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distPath)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LeadIQ server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LeadIQ server:', err);
  process.exit(1);
});
