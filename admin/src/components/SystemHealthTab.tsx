import {
  Database,
  Cpu,
} from 'lucide-react';

interface SystemHealthTabProps {
  health: any;
}

export function SystemHealthTab({ health }: SystemHealthTabProps) {
  if (!health) {
    return (
      <div className="flex items-center justify-center h-96 text-slate-400">
        <p className="animate-pulse">Scanning server &amp; agent telemetry...</p>
      </div>
    );
  }

  const memoryPercent = Math.round((health.memory.heapUsedMb / health.memory.heapTotalMb) * 100);

  return (
    <div className="space-y-6">
      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-[#111827] border border-slate-800 p-5 rounded-2xl">
          <div className="flex justify-between items-center">
            <span className="text-xs font-semibold text-slate-400 uppercase">Core Daemon Status</span>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
          </div>
          <p className="text-2xl font-black text-white mt-1">{health.status}</p>
          <p className="text-xs text-emerald-400 mt-2 font-medium">All Micro-Services Synchronized</p>
        </div>

        <div className="bg-[#111827] border border-slate-800 p-5 rounded-2xl">
          <span className="text-xs font-semibold text-slate-400 uppercase">System Uptime</span>
          <p className="text-2xl font-black text-white mt-1">
            {Math.floor(health.uptimeSeconds / 3600)}h {Math.floor((health.uptimeSeconds % 3600) / 60)}m
          </p>
          <p className="text-xs text-slate-400 mt-2">Platform: {health.platform} ({health.nodeVersion})</p>
        </div>

        <div className="bg-[#111827] border border-slate-800 p-5 rounded-2xl">
          <span className="text-xs font-semibold text-slate-400 uppercase">Heap Memory Load</span>
          <p className="text-2xl font-black text-white mt-1">
            {health.memory.heapUsedMb} <span className="text-sm font-normal text-slate-500">/ {health.memory.heapTotalMb} MB</span>
          </p>
          <div className="w-full h-1.5 rounded-full bg-slate-800 mt-2 overflow-hidden">
            <div
              className={`h-full rounded-full ${memoryPercent > 80 ? 'bg-red-500' : 'bg-indigo-500'}`}
              style={{ width: `${memoryPercent}%` }}
            />
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 p-5 rounded-2xl">
          <span className="text-xs font-semibold text-slate-400 uppercase">WebSocket Grid</span>
          <p className="text-2xl font-black text-emerald-400 mt-1">{health.websocket.status}</p>
          <p className="text-xs text-slate-400 mt-2">{health.websocket.activeRooms.length} Broadcast Rooms</p>
        </div>
      </div>

      {/* Database Telemetry */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-6">
        <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-4 flex items-center space-x-2">
          <Database className="w-4 h-4 text-emerald-400" />
          <span>Storage Engine &amp; Entity Roster</span>
        </h4>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {Object.entries(health.database.tables).map(([table, count]) => (
            <div key={table} className="p-3 bg-slate-900 rounded-xl border border-slate-800">
              <span className="text-[10px] text-slate-500 font-semibold uppercase block truncate">
                {table}
              </span>
              <span className="text-lg font-black text-white">{String(count)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Agent Health Grid */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-6">
        <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-4 flex items-center space-x-2">
          <Cpu className="w-4 h-4 text-indigo-400" />
          <span>Autonomous Agent Health Matrix</span>
        </h4>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {Object.entries(health.agents).map(([agentRole, info]: any) => (
            <div key={agentRole} className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="flex justify-between items-center">
                <span className="font-bold text-white text-xs">{agentRole}</span>
                <span
                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                    info.isPaused ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'
                  }`}
                >
                  {info.isPaused ? 'PAUSED' : 'ONLINE'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 space-y-0.5">
                <p>Uptime: <span className="font-mono text-slate-200">{Math.floor(info.uptimeSeconds / 60)}m</span></p>
                <p>Workload: <span className="font-semibold text-slate-200">{info.activeIncidents} active</span></p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
