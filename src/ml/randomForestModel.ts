import { RandomForestClassifier } from 'ml-random-forest';
import { FEATURE_KEYS, FEATURE_LABELS } from './cleaningAndFeatures';
import { applyPlattScaling, fitPlattScaling, type PlattParams } from './logisticRegression';
import { SeededPRNG, clamp } from './prng';
import type { FeatureContribution } from './types';

export interface RandomForestModelData {
  rfJson: Record<string, unknown>;
  platt: PlattParams;
  trainMedians: number[];
  permutationImportance: { feature: string; label: string; importance: number; direction: 'mixed' }[];
}

export class RandomForestModel {
  private rf: RandomForestClassifier;
  platt: PlattParams;
  trainMedians: number[];
  permutationImportance: { feature: string; label: string; importance: number; direction: 'mixed' }[];

  constructor(data?: RandomForestModelData) {
    if (data) {
      this.rf = RandomForestClassifier.load(data.rfJson);
      this.platt = { ...data.platt };
      this.trainMedians = [...data.trainMedians];
      this.permutationImportance = [...data.permutationImportance];
    } else {
      this.rf = new RandomForestClassifier({
        nEstimators: 25,
        maxFeatures: 0.35,
        maxSamples: 0.35,
        replacement: true,
        useSampleBagging: true,
        noOOB: true,
        seed: 42,
        treeOptions: {
          maxDepth: 7,
          minNumSamples: 20,
        },
      });
      this.platt = { a: 1, b: 0 };
      this.trainMedians = new Array(FEATURE_KEYS.length).fill(0);
      this.permutationImportance = [];
    }
  }

  train(
    XTrainClipped: number[][],
    yTrain: number[],
    trainMedians: number[],
    seed: number = 42
  ): void {
    this.trainMedians = [...trainMedians];
    // Handle class imbalance strictly INSIDE the training split via controlled minority oversampling (capped at 1:1.3 ratio)
    const rng = new SeededPRNG(seed);
    const posIdx: number[] = [];
    const negIdx: number[] = [];
    for (let i = 0; i < yTrain.length; i++) {
      if (yTrain[i] === 1) posIdx.push(i);
      else negIdx.push(i);
    }

    const balancedX: number[][] = [];
    const balancedY: number[] = [];

    for (let i = 0; i < yTrain.length; i++) {
      balancedX.push(XTrainClipped[i]);
      balancedY.push(yTrain[i]);
    }

    if (posIdx.length > 0 && negIdx.length > posIdx.length) {
      const targetPos = Math.round(negIdx.length * 0.8);
      const extraNeeded = Math.max(0, targetPos - posIdx.length);
      for (let k = 0; k < extraNeeded; k++) {
        const idx = rng.pick(posIdx);
        balancedX.push(XTrainClipped[idx]);
        balancedY.push(1);
      }
    }

    // Shuffle training rows
    const order = rng.shuffle(Array.from({ length: balancedX.length }, (_, i) => i));
    const XShuffled = order.map((idx) => balancedX[idx]);
    const yShuffled = order.map((idx) => balancedY[idx]);

    this.rf = new RandomForestClassifier({
      nEstimators: 25,
      maxFeatures: 0.35,
      maxSamples: 0.35,
      replacement: true,
      useSampleBagging: true,
      noOOB: true,
      seed,
      treeOptions: {
        maxDepth: 7,
        minNumSamples: 20,
      },
    });
    this.rf.train(XShuffled, yShuffled);
  }

  fitCalibration(XCalClipped: number[][], yCal: number[]): void {
    const raw = this.predictRawBatch(XCalClipped);
    this.platt = fitPlattScaling(raw, yCal);
  }

  predictRawSingle(xClipped: number[]): number {
    const probs = this.rf.predictProbability([xClipped], 1);
    const p = Number.isFinite(probs[0]) ? probs[0] : 0.5;
    return clamp(p, 0.001, 0.999);
  }

  predictCalibratedSingle(xClipped: number[]): number {
    return applyPlattScaling(this.predictRawSingle(xClipped), this.platt);
  }

