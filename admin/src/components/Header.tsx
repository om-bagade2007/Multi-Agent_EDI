import { useState } from 'react';
import { RefreshCw, BellRing, LogOut, Settings, Monitor, Sun, Moon, Crown } from 'lucide-react';
import type { ThemePreference } from '../theme';

interface HeaderProps {
  title: string;
  subtitle: string;
  userRole?: string;
  isLoading: boolean;
  onRefresh: () => void;
  onOpenBroadcast: () => void;
  clusterStatus: 'NORMAL' | 'ELEVATED' | 'CRITICAL';
  realtimeStatus: 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED';
  onLogout: () => void;
  themePreference: ThemePreference;
  onChangeTheme: (preference: ThemePreference) => void;
}

export function Header({
  title,
  subtitle,
  userRole,
  isLoading,
  onRefresh,
  onOpenBroadcast,
  clusterStatus,
  realtimeStatus,
  onLogout,
  themePreference,
  onChangeTheme,
}: HeaderProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const themeOptions: { value: ThemePreference; label: string; icon: typeof Monitor }[] = [
    { value: 'system', label: 'System (Default)', icon: Monitor },
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
  ];

  const getStatusBadge = () => {
    switch (clusterStatus) {
      case 'CRITICAL':
        return 'bg-red-500/20 text-red-400 border-red-500/30';
      case 'ELEVATED':
        return 'bg-amber-500/20 text-amber-400 border-amber-500/30';
      default:
        return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
    }
  };

  return (
    <header className="h-16 border-b border-slate-800/80 bg-[#0d1322] px-6 flex items-center justify-between">
      <div>
        <h2 className="text-lg font-bold text-white tracking-tight">{title}</h2>
        <p className="text-xs text-slate-400">{subtitle}</p>
      </div>

      <div className="flex items-center space-x-3">
        {userRole === 'MASTER_ADMIN' && (
          <div className="hidden sm:flex items-center space-x-1.5 px-3 py-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 text-amber-300 text-xs font-bold">
            <Crown className="w-3.5 h-3.5" />
            <span>MASTER ADMIN</span>
          </div>
        )}
        <div
          className={`flex items-center space-x-2 px-3 py-1.5 rounded-full border text-xs font-semibold ${
            realtimeStatus === 'CONNECTED'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
              : realtimeStatus === 'CONNECTING'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                : 'border-red-500/30 bg-red-500/10 text-red-400'
          }`}
          role="status"
          aria-live="polite"
        >
          <span className="w-2 h-2 rounded-full bg-current" />
          <span>LIVE: {realtimeStatus.toLowerCase()}</span>
        </div>

        {/* Cluster Status Pill */}
        <div className={`flex items-center space-x-2 px-3 py-1.5 rounded-full border text-xs font-semibold ${getStatusBadge()}`}>
          <span className="w-2 h-2 rounded-full bg-current animate-pulse" />
          <span>GRID: {clusterStatus}</span>
        </div>

        {/* Quick Broadcast Button */}
        <button
          onClick={onOpenBroadcast}
          className="flex items-center space-x-2 px-3 py-1.5 rounded-xl bg-red-600/90 hover:bg-red-500 text-white text-xs font-semibold shadow-md shadow-red-600/20 transition-all"
        >
          <BellRing className="w-3.5 h-3.5" />
          <span>Broadcast Alert</span>
        </button>

        {/* Settings / Theme Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setSettingsOpen((prev) => !prev)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700/50 bg-slate-800/70 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:bg-slate-700/80 hover:text-white"
            title="Settings & Theme"
            aria-expanded={settingsOpen}
          >
            <Settings className="h-4 w-4 text-cyan-400" />
            <span>Settings</span>
          </button>

          {settingsOpen && (
            <div className="absolute right-0 mt-2 w-52 rounded-xl border border-slate-700 bg-[#0d1322] p-2 shadow-2xl z-50">
              <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Theme Preference
              </div>
              <div className="space-y-1">
                {themeOptions.map((opt) => {
                  const Icon = opt.icon;
                  const active = themePreference === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onChangeTheme(opt.value);
                        setSettingsOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition ${
                        active
                          ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/30'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Icon className="w-3.5 h-3.5" />
                        <span>{opt.label}</span>
                      </span>
                      {active && <span className="text-[10px] font-bold">Active</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Refresh button */}
        <button
          onClick={onRefresh}
          disabled={isLoading}
          className="p-2 rounded-xl bg-slate-800/70 hover:bg-slate-700/80 text-slate-300 hover:text-white border border-slate-700/50 transition-all disabled:opacity-50"
          title="Refresh Grid Data"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-indigo-400' : ''}`} />
        </button>

        <button
          onClick={onLogout}
          className="flex items-center gap-2 rounded-xl border border-slate-700/50 bg-slate-800/70 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:bg-slate-700/80 hover:text-white"
          title="Sign out of the admin portal"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign out</span>
        </button>
      </div>
    </header>
  );
}
