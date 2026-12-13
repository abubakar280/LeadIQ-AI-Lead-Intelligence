import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  RefreshCw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { CustomerRecord, DatasetQualityStats, EnrichedCustomer } from '../ml/types';

interface DatasetManagementPageProps {
  onDatasetChanged: () => void;
  refreshToken: number;
}

export const DatasetManagementPage: React.FC<DatasetManagementPageProps> = ({
  onDatasetChanged,
  refreshToken,
}) => {
  const [stats, setStats] = useState<DatasetQualityStats | null>(null);
  const [preview, setPreview] = useState<EnrichedCustomer[]>([]);
  const [trainedAt, setTrainedAt] = useState('');
  const [recordCountInput, setRecordCountInput] = useState(5500);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // CSV upload preview state
  const [pendingCsvText, setPendingCsvText] = useState<string | null>(null);
  const [uploadPreviewRows, setUploadPreviewRows] = useState<CustomerRecord[] | null>(null);
  const [uploadStats, setUploadStats] = useState<DatasetQualityStats | null>(null);
  const [uploadWarnings, setUploadWarnings] = useState<string[]>([]);

  const loadStats = async () => {
    try {
      const res = await api.getDataStats();
      setStats(res.stats);
      setPreview(res.preview);
      setTrainedAt(res.trainedAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dataset statistics.');
    }
  };

  useEffect(() => {
    loadStats();
  }, [refreshToken]);

  const handleGenerate = async () => {
    setBusy('generate');
    setError(null);
    setMessage(null);
    try {
      const res = await api.generateDataset(recordCountInput);
      setMessage(res.message);
      setStats(res.stats);
      await loadStats();
      onDatasetChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Synthetic dataset generation failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleClean = async () => {
    setBusy('clean');
    setError(null);
    setMessage(null);
    try {
      const res = await api.cleanDataset();
      setMessage(res.message);
      setStats(res.stats);
      await loadStats();
      onDatasetChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dataset cleaning failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleRetrain = async () => {
    setBusy('retrain');
    setError(null);
    setMessage(null);
    try {
      const res = await api.trainModels();
      setMessage(res.message);
      await loadStats();
      onDatasetChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Model retraining failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setMessage(null);
    setBusy('upload');
    try {
      const text = await file.text();
      const res = await api.uploadCsv(text, false);
      setPendingCsvText(text);
      setUploadPreviewRows(res.previewRows ?? []);
      setUploadStats(res.stats);
      setUploadWarnings(res.warnings ?? []);
    } catch (err) {
      setPendingCsvText(null);
      setUploadPreviewRows(null);
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('CSV validation failed.');
      }
    } finally {
      setBusy(null);
      e.target.value = '';
    }
  };

  const handleConfirmOverwrite = async () => {
    if (!pendingCsvText) return;
    setBusy('confirmUpload');
    setError(null);
    try {
      const res = await api.uploadCsv(pendingCsvText, true);
      setMessage(res.message || 'CSV uploaded and models retrained.');
      setPendingCsvText(null);
      setUploadPreviewRows(null);
      setUploadStats(null);
      await loadStats();
      onDatasetChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Actions & Synthetic Generator */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-[#2563EB]" />
              Dataset Management, Synthetic Generation & CSV Pipeline
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              All records below are clearly marked synthetic unless imported via CSV. Last trained: {trainedAt ? new Date(trainedAt).toLocaleString() : '—'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <a
              href="/api/data/sample-csv"
              download="leadiq_sample_template.csv"
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-[#1D2939]"
            >
              <Download className="w-3.5 h-3.5" />
              Sample CSV
            </a>
            <a
              href="/api/data/export"
              download="leadiq_customers_export.csv"
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-[#1D2939]"
            >
              <Download className="w-3.5 h-3.5" />
              Download Full CSV
            </a>
            <label className="h-9 px-3 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Upload CSV
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileSelected}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {/* Synthetic Regeneration + Clean + Retrain Controls */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="synth-count" className="text-xs text-slate-600 dark:text-slate-300">
              Synthetic Record Count (5,000–10,000):
            </label>
            <input
              id="synth-count"
              type="number"
              min={5000}
              max={10000}
              step={500}
              value={recordCountInput}
              onChange={(e) => setRecordCountInput(Number(e.target.value))}
              className="h-9 w-24 px-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] tabular-nums"
            />
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={busy !== null}
            className="h-9 px-3.5 rounded-lg bg-[#7C3AED] hover:bg-violet-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {busy === 'generate' ? 'Generating & Training...' : 'Regenerate Synthetic Dataset'}
          </button>

          <button
            type="button"
            onClick={handleClean}
            disabled={busy !== null}
            className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-[#1D2939] disabled:opacity-50"
          >
            {busy === 'clean' ? 'Cleaning...' : 'Clean & Deduplicate'}
          </button>

          <button
            type="button"
            onClick={handleRetrain}
            disabled={busy !== null}
            className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-[#1D2939] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy === 'retrain' ? 'animate-spin' : ''}`} />
            {busy === 'retrain' ? 'Retraining...' : 'Recalculate Features & Retrain'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Validation / Pipeline Error</div>
            <div className="mt-0.5">{error}</div>
          </div>
        </div>
      )}

      {message && (
        <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* CSV Upload Confirmation Preview Box */}
      {uploadPreviewRows && uploadStats && (
        <div className="bg-white dark:bg-[#101828] border border-[#2563EB] rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                CSV Validation Passed — Confirm Dataset Replacement
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
                Parsed {uploadStats.totalRecords.toLocaleString()} valid unique records · {uploadStats.duplicateIdsRemoved} duplicates removed · Conversion rate {(uploadStats.conversionRate * 100).toFixed(1)}%
              </p>
              {uploadWarnings.map((w, i) => (
                <p key={i} className="text-xs text-amber-600 mt-1">{w}</p>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingCsvText(null);
                  setUploadPreviewRows(null);
                }}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmOverwrite}
                disabled={busy === 'confirmUpload'}
                className="h-9 px-4 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold"
              >
                {busy === 'confirmUpload' ? 'Importing & Training...' : 'Confirm Overwrite & Retrain'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-48 border border-slate-100 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-slate-50 dark:bg-[#1D2939]">
                <tr>
                  <th className="py-2 px-3">ID</th>
                  <th className="py-2 px-3">Name</th>
                  <th className="py-2 px-3">Category</th>
                  <th className="py-2 px-3">Calls</th>
                  <th className="py-2 px-3">Msgs (R/S)</th>
                  <th className="py-2 px-3">Converted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {uploadPreviewRows.map((r) => (
                  <tr key={r.customer_id}>
                    <td className="py-1.5 px-3">{r.customer_id}</td>
                    <td className="py-1.5 px-3 font-sans">{r.customer_name}</td>
                    <td className="py-1.5 px-3 font-sans">{r.enquiry_category}</td>
                    <td className="py-1.5 px-3">{r.total_calls ?? 'null'}</td>
                    <td className="py-1.5 px-3">{r.total_messages_replied ?? 'null'}/{r.total_messages_sent ?? 'null'}</td>
                    <td className="py-1.5 px-3">{r.conversion_status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Dataset Quality & Missing Value Statistics */}
      {stats && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Dataset Health & Distribution
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#1D2939]">
                <div className="text-slate-500">Total Unique Records</div>
                <div className="text-lg font-bold font-mono tabular-nums mt-0.5">{stats.uniqueCustomers.toLocaleString()}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#1D2939]">
                <div className="text-slate-500">Conversion Rate</div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#16A34A] mt-0.5">
                  {(stats.conversionRate * 100).toFixed(1)}%
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#1D2939]">
                <div className="text-slate-500">Incomplete Histories</div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#D97706] mt-0.5">
                  {stats.incompleteHistoryCount.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#1D2939]">
                <div className="text-slate-500">Duplicates / Fixes</div>
                <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                  {stats.duplicateIdsRemoved} / {stats.invalidNumericFixes}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
              Missing-Value Telemetry by Field
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              {Object.entries(stats.missingByField).map(([field, cnt]) => (
                <div key={field} className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">{field}</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{cnt}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Dataset Preview Table */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Active Dataset Preview (First 15 Synthetic / Active Records)
          </h3>
          <span className="text-xs text-slate-500">All identities are synthetic unless uploaded</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1D2939]/60 text-slate-500">
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Name</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Calls</th>
                <th className="py-2.5 px-4">Msgs R/S</th>
                <th className="py-2.5 px-4">F/U S/T</th>
                <th className="py-2.5 px-4">Days Inactive</th>
                <th className="py-2.5 px-4">Converted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
              {preview.map((c) => (
                <tr key={c.customer_id}>
                  <td className="py-2 px-4 font-semibold">{c.customer_id}</td>
                  <td className="py-2 px-4 font-sans">{c.customer_name}</td>
                  <td className="py-2 px-4 font-sans text-slate-600 dark:text-slate-300">{c.enquiry_category}</td>
                  <td className="py-2 px-4">{c.total_calls ?? 'null'}</td>
                  <td className="py-2 px-4">{c.total_messages_replied ?? 'null'}/{c.total_messages_sent ?? 'null'}</td>
                  <td className="py-2 px-4">{c.successful_follow_ups ?? 'null'}/{c.follow_up_count ?? 'null'}</td>
                  <td className="py-2 px-4">{c.days_since_last_interaction ?? 'null'}</td>
                  <td className="py-2 px-4">{c.conversion_status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
