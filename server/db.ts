import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { generateSyntheticDataset } from '../src/ml/datasetGenerator';
import {
  DEFAULT_SETTINGS,
  scoreAllCustomers,
  scoreSingleCustomer,
  trainModelsPipeline,
  type TrainedBundle,
} from '../src/ml/mlEngine';
import type {
  AppSettings,
  CustomerRecord,
  EnrichedCustomer,
  InteractionEvent,
  ReactivationStrategyResult,
} from '../src/ml/types';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'leadiq.db');

export class LeadIQDatabase {
  private db: DatabaseSync;
  private cachedBundle: TrainedBundle | null = null;
  private cachedSettings: AppSettings = { ...DEFAULT_SETTINGS };

  constructor() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    this.db = new DatabaseSync(DB_PATH);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.createSchema();
  }

  private createSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS customers (
        customer_id TEXT PRIMARY KEY,
        customer_name TEXT NOT NULL,
        email TEXT NOT NULL,
        phone TEXT NOT NULL,
        enquiry_category TEXT NOT NULL,
        enquiry_date TEXT NOT NULL,
        total_calls INTEGER,
        average_call_duration REAL,
        total_messages_sent INTEGER,
        total_messages_replied INTEGER,
        email_open_count INTEGER,
        email_click_count INTEGER,
        average_response_time_minutes REAL,
        follow_up_count INTEGER,
        successful_follow_ups INTEGER,
        website_visits INTEGER,
        product_interest_level INTEGER,
        last_interaction_date TEXT,
        days_since_last_interaction INTEGER,
        engagement_score REAL,
        customer_activity_status TEXT NOT NULL,
        conversion_status INTEGER NOT NULL,
        is_synthetic INTEGER NOT NULL DEFAULT 1,
        raw_probability REAL NOT NULL DEFAULT 0,
        calibrated_probability REAL NOT NULL DEFAULT 0,
        rf_raw_probability REAL NOT NULL DEFAULT 0,
        rf_calibrated_probability REAL NOT NULL DEFAULT 0,
        lr_raw_probability REAL NOT NULL DEFAULT 0,
        lr_calibrated_probability REAL NOT NULL DEFAULT 0,
        predicted_class INTEGER NOT NULL DEFAULT 0,
        lead_priority TEXT NOT NULL DEFAULT 'COLD',
        model_used TEXT NOT NULL DEFAULT 'random_forest',
        prediction_timestamp TEXT NOT NULL,
        has_incomplete_history INTEGER NOT NULL DEFAULT 0,
        missing_fields_json TEXT NOT NULL DEFAULT '[]',
        data_quality_notes TEXT NOT NULL DEFAULT '',
        suggested_action TEXT NOT NULL DEFAULT '',
        engineered_features_json TEXT NOT NULL DEFAULT '{}'
      );

      CREATE INDEX IF NOT EXISTS idx_customers_priority ON customers(lead_priority);
      CREATE INDEX IF NOT EXISTS idx_customers_activity ON customers(customer_activity_status);
      CREATE INDEX IF NOT EXISTS idx_customers_category ON customers(enquiry_category);

      CREATE TABLE IF NOT EXISTS interactions (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        channel TEXT NOT NULL,
        direction TEXT NOT NULL,
        outcome TEXT NOT NULL,
        duration_minutes REAL NOT NULL DEFAULT 0,
        response_time_minutes REAL,
        notes TEXT NOT NULL DEFAULT ''
      );

      CREATE INDEX IF NOT EXISTS idx_interactions_customer ON interactions(customer_id);

      CREATE TABLE IF NOT EXISTS model_state (
        id TEXT PRIMARY KEY,
        bundle_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        id TEXT PRIMARY KEY,
        settings_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reactivation_logs (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL,
        approach TEXT NOT NULL,
        tone TEXT NOT NULL,
        generated_at TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        used INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_reactivation_customer ON reactivation_logs(customer_id);
    `);
  }

  initializeIfEmpty(): void {
    const settingsRow = this.db
      .prepare('SELECT settings_json FROM app_settings WHERE id = ?')
      .get('default') as { settings_json?: string } | undefined;

    if (settingsRow?.settings_json) {
      try {
        this.cachedSettings = { ...DEFAULT_SETTINGS, ...JSON.parse(settingsRow.settings_json) };
      } catch {
        this.cachedSettings = { ...DEFAULT_SETTINGS };
      }
    } else {
      this.saveSettings(DEFAULT_SETTINGS);
    }

    const countRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM customers').get() as { cnt: number };
    const modelRow = this.db
      .prepare('SELECT bundle_json FROM model_state WHERE id = ?')
      .get('active') as { bundle_json?: string } | undefined;

    if (countRow.cnt >= 5000 && modelRow?.bundle_json) {
      this.cachedBundle = JSON.parse(modelRow.bundle_json) as TrainedBundle;
      return;
    }

    this.generateAndTrain(5500, 20261212);
  }

  generateAndTrain(count: number = 5500, seed: number = 20261212): {
    totalCustomers: number;
    totalInteractions: number;
  } {
    const safeCount = Math.max(5000, Math.min(10000, count));
    const { customers, interactions } = generateSyntheticDataset(safeCount, seed);
    return this.replaceDatasetAndTrain(customers, interactions, seed);
  }

  replaceDatasetAndTrain(
    customers: CustomerRecord[],
    interactions: InteractionEvent[],
    seed: number = 20261212
  ): { totalCustomers: number; totalInteractions: number } {
    const intMap = new Map<string, InteractionEvent[]>();
    for (const ev of interactions) {
      const list = intMap.get(ev.customer_id) ?? [];
      list.push(ev);
      intMap.set(ev.customer_id, list);
    }

    const { cleanedCustomers, bundle } = trainModelsPipeline(customers, intMap, seed);
    const enriched = scoreAllCustomers(cleanedCustomers, intMap, bundle, this.cachedSettings);

    this.db.exec('BEGIN');
    try {
      this.db.exec('DELETE FROM customers; DELETE FROM interactions; DELETE FROM reactivation_logs;');
      this.insertCustomersBatch(enriched);
      this.insertInteractionsBatch(interactions);
      this.saveModelBundle(bundle);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return {
      totalCustomers: enriched.length,
      totalInteractions: interactions.length,
    };
  }

  private insertCustomersBatch(customers: EnrichedCustomer[]): void {
    const stmt = this.db.prepare(`
      INSERT INTO customers (
        customer_id, customer_name, email, phone, enquiry_category, enquiry_date,
        total_calls, average_call_duration, total_messages_sent, total_messages_replied,
        email_open_count, email_click_count, average_response_time_minutes, follow_up_count,
        successful_follow_ups, website_visits, product_interest_level, last_interaction_date,
        days_since_last_interaction, engagement_score, customer_activity_status, conversion_status,
        is_synthetic, raw_probability, calibrated_probability, rf_raw_probability,
        rf_calibrated_probability, lr_raw_probability, lr_calibrated_probability,
        predicted_class, lead_priority, model_used, prediction_timestamp,
        has_incomplete_history, missing_fields_json, data_quality_notes, suggested_action,
        engineered_features_json
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?
      )
    `);

    for (const c of customers) {
      stmt.run(
        c.customer_id,
        c.customer_name,
        c.email,
        c.phone,
        c.enquiry_category,
        c.enquiry_date,
        c.total_calls,
        c.average_call_duration,
        c.total_messages_sent,
        c.total_messages_replied,
        c.email_open_count,
        c.email_click_count,
        c.average_response_time_minutes,
        c.follow_up_count,
        c.successful_follow_ups,
        c.website_visits,
        c.product_interest_level,
        c.last_interaction_date,
        c.days_since_last_interaction,
        c.engagement_score,
        c.customer_activity_status,
        c.conversion_status,
        c.is_synthetic ? 1 : 0,
        c.raw_probability,
        c.calibrated_probability,
        c.rf_raw_probability,
        c.rf_calibrated_probability,
        c.lr_raw_probability,
        c.lr_calibrated_probability,
        c.predicted_class,
        c.lead_priority,
        c.model_used,
        c.prediction_timestamp,
        c.has_incomplete_history ? 1 : 0,
        JSON.stringify(c.missing_fields),
        c.data_quality_notes,
        c.suggested_action,
        JSON.stringify(c.engineered_features ?? {})
      );
    }
  }

  private insertInteractionsBatch(interactions: InteractionEvent[]): void {
    const stmt = this.db.prepare(`
      INSERT INTO interactions (
        id, customer_id, timestamp, channel, direction, outcome, duration_minutes, response_time_minutes, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const ev of interactions) {
      stmt.run(
        ev.id,
        ev.customer_id,
        ev.timestamp,
        ev.channel,
        ev.direction,
        ev.outcome,
        ev.duration_minutes,
        ev.response_time_minutes,
        ev.notes
      );
    }
  }

  saveModelBundle(bundle: TrainedBundle): void {
    this.cachedBundle = bundle;
    this.db
      .prepare(
        'INSERT OR REPLACE INTO model_state (id, bundle_json, updated_at) VALUES (?, ?, ?)'
      )
      .run('active', JSON.stringify(bundle), new Date().toISOString());
  }

  getBundle(): TrainedBundle {
    if (!this.cachedBundle) {
      const row = this.db
        .prepare('SELECT bundle_json FROM model_state WHERE id = ?')
        .get('active') as { bundle_json?: string } | undefined;
      if (!row?.bundle_json) {
        this.initializeIfEmpty();
      } else {
        this.cachedBundle = JSON.parse(row.bundle_json) as TrainedBundle;
      }
    }
    return this.cachedBundle!;
  }

  getSettings(): AppSettings {
    return { ...this.cachedSettings };
  }

  saveSettings(settings: AppSettings): void {
    this.cachedSettings = { ...settings };
    this.db
      .prepare('INSERT OR REPLACE INTO app_settings (id, settings_json) VALUES (?, ?)')
      .run('default', JSON.stringify(this.cachedSettings));
  }

  rescoreAllWithCurrentSettings(): number {
    const bundle = this.getBundle();
    const rawCustomers = this.getAllRawCustomers();
    const intMap = this.getAllInteractionsMap();
    const enriched = scoreAllCustomers(rawCustomers, intMap, bundle, this.cachedSettings);

    this.db.exec('BEGIN');
    try {
      const stmt = this.db.prepare(`
        UPDATE customers SET
          engagement_score = ?,
          customer_activity_status = ?,
          raw_probability = ?,
          calibrated_probability = ?,
          rf_raw_probability = ?,
          rf_calibrated_probability = ?,
          lr_raw_probability = ?,
          lr_calibrated_probability = ?,
          predicted_class = ?,
          lead_priority = ?,
          model_used = ?,
          prediction_timestamp = ?,
          has_incomplete_history = ?,
          missing_fields_json = ?,
          data_quality_notes = ?,
          suggested_action = ?,
          engineered_features_json = ?
        WHERE customer_id = ?
      `);
      for (const c of enriched) {
        stmt.run(
          c.engagement_score,
          c.customer_activity_status,
          c.raw_probability,
          c.calibrated_probability,
          c.rf_raw_probability,
          c.rf_calibrated_probability,
          c.lr_raw_probability,
          c.lr_calibrated_probability,
          c.predicted_class,
          c.lead_priority,
          c.model_used,
          c.prediction_timestamp,
          c.has_incomplete_history ? 1 : 0,
          JSON.stringify(c.missing_fields),
          c.data_quality_notes,
          c.suggested_action,
          JSON.stringify(c.engineered_features ?? {}),
          c.customer_id
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return enriched.length;
  }

  retrainOnExistingData(seed: number = 20261212): TrainedBundle {
    const rawCustomers = this.getAllRawCustomers();
    const intMap = this.getAllInteractionsMap();
    const { cleanedCustomers, bundle } = trainModelsPipeline(rawCustomers, intMap, seed);
    const enriched = scoreAllCustomers(cleanedCustomers, intMap, bundle, this.cachedSettings);

    this.db.exec('BEGIN');
    try {
      this.db.exec('DELETE FROM customers');
      this.insertCustomersBatch(enriched);
      this.saveModelBundle(bundle);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return bundle;
  }

  private rowToEnriched(row: Record<string, unknown>): EnrichedCustomer {
    return {
      customer_id: String(row.customer_id),
      customer_name: String(row.customer_name),
      email: String(row.email),
      phone: String(row.phone),
      enquiry_category: row.enquiry_category as EnrichedCustomer['enquiry_category'],
      enquiry_date: String(row.enquiry_date),
      total_calls: row.total_calls === null ? null : Number(row.total_calls),
      average_call_duration: row.average_call_duration === null ? null : Number(row.average_call_duration),
      total_messages_sent: row.total_messages_sent === null ? null : Number(row.total_messages_sent),
      total_messages_replied: row.total_messages_replied === null ? null : Number(row.total_messages_replied),
      email_open_count: row.email_open_count === null ? null : Number(row.email_open_count),
      email_click_count: row.email_click_count === null ? null : Number(row.email_click_count),
      average_response_time_minutes:
        row.average_response_time_minutes === null ? null : Number(row.average_response_time_minutes),
      follow_up_count: row.follow_up_count === null ? null : Number(row.follow_up_count),
      successful_follow_ups: row.successful_follow_ups === null ? null : Number(row.successful_follow_ups),
      website_visits: row.website_visits === null ? null : Number(row.website_visits),
      product_interest_level: row.product_interest_level === null ? null : Number(row.product_interest_level),
      last_interaction_date: row.last_interaction_date === null ? null : String(row.last_interaction_date),
      days_since_last_interaction:
        row.days_since_last_interaction === null ? null : Number(row.days_since_last_interaction),
      engagement_score: row.engagement_score === null ? null : Number(row.engagement_score),
      customer_activity_status: row.customer_activity_status as EnrichedCustomer['customer_activity_status'],
      conversion_status: Number(row.conversion_status),
      is_synthetic: Number(row.is_synthetic) === 1,
      raw_probability: Number(row.raw_probability),
      calibrated_probability: Number(row.calibrated_probability),
      rf_raw_probability: Number(row.rf_raw_probability),
      rf_calibrated_probability: Number(row.rf_calibrated_probability),
      lr_raw_probability: Number(row.lr_raw_probability),
      lr_calibrated_probability: Number(row.lr_calibrated_probability),
      predicted_class: Number(row.predicted_class),
      lead_priority: row.lead_priority as EnrichedCustomer['lead_priority'],
      model_used: row.model_used as EnrichedCustomer['model_used'],
      prediction_timestamp: String(row.prediction_timestamp),
      has_incomplete_history: Number(row.has_incomplete_history) === 1,
      missing_fields: JSON.parse(String(row.missing_fields_json || '[]')),
      data_quality_notes: String(row.data_quality_notes || ''),
      suggested_action: String(row.suggested_action || ''),
      engineered_features: JSON.parse(String(row.engineered_features_json || '{}')),
    };
  }

  getAllEnrichedCustomers(): EnrichedCustomer[] {
    const rows = this.db.prepare('SELECT * FROM customers').all() as Record<string, unknown>[];
    return rows.map((r) => this.rowToEnriched(r));
  }

  getAllRawCustomers(): CustomerRecord[] {
    return this.getAllEnrichedCustomers();
  }

  getAllInteractionsMap(): Map<string, InteractionEvent[]> {
    const rows = this.db
      .prepare('SELECT * FROM interactions ORDER BY timestamp ASC')
      .all() as unknown as InteractionEvent[];
    const map = new Map<string, InteractionEvent[]>();
    for (const r of rows) {
      const list = map.get(r.customer_id) ?? [];
      list.push(r);
      map.set(r.customer_id, list);
    }
    return map;
  }

  getCustomerById(customerId: string): EnrichedCustomer | null {
    const row = this.db
      .prepare('SELECT * FROM customers WHERE customer_id = ?')
      .get(customerId) as Record<string, unknown> | undefined;
    return row ? this.rowToEnriched(row) : null;
  }

  getCustomerInteractions(customerId: string): InteractionEvent[] {
    return this.db
      .prepare('SELECT * FROM interactions WHERE customer_id = ? ORDER BY timestamp DESC')
      .all(customerId) as unknown as InteractionEvent[];
  }

  queryCustomers(params: {
    page?: number;
    limit?: number;
    search?: string;
    priority?: string;
    category?: string;
    activityStatus?: string;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
  }): { items: EnrichedCustomer[]; total: number; page: number; limit: number; totalPages: number } {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.max(1, Math.min(200, params.limit ?? 25));

    const where: string[] = [];
    const args: (string | number)[] = [];

    if (params.search && params.search.trim()) {
      const q = `%${params.search.trim()}%`;
      where.push('(customer_id LIKE ? OR customer_name LIKE ? OR email LIKE ?)');
      args.push(q, q, q);
    }
    if (params.priority && params.priority !== 'ALL') {
      where.push('lead_priority = ?');
      args.push(params.priority);
    }
    if (params.category && params.category !== 'ALL') {
      where.push('enquiry_category = ?');
      args.push(params.category);
    }
    if (params.activityStatus && params.activityStatus !== 'ALL') {
      where.push('customer_activity_status = ?');
      args.push(params.activityStatus);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const allowedSort = new Map<string, string>([
      ['probability', 'calibrated_probability'],
      ['calibrated_probability', 'calibrated_probability'],
      ['engagement_score', 'COALESCE(engagement_score, 0)'],
      ['last_interaction', 'COALESCE(days_since_last_interaction, 9999)'],
      ['days_since_last_interaction', 'COALESCE(days_since_last_interaction, 9999)'],
      ['customer_id', 'customer_id'],
      ['customer_name', 'customer_name'],
    ]);
    const sortCol = allowedSort.get(params.sortBy || 'probability') ?? 'calibrated_probability';
    const sortDir = params.sortDir === 'asc' ? 'ASC' : 'DESC';

    const countRow = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM customers ${whereClause}`)
      .get(...args) as { cnt: number };

    const total = countRow.cnt;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;

    const rows = this.db
      .prepare(
        `SELECT * FROM customers ${whereClause} ORDER BY ${sortCol} ${sortDir}, customer_id ASC LIMIT ? OFFSET ?`
      )
      .all(...args, limit, offset) as Record<string, unknown>[];

    return {
      items: rows.map((r) => this.rowToEnriched(r)),
      total,
      page: safePage,
      limit,
      totalPages,
    };
  }

  addInteractionAndRecalculate(
    customerId: string,
    payload: {
      channel: InteractionEvent['channel'];
      direction: InteractionEvent['direction'];
      outcome: InteractionEvent['outcome'];
      duration_minutes: number;
      response_time_minutes: number | null;
      notes: string;
      followUpSuccessful?: boolean;
    }
  ): { customer: EnrichedCustomer; interaction: InteractionEvent } | null {
    const existing = this.getCustomerById(customerId);
    if (!existing) return null;

    const now = new Date();
    const todayIso = '2026-12-12';
    const interaction: InteractionEvent = {
      id: `EVT-${customerId}-${Date.now()}`,
      customer_id: customerId,
      timestamp: now.toISOString(),
      channel: payload.channel,
      direction: payload.direction,
      outcome: payload.outcome,
      duration_minutes: Math.max(0, Number(payload.duration_minutes) || 0),
      response_time_minutes:
        payload.response_time_minutes !== null && payload.response_time_minutes !== undefined
          ? Math.max(0, Number(payload.response_time_minutes))
          : null,
      notes: payload.notes || '',
    };

    const updated: CustomerRecord = { ...existing };

    if (payload.channel === 'phone') {
      const prevCalls = updated.total_calls ?? 0;
      const prevDur = updated.average_call_duration ?? 0;
      updated.total_calls = prevCalls + 1;
      if (payload.outcome === 'completed' && interaction.duration_minutes > 0) {
        updated.average_call_duration = Number(
          ((prevDur * prevCalls + interaction.duration_minutes) / (prevCalls + 1)).toFixed(1)
        );
      }
      updated.follow_up_count = (updated.follow_up_count ?? 0) + 1;
      if (payload.outcome === 'completed' || payload.followUpSuccessful) {
        updated.successful_follow_ups = (updated.successful_follow_ups ?? 0) + 1;
      }
    } else if (payload.channel === 'whatsapp') {
      updated.total_messages_sent = (updated.total_messages_sent ?? 0) + 1;
      if (payload.outcome === 'replied' || payload.direction === 'inbound') {
        updated.total_messages_replied = (updated.total_messages_replied ?? 0) + 1;
        updated.successful_follow_ups = (updated.successful_follow_ups ?? 0) + 1;
      }
      updated.follow_up_count = (updated.follow_up_count ?? 0) + 1;
    } else if (payload.channel === 'email') {
      if (payload.outcome === 'opened' || payload.outcome === 'clicked') {
        updated.email_open_count = (updated.email_open_count ?? 0) + 1;
      }
      if (payload.outcome === 'clicked') {
        updated.email_click_count = (updated.email_click_count ?? 0) + 1;
      }
      updated.follow_up_count = (updated.follow_up_count ?? 0) + 1;
      if (payload.followUpSuccessful || payload.outcome === 'replied' || payload.outcome === 'clicked') {
        updated.successful_follow_ups = (updated.successful_follow_ups ?? 0) + 1;
      }
    } else if (payload.channel === 'website') {
      updated.website_visits = (updated.website_visits ?? 0) + 1;
    }

    if (interaction.response_time_minutes !== null) {
      const prevResp = updated.average_response_time_minutes ?? interaction.response_time_minutes;
      updated.average_response_time_minutes = Math.round(
        prevResp * 0.7 + interaction.response_time_minutes * 0.3
      );
    }

    const isPositiveTouch = payload.outcome !== 'missed' && payload.outcome !== 'unanswered';
    if (isPositiveTouch) {
      updated.last_interaction_date = todayIso;
      updated.days_since_last_interaction = 0;
    } else {
      updated.days_since_last_interaction = (updated.days_since_last_interaction ?? 0) + 3;
    }
    updated.engagement_score = null; // Recompute dynamically from updated features

    const prevEvents = this.getCustomerInteractions(customerId);
    const allEvents = [...prevEvents, interaction];
    const rescored = scoreSingleCustomer(
      updated,
      allEvents,
      this.getBundle(),
      this.cachedSettings
    );

    this.db.exec('BEGIN');
    try {
      this.insertInteractionsBatch([interaction]);
      this.updateSingleCustomerRow(rescored);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return { customer: rescored, interaction };
  }

  recalculateSingleCustomer(customerId: string): EnrichedCustomer | null {
    const existing = this.getCustomerById(customerId);
    if (!existing) return null;
    const events = this.getCustomerInteractions(customerId);
    const rescored = scoreSingleCustomer(
      existing,
      events,
      this.getBundle(),
      this.cachedSettings
    );
    this.updateSingleCustomerRow(rescored);
    return rescored;
  }

  private updateSingleCustomerRow(c: EnrichedCustomer): void {
    this.db
      .prepare(`
        UPDATE customers SET
          total_calls = ?, average_call_duration = ?, total_messages_sent = ?, total_messages_replied = ?,
          email_open_count = ?, email_click_count = ?, average_response_time_minutes = ?, follow_up_count = ?,
          successful_follow_ups = ?, website_visits = ?, product_interest_level = ?, last_interaction_date = ?,
          days_since_last_interaction = ?, engagement_score = ?, customer_activity_status = ?,
          raw_probability = ?, calibrated_probability = ?, rf_raw_probability = ?,
          rf_calibrated_probability = ?, lr_raw_probability = ?, lr_calibrated_probability = ?,
          predicted_class = ?, lead_priority = ?, model_used = ?, prediction_timestamp = ?,
          has_incomplete_history = ?, missing_fields_json = ?, data_quality_notes = ?,
          suggested_action = ?, engineered_features_json = ?
        WHERE customer_id = ?
      `)
      .run(
        c.total_calls,
        c.average_call_duration,
        c.total_messages_sent,
        c.total_messages_replied,
        c.email_open_count,
        c.email_click_count,
        c.average_response_time_minutes,
        c.follow_up_count,
        c.successful_follow_ups,
        c.website_visits,
        c.product_interest_level,
        c.last_interaction_date,
        c.days_since_last_interaction,
        c.engagement_score,
        c.customer_activity_status,
        c.raw_probability,
        c.calibrated_probability,
        c.rf_raw_probability,
        c.rf_calibrated_probability,
        c.lr_raw_probability,
        c.lr_calibrated_probability,
        c.predicted_class,
        c.lead_priority,
        c.model_used,
        c.prediction_timestamp,
        c.has_incomplete_history ? 1 : 0,
        JSON.stringify(c.missing_fields),
        c.data_quality_notes,
        c.suggested_action,
        JSON.stringify(c.engineered_features ?? {}),
        c.customer_id
      );
  }

  saveReactivationLog(log: ReactivationStrategyResult): ReactivationStrategyResult {
    const id = log.id || `RACT-${log.customer_id}-${Date.now()}`;
    const full: ReactivationStrategyResult = { ...log, id };
    this.db
      .prepare(
        'INSERT OR REPLACE INTO reactivation_logs (id, customer_id, approach, tone, generated_at, payload_json, used) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        id,
        full.customer_id,
        full.approach,
        full.tone,
        full.generatedAt,
        JSON.stringify(full),
        full.used ? 1 : 0
      );
    return full;
  }

  getReactivationLogs(customerId?: string): ReactivationStrategyResult[] {
    const rows = (customerId
      ? this.db
          .prepare('SELECT payload_json, used FROM reactivation_logs WHERE customer_id = ? ORDER BY generated_at DESC LIMIT 30')
          .all(customerId)
      : this.db
          .prepare('SELECT payload_json, used FROM reactivation_logs ORDER BY generated_at DESC LIMIT 50')
          .all()) as { payload_json: string; used: number }[];
    return rows.map((r) => {
      const parsed = JSON.parse(r.payload_json) as ReactivationStrategyResult;
      return { ...parsed, used: r.used === 1 };
    });
  }

  updateReactivationLog(id: string, updates: { used?: boolean; whatsapp_message?: string; email_subject?: string; email_body?: string }): ReactivationStrategyResult | null {
    const row = this.db
      .prepare('SELECT payload_json, used FROM reactivation_logs WHERE id = ?')
      .get(id) as { payload_json: string; used: number } | undefined;
    if (!row) return null;
    const parsed = JSON.parse(row.payload_json) as ReactivationStrategyResult;
    const updated: ReactivationStrategyResult = {
      ...parsed,
      whatsapp_message: updates.whatsapp_message ?? parsed.whatsapp_message,
      email_subject: updates.email_subject ?? parsed.email_subject,
      email_body: updates.email_body ?? parsed.email_body,
      used: updates.used !== undefined ? updates.used : row.used === 1,
    };
    this.db
      .prepare('UPDATE reactivation_logs SET payload_json = ?, used = ? WHERE id = ?')
      .run(JSON.stringify(updated), updated.used ? 1 : 0, id);
    return updated;
  }
}

export const leadiqDb = new LeadIQDatabase();
