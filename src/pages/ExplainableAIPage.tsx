import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Brain, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { FEATURE_DEFINITIONS } from '../ml/cleaningAndFeatures';
import type {
  EnrichedCustomer,
  ModelEvaluationReport,
  ModelType,
  PredictionExplanation,
} from '../ml/types';

interface ExplainableAIPageProps {
  initialCustomerId?: string;
}

export const ExplainableAIPage: React.FC<ExplainableAIPageProps> = ({
  initialCustomerId = 'CUST-1024',
}) => {
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [model, setModel] = useState<ModelType>('random_forest');
  const [customer, setCustomer] = useState<EnrichedCustomer | null>(null);
  const [explanation, setExplanation] = useState<PredictionExplanation | null>(null);
  const [evaluation, setEvaluation] = useState<ModelEvaluationReport | null>(null);
  const [activeTab, setActiveTab] = useState<'local' | 'features' | 'responsible'>('local');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialCustomerId) setCustomerId(initialCustomerId);
  }, [initialCustomerId]);

  useEffect(() => {
    api.getModelEvaluation().then((res) => setEvaluation(res.evaluation)).catch(() => {});
  }, []);

  const loadExplanation = async (cid: string, m: ModelType) => {
    setError(null);
    try {
      const res = await api.getCustomerProfile(cid, m);
      setCustomer(res.customer);
      setExplanation(res.explanation);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Customer ${cid} not found.`);
      setExplanation(null);
    }
  };

  useEffect(() => {
    loadExplanation(customerId, model);
  }, [customerId, model]);

  const activeEval = evaluation
    ? model === 'random_forest'
      ? evaluation.randomForest
      : evaluation.logisticRegression
    : null;

  return (
    <div className="space-y-6">
      {/* Sub-navigation Tabs */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1D2939] rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('local')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              activeTab === 'local'
                ? 'bg-white dark:bg-[#101828] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Customer & Global Explanations
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('features')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              activeTab === 'features'
                ? 'bg-white dark:bg-[#101828] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            12 Engineered Features
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('responsible')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              activeTab === 'responsible'
                ? 'bg-white dark:bg-[#101828] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Responsible AI, Fairness & Leakage
          </button>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            aria-label="Explainable AI customer ID"
            className="h-9 w-32 px-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
          />
          <select
            aria-label="Select model for explanation"
            value={model}
            onChange={(e) => setModel(e.target.value as ModelType)}
            className="h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
          >
            <option value="random_forest">Random Forest</option>
            <option value="logistic_regression">Logistic Regression</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {activeTab === 'local' && explanation && customer && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Individual Customer Attribution */}
            <div className="lg:col-span-7 bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <div className="text-xs font-mono text-[#2563EB] font-semibold">
                    CUSTOMER: {customer.customer_id} ({customer.customer_name})
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    Predicted Conversion Probability: {explanation.calibratedProbability}%
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Raw Model Prob: {explanation.rawProbability}% · Priority: <span className="font-semibold">{explanation.priority}</span>
                  </div>
                </div>
                <Brain className="w-6 h-6 text-[#7C3AED] shrink-0" />
              </div>

              {explanation.dataQualityWarning && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{explanation.dataQualityWarning}</span>
                </div>
              )}

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#1D2939] text-xs space-y-1">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Attribution Method: {explanation.methodName}
                </div>
                <p className="text-slate-600 dark:text-slate-300">
                  {explanation.methodDisclaimer}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-[#16A34A]">
                    Positive Contributing Factors
                  </h3>
                  {explanation.positiveFactors.map((f) => (
                    <div key={f.feature} className="p-2.5 rounded-lg border border-emerald-200/70 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 text-xs">
                      <div className="flex justify-between font-semibold">
                        <span>{f.label}</span>
                        <span className="font-mono tabular-nums text-[#16A34A]">
                          +{f.contribution}{model === 'random_forest' ? ' pp' : ''}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {f.explanation}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-[#DC2626]">
                    Negative Contributing Factors
                  </h3>
                  {explanation.negativeFactors.length === 0 ? (
                    <div className="text-xs text-slate-500">No negative risk factors above baseline.</div>
                  ) : (
                    explanation.negativeFactors.map((f) => (
                      <div key={f.feature} className="p-2.5 rounded-lg border border-red-200/70 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 text-xs">
                        <div className="flex justify-between font-semibold">
                          <span>{f.label}</span>
                          <span className="font-mono tabular-nums text-[#DC2626]">
                            {f.contribution}{model === 'random_forest' ? ' pp' : ''}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {f.explanation}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Global Feature Importance */}
            <div className="lg:col-span-5 bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Global Feature Importance ({model === 'random_forest' ? 'Held-Out Permutation AUC Drop' : 'Standardized |Coefficient| Magnitude'})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Global importance measures dataset-wide predictive reliance (never mislabeled as individual customer SHAP values).
              </p>
              {activeEval && (
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={activeEval.featureImportance.slice(0, 10)}
                      layout="vertical"
                      margin={{ top: 5, right: 15, left: 25, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                      <XAxis type="number" domain={[0, 1]} tick={{ fontSize: 10 }} />
                      <YAxis type="category" dataKey="label" tick={{ fontSize: 10 }} width={135} />
                      <Tooltip />
                      <Bar dataKey="importance" fill="#2563EB" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {activeTab === 'features' && (
        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Dedicated Feature Engineering Pipeline (12 Derived Features)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Computed strictly from historical interaction telemetry up to prediction timestamp with zero-denominator protection and training-only scaling.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1D2939]/60 text-slate-500">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Feature Name</th>
                  <th className="py-3 px-4">Mathematical Formula</th>
                  <th className="py-3 px-4">Business Rationale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {FEATURE_DEFINITIONS.map((def, i) => (
                  <tr key={def.key}>
                    <td className="py-2.5 px-4 font-mono text-slate-400">{i + 1}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">{def.name}</td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[#2563EB]">{def.formula}</td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{def.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'responsible' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5 text-xs">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
                A. Incomplete Historical Data Safeguards
              </h3>
              <ul className="list-disc pl-4 space-y-1.5 text-slate-600 dark:text-slate-300">
                <li>Missing channel telemetry is explicitly detected and flagged before scoring.</li>
                <li>Unknown interaction dates are classified as <span className="font-semibold">INCOMPLETE HISTORY</span> / <span className="font-semibold">UNKNOWN</span> instead of zero engagement or customer disinterest.</li>
                <li>Data quality warnings surface in Customer Profiles, Dormant Customers, and Explainable AI with a recommendation for human review.</li>
              </ul>
            </div>

            <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5 text-xs">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
                C. Data Leakage Prevention Checklist
              </h3>
              <ul className="list-disc pl-4 space-y-1.5 text-slate-600 dark:text-slate-300">
                <li>Target label (<span className="font-mono">conversion_status</span>) and PII (<span className="font-mono">customer_id</span>, name, email, phone) are strictly excluded from feature vectors.</li>
                <li>Stratified Train / Calibration / Test split occurs BEFORE any minority resampling or preprocessing fit.</li>
                <li>Median imputation, 1st–99th percentile Winsorization, and StandardScaler parameters are fitted exclusively on training folds.</li>
                <li>Recent engagement trend excludes any interaction timestamped after the snapshot reference date.</li>
              </ul>
            </div>
          </div>

          {/* Segment Fairness Audit */}
          {activeEval && (
            <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 dark:border-slate-800">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  B. Non-Sensitive Business Segment Fairness Audit (Enquiry Categories)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Sensitive personal traits (religion, race, ethnicity, political affiliation) are excluded from the schema and models. Note: excluding sensitive fields alone does not guarantee absence of proxy bias; periodic segment auditing is required.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1D2939]/60 text-slate-500">
                      <th className="py-2.5 px-4">Enquiry Segment</th>
                      <th className="py-2.5 px-4">Test n</th>
                      <th className="py-2.5 px-4">Actual Conv Rate</th>
                      <th className="py-2.5 px-4">Predicted Pos Rate</th>
                      <th className="py-2.5 px-4">Accuracy</th>
                      <th className="py-2.5 px-4">Precision</th>
                      <th className="py-2.5 px-4">Recall</th>
                      <th className="py-2.5 px-4">F1</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {activeEval.segmentFairness.map((s) => (
                      <tr key={s.segment}>
                        <td className="py-2.5 px-4 font-sans font-medium text-slate-900 dark:text-white">{s.segment}</td>
                        <td className="py-2.5 px-4">{s.count}</td>
                        <td className="py-2.5 px-4">{(s.actualPositiveRate * 100).toFixed(1)}%</td>
                        <td className="py-2.5 px-4">{(s.predictedPositiveRate * 100).toFixed(1)}%</td>
                        <td className="py-2.5 px-4">{(s.accuracy * 100).toFixed(1)}%</td>
                        <td className="py-2.5 px-4">{(s.precision * 100).toFixed(1)}%</td>
                        <td className="py-2.5 px-4">{(s.recall * 100).toFixed(1)}%</td>
                        <td className="py-2.5 px-4">{(s.f1 * 100).toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* D. Model Limitations */}
          <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 text-xs space-y-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              D. Model Limitations & Operational Governance
            </h3>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              ML predictions are probabilistic estimates based on historical interaction patterns, not conversion guarantees. Synthetic data demonstrates system methodology and does not establish real-world enterprise conversion accuracy. Market seasonality, pricing changes, and competitor actions can shift conversion dynamics—requiring human review and periodic retraining.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
