import React, { useEffect, useState } from 'react';
import { AlertTriangle, Eye, Search } from 'lucide-react';
import { api, type PaginatedCustomers } from '../api/client';

interface CustomerManagementPageProps {
  onSelectCustomer: (customerId: string) => void;
  refreshToken: number;
  initialSearch?: string;
}

export const CustomerManagementPage: React.FC<CustomerManagementPageProps> = ({
  onSelectCustomer,
  refreshToken,
  initialSearch = '',
}) => {
  const [data, setData] = useState<PaginatedCustomers | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(initialSearch);
  const [activityStatus, setActivityStatus] = useState('ALL');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (initialSearch) setSearch(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    let active = true;
    const fetchCustomers = async () => {
      setLoading(true);
      try {
        const res = await api.getCustomers({
          page,
          limit: 25,
          search,
          activityStatus,
          sortBy: 'customer_id',
          sortDir: 'asc',
        });
        if (active) setData(res);
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchCustomers();
    return () => {
      active = false;
    };
  }, [page, search, activityStatus, refreshToken]);

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Customer Directory & Interaction Records
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Click any customer to view full channel history, add new interactions, and trigger live ML prediction recalculation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onSelectCustomer('CUST-1024')}
          className="h-9 px-3.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
        >
          Inspect Featured Lead (CUST-1024)
        </button>
      </div>

      {/* Search & Status Filter */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search by ID (e.g. CUST-1024), name, or email..."
            aria-label="Search customers"
            className="w-full h-9 pl-9 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
          />
        </div>
        <select
          aria-label="Filter by activity status"
          value={activityStatus}
          onChange={(e) => {
            setPage(1);
            setActivityStatus(e.target.value);
          }}
          className="h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
        >
          <option value="ALL">All Activity Statuses</option>
          <option value="ACTIVE">Active (0–15d)</option>
          <option value="AT_RISK">At Risk (16–30d)</option>
          <option value="DORMANT">Dormant (31–60d)</option>
          <option value="DISENGAGED">Disengaged (&gt;60d)</option>
          <option value="INCOMPLETE_HISTORY">Incomplete History</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#1D2939]/60">
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Calls</th>
                <th className="py-3 px-4">Msgs (R/S)</th>
                <th className="py-3 px-4">Activity Status</th>
                <th className="py-3 px-4">RF / LR Prob.</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    Loading customer records...
                  </td>
                </tr>
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    No customers match your query.
                  </td>
                </tr>
              ) : (
                data.items.map((c) => (
                  <tr key={c.customer_id} className="hover:bg-slate-50 dark:hover:bg-[#1D2939]/40">
                    <td className="py-2.5 px-4 font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                      {c.customer_id}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        {c.customer_name}
                        {c.has_incomplete_history && (
                          <span title={c.data_quality_notes}>
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">{c.email}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                      {c.enquiry_category}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {c.total_calls ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {c.total_messages_replied ?? '—'}/{c.total_messages_sent ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                      {c.customer_activity_status.replace('_', ' ')}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {c.rf_calibrated_probability}% / {c.lr_calibrated_probability}%
                    </td>
                    <td className="py-2.5 px-4 font-semibold">
                      <span
                        className={
                          c.lead_priority === 'HOT'
                            ? 'text-[#16A34A]'
                            : c.lead_priority === 'WARM'
                              ? 'text-[#D97706]'
                              : 'text-[#DC2626]'
                        }
                      >
                        {c.lead_priority}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectCustomer(c.customer_id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1D2939] text-xs font-medium"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Open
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
              Total: {data.total.toLocaleString()} customers · Page {data.page} of {data.totalPages}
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
