import {
  extractRawEngineeredFeatures,
  fitPreprocessingOnTrain,
  getMissingFields,
  transformFeatures,
  validateAndCleanDataset,
} from './cleaningAndFeatures';
import { REFERENCE_DATE_STR } from './datasetGenerator';
import {
  buildSingleModelEvaluation,
  computeRocCurveAndAuc,
  stratifiedSplit,
} from './evaluation';
import {
  LogisticRegressionClassifier,
  type LogisticRegressionModelData,
} from './logisticRegression';
import { clamp } from './prng';
import {
  RandomForestModel,
  type RandomForestModelData,
} from './randomForestModel';
import type {
  ActivityStatus,
  AppSettings,
  CustomerRecord,
  DatasetQualityStats,
  DisengagementSimulationReport,
  EnrichedCustomer,
  InteractionEvent,
  LeadPriority,
  ModelEvaluationReport,
  ModelType,
  PredictionExplanation,
  PreprocessingParams,
  SimulationStepResult,
} from './types';

export const DEFAULT_SETTINGS: AppSettings = {
  preferredModel: 'random_forest',
  useCalibratedProbabilities: true,
  hotThreshold: 75,
  warmThreshold: 40,
  activeMaxDays: 15,
  atRiskMaxDays: 30,
  dormantMaxDays: 60,
  theme: 'light',
};

export interface TrainedBundle {
  preprocessing: PreprocessingParams;
  logisticRegression: LogisticRegressionModelData;
  randomForest: RandomForestModelData;
  evaluation: ModelEvaluationReport;
  qualityStats: DatasetQualityStats;
}

export function determineLeadPriority(
  probabilityPct: number,
  settings: AppSettings = DEFAULT_SETTINGS
): LeadPriority {
  if (probabilityPct >= settings.hotThreshold) return 'HOT';
  if (probabilityPct >= settings.warmThreshold) return 'WARM';
  return 'COLD';
}

export function determineActivityStatus(
  customer: CustomerRecord,
  missingFields: string[],
  settings: AppSettings = DEFAULT_SETTINGS
): ActivityStatus {
  if (customer.days_since_last_interaction === null) {
    return missingFields.length > 0 ? 'INCOMPLETE_HISTORY' : 'UNKNOWN';
  }
  const d = customer.days_since_last_interaction;
  if (d <= settings.activeMaxDays) return 'ACTIVE';
  if (d <= settings.atRiskMaxDays) return 'AT_RISK';
  if (d <= settings.dormantMaxDays) return 'DORMANT';
  return 'DISENGAGED';
}

export function deriveSuggestedAction(
  priority: LeadPriority,
  activityStatus: ActivityStatus,
  hasIncomplete: boolean
): string {
  if (hasIncomplete) {
    return 'Manual data review recommended — incomplete interaction history';
  }
  if (activityStatus === 'DISENGAGED' || activityStatus === 'DORMANT') {
    return priority === 'HOT' || priority === 'WARM'
      ? 'Launch personalised Gemini reactivation sequence immediately'
      : 'Send low-friction value check-in or educational resource';
  }
  if (activityStatus === 'AT_RISK') {
    return 'Schedule timely follow-up call and address pending objections';
  }
  if (priority === 'HOT') {
    return 'Fast-track commercial proposal and executive closing call';
  }
  if (priority === 'WARM') {
    return 'Nurture with tailored case study and book technical walkthrough';
  }
  return 'Maintain automated educational cadence and monitor web intent';
}

