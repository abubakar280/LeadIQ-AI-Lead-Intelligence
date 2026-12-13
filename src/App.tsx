import { useEffect, useState } from 'react';
import { api } from './api/client';
import { CustomerProfileModal } from './components/CustomerProfileModal';
import { DEMO_STEPS, DemoModePanel } from './components/DemoModePanel';
import { Layout, type NavPageId } from './components/Layout';
import { DEFAULT_SETTINGS } from './ml/mlEngine';
import type { AppSettings } from './ml/types';
import { AdvancedChallengePage } from './pages/AdvancedChallengePage';
import { ApiDocsPage } from './pages/ApiDocsPage';
import { ConversionPredictionsPage } from './pages/ConversionPredictionsPage';
import { CustomerManagementPage } from './pages/CustomerManagementPage';
import { DatasetManagementPage } from './pages/DatasetManagementPage';
import { DormantCustomersPage } from './pages/DormantCustomersPage';
import { ExplainableAIPage } from './pages/ExplainableAIPage';
import { LeadIntelligencePage } from './pages/LeadIntelligencePage';
import { ModelEvaluationPage } from './pages/ModelEvaluationPage';
import { OverviewPage } from './pages/OverviewPage';
import { ReactivationStudioPage } from './pages/ReactivationStudioPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  const [activePage, setActivePage] = useState<NavPageId>('overview');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [refreshToken, setRefreshToken] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [globalSearch, setGlobalSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');

  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [reactivationCustomerId, setReactivationCustomerId] = useState<string>('CUST-1024');
  const [explainCustomerId, setExplainCustomerId] = useState<string>('CUST-1024');

  const [demoModeOpen, setDemoModeOpen] = useState(false);
  const [demoStepIndex, setDemoStepIndex] = useState(0);

  const [alerts, setAlerts] = useState<
    { title: string; detail: string; targetPage: NavPageId }[]
  >([]);

  useEffect(() => {
    api
      .getSettings()
      .then((res) => setSettings(res.settings))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  useEffect(() => {
    Promise.all([api.getDashboard(), api.getDataStats()])
      .then(([dash, stats]) => {
        setAlerts([
          {
            title: `${dash.kpis.dormantCustomers.toLocaleString()} Dormant / Disengaged Leads`,
            detail: 'Review inactive customers and launch Gemini AI reactivation.',
            targetPage: 'dormant',
          },
          {
            title: `${stats.stats.incompleteHistoryCount.toLocaleString()} Incomplete Histories Flagged`,
            detail: 'Missing fields isolated safely for manual review.',
            targetPage: 'explainable-ai',
          },
          {
            title: `${dash.kpis.hotLeads.toLocaleString()} High-Priority Hot Leads`,
            detail: 'Prioritised by calibrated ML conversion probabilities.',
            targetPage: 'lead-intelligence',
          },
        ]);
      })
      .catch(() => {});
  }, [refreshToken]);

  const triggerRefresh = async () => {
    setIsRefreshing(true);
    setRefreshToken((t) => t + 1);
    setTimeout(() => setIsRefreshing(false), 450);
  };

  const handleToggleTheme = async () => {
    const nextTheme = settings.theme === 'light' ? 'dark' : 'light';
    setSettings((s) => ({ ...s, theme: nextTheme }));
    try {
      await api.updateSettings({ theme: nextTheme });
    } catch {
      // Theme still toggled locally
    }
  };

  const handleGlobalSearchSubmit = () => {
    const q = globalSearch.trim();
    if (!q) return;
    if (/^CUST-\d+$/i.test(q)) {
      setSelectedProfileId(q.toUpperCase());
      setGlobalSearch('');
      return;
    }
    setSubmittedSearch(q);
    setActivePage('customers');
  };

  const handleDemoStepSelect = (idx: number) => {
    setDemoStepIndex(idx);
    const step = DEMO_STEPS[idx];
    if (step) {
      setActivePage(step.targetPage);
    }
  };

  return (
    <Layout
      activePage={activePage}
      onNavigate={(page) => setActivePage(page)}
      globalSearch={globalSearch}
      onGlobalSearchChange={setGlobalSearch}
      onGlobalSearchSubmit={handleGlobalSearchSubmit}
      theme={settings.theme}
      onToggleTheme={handleToggleTheme}
      onRefreshAnalytics={triggerRefresh}
      isRefreshing={isRefreshing}
      demoModeOpen={demoModeOpen}
      onToggleDemoMode={() => {
        const next = !demoModeOpen;
        setDemoModeOpen(next);
        if (next) {
          handleDemoStepSelect(0);
        }
      }}
      alerts={alerts}
    >
      <DemoModePanel
        open={demoModeOpen}
        currentStep={demoStepIndex}
        onSelectStep={handleDemoStepSelect}
        onClose={() => setDemoModeOpen(false)}
      />

      {activePage === 'overview' && (
        <OverviewPage
          refreshToken={refreshToken}
          onNavigate={(page) => setActivePage(page)}
        />
      )}

      {activePage === 'lead-intelligence' && (
        <LeadIntelligencePage
          settings={settings}
          onSelectCustomer={(cid) => setSelectedProfileId(cid)}
          refreshToken={refreshToken}
          initialSearch={submittedSearch}
        />
      )}

      {activePage === 'customers' && (
        <CustomerManagementPage
          onSelectCustomer={(cid) => setSelectedProfileId(cid)}
          refreshToken={refreshToken}
          initialSearch={submittedSearch}
        />
      )}

      {activePage === 'predictions' && <ConversionPredictionsPage />}

      {activePage === 'dormant' && (
        <DormantCustomersPage
          settings={settings}
          onSelectCustomer={(cid) => setSelectedProfileId(cid)}
          onOpenReactivation={(cid) => {
            setReactivationCustomerId(cid);
            setActivePage('reactivation');
          }}
          refreshToken={refreshToken}
        />
      )}

      {activePage === 'reactivation' && (
        <ReactivationStudioPage initialCustomerId={reactivationCustomerId} />
      )}

      {activePage === 'simulation' && (
        <AdvancedChallengePage
          onOpenReactivation={(cid) => {
            setReactivationCustomerId(cid);
            setActivePage('reactivation');
          }}
        />
      )}

      {activePage === 'evaluation' && (
        <ModelEvaluationPage
          refreshToken={refreshToken}
          onSettingsChanged={() => {
            api.getSettings().then((r) => setSettings(r.settings)).catch(() => {});
            setRefreshToken((t) => t + 1);
          }}
        />
      )}

      {activePage === 'explainable-ai' && (
        <ExplainableAIPage initialCustomerId={explainCustomerId} />
      )}

      {activePage === 'dataset' && (
        <DatasetManagementPage
          refreshToken={refreshToken}
          onDatasetChanged={() => setRefreshToken((t) => t + 1)}
        />
      )}

      {activePage === 'api-docs' && <ApiDocsPage />}

      {activePage === 'settings' && (
        <SettingsPage
          settings={settings}
          onSettingsSaved={(updated) => {
            setSettings(updated);
            setRefreshToken((t) => t + 1);
          }}
          onDataReset={() => {
            api.getSettings().then((r) => setSettings(r.settings)).catch(() => {});
            setRefreshToken((t) => t + 1);
          }}
        />
      )}

      <CustomerProfileModal
        customerId={selectedProfileId}
        onClose={() => setSelectedProfileId(null)}
        onCustomerUpdated={() => setRefreshToken((t) => t + 1)}
        onOpenReactivation={(cid) => {
          setReactivationCustomerId(cid);
          setActivePage('reactivation');
        }}
        onOpenExplainableAi={(cid) => {
          setExplainCustomerId(cid);
          setActivePage('explainable-ai');
        }}
      />
    </Layout>
  );
}
