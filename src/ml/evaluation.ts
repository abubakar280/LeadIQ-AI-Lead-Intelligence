import { SeededPRNG } from './prng';
import type {
  CalibrationBin,
  ConfusionMatrix,
  CurvePoint,
  CustomerRecord,
  EngineeredFeatureValues,
  EnquiryCategory,
  ErrorCaseSample,
  ModelType,
  SegmentFairnessMetric,
  SingleModelEvaluation,
} from './types';

export interface StratifiedSplits {
  trainIdx: number[];
  calIdx: number[];
  testIdx: number[];
}

export function stratifiedSplit(
  y: number[],
  trainFrac: number = 0.65,
  calFrac: number = 0.15,
  seed: number = 2026
): StratifiedSplits {
  const rng = new SeededPRNG(seed);
  const pos: number[] = [];
  const neg: number[] = [];
  for (let i = 0; i < y.length; i++) {
    if (y[i] === 1) pos.push(i);
    else neg.push(i);
  }

  const posShuf = rng.shuffle(pos);
  const negShuf = rng.shuffle(neg);

  const splitGroup = (arr: number[]) => {
    const nTrain = Math.floor(arr.length * trainFrac);
    const nCal = Math.floor(arr.length * calFrac);
    return {
      tr: arr.slice(0, nTrain),
      ca: arr.slice(nTrain, nTrain + nCal),
      te: arr.slice(nTrain + nCal),
    };
  };

  const pS = splitGroup(posShuf);
  const nS = splitGroup(negShuf);

  return {
    trainIdx: rng.shuffle([...pS.tr, ...nS.tr]),
    calIdx: rng.shuffle([...pS.ca, ...nS.ca]),
    testIdx: rng.shuffle([...pS.te, ...nS.te]),
  };
}

export function computeConfusionMatrix(
  probs: number[],
  yTrue: number[],
  threshold: number = 0.5
): ConfusionMatrix {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (let i = 0; i < yTrue.length; i++) {
    const pred = probs[i] >= threshold ? 1 : 0;
    const actual = yTrue[i];
    if (pred === 1 && actual === 1) tp++;
    else if (pred === 1 && actual === 0) fp++;
    else if (pred === 0 && actual === 0) tn++;
    else fn++;
  }
  return { tp, fp, tn, fn };
}

export function computeClassificationMetrics(cm: ConfusionMatrix) {
  const total = Math.max(1, cm.tp + cm.fp + cm.tn + cm.fn);
  const accuracy = (cm.tp + cm.tn) / total;
  const precision = cm.tp + cm.fp > 0 ? cm.tp / (cm.tp + cm.fp) : 0;
  const recall = cm.tp + cm.fn > 0 ? cm.tp / (cm.tp + cm.fn) : 0;
  const f1Score = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  return { accuracy, precision, recall, f1Score };
}

export function computeRocCurveAndAuc(
  probs: number[],
  yTrue: number[]
): { rocCurve: CurvePoint[]; rocAuc: number } {
  const totalPos = yTrue.reduce((s, y) => s + (y === 1 ? 1 : 0), 0);
  const totalNeg = yTrue.length - totalPos;
  if (totalPos === 0 || totalNeg === 0) {
    return {
      rocCurve: [
        { x: 0, y: 0, threshold: 1 },
        { x: 1, y: 1, threshold: 0 },
      ],
      rocAuc: 0.5,
    };
  }

  const pairs = probs
    .map((p, idx) => ({ p, y: yTrue[idx] }))
    .sort((a, b) => b.p - a.p);

  const allPoints: CurvePoint[] = [{ x: 0, y: 0, threshold: 1.0 }];
  let tp = 0;
  let fp = 0;

  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i].y === 1) tp++;
    else fp++;
    if (i === pairs.length - 1 || pairs[i].p !== pairs[i + 1].p) {
      allPoints.push({
        x: fp / totalNeg,
        y: tp / totalPos,
        threshold: pairs[i].p,
      });
    }
  }

  // Trapezoidal AUC over full curve
  let auc = 0;
  for (let i = 1; i < allPoints.length; i++) {
    auc += ((allPoints[i].x - allPoints[i - 1].x) * (allPoints[i].y + allPoints[i - 1].y)) / 2;
  }

  // Downsample to <= 55 points for crisp chart rendering while preserving endpoints
  const step = Math.max(1, Math.floor(allPoints.length / 50));
  const sampled = allPoints.filter((_, i) => i === 0 || i === allPoints.length - 1 || i % step === 0);

  return {
    rocCurve: sampled.map((pt) => ({
      x: Number(pt.x.toFixed(4)),
      y: Number(pt.y.toFixed(4)),
      threshold: Number(pt.threshold.toFixed(3)),
    })),
    rocAuc: Number(auc.toFixed(4)),
  };
}

