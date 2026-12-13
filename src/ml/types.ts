export type EnquiryCategory =
  | 'Product enquiry'
  | 'Service enquiry'
  | 'Pricing enquiry'
  | 'Consultation'
  | 'General enquiry';

export type LeadPriority = 'HOT' | 'WARM' | 'COLD';

export type ActivityStatus =
  | 'ACTIVE'
  | 'AT_RISK'
  | 'DORMANT'
  | 'DISENGAGED'
  | 'INCOMPLETE_HISTORY'
  | 'UNKNOWN';

export type ModelType = 'random_forest' | 'logistic_regression';

export type InteractionChannel = 'phone' | 'whatsapp' | 'email' | 'website';

export type InteractionDirection = 'outbound' | 'inbound';

export type InteractionOutcome =
  | 'completed'
  | 'replied'
  | 'opened'
  | 'clicked'
  | 'missed'
  | 'unanswered'
  | 'visited';

export interface CustomerRecord {
  customer_id: string;
  customer_name: string;
  email: string;
  phone: string;
  enquiry_category: EnquiryCategory;
  enquiry_date: string; // YYYY-MM-DD
  total_calls: number | null;
  average_call_duration: number | null; // minutes
  total_messages_sent: number | null;
  total_messages_replied: number | null;
  email_open_count: number | null;
  email_click_count: number | null;
  average_response_time_minutes: number | null;
  follow_up_count: number | null;
  successful_follow_ups: number | null;
  website_visits: number | null;
  product_interest_level: number | null; // 1 to 10
  last_interaction_date: string | null; // YYYY-MM-DD
  days_since_last_interaction: number | null;
  engagement_score: number | null; // 0 to 100
  customer_activity_status: ActivityStatus;
  conversion_status: number; // 0 or 1 (ground truth)
  is_synthetic: boolean;
}

export interface EnrichedCustomer extends CustomerRecord {
  raw_probability: number;
  calibrated_probability: number;
  rf_raw_probability: number;
  rf_calibrated_probability: number;
  lr_raw_probability: number;
  lr_calibrated_probability: number;
  predicted_class: number;
  lead_priority: LeadPriority;
  model_used: ModelType;
  prediction_timestamp: string;
  has_incomplete_history: boolean;
  missing_fields: string[];
  data_quality_notes: string;
  suggested_action: string;
  engineered_features?: EngineeredFeatureValues;
}

export interface InteractionEvent {
  id: string;
  customer_id: string;
  timestamp: string; // ISO string
  channel: InteractionChannel;
  direction: InteractionDirection;
  outcome: InteractionOutcome;
  duration_minutes: number;
  response_time_minutes: number | null;
  notes: string;
}

export interface EngineeredFeatureValues {
  message_response_rate: number;
  call_engagement_score: number;
  customer_engagement_score: number;
  follow_up_success_rate: number;
  average_response_speed: number;
  customer_activity_score: number;
  total_interaction_count: number;
  days_since_last_interaction: number;
  recent_engagement_trend: number;
  enquiry_interest_score: number;
  communication_consistency: number;
  customer_inactivity_risk: number;
  cat_product: number;
  cat_service: number;
  cat_pricing: number;
  cat_consultation: number;
  cat_general: number;
}

export interface FeatureDefinition {
  key: keyof EngineeredFeatureValues;
  name: string;
  formula: string;
  description: string;
}

export interface PreprocessingParams {
  featureKeys: (keyof EngineeredFeatureValues)[];
  medians: number[];
  clipLow: number[];
  clipHigh: number[];
  means: number[];
  stds: number[];
  referenceDateIso: string;
}

export interface ConfusionMatrix {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
}

export interface CurvePoint {
  x: number;
  y: number;
  threshold: number;
}

export interface CalibrationBin {
  binLabel: string;
  meanPredictedRaw: number;
  meanPredictedCalibrated: number;
  observedFraction: number;
  count: number;
}

export interface ErrorCaseSample {
  customer_id: string;
  customer_name: string;
  enquiry_category: EnquiryCategory;
  actual: number;
  predicted: number;
  probability: number;
  days_since_last_interaction: number | null;
  message_response_rate: number;
  follow_up_success_rate: number;
  reason_hint: string;
}