export function trainModelsPipeline(
  rawCustomers: CustomerRecord[],
  interactionsByCustomer: Map<string, InteractionEvent[]>,
  seed: number = 20261212
): { cleanedCustomers: CustomerRecord[]; bundle: TrainedBundle } {
  const { cleaned, stats } = validateAndCleanDataset(rawCustomers, REFERENCE_DATE_STR);

  // Extract raw engineered features (only historical events up to REFERENCE_DATE_STR)
  const allFeatures = cleaned.map((c) =>
    extractRawEngineeredFeatures(
      c,
      interactionsByCustomer.get(c.customer_id),
      REFERENCE_DATE_STR
    )
  );
  const yAll = cleaned.map((c) => c.conversion_status);

  // Stratified 65% train / 15% calibration / 20% held-out test split (BEFORE any resampling!)
  const { trainIdx, calIdx, testIdx } = stratifiedSplit(yAll, 0.65, 0.15, seed);

  // Fit preprocessing (medians, Winsorize bounds, StandardScaler) ONLY on training split
  const trainRawFeatures = trainIdx.map((i) => allFeatures[i]);
  const preprocessing = fitPreprocessingOnTrain(trainRawFeatures, REFERENCE_DATE_STR);

  const transformIndices = (idxs: number[]) => {
    const clipped: number[][] = [];
    const scaled: number[][] = [];
    const y: number[] = [];
    for (const i of idxs) {
      const t = transformFeatures(allFeatures[i], preprocessing);
      clipped.push(t.clippedVector);
      scaled.push(t.scaledVector);
      y.push(yAll[i]);
    }
    return { clipped, scaled, y };
  };

  const tr = transformIndices(trainIdx);
  const ca = transformIndices(calIdx);
  const te = transformIndices(testIdx);

  // Train Model 1: Logistic Regression (class-weighted BCE + Adam + L2)
  const lrModel = new LogisticRegressionClassifier();
  lrModel.train(tr.scaled, tr.y, { l2Lambda: 0.015, lr: 0.08, epochs: 240, balancedWeights: true });
  lrModel.fitCalibration(ca.scaled, ca.y);

  // Train Model 2: Random Forest Classifier (training-only balanced oversampling)
  const rfModel = new RandomForestModel();
  rfModel.train(tr.clipped, tr.y, preprocessing.medians, seed);
  rfModel.fitCalibration(ca.clipped, ca.y);

  // Evaluate both models strictly on unseen held-out test set
  const lrTestRaw = lrModel.predictRawBatch(te.scaled);
  const lrTestCal = lrModel.predictCalibratedBatch(te.scaled);
  const rfTestRaw = rfModel.predictRawBatch(te.clipped);
  const rfTestCal = rfModel.predictCalibratedBatch(te.clipped);

  const rfPermImportance = rfModel.computePermutationImportance(
    te.clipped,
    te.y,
    (probs, labels) => computeRocCurveAndAuc(probs, labels).rocAuc,
    seed + 7
  );

  const testCustomers = testIdx.map((i) => cleaned[i]);
  const testFeatures = testIdx.map((i) => allFeatures[i]);

  const rfEval = buildSingleModelEvaluation({
    model: 'random_forest',
    modelLabel: 'Random Forest Classifier',
    testCustomers,
    testFeatures,
    yTest: te.y,
    rawProbs: rfTestRaw,
    calProbs: rfTestCal,
    featureImportance: rfPermImportance,
  });

  const lrEval = buildSingleModelEvaluation({
    model: 'logistic_regression',
    modelLabel: 'Logistic Regression Classifier',
    testCustomers,
    testFeatures,
    yTest: te.y,
    rawProbs: lrTestRaw,
    calProbs: lrTestCal,
    featureImportance: lrModel.getGlobalImportance(),
  });

  const trainPosRate = tr.y.reduce((s, v) => s + v, 0) / Math.max(1, tr.y.length);
  const testPosRate = te.y.reduce((s, v) => s + v, 0) / Math.max(1, te.y.length);

  const evaluation: ModelEvaluationReport = {
    trainedAt: new Date().toISOString(),
    seed,
    totalRecords: cleaned.length,
    trainSize: trainIdx.length,
    calibrationSize: calIdx.length,
    testSize: testIdx.length,
    trainPositiveRate: Number(trainPosRate.toFixed(4)),
    testPositiveRate: Number(testPosRate.toFixed(4)),
    classImbalanceStrategy: {
      logisticRegression: 'Inverse-frequency class-weighted binary cross-entropy loss applied during gradient descent',
      randomForest: 'Training-split-only minority class bootstrap resampling (0.8:1 ratio) applied strictly after stratified train/cal/test split',
    },
    randomForest: rfEval,
    logisticRegression: lrEval,
  };

  return {
    cleanedCustomers: cleaned,
    bundle: {
      preprocessing,
      logisticRegression: lrModel.toJSON(),
      randomForest: rfModel.toJSON(),
      evaluation,
      qualityStats: stats,
    },
  };
}