export function computePrCurveAndAuc(
  probs: number[],
  yTrue: number[]
): { prCurve: CurvePoint[]; prAuc: number } {
  const totalPos = yTrue.reduce((s, y) => s + (y === 1 ? 1 : 0), 0);
  if (totalPos === 0) {
    return { prCurve: [{ x: 0, y: 1, threshold: 1 }], prAuc: 0 };
  }

  const pairs = probs
    .map((p, idx) => ({ p, y: yTrue[idx] }))
    .sort((a, b) => b.p - a.p);

  const allPoints: CurvePoint[] = [{ x: 0, y: 1, threshold: 1 }];
  let tp = 0;
  let fp = 0;

  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i].y === 1) tp++;
    else fp++;
    if (i === pairs.length - 1 || pairs[i].p !== pairs[i + 1].p) {
      const recall = tp / totalPos;
      const precision = tp / (tp + fp);
      allPoints.push({
        x: recall,
        y: precision,
        threshold: pairs[i].p,
      });
    }
  }

  let prAuc = 0;
  for (let i = 1; i < allPoints.length; i++) {
    prAuc += ((allPoints[i].x - allPoints[i - 1].x) * (allPoints[i].y + allPoints[i - 1].y)) / 2;
  }

  const step = Math.max(1, Math.floor(allPoints.length / 50));
  const sampled = allPoints.filter((_, i) => i === 0 || i === allPoints.length - 1 || i % step === 0);

  return {
    prCurve: sampled.map((pt) => ({
      x: Number(pt.x.toFixed(4)),
      y: Number(pt.y.toFixed(4)),
      threshold: Number(pt.threshold.toFixed(3)),
    })),
    prAuc: Number(prAuc.toFixed(4)),
  };
}

export function computeBrierScore(probs: number[], yTrue: number[]): number {
  if (probs.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < probs.length; i++) {
    const diff = probs[i] - yTrue[i];
    sum += diff * diff;
  }
  return Number((sum / probs.length).toFixed(4));
}

export function computeCalibration(
  rawProbs: number[],
  calProbs: number[],
  yTrue: number[],
  bins: number = 10
): { calibrationCurve: CalibrationBin[]; eceRaw: number; eceCalibrated: number } {
  const n = yTrue.length;
  const curve: CalibrationBin[] = [];
  let eceRaw = 0;
  let eceCalibrated = 0;

  for (let b = 0; b < bins; b++) {
    const low = b / bins;
    const high = (b + 1) / bins;
    const indices: number[] = [];
    for (let i = 0; i < n; i++) {
      const p = calProbs[i];
      if (b === bins - 1 ? p >= low && p <= high : p >= low && p < high) {
        indices.push(i);
      }
    }
    if (indices.length === 0) continue;

    const meanRaw = indices.reduce((s, idx) => s + rawProbs[idx], 0) / indices.length;
    const meanCal = indices.reduce((s, idx) => s + calProbs[idx], 0) / indices.length;
    const obs = indices.reduce((s, idx) => s + yTrue[idx], 0) / indices.length;

    eceRaw += (indices.length / Math.max(1, n)) * Math.abs(meanRaw - obs);
    eceCalibrated += (indices.length / Math.max(1, n)) * Math.abs(meanCal - obs);

    curve.push({
      binLabel: `${Math.round(low * 100)}–${Math.round(high * 100)}%`,
      meanPredictedRaw: Number(meanRaw.toFixed(4)),
      meanPredictedCalibrated: Number(meanCal.toFixed(4)),
      observedFraction: Number(obs.toFixed(4)),
      count: indices.length,
    });
  }

  return {
    calibrationCurve: curve,
    eceRaw: Number(eceRaw.toFixed(4)),
    eceCalibrated: Number(eceCalibrated.toFixed(4)),
  };
}

