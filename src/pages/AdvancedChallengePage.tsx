import React, { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, ArrowRight, Play, RotateCcw, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import type { DisengagementSimulationReport, EnrichedCustomer } from '../ml/types';

interface AdvancedChallengePageProps {
  onOpenReactivation: (customerId: string) => void;
}

export const AdvancedChallengePage: React.FC<AdvancedChallengePageProps> = ({
  onOpenReactivation,
}) => {
  const [customerId, setCustomerId] = useState('CUST-1024');
  const [baselineCustomer, setBaselineCustomer] = useState<EnrichedCustomer | null>(null);
  const [simulation, setSimulation] = useState<DisengagementSimulationReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBaseline = async (cid: string) => {
    setError(null);
    try {
      const res = await api.getCustomerProfile(cid);
      setBaselineCustomer(res.customer);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not load ${cid}`);
      setBaselineCustomer(null);
    }
  };

  useEffect(() => {
    loadBaseline(customerId);
  }, [customerId]);

  const handleRunSimulation = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.runDisengagementSimulation(customerId);
      setSimulation(res.simulation);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setSimulation(null);
    loadBaseline(customerId);
  };

  const chartData = simulation
    ? [
        {
          stage: 'Baseline',
          probability: simulation.before.calibratedProbability,
          engagement: simulation.before.engagementScore,
        },
        ...simulation.steps.map((s) => ({
          stage: `Event ${s.stepNumber}`,
          probability: s.calibratedProbability,
          engagement: s.engagementScore,
        })),
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Challenge Overview & Controls */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#7C3AED]" />
            Dynamic Customer Behaviour Simulation (CUST-1024)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-3xl">
            Demonstrates real-time ML adaptability when a promising HOT lead undergoes sequential behavioural decay. Every event updates interaction history, recalculates engineered features, and re-runs the trained classifier—never hardcoding probabilities.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <input
            type="text"
            value={customerId}
            onChange={(e) => {
              setSimulation(null);
              setCustomerId(e.target.value);
            }}
            aria-label="Simulation customer ID"
            className="h-10 w-32 px-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
          />

          <button
            type="button"
            onClick={handleRunSimulation}
            disabled={loading || !baselineCustomer}
            className="h-10 px-4 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            {loading ? 'Running Trained Model...' : 'SIMULATE CUSTOMER DISENGAGEMENT'}
          </button>

          {simulation && (
            <button
              type="button"
              onClick={handleReset}
              className="h-10 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-[#1D2939]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Simulation
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Initial Baseline Preview */}
      {baselineCustomer && !simulation && (
        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <div className="text-xs text-slate-500">Initial Customer State (Live Trained Model Output)</div>
              <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                {baselineCustomer.customer_name} ({baselineCustomer.customer_id}) · {baselineCustomer.enquiry_category}
              </div>
            </div>
            <span className="px-2.5 py-1 text-xs font-semibold rounded border border-[#16A34A]/30 bg-[#16A34A]/10 text-[#16A34A]">
              {baselineCustomer.lead_priority} LEAD
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#1D2939]">
              <div className="text-xs text-slate-500">Initial Conversion Prob.</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#16A34A] mt-1">
                {baselineCustomer.calibrated_probability}%
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#1D2939]">
              <div className="text-xs text-slate-500">Engagement Score</div>
              <div className="text-2xl font-bold font-mono tabular-nums mt-1">
                {baselineCustomer.engagement_score ?? '—'}/100
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#1D2939]">
              <div className="text-xs text-slate-500">Activity Status</div>
              <div className="text-lg font-bold mt-1.5">
                {baselineCustomer.customer_activity_status}
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#1D2939]">
              <div className="text-xs text-slate-500">Days Inactive</div>
              <div className="text-2xl font-bold font-mono tabular-nums mt-1">
                {baselineCustomer.days_since_last_interaction ?? 0}d
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Simulation Results */}
      {simulation && (
        <>
          {/* Before vs After Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Before vs. After Comparison
                </h3>
                <span className="text-xs font-mono text-slate-500">
                  {simulation.modelUsed === 'random_forest' ? 'Random Forest' : 'Logistic Reg'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs py-2 border-b border-slate-100 dark:border-slate-800 font-semibold text-slate-500">
                <span>Metric</span>
                <span>Before</span>
                <span>After 5 Events</span>
              </div>

              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2 items-center">
                  <span className="text-slate-600 dark:text-slate-300">Conversion Prob.</span>
                  <span className="font-mono tabular-nums font-bold text-[#16A34A]">
                    {simulation.before.calibratedProbability}%
                  </span>
                  <span className="font-mono tabular-nums font-bold text-[#DC2626] inline-flex items-center gap-1">
                    {simulation.after.calibratedProbability}%
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 items-center">
                  <span className="text-slate-600 dark:text-slate-300">Engagement Score</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {simulation.before.engagementScore}/100
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#D97706]">
                    {simulation.after.engagementScore}/100
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 items-center">
                  <span className="text-slate-600 dark:text-slate-300">Lead Priority</span>
                  <span className="font-semibold text-[#16A34A]">{simulation.before.leadPriority}</span>
                  <span className="font-semibold text-[#DC2626]">{simulation.after.leadPriority}</span>
                </div>

                <div className="grid grid-cols-3 gap-2 items-center">
                  <span className="text-slate-600 dark:text-slate-300">Activity Status</span>
                  <span className="font-medium">{simulation.before.activityStatus}</span>
                  <span className="font-medium text-[#7C3AED]">{simulation.after.activityStatus}</span>
                </div>

                <div className="grid grid-cols-3 gap-2 items-center">
                  <span className="text-slate-600 dark:text-slate-300">Days Inactive</span>
                  <span className="font-mono tabular-nums">{simulation.before.daysInactive}d</span>
                  <span className="font-mono tabular-nums font-semibold">{simulation.after.daysInactive}d</span>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 p-3 rounded-lg bg-slate-50 dark:bg-[#1D2939] leading-relaxed">
                {simulation.summaryExplanation}
              </p>

              <button
                type="button"
                onClick={() => onOpenReactivation(simulation.customer_id)}
                className="w-full h-9 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Generate Gemini Reactivation Strategy for {simulation.customer_id}
              </button>
            </div>

            {/* Trajectory Chart */}
            <div className="lg:col-span-7 bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Conversion Probability & Engagement Trajectory Across Events
              </h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 10, right: 20, left: -10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                    <XAxis dataKey="stage" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="probability"
                      name="Conversion Prob (%)"
                      stroke="#DC2626"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="engagement"
                      name="Engagement Score"
                      stroke="#2563EB"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Step-by-Step Visual Timeline */}
          <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
              Sequential Event Timeline & Model Recalculations
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {simulation.steps.map((st) => (
                <div
                  key={st.stepNumber}
                  className="py-3.5 first:pt-1 last:pb-1 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <span className="font-mono text-[#7C3AED]">EVENT {st.stepNumber}</span>
                      <ArrowRight className="w-3 h-3 text-slate-400" />
                      <span>{st.eventTitle}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {st.eventDescription}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {st.modelNote}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 shrink-0 text-xs font-mono tabular-nums">
                    <div>
                      <div className="text-[10px] text-slate-500">Calibrated Prob</div>
                      <div className="text-base font-bold text-slate-900 dark:text-white">
                        {st.calibratedProbability}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Priority</div>
                      <div
                        className={`font-bold ${
                          st.leadPriority === 'HOT'
                            ? 'text-[#16A34A]'
                            : st.leadPriority === 'WARM'
                              ? 'text-[#D97706]'
                              : 'text-[#DC2626]'
                        }`}
                      >
                        {st.leadPriority}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Status</div>
                      <div className="font-semibold text-slate-700 dark:text-slate-200">
                        {st.activityStatus} ({st.daysInactive}d)
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
