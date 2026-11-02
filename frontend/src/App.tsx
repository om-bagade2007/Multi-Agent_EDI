import React from 'react';
import { ShieldAlert, Activity, MapPin, Radio, Hospital, PhoneCall } from 'lucide-react';

export default function App() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur sticky top-0 z-50 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-red-600 rounded-lg shadow-lg shadow-red-600/30">
            <ShieldAlert className="w-6 h-6 text-white animate-pulse" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              AEGIS <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 border border-red-500/30">Emergency Network</span>
            </h1>
            <p className="text-xs text-slate-400">Autonomous Multi-Agent Emergency Response System</p>
          </div>
        </div>

        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2 text-xs bg-slate-800/80 px-3 py-1.5 rounded-full border border-slate-700">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
            <span className="text-slate-300">5 Autonomous Agents Online</span>
          </div>
          <a
            href="tel:112"
            className="flex items-center space-x-2 bg-red-600 hover:bg-red-500 text-white text-sm font-semibold px-4 py-2 rounded-lg shadow-lg transition"
          >
            <PhoneCall className="w-4 h-4" />
            <span>SOS Hotline: 112</span>
          </a>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl mx-auto w-full p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <Radio className="w-5 h-5 text-red-500" />
                Live Incident Response Coordination
              </h2>
              <span className="text-xs text-slate-400">Phase 1: Architecture & Data Models Loaded</span>
            </div>
            <p className="text-slate-400 text-sm leading-relaxed mb-6">
              The Aegis Multi-Agent engine continuously evaluates incoming distress calls, performs AI genuineness scoring, and dispatches Hospital, Police, Fire, and Disaster units in parallel.
            </p>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700/50">
                <p className="text-xs text-slate-400">Master Agent</p>
                <p className="text-lg font-bold text-emerald-400">Active</p>
                <p className="text-[11px] text-slate-500">AI Scoring & Routing</p>
              </div>
              <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700/50">
                <p className="text-xs text-slate-400">Hospital Agent</p>
                <p className="text-lg font-bold text-blue-400">5 Facilities</p>
                <p className="text-[11px] text-slate-500">Beds & ALS Ambulances</p>
              </div>
              <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700/50">
                <p className="text-xs text-slate-400">Police Agent</p>
                <p className="text-lg font-bold text-indigo-400">4 Precincts</p>
                <p className="text-[11px] text-slate-500">Severity Tier 1-5</p>
              </div>
              <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700/50">
                <p className="text-xs text-slate-400">Fire & Disaster</p>
                <p className="text-lg font-bold text-amber-400">4 Stations</p>
                <p className="text-[11px] text-slate-500">NDRF + Hazmat Squads</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Sidebar */}
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
            <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
              <Hospital className="w-4 h-4 text-blue-400" />
              Regional Health Capacity
            </h3>
            <div className="space-y-3 text-xs">
              <div className="flex justify-between items-center py-2 border-b border-slate-800">
                <span className="text-slate-300">Central General Hospital</span>
                <span className="text-emerald-400 font-semibold">120 Beds Free</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-slate-800">
                <span className="text-slate-300">St. Jude Medical Center</span>
                <span className="text-emerald-400 font-semibold">75 Beds Free</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-slate-800">
                <span className="text-slate-300">Westside Memorial</span>
                <span className="text-emerald-400 font-semibold">54 Beds Free</span>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-800 px-6 py-4 text-center text-xs text-slate-500">
        Aegis Multi-Agent Emergency System &bull; Phase 1 Complete
      </footer>
    </div>
  );
}