export function scoreSingleCustomer(
  customer: CustomerRecord,
  events: InteractionEvent[],
  bundle: TrainedBundle,
  settings: AppSettings = DEFAULT_SETTINGS,
  lrInstance?: LogisticRegressionClassifier,
  rfInstance?: RandomForestModel
): EnrichedCustomer {
  const lr = lrInstance ?? new LogisticRegressionClassifier(bundle.logisticRegression);
  const rf = rfInstance ?? new RandomForestModel(bundle.randomForest);

  const missingFields = getMissingFields(customer);
  const hasIncomplete = missingFields.length > 0;
  const eng = extractRawEngineeredFeatures(customer, events, REFERENCE_DATE_STR);
  const { clippedVector, scaledVector } = transformFeatures(eng, bundle.preprocessing);

  const rfRaw = rf.predictRawSingle(clippedVector);
  const rfCal = rf.predictCalibratedSingle(clippedVector);
  const lrRaw = lr.predictRawSingle(scaledVector);
  const lrCal = lr.predictCalibratedSingle(scaledVector);

  const activeModel: ModelType = settings.preferredModel;
  const activeRaw = activeModel === 'random_forest' ? rfRaw : lrRaw;
  const activeCal = activeModel === 'random_forest' ? rfCal : lrCal;
  const chosenProb = settings.useCalibratedProbabilities ? activeCal : activeRaw;
  const probPct = Number((chosenProb * 100).toFixed(1));

  const priority = determineLeadPriority(probPct, settings);
  const activityStatus = determineActivityStatus(customer, missingFields, settings);
  const suggestedAction = deriveSuggestedAction(priority, activityStatus, hasIncomplete);

  const computedEngScore =
    customer.engagement_score !== null
      ? customer.engagement_score
      : Number((eng.customer_engagement_score * 100).toFixed(1));

  return {
    ...customer,
    engagement_score: computedEngScore,
    customer_activity_status: activityStatus,
    raw_probability: Number((activeRaw * 100).toFixed(1)),
    calibrated_probability: Number((activeCal * 100).toFixed(1)),
    rf_raw_probability: Number((rfRaw * 100).toFixed(1)),
    rf_calibrated_probability: Number((rfCal * 100).toFixed(1)),
    lr_raw_probability: Number((lrRaw * 100).toFixed(1)),
    lr_calibrated_probability: Number((lrCal * 100).toFixed(1)),
    predicted_class: chosenProb >= 0.5 ? 1 : 0,
    lead_priority: priority,
    model_used: activeModel,
    prediction_timestamp: new Date().toISOString(),
    has_incomplete_history: hasIncomplete,
    missing_fields: missingFields,
    data_quality_notes: hasIncomplete
      ? `Incomplete interaction history (${missingFields.length} missing fields: ${missingFields.join(', ')}). Imputed with training medians; manual review advised.`
      : 'Complete historical interaction record.',
    suggested_action: suggestedAction,
    engineered_features: eng,
  };
}

