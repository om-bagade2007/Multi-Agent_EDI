import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { buildApiUrl, WS_BASE_URL } from '../config.js';
import {
  Shield,
  Flame,
  Radio,
  RefreshCw,
  Navigation,
  Car,
  CheckCircle,
  AlertTriangle,
} from 'lucide-react';

export const TacticalDispatchHUD: React.FC = () => {
  const [missions, setMissions] = useState<any[]>([]);
  const [policeStations, setPoliceStations] = useState<any[]>([]);
  const [fireStations, setFireStations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedMission, setSelectedMission] = useState<any | null>(null);

  const fetchTacticalData = () => {
    setLoading(true);
    Promise.all([
      fetch(buildApiUrl('/api/dispatch/active-missions')).then((r) => r.json()),
      fetch(buildApiUrl('/api/police/stations')).then((r) => r.json()),
      fetch(buildApiUrl('/api/fire/stations')).then((r) => r.json()),
    ])
      .then(([missionsData, policeData, fireData]) => {
        setMissions(missionsData.missions || []);
        if (missionsData.missions && missionsData.missions.length > 0 && !selectedMission) {
          setSelectedMission(missionsData.missions[0]);
        }
        setPoliceStations(policeData.stations || []);
        setFireStations(fireData.stations || []);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to load dispatch telemetry:', err);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchTacticalData();

    // Connect to WebSocket for live allocation streaming
    const socket = io(WS_BASE_URL || undefined, {
      transports: ['polling', 'websocket'],
      withCredentials: true,
    });

    socket.on('RESOURCE_ALLOCATED', () => {
      fetchTacticalData();
    });

    socket.on('INCIDENT_VERIFIED', () => {
      fetchTacticalData();
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  return (
    <div className="space-y-6">
      {/* Top Banner & Control HUD */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-ping" />
            <span className="font-mono text-xs uppercase text-blue-400 font-bold tracking-wider">
              Tactical CAD Swarm Dispatch HUD &bull; Phase 4
            </span>
          </div>
          <h2 className="text-xl font-bold text-white mt-1">Multi-Agency Responder Grid & Telemetry</h2>
          <p className="text-xs text-slate-400">
            Automated concurrent deployment: Police Agent (Severity 1–5 Rules) &bull; Fire Agent (Apparatus Matching).
          </p>
        </div>

        <button
          onClick={fetchTacticalData}
          className="flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Fleets</span>
        </button>
      </div>

      {/* Main Grid: Active Mission HUD + Municipal Station Fleets */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Active Mission Telemetry */}
        <div className="lg:col-span-2 space-y-6">
          {missions.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-500 text-xs space-y-2">
              <CheckCircle className="w-8 h-8 text-emerald-500/50 mx-auto mb-2" />
              <p className="text-slate-300 font-semibold text-sm">No Active Emergency Missions</p>
              <p>All emergency calls resolved or awaiting new verified distress reports.</p>
            </div>
          ) : (
            missions.map((mission) => {
              const inc = mission.incident;
              const fleet = mission.dispatchedFleet;
              const totalUnits =
                (fleet.policeUnits?.length || 0) +
                (fleet.fireTrucks?.length || 0) +
                (fleet.ambulances?.length || 0);

              return (
                <div
                  key={inc.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5"
                >
                  {/* Mission Header */}
                  <div className="flex items-start justify-between pb-4 border-b border-slate-800">
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="font-mono text-xs font-bold text-white bg-slate-800 px-2.5 py-0.5 rounded border border-slate-700">
                          {inc.trackingNumber}
                        </span>
                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/30">
                          SEVERITY {inc.severity}
                        </span>
                        <span className="text-[11px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded">
                          {totalUnits} Units Swarm Deployed
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-white mt-2">{inc.title}</h3>
                      <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                        <Navigation className="w-3.5 h-3.5 text-blue-400" />
                        {inc.location.address || `${inc.location.latitude}, ${inc.location.longitude}`}
                      </p>
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] font-mono text-slate-500 uppercase block">Status</span>
                      <span className="text-xs font-bold text-emerald-400 uppercase">{inc.status}</span>
                    </div>
                  </div>

                  {/* Dispatched Police Swarm */}
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-blue-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Shield className="w-4 h-4" />
                      Police Response Swarm (Severity Tier {inc.severity})
                    </span>

                    {fleet.policeUnits?.length === 0 ? (
                      <p className="text-xs text-slate-500 italic pl-5">No police units dispatched.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {fleet.policeUnits.map((u: any) => (
                          <div
                            key={u.id}
                            className="bg-slate-800/40 p-3 rounded-xl border border-slate-700/60 flex items-center justify-between"
                          >
                            <div className="flex items-center space-x-2.5">
                              <div className="w-8 h-8 rounded-lg bg-blue-600/20 text-blue-400 flex items-center justify-center font-bold text-xs">
                                <Car className="w-4 h-4" />
                              </div>
                              <div>
                                <span className="font-mono text-xs font-bold text-white block">
                                  {u.call_sign}
                                </span>
                                <span className="text-[10px] text-slate-400 block">
                                  {u.type} &bull; {u.vehicle_number}
                                </span>
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-blue-500/20 text-blue-400">
                              EN ROUTE
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Dispatched Fire Apparatus Swarm */}
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Flame className="w-4 h-4" />
                      Fire & Rescue Apparatus Swarm (Apparatus Matching)
                    </span>

                    {fleet.fireTrucks?.length === 0 ? (
                      <p className="text-xs text-slate-500 italic pl-5">No fire apparatus dispatched.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {fleet.fireTrucks.map((t: any) => (
                          <div
                            key={t.id}
                            className="bg-slate-800/40 p-3 rounded-xl border border-slate-700/60 flex items-center justify-between"
                          >
                            <div className="flex items-center space-x-2.5">
                              <div className="w-8 h-8 rounded-lg bg-amber-600/20 text-amber-400 flex items-center justify-center font-bold text-xs">
                                <Flame className="w-4 h-4" />
                              </div>
                              <div>
                                <span className="font-mono text-xs font-bold text-white block">
                                  {t.call_sign}
                                </span>
                                <span className="text-[10px] text-slate-400 block">
                                  {t.type} &bull; {t.water_capacity_liters}L Water
                                </span>
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-400">
                              RESPONDING
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Dispatched Ambulances */}
                  {fleet.ambulances?.length > 0 && (
                    <div className="space-y-2">
                      <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Radio className="w-4 h-4" />
                        Emergency Medical Ambulances
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {fleet.ambulances.map((a: any) => (
                          <div
                            key={a.id}
                            className="bg-slate-800/40 p-3 rounded-xl border border-slate-700/60 flex items-center justify-between"
                          >
                            <div>
                              <span className="font-mono text-xs font-bold text-white block">
                                {a.call_sign}
                              </span>
                              <span className="text-[10px] text-slate-400 block">
                                {a.type} &bull; {a.vehicle_number}
                              </span>
                            </div>
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-400">
                              ASSIGNED
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Right Col: Municipal Stations Fleet Monitor */}
        <div className="space-y-6">
          {/* Dispatch Logic Rule Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-3">
            <div className="flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                Phase 4 Autonomous Rules
              </h4>
            </div>
            <div className="text-[11px] text-slate-400 space-y-2 leading-relaxed">
              <p>
                <strong className="text-slate-200">Police Severity Rules:</strong>
                <br />
                &bull; Sev 1-2: 1 Patrol Unit
                <br />
                &bull; Sev 3: 2 Units (Patrol + Rapid Response)
                <br />
                &bull; Sev 4: 3 Units + Field Supervisor
                <br />
                &bull; Sev 5: Max Force + Traffic Perimeter Cordon
              </p>
              <p className="pt-1 border-t border-slate-800">
                <strong className="text-slate-200">Fire Apparatus Matching:</strong>
                <br />
                &bull; Gas Leak/Hazmat $\to$ Hazmat Decon Truck
                <br />
                &bull; Structural Collapse $\to$ 42m Aerial Ladder
                <br />
                &bull; Structure Fire $\to$ Heavy Pumper Engine
              </p>
            </div>
          </div>

          {/* Police Stations Overview */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-blue-400" />
                Police Precincts ({policeStations.length})
              </h4>
            </div>

            <div className="space-y-2 text-xs">
              {policeStations.map((ps) => (
                <div
                  key={ps.id}
                  className="p-2.5 rounded-lg bg-slate-800/40 border border-slate-800 flex items-center justify-between"
                >
                  <div>
                    <span className="font-semibold text-white block text-xs">{ps.name}</span>
                    <span className="text-[10px] text-slate-500">{ps.division}</span>
                  </div>
                  <span className="font-mono text-xs font-bold text-blue-400">
                    {ps.availableUnits} / {ps.totalUnits} Units
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Fire Stations Overview */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-amber-400" />
                Fire & Rescue Stations ({fireStations.length})
              </h4>
            </div>

            <div className="space-y-2 text-xs">
              {fireStations.map((fs) => (
                <div
                  key={fs.id}
                  className="p-2.5 rounded-lg bg-slate-800/40 border border-slate-800 flex items-center justify-between"
                >
                  <div>
                    <span className="font-semibold text-white block text-xs">{fs.name}</span>
                    <span className="text-[10px] text-slate-500">{fs.zone}</span>
                  </div>
                  <span className="font-mono text-xs font-bold text-amber-400">
                    {fs.availableTrucks} / {fs.totalTrucks} Trucks
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
