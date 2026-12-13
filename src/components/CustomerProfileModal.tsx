import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Mail, MessageSquare, Phone, RefreshCw, Sparkles, X } from 'lucide-react';
import { api } from '../api/client';
import type {
  EnrichedCustomer,
  InteractionChannel,
  InteractionDirection,
  InteractionEvent,
  InteractionOutcome,
  ModelType,
  PredictionExplanation,
} from '../ml/types';

interface CustomerProfileModalProps {
  customerId: string | null;
  onClose: () => void;
  onCustomerUpdated: () => void;
  onOpenReactivation: (customerId: string) => void;
  onOpenExplainableAi: (customerId: string) => void;
}

export const CustomerProfileModal: React.FC<CustomerProfileModalProps> = ({
  customerId,
  onClose,
  onCustomerUpdated,
  onOpenReactivation,
  onOpenExplainableAi,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customer, setCustomer] = useState<EnrichedCustomer | null>(null);
  const [interactions, setInteractions] = useState<InteractionEvent[]>([]);
  const [explanation, setExplanation] = useState<PredictionExplanation | null>(null);
  const [modelView, setModelView] = useState<ModelType>('random_forest');

  // Interaction logger form state
  const [channel, setChannel] = useState<InteractionChannel>('whatsapp');
  const [direction, setDirection] = useState<InteractionDirection>('outbound');
  const [outcome, setOutcome] = useState<InteractionOutcome>('replied');
  const [duration, setDuration] = useState('0');
  const [responseTime, setResponseTime] = useState('15');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [updateBanner, setUpdateBanner] = useState<string | null>(null);

  const loadProfile = async (cid: string, model?: ModelType) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getCustomerProfile(cid, model);
      setCustomer(res.customer);
      setInteractions(res.interactions);
      setExplanation(res.explanation);
      if (!model) setModelView(res.customer.model_used);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load customer profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (customerId) {
      setUpdateBanner(null);
      loadProfile(customerId);
    }
  }, [customerId]);

  if (!customerId) return null;

  const handleLogInteraction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer) return;
    setSubmitting(true);
    setError(null);
    setUpdateBanner(null);
    const prevProb = customer.calibrated_probability;
    try {
      const res = await api.addInteraction(customer.customer_id, {
        channel,
        direction,
        outcome,
        duration_minutes: Number(duration) || 0,
        response_time_minutes: responseTime === '' ? null : Number(responseTime),
        notes: notes.trim() || `Logged ${channel} (${outcome}) interaction`,
        followUpSuccessful: outcome === 'completed' || outcome === 'replied' || outcome === 'clicked',
      });
      setCustomer(res.customer);
      setInteractions((prev) => [res.interaction, ...prev]);
      setExplanation(res.explanation);
      setNotes('');
      setUpdateBanner(
        `Interaction recorded. Trained ML model recalculated conversion probability from ${prevProb}% to ${res.customer.calibrated_probability}% (${res.customer.lead_priority}).`
      );
      onCustomerUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record interaction.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecalculate = async () => {
    if (!customer) return;
    setLoading(true);
    try {
      const res = await api.recalculateCustomer(customer.customer_id);
      setCustomer(res.customer);
      await loadProfile(customer.customer_id, modelView);
      onCustomerUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recalculation failed.');
      setLoading(false);
    }
  };

  const priorityTone = (p: string) =>
    p === 'HOT'
      ? 'text-[#16A34A] border-[#16A34A]/30 bg-[#16A34A]/10'
      : p === 'WARM'
        ? 'text-[#D97706] border-[#F59E0B]/30 bg-[#F59E0B]/10'
        : 'text-[#DC2626] border-[#DC2626]/30 bg-[#DC2626]/10';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Customer profile ${customerId}`}
    >
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">
                {customer ? customer.customer_name : customerId}
              </h2>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                {customerId}
              </span>
              {customer && (
                <span className={`px-2 py-0.5 text-xs font-semibold rounded border ${priorityTone(customer.lead_priority)}`}>
                  {customer.lead_priority} LEAD
                </span>
              )}
              {customer?.is_synthetic && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Synthetic Record
                </span>
              )}
            </div>
            {customer && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {customer.email} · {customer.phone} · {customer.enquiry_category} · Enquired {customer.enquiry_date}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {customer && (
              <>
                <button
                  type="button"
                  onClick={handleRecalculate}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1D2939]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Recalculate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenReactivation(customer.customer_id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-medium"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  AI Reactivation
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close customer profile"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading && !customer && (
            <div className="py-12 text-center text-sm text-slate-500">
              Loading customer intelligence profile...
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {updateBanner && (
            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{updateBanner}</span>
            </div>
          )}

          {customer && (
            <>
              {customer.has_incomplete_history && (
                <div className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <div>
                    <div className="font-semibold">Incomplete Historical Data Detected</div>
                    <div className="mt-0.5">{customer.data_quality_notes}</div>
                  </div>
                </div>
              )}

              {/* Top Summary Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1D2939]/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Calibrated Probability</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {customer.calibrated_probability}%
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    Raw: {customer.raw_probability}% · {customer.model_used === 'random_forest' ? 'RF' : 'LR'}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1D2939]/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Model Comparison</div>
                  <div className="text-sm font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
                    RF: {customer.rf_calibrated_probability}%
                  </div>
                  <div className="text-sm font-mono tabular-nums text-slate-700 dark:text-slate-300 mt-0.5">
                    LR: {customer.lr_calibrated_probability}%
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1D2939]/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Engagement & Status</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {customer.engagement_score ?? 'N/A'}/100
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {customer.customer_activity_status.replace('_', ' ')} · {customer.days_since_last_interaction ?? '?'}d inactive
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1D2939]/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Prediction Timestamp</div>
                  <div className="text-xs font-mono tabular-nums text-slate-900 dark:text-white mt-2">
                    {new Date(customer.prediction_timestamp).toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Ground truth: {customer.conversion_status === 1 ? 'Converted' : 'Not converted'}
                  </div>
                </div>
              </div>

              {/* Channel Telemetry Strip */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs border-y border-slate-200 dark:border-slate-800 py-4">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Calls / Avg Duration</div>
                  <div className="font-mono tabular-nums font-semibold mt-0.5">
                    {customer.total_calls ?? 'Missing'} · {customer.average_call_duration ?? '—'}m
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Messages (Replied / Sent)</div>
                  <div className="font-mono tabular-nums font-semibold mt-0.5">
                    {customer.total_messages_replied ?? 'Missing'} / {customer.total_messages_sent ?? '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Email (Opens / Clicks)</div>
                  <div className="font-mono tabular-nums font-semibold mt-0.5">
                    {customer.email_open_count ?? 'Missing'} / {customer.email_click_count ?? '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Follow-ups (Success / Total)</div>
                  <div className="font-mono tabular-nums font-semibold mt-0.5">
                    {customer.successful_follow_ups ?? 'Missing'} / {customer.follow_up_count ?? '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Avg Reply / Web Visits</div>
                  <div className="font-mono tabular-nums font-semibold mt-0.5">
                    {customer.average_response_time_minutes ?? 'Missing'}m · {customer.website_visits ?? '—'} visits
                  </div>
                </div>
              </div>

              {/* Main 2-Column Grid: Explainability + Log Interaction */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Left: Prediction Explanation */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Prediction Explanation
                    </h3>
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#1D2939] p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setModelView('random_forest');
                          loadProfile(customer.customer_id, 'random_forest');
                        }}
                        className={`px-2 py-1 text-[11px] font-medium rounded-md ${
                          modelView === 'random_forest'
                            ? 'bg-white dark:bg-[#101828] text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Random Forest
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModelView('logistic_regression');
                          loadProfile(customer.customer_id, 'logistic_regression');
                        }}
                        className={`px-2 py-1 text-[11px] font-medium rounded-md ${
                          modelView === 'logistic_regression'
                            ? 'bg-white dark:bg-[#101828] text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Logistic Reg
                      </button>
                    </div>
                  </div>

                  {explanation && (
                    <>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {explanation.methodName}
                      </p>

                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-[#16A34A]">
                          Positive Contributing Factors
                        </div>
                        {explanation.positiveFactors.length === 0 ? (
                          <div className="text-xs text-slate-500">No positive contributors above baseline.</div>
                        ) : (
                          explanation.positiveFactors.slice(0, 4).map((f) => (
                            <div
                              key={f.feature}
                              className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800/70"
                            >
                              <span className="text-slate-700 dark:text-slate-300">{f.label}</span>
                              <span className="font-mono tabular-nums text-[#16A34A] font-medium">
                                +{f.contribution}
                                {modelView === 'random_forest' ? ' pp' : ' log-odds'}
                              </span>
                            </div>
                          ))
                        )}
                      </div>

                      <div className="space-y-2 pt-1">
                        <div className="text-xs font-semibold text-[#DC2626]">
                          Negative Contributing Factors
                        </div>
                        {explanation.negativeFactors.length === 0 ? (
                          <div className="text-xs text-slate-500">No significant negative risk drivers.</div>
                        ) : (
                          explanation.negativeFactors.slice(0, 4).map((f) => (
                            <div
                              key={f.feature}
                              className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800/70"
                            >
                              <span className="text-slate-700 dark:text-slate-300">{f.label}</span>
                              <span className="font-mono tabular-nums text-[#DC2626] font-medium">
                                {f.contribution}
                                {modelView === 'random_forest' ? ' pp' : ' log-odds'}
                              </span>
                            </div>
                          ))
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenExplainableAi(customer.customer_id);
                        }}
                        className="text-xs font-medium text-[#2563EB] hover:underline pt-1"
                      >
                        Open full Explainable AI breakdown →
                      </button>
                    </>
                  )}
                </div>

                {/* Right: Manual Interaction Update Form */}
                <form
                  onSubmit={handleLogInteraction}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
                >
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Log New Customer Interaction (Dynamic Recalculation)
                  </h3>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                        Channel
                      </label>
                      <select
                        value={channel}
                        onChange={(e) => setChannel(e.target.value as InteractionChannel)}
                        className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1D2939]"
                      >
                        <option value="whatsapp">WhatsApp</option>
                        <option value="phone">Phone Call</option>
                        <option value="email">Email</option>
                        <option value="website">Website Visit</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                        Direction
                      </label>
                      <select
                        value={direction}
                        onChange={(e) => setDirection(e.target.value as InteractionDirection)}
                        className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1D2939]"
                      >
                        <option value="outbound">Outbound</option>
                        <option value="inbound">Inbound</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                        Outcome / Result
                      </label>
                      <select
                        value={outcome}
                        onChange={(e) => setOutcome(e.target.value as InteractionOutcome)}
                        className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1D2939]"
                      >
                        <option value="replied">Customer Replied</option>
                        <option value="completed">Call Completed</option>
                        <option value="clicked">Email Link Clicked</option>
                        <option value="opened">Email Opened</option>
                        <option value="visited">Website Visited</option>
                        <option value="missed">Call Missed</option>
                        <option value="unanswered">Unanswered</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                        Response Time (mins)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={responseTime}
                        onChange={(e) => setResponseTime(e.target.value)}
                        placeholder="e.g. 15"
                        className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1D2939] tabular-nums"
                      />
                    </div>
                  </div>

                  {channel === 'phone' && (
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                        Call Duration (minutes)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={duration}
                        onChange={(e) => setDuration(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1D2939] tabular-nums"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                      Interaction Notes
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Summarize customer feedback, objections, or next step..."
                      className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1D2939]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-9 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    {submitting ? 'Updating Features & Re-Scoring...' : 'Save Interaction & Update ML Prediction'}
                  </button>
                </form>
              </div>

              {/* Interaction History Timeline */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                  Interaction History Timeline ({interactions.length} events)
                </h3>
                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                  {interactions.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-start justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800/80 last:border-b-0 text-xs"
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 text-slate-400">
                          {ev.channel === 'phone' ? (
                            <Phone className="w-3.5 h-3.5" />
                          ) : ev.channel === 'email' ? (
                            <Mail className="w-3.5 h-3.5" />
                          ) : (
                            <MessageSquare className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100 capitalize">
                            {ev.channel} · {ev.direction} · {ev.outcome}
                            {ev.duration_minutes > 0 && ` (${ev.duration_minutes}m)`}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                            {ev.notes || 'Recorded interaction event'}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                        {ev.timestamp.slice(0, 10)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
