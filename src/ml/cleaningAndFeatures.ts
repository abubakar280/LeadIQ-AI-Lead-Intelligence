import { clamp } from './prng';
import type {
  CustomerRecord,
  DatasetQualityStats,
  EngineeredFeatureValues,
  EnquiryCategory,
  FeatureDefinition,
  InteractionEvent,
  PreprocessingParams,
} from './types';

export const FEATURE_KEYS: (keyof EngineeredFeatureValues)[] = [
  'message_response_rate',
  'call_engagement_score',
  'customer_engagement_score',
  'follow_up_success_rate',
  'average_response_speed',
  'customer_activity_score',
  'total_interaction_count',
  'days_since_last_interaction',
  'recent_engagement_trend',
  'enquiry_interest_score',
  'communication_consistency',
  'customer_inactivity_risk',
  'cat_product',
  'cat_service',
  'cat_pricing',
  'cat_consultation',
  'cat_general',
];

export const FEATURE_DEFINITIONS: FeatureDefinition[] = [
  {
    key: 'message_response_rate',
    name: 'Message Response Rate',
    formula: 'total_messages_replied / max(1, total_messages_sent)',
    description: 'Proportion of outbound/total messages that received a customer reply, safely guarded against zero denominators.',
  },
  {
    key: 'call_engagement_score',
    name: 'Call Engagement Score',
    formula: 'min(1, (total_calls * log1p(average_call_duration)) / 25)',
    description: 'Combines call frequency and log-scaled average call duration to reward substantive voice conversations.',
  },
  {
    key: 'customer_engagement_score',
    name: 'Customer Engagement Score',
    formula: '0.28*msg_rate + 0.22*fup_rate + 0.20*call_eng + 0.15*email_eng + 0.15*web_eng',
    description: 'Multi-channel engagement composite capturing responsiveness across WhatsApp, voice calls, email, and web visits.',
  },
  {
    key: 'follow_up_success_rate',
    name: 'Follow-up Success Rate',
    formula: 'successful_follow_ups / max(1, follow_up_count)',
    description: 'Share of sales follow-up attempts that resulted in meaningful customer progress or two-way confirmation.',
  },
  {
    key: 'average_response_speed',
    name: 'Average Response Speed',
    formula: '1 / (1 + average_response_time_minutes / 60)',
    description: 'Smoothly bounded speed index (0–1) where shorter reply latency yields scores approaching 1.0.',
  },
  {
    key: 'customer_activity_score',
    name: 'Customer Activity Score',
    formula: '0.35*recency_decay + 0.25*msg_rate + 0.20*call_eng + 0.20*consistency',
    description: 'Weighted blend of recency, message engagement, call quality, and communication regularity.',
  },
  {
    key: 'total_interaction_count',
    name: 'Total Interaction Count',
    formula: 'total_calls + total_messages_sent + total_messages_replied + email_open_count + website_visits',
    description: 'Aggregate observed touchpoints across all tracked communication channels.',
  },
  {
    key: 'days_since_last_interaction',
    name: 'Days Since Last Interaction',
    formula: 'max(0, (snapshot_date - last_interaction_date) in days)',
    description: 'Elapsed calendar days between the most recent recorded customer interaction and prediction time.',
  },
  {
    key: 'recent_engagement_trend',
    name: 'Recent Engagement Trend',
    formula: 'recent_14d_events / max(1, prior_events) - inactivity_drag',
    description: 'Momentum indicator comparing activity in the latest 14-day historical window against earlier engagement (no future leakage).',
  },
  {
    key: 'enquiry_interest_score',
    name: 'Enquiry Interest Score',
    formula: '(product_interest_level / 10) * category_weight + 0.25 * email_click_rate',
    description: 'Captures stated intent strength weighted by enquiry category commercial intent and email link clicks.',
  },
  {
    key: 'communication_consistency',
    name: 'Communication Consistency',
    formula: '0.5 * active_channel_ratio + 0.5 * (1 - abs(msg_rate - fup_rate))',
    description: 'Measures how consistently the customer engages across channels and follow-up cycles.',
  },
  {
    key: 'customer_inactivity_risk',
    name: 'Customer Inactivity Risk',
    formula: 'min(1, (days_inactive / 45) * (1 + 0.5 * (1 - fup_success_rate)))',
    description: 'Risk index amplifying prolonged inactivity when combined with unanswered follow-ups.',
  },
];

