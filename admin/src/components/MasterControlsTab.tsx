import { useState } from 'react';
import {
  ShieldAlert,
  CheckCircle,
  XCircle,
  GitMerge,
  Pause,
  Play,
  RotateCcw,
  Zap,
} from 'lucide-react';

interface MasterControlsTabProps {
  reviewQueue: any[];
  allIncidents: any[];
  agentStatuses: any;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onMerge: (duplicateId: string, primaryId: string) => void;
  onForceEscalate: (incidentId: string, notes: string) => void;
  onOverrideAllocation: (allocationId: string, action: 'CANCEL' | 'REASSIGN' | 'UPDATE_STATUS', data: any) => void;
  onPauseAgent: (role: string) => void;
  onResumeAgent: (role: string) => void;
}

export function MasterControlsTab({
  reviewQueue,
  allIncidents,
  agentStatuses,
  onApprove,
  onReject,
  onMerge,
  onForceEscalate,
  onOverrideAllocation,
  onPauseAgent,
  onResumeAgent,
}: MasterControlsTabProps) {
  // Modal states
  const [selectedMergeInc, setSelectedMergeInc] = useState<any | null>(null);
  const [targetPrimaryId, setTargetPrimaryId] = useState('');
  const [overrideAllocId, setOverrideAllocId] = useState('');
  const [overrideAction, setOverrideAction] = useState<'CANCEL' | 'REASSIGN' | 'UPDATE_STATUS'>('CANCEL');
  const [newResourceId, setNewResourceId] = useState('');
  const [newStatus, setNewStatus] = useState('EN_ROUTE');
  const [overrideNotes, setOverrideNotes] = useState('');

  return (
    <div className="space-y-6">
      {/* 1. Agent Master Orchestration Controls */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-2 flex items-center space-x-2">
          <Zap className="w-4 h-4 text-indigo-400" />
          <span>Master Agent Daemon Orchestration</span>
        </h3>
        <p className="text-xs text-slate-400 mb-4">
          Direct administrative control over the 5 autonomous coordination daemons. Pausing stops automated dispatches while preserving live system state.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {['MASTER', 'HOSPITAL', 'POLICE', 'FIRE', 'DISASTER'].map((role) => {
            const status = agentStatuses?.[role];
            const isPaused = status?.isPaused ?? false;
            return (
              <div key={role} className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col justify-between">
                <div>
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-xs text-white">{role}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isPaused ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'
                      }`}
                    >
                      {isPaused ? 'PAUSED' : 'ONLINE'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-2">
                    Uptime: <span className="font-mono text-slate-200">{Math.floor((status?.uptimeSeconds || 0) / 60)}m</span>
                  </p>
                </div>

                <div className="mt-4">
                  {isPaused ? (
                    <button
                      onClick={() => onResumeAgent(role)}
                      className="w-full flex items-center justify-center space-x-1.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-all"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => onPauseAgent(role)}
                      className="w-full flex items-center justify-center space-x-1.5 py-1.5 rounded-lg bg-amber-600/30 hover:bg-amber-600/50 text-amber-300 text-xs font-semibold border border-amber-500/30 transition-all"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Review Queue (Low-Confidence & Suspicious Incidents) */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              <span>Manual Review Queue ({reviewQueue.length})</span>
            </h3>
            <p className="text-xs text-slate-400">Reports scored &lt; 60% confidence or flagged as potential spam/duplicates</p>
          </div>
        </div>

        <div className="divide-y divide-slate-800">
          {reviewQueue.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-xs">
              Review queue is clear. All reported incidents have met automated confidence thresholds.
            </div>
          ) : (
            reviewQueue.map((inc) => (
              <div key={inc.id} className="p-5 hover:bg-slate-800/30 transition-colors flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="space-y-1.5 max-w-2xl">
                  <div className="flex items-center space-x-3">
                    <span className="font-mono font-bold text-xs text-indigo-400">{inc.trackingNumber}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                      Confidence: {inc.confidenceScore}%
                    </span>
                    <span className="text-xs font-semibold text-slate-200">{inc.type.replace(/_/g, ' ')} (Sev {inc.severity})</span>
                  </div>
                  <p className="text-xs text-slate-300">{inc.description}</p>
                  <p className="text-[11px] text-slate-500">
                    Location: {inc.location?.address || `${inc.location?.latitude}, ${inc.location?.longitude}`} • Reporter: {inc.reporter?.name || 'Anonymous'} ({inc.reporter?.phone || 'No phone'})
                  </p>
                  {inc.verificationDetails?.verificationNotes && (
                    <p className="text-[11px] text-amber-300/80 bg-amber-500/10 p-2 rounded-lg border border-amber-500/20">
                      Flag: {inc.verificationDetails.verificationNotes}
                    </p>
                  )}
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => onApprove(inc.id)}
                    className="flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-md shadow-emerald-600/20 transition-all"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>Approve &amp; Dispatch</span>
                  </button>
                  <button
                    onClick={() => onReject(inc.id)}
                    className="flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-red-600/30 hover:bg-red-600/50 text-red-300 text-xs font-semibold border border-red-500/30 transition-all"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                  <button
                    onClick={() => {
                      const notes = prompt('Enter escalation reason:', 'Escalated by supervisor');
                      if (notes !== null) onForceEscalate(inc.id, notes);
                    }}
                    className="flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-red-600/30 hover:bg-red-600/50 text-red-300 text-xs font-semibold border border-red-500/30 transition-all"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Escalate</span>
                  </button>
                  <button
                    onClick={() => {
                      setSelectedMergeInc(inc);
                      setTargetPrimaryId(allIncidents.find((i) => i.id !== inc.id)?.id || '');
                    }}
                    className="flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-purple-600/30 hover:bg-purple-600/50 text-purple-300 text-xs font-semibold border border-purple-500/30 transition-all"
                  >
                    <GitMerge className="w-3.5 h-3.5" />
                    <span>Merge</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 3. Manual Allocation Override Tool */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-2 flex items-center space-x-2">
          <RotateCcw className="w-4 h-4 text-blue-400" />
          <span>Manual Allocation Override</span>
        </h3>
        <p className="text-xs text-slate-400 mb-4">
          Override active fleet dispatches: cancel allocations, reassign to reserve units, or manually adjust mission milestones.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!overrideAllocId) return alert('Allocation ID is required');
            onOverrideAllocation(overrideAllocId, overrideAction, {
              newResourceId: overrideAction === 'REASSIGN' ? newResourceId : undefined,
              newStatus: overrideAction === 'UPDATE_STATUS' ? newStatus : undefined,
              notes: overrideNotes,
            });
            setOverrideAllocId('');
            setOverrideNotes('');
          }}
          className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs"
        >
          <div>
            <label className="block text-slate-400 mb-1 font-medium">Allocation ID</label>
            <input
              type="text"
              placeholder="alloc-..."
              value={overrideAllocId}
              onChange={(e) => setOverrideAllocId(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
              required
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1 font-medium">Override Action</label>
            <select
              value={overrideAction}
              onChange={(e) => setOverrideAction(e.target.value as any)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
            >
              <option value="CANCEL">Cancel Allocation &amp; Free Unit</option>
              <option value="REASSIGN">Reassign to New Unit</option>
              <option value="UPDATE_STATUS">Update Milestone Status</option>
            </select>
          </div>

          {overrideAction === 'REASSIGN' && (
            <div>
              <label className="block text-slate-400 mb-1 font-medium">New Resource ID / Call Sign</label>
              <input
                type="text"
                placeholder="MEDIC-201 or PATROL-21"
                value={newResourceId}
                onChange={(e) => setNewResourceId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                required
              />
            </div>
          )}

          {overrideAction === 'UPDATE_STATUS' && (
            <div>
              <label className="block text-slate-400 mb-1 font-medium">New Milestone Status</label>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
              >
                <option value="EN_ROUTE">EN_ROUTE</option>
                <option value="ON_SCENE">ON_SCENE</option>
                <option value="COMPLETED">COMPLETED</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-slate-400 mb-1 font-medium">Supervisor Notes</label>
            <input
              type="text"
              placeholder="Reason for manual override"
              value={overrideNotes}
              onChange={(e) => setOverrideNotes(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
            />
          </div>

          <div className="md:col-span-4 flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition-all shadow-md shadow-indigo-600/20"
            >
              Execute Allocation Override
            </button>
          </div>
        </form>
      </div>

      {/* Duplicate Merge Modal */}
      {selectedMergeInc && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#111827] border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h4 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
              <GitMerge className="w-4 h-4 text-purple-400" />
              <span>Merge Duplicate Incident</span>
            </h4>
            <p className="text-xs text-slate-400">
              Select the primary active incident to merge duplicate{' '}
              <span className="font-mono text-purple-400">{selectedMergeInc.trackingNumber}</span> into.
            </p>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Target Primary Incident</label>
              <select
                value={targetPrimaryId}
                onChange={(e) => setTargetPrimaryId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              >
                {allIncidents
                  .filter((i) => i.id !== selectedMergeInc.id && !['REJECTED', 'DUPLICATE'].includes(i.status))
                  .map((prim) => (
                    <option key={prim.id} value={prim.id}>
                      {prim.trackingNumber} - {prim.type} (Sev {prim.severity})
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex justify-end space-x-3 pt-3 border-t border-slate-800">
              <button
                onClick={() => setSelectedMergeInc(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  onMerge(selectedMergeInc.id, targetPrimaryId);
                  setSelectedMergeInc(null);
                }}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
              >
                Confirm Merge
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
