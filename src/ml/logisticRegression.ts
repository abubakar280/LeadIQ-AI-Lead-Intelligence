import { FEATURE_KEYS, FEATURE_LABELS } from './cleaningAndFeatures';
import { clamp, sigmoid } from './prng';
import type { FeatureContribution } from './types';

export interface PlattParams {
  a: number;
  b: number;
}

export interface LogisticRegressionModelData {
  weights: number[];
  bias: number;
  platt: PlattParams;
  l2Lambda: number;
  epochs: number;
}

export function fitPlattScaling(rawProbs: number[], yTrue: number[]): PlattParams {
  // Fit logistic calibration: P_cal = sigmoid(a * logit(p_raw) + b) on held-out calibration set
  let a = 1.0;
  let b = 0.0;
  const n = rawProbs.length;
  if (n < 10) return { a, b };

  const logits = rawProbs.map((p) => {
    const pc = clamp(p, 1e-4, 1 - 1e-4);
    return Math.log(pc / (1 - pc));
  });

  // Target smoothing per Platt (1999)
  const nPos = yTrue.reduce((s, y) => s + y, 0);
  const nNeg = n - nPos;
  const tPos = (nPos + 1) / (nPos + 2);
  const tNeg = 1 / (nNeg + 2);
  const targets = yTrue.map((y) => (y === 1 ? tPos : tNeg));

  const lr = 0.05;
  for (let iter = 0; iter < 250; iter++) {
    let gradA = 0;
    let gradB = 0;
    for (let i = 0; i < n; i++) {
      const pred = sigmoid(a * logits[i] + b);
      const err = pred - targets[i];
      gradA += err * logits[i];
      gradB += err;
    }
    a -= (lr * gradA) / n + 1e-4 * (a - 1);
    b -= (lr * gradB) / n;
  }

  // Ensure monotonic positive slope
  if (!Number.isFinite(a) || a <= 0.05) a = 1.0;
  if (!Number.isFinite(b)) b = 0.0;
  return { a, b };
}

export function applyPlattScaling(rawProb: number, platt: PlattParams): number {
  const pc = clamp(rawProb, 1e-4, 1 - 1e-4);
  const logit = Math.log(pc / (1 - pc));
  return clamp(sigmoid(platt.a * logit + platt.b), 0.001, 0.999);
}

export class LogisticRegressionClassifier {
  weights: number[];
  bias: number;
  platt: PlattParams;
  l2Lambda: number;
  epochs: number;

  constructor(data?: LogisticRegressionModelData) {
    if (data) {
      this.weights = [...data.weights];
      this.bias = data.bias;
      this.platt = { ...data.platt };
      this.l2Lambda = data.l2Lambda;
      this.epochs = data.epochs;
    } else {
      this.weights = [];
      this.bias = 0;
      this.platt = { a: 1, b: 0 };
      this.l2Lambda = 0.01;
      this.epochs = 220;
    }
  }