export const FEATURE_LABELS: Record<string, string> = Object.fromEntries([
  ...FEATURE_DEFINITIONS.map((d) => [d.key, d.name]),
  ['cat_product', 'Category: Product Enquiry'],
  ['cat_service', 'Category: Service Enquiry'],
  ['cat_pricing', 'Category: Pricing Enquiry'],
  ['cat_consultation', 'Category: Consultation'],
  ['cat_general', 'Category: General Enquiry'],
]);

const VALID_CATEGORIES = new Set<EnquiryCategory>([
  'Product enquiry',
  'Service enquiry',
  'Pricing enquiry',
  'Consultation',
  'General enquiry',
]);

export function validateAndCleanDataset(
  rawCustomers: CustomerRecord[],
  referenceDateIso: string = '2026-12-12'
): { cleaned: CustomerRecord[]; stats: DatasetQualityStats } {
  const seenIds = new Set<string>();
  let duplicateIdsRemoved = 0;
  let invalidNumericFixes = 0;

  const missingByField: Record<string, number> = {
    total_calls: 0,
    average_call_duration: 0,
    total_messages_replied: 0,
    email_open_count: 0,
    average_response_time_minutes: 0,
    successful_follow_ups: 0,
    website_visits: 0,
    product_interest_level: 0,
    days_since_last_interaction: 0,
  };

  const categoryCounts: Record<EnquiryCategory, number> = {
    'Product enquiry': 0,
    'Service enquiry': 0,
    'Pricing enquiry': 0,
    Consultation: 0,
    'General enquiry': 0,
  };

  const cleaned: CustomerRecord[] = [];
  const refMs = Date.parse(`${referenceDateIso}T12:00:00Z`);

  for (const row of rawCustomers) {
    const cid = (row.customer_id || '').trim();
    if (!cid || seenIds.has(cid)) {
      duplicateIdsRemoved++;
      continue;
    }
    seenIds.add(cid);

    const cat: EnquiryCategory = VALID_CATEGORIES.has(row.enquiry_category)
      ? row.enquiry_category
      : 'General enquiry';
    categoryCounts[cat]++;

    const fixNonNeg = (v: number | null | undefined, field?: string): number | null => {
      if (v === null || v === undefined || Number.isNaN(Number(v))) {
        if (field && field in missingByField) missingByField[field]++;
        return null;
      }
      const num = Number(v);
      if (num < 0) {
        invalidNumericFixes++;
        return 0;
      }
      return num;
    };

    const totalCalls = fixNonNeg(row.total_calls, 'total_calls');
    const avgCallDur = fixNonNeg(row.average_call_duration, 'average_call_duration');
    const msgSent = fixNonNeg(row.total_messages_sent);
    let msgReplied = fixNonNeg(row.total_messages_replied, 'total_messages_replied');
    if (msgSent !== null && msgReplied !== null && msgReplied > msgSent) {
      msgReplied = msgSent;
      invalidNumericFixes++;
    }

    const emailOpens = fixNonNeg(row.email_open_count, 'email_open_count');
    let emailClicks = fixNonNeg(row.email_click_count);
    if (emailOpens !== null && emailClicks !== null && emailClicks > emailOpens) {
      emailClicks = emailOpens;
      invalidNumericFixes++;
    }

    const avgRespMin = fixNonNeg(row.average_response_time_minutes, 'average_response_time_minutes');
    const followUpCount = fixNonNeg(row.follow_up_count);
    let succFollowUps = fixNonNeg(row.successful_follow_ups, 'successful_follow_ups');
    if (followUpCount !== null && succFollowUps !== null && succFollowUps > followUpCount) {
      succFollowUps = followUpCount;
      invalidNumericFixes++;
    }

    const websiteVisits = fixNonNeg(row.website_visits, 'website_visits');
    let interest = fixNonNeg(row.product_interest_level, 'product_interest_level');
    if (interest !== null && interest > 10) {
      interest = 10;
      invalidNumericFixes++;
    }

    // Validate dates
    const validEnquiryDate =
      row.enquiry_date && !Number.isNaN(Date.parse(row.enquiry_date))
        ? row.enquiry_date.slice(0, 10)
        : referenceDateIso;
    let validLastDate =
      row.last_interaction_date && !Number.isNaN(Date.parse(row.last_interaction_date))
        ? row.last_interaction_date.slice(0, 10)
        : null;

    if (validLastDate && Date.parse(validLastDate) < Date.parse(validEnquiryDate)) {
      validLastDate = validEnquiryDate;
    }

    let daysSince = fixNonNeg(row.days_since_last_interaction, 'days_since_last_interaction');
    if (daysSince === null && validLastDate) {
      daysSince = Math.max(0, Math.round((refMs - Date.parse(`${validLastDate}T12:00:00Z`)) / 86400000));
    }

    const conv = Number(row.conversion_status) === 1 ? 1 : 0;

    cleaned.push({
      ...row,
      customer_id: cid,
      customer_name: (row.customer_name || 'Unknown Customer').trim(),
      email: (row.email || `${cid.toLowerCase()}@unknown.example`).trim(),
      phone: (row.phone || 'N/A').trim(),
      enquiry_category: cat,
      enquiry_date: validEnquiryDate,
      total_calls: totalCalls,
      average_call_duration: avgCallDur,
      total_messages_sent: msgSent,
      total_messages_replied: msgReplied,
      email_open_count: emailOpens,
      email_click_count: emailClicks,
      average_response_time_minutes: avgRespMin,
      follow_up_count: followUpCount,
      successful_follow_ups: succFollowUps,
      website_visits: websiteVisits,
      product_interest_level: interest,
      last_interaction_date: validLastDate,
      days_since_last_interaction: daysSince,
      engagement_score:
        row.engagement_score !== null && row.engagement_score !== undefined
          ? clamp(Number(row.engagement_score), 0, 100)
          : null,
      conversion_status: conv,
      is_synthetic: row.is_synthetic !== false,
    });
  }

  let convertedCount = 0;
  let incompleteHistoryCount = 0;
  for (const c of cleaned) {
    if (c.conversion_status === 1) convertedCount++;
    if (getMissingFields(c).length > 0) incompleteHistoryCount++;
  }

  return {
    cleaned,
    stats: {
      totalRecords: cleaned.length,
      uniqueCustomers: cleaned.length,
      duplicateIdsRemoved,
      convertedCount,
      nonConvertedCount: cleaned.length - convertedCount,
      conversionRate: cleaned.length > 0 ? convertedCount / cleaned.length : 0,
      incompleteHistoryCount,
      missingByField,
      invalidNumericFixes,
      categoryCounts,
    },
  };
}

