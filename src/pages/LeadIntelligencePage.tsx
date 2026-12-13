import React, { useEffect, useState } from 'react';
import { ArrowUpDown, Download, RefreshCw, Search } from 'lucide-react';
import { api, type PaginatedCustomers } from '../api/client';
import type { AppSettings, EnrichedCustomer } from '../ml/types';

interface LeadIntelligencePageProps {
  settings: AppSettings;
  onSelectCustomer: (customerId: string) => void;
  refreshToken: number;
  initialSearch?: string;
}

export const LeadIntelligencePage: React.FC<LeadIntelligencePageProps> = ({
  settings,
  onSelectCustomer,
  refreshToken,
  initialSearch = '',
}) => {
  const [data, setData] = useState<PaginatedCustomers | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingPreds, setRefreshingPreds] = useState(false);

  const [search, setSearch] = useState(initialSearch);
  const [priority, setPriority] = useState('ALL');
  const [category, setCategory] = useState('ALL');
  const [sortBy, setSortBy] = useState<'calibrated_probability' | 'engagement_score' | 'last_interaction'>('calibrated_probability');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (initialSearch) setSearch(initialSearch);
  }, [initialSearch]);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getCustomers({
        page,
        limit: 25,
        search,
        priority,
        category,
        sortBy,
        sortDir,
      });
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [page, search, priority, category, sortBy, sortDir, refreshToken]);

  const handleSort = (col: 'calibrated_probability' | 'engagement_score' | 'last_interaction') => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const handleRefreshPredictions = async () => {
    setRefreshingPreds(true);
    try {
      await api.updateSettings(settings);
      await load();
    } finally {
      setRefreshingPreds(false);
    }
  };

  const exportUrl = `/api/data/export?priority=${encodeURIComponent(priority)}&category=${encodeURIComponent(category)}&search=${encodeURIComponent(search)}`;

  const renderPriorityBadge = (p: EnrichedCustomer['lead_priority']) => {
    if (p === 'HOT') {
      return (
        <span className="inline-block px-2 py-0.5 text-[11px] font-semibold rounded border border-[#16A34A]/30 bg-[#16A34A]/10 text-[#16A34A]">
          HOT
        </span>
      );
    }
    if (p === 'WARM') {
      return (
        <span className="inline-block px-2 py-0.5 text-[11px] font-semibold rounded border border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#D97706]">
          WARM
        </span>
      );
    }
    return (
      <span className="inline-block px-2 py-0.5 text-[11px] font-semibold rounded border border-[#DC2626]/30 bg-[#DC2626]/10 text-[#DC2626]">
        COLD
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Threshold Info & Controls */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Automated Lead Scoring & Priority Segmentation
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Active Model: <span className="font-medium text-slate-800 dark:text-slate-200">{settings.preferredModel === 'random_forest' ? 'Random Forest' : 'Logistic Regression'}</span>
            {' · '}Hot ≥ {settings.hotThreshold}% · Warm {settings.warmThreshold}–{settings.hotThreshold - 1}% · Cold &lt; {settings.warmThreshold}%
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleRefreshPredictions}
            disabled={refreshingPreds}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-[#1D2939]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingPreds ? 'animate-spin' : ''}`} />
            Refresh Predictions
          </button>

          <a
            href={exportUrl}
            download="leadiq_filtered_leads.csv"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            Export Filtered CSV
          </a>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Filter by customer name, ID, or email..."
            aria-label="Filter leads by customer name or ID"
            className="w-full h-9 pl-9 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1D2939] rounded-lg shrink-0">
          {(['ALL', 'HOT', 'WARM', 'COLD'] as const).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => {
                setPage(1);
                setPriority(tier);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                priority === tier
                  ? 'bg-white dark:bg-[#101828] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tier === 'ALL' ? 'All Tiers' : tier}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by enquiry category"
          value={category}
          onChange={(e) => {
            setPage(1);
            setCategory(e.target.value);
          }}
          className="h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
        >
          <option value="ALL">All Categories</option>
          <option value="Product enquiry">Product enquiry</option>
          <option value="Service enquiry">Service enquiry</option>
          <option value="Pricing enquiry">Pricing enquiry</option>
          <option value="Consultation">Consultation</option>
          <option value="General enquiry">General enquiry</option>
        </select>
      </div>

      {/* Lead Table */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#1D2939]/60">
                <th className="py-3 px-4">Customer ID</th>
                <th className="py-3 px-4">Customer Name</th>
                <th className="py-3 px-4">Enquiry Category</th>
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => handleSort('calibrated_probability')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                  >
                    Conversion Prob.
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => handleSort('engagement_score')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                  >
                    Engagement
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => handleSort('last_interaction')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                  >
                    Last Interaction
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4">Suggested Next Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Scoring and loading leads...
                  </td>
                </tr>
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    No matching leads found for the selected filters.
                  </td>
                </tr>
              ) : (
                data.items.map((c) => (
                  <tr
                    key={c.customer_id}
                    className="hover:bg-slate-50 dark:hover:bg-[#1D2939]/40 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums font-medium">
                      <button
                        type="button"
                        onClick={() => onSelectCustomer(c.customer_id)}
                        className="text-[#2563EB] hover:underline"
                      >
                        {c.customer_id}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                      <button
                        type="button"
                        onClick={() => onSelectCustomer(c.customer_id)}
                        className="text-left hover:underline"
                      >
                        {c.customer_name}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                      {c.enquiry_category}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {settings.useCalibratedProbabilities ? c.calibrated_probability : c.raw_probability}%
                    </td>
                    <td className="py-2.5 px-4">{renderPriorityBadge(c.lead_priority)}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {c.engagement_score ?? 'N/A'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {c.last_interaction_date ?? 'Incomplete'} ({c.days_since_last_interaction ?? '?'}d)
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 max-w-xs truncate" title={c.suggested_action}>
                      {c.suggested_action}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {data && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span className="tabular-nums">
              Showing {data.items.length} of {data.total.toLocaleString()} leads (Page {data.page} of {data.totalPages})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= data.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
