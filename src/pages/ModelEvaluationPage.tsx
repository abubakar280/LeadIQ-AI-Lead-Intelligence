import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import type { ModelEvaluationReport, ModelType } from '../ml/types';

interface ModelEvaluationPageProps {
  onSettingsChanged: () => void;
  refreshToken: number;
}

export const ModelEvaluationPage: React.FC<ModelEvaluationPageProps> = ({
  onSettingsChanged,
  refreshToken,
}) => {
  const [evaluation, setEvaluation] = useState<ModelEvaluationReport | null>(null);
  const [preferredModel, setPreferredModel] = useState<ModelType>('random_forest');
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const loadEval = async () => {
    setLoading(true);
    try {
      const res = await api.getModelEvaluation();
      setEvaluation(res.evaluation);
      setPreferredModel(res.preferredModel);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEval();
  }, [refreshToken]);

  const handleSelectPreferred = async (m: ModelType) => {
    setPreferredModel(m);
    await api.updateSettings({ preferredModel: m });
    setBanner(`Active production model switched to ${m === 'random_forest' ? 'Random Forest' : 'Logistic Regression'} and all customers re-scored.`);
    onSettingsChanged();
  };

  const handleRetrain = async () => {
    setRetraining(true);
    setBanner(null);
    try {
      const res = await api.trainModels();
      setEvaluation(res.evaluation);
      setBanner(res.message);
      onSettingsChanged();
    } finally {
      setRetraining(false);
    }
  };

  if (loading && !evaluation) {
    return (
      <div className="p-8 bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-500">
        Loading held-out test set evaluation metrics...
      </div>
    );
  }

  if (!evaluation) return null;

  const rf = evaluation.randomForest;
  const lr = evaluation.logisticRegression;

  const rocCombined = rf.rocCurve.map((pt, idx) => ({
    fpr: pt.x,
    rfTpr: pt.y,
    lrTpr: lr.rocCurve[Math.min(idx, lr.rocCurve.length - 1)]?.y ?? pt.y,
    diag: pt.x,
  }));

  const prCombined = rf.prCurve.map((pt, idx) => ({
    recall: pt.x,
    rfPrecision: pt.y,
    lrPrecision: lr.prCurve[Math.min(idx, lr.prCurve.length - 1)]?.y ?? pt.y,
  }));

  const classDist = [
    { label: 'Train Converted (1)', count: Math.round(evaluation.trainSize * evaluation.trainPositiveRate) },
    { label: 'Train Not Converted (0)', count: evaluation.trainSize - Math.round(evaluation.trainSize * evaluation.trainPositiveRate) },
    { label: 'Test Converted (1)', count: Math.round(evaluation.testSize * evaluation.testPositiveRate) },
    { label: 'Test Not Converted (0)', count: evaluation.testSize - Math.round(evaluation.testSize * evaluation.testPositiveRate) },
  ];

  const comparisonRows = [
    { metric: 'Accuracy', rfVal: `${(rf.accuracy * 100).toFixed(1)}%`, lrVal: `${(lr.accuracy * 100).toFixed(1)}%`, meaning: 'Overall share of correct predictions on unseen test records.' },
    { metric: 'Precision', rfVal: `${(rf.precision * 100).toFixed(1)}%`, lrVal: `${(lr.precision * 100).toFixed(1)}%`, meaning: 'Share of predicted conversions that actually converted (controls wasted sales effort).' },
    { metric: 'Recall', rfVal: `${(rf.recall * 100).toFixed(1)}%`, lrVal: `${(lr.recall * 100).toFixed(1)}%`, meaning: 'Share of true converters successfully captured (minimizes missed opportunities).' },
    { metric: 'F1-Score', rfVal: `${(rf.f1Score * 100).toFixed(1)}%`, lrVal: `${(lr.f1Score * 100).toFixed(1)}%`, meaning: 'Harmonic mean balancing Precision and Recall under class imbalance.' },
    { metric: 'ROC-AUC', rfVal: rf.rocAuc.toFixed(4), lrVal: lr.rocAuc.toFixed(4), meaning: 'Threshold-independent ranking quality distinguishing converters from non-converters.' },
    { metric: 'PR-AUC', rfVal: rf.prAuc.toFixed(4), lrVal: lr.prAuc.toFixed(4), meaning: 'Area under Precision-Recall curve; sensitive to minority conversion class.' },
    { metric: 'Brier Score (Raw → Calibrated)', rfVal: `${rf.brierScoreRaw} → ${rf.brierScoreCalibrated}`, lrVal: `${lr.brierScoreRaw} → ${lr.brierScoreCalibrated}`, meaning: 'Mean squared probability error (lower is better; measures calibration + sharpness).' },
    { metric: 'ECE (Raw → Calibrated)', rfVal: `${rf.eceRaw} → ${rf.eceCalibrated}`, lrVal: `${lr.eceRaw} → ${lr.eceCalibrated}`, meaning: 'Expected Calibration Error comparing predicted probabilities to observed frequencies.' },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Model Switch */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Held-Out Test Evaluation & Model Comparison
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Stratified Split: {evaluation.trainSize.toLocaleString()} train · {evaluation.calibrationSize.toLocaleString()} calibration · {evaluation.testSize.toLocaleString()} unseen test · Seed {evaluation.seed}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1D2939] rounded-lg">
            <button
              type="button"
              onClick={() => handleSelectPreferred('random_forest')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                preferredModel === 'random_forest'
                  ? 'bg-white dark:bg-[#101828] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Use Random Forest
            </button>
            <button
              type="button"
              onClick={() => handleSelectPreferred('logistic_regression')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                preferredModel === 'logistic_regression'
                  ? 'bg-white dark:bg-[#101828] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Use Logistic Regression
            </button>
          </div>

          <button
            type="button"
            onClick={handleRetrain}
            disabled={retraining}
            className="h-9 px-3.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${retraining ? 'animate-spin' : ''}`} />
            {retraining ? 'Retraining...' : 'Retrain Models'}
          </button>
        </div>
      </div>

      {banner && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {/* A. Model Comparison Table */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            A. Model Comparison Matrix (Unseen Test Set, n = {evaluation.testSize.toLocaleString()})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1D2939]/60 text-slate-500">
                <th className="py-2.5 px-4">Metric</th>
                <th className="py-2.5 px-4">Random Forest</th>
                <th className="py-2.5 px-4">Logistic Regression</th>
                <th className="py-2.5 px-4">Practical Meaning</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {comparisonRows.map((r) => (
                <tr key={r.metric}>
                  <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">{r.metric}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-[#2563EB]">{r.rfVal}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-[#7C3AED]">{r.lrVal}</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{r.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* B. Confusion Matrices */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {[rf, lr].map((m) => (
          <div
            key={m.model}
            className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
              B. Confusion Matrix · {m.modelLabel}
            </h3>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300">True Positive (TP)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-emerald-800 dark:text-emerald-200 mt-1">
                  {m.confusionMatrix.tp}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                <div className="text-[11px] text-amber-700 dark:text-amber-300">False Positive (FP)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-amber-800 dark:text-amber-200 mt-1">
                  {m.confusionMatrix.fp}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900">
                <div className="text-[11px] text-red-700 dark:text-red-300">False Negative (FN)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-red-800 dark:text-red-200 mt-1">
                  {m.confusionMatrix.fn}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#1D2939] border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] text-slate-600 dark:text-slate-300">True Negative (TN)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {m.confusionMatrix.tn}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* C. ROC Curve + D. Precision-Recall Curve */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
            C. ROC Curve (RF AUC {rf.rocAuc} · LR AUC {lr.rocAuc})
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rocCombined} margin={{ top: 10, right: 10, left: -10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                <XAxis dataKey="fpr" type="number" domain={[0, 1]} tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="rfTpr" name="Random Forest" stroke="#2563EB" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="lrTpr" name="Logistic Regression" stroke="#7C3AED" dot={false} strokeWidth={2} />
                <Line type="linear" dataKey="diag" name="Random Baseline" stroke="#94A3B8" strokeDasharray="4 4" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
            D. Precision-Recall Curve (RF PR-AUC {rf.prAuc} · LR PR-AUC {lr.prAuc})
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={prCombined} margin={{ top: 10, right: 10, left: -10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                <XAxis dataKey="recall" type="number" domain={[0, 1]} tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="rfPrecision" name="Random Forest" stroke="#2563EB" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="lrPrecision" name="Logistic Regression" stroke="#7C3AED" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* E. Calibration Plot + F. Class Distribution + G. Feature Importance */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
            E. Calibration Plot (RF Platt-Calibrated)
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rf.calibrationCurve} margin={{ top: 10, right: 10, left: -10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                <XAxis dataKey="binLabel" tick={{ fontSize: 9 }} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="meanPredictedCalibrated" name="Calibrated Pred" stroke="#2563EB" strokeWidth={2} />
                <Line type="monotone" dataKey="meanPredictedRaw" name="Raw Pred" stroke="#F59E0B" strokeWidth={1.5} strokeDasharray="4 4" />
                <Line type="monotone" dataKey="observedFraction" name="Observed Rate" stroke="#16A34A" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
            F. Train / Test Class Distribution
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classDist} margin={{ top: 10, right: 10, left: -10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                <XAxis dataKey="label" tick={{ fontSize: 9 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
            G. Global Feature Importance (Top 8)
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rf.featureImportance.slice(0, 8)}
                layout="vertical"
                margin={{ top: 5, right: 15, left: 20, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                <XAxis type="number" domain={[0, 1]} tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="label" tick={{ fontSize: 9 }} width={115} />
                <Tooltip />
                <Bar dataKey="importance" name="Normalized Perm. Importance" fill="#7C3AED" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* H & I. False Positive & False Negative Analysis + J. Dataset Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            H. False Positive Error Analysis ({preferredModel === 'random_forest' ? 'Random Forest' : 'Logistic Regression'})
          </h3>
          <div className="space-y-2 text-xs">
            {(preferredModel === 'random_forest' ? rf : lr).falsePositives.map((fp) => (
              <div key={fp.customer_id} className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                <div className="flex justify-between font-medium">
                  <span className="font-mono text-[#D97706]">{fp.customer_id} · {fp.customer_name}</span>
                  <span className="font-mono tabular-nums">Pred {fp.probability}% (Actual 0)</span>
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-1">{fp.reason_hint}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            I. False Negative Error Analysis ({preferredModel === 'random_forest' ? 'Random Forest' : 'Logistic Regression'})
          </h3>
          <div className="space-y-2 text-xs">
            {(preferredModel === 'random_forest' ? rf : lr).falseNegatives.map((fn) => (
              <div key={fn.customer_id} className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                <div className="flex justify-between font-medium">
                  <span className="font-mono text-[#DC2626]">{fn.customer_id} · {fn.customer_name}</span>
                  <span className="font-mono tabular-nums">Pred {fn.probability}% (Actual 1)</span>
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-1">{fn.reason_hint}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* J. Class Imbalance & Split Methodology */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 text-xs space-y-2">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          J. Training & Testing Dataset Summary
        </h3>
        <p className="text-slate-600 dark:text-slate-300">
          <span className="font-semibold">Class Imbalance Handling:</span>{' '}
          {evaluation.classImbalanceStrategy.logisticRegression}; {evaluation.classImbalanceStrategy.randomForest}.
        </p>
        <p className="text-slate-600 dark:text-slate-300 tabular-nums">
          Observed positive conversion rate: {(evaluation.trainPositiveRate * 100).toFixed(1)}% (train) vs. {(evaluation.testPositiveRate * 100).toFixed(1)}% (test).
        </p>
      </div>
    </div>
  );
};
