import React, { useState } from 'react';
import { Sliders } from 'lucide-react';
import { api } from '../api/client';
import type { EnrichedCustomer, EnquiryCategory, ModelType, PredictionExplanation } from '../ml/types';

export const ConversionPredictionsPage: React.FC = () => {
  const [enquiryCategory, setEnquiryCategory] = useState<EnquiryCategory>('Consultation');
  const [totalCalls, setTotalCalls] = useState(5);
  const [avgCallDuration, setAvgCallDuration] = useState(12);
  const [messagesSent, setMessagesSent] = useState(10);
  const [messagesReplied, setMessagesReplied] = useState(8);
  const [emailOpens, setEmailOpens] = useState(5);
  const [emailClicks, setEmailClicks] = useState(3);
  const [avgResponseMin, setAvgResponseMin] = useState(25);
  const [followUps, setFollowUps] = useState(4);
  const [successfulFollowUps, setSuccessfulFollowUps] = useState(3);
  const [websiteVisits, setWebsiteVisits] = useState(7);
  const [interestLevel, setInterestLevel] = useState(8);
  const [daysInactive, setDaysInactive] = useState(4);
  const [model, setModel] = useState<ModelType>('random_forest');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    prediction: EnrichedCustomer;
    explanation: PredictionExplanation;
  } | null>(null);

  const handlePredict = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.predictAdhoc({
        enquiry_category: enquiryCategory,
        total_calls: totalCalls,
        average_call_duration: avgCallDuration,
        total_messages_sent: messagesSent,
        total_messages_replied: Math.min(messagesReplied, messagesSent),
        email_open_count: emailOpens,
        email_click_count: Math.min(emailClicks, emailOpens),
        average_response_time_minutes: avgResponseMin,
        follow_up_count: followUps,
        successful_follow_ups: Math.min(successfulFollowUps, followUps),
        website_visits: websiteVisits,
        product_interest_level: interestLevel,
        days_since_last_interaction: daysInactive,
        model,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prediction failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Input Form */}
      <form
        onSubmit={handlePredict}
        className="lg:col-span-6 bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#2563EB]" />
              Live Conversion Prediction Calculator
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Executes feature engineering + both trained Random Forest & Logistic Regression models via POST /api/predict.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Enquiry Category</label>
            <select
              value={enquiryCategory}
              onChange={(e) => setEnquiryCategory(e.target.value as EnquiryCategory)}
              className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
            >
              <option value="Product enquiry">Product enquiry</option>
              <option value="Service enquiry">Service enquiry</option>
              <option value="Pricing enquiry">Pricing enquiry</option>
              <option value="Consultation">Consultation</option>
              <option value="General enquiry">General enquiry</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Primary Explanation Model</label>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value as ModelType)}
              className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
            >
              <option value="random_forest">Random Forest Classifier</option>
              <option value="logistic_regression">Logistic Regression Classifier</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Total Calls</label>
            <input type="number" min={0} value={totalCalls} onChange={(e) => setTotalCalls(Number(e.target.value))} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums" />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Avg Call Duration (min)</label>
            <input type="number" min={0} step="0.5" value={avgCallDuration} onChange={(e) => setAvgCallDuration(Number(e.target.value))} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums" />
          </div>

          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Messages Sent</label>
            <input type="number" min={0} value={messagesSent} onChange={(e) => setMessagesSent(Number(e.target.value))} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums" />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Messages Replied</label>
            <input type="number" min={0} value={messagesReplied} onChange={(e) => setMessagesReplied(Number(e.target.value))} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums" />
          </div>

          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Follow-up Count</label>
            <input type="number" min={0} value={followUps} onChange={(e) => setFollowUps(Number(e.target.value))} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums" />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Successful Follow-ups</label>
            <input type="number" min={0} value={successfulFollowUps} onChange={(e) => setSuccessfulFollowUps(Number(e.target.value))} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums" />
          </div>

          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Email Opens / Clicks</label>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min={0} value={emailOpens} onChange={(e) => setEmailOpens(Number(e.target.value))} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums" />
              <input type="number" min={0} value={emailClicks} onChange={(e) => setEmailClicks(Number(e.target.value))} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums" />
            </div>
          </div>

          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Avg Response Time (min)</label>
            <input type="number" min={0} value={avgResponseMin} onChange={(e) => setAvgResponseMin(Number(e.target.value))} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums" />
          </div>

          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Website Visits</label>
            <input type="number" min={0} value={websiteVisits} onChange={(e) => setWebsiteVisits(Number(e.target.value))} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums" />
          </div>

          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Product Interest (1–10) & Days Inactive</label>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min={1} max={10} value={interestLevel} onChange={(e) => setInterestLevel(Number(e.target.value))} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums" />
              <input type="number" min={0} value={daysInactive} onChange={(e) => setDaysInactive(Number(e.target.value))} className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums" />
            </div>
          </div>
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full h-10 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
        >
          {loading ? 'Running Trained Models...' : 'Run Conversion Prediction'}
        </button>
      </form>

      {/* Prediction Output */}
      <div className="lg:col-span-6 bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
        {!result ? (
          <div className="py-16 text-center space-y-2">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Ready to Score Lead Features
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Adjust the customer interaction attributes on the left and click "Run Conversion Prediction" to inspect raw vs. Platt-calibrated outputs from both models.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <div className="text-xs text-slate-500">Predicted Conversion Probability</div>
                <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {result.prediction.calibrated_probability}%
                </div>
                <div className="text-xs text-slate-500 mt-1 tabular-nums">
                  Raw: {result.prediction.raw_probability}% · Priority: <span className="font-semibold">{result.prediction.lead_priority}</span>
                </div>
              </div>
              <div className="text-right space-y-1 text-xs font-mono tabular-nums">
                <div>RF Calibrated: <span className="font-semibold">{result.prediction.rf_calibrated_probability}%</span> (raw {result.prediction.rf_raw_probability}%)</div>
                <div>LR Calibrated: <span className="font-semibold">{result.prediction.lr_calibrated_probability}%</span> (raw {result.prediction.lr_raw_probability}%)</div>
                <div className="text-slate-500">Activity: {result.prediction.customer_activity_status}</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Top Positive Drivers ({result.explanation.model === 'random_forest' ? 'RF Local Sensitivity' : 'LR Log-Odds'})
              </div>
              {result.explanation.positiveFactors.slice(0, 4).map((f) => (
                <div key={f.feature} className="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-700 dark:text-slate-300">{f.label}</span>
                  <span className="font-mono tabular-nums text-[#16A34A]">+{f.contribution}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Top Negative Drivers
              </div>
              {result.explanation.negativeFactors.length === 0 ? (
                <div className="text-xs text-slate-500">None detected above median baseline.</div>
              ) : (
                result.explanation.negativeFactors.slice(0, 4).map((f) => (
                  <div key={f.feature} className="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-700 dark:text-slate-300">{f.label}</span>
                    <span className="font-mono tabular-nums text-[#DC2626]">{f.contribution}</span>
                  </div>
                ))
              )}
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#1D2939] text-xs text-slate-700 dark:text-slate-300">
              <span className="font-semibold">Suggested Next Action: </span>
              {result.prediction.suggested_action}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