export function scoreAllCustomers(
  customers: CustomerRecord[],
  interactionsByCustomer: Map<string, InteractionEvent[]>,
  bundle: TrainedBundle,
  settings: AppSettings = DEFAULT_SETTINGS
): EnrichedCustomer[] {
  const lr = new LogisticRegressionClassifier(bundle.logisticRegression);
  const rf = new RandomForestModel(bundle.randomForest);

  // Batch RF prediction for maximum throughput on 5,500+ rows
  const engList = customers.map((c) =>
    extractRawEngineeredFeatures(
      c,
      interactionsByCustomer.get(c.customer_id),
      REFERENCE_DATE_STR
    )
  );
  const transformed = engList.map((e) => transformFeatures(e, bundle.preprocessing));
  const clippedMatrix = transformed.map((t) => t.clippedVector);
  const scaledMatrix = transformed.map((t) => t.scaledVector);

  const rfRaws = rf.predictRawBatch(clippedMatrix);
  const rfCals = rf.predictCalibratedBatch(clippedMatrix);
  const lrRaws = lr.predictRawBatch(scaledMatrix);
  const lrCals = lr.predictCalibratedBatch(scaledMatrix);

  const nowIso = new Date().toISOString();
  const activeModel = settings.preferredModel;

  return customers.map((c, idx) => {
    const missingFields = getMissingFields(c);
    const hasIncomplete = missingFields.length > 0;
    const eng = engList[idx];
    const rfRaw = rfRaws[idx];
    const rfCal = rfCals[idx];
    const lrRaw = lrRaws[idx];
    const lrCal = lrCals[idx];

    const activeRaw = activeModel === 'random_forest' ? rfRaw : lrRaw;
    const activeCal = activeModel === 'random_forest' ? rfCal : lrCal;
    const chosenProb = settings.useCalibratedProbabilities ? activeCal : activeRaw;
    const probPct = Number((chosenProb * 100).toFixed(1));

    const priority = determineLeadPriority(probPct, settings);
    const activityStatus = determineActivityStatus(c, missingFields, settings);
    const suggestedAction = deriveSuggestedAction(priority, activityStatus, hasIncomplete);
    const computedEngScore =
      c.engagement_score !== null
        ? c.engagement_score
        : Number((eng.customer_engagement_score * 100).toFixed(1));

    return {
      ...c,
      engagement_score: computedEngScore,
      customer_activity_status: activityStatus,
      raw_probability: Number((activeRaw * 100).toFixed(1)),
      calibrated_probability: Number((activeCal * 100).toFixed(1)),
      rf_raw_probability: Number((rfRaw * 100).toFixed(1)),
      rf_calibrated_probability: Number((rfCal * 100).toFixed(1)),
      lr_raw_probability: Number((lrRaw * 100).toFixed(1)),
      lr_calibrated_probability: Number((lrCal * 100).toFixed(1)),
      predicted_class: chosenProb >= 0.5 ? 1 : 0,
      lead_priority: priority,
      model_used: activeModel,
      prediction_timestamp: nowIso,
      has_incomplete_history: hasIncomplete,
      missing_fields: missingFields,
      data_quality_notes: hasIncomplete
        ? `Incomplete interaction history (${missingFields.length} missing fields: ${missingFields.join(', ')}). Imputed with training medians; manual review advised.`
        : 'Complete historical interaction record.',
      suggested_action: suggestedAction,
      engineered_features: eng,
    };
  });
}

export function explainCustomerPrediction(
  customer: CustomerRecord,
  events: InteractionEvent[],
  bundle: TrainedBundle,
  model: ModelType,
  settings: AppSettings = DEFAULT_SETTINGS
): PredictionExplanation {
  const missingFields = getMissingFields(customer);
  const eng = extractRawEngineeredFeatures(customer, events, REFERENCE_DATE_STR);
  const { clippedVector, scaledVector } = transformFeatures(eng, bundle.preprocessing);

  const lr = new LogisticRegressionClassifier(bundle.logisticRegression);
  const rf = new RandomForestModel(bundle.randomForest);

  let rawProb: number;
  let calProb: number;
  let contributions;
  let methodName: string;
  let methodDisclaimer: string;

  if (model === 'logistic_regression') {
    rawProb = lr.predictRawSingle(scaledVector);
    calProb = lr.predictCalibratedSingle(scaledVector);
    contributions = lr.explainInstance(scaledVector, clippedVector);
    methodName = 'Exact Linear Log-Odds Attribution (w_j × x_scaled_j)';
    methodDisclaimer =
      'Logistic Regression contributions are exact additive log-odds terms derived directly from the trained model coefficients and standardized feature values.';
  } else {
    rawProb = rf.predictRawSingle(clippedVector);
    calProb = rf.predictCalibratedSingle(clippedVector);
    contributions = rf.explainInstanceLocalSensitivity(clippedVector);
    methodName = 'Local Perturbation Sensitivity (Marginal Feature Impact vs. Training Median)';
    methodDisclaimer =
      'Note: This is a genuine local sensitivity analysis (change in calibrated Random Forest probability when replacing each feature with the training median). It is not TreeSHAP, and feature interactions mean individual deltas do not sum linearly to the total probability.';
  }

  const chosenPct = Number(
    ((settings.useCalibratedProbabilities ? calProb : rawProb) * 100).toFixed(1)
  );
  const priority = determineLeadPriority(chosenPct, settings);

  return {
    customer_id: customer.customer_id,
    model,
    methodName,
    methodDisclaimer,
    rawProbability: Number((rawProb * 100).toFixed(1)),
    calibratedProbability: Number((calProb * 100).toFixed(1)),
    priority,
    positiveFactors: contributions.filter((c) => c.direction === 'positive').slice(0, 6),
    negativeFactors: contributions.filter((c) => c.direction === 'negative').slice(0, 6),
    dataQualityWarning:
      missingFields.length > 0
        ? `Incomplete history detected (${missingFields.join(', ')}). Missing values were imputed from training medians; interpret predicted probability with caution.`
        : null,
  };
}

