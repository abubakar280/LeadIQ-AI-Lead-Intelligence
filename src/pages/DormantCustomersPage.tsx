import React, { useEffect, useState } from 'react';
import { AlertTriangle, Search, Sparkles } from 'lucide-react';
import { api, type DormantCustomersPayload } from '../api/client';
import type { AppSettings } from '../ml/types';

interface DormantCustomersPageProps {
  settings: AppSettings;
  onSelectCustomer: (customerId: string) => void;
  onOpenReactivation: (customerId: string) => void;
  refreshToken: number;
}

export const DormantCustomersPage: React.FC<DormantCustomersPageProps> = ({
  settings,
  onSelectCustomer,
  onOpenReactivation,
  refreshToken,
}) => {
  const [data, setData] = useState<DormantCustomersPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL_INACTIVE');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await api.getDormantCustomers({ status: statusFilter, search, page, limit: 25 });
        if (active) setData(res);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [statusFilter, search, page, refreshToken]);

  const statusTabs = [
    { key: 'ALL_INACTIVE', label: 'All Non-Active' },
    { key: 'AT_RISK', label: `At Risk (${settings.activeMaxDays + 1}–${settings.atRiskMaxDays}d)` },
    { key: 'DORMANT', label: `Dormant (${settings.atRiskMaxDays + 1}–${settings.dormantMaxDays}d)` },
    { key: 'DISENGAGED', label: `Disengaged (>${settings.dormantMaxDays}d)` },
    { key: 'INCOMPLETE_HISTORY', label: 'Incomplete History' },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Responsible AI Missing-Data Distinction */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Dormant Customer Detection Engine
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Configurable Business Rules: Active 0–{settings.activeMaxDays}d · At Risk {settings.activeMaxDays + 1}–{settings.atRiskMaxDays}d · Dormant {settings.atRiskMaxDays + 1}–{settings.dormantMaxDays}d · Disengaged &gt;{settings.dormantMaxDays}d
            </p>
          </div>
        </div>

        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <span className="font-semibold">Safeguard Against Misinterpreting Missing Data:</span>{' '}
            Customers missing interaction timestamps or channel logs are separated into <span className="font-semibold">Incomplete History</span> / <span className="font-semibold">Unknown</span> rather than automatically labeled as disengaged or zero-interest.
          </div>
        </div>
      </div>

      {/* Summary Counts */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="text-xs text-slate-500">Active</div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#16A34A] mt-1">
              {(data.summary.ACTIVE ?? 0).toLocaleString()}
            </div>
          </div>
          <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="text-xs text-slate-500">At Risk</div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#D97706] mt-1">
              {(data.summary.AT_RISK ?? 0).toLocaleString()}
            </div>
          </div>
          <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="text-xs text-slate-500">Dormant</div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#7C3AED] mt-1">
              {(data.summary.DORMANT ?? 0).toLocaleString()}
            </div>
          </div>
          <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="text-xs text-slate-500">Disengaged</div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#DC2626] mt-1">
              {(data.summary.DISENGAGED ?? 0).toLocaleString()}
            </div>
          </div>
          <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="text-xs text-slate-500">Incomplete History</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-700 dark:text-slate-300 mt-1">
              {((data.summary.INCOMPLETE_HISTORY ?? 0) + (data.summary.UNKNOWN ?? 0)).toLocaleString()}
            </div>
          </div>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row gap-3 justify-between">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1D2939] rounded-lg overflow-x-auto">
          {statusTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setPage(1);
                setStatusFilter(t.key);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                statusFilter === t.key
                  ? 'bg-white dark:bg-[#101828] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search dormant customers..."
            aria-label="Search dormant customers"
            className="w-full h-9 pl-9 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#1D2939]/60">
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Previous Enquiry</th>
                <th className="py-3 px-4">Last Interaction</th>
                <th className="py-3 px-4">Days Inactive</th>
                <th className="py-3 px-4">Prev → Current Prob.</th>
                <th className="py-3 px-4">Unanswered F/U</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Reactivate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Analyzing engagement inactivity...
                  </td>
                </tr>
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    No customers in this segment.
                  </td>
                </tr>
              ) : (
                data.items.map((c) => (
                  <tr key={c.customer_id} className="hover:bg-slate-50 dark:hover:bg-[#1D2939]/40">
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => onSelectCustomer(c.customer_id)}
                        className="font-mono text-[#2563EB] hover:underline font-medium"
                      >
                        {c.customer_id}
                      </button>
                      <div className="font-medium text-slate-900 dark:text-slate-100">{c.customer_name}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{c.enquiry_category}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {c.last_interaction_date ?? 'Missing timestamp'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums font-semibold">
                      {c.days_since_last_interaction !== null ? `${c.days_since_last_interaction}d` : 'Unknown'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {c.previous_probability !== null ? `${c.previous_probability}%` : '—'} →{' '}
                      <span className="font-semibold text-slate-900 dark:text-white">{c.calibrated_probability}%</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {c.unanswered_follow_ups}
                    </td>
                    <td className="py-2.5 px-4 font-semibold">
                      <span
                        className={
                          c.customer_activity_status === 'DISENGAGED'
                            ? 'text-[#DC2626]'
                            : c.customer_activity_status === 'DORMANT'
                              ? 'text-[#7C3AED]'
                              : c.customer_activity_status === 'AT_RISK'
                                ? 'text-[#D97706]'
                                : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {c.customer_activity_status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenReactivation(c.customer_id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#2563EB] hover:bg-blue-700 text-white text-[11px] font-medium whitespace-nowrap"
                      >
                        <Sparkles className="w-3 h-3" />
                        Reactivate
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {data && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span className="tabular-nums">
              Showing {data.items.length} of {data.total.toLocaleString()} records (Page {data.page} of {data.totalPages})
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
