import { useState, FormEvent } from 'react';
import {
  FileText,
  Download,
  Search,
  CheckCircle,
  AlertTriangle,
  Cpu,
  Eye,
} from 'lucide-react';

interface AuditLogsTabProps {
  auditLogs: any[];
  agentLogs: any[];
  exportCsvUrl: string;
  onSearch: (query: string) => void;
  onFilterAction?: (action: string) => void;
}

export function AuditLogsTab({
  auditLogs,
  agentLogs,
  exportCsvUrl,
  onSearch,
}: AuditLogsTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<'audit' | 'agent-explainability'>('audit');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAgentLog, setSelectedAgentLog] = useState<any | null>(null);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSearch(searchQuery);
  };

  return (
    <div className="space-y-6">
      {/* Top Controller */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center space-x-2">
          <button
            onClick={() => setActiveSubTab('audit')}
            className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeSubTab === 'audit'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Compliance Audit Trail ({auditLogs.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab('agent-explainability')}
            className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeSubTab === 'agent-explainability'
                ? 'bg-purple-600 text-white shadow-md shadow-purple-600/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Cpu className="w-4 h-4" />
            <span>Agent Decision Explainability ({agentLogs.length})</span>
          </button>
        </div>

        {activeSubTab === 'audit' && (
          <div className="flex items-center space-x-3 w-full md:w-auto">
            <form onSubmit={handleSearchSubmit} className="relative flex-1 md:w-64">
              <input
                type="text"
                placeholder="Search audit trail..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white"
              />
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
            </form>

            <a
              href={exportCsvUrl}
              download="aegis-audit-logs.csv"
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-all shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-slate-400" />
              <span>Export CSV</span>
            </a>
          </div>
        )}
      </div>

      {/* Audit Log Table */}
      {activeSubTab === 'audit' && (
        <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0b101d] text-slate-400 uppercase font-semibold border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Operator / Principal</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Resource Target</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Network IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No compliance logs recorded matching query.
                  </td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/40">
                    <td className="py-3.5 px-4 font-mono text-slate-400 text-[11px]">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-white">{log.userEmail || 'System'}</p>
                      <p className="text-[10px] text-slate-500">{log.userRole || 'SERVICE_ACCOUNT'}</p>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-indigo-400 text-[11px]">
                      {log.action}
                    </td>
                    <td className="py-3.5 px-4 text-slate-300 font-mono text-[11px]">
                      {log.resourceType} {log.resourceId ? `(${log.resourceId})` : ''}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full font-bold text-[10px] ${
                          log.status === 'SUCCESS'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : log.status === 'WARNING'
                            ? 'bg-amber-500/20 text-amber-400'
                            : 'bg-red-500/20 text-red-400'
                        }`}
                      >
                        {log.status === 'SUCCESS' ? <CheckCircle className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                        <span>{log.status}</span>
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-500 text-[11px]">
                      {log.ipAddress || '127.0.0.1'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Agent Explainability Viewer */}
      {activeSubTab === 'agent-explainability' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 font-bold text-xs uppercase text-slate-300">
              Autonomous Agent Decision Trace Logs
            </div>
            <div className="divide-y divide-slate-800 max-h-[600px] overflow-y-auto">
              {agentLogs.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-xs">
                  No agent decisions logged yet. Trigger an incident to generate reasoning traces.
                </div>
              ) : (
                agentLogs.map((log) => (
                  <div
                    key={log.id}
                    onClick={() => setSelectedAgentLog(log)}
                    className={`p-4 hover:bg-slate-800/40 cursor-pointer transition-colors ${
                      selectedAgentLog?.id === log.id ? 'bg-slate-800/60 border-l-2 border-purple-500' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-bold text-purple-400">Agent:{log.agentRole}</span>
                      <span className="text-slate-500 text-[11px] font-mono">
                        {new Date(log.timestamp || log.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-white">{log.summary}</p>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                      Reason: {log.decisionReason || log.decision_reason}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Inspector Panel */}
          <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5 space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center space-x-2">
              <Eye className="w-4 h-4 text-purple-400" />
              <span>Decision Inspector</span>
            </h4>

            {selectedAgentLog ? (
              <div className="space-y-3 text-xs">
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-bold">Decision Summary</span>
                  <p className="font-semibold text-white mt-0.5">{selectedAgentLog.summary}</p>
                </div>

                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-bold">AI Agent Justification</span>
                  <p className="text-slate-300 bg-slate-900 p-3 rounded-xl border border-slate-800 mt-1 text-[11px] leading-relaxed">
                    {selectedAgentLog.decisionReason || selectedAgentLog.decision_reason}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                    <span className="text-slate-500 block">Agent Daemon</span>
                    <span className="font-bold text-purple-400">{selectedAgentLog.agentRole || selectedAgentLog.agent_role}</span>
                  </div>
                  <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                    <span className="text-slate-500 block">Incident ID</span>
                    <span className="font-mono text-slate-300 truncate block">{selectedAgentLog.incidentId || selectedAgentLog.incident_id || 'System'}</span>
                  </div>
                </div>

                {selectedAgentLog.conflictResolved && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-[11px]">
                    <span className="font-bold block">Inter-Agent Conflict Resolved:</span>
                    <span>{selectedAgentLog.conflictResolutionDetails}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-16 text-center text-slate-500 text-xs">
                Select any decision trace from the left panel to inspect AI reasoning.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