export function runDisengagementSimulation(
  baseCustomer: CustomerRecord,
  baseEvents: InteractionEvent[],
  bundle: TrainedBundle,
  settings: AppSettings = DEFAULT_SETTINGS
): DisengagementSimulationReport {
  const modelToUse = settings.preferredModel;
  const lr = new LogisticRegressionClassifier(bundle.logisticRegression);
  const rf = new RandomForestModel(bundle.randomForest);

  const initialScored = scoreSingleCustomer(baseCustomer, baseEvents, bundle, settings, lr, rf);

  let simCustomer: CustomerRecord = { ...baseCustomer };
  let simEvents: InteractionEvent[] = [...baseEvents];
  const steps: SimulationStepResult[] = [];

  const eventsSpec = [
    {
      stepNumber: 1,
      eventTitle: 'Stops replying to WhatsApp messages',
      eventDescription: '4 consecutive outbound WhatsApp check-ins sent with 0 customer replies.',
      channel: 'whatsapp' as const,
      outcome: 'unanswered' as const,
      mutate: (c: CustomerRecord, evs: InteractionEvent[]) => {
        c.total_messages_sent = (c.total_messages_sent ?? 0) + 4;
        c.days_since_last_interaction = (c.days_since_last_interaction ?? 3) + 6;
        c.engagement_score = null; // Force recalculation from engineered features
        for (let k = 0; k < 4; k++) {
          evs.push({
            id: `SIM-${c.customer_id}-S1-${k}`,
            customer_id: c.customer_id,
            timestamp: new Date(Date.parse(`${REFERENCE_DATE_STR}T10:00:00Z`) - (6 - k) * 86400000).toISOString(),
            channel: 'whatsapp',
            direction: 'outbound',
            outcome: 'unanswered',
            duration_minutes: 0,
            response_time_minutes: null,
            notes: 'Simulated unanswered WhatsApp follow-up',
          });
        }
      },
    },
    {
      stepNumber: 2,
      eventTitle: 'Misses scheduled follow-up calls',
      eventDescription: '3 follow-up call attempts went unanswered/missed; follow-up success ratio declines.',
      channel: 'phone' as const,
      outcome: 'missed' as const,
      mutate: (c: CustomerRecord, evs: InteractionEvent[]) => {
        c.follow_up_count = (c.follow_up_count ?? 0) + 3;
        c.days_since_last_interaction = (c.days_since_last_interaction ?? 9) + 7;
        c.engagement_score = null;
        for (let k = 0; k < 3; k++) {
          evs.push({
            id: `SIM-${c.customer_id}-S2-${k}`,
            customer_id: c.customer_id,
            timestamp: new Date(Date.parse(`${REFERENCE_DATE_STR}T11:00:00Z`) - (4 - k) * 86400000).toISOString(),
            channel: 'phone',
            direction: 'outbound',
            outcome: 'missed',
            duration_minutes: 0,
            response_time_minutes: null,
            notes: 'Simulated missed scheduled discovery follow-up call',
          });
        }
      },
    },
    {
      stepNumber: 3,
      eventTitle: 'Response latency spikes dramatically',
      eventDescription: 'Average response time degrades from rapid reply to 640 minutes (~10.5 hours).',
      channel: 'email' as const,
      outcome: 'unanswered' as const,
      mutate: (c: CustomerRecord) => {
        c.average_response_time_minutes = Math.max(640, (c.average_response_time_minutes ?? 20) * 18);
        c.engagement_score = null;
      },
    },
    {
      stepNumber: 4,
      eventTitle: 'Email & product engagement drops',
      eventDescription: 'No recent website revisits, interest score softens, and 2 more follow-ups go unanswered.',
      channel: 'email' as const,
      outcome: 'unanswered' as const,
      mutate: (c: CustomerRecord) => {
        c.follow_up_count = (c.follow_up_count ?? 0) + 2;
        c.total_messages_sent = (c.total_messages_sent ?? 0) + 3;
        c.product_interest_level = clamp((c.product_interest_level ?? 8) - 4, 1, 10);
        c.days_since_last_interaction = (c.days_since_last_interaction ?? 16) + 12;
        c.engagement_score = null;
      },
    },
    {
      stepNumber: 5,
      eventTitle: 'Extended inactivity crosses dormant threshold',
      eventDescription: 'Customer remains silent for an additional 24 days (crossing >45 days inactive).',
      channel: 'whatsapp' as const,
      outcome: 'unanswered' as const,
      mutate: (c: CustomerRecord) => {
        c.days_since_last_interaction = (c.days_since_last_interaction ?? 28) + 24;
        c.engagement_score = null;
      },
    },
  ];

  let prevProb = settings.useCalibratedProbabilities
    ? initialScored.calibrated_probability
    : initialScored.raw_probability;

  for (const spec of eventsSpec) {
    spec.mutate(simCustomer, simEvents);
    const scored = scoreSingleCustomer(simCustomer, simEvents, bundle, settings, lr, rf);
    const eng = scored.engineered_features!;
    const currentProb = settings.useCalibratedProbabilities
      ? scored.calibrated_probability
      : scored.raw_probability;
    const delta = Number((currentProb - prevProb).toFixed(1));

    const modelNote =
      delta < 0
        ? `Trained ${modelToUse === 'random_forest' ? 'Random Forest' : 'Logistic Regression'} lowered probability by ${Math.abs(delta)} pp due to lower response rate (${(eng.message_response_rate * 100).toFixed(0)}%), lower follow-up success (${(eng.follow_up_success_rate * 100).toFixed(0)}%), and ${scored.days_since_last_interaction}d inactivity.`
        : delta === 0
          ? `Model probability held steady at ${currentProb}% (tree split thresholds or feature boundary did not cross a decision boundary on this step).`
          : `Model probability increased by +${delta} pp despite the event because competing historical signals outweighed this incremental change inside the trained model.`;

    prevProb = currentProb;

    steps.push({
      stepNumber: spec.stepNumber,
      eventTitle: spec.eventTitle,
      eventDescription: spec.eventDescription,
      channel: spec.channel,
      outcome: spec.outcome,
      rawProbability: scored.raw_probability,
      calibratedProbability: scored.calibrated_probability,
      engagementScore: scored.engagement_score ?? 0,
      leadPriority: scored.lead_priority,
      activityStatus: scored.customer_activity_status,
      daysInactive: scored.days_since_last_interaction ?? 0,
      messageResponseRate: Number((eng.message_response_rate * 100).toFixed(1)),
      followUpSuccessRate: Number((eng.follow_up_success_rate * 100).toFixed(1)),
      modelNote,
    });
  }

  const finalStep = steps[steps.length - 1];
  const initialProbVal = settings.useCalibratedProbabilities
    ? initialScored.calibrated_probability
    : initialScored.raw_probability;
  const finalProbVal = settings.useCalibratedProbabilities
    ? finalStep.calibratedProbability
    : finalStep.rawProbability;

  const summaryExplanation =
    finalProbVal < initialProbVal
      ? `Across 5 simulated disengagement events, recalculated engineered features drove the trained ${modelToUse === 'random_forest' ? 'Random Forest' : 'Logistic Regression'} conversion probability from ${initialProbVal}% (${initialScored.lead_priority}) down to ${finalProbVal}% (${finalStep.leadPriority}), shifting status from ${initialScored.customer_activity_status} to ${finalStep.activityStatus}.`
      : `After recalculating engineered features across all 5 events, the trained ${modelToUse === 'random_forest' ? 'Random Forest' : 'Logistic Regression'} predicted ${finalProbVal}% (from ${initialProbVal}%) because historical call depth and initial product interest partially offset recent inactivity in the learned decision surface.`;

  return {
    customer_id: baseCustomer.customer_id,
    customer_name: baseCustomer.customer_name,
    modelUsed: modelToUse,
    before: {
      rawProbability: initialScored.raw_probability,
      calibratedProbability: initialScored.calibrated_probability,
      engagementScore: initialScored.engagement_score ?? 0,
      leadPriority: initialScored.lead_priority,
      activityStatus: initialScored.customer_activity_status,
      daysInactive: initialScored.days_since_last_interaction ?? 0,
    },
    after: {
      rawProbability: finalStep.rawProbability,
      calibratedProbability: finalStep.calibratedProbability,
      engagementScore: finalStep.engagementScore,
      leadPriority: finalStep.leadPriority,
      activityStatus: finalStep.activityStatus,
      daysInactive: finalStep.daysInactive,
    },
    steps,
    summaryExplanation,
  };
}