export function buildSingleModelEvaluation(params: {
  model: ModelType;
  modelLabel: string;
  testCustomers: CustomerRecord[];
  testFeatures: EngineeredFeatureValues[];
  yTest: number[];
  rawProbs: number[];
  calProbs: number[];
  featureImportance: { feature: string; label: string; importance: number; direction?: 'positive' | 'negative' | 'mixed' }[];
}): SingleModelEvaluation {
  const {
    model,
    modelLabel,
    testCustomers,
    testFeatures,
    yTest,
    rawProbs,
    calProbs,
    featureImportance,
  } = params;

  const cm = computeConfusionMatrix(calProbs, yTest, 0.5);
  const { accuracy, precision, recall, f1Score } = computeClassificationMetrics(cm);
  const { rocCurve, rocAuc } = computeRocCurveAndAuc(calProbs, yTest);
  const { prCurve, prAuc } = computePrCurveAndAuc(calProbs, yTest);
  const brierScoreRaw = computeBrierScore(rawProbs, yTest);
  const brierScoreCalibrated = computeBrierScore(calProbs, yTest);
  const { calibrationCurve, eceRaw, eceCalibrated } = computeCalibration(rawProbs, calProbs, yTest, 10);

  // Sample real False Positives & False Negatives for error analysis
  const falsePositives: ErrorCaseSample[] = [];
  const falseNegatives: ErrorCaseSample[] = [];

  for (let i = 0; i < testCustomers.length; i++) {
    const p = calProbs[i];
    const pred = p >= 0.5 ? 1 : 0;
    const actual = yTest[i];
    const c = testCustomers[i];
    const feat = testFeatures[i];

    if (pred === 1 && actual === 0 && falsePositives.length < 6) {
      falsePositives.push({
        customer_id: c.customer_id,
        customer_name: c.customer_name,
        enquiry_category: c.enquiry_category,
        actual: 0,
        predicted: 1,
        probability: Number((p * 100).toFixed(1)),
        days_since_last_interaction: c.days_since_last_interaction,
        message_response_rate: Number((feat.message_response_rate * 100).toFixed(1)),
        follow_up_success_rate: Number((feat.follow_up_success_rate * 100).toFixed(1)),
        reason_hint:
          feat.message_response_rate > 0.55
            ? 'High surface responsiveness did not convert due to unobserved budget/timing friction'
            : 'Moderate channel signals triggered borderline positive score',
      });
    } else if (pred === 0 && actual === 1 && falseNegatives.length < 6) {
      falseNegatives.push({
        customer_id: c.customer_id,
        customer_name: c.customer_name,
        enquiry_category: c.enquiry_category,
        actual: 1,
        predicted: 0,
        probability: Number((p * 100).toFixed(1)),
        days_since_last_interaction: c.days_since_last_interaction,
        message_response_rate: Number((feat.message_response_rate * 100).toFixed(1)),
        follow_up_success_rate: Number((feat.follow_up_success_rate * 100).toFixed(1)),
        reason_hint:
          c.days_since_last_interaction === null
            ? 'Incomplete interaction history depressed predicted confidence'
            : 'Quiet/low-frequency buyer converted despite sparse digital signals',
      });
    }
  }

  // Segment Fairness Audit across enquiry categories (non-sensitive business segments)
  const categories: EnquiryCategory[] = [
    'Product enquiry',
    'Service enquiry',
    'Pricing enquiry',
    'Consultation',
    'General enquiry',
  ];
  const segmentFairness: SegmentFairnessMetric[] = categories.map((cat) => {
    const idxs: number[] = [];
    for (let i = 0; i < testCustomers.length; i++) {
      if (testCustomers[i].enquiry_category === cat) idxs.push(i);
    }
    const segProbs = idxs.map((i) => calProbs[i]);
    const segY = idxs.map((i) => yTest[i]);
    const segCm = computeConfusionMatrix(segProbs, segY, 0.5);
    const segM = computeClassificationMetrics(segCm);
    const actualPos = segY.reduce((s, v) => s + v, 0);
    const predPos = segProbs.reduce((s, p) => s + (p >= 0.5 ? 1 : 0), 0);

    return {
      segment: cat,
      count: idxs.length,
      actualPositiveRate: idxs.length > 0 ? Number((actualPos / idxs.length).toFixed(4)) : 0,
      predictedPositiveRate: idxs.length > 0 ? Number((predPos / idxs.length).toFixed(4)) : 0,
      accuracy: Number(segM.accuracy.toFixed(4)),
      precision: Number(segM.precision.toFixed(4)),
      recall: Number(segM.recall.toFixed(4)),
      f1: Number(segM.f1Score.toFixed(4)),
    };
  });

  return {
    model,
    modelLabel,
    accuracy: Number(accuracy.toFixed(4)),
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1Score: Number(f1Score.toFixed(4)),
    rocAuc,
    prAuc,
    brierScoreRaw,
    brierScoreCalibrated,
    eceRaw,
    eceCalibrated,
    confusionMatrix: cm,
    rocCurve,
    prCurve,
    calibrationCurve,
    featureImportance,
    falsePositives,
    falseNegatives,
    segmentFairness,
  };
}
