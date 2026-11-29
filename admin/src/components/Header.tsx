import { RefreshCw, BellRing, LogOut } from 'lucide-react';

interface HeaderProps {
  title: string;
  subtitle: string;
  isLoading: boolean;
  onRefresh: () => void;
  onOpenBroadcast: () => void;
  clusterStatus: 'NORMAL' | 'ELEVATED' | 'CRITICAL';
  realtimeStatus: 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED';
  onLogout: () => void;
}

export function Header({
  title,
  subtitle,
  isLoading,
  onRefresh,
  onOpenBroadcast,
  clusterStatus,
  realtimeStatus,
  onLogout,
}: HeaderProps) {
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
