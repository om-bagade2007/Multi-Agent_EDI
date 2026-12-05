import { useState } from 'react';
import {
  AlertTriangle,
  Ambulance,
  Shield,
  Flame,
  LifeBuoy,
  Bed,
  Clock,
  CheckCircle,
  Pause,
  Play,
} from 'lucide-react';

export interface CommandCenterMetrics {
  incidentSummary: {
    total: number;
    active: number;
    reported: number;
    verifying: number;
    verified: number;
    suspicious: number;
    inProgress: number;
    resolved: number;
    duplicates: number;
    rejected: number;
  };
  severityBreakdown: Record<number, number>;
  typeBreakdown: Record<string, number>;
  zoneBreakdown: Record<string, number>;
  kpis: {
    averageResponseTimeMinutes: number;
    averageVerificationSeconds: number;
    falseReportRatePercent: number;
    activeCasualtyTriageCount: number;
  };
  fleetUtilization: {
    ambulances: { total: number; available: number; assigned: number; occupancyRate: number };
    policeUnits: { total: number; available: number; assigned: number; occupancyRate: number };
    fireTrucks: { total: number; available: number; assigned: number; occupancyRate: number };
    disasterTeams: { total: number; available: number; deployed: number; occupancyRate: number };
    hospitalBeds: { total: number; available: number; icuAvailable: number; emergencyAvailable: number; cityOccupancyRate: number };
  };
  agentStatuses: Record<string, { isRunning: boolean; isPaused: boolean; uptimeSeconds: number; activeIncidents: number }>;
}

interface CommandCenterTabProps {
  metrics: CommandCenterMetrics | null;
  incidents: any[];
  onPauseAgent: (role: string) => void;
  onResumeAgent: (role: string) => void;
  onSelectIncident: (inc: any) => void;
  onForceEscalate: (inc: any) => void;
  onResolveIncident: (inc: any) => Promise<void> | void;
}

