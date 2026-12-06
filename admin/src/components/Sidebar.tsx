import {
  LayoutDashboard,
  Sliders,
  Building2,
  Users,
  FileText,
  BarChart3,
  Megaphone,
  Activity,
} from 'lucide-react';

import type { ResolvedTheme } from '../theme';

export type AdminTab =
  | 'command-center'
  | 'master-controls'
  | 'resources'
  | 'users'
  | 'audit-logs'
  | 'reports'
  | 'broadcast'
  | 'system-health';

interface SidebarProps {
  currentTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  activeIncidentsCount: number;
  reviewQueueCount: number;
  operatorName: string;
  operatorEmail: string;
  resolvedTheme: ResolvedTheme;
}

export function Sidebar({
  currentTab,
  onSelectTab,
  activeIncidentsCount,
  reviewQueueCount,
  operatorName,
  operatorEmail,
  resolvedTheme,
}: SidebarProps) {
  const navItems = [
    {
      id: 'command-center' as AdminTab,
      label: 'Command Center',
      icon: LayoutDashboard,
      badge: activeIncidentsCount > 0 ? activeIncidentsCount : undefined,
      badgeColor: 'bg-red-500/20 text-red-400 border border-red-500/30',
    },
    {
      id: 'master-controls' as AdminTab,
      label: 'Master Agent & Queue',
      icon: Sliders,
      badge: reviewQueueCount > 0 ? reviewQueueCount : undefined,
      badgeColor: 'bg-amber-500/20 text-amber-400 border border-amber-500/30',
    },
    {
      id: 'resources' as AdminTab,
      label: 'Resource Management',
      icon: Building2,
    },
    {
      id: 'users' as AdminTab,
      label: 'User Management',
      icon: Users,
    },
    {
      id: 'audit-logs' as AdminTab,
      label: 'Audit & Compliance',
      icon: FileText,
    },
    {
      id: 'reports' as AdminTab,
      label: 'Reports & Analytics',
      icon: BarChart3,
    },
    {
      id: 'broadcast' as AdminTab,
      label: 'Emergency Broadcast',
      icon: Megaphone,
    },
    {
      id: 'system-health' as AdminTab,
      label: 'System Health',
      icon: Activity,
    },
  ];

  return (
    <aside className="w-64 bg-[#0a0f1d] border-r border-slate-800/80 flex flex-col h-screen select-none">
      {/* Brand */}
      <div className="p-5 border-b border-slate-800/80 flex items-center space-x-3">
        <img
          src={resolvedTheme === 'dark' ? '/marco-logo-dark.png' : '/marco-logo-light.png'}
          alt="MARCO Logo"
          className="w-12 h-12 rounded-xl object-contain shadow-lg shadow-cyan-500/20"
        />
        <div>
          <div className="flex items-center gap-1.5">
            <img src="/marco-badge.png" alt="MARCO Hex Badge" className="w-4 h-4 object-contain" />
            <h1 className="font-bold text-white tracking-wide text-base">MARCO</h1>
          </div>
          <p className="text-[10px] font-medium text-indigo-400 uppercase tracking-wider leading-tight">
            Response &amp; Crisis Ops
          </p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
        <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Operations Core
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl font-medium text-xs transition-all ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              <div className="flex items-center space-x-3">
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </div>
              {item.badge !== undefined && (
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${item.badgeColor || 'bg-slate-800 text-slate-300'}`}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Operator Session Info */}
      <div className="p-4 border-t border-slate-800/80 bg-[#070b14]">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center font-bold text-xs">
            {operatorName
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => part[0] || '')
              .join('')
              .toUpperCase()}
          </div>
          <div className="overflow-hidden">
            <p className="text-xs font-semibold text-slate-200 truncate">{operatorName}</p>
            <p className="text-[11px] text-slate-500 truncate">{operatorEmail}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-800/60 pt-2">
          <span>Security Clearance</span>
          <span className="text-purple-400 font-semibold">Tier 1 Root</span>
        </div>
      </div>
    </aside>
  );
}

