import React, { useState } from 'react';
import { Play } from 'lucide-react';

interface EndpointDoc {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT';
  path: string;
  description: string;
  sampleBody?: string;
  testableGet?: string;
}

const ENDPOINTS: EndpointDoc[] = [
  { method: 'GET', path: '/api/health', description: 'Returns application health status, dataset count, model training timestamp, and Gemini configuration status.', testableGet: '/api/health' },
  { method: 'GET', path: '/api/dashboard', description: 'Returns dynamically computed KPI cards and all 7 dashboard chart series (supports ?category=&startDate=&endDate=).', testableGet: '/api/dashboard' },
  { method: 'GET', path: '/api/customers', description: 'Returns paginated customer records with search, priority, category, activityStatus, and sort options.', testableGet: '/api/customers?page=1&limit=5' },
  { method: 'GET', path: '/api/customers/:id', description: 'Returns individual customer profile, interaction timeline, local explanation, and saved reactivation logs.', testableGet: '/api/customers/CUST-1024' },
  { method: 'POST', path: '/api/predict', description: 'Accepts raw customer features and returns Random Forest & Logistic Regression raw + calibrated probabilities and factor attributions.', sampleBody: '{"enquiry_category":"Consultation","total_calls":6,"average_call_duration":14,"total_messages_sent":10,"total_messages_replied":8,"days_since_last_interaction":4}' },
  { method: 'POST', path: '/api/customers/:id/interactions', description: 'Logs a new interaction (phone/whatsapp/email/website), updates customer features, and dynamically re-runs the trained ML models.' },
  { method: 'POST', path: '/api/customers/:id/recalculate', description: 'Recalculates engineered features and refreshes conversion probability for a single customer.' },
  { method: 'GET', path: '/api/models/evaluation', description: 'Returns genuine held-out test set evaluation metrics (Accuracy, Precision, Recall, F1, ROC-AUC, PR-AUC, Brier Score, Calibration, Fairness).', testableGet: '/api/models/evaluation' },
  { method: 'POST', path: '/api/models/train', description: 'Trains or retrains Random Forest and Logistic Regression classifiers on the active dataset and updates SQLite predictions.' },
  { method: 'GET', path: '/api/dormant-customers', description: 'Returns At Risk, Dormant, Disengaged, and Incomplete History customer segments.', testableGet: '/api/dormant-customers?limit=5' },
  { method: 'POST', path: '/api/reactivation/generate', description: 'Calls server-side Gemini API to generate personalised reactivation strategy, hypotheses, WhatsApp draft, and Email draft.' },
  { method: 'POST', path: '/api/simulation/disengagement', description: 'Executes the 5-event dynamic disengagement simulation on CUST-1024 (or supplied customer_id) using the trained ML models.' },
  { method: 'POST', path: '/api/data/upload', description: 'Validates uploaded CSV schema and previews records; replaces dataset only when confirmOverwrite: true.' },
  { method: 'GET', path: '/api/data/export', description: 'Exports full or filtered customer dataset as RFC-4180 CSV.' },
];

export const ApiDocsPage: React.FC = () => {
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const [testedPath, setTestedPath] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const handleTest = async (url: string) => {
    setTesting(true);
    setTestedPath(url);
    try {
      const res = await fetch(url);
      const json = await res.json();
      setTestOutput(JSON.stringify(json, null, 2).slice(0, 2600));
    } catch (err) {
      setTestOutput(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          LeadIQ REST API Reference
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          All endpoints run on the integrated Express backend with input validation, parameterized SQLite persistence, and live ML inference.
        </p>
      </div>

      {testOutput && (
        <div className="bg-[#101828] text-slate-100 rounded-xl border border-slate-800 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono text-emerald-400">Live Response · GET {testedPath}</span>
            <button
              type="button"
              onClick={() => setTestOutput(null)}
              className="text-slate-400 hover:text-white"
            >
              Clear
            </button>
          </div>
          <pre className="text-[11px] font-mono overflow-x-auto max-h-64 leading-relaxed">
            {testOutput}
          </pre>
        </div>
      )}

      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
        {ENDPOINTS.map((ep) => (
          <div key={ep.method + ep.path} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span
                  className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded ${
                    ep.method === 'GET'
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-[#2563EB]'
                      : 'bg-violet-50 dark:bg-violet-950/40 text-[#7C3AED]'
                  }`}
                >
                  {ep.method}
                </span>
                <code className="text-xs font-mono font-semibold text-slate-900 dark:text-white">
                  {ep.path}
                </code>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {ep.description}
              </p>
              {ep.sampleBody && (
                <pre className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1 overflow-x-auto">
                  Body: {ep.sampleBody}
                </pre>
              )}
            </div>

            {ep.testableGet && (
              <button
                type="button"
                disabled={testing}
                onClick={() => handleTest(ep.testableGet!)}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-[#1D2939] shrink-0"
              >
                <Play className="w-3 h-3 text-[#2563EB]" />
                Test Endpoint
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