  predictRawBatch(XClipped: number[][]): number[] {
    if (XClipped.length === 0) return [];
    const probs = this.rf.predictProbability(XClipped, 1);
    return probs.map((p) => clamp(Number.isFinite(p) ? p : 0.5, 0.001, 0.999));
  }

  predictCalibratedBatch(XClipped: number[][]): number[] {
    return this.predictRawBatch(XClipped).map((p) => applyPlattScaling(p, this.platt));
  }

  computePermutationImportance(
    XTestClipped: number[][],
    yTest: number[],
    computeRocAuc: (probs: number[], y: number[]) => number,
    seed: number = 99
  ): { feature: string; label: string; importance: number; direction: 'mixed' }[] {
    // Subsample up to 700 test rows for fast accurate permutation importance
    const maxEval = Math.min(700, XTestClipped.length);
    const XSub = XTestClipped.slice(0, maxEval);
    const ySub = yTest.slice(0, maxEval);
    const baseProbs = this.predictRawBatch(XSub);
    const baseAuc = computeRocAuc(baseProbs, ySub);

    const rng = new SeededPRNG(seed);
    const results: { feature: string; label: string; importance: number; direction: 'mixed' }[] = [];

    for (let j = 0; j < FEATURE_KEYS.length; j++) {
      const key = FEATURE_KEYS[j];
      const permOrder = rng.shuffle(Array.from({ length: maxEval }, (_, i) => i));
      const XPerm = XSub.map((row, idx) => {
        const copy = [...row];
        copy[j] = XSub[permOrder[idx]][j];
        return copy;
      });
      const permProbs = this.predictRawBatch(XPerm);
      const permAuc = computeRocAuc(permProbs, ySub);
      const drop = Math.max(0, baseAuc - permAuc);
      results.push({
        feature: key,
        label: FEATURE_LABELS[key] ?? key,
        importance: drop,
        direction: 'mixed',
      });
    }

    const maxDrop = Math.max(1e-6, ...results.map((r) => r.importance));
    this.permutationImportance = results
      .map((r) => ({ ...r, importance: Number((r.importance / maxDrop).toFixed(4)) }))
      .sort((a, b) => b.importance - a.importance);

    return this.permutationImportance;
  }

  explainInstanceLocalSensitivity(xClipped: number[]): FeatureContribution[] {
    // Genuine local marginal perturbation sensitivity:
    // Measures change in model predicted probability when feature j is replaced with the training-set median baseline.
    const baseProb = this.predictCalibratedSingle(xClipped);
    const contributions: FeatureContribution[] = [];

    for (let j = 0; j < FEATURE_KEYS.length; j++) {
      const key = FEATURE_KEYS[j];
      const val = xClipped[j];
      if (key.startsWith('cat_') && val === 0) continue;

      const perturbed = [...xClipped];
      perturbed[j] = this.trainMedians[j] ?? 0;
      const perturbedProb = this.predictCalibratedSingle(perturbed);
      const delta = baseProb - perturbedProb; // Positive means this customer's value increases predicted probability vs baseline
      const label = FEATURE_LABELS[key] ?? key;

      contributions.push({
        feature: key,
        label,
        value: Number(val.toFixed(3)),
        contribution: Number((delta * 100).toFixed(2)), // percentage points impact
        direction: delta >= 0 ? 'positive' : 'negative',
        explanation:
          delta >= 0
            ? `${label} (${val.toFixed(2)}) raises predicted probability by +${(delta * 100).toFixed(1)} pp vs. median baseline`
            : `${label} (${val.toFixed(2)}) lowers predicted probability by ${(delta * 100).toFixed(1)} pp vs. median baseline`,
      });
    }

    return contributions.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  }

  toJSON(): RandomForestModelData {
    return {
      rfJson: this.rf.toJSON(),
      platt: this.platt,
      trainMedians: this.trainMedians,
      permutationImportance: this.permutationImportance,
    };
  }
}