export function getMissingFields(c: CustomerRecord): string[] {
  const missing: string[] = [];
  if (c.total_calls === null) missing.push('total_calls');
  if (c.average_call_duration === null) missing.push('average_call_duration');
  if (c.total_messages_replied === null) missing.push('total_messages_replied');
  if (c.email_open_count === null) missing.push('email_open_count');
  if (c.average_response_time_minutes === null) missing.push('average_response_time_minutes');
  if (c.successful_follow_ups === null) missing.push('successful_follow_ups');
  if (c.website_visits === null) missing.push('website_visits');
  if (c.product_interest_level === null) missing.push('product_interest_level');
  if (c.days_since_last_interaction === null) missing.push('days_since_last_interaction');
  return missing;
}

export function extractRawEngineeredFeatures(
  c: CustomerRecord,
  events?: InteractionEvent[],
  referenceDateIso: string = '2026-12-12',
  fallbackMedians?: Record<string, number>
): EngineeredFeatureValues {
  const fb = fallbackMedians ?? {};
  const calls = c.total_calls ?? fb.total_calls ?? 2;
  const avgCallDur = c.average_call_duration ?? fb.average_call_duration ?? 6;
  const msgSent = c.total_messages_sent ?? fb.total_messages_sent ?? 6;
  const msgReplied = c.total_messages_replied ?? fb.total_messages_replied ?? msgSent * 0.4;
  const emailOpens = c.email_open_count ?? fb.email_open_count ?? 2;
  const emailClicks = c.email_click_count ?? fb.email_click_count ?? 1;
  const respMin = c.average_response_time_minutes ?? fb.average_response_time_minutes ?? 180;
  const fupCount = c.follow_up_count ?? fb.follow_up_count ?? 3;
  const succFup = c.successful_follow_ups ?? fb.successful_follow_ups ?? fupCount * 0.35;
  const webVisits = c.website_visits ?? fb.website_visits ?? 3;
  const interest = c.product_interest_level ?? fb.product_interest_level ?? 5;
  const daysInactive = c.days_since_last_interaction ?? fb.days_since_last_interaction ?? 20;

  // 1. Message Response Rate
  const message_response_rate = msgSent > 0 ? clamp(msgReplied / msgSent, 0, 1) : 0;

  // 2. Call Engagement Score
  const call_engagement_score = clamp((calls * Math.log1p(avgCallDur)) / 25, 0, 1);

  // 4. Follow-up Success Rate
  const follow_up_success_rate = fupCount > 0 ? clamp(succFup / fupCount, 0, 1) : 0;

  // 5. Average Response Speed
  const average_response_speed = 1 / (1 + Math.max(0, respMin) / 60);

  // Email & Web sub-scores
  const emailClickRate = emailOpens > 0 ? clamp(emailClicks / emailOpens, 0, 1) : 0;
  const emailEngagement = clamp((emailOpens + emailClicks * 2) / 14, 0, 1);
  const webEngagement = clamp(webVisits / 12, 0, 1);

  // 3. Customer Engagement Score (0..1)
  const customer_engagement_score = clamp(
    0.28 * message_response_rate +
      0.22 * follow_up_success_rate +
      0.2 * call_engagement_score +
      0.15 * emailEngagement +
      0.15 * webEngagement,
    0,
    1
  );

  // 7. Total Interaction Count
  const total_interaction_count =
    calls + msgSent + msgReplied + emailOpens + webVisits;

  // 8. Days Since Last Interaction
  const days_since_last_interaction = Math.max(0, daysInactive);

  // 9. Recent Engagement Trend (computed strictly up to referenceDateIso - zero future leakage)
  let recent_engagement_trend = 0;
  const refMs = Date.parse(`${referenceDateIso}T23:59:59Z`);
  if (events && events.length > 0) {
    const cutoff14 = refMs - 14 * 86400000;
    let recentPositive = 0;
    let priorTotal = 0;
    for (const ev of events) {
      const t = Date.parse(ev.timestamp);
      if (Number.isNaN(t) || t > refMs) continue; // Strictly ignore any future event
      const isPositive = ev.outcome !== 'missed' && ev.outcome !== 'unanswered';
      if (t >= cutoff14) {
        if (isPositive) recentPositive += 1;
      } else {
        priorTotal += 1;
      }
    }
    const rawRatio = recentPositive / Math.max(1, priorTotal);
    const inactivityDrag = clamp(days_since_last_interaction / 45, 0, 1.2);
    recent_engagement_trend = clamp(rawRatio - inactivityDrag * 0.65, -1, 1.5);
  } else {
    recent_engagement_trend = clamp(
      (1 - days_since_last_interaction / 35) * customer_engagement_score,
      -1,
      1
    );
  }

  // 10. Enquiry Interest Score
  const catWeight =
    c.enquiry_category === 'Consultation'
      ? 1.0
      : c.enquiry_category === 'Pricing enquiry'
        ? 0.9
        : c.enquiry_category === 'Product enquiry'
          ? 0.82
          : c.enquiry_category === 'Service enquiry'
            ? 0.78
            : 0.6;
  const enquiry_interest_score = clamp(
    (interest / 10) * catWeight + 0.25 * emailClickRate,
    0,
    1.25
  );

  // 11. Communication Consistency
  const activeChannels =
    (calls > 0 ? 1 : 0) +
    (msgReplied > 0 ? 1 : 0) +
    (emailOpens > 0 ? 1 : 0) +
    (webVisits > 0 ? 1 : 0);
  const channelRatio = activeChannels / 4;
  const communication_consistency = clamp(
    0.5 * channelRatio + 0.5 * (1 - Math.abs(message_response_rate - follow_up_success_rate)),
    0,
    1
  );

  // 6. Customer Activity Score
  const recencyDecay = Math.exp(-days_since_last_interaction / 22);
  const customer_activity_score = clamp(
    0.35 * recencyDecay +
      0.25 * message_response_rate +
      0.2 * call_engagement_score +
      0.2 * communication_consistency,
    0,
    1
  );

  // 12. Customer Inactivity Risk
  const customer_inactivity_risk = clamp(
    (days_since_last_interaction / 45) * (1 + 0.5 * (1 - follow_up_success_rate)),
    0,
    2.5
  );

  return {
    message_response_rate,
    call_engagement_score,
    customer_engagement_score,
    follow_up_success_rate,
    average_response_speed,
    customer_activity_score,
    total_interaction_count,
    days_since_last_interaction,
    recent_engagement_trend,
    enquiry_interest_score,
    communication_consistency,
    customer_inactivity_risk,
    cat_product: c.enquiry_category === 'Product enquiry' ? 1 : 0,
    cat_service: c.enquiry_category === 'Service enquiry' ? 1 : 0,
    cat_pricing: c.enquiry_category === 'Pricing enquiry' ? 1 : 0,
    cat_consultation: c.enquiry_category === 'Consultation' ? 1 : 0,
    cat_general: c.enquiry_category === 'General enquiry' ? 1 : 0,
  };
}

