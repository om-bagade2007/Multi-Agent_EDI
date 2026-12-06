import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Radio } from 'lucide-react';
import { buildApiUrl, WS_BASE_URL } from '../config.js';

interface IncidentItem {
  id: string;
  trackingNumber: string;
  type: string;
  title: string;
  description: string;
  severity: number;
  location: {
    latitude: number;
    longitude: number;
    address?: string;
  };
  status: string;
  confidenceScore: number;
  activatedAgents: string[];
  dispatchSummary?: {
    nearestUnit: string;
    nearestKind: string;
    stationName?: string;
    etaMinutes: number;
    distanceKm: number;
    totalUnitsDispatched: number;
    isEstimated?: boolean;
  } | null;
  createdAt: string;
}

export const LiveIncidentFeed: React.FC = () => {
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    // 1. Fetch initial list from API
    fetch(buildApiUrl('/api/incidents?limit=25'))
      .then((res) => res.json())
      .then((data) => {
        if (data.incidents) {
          setIncidents(data.incidents);
        }
      })
      .catch((err) => console.error('Error fetching initial incidents:', err));

    // 2. Connect to Socket.IO
    const socket = io(WS_BASE_URL || undefined, {
      transports: ['polling', 'websocket'],
      withCredentials: true,
    });

    socket.on('connect', () => {
      setIsConnected(true);
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    // Listen for incoming incidents
    socket.on('INCIDENT_CREATED', (envelope: any) => {
      const newInc = envelope.payload.incident;
      setIncidents((prev) => [newInc, ...prev.filter((i) => i.id !== newInc.id)]);
    });

    socket.on('INCIDENT_VERIFIED', (envelope: any) => {
      const payload = envelope.payload;
      setIncidents((prev) =>
        prev.map((inc) =>
          inc.id === payload.incidentId
            ? {
                ...inc,
                status: 'VERIFIED',
                confidenceScore: payload.confidenceScore,
                activatedAgents: payload.activatedAgents,
              }
            : inc
        )
      );
    });

    socket.on('INCIDENT_RESOLVED', (envelope: any) => {
      const incidentId = envelope?.payload?.incidentId || envelope?.correlationId;
      if (!incidentId) return;
      setIncidents((prev) => prev.map((inc) => (inc.id === incidentId ? { ...inc, status: 'RESOLVED' } : inc)));
    });

    socket.on('RESOURCE_ALLOCATED', () => {
      fetch(buildApiUrl('/api/incidents?limit=25'))
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.incidents) setIncidents(data.incidents);
        })
        .catch(() => undefined);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'VERIFIED':
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">VERIFIED</span>;
      case 'RESOLVED':
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">RESOLVED</span>;
      case 'SUSPICIOUS':
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">REVIEW REQUIRED</span>;
      case 'DUPLICATE':
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-400 border border-blue-500/30">DUPLICATE MERGED</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300">{status}</span>;
    }
  };

  const getSeverityBadge = (sev: number) => {
    const colors = [
      'bg-slate-700 text-slate-300',
      'bg-blue-600/30 text-blue-400',
      'bg-amber-600/30 text-amber-400',
      'bg-orange-600/30 text-orange-400',
      'bg-red-600/40 text-red-400 animate-pulse',
    ];
    return (
      <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${colors[sev - 1] || colors[0]}`}>
        SEV {sev}
      </span>
    );
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col h-full">
      <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
        <div className="flex items-center space-x-2">
          <Radio className="w-5 h-5 text-emerald-400 animate-pulse" />
          <h3 className="text-base font-bold text-white">Live Incident Stream</h3>
        </div>
        <div className="flex items-center space-x-2 text-xs">
          <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500' : 'bg-red-500'}`} />
          <span className="text-slate-400 font-mono text-[11px]">
            {isConnected ? 'STREAM CONNECTED' : 'DISCONNECTED'}
          </span>
        </div>
      </div>

      <div className="space-y-3 overflow-y-auto max-h-[620px] pr-1">
        {incidents.length === 0 ? (
          <div className="py-12 text-center text-slate-500 text-xs">
            No incidents reported yet. Waiting for live dispatches...
          </div>
        ) : (
          incidents.map((inc) => (
            <div
              key={inc.id}
              className="p-3.5 rounded-xl bg-slate-800/40 hover:bg-slate-800 border border-slate-800/60 hover:border-slate-700 transition space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-white">{inc.trackingNumber}</span>
                <div className="flex items-center space-x-2">
                  {getSeverityBadge(inc.severity)}
                  {getStatusBadge(inc.status)}
                </div>
              </div>

              <p className="text-xs font-semibold text-slate-200 line-clamp-1">{inc.title}</p>
              <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">{inc.description}</p>

              <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 text-[10px] text-slate-400">
                <span className="truncate max-w-[200px]">{inc.location.address || `${inc.location.latitude}, ${inc.location.longitude}`}</span>
                <span>{new Date(inc.createdAt).toLocaleTimeString()}</span>
              </div>

              {inc.dispatchSummary && inc.status !== 'RESOLVED' && (
                <div className="flex items-center justify-between text-[10px] px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300">
                  <span className="font-semibold truncate">
                    Nearest Help: {inc.dispatchSummary.nearestUnit}
                  </span>
                  <span className="font-mono font-bold shrink-0 ml-2">
                    ETA ~{inc.dispatchSummary.etaMinutes} min · {inc.dispatchSummary.distanceKm} km
                  </span>
                </div>
              )}

              {inc.activatedAgents && inc.activatedAgents.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {inc.activatedAgents.map((ag) => (
                    <span
                      key={ag}
                      className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-slate-900 border border-slate-700 text-slate-300"
                    >
                      {ag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
