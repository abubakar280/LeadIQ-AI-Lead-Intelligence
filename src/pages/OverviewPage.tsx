import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Calendar, Filter, RefreshCw } from 'lucide-react';
import { api, type DashboardPayload } from '../api/client';
import type { NavPageId } from '../components/Layout';

interface OverviewPageProps {
  refreshToken: number;
  onNavigate: (page: NavPageId) => void;
}

const CATEGORIES = [
  'ALL',
  'Product enquiry',
  'Service enquiry',
  'Pricing enquiry',
  'Consultation',
  'General enquiry',
];

export const OverviewPage: React.FC<OverviewPageProps> = ({ refreshToken, onNavigate }) => {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [category, setCategory] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [trendGranularity, setTrendGranularity] = useState<'daily' | 'weekly' | 'monthly'>('weekly');

  const fetchDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await api.getDashboard({ category, startDate, endDate });
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, [category, startDate, endDate, refreshToken]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-72 rounded-xl bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 rounded-xl bg-white dark:bg-[#101828] border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
        {error || 'No dashboard data available.'}
      </div>
    );
  }

  const kpis = [
    { label: 'Total Customers', value: data.kpis.totalCustomers.toLocaleString(), sub: 'Unique CRM records', accent: 'text-slate-900 dark:text-white' },
    { label: 'Hot Leads', value: data.kpis.hotLeads.toLocaleString(), sub: 'High conversion tier', accent: 'text-[#16A34A]' },
    { label: 'Warm Leads', value: data.kpis.warmLeads.toLocaleString(), sub: 'Medium conversion tier', accent: 'text-[#D97706]' },
    { label: 'Cold Leads', value: data.kpis.coldLeads.toLocaleString(), sub: 'Low conversion tier', accent: 'text-[#DC2626]' },
    { label: 'Dormant Customers', value: data.kpis.dormantCustomers.toLocaleString(), sub: 'Dormant + Disengaged', accent: 'text-[#7C3AED]' },
    { label: 'Predicted Conversions', value: data.kpis.predictedConversions.toLocaleString(), sub: `Active: ${data.modelSummary.preferredModel === 'random_forest' ? 'Random Forest' : 'Logistic Reg'}`, accent: 'text-[#2563EB]' },
    { label: 'Actual Conversions', value: data.kpis.actualConversions.toLocaleString(), sub: 'Ground-truth outcomes', accent: 'text-slate-900 dark:text-white' },
    { label: 'Overall Conversion Rate', value: `${data.kpis.overallConversionRate}%`, sub: `Test AUC ${data.modelSummary.preferredModel === 'random_forest' ? data.modelSummary.rfAuc : data.modelSummary.lrAuc}`, accent: 'text-[#16A34A]' },
  ];

  const trendSeries = data.engagementTrends[trendGranularity];

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <label htmlFor="overview-category" className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Category
            </label>
            <select
              id="overview-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c === 'ALL' ? 'All Enquiry Categories' : c}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <label htmlFor="overview-start" className="text-xs text-slate-600 dark:text-slate-300">
              From
            </label>
            <input
              id="overview-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 px-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums max-w-[138px]"
            />
            <label htmlFor="overview-end" className="text-xs text-slate-600 dark:text-slate-300">
              To
            </label>
            <input
              id="overview-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 px-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums max-w-[138px]"
            />
          </div>

          {(category !== 'ALL' || startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setCategory('ALL');
                setStartDate('');
                setEndDate('');
              }}
              className="h-9 px-3 text-xs font-medium text-[#2563EB] hover:bg-blue-50 dark:hover:bg-blue-950/30 rounded-lg"
            >
              Reset Filters
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('simulation')}
            className="h-9 px-3.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
          >
            Run Disengagement Simulation
          </button>
          <button
            type="button"
            onClick={fetchDashboard}
            aria-label="Reload dashboard charts"
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-[#1D2939] inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Sync
          </button>
        </div>
      </div>

      {/* 8 Dynamic KPI Cards */}
      <section aria-label="Key Performance Indicators" className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-4"
          >
            <div className="text-xs font-medium text-[#64748B] dark:text-slate-400">
              {k.label}
            </div>
            <div className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${k.accent}`}>
              {k.value}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {k.sub}
            </div>
          </div>
        ))}
      </section>

      {/* Row 1 Charts: A (Lead Priority) + B (Conversion Analysis) + D (Probability Distribution) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* A. Lead Priority Distribution */}
        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Lead Priority Distribution
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('lead-intelligence')}
              className="text-xs text-[#2563EB] hover:underline"
            >
              View leads
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.priorityDistribution}
                  dataKey="count"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={2}
                >
                  {data.priorityDistribution.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* B. Customer Conversion Analysis */}
        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
            Customer Conversion Analysis
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.conversionAnalysis.map((d) => ({
                  ...d,
                  shortName:
                    d.name === 'Actual Conversions'
                      ? 'Actual'
                      : d.name === 'Predicted Conversions'
                        ? 'Predicted'
                        : 'Non-Conv.',
                }))}
                margin={{ top: 10, right: 10, left: -10, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                <XAxis dataKey="shortName" interval={0} tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                  <Cell fill="#16A34A" />
                  <Cell fill="#2563EB" />
                  <Cell fill="#94A3B8" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* D. Conversion Probability Distribution */}
        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
            Conversion Probability Distribution
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.probabilityDistribution} margin={{ top: 10, right: 10, left: -10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#2563EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 2: C (Engagement Trends) + E (Enquiry Category Analysis) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* C. Customer Engagement Trends */}
        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Customer Engagement Trends
            </h2>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1D2939] rounded-lg">
              {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setTrendGranularity(g)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                    trendGranularity === g
                      ? 'bg-white dark:bg-[#101828] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendSeries} margin={{ top: 10, right: 10, left: -10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="avgEngagement"
                  name="Avg Engagement Score"
                  stroke="#2563EB"
                  fill="#2563EB"
                  fillOpacity={0.14}
                />
                <Area
                  type="monotone"
                  dataKey="conversions"
                  name="Conversions"
                  stroke="#16A34A"
                  fill="#16A34A"
                  fillOpacity={0.12}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* E. Enquiry Category Analysis */}
        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
            Enquiry Category Analysis
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.categoryAnalysis} margin={{ top: 10, right: 10, left: -10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="total" name="Total Leads" fill="#64748B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="predictedConversions" name="Predicted Conv." fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="actualConversions" name="Actual Conv." fill="#16A34A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 3: F (Dormant Customer Analysis) + G (Customer Interaction Channels) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* F. Dormant Customer Analysis */}
        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Dormant Customer Analysis
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('dormant')}
              className="text-xs text-[#2563EB] hover:underline"
            >
              Inspect dormant leads
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.dormantAnalysis} margin={{ top: 10, right: 10, left: -10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                <XAxis dataKey="status" interval={0} tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                  <Cell fill="#16A34A" />
                  <Cell fill="#F59E0B" />
                  <Cell fill="#7C3AED" />
                  <Cell fill="#DC2626" />
                  <Cell fill="#64748B" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* G. Customer Interaction Channels */}
        <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
            Customer Interaction Channels (Total Volume)
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.interactionChannels}
                layout="vertical"
                margin={{ top: 10, right: 20, left: 10, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="channel" tick={{ fontSize: 11 }} width={125} />
                <Tooltip />
                <Bar dataKey="count" fill="#7C3AED" radius={[0, 6, 6, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