export function featureObjToVector(f: EngineeredFeatureValues): number[] {
  return FEATURE_KEYS.map((k) => f[k]);
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

// Fit medians, outlier bounds (1st–99th percentile Winsorization), and StandardScaler ONLY on training split
export function fitPreprocessingOnTrain(
  trainFeatures: EngineeredFeatureValues[],
  referenceDateIso: string = '2026-12-12'
): PreprocessingParams {
  const n = trainFeatures.length;
  const d = FEATURE_KEYS.length;
  const medians: number[] = new Array(d).fill(0);
  const clipLow: number[] = new Array(d).fill(0);
  const clipHigh: number[] = new Array(d).fill(1);
  const means: number[] = new Array(d).fill(0);
  const stds: number[] = new Array(d).fill(1);

  for (let j = 0; j < d; j++) {
    const key = FEATURE_KEYS[j];
    const col = trainFeatures
      .map((f) => f[key])
      .filter((v) => Number.isFinite(v))
      .sort((a, b) => a - b);

    medians[j] = quantile(col, 0.5);
    const isOneHot = key.startsWith('cat_');
    clipLow[j] = isOneHot ? 0 : quantile(col, 0.01);
    clipHigh[j] = isOneHot ? 1 : Math.max(clipLow[j] + 1e-6, quantile(col, 0.99));

    const clipped = trainFeatures.map((f) => {
      const val = Number.isFinite(f[key]) ? f[key] : medians[j];
      return clamp(val, clipLow[j], clipHigh[j]);
    });

    const mean = clipped.reduce((a, b) => a + b, 0) / Math.max(1, n);
    const variance =
      clipped.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, n);
    means[j] = mean;
    stds[j] = Math.sqrt(variance) > 1e-6 ? Math.sqrt(variance) : 1;
  }

  return {
    featureKeys: FEATURE_KEYS,
    medians,
    clipLow,
    clipHigh,
    means,
    stds,
    referenceDateIso,
  };
}

export function transformFeatures(
  f: EngineeredFeatureValues,
  params: PreprocessingParams
): { clippedVector: number[]; scaledVector: number[] } {
  const clippedVector: number[] = [];
  const scaledVector: number[] = [];

  for (let j = 0; j < params.featureKeys.length; j++) {
    const key = params.featureKeys[j];
    const raw = Number.isFinite(f[key]) ? f[key] : params.medians[j];
    const clipped = clamp(raw, params.clipLow[j], params.clipHigh[j]);
    clippedVector.push(clipped);
    scaledVector.push((clipped - params.means[j]) / params.stds[j]);
  }

  return { clippedVector, scaledVector };
}