export interface SegmentFairnessMetric {
  segment: EnquiryCategory;
  count: number;
  actualPositiveRate: number;
  predictedPositiveRate: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
}

export interface SingleModelEvaluation {
  model: ModelType;
  modelLabel: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  rocAuc: number;
  prAuc: number;
  brierScoreRaw: number;
  brierScoreCalibrated: number;
  eceRaw: number;
  eceCalibrated: number;
  confusionMatrix: ConfusionMatrix;
  rocCurve: CurvePoint[];
  prCurve: CurvePoint[];
  calibrationCurve: CalibrationBin[];
  featureImportance: { feature: string; label: string; importance: number; direction?: 'positive' | 'negative' | 'mixed' }[];
  falsePositives: ErrorCaseSample[];
  falseNegatives: ErrorCaseSample[];
  segmentFairness: SegmentFairnessMetric[];
}

export interface ModelEvaluationReport {
  trainedAt: string;
  seed: number;
  totalRecords: number;
  trainSize: number;
  calibrationSize: number;
  testSize: number;
  trainPositiveRate: number;
  testPositiveRate: number;
  classImbalanceStrategy: {
    logisticRegression: string;
    randomForest: string;
  };
  randomForest: SingleModelEvaluation;
  logisticRegression: SingleModelEvaluation;
}

export interface FeatureContribution {
  feature: string;
  label: string;
  value: number;
  contribution: number;
  direction: 'positive' | 'negative';
  explanation: string;
}

export interface PredictionExplanation {
  customer_id: string;
  model: ModelType;
  methodName: string;
  methodDisclaimer: string;
  rawProbability: number;
  calibratedProbability: number;
  priority: LeadPriority;
  positiveFactors: FeatureContribution[];
  negativeFactors: FeatureContribution[];
  dataQualityWarning: string | null;
}

export interface SimulationStepResult {
  stepNumber: number;
  eventTitle: string;
  eventDescription: string;
  channel: InteractionChannel;
  outcome: InteractionOutcome;
  rawProbability: number;
  calibratedProbability: number;
  engagementScore: number;
  leadPriority: LeadPriority;
  activityStatus: ActivityStatus;
  daysInactive: number;
  messageResponseRate: number;
  followUpSuccessRate: number;
  modelNote: string;
}

export interface DisengagementSimulationReport {
  customer_id: string;
  customer_name: string;
  modelUsed: ModelType;
  before: {
    rawProbability: number;
    calibratedProbability: number;
    engagementScore: number;
    leadPriority: LeadPriority;
    activityStatus: ActivityStatus;
    daysInactive: number;
  };
  after: {
    rawProbability: number;
    calibratedProbability: number;
    engagementScore: number;
    leadPriority: LeadPriority;
    activityStatus: ActivityStatus;
    daysInactive: number;
  };
  steps: SimulationStepResult[];
  summaryExplanation: string;
}

export interface AppSettings {
  preferredModel: ModelType;
  useCalibratedProbabilities: boolean;
  hotThreshold: number; // e.g., 75
  warmThreshold: number; // e.g., 40
  activeMaxDays: number; // e.g., 15
  atRiskMaxDays: number; // e.g., 30
  dormantMaxDays: number; // e.g., 60
  theme: 'light' | 'dark';
}

export interface DatasetQualityStats {
  totalRecords: number;
  uniqueCustomers: number;
  duplicateIdsRemoved: number;
  convertedCount: number;
  nonConvertedCount: number;
  conversionRate: number;
  incompleteHistoryCount: number;
  missingByField: Record<string, number>;
  invalidNumericFixes: number;
  categoryCounts: Record<EnquiryCategory, number>;
}

export interface ReactivationStrategyResult {
  id?: string;
  customer_id: string;
  approach: string;
  tone: string;
  generatedAt: string;
  engagement_summary: string;
  disengagement_hypotheses: string[];
  recommended_strategy: string;
  whatsapp_message: string;
  email_subject: string;
  email_body: string;
  recommended_channel: string;
  suggested_timing: string;
  recommended_next_action: string;
  used: boolean;
}
