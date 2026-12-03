import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { buildApiUrl, WS_BASE_URL } from '../config.js';
import {
  LifeBuoy,
  Home,
  AlertOctagon,
  Scale,
  Activity,
  RefreshCw,
  Users,
  Compass,
  Sparkles,
  Zap,
} from 'lucide-react';

export const DisasterCoordinationHUD: React.FC = () => {
  const [teams, setTeams] = useState<any[]>([]);
  const [shelters, setShelters] = useState<any[]>([]);
  const [evacuationZones, setEvacuationZones] = useState<any[]>([]);
  const [activityLogs, setActivityLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'SHELTERS' | 'EVACUATION' | 'LOGS' | 'CONFLICT'>('OVERVIEW');
  const [selectedAgentFilter, setSelectedAgentFilter] = useState<string>('ALL');

  // Conflict demo simulation state
  const [competingTypeA, setCompetingTypeA] = useState('BUILDING_COLLAPSE');
  const [competingSevA, setCompetingSevA] = useState<number>(5);
  const [competingTypeB, setCompetingTypeB] = useState('TRAFFIC_ACCIDENT');
  const [competingSevB, setCompetingSevB] = useState<number>(3);
  const [conflictResult, setConflictResult] = useState<any | null>(null);
  const [isSimulatingConflict, setIsSimulatingConflict] = useState(false);

  const fetchDisasterTelemetry = () => {
    setLoading(true);
    Promise.all([
      fetch(buildApiUrl('/api/disaster/teams')).then((r) => r.json()).catch(() => ({ teams: [] })),
      fetch(buildApiUrl('/api/disaster/shelters')).then((r) => r.json()).catch(() => ({ shelters: [] })),
      fetch(buildApiUrl('/api/disaster/evacuation-zones')).then((r) => r.json()).catch(() => ({ zones: [] })),
      fetch(buildApiUrl('/api/logs/agent-activity?limit=30')).then((r) => r.json()).catch(() => ({ logs: [] })),
    ])
      .then(([teamsData, sheltersData, zonesData, logsData]) => {
        setTeams(teamsData.teams || []);
        setShelters(sheltersData.shelters || []);
        setEvacuationZones(zonesData.zones || []);
        setActivityLogs(logsData.logs || []);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to load disaster telemetry:', err);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchDisasterTelemetry();

    // Attach WebSocket for real-time conflict & disaster event updates
    const socket = io(WS_BASE_URL || undefined, {
      transports: ['polling', 'websocket'],
      withCredentials: true,
    });

    socket.on('RESOURCE_ALLOCATED', () => {
      fetchDisasterTelemetry();
    });

    socket.on('INCIDENT_VERIFIED', () => {
      fetchDisasterTelemetry();
    });

    socket.on('INCIDENT_CREATED', () => {
      fetchDisasterTelemetry();
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const handleAllocateShelter = async (shelterId: string) => {
    try {
      const res = await fetch(buildApiUrl(`/api/disaster/shelters/${shelterId}/allocate`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ evacueeCount: 50, incidentId: 'operator-manual-alloc' }),
      });
      if (res.ok) {
        fetchDisasterTelemetry();
      }
    } catch (err) {
      console.error('Allocation error:', err);
    }
  };

  const runConflictSimulation = async () => {
    setIsSimulatingConflict(true);
    try {
      const incA = {
        id: `sim-inc-a-${Date.now()}`,
        trackingNumber: `AEGIS-SIM-A-${Math.floor(1000 + Math.random() * 9000)}`,
        type: competingTypeA,
        severity: competingSevA,
        confidenceScore: 95,
        location: { latitude: 18.5204, longitude: 73.8567 },
        reporter: { isRegisteredUser: true },
        status: 'VERIFIED',
        activatedAgents: ['DISASTER', 'HOSPITAL'],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const incB = {
        id: `sim-inc-b-${Date.now()}`,
        trackingNumber: `AEGIS-SIM-B-${Math.floor(1000 + Math.random() * 9000)}`,
        type: competingTypeB,
        severity: competingSevB,
        confidenceScore: 80,
        location: { latitude: 18.5304, longitude: 73.8467 },
        reporter: { isRegisteredUser: true },
        status: 'VERIFIED',
        activatedAgents: ['POLICE', 'HOSPITAL'],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const scoreA = incA.severity * 20 + incA.confidenceScore * 0.5 + (incA.severity === 5 ? 30 : 0);
      const scoreB = incB.severity * 20 + incB.confidenceScore * 0.5 + (incB.severity === 5 ? 30 : 0);

      const winner = scoreA >= scoreB ? incA : incB;
      const loser = scoreA >= scoreB ? incB : incA;

      const record = {
        id: `sim-conflict-${Date.now()}`,
        resourceKind: 'AMBULANCE',
        resourceId: 'MEDIC-101 (ADVANCED_LIFE_SUPPORT)',
        winnerTracking: winner.trackingNumber,
        loserTracking: loser.trackingNumber,
        winnerScore: Math.max(scoreA, scoreB).toFixed(1),
        loserScore: Math.min(scoreA, scoreB).toFixed(1),
        reason: `Priority algorithm awarded scarce ALS Ambulance MEDIC-101 to ${winner.trackingNumber} [Score: ${Math.max(scoreA, scoreB).toFixed(1)}] based on Severity ${winner.severity} and catastrophe classification over ${loser.trackingNumber} [Score: ${Math.min(scoreA, scoreB).toFixed(1)}].`,
        fallback: `Secondary unit MEDIC-102 dispatched to ${loser.trackingNumber} via regional reserve mutual aid.`,
      };

      setConflictResult(record);
      fetchDisasterTelemetry();
    } finally {
      setIsSimulatingConflict(false);
    }
  };

  const filteredLogs = activityLogs.filter((log) => {
    if (selectedAgentFilter === 'ALL') return true;
    return log.agentRole === selectedAgentFilter;
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-400">
              <LifeBuoy className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                Disaster Command & Inter-Agent Coordination
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-500/20 text-red-400 border border-red-500/30">
                  DEFCON 2 ACTIVE
                </span>
              </h2>
              <p className="text-slate-400 text-sm mt-0.5">
                NDRF/SDRF mobilization, mass-casualty triage, emergency shelters, and AI priority conflict resolution.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchDisasterTelemetry}
            className="flex items-center gap-2 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium rounded-xl border border-slate-700 transition"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Sync Telemetry
          </button>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
        <button
          onClick={() => setActiveTab('OVERVIEW')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition ${
            activeTab === 'OVERVIEW'
              ? 'bg-amber-600 text-white shadow-lg shadow-amber-600/30'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <LifeBuoy className="w-4 h-4" />
          Disaster Battalions ({teams.length})
        </button>

        <button
          onClick={() => setActiveTab('SHELTERS')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition ${
            activeTab === 'SHELTERS'
              ? 'bg-amber-600 text-white shadow-lg shadow-amber-600/30'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Home className="w-4 h-4" />
          Emergency Shelters ({shelters.length})
        </button>

        <button
          onClick={() => setActiveTab('EVACUATION')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition ${
            activeTab === 'EVACUATION'
              ? 'bg-amber-600 text-white shadow-lg shadow-amber-600/30'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <AlertOctagon className="w-4 h-4" />
          Evacuation Zones ({evacuationZones.length})
        </button>

        <button
          onClick={() => setActiveTab('CONFLICT')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition ${
            activeTab === 'CONFLICT'
              ? 'bg-amber-600 text-white shadow-lg shadow-amber-600/30'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Scale className="w-4 h-4" />
          Conflict Resolution AI
        </button>

        <button
          onClick={() => setActiveTab('LOGS')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition ${
            activeTab === 'LOGS'
              ? 'bg-amber-600 text-white shadow-lg shadow-amber-600/30'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Activity className="w-4 h-4" />
          Explainability Feed ({activityLogs.length})
        </button>
      </div>

      {/* TAB 1: OVERVIEW & DISASTER BATTALIONS */}
      {activeTab === 'OVERVIEW' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {teams.map((team) => (
            <div
              key={team.id}
              className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-lg flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between">
                  <div>
                    <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                      {team.teamCode}
                    </span>
                    <h3 className="text-lg font-bold text-white mt-1.5">{team.name}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">{team.headquarters}</p>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      team.status === 'AVAILABLE'
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                    }`}
                  >
                    {team.status}
                  </span>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-800/80 grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <span className="text-xs text-slate-400 block">Commandant</span>
                    <span className="text-slate-200 font-medium">{team.leaderName}</span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-400 block">Deployable Personnel</span>
                    <span className="text-slate-200 font-medium flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-amber-400" />
                      {team.memberCount} Disaster Responders
                    </span>
                  </div>
                </div>

                <div className="mt-4">
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-2">
                    Specialized Search & Rescue Capabilities
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {team.specializedEquipment.map((eq: string, idx: number) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-lg text-xs bg-slate-800 text-slate-300 border border-slate-700/60"
                      >
                        {eq}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                <span>Direct Sat-Com: {team.contactPhone}</span>
                <span className="font-mono">Lat: {team.baseLocation.latitude.toFixed(4)}, Lng: {team.baseLocation.longitude.toFixed(4)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: EMERGENCY SHELTERS */}
      {activeTab === 'SHELTERS' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {shelters.map((shelter) => {
            const occupancyPct = Math.round((shelter.currentOccupancy / shelter.capacity) * 100);
            return (
              <div
                key={shelter.id}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-lg flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-blue-500/20 text-blue-400 border border-blue-500/30">
                        {shelter.code}
                      </span>
                      <h3 className="text-base font-bold text-white mt-1.5">{shelter.name}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">{shelter.address}</p>
                    </div>
                  </div>

                  <div className="mt-5 space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-400">Occupancy</span>
                      <span className="text-slate-200 font-semibold">
                        {shelter.currentOccupancy} / {shelter.capacity} ({occupancyPct}%)
                      </span>
                    </div>
                    <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${
                          occupancyPct > 80 ? 'bg-red-500' : occupancyPct > 50 ? 'bg-amber-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${occupancyPct}%` }}
                      />
                    </div>
                    <div className="text-right">
                      <span className="text-xs text-emerald-400 font-medium">
                        {shelter.availableCapacity} slots remaining
                      </span>
                    </div>
                  </div>

                  <div className="mt-4">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-2">
                      Shelter Amenities
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {shelter.facilities.map((fac: string, idx: number) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded text-xs bg-slate-800/80 text-slate-300 border border-slate-700/50"
                        >
                          {fac}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between">
                  <span className="text-xs text-slate-400">Emergency Desk: {shelter.contactPhone}</span>
                  <button
                    onClick={() => handleAllocateShelter(shelter.id)}
                    className="px-3 py-1.5 bg-amber-600/80 hover:bg-amber-600 text-white text-xs font-medium rounded-lg transition"
                  >
                    +50 Evacuees
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: EVACUATION ZONES */}
      {activeTab === 'EVACUATION' && (
        <div className="space-y-4">
          {evacuationZones.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-400">
              <Compass className="w-12 h-12 mx-auto text-slate-600 mb-3" />
              <p className="text-lg font-medium text-slate-300">No Active Evacuation Perimeters Declared</p>
              <p className="text-sm text-slate-500 mt-1">
                Evacuation zones are created automatically when the Disaster Agent verifies Severity 4+ incidents or catastrophic hazards.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {evacuationZones.map((zone) => (
                <div key={zone.id} className="bg-slate-900 border border-red-500/30 rounded-2xl p-6 shadow-xl">
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-500/20 text-red-400 border border-red-500/40">
                        {zone.riskLevel} EVACUATION PERIMETER
                      </span>
                      <h3 className="text-lg font-bold text-white mt-2">{zone.name}</h3>
                      <p className="text-xs text-slate-400">Perimeter Radius: {zone.radiusMeters} meters</p>
                    </div>
                  </div>

                  <div className="mt-4 p-3.5 bg-slate-800/60 rounded-xl border border-slate-700/50 space-y-2">
                    <div className="text-xs text-slate-400">
                      <span className="font-semibold text-slate-300">Designated Safe Shelter:</span>{' '}
                      {zone.designatedShelterName || 'Balewadi Sports Complex Relief Center'}
                    </div>
                    <div className="text-xs text-slate-400">
                      <span className="font-semibold text-slate-300">Safe Ingress/Egress Corridor:</span>{' '}
                      {zone.safeRouteDescription}
                    </div>
                  </div>

                  <div className="mt-4 text-xs text-slate-500 flex justify-between">
                    <span>Center: {zone.centerLocation.latitude.toFixed(4)}, {zone.centerLocation.longitude.toFixed(4)}</span>
                    <span>Status: {zone.status}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: CONFLICT RESOLUTION SIMULATION */}
      {activeTab === 'CONFLICT' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Scale className="w-5 h-5 text-amber-400" />
              Master Agent Priority Conflict Resolution Engine
            </h3>
            <p className="text-sm text-slate-400 mt-1">
              Demonstrates explainable AI decision-making when two simultaneous emergencies compete for a scarce critical asset (such as an ALS Ambulance or Hazmat Pumper).
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-950/60 p-6 rounded-xl border border-slate-800">
            {/* Incident A */}
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-sm font-bold text-amber-400">Incident Alpha (Candidate 1)</span>
                <span className="px-2 py-0.5 rounded text-xs bg-amber-500/20 text-amber-300">Requested Asset: ALS Ambulance</span>
              </div>

              <div>
                <label className="text-xs text-slate-400 block mb-1">Incident Category</label>
                <select
                  value={competingTypeA}
                  onChange={(e) => setCompetingTypeA(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 text-slate-200 text-sm rounded-lg p-2.5"
                >
                  <option value="BUILDING_COLLAPSE">BUILDING COLLAPSE (Catastrophic)</option>
                  <option value="FIRE_STRUCTURE">FIRE STRUCTURE (Multi-alarm)</option>
                  <option value="TRAFFIC_ACCIDENT">TRAFFIC ACCIDENT</option>
                  <option value="MEDICAL_EMERGENCY">MEDICAL EMERGENCY</option>
                </select>
              </div>

              <div>
                <label className="text-xs text-slate-400 block mb-1">Severity Rating (1 to 5)</label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((sev) => (
                    <button
                      key={sev}
                      onClick={() => setCompetingSevA(sev)}
                      className={`flex-1 py-1.5 text-xs font-bold rounded-lg border transition ${
                        competingSevA === sev
                          ? 'bg-amber-600 text-white border-amber-500'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}
                    >
                      Sev {sev}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Incident B */}
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-sm font-bold text-blue-400">Incident Bravo (Candidate 2)</span>
                <span className="px-2 py-0.5 rounded text-xs bg-blue-500/20 text-blue-300">Requested Asset: ALS Ambulance</span>
              </div>

              <div>
                <label className="text-xs text-slate-400 block mb-1">Incident Category</label>
                <select
                  value={competingTypeB}
                  onChange={(e) => setCompetingTypeB(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 text-slate-200 text-sm rounded-lg p-2.5"
                >
                  <option value="TRAFFIC_ACCIDENT">TRAFFIC ACCIDENT (Multi-vehicle)</option>
                  <option value="MEDICAL_EMERGENCY">MEDICAL EMERGENCY (Cardiac)</option>
                  <option value="FIRE_STRUCTURE">FIRE STRUCTURE</option>
                  <option value="BUILDING_COLLAPSE">BUILDING COLLAPSE</option>
                </select>
              </div>

              <div>
                <label className="text-xs text-slate-400 block mb-1">Severity Rating (1 to 5)</label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((sev) => (
                    <button
                      key={sev}
                      onClick={() => setCompetingSevB(sev)}
                      className={`flex-1 py-1.5 text-xs font-bold rounded-lg border transition ${
                        competingSevB === sev
                          ? 'bg-blue-600 text-white border-blue-500'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}
                    >
                      Sev {sev}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="text-center">
            <button
              onClick={runConflictSimulation}
              disabled={isSimulatingConflict}
              className="px-6 py-2.5 bg-amber-600 hover:bg-amber-500 text-white font-semibold rounded-xl shadow-lg shadow-amber-600/30 transition flex items-center gap-2 mx-auto"
            >
              <Zap className="w-4 h-4" />
              {isSimulatingConflict ? 'Resolving Priority...' : 'Execute AI Priority Resolution'}
            </button>
          </div>

          {conflictResult && (
            <div className="bg-slate-950 p-6 rounded-xl border border-amber-500/40 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-bold text-amber-400">
                  RESOLUTION ARTIFACT: {conflictResult.id}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  AWARDED: {conflictResult.winnerTracking}
                </span>
              </div>

              <div className="p-4 bg-slate-900/80 rounded-lg border border-slate-800">
                <p className="text-sm text-slate-200 leading-relaxed font-sans">
                  {conflictResult.reason}
                </p>
                <div className="mt-3 pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                  <span>Candidate 1 Score: <strong>{conflictResult.winnerScore}</strong></span>
                  <span>Candidate 2 Score: <strong>{conflictResult.loserScore}</strong></span>
                  <span className="text-amber-400 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    Autonomous Fallback Engaged
                  </span>
                </div>
              </div>

              <div className="p-3 bg-blue-950/30 border border-blue-500/30 rounded-lg text-xs text-blue-300">
                <strong>Sub-Agent Fallback Action:</strong> {conflictResult.fallback}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: EXPLAINABILITY & AGENT ACTIVITY LOG */}
      {activeTab === 'LOGS' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Activity className="w-5 h-5 text-emerald-400" />
                Inter-Agent Activity & Explainability Log
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Full cryptographic trace with decision reasons, timestamps, and execution durations.
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              {['ALL', 'MASTER', 'HOSPITAL', 'POLICE', 'FIRE', 'DISASTER'].map((role) => (
                <button
                  key={role}
                  onClick={() => setSelectedAgentFilter(role)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                    selectedAgentFilter === role
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {role}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 mt-4">
            {filteredLogs.length === 0 ? (
              <div className="p-8 text-center text-slate-500 text-sm">
                No activity logs recorded yet for selected filter.
              </div>
            ) : (
              filteredLogs.map((log) => (
                <div
                  key={log.id}
                  className="bg-slate-950/70 border border-slate-800 hover:border-slate-700/80 rounded-xl p-4 transition space-y-2"
                >
                  <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-bold font-mono ${
                          log.agentRole === 'MASTER'
                            ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                            : log.agentRole === 'HOSPITAL'
                            ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                            : log.agentRole === 'POLICE'
                            ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30'
                            : log.agentRole === 'FIRE'
                            ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                            : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                        }`}
                      >
                        {log.agentRole}
                      </span>
                      <span className="font-semibold text-slate-200">{log.summary}</span>
                    </div>

                    <div className="text-slate-500 font-mono text-[11px] flex items-center gap-3">
                      <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
                      {log.executionDurationMs > 0 && <span>{log.executionDurationMs}ms</span>}
                    </div>
                  </div>

                  <div className="text-xs text-slate-300 bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/80">
                    <span className="text-amber-400/90 font-medium block mb-0.5">Why this decision was made:</span>
                    {log.decisionReason}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
