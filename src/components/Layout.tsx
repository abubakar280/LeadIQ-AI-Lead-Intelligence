import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Brain,
  ChevronLeft,
  ChevronRight,
  Database,
  Flame,
  LayoutDashboard,
  Menu,
  Moon,
  Play,
  RefreshCw,
  Search,
  Settings as SettingsIcon,
  Sliders,
  Sparkles,
  Sun,
  UserX,
  Users,
  X,
} from 'lucide-react';

export type NavPageId =
  | 'overview'
  | 'lead-intelligence'
  | 'customers'
  | 'predictions'
  | 'dormant'
  | 'reactivation'
  | 'simulation'
  | 'evaluation'
  | 'explainable-ai'
  | 'dataset'
  | 'api-docs'
  | 'settings';

export const NAV_ITEMS: { id: NavPageId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'lead-intelligence', label: 'Lead Intelligence', icon: Flame },
  { id: 'customers', label: 'Customer Management', icon: Users },
  { id: 'predictions', label: 'Conversion Predictions', icon: Sliders },
  { id: 'dormant', label: 'Dormant Customers', icon: UserX },
  { id: 'reactivation', label: 'AI Reactivation Studio', icon: Sparkles },
  { id: 'simulation', label: 'Advanced Challenge', icon: Activity },
  { id: 'evaluation', label: 'Model Evaluation', icon: BarChart3 },
  { id: 'explainable-ai', label: 'Explainable AI', icon: Brain },
  { id: 'dataset', label: 'Dataset Management', icon: Database },
  { id: 'api-docs', label: 'API Documentation', icon: BookOpen },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

interface LayoutProps {
  activePage: NavPageId;
  onNavigate: (page: NavPageId) => void;
  globalSearch: string;
  onGlobalSearchChange: (val: string) => void;
  onGlobalSearchSubmit: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onRefreshAnalytics: () => void;
  isRefreshing: boolean;
  demoModeOpen: boolean;
  onToggleDemoMode: () => void;
  alerts: { title: string; detail: string; targetPage: NavPageId }[];
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activePage,
  onNavigate,
  globalSearch,
  onGlobalSearchChange,
  onGlobalSearchSubmit,
  theme,
  onToggleTheme,
  onRefreshAnalytics,
  isRefreshing,
  demoModeOpen,
  onToggleDemoMode,
  alerts,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  const activeItem = NAV_ITEMS.find((n) => n.id === activePage) ?? NAV_ITEMS[0];
  const todayLabel = 'Dec 12, 2026';

  const handleNavClick = (id: NavPageId) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1120] text-[#1E293B] dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Collapsible Sidebar */}
      <aside
        aria-label="Primary Sidebar"
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen flex flex-col bg-[#101828] text-slate-200 border-r border-slate-800 transition-all duration-200 shrink-0 ${
          collapsed ? 'w-[72px]' : 'w-[256px]'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800/90 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('overview')}
            className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md"
          >
            <div className="w-8 h-8 rounded-lg bg-[#2563EB] flex items-center justify-center text-white font-bold text-sm shrink-0">
              LQ
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-display font-bold text-base tracking-tight text-white leading-tight whitespace-nowrap">
                  LeadIQ
                </div>
                <div className="text-[11px] text-slate-400 leading-tight whitespace-nowrap">
                  Lead Intelligence
                </div>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1D2939] transition-colors"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1D2939]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activePage;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                title={collapsed ? item.label : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-300 hover:bg-[#1D2939] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Bottom Demo Mode Trigger */}
        <div className="p-3 border-t border-slate-800/90 shrink-0">
          <button
            type="button"
            onClick={onToggleDemoMode}
            className={`w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              demoModeOpen
                ? 'bg-[#7C3AED] text-white'
                : 'bg-[#1D2939] text-slate-200 hover:bg-slate-700'
            }`}
          >
            <Play className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>{demoModeOpen ? 'Exit Demo Mode' : 'Guided Demo Mode'}</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white dark:bg-[#101828] border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="min-w-0">
              <h1 className="font-display text-base font-semibold text-[#101828] dark:text-white truncate">
                {activeItem.label}
              </h1>
              <p className="hidden sm:block text-xs text-[#64748B] dark:text-slate-400 truncate">
                Predict. Prioritise. Convert. Reactivate.
              </p>
            </div>
          </div>

          {/* Global Search */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onGlobalSearchSubmit();
            }}
            className="hidden md:flex items-center flex-1 max-w-md"
          >
            <div className="relative w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => onGlobalSearchChange(e.target.value)}
                placeholder="Search customer ID, name, or email (e.g. CUST-1024)..."
                aria-label="Global customer search"
                className="w-full h-9 pl-9 pr-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1D2939] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>
          </form>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden xl:inline-block text-xs font-mono tabular-nums text-[#64748B] dark:text-slate-400 px-2">
              {todayLabel}
            </span>

            <button
              type="button"
              onClick={onRefreshAnalytics}
              disabled={isRefreshing}
              aria-label="Refresh analytics"
              title="Refresh analytics"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1D2939] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1D2939] transition-colors shrink-0"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {/* Notifications Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="View intelligence alerts"
                aria-expanded={notifOpen}
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1D2939] transition-colors relative shrink-0"
              >
                <Bell className="w-4 h-4" />
                {alerts.length > 0 && (
                  <span className="sr-only">{alerts.length} intelligence alerts</span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl bg-white dark:bg-[#101828] border border-slate-200 dark:border-slate-700 shadow-lg z-50 p-3">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      Lead Intelligence Alerts
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Close
                    </button>
                  </div>
                  <div className="space-y-2">
                    {alerts.map((al, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          onNavigate(al.targetPage);
                        }}
                        className="w-full text-left p-2.5 rounded-lg hover:bg-slate-50 dark:hover:bg-[#1D2939] transition-colors border border-slate-100 dark:border-slate-800"
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {al.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {al.detail}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile */}
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              aria-label="Open workspace settings and profile"
              className="flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-lg hover:bg-slate-50 dark:hover:bg-[#1D2939] transition-colors shrink-0"
            >
              {!avatarError ? (
                <img
                  src="/src/assets/images/avatar_executive_user_1797086545302.jpg"
                  alt="Revenue Operations Lead"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarError(true)}
                  className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-[#2563EB] text-white text-xs font-semibold flex items-center justify-center">
                  RO
                </div>
              )}
              <span className="hidden xl:inline text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                RevOps Lead
              </span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
