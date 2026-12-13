declare module 'ml-random-forest' {
  export interface RandomForestOptions {
    seed?: number;
    maxFeatures?: number;
    maxSamples?: number;
    replacement?: boolean;
    useSampleBagging?: boolean;
    noOOB?: boolean;
    nEstimators?: number;
    treeOptions?: {
      maxDepth?: number;
      minNumSamples?: number;
      gainFunction?: string;
    };
  }

  export class RandomForestClassifier {
    constructor(options?: RandomForestOptions);
    train(trainingSet: number[][], trainingValues: number[]): void;
    predict(toPredict: number[][]): number[];
    predictProbability(toPredict: number[][], value: number): number[];
    toJSON(): Record<string, unknown>;
    static load(model: Record<string, unknown>): RandomForestClassifier;
  }
}
