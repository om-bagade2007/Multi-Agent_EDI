import React from 'react';
import { LayoutDashboard, Users, Shield, Server, FileText, Bell } from 'lucide-react';

export default function App() {
  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 flex">
      {/* Sidebar */}
      <aside className="w-64 border-r border-slate-800 bg-[#0c121e] flex flex-col p-4 space-y-6">
        <div className="flex items-center space-x-3 px-2">
          <div className="p-2 bg-indigo-600 rounded-lg">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-white text-base">AEGIS COMMAND</h1>
            <p className="text-[11px] text-slate-400">Admin Control Portal</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1">
          <a href="#" className="flex items-center space-x-3 px-3 py-2.5 rounded-lg bg-indigo-600/10 text-indigo-400 font-medium text-sm">
            <LayoutDashboard className="w-4 h-4" />
            <span>Command Center</span>
          </a>
          <a href="#" className="flex items-center space-x-3 px-3 py-2.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/50 text-sm">
            <Users className="w-4 h-4" />
            <span>User Management</span>
          </a>
          <a href="#" className="flex items-center space-x-3 px-3 py-2.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/50 text-sm">
            <Server className="w-4 h-4" />
            <span>Agent Orchestration</span>
          </a>
          <a href="#" className="flex items-center space-x-3 px-3 py-2.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/50 text-sm">
            <FileText className="w-4 h-4" />
            <span>Audit & Compliance</span>
          </a>
        </nav>

        <div className="pt-4 border-t border-slate-800">
          <p className="text-xs text-slate-500">System Operator</p>
          <p className="text-xs font-semibold text-slate-300">admin@aegis.gov</p>
        </div>
      </aside>

      {/* Main Area */}
      <main className="flex-1 p-8 space-y-6">
        <div className="flex items-center justify-between pb-6 border-b border-slate-800">
          <div>
            <h2 className="text-2xl font-bold text-white">System Command Overview</h2>
            <p className="text-sm text-slate-400">Phase 1 Monorepo & Autonomous Multi-Agent Infrastructure</p>
          </div>
          <div className="flex items-center space-x-3">
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              Cluster Status: Normal
            </span>
          </div>
        </div>

        {/* Status Metrics */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <div className="bg-[#111827] border border-slate-800 p-5 rounded-xl">
            <p className="text-xs text-slate-400 uppercase font-semibold">Active Agents</p>
            <p className="text-2xl font-bold text-white mt-1">5 / 5</p>
            <p className="text-xs text-emerald-400 mt-1">All Daemons Synchronized</p>
          </div>
          <div className="bg-[#111827] border border-slate-800 p-5 rounded-xl">
            <p className="text-xs text-slate-400 uppercase font-semibold">Tracked Facilities</p>
            <p className="text-2xl font-bold text-white mt-1">15 Units</p>
            <p className="text-xs text-slate-400 mt-1">5 Hosp, 4 Pol, 4 Fire, 2 NDRF</p>
          </div>
          <div className="bg-[#111827] border border-slate-800 p-5 rounded-xl">
            <p className="text-xs text-slate-400 uppercase font-semibold">Emergency Fleets</p>
            <p className="text-2xl font-bold text-white mt-1">15 Vehicles</p>
            <p className="text-xs text-blue-400 mt-1">GPS Telemetry Ready</p>
          </div>
          <div className="bg-[#111827] border border-slate-800 p-5 rounded-xl">
            <p className="text-xs text-slate-400 uppercase font-semibold">Security Level</p>
            <p className="text-2xl font-bold text-white mt-1">Tier 1</p>
            <p className="text-xs text-purple-400 mt-1">RBAC & 2FA Enforced</p>
          </div>
        </div>
      </main>
    </div>
  );
}