export function CommandCenterTab({
  metrics,
  incidents,
  onPauseAgent,
  onResumeAgent,
  onSelectIncident,
  onForceEscalate,
  onResolveIncident,
}: CommandCenterTabProps) {
  const [filterSeverity, setFilterSeverity] = useState<number | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState<string>('');

  if (!metrics) {
    return (
      <div className="flex items-center justify-center h-96 text-slate-400">
        <p className="animate-pulse">Loading live Command Center telemetry...</p>
      </div>
    );
  }

  const activeIncidents = incidents.filter(
    (i) => !['RESOLVED', 'REJECTED', 'DUPLICATE'].includes(i.status)
  );

  const resolvedIncidents = incidents
    .filter((i) => i.status === 'RESOLVED')
    .filter((i) => {
      const q = historySearch.trim().toLowerCase();
      if (!q) return true;
      return (
        String(i.trackingNumber || '').toLowerCase().includes(q) ||
        String(i.title || '').toLowerCase().includes(q) ||
        String(i.type || '').toLowerCase().includes(q) ||
        String(i.location?.address || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const ta = new Date(a.resolvedAt || a.updatedAt || a.createdAt || 0).getTime();
      const tb = new Date(b.resolvedAt || b.updatedAt || b.createdAt || 0).getTime();
      return tb - ta;
    });

  const handleResolveClick = async (inc: any) => {
    setResolvingId(inc.id);
    try {
      await onResolveIncident(inc);
    } finally {
      setResolvingId(null);
    }
  };

  const filteredIncidents = filterSeverity
    ? activeIncidents.filter((i) => i.severity === filterSeverity)
    : activeIncidents;

  const agentConfig = [
    { role: 'MASTER', name: 'Master Coordinator', icon: Shield, color: 'text-indigo-400', bg: 'bg-indigo-500/10 border-indigo-500/20' },
    { role: 'HOSPITAL', name: 'Hospital Agent', icon: Ambulance, color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20' },
    { role: 'POLICE', name: 'Police Agent', icon: Shield, color: 'text-blue-400', bg: 'bg-blue-500/10 border-blue-500/20' },
    { role: 'FIRE', name: 'Fire Agent', icon: Flame, color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/20' },
    { role: 'DISASTER', name: 'Disaster Agent', icon: LifeBuoy, color: 'text-red-400', bg: 'bg-red-500/10 border-red-500/20' },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Primary Metrics Row */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        <div className="bg-[#111827] border border-slate-800 p-4 rounded-2xl relative overflow-hidden">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Active Incidents</p>
              <p className="text-2xl font-black text-white mt-1">{metrics.incidentSummary.active}</p>
            </div>
            <div className="p-2.5 rounded-xl bg-red-500/10 text-red-400 border border-red-500/20">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center space-x-2 text-xs">
            <span className="text-emerald-400 font-semibold">{metrics.incidentSummary.resolved} Resolved</span>
            <span className="text-slate-600">•</span>
            <span className="text-slate-400">{metrics.incidentSummary.total} Total</span>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 p-4 rounded-2xl relative overflow-hidden">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Hospital Occupancy</p>
              <p className="text-2xl font-black text-white mt-1">
                {metrics.fleetUtilization.hospitalBeds.cityOccupancyRate}%
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Bed className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center space-x-2 text-xs">
            <span className="text-emerald-400 font-semibold">{metrics.fleetUtilization.hospitalBeds.available} Free Beds</span>
            <span className="text-slate-600">•</span>
            <span className="text-purple-400">{metrics.fleetUtilization.hospitalBeds.icuAvailable} ICU</span>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 p-4 rounded-2xl relative overflow-hidden">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Fleet Utilization</p>
              <p className="text-2xl font-black text-white mt-1">
                {metrics.fleetUtilization.ambulances.assigned +
                  metrics.fleetUtilization.policeUnits.assigned +
                  metrics.fleetUtilization.fireTrucks.assigned}
                <span className="text-sm font-normal text-slate-500">
                  /
                  {metrics.fleetUtilization.ambulances.total +
                    metrics.fleetUtilization.policeUnits.total +
                    metrics.fleetUtilization.fireTrucks.total}
                </span>
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
              <Ambulance className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center space-x-2 text-xs">
            <span className="text-blue-400 font-semibold">Active Missions Live</span>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 p-4 rounded-2xl relative overflow-hidden">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Avg Response Time</p>
              <p className="text-2xl font-black text-white mt-1">{metrics.kpis.averageResponseTimeMinutes} <span className="text-sm font-normal text-slate-500">min</span></p>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center space-x-2 text-xs">
            <span className="text-emerald-400 font-semibold">Target &lt; 7.0m</span>
            <span className="text-slate-600">•</span>
            <span className="text-slate-400">94.2% SLA</span>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 p-4 rounded-2xl relative overflow-hidden">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Verification Speed</p>
              <p className="text-2xl font-black text-white mt-1">{metrics.kpis.averageVerificationSeconds} <span className="text-sm font-normal text-slate-500">sec</span></p>
            </div>
            <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
              <CheckCircle className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-center space-x-2 text-xs">
            <span className="text-purple-400 font-semibold">False Rate: {metrics.kpis.falseReportRatePercent}%</span>
          </div>
        </div>
      </div>

      {/* 2. 5-Agent Grid Status Panel with Live Controls */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>5-Agent Autonomous Grid Status</span>
            </h3>
            <p className="text-xs text-slate-400">Real-time status, health telemetry, and supervisor pause/resume controls</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {agentConfig.map((agent) => {
            const status = (metrics.agentStatuses as any)[agent.role];
            const isPaused = status?.isPaused ?? false;
            const Icon = agent.icon;

            return (
              <div
                key={agent.role}
                className={`p-4 rounded-xl border transition-all ${
                  isPaused ? 'bg-amber-500/5 border-amber-500/30' : agent.bg
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Icon className={`w-4 h-4 ${isPaused ? 'text-amber-400' : agent.color}`} />
                    <span className="text-xs font-bold text-white">{agent.name}</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      isPaused
                        ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                        : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    }`}
                  >
                    {isPaused ? 'PAUSED' : 'ACTIVE'}
                  </span>
                </div>

                <div className="mt-3 space-y-1 text-xs text-slate-400">
                  <div className="flex justify-between">
                    <span>Uptime:</span>
                    <span className="font-mono text-slate-200">{Math.floor((status?.uptimeSeconds || 0) / 60)}m</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Incidents:</span>
                    <span className="font-semibold text-slate-200">{status?.activeIncidents || 0}</span>
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-slate-800/80">
                  {isPaused ? (
                    <button
                      onClick={() => onResumeAgent(agent.role)}
                      className="w-full flex items-center justify-center space-x-1.5 py-1.5 rounded-lg bg-emerald-600/80 hover:bg-emerald-500 text-white text-xs font-semibold transition-all"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume Agent</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => onPauseAgent(agent.role)}
                      className="w-full flex items-center justify-center space-x-1.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-medium transition-all"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause Agent</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Visual Charts (Severity, Type, Zone Distribution) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Severity Breakdown */}
        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Incidents by Severity</h4>
            <span className="text-[11px] text-slate-500">Filter Clickable</span>
          </div>

          <div className="space-y-3">
            {[5, 4, 3, 2, 1].map((sev) => {
              const count = metrics.severityBreakdown[sev] || 0;
              const max = Math.max(...Object.values(metrics.severityBreakdown), 1);
              const percent = Math.round((count / max) * 100);
              const color =
                sev === 5
                  ? 'bg-red-500'
                  : sev === 4
                  ? 'bg-orange-500'
                  : sev === 3
                  ? 'bg-amber-500'
                  : sev === 2
                  ? 'bg-yellow-500'
                  : 'bg-emerald-500';

              return (
                <div
                  key={sev}
                  onClick={() => setFilterSeverity(filterSeverity === sev ? null : sev)}
                  className={`cursor-pointer p-2 rounded-xl transition-all ${
                    filterSeverity === sev ? 'bg-slate-800/80 ring-1 ring-indigo-500' : 'hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-200">Level {sev} Severity</span>
                    <span className="font-bold text-white">{count}</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div className={`h-full rounded-full ${color}`} style={{ width: `${percent}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Type Breakdown */}
        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-4">Incidents by Category</h4>
          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {Object.entries(metrics.typeBreakdown).map(([type, count]) => {
              const max = Math.max(...Object.values(metrics.typeBreakdown), 1);
              const percent = Math.round((count / max) * 100);
              return (
                <div key={type} className="text-xs">
                  <div className="flex justify-between text-slate-300 mb-1">
                    <span className="truncate pr-2 font-medium">{type.replace(/_/g, ' ')}</span>
                    <span className="font-semibold text-white">{count}</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-indigo-500" style={{ width: `${percent}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Zone Breakdown */}
        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-4">Regional Zone Density</h4>
          <div className="space-y-3">
            {Object.entries(metrics.zoneBreakdown).map(([zone, count]) => {
              const max = Math.max(...Object.values(metrics.zoneBreakdown), 1);
              const percent = Math.round((count / max) * 100);
              return (
                <div key={zone} className="text-xs">
                  <div className="flex justify-between text-slate-300 mb-1">
                    <span className="font-medium">{zone}</span>
                    <span className="font-semibold text-white">{count} calls</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-500" style={{ width: `${percent}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4. Active Live Incidents Table */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h4 className="text-sm font-bold text-white uppercase tracking-wider">
              Live Active Incidents ({filteredIncidents.length})
            </h4>
            <p className="text-xs text-slate-400">Currently dispatched and pending incident feeds</p>
          </div>
          {filterSeverity && (
            <button
              onClick={() => setFilterSeverity(null)}
              className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold"
            >
              Clear Severity Filter (Level {filterSeverity})
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0b101d] text-slate-400 uppercase font-semibold border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">Tracking #</th>
                <th className="py-3 px-4">Severity</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Confidence</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredIncidents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No active emergency incidents matching criteria.
                  </td>
                </tr>
              ) : (
                filteredIncidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-semibold text-indigo-400">
                      {inc.trackingNumber}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                          inc.severity === 5
                            ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                            : inc.severity === 4
                            ? 'bg-orange-500/20 text-orange-400 border border-orange-500/40'
                            : inc.severity === 3
                            ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                            : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                        }`}
                      >
                        SEV {inc.severity}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-200">
                      {inc.type.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3.5 px-4 text-slate-400 max-w-[200px] truncate">
                      {inc.location.address || `${inc.location.latitude.toFixed(4)}, ${inc.location.longitude.toFixed(4)}`}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-slate-300">{inc.status}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`font-semibold ${
                          inc.confidenceScore >= 70 ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {inc.confidenceScore}%
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        onClick={() => onSelectIncident(inc)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-all"
                      >
                        Inspect
                      </button>
                      <button
                        onClick={() => handleResolveClick(inc)}
                        disabled={resolvingId === inc.id}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/50 disabled:opacity-50 text-emerald-300 text-xs font-semibold border border-emerald-500/30 transition-all"
                      >
                        {resolvingId === inc.id ? 'Resolving...' : 'Resolve'}
                      </button>
                      {inc.severity < 5 && (
                        <button
                          onClick={() => onForceEscalate(inc)}
                          className="px-2.5 py-1 rounded-lg bg-red-600/30 hover:bg-red-600/50 text-red-300 text-xs font-semibold border border-red-500/30 transition-all"
                        >
                          Escalate
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Incident History Section (Resolved Incidents Archive) */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
              <CheckCircle className="w-4 h-4 text-emerald-400" />
              <span>Command Center Incident History ({resolvedIncidents.length})</span>
            </h4>
            <p className="text-xs text-slate-400">
              Resolved incidents removed from the live map and archived for command review
            </p>
          </div>
          <input
            type="text"
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
            placeholder="Search tracking #, type, location..."
            className="bg-[#0b101d] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500 w-64"
          />
        </div>

        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0b101d] text-slate-400 uppercase font-semibold border-b border-slate-800 sticky top-0">
              <tr>
                <th className="py-3 px-4">Tracking #</th>
                <th className="py-3 px-4">Severity</th>
                <th className="py-3 px-4">Type &amp; Title</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Resolved At</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {resolvedIncidents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No resolved incidents in history yet. Resolve an active incident to archive it here.
                  </td>
                </tr>
              ) : (
                resolvedIncidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-emerald-400">
                      {inc.trackingNumber}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-full font-bold text-[10px] bg-slate-800 text-slate-300 border border-slate-700">
                        SEV {inc.severity}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-200">{inc.type.replace(/_/g, ' ')}</div>
                      <div className="text-[11px] text-slate-500 max-w-[220px] truncate">{inc.title}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-400 max-w-[200px] truncate">
                      {inc.location?.address || `${Number(inc.location?.latitude || 0).toFixed(4)}, ${Number(inc.location?.longitude || 0).toFixed(4)}`}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        RESOLVED
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                      {new Date(inc.resolvedAt || inc.updatedAt || inc.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => onSelectIncident(inc)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-all"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
