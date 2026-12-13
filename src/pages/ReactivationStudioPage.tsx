import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, CheckCircle2, Copy, RefreshCw, Sparkles } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { EnrichedCustomer, ReactivationStrategyResult } from '../ml/types';

interface ReactivationStudioPageProps {
  initialCustomerId?: string;
}

const APPROACHES = [
  'Friendly follow-up',
  'Special offer',
  'Product reminder',
  'Educational content',
  'Personalised consultation',
  'Feedback request',
];

const TONES = [
  'Consultative & Warm',
  'Executive & Concise',
  'Helpful & Educational',
  'Direct & Value-Focused',
];

export const ReactivationStudioPage: React.FC<ReactivationStudioPageProps> = ({
  initialCustomerId = 'CUST-1024',
}) => {
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [customerOptions, setCustomerOptions] = useState<EnrichedCustomer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<EnrichedCustomer | null>(null);
  const [approach, setApproach] = useState(APPROACHES[0]);
  const [tone, setTone] = useState(TONES[0]);
  const [customGoal, setCustomGoal] = useState('');

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);

  const [strategy, setStrategy] = useState<ReactivationStrategyResult | null>(null);
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editEmailSubject, setEditEmailSubject] = useState('');
  const [editEmailBody, setEditEmailBody] = useState('');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [historyLogs, setHistoryLogs] = useState<ReactivationStrategyResult[]>([]);

  useEffect(() => {
    if (initialCustomerId) setCustomerId(initialCustomerId);
  }, [initialCustomerId]);

  useEffect(() => {
    const loadInit = async () => {
      try {
        const [health, dormant, logs] = await Promise.all([
          api.health(),
          api.getDormantCustomers({ status: 'ALL_INACTIVE', limit: 25 }),
          api.getReactivationLogs(),
        ]);
        setGeminiConfigured(health.geminiConfigured);
        setCustomerOptions(dormant.items);
        setHistoryLogs(logs.logs);
      } catch {
        // Ignore transient init warning
      }
    };
    loadInit();
  }, []);

  useEffect(() => {
    if (!customerId) return;
    api
      .getCustomerProfile(customerId)
      .then((res) => setSelectedCustomer(res.customer))
      .catch(() => setSelectedCustomer(null));
  }, [customerId]);

  const handleGenerate = async () => {
    if (!customerId.trim()) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await api.generateReactivation({
        customer_id: customerId.trim(),
        approach,
        tone,
        customGoal: customGoal.trim() || undefined,
      });
      setStrategy(res.strategy);
      setEditWhatsapp(res.strategy.whatsapp_message);
      setEditEmailSubject(res.strategy.email_subject);
      setEditEmailBody(res.strategy.email_body);
      setHistoryLogs((prev) => [res.strategy, ...prev]);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach Gemini reactivation service.');
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleMarkUsed = async () => {
    if (!strategy?.id) return;
    try {
      const res = await api.updateReactivationLog(strategy.id, {
        used: !strategy.used,
        whatsapp_message: editWhatsapp,
        email_subject: editEmailSubject,
        email_body: editEmailBody,
      });
      setStrategy(res.strategy);
      setHistoryLogs((prev) =>
        prev.map((l) => (l.id === res.strategy.id ? res.strategy : l))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update recommendation.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#7C3AED]" />
            Gemini AI Customer Reactivation Studio
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Generates personalised reactivation strategies and draft copy server-side via Gemini. Messages are drafts for human review—nothing is sent automatically.
          </p>
        </div>
        <div className="text-xs font-medium shrink-0">
          {geminiConfigured === true ? (
            <span className="text-[#16A34A]">Gemini API Key Configured</span>
          ) : geminiConfigured === false ? (
            <span className="text-[#D97706]">Gemini API Key Required in Secrets</span>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Controls */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            <div>
              <label htmlFor="ract-cid" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Customer ID
              </label>
              <input
                id="ract-cid"
                type="text"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                placeholder="e.g. CUST-1024"
                className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
              />
              {customerOptions.length > 0 && (
                <select
                  aria-label="Pick a dormant or at-risk customer"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) setCustomerId(e.target.value);
                  }}
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1D2939] mt-2"
                >
                  <option value="">Quick-pick dormant / at-risk customer...</option>
                  <option value="CUST-1024">CUST-1024 (Featured Lead)</option>
                  {customerOptions.map((c) => (
                    <option key={c.customer_id} value={c.customer_id}>
                      {c.customer_id} · {c.customer_name} ({c.customer_activity_status}, {c.days_since_last_interaction ?? '?'}d)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {selectedCustomer && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#1D2939] text-xs space-y-1">
                <div className="font-semibold text-slate-900 dark:text-white">
                  {selectedCustomer.customer_name}
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  {selectedCustomer.enquiry_category} · {selectedCustomer.customer_activity_status.replace('_', ' ')}
                </div>
                <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  Prob: {selectedCustomer.calibrated_probability}% · Eng: {selectedCustomer.engagement_score ?? 'N/A'}/100 · {selectedCustomer.days_since_last_interaction ?? '?'}d inactive
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Campaign Approach
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {APPROACHES.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setApproach(a)}
                    className={`px-2.5 py-2 text-[11px] font-medium rounded-lg border text-left transition-colors ${
                      approach === a
                        ? 'border-[#2563EB] bg-blue-50 dark:bg-blue-950/30 text-[#2563EB] dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1D2939]'
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="ract-tone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Communication Tone
              </label>
              <select
                id="ract-tone"
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
              >
                {TONES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ract-goal" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Optional Context / Offer Note
              </label>
              <input
                id="ract-goal"
                type="text"
                value={customGoal}
                onChange={(e) => setCustomGoal(e.target.value)}
                placeholder="e.g. Mention Q1 onboarding slot availability"
                className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
              />
            </div>

            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating || !selectedCustomer}
              className="w-full h-10 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {generating ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Generating with Gemini...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  {strategy ? 'Regenerate Recommendations' : 'Generate Recommendations'}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right Output Workspace */}
        <div className="lg:col-span-8 space-y-4">
          {error && (
            <div className="p-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-sm text-red-800 dark:text-red-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Gemini Generation Error</div>
                <div className="text-xs mt-1">{error}</div>
              </div>
            </div>
          )}

          {!strategy ? (
            <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
              <Sparkles className="w-7 h-7 text-[#7C3AED] mx-auto" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Select a Customer and Generate Strategy
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Gemini analyses interaction history, response latency, unanswered follow-ups, and enquiry category to draft channel-ready WhatsApp and Email reactivation outreach.
              </p>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Generated for <span className="font-mono font-semibold text-slate-900 dark:text-white">{strategy.customer_id}</span> · {strategy.approach} · {strategy.tone}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleMarkUsed}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
                      strategy.used
                        ? 'border-[#16A34A] bg-emerald-50 dark:bg-emerald-950/30 text-[#16A34A]'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {strategy.used ? 'Marked as Used' : 'Mark as Used'}
                  </button>
                </div>
              </div>

              {/* Summary + Hypotheses */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Customer Engagement Summary
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {strategy.engagement_summary}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Possible Reasons for Disengagement (Hypotheses)
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    {strategy.disengagement_hypotheses.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Strategy & Logistics */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-[#1D2939] text-xs">
                <div>
                  <div className="text-slate-500">Recommended Channel</div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5">{strategy.recommended_channel}</div>
                </div>
                <div>
                  <div className="text-slate-500">Suggested Timing</div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5">{strategy.suggested_timing}</div>
                </div>
                <div>
                  <div className="text-slate-500">Next Action</div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5">{strategy.recommended_next_action}</div>
                </div>
              </div>

              <div className="text-xs">
                <div className="font-semibold text-slate-900 dark:text-white mb-1">
                  Recommended Reactivation Strategy
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {strategy.recommended_strategy}
                </p>
              </div>

              {/* Editable WhatsApp Draft */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="wa-draft" className="text-xs font-semibold text-slate-900 dark:text-white">
                    Personalised WhatsApp Draft (Editable)
                  </label>
                  <button
                    type="button"
                    onClick={() => handleCopy('whatsapp', editWhatsapp)}
                    className="inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline"
                  >
                    {copiedField === 'whatsapp' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedField === 'whatsapp' ? 'Copied' : 'Copy WhatsApp'}
                  </button>
                </div>
                <textarea
                  id="wa-draft"
                  rows={3}
                  value={editWhatsapp}
                  onChange={(e) => setEditWhatsapp(e.target.value)}
                  className="w-full p-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] leading-relaxed"
                />
              </div>

              {/* Editable Email Draft */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="email-subj" className="text-xs font-semibold text-slate-900 dark:text-white">
                    Personalised Email Draft (Editable)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy('email', `Subject: ${editEmailSubject}\n\n${editEmailBody}`)
                    }
                    className="inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline"
                  >
                    {copiedField === 'email' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedField === 'email' ? 'Copied' : 'Copy Email'}
                  </button>
                </div>
                <input
                  id="email-subj"
                  type="text"
                  value={editEmailSubject}
                  onChange={(e) => setEditEmailSubject(e.target.value)}
                  aria-label="Email subject"
                  className="w-full h-9 px-3 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
                />
                <textarea
                  rows={5}
                  value={editEmailBody}
                  onChange={(e) => setEditEmailBody(e.target.value)}
                  aria-label="Email body"
                  className="w-full p-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] leading-relaxed"
                />
              </div>
            </div>
          )}

          {/* Saved History */}
          {historyLogs.length > 0 && (
            <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-2.5">
                Recent Generated Recommendations ({historyLogs.length})
              </h3>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {historyLogs.slice(0, 8).map((log) => (
                  <button
                    key={log.id}
                    type="button"
                    onClick={() => {
                      setStrategy(log);
                      setEditWhatsapp(log.whatsapp_message);
                      setEditEmailSubject(log.email_subject);
                      setEditEmailBody(log.email_body);
                    }}
                    className="w-full text-left p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#1D2939] flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-[#2563EB]">{log.customer_id}</span>
                      <span className="mx-2 text-slate-400">·</span>
                      <span>{log.approach}</span>
                      <span className="mx-2 text-slate-400">·</span>
                      <span className="text-slate-500">{log.recommended_channel}</span>
                    </div>
                    <span className={`font-medium ${log.used ? 'text-[#16A34A]' : 'text-slate-400'}`}>
                      {log.used ? 'Used' : 'Draft'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