  train(
    XScaled: number[][],
    y: number[],
    options: { l2Lambda?: number; lr?: number; epochs?: number; balancedWeights?: boolean } = {}
  ): void {
    const n = XScaled.length;
    const d = XScaled[0]?.length ?? 0;
    this.l2Lambda = options.l2Lambda ?? 0.015;
    this.epochs = options.epochs ?? 240;
    const lr = options.lr ?? 0.08;
    const balanced = options.balancedWeights ?? true;

    this.weights = new Array(d).fill(0);
    this.bias = 0;

    // Class weights for imbalanced classification
    const nPos = y.reduce((s, v) => s + (v === 1 ? 1 : 0), 0);
    const nNeg = Math.max(1, n - nPos);
    const wPos = balanced && nPos > 0 ? n / (2 * nPos) : 1;
    const wNeg = balanced && nNeg > 0 ? n / (2 * nNeg) : 1;

    // Adam optimizer state
    const mW = new Array(d).fill(0);
    const vW = new Array(d).fill(0);
    let mB = 0;
    let vB = 0;
    const beta1 = 0.9;
    const beta2 = 0.999;
    const eps = 1e-8;

    for (let epoch = 1; epoch <= this.epochs; epoch++) {
      const gradW = new Array(d).fill(0);
      let gradB = 0;
      let totalWeight = 0;

      for (let i = 0; i < n; i++) {
        const row = XScaled[i];
        let z = this.bias;
        for (let j = 0; j < d; j++) {
          z += this.weights[j] * row[j];
        }
        const p = sigmoid(z);
        const sampleW = y[i] === 1 ? wPos : wNeg;
        const err = (p - y[i]) * sampleW;
        totalWeight += sampleW;
        gradB += err;
        for (let j = 0; j < d; j++) {
          gradW[j] += err * row[j];
        }
      }

      const norm = Math.max(1, totalWeight);
      gradB /= norm;
      mB = beta1 * mB + (1 - beta1) * gradB;
      vB = beta2 * vB + (1 - beta2) * gradB * gradB;
      const mBHat = mB / (1 - Math.pow(beta1, epoch));
      const vBHat = vB / (1 - Math.pow(beta2, epoch));
      this.bias -= (lr * mBHat) / (Math.sqrt(vBHat) + eps);

      for (let j = 0; j < d; j++) {
        const g = gradW[j] / norm + this.l2Lambda * this.weights[j];
        mW[j] = beta1 * mW[j] + (1 - beta1) * g;
        vW[j] = beta2 * vW[j] + (1 - beta2) * g * g;
        const mHat = mW[j] / (1 - Math.pow(beta1, epoch));
        const vHat = vW[j] / (1 - Math.pow(beta2, epoch));
        this.weights[j] -= (lr * mHat) / (Math.sqrt(vHat) + eps);
      }
    }
  }

  fitCalibration(XCalScaled: number[][], yCal: number[]): void {
    const rawProbs = this.predictRawBatch(XCalScaled);
    this.platt = fitPlattScaling(rawProbs, yCal);
  }

  predictRawSingle(xScaled: number[]): number {
    let z = this.bias;
    for (let j = 0; j < this.weights.length; j++) {
      z += this.weights[j] * xScaled[j];
    }
    return sigmoid(z);
  }

  predictCalibratedSingle(xScaled: number[]): number {
    return applyPlattScaling(this.predictRawSingle(xScaled), this.platt);
  }

  predictRawBatch(XScaled: number[][]): number[] {
    return XScaled.map((x) => this.predictRawSingle(x));
  }

  predictCalibratedBatch(XScaled: number[][]): number[] {
    return XScaled.map((x) => this.predictCalibratedSingle(x));
  }

  getGlobalImportance(): { feature: string; label: string; importance: number; direction: 'positive' | 'negative' }[] {
    const items = FEATURE_KEYS.map((key, idx) => {
      const w = this.weights[idx] ?? 0;
      return {
        feature: key,
        label: FEATURE_LABELS[key] ?? key,
        importance: Math.abs(w),
        direction: (w >= 0 ? 'positive' : 'negative') as 'positive' | 'negative',
      };
    });
    const maxImp = Math.max(1e-6, ...items.map((it) => it.importance));
    return items
      .map((it) => ({ ...it, importance: Number((it.importance / maxImp).toFixed(4)) }))
      .sort((a, b) => b.importance - a.importance);
  }

  explainInstance(xScaled: number[], rawClipped: number[]): FeatureContribution[] {
    const contributions: FeatureContribution[] = [];
    for (let j = 0; j < FEATURE_KEYS.length; j++) {
      const key = FEATURE_KEYS[j];
      const w = this.weights[j] ?? 0;
      const contrib = w * xScaled[j];
      const val = rawClipped[j] ?? 0;
      const label = FEATURE_LABELS[key] ?? key;

      if (key.startsWith('cat_') && val === 0) continue; // Only show active category factor

      contributions.push({
        feature: key,
        label,
        value: Number(val.toFixed(3)),
        contribution: Number(contrib.toFixed(4)),
        direction: contrib >= 0 ? 'positive' : 'negative',
        explanation:
          contrib >= 0
            ? `${label} (${val.toFixed(2)}) shifts conversion log-odds up by +${contrib.toFixed(3)}`
            : `${label} (${val.toFixed(2)}) shifts conversion log-odds down by ${contrib.toFixed(3)}`,
      });
    }
    return contributions.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  }

  toJSON(): LogisticRegressionModelData {
    return {
      weights: this.weights,
      bias: this.bias,
      platt: this.platt,
      l2Lambda: this.l2Lambda,
      epochs: this.epochs,
    };
  }
}
