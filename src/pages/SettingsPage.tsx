import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, Save } from 'lucide-react';
import { api } from '../api/client';
import type { AppSettings } from '../ml/types';

interface SettingsPageProps {
  settings: AppSettings;
  onSettingsSaved: (updated: AppSettings) => void;
  onDataReset: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  onSettingsSaved,
  onDataReset,
}) => {
  const [form, setForm] = useState<AppSettings>(settings);
  const [health, setHealth] = useState<{
    status: string;
    geminiConfigured: boolean;
    datasetRecords: number;
    modelsTrainedAt: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    api.health().then(setHealth).catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await api.updateSettings(form);
      onSettingsSaved(res.settings);
      setMessage(`Settings saved and ${res.rescoredCount.toLocaleString()} customer records re-scored.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReset = async () => {
    setResetting(true);
    setError(null);
    try {
      const res = await api.resetAllData();
      setConfirmResetOpen(false);
      setMessage(res.message);
      onDataReset();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Status Summary */}
      <div className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div>
          <div className="text-slate-500">Application</div>
          <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
            LeadIQ · AI Lead Intelligence
          </div>
          <div className="text-slate-500 mt-0.5">API Status: {health?.status === 'ok' ? 'Connected' : 'Checking...'}</div>
        </div>
        <div>
          <div className="text-slate-500">Gemini API Integration</div>
          <div className={`font-semibold mt-0.5 ${health?.geminiConfigured ? 'text-[#16A34A]' : 'text-[#D97706]'}`}>
            {health?.geminiConfigured ? 'Configured (Server-Side)' : 'Key Not Configured in Secrets'}
          </div>
          <div className="text-slate-500 mt-0.5">Model: gemini-4-hydrogen</div>
        </div>
        <div>
          <div className="text-slate-500">Active Dataset</div>
          <div className="font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {health ? `${health.datasetRecords.toLocaleString()} records` : '—'}
          </div>
          <div className="text-slate-500 mt-0.5">
            Trained: {health?.modelsTrainedAt ? new Date(health.modelsTrainedAt).toLocaleDateString() : '—'}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Configurable ML & Business Rule Form */}
      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5 text-xs"
      >
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Model, Priority & Inactivity Business Rules
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pref-model" className="block text-slate-600 dark:text-slate-400 mb-1">
              Preferred Scoring Model
            </label>
            <select
              id="pref-model"
              value={form.preferredModel}
              onChange={(e) => setForm({ ...form, preferredModel: e.target.value as AppSettings['preferredModel'] })}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
            >
              <option value="random_forest">Random Forest Classifier</option>
              <option value="logistic_regression">Logistic Regression Classifier</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-theme" className="block text-slate-600 dark:text-slate-400 mb-1">
              Interface Theme
            </label>
            <select
              id="pref-theme"
              value={form.theme}
              onChange={(e) => setForm({ ...form, theme: e.target.value as 'light' | 'dark' })}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
            >
              <option value="light">Light Enterprise</option>
              <option value="dark">Dark Slate</option>
            </select>
          </div>

          <div>
            <label htmlFor="hot-thresh" className="block text-slate-600 dark:text-slate-400 mb-1">
              Hot Lead Minimum Probability (%)
            </label>
            <input
              id="hot-thresh"
              type="number"
              min={50}
              max={95}
              value={form.hotThreshold}
              onChange={(e) => setForm({ ...form, hotThreshold: Number(e.target.value) })}
              className="w-full h-9 px-3 font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
            />
          </div>

          <div>
            <label htmlFor="warm-thresh" className="block text-slate-600 dark:text-slate-400 mb-1">
              Warm Lead Minimum Probability (%)
            </label>
            <input
              id="warm-thresh"
              type="number"
              min={15}
              max={70}
              value={form.warmThreshold}
              onChange={(e) => setForm({ ...form, warmThreshold: Number(e.target.value) })}
              className="w-full h-9 px-3 font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
            />
          </div>

          <div>
            <label htmlFor="active-days" className="block text-slate-600 dark:text-slate-400 mb-1">
              Active Max Inactivity (Days)
            </label>
            <input
              id="active-days"
              type="number"
              min={3}
              max={30}
              value={form.activeMaxDays}
              onChange={(e) => setForm({ ...form, activeMaxDays: Number(e.target.value) })}
              className="w-full h-9 px-3 font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
            />
          </div>

          <div>
            <label htmlFor="atrisk-days" className="block text-slate-600 dark:text-slate-400 mb-1">
              At Risk Max Inactivity (Days)
            </label>
            <input
              id="atrisk-days"
              type="number"
              min={10}
              max={60}
              value={form.atRiskMaxDays}
              onChange={(e) => setForm({ ...form, atRiskMaxDays: Number(e.target.value) })}
              className="w-full h-9 px-3 font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
            />
          </div>

          <div>
            <label htmlFor="dormant-days" className="block text-slate-600 dark:text-slate-400 mb-1">
              Dormant Max Inactivity (Days)
            </label>
            <input
              id="dormant-days"
              type="number"
              min={20}
              max={120}
              value={form.dormantMaxDays}
              onChange={(e) => setForm({ ...form, dormantMaxDays: Number(e.target.value) })}
              className="w-full h-9 px-3 font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939]"
            />
          </div>

          <div className="flex items-center gap-2.5 pt-5">
            <input
              id="use-cal"
              type="checkbox"
              checked={form.useCalibratedProbabilities}
              onChange={(e) => setForm({ ...form, useCalibratedProbabilities: e.target.checked })}
              className="w-4 h-4 rounded border-slate-300"
            />
            <label htmlFor="use-cal" className="text-slate-700 dark:text-slate-200 font-medium">
              Use Platt-Calibrated Probabilities for Priority Scoring
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="h-9 px-4 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Saving & Re-scoring...' : 'Save Settings & Re-score Customers'}
        </button>
      </form>

      {/* Destructive Data Reset */}
      <div className="bg-white dark:bg-[#101828] border border-red-200 dark:border-red-900/60 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#DC2626] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              Data Reset Control
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Restores the default 5,500 synthetic customer records, default thresholds, and freshly trained ML models.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="h-9 px-3.5 rounded-lg border border-[#DC2626] text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Application Data
          </button>
        </div>

        {confirmResetOpen && (
          <div className="p-4 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <span className="text-red-900 dark:text-red-200 font-medium">
              Confirm destructive reset? Any custom interactions, uploaded CSV records, and reactivation logs will be replaced.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#101828]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleConfirmReset}
                className="px-3 py-1.5 rounded-md bg-[#DC2626] text-white font-semibold"
              >
                {resetting ? 'Resetting...' : 'Yes, Reset Everything'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
