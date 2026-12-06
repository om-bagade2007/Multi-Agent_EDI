import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { io } from 'socket.io-client';
import { isCoordinateInCoverageArea } from '@emergency/shared';
import {
  buildApiUrl,
  DEFAULT_TILE_ATTRIBUTION,
  DEFAULT_TILE_LAYER_URL,
  WS_BASE_URL,
} from '../config.js';
import {
  Play,
  Pause,
  RotateCcw,
  Zap,
  Activity,
  Clock,
  X,
  Car,
  Flame,
  Crosshair,
  Loader2,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';

interface TrafficSignalNode {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  cycleSeconds: number;
  greenSeconds: number;
  yellowSeconds: number;
  phaseOffsetSeconds: number;
  source?: string;
}

interface PuneTrafficProfile {
  istTimeLabel: string;
  level: 'CLEAR' | 'LIGHT' | 'MODERATE' | 'HEAVY';
  civilianFactor: number;
  emergencyFactor: number;
  description: string;
}

interface SimulationState {
  simulationTime: string;
  incidents: any[];
  hospitals: any[];
  policeStations: any[];
  fireStations: any[];
  disasterTeams: any[];
  shelters: any[];
  evacuationZones: any[];
  activeMissions: any[];
  recentLogs: any[];
  trafficSignals?: TrafficSignalNode[];
  trafficProfile?: PuneTrafficProfile;
}

interface SimulatedUnit {
  id: string;
  callSign: string;
  kind: 'AMBULANCE' | 'POLICE_UNIT' | 'FIRE_TRUCK' | 'DISASTER_TEAM';
  incidentId: string;
  incidentTracking: string;
  incidentLat: number;
  incidentLng: number;
  waypoints: { lat: number; lng: number }[];
  currentProgress: number; // 0 to 1
  currentLat: number;
  currentLng: number;
  bearing: number;
  status: 'DISPATCHED' | 'EN_ROUTE' | 'ON_SCENE' | 'TRANSPORTING' | 'RETURNING';
  destinationName?: string;
  destinationHospitalLat?: number;
  destinationHospitalLng?: number;
  speedMultiplier: number;
  estimatedArrivalMinutes: number;
  distanceKm: number;
  clearedSignalIds?: string[];
  holdingSignalId?: string;
  holdingAtSignal?: string;
  signalHoldSecondsRemaining?: number;
}

function getClientSignalState(
  signal: TrafficSignalNode,
  nowMs = Date.now()
): { phase: 'GREEN' | 'YELLOW' | 'RED'; secondsRemaining: number } {
  const cycle = Math.max(30, signal.cycleSeconds || 90);
  const totalSec = Math.floor(nowMs / 1000);
  const elapsed = (((totalSec + (signal.phaseOffsetSeconds || 0)) % cycle) + cycle) % cycle;
  if (elapsed < signal.greenSeconds) {
    return { phase: 'GREEN', secondsRemaining: signal.greenSeconds - elapsed };
  }
  if (elapsed < signal.greenSeconds + (signal.yellowSeconds || 4)) {
    return { phase: 'YELLOW', secondsRemaining: signal.greenSeconds + (signal.yellowSeconds || 4) - elapsed };
  }
  return { phase: 'RED', secondsRemaining: cycle - elapsed };
}

function haversineDistanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function estimateFallbackRouteMetrics(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  kind: SimulatedUnit['kind']
): { distanceKm: number; etaMinutes: number } {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(endLat - startLat);
  const dLng = toRad(endLng - startLng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(startLat)) * Math.cos(toRad(endLat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const straightKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const roadKm = Math.max(0.2, Number((straightKm * 1.25).toFixed(2)));
  const speedKmh =
    kind === 'POLICE_UNIT' ? 55 : kind === 'AMBULANCE' ? 45 : kind === 'FIRE_TRUCK' ? 38 : 35;
  return {
    distanceKm: roadKm,
    etaMinutes: Math.max(1, Math.round((roadKm / speedKmh) * 60)),
  };
}

function formatRemainingEta(unit: SimulatedUnit, speedMultiplier: number): string {
  if (unit.currentProgress >= 1.0) return 'Arrived';
  const totalSec = Math.max(30, (unit.estimatedArrivalMinutes || 1) * 60);
  const remainingRealSec = Math.max(1, Math.round((totalSec * (1 - unit.currentProgress)) / Math.max(1, speedMultiplier)));
  const mins = Math.floor(remainingRealSec / 60);
  const secs = remainingRealSec % 60;
  return mins > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${secs}s`;
}

export const LiveSimulationMap: React.FC = () => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);

  // Layer groups for clean toggling
  const layersRef = useRef<{
    incidents: L.LayerGroup;
    units: L.LayerGroup;
    routes: L.LayerGroup;
    signals: L.LayerGroup;
    hospitals: L.LayerGroup;
    police: L.LayerGroup;
    fire: L.LayerGroup;
    disaster: L.LayerGroup;
    evacuation: L.LayerGroup;
  } | null>(null);

  // Simulation controls state
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [signalClockMs, setSignalClockMs] = useState<number>(() => Date.now());
  const trafficSignalsRef = useRef<TrafficSignalNode[]>([]);
  const signalMarkersRef = useRef<Map<string, { marker: L.Marker; lastPhase: string; lastTooltip: string }>>(new Map());
  const unitMarkersRef = useRef<Map<string, { marker: L.Marker; lastIconKey: string; lastTooltip: string }>>(new Map());
  const [selectedIncident, setSelectedIncident] = useState<any | null>(null);
  const [isTimelineOpen, setIsTimelineOpen] = useState<boolean>(true);
  const [simState, setSimState] = useState<SimulationState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [autoCloseEnabled, setAutoCloseEnabled] = useState<boolean>(true);
  const [resolutionBanner, setResolutionBanner] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [deployAtMyLocation, setDeployAtMyLocation] = useState<boolean>(true);

  const autoResolveTimersRef = useRef<Map<string, number>>(new Map());
  const resolvingIncidentsRef = useRef<Set<string>>(new Set());
  const didInitialAutoFocusRef = useRef<boolean>(false);

  // Active simulated vehicles moving on the map
  const [simulatedUnits, setSimulatedUnits] = useState<SimulatedUnit[]>([]);

  // Layer filter toggles
  const [visibleLayers, setVisibleLayers] = useState({
    incidents: true,
    units: true,
    routes: true,
    signals: true,
    hospitals: true,
    police: true,
    fire: true,
    disaster: true,
    evacuation: true,
  });

  // Calculate bearing angle between two lat/lng points
  const calculateBearing = (startLat: number, startLng: number, destLat: number, destLng: number): number => {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const toDeg = (rad: number) => (rad * 180) / Math.PI;

    const y = Math.sin(toRad(destLng - startLng)) * Math.cos(toRad(destLat));
    const x =
      Math.cos(toRad(startLat)) * Math.sin(toRad(destLat)) -
      Math.sin(toRad(startLat)) * Math.cos(toRad(destLat)) * Math.cos(toRad(destLng - startLng));

    const bearing = (toDeg(Math.atan2(y, x)) + 360) % 360;
    return bearing;
  };

  // Cumulative Haversine distance interpolation along a road polyline
  const haversineKm = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const interpolatePosition = (
    waypoints: { lat: number; lng: number }[],
    progress: number
  ): { lat: number; lng: number; bearing: number } => {
    if (waypoints.length === 0) return { lat: 18.5204, lng: 73.8567, bearing: 0 };
    if (waypoints.length === 1 || progress <= 0) {
      const next = waypoints[1] || waypoints[0];
      return {
        lat: waypoints[0].lat,
        lng: waypoints[0].lng,
        bearing: waypoints.length > 1 ? calculateBearing(waypoints[0].lat, waypoints[0].lng, next.lat, next.lng) : 0,
      };
    }
    if (progress >= 1) {
      const last = waypoints[waypoints.length - 1];
      const prev = waypoints[waypoints.length - 2] || last;
      return { lat: last.lat, lng: last.lng, bearing: calculateBearing(prev.lat, prev.lng, last.lat, last.lng) };
    }

    const cumulative: number[] = [0];
    let totalDistance = 0;
    for (let i = 0; i < waypoints.length - 1; i++) {
      totalDistance += haversineKm(waypoints[i].lat, waypoints[i].lng, waypoints[i + 1].lat, waypoints[i + 1].lng);
      cumulative.push(totalDistance);
    }

    if (totalDistance <= 0.0001) {
      return { lat: waypoints[0].lat, lng: waypoints[0].lng, bearing: 0 };
    }

    const targetDist = progress * totalDistance;
    let segmentIndex = 0;
    while (segmentIndex < waypoints.length - 2 && cumulative[segmentIndex + 1] < targetDist) {
      segmentIndex++;
    }

    const segStartDist = cumulative[segmentIndex];
    const segLen = Math.max(1e-9, cumulative[segmentIndex + 1] - segStartDist);
    const segmentProgress = Math.max(0, Math.min(1, (targetDist - segStartDist) / segLen));

    const p1 = waypoints[segmentIndex];
    const p2 = waypoints[segmentIndex + 1];

    return {
      lat: p1.lat + (p2.lat - p1.lat) * segmentProgress,
      lng: p1.lng + (p2.lng - p1.lng) * segmentProgress,
      bearing: calculateBearing(p1.lat, p1.lng, p2.lat, p2.lng),
    };
  };

  // Enrich legacy or incomplete (<4 pt) routes with real OSRM road geometry via backend proxy
  const enrichRouteGeometry = async (
    unitKey: string,
    startLat: number,
    startLng: number,
    endLat: number,
    endLng: number,
    vehicleType: SimulatedUnit['kind']
  ) => {
    try {
      const qs = new URLSearchParams({
        startLat: String(startLat),
        startLng: String(startLng),
        endLat: String(endLat),
        endLng: String(endLng),
        vehicleType,
      });
      const res = await fetch(buildApiUrl(`/api/proxy/routing?${qs.toString()}`));
      if (!res.ok) return;
      const data = await res.json();
      if (!Array.isArray(data.waypoints) || data.waypoints.length < 2) return;

      const roadPoints = data.waypoints.map((w: any) => ({
        lat: Number(w.lat ?? w.latitude),
        lng: Number(w.lng ?? w.longitude),
      }));

      setSimulatedUnits((prev) =>
        prev.map((u) => {
          if (`${u.incidentId}:${u.id}` !== unitKey) return u;
          const pos = interpolatePosition(roadPoints, u.currentProgress);
          return {
            ...u,
            waypoints: roadPoints,
            currentLat: pos.lat,
            currentLng: pos.lng,
            bearing: pos.bearing,
          };
        })
      );
    } catch {
      // Keep fallback route quietly if proxy unreachable
    }
  };

  const normalizeRoutePoints = (geom: any): { lat: number; lng: number }[] => {
    if (!Array.isArray(geom)) return [];
    return geom
      .map((pt: any) => ({
        lat: Number(pt?.lat ?? pt?.latitude),
        lng: Number(pt?.lng ?? pt?.longitude),
      }))
      .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng));
  };

  // 1. Fetch initial simulation state
  const fetchSimulationState = async () => {
    try {
      const res = await fetch(buildApiUrl('/api/simulation/state'));
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      setSimState(data);
      setSelectedIncident((prev: any) =>
        prev && !data.incidents?.some((inc: any) => inc.id === prev.id) ? null : prev
      );
      setBackendError(null);
      extractUnitsFromMissions(data.activeMissions || [], data.hospitals || []);
      if (!didInitialAutoFocusRef.current && mapRef.current && Array.isArray(data.incidents) && data.incidents.length > 0) {
        const latestInc = data.incidents[0];
        if (latestInc?.location?.latitude && latestInc?.location?.longitude) {
          didInitialAutoFocusRef.current = true;
          mapRef.current.flyTo([latestInc.location.latitude, latestInc.location.longitude], 13, { duration: 0.8 });
        }
      }
      setLoading(false);
    } catch (err) {
      console.error('Failed to load simulation state:', err);
      setBackendError('Unable to reach backend API. If using Render free tier, it may be waking up (~30-50s)—wait a moment and refresh.');
      setLoading(false);
    }
  };

  // Transform active missions into moving simulated units (preserving ongoing route progress)
  const extractUnitsFromMissions = (missions: any[], hospitalsList: any[] = []) => {
    const pendingRoadEnrichments: Array<{
      key: string;
      startLat: number;
      startLng: number;
      endLat: number;
      endLng: number;
      kind: SimulatedUnit['kind'];
    }> = [];

    const draftUnits: SimulatedUnit[] = [];

    const registerUnit = (params: {
      id: string;
      callSign: string;
      kind: SimulatedUnit['kind'];
      inc: any;
      allocations: any[];
      startLat: number;
      startLng: number;
      speedMultiplier: number;
      roleMatch?: string;
    }) => {
      const { id, callSign, kind, inc, allocations, startLat, startLng, speedMultiplier, roleMatch } = params;
      const alloc =
        allocations.find((a: any) => a.resource_id === id) ||
        (roleMatch ? allocations.find((a: any) => a.agent_role === roleMatch) : undefined);

      const savedRoute = normalizeRoutePoints(alloc?.route_geometry);
      const rawCoords =
        savedRoute.length >= 2
          ? savedRoute
          : [
              { lat: startLat, lng: startLng },
              { lat: inc.location.latitude, lng: inc.location.longitude },
            ];

      if (savedRoute.length < 4 && Math.abs(startLat - inc.location.latitude) + Math.abs(startLng - inc.location.longitude) > 0.0005) {
        pendingRoadEnrichments.push({
          key: `${inc.id}:${id}`,
          startLat,
          startLng,
          endLat: inc.location.latitude,
          endLng: inc.location.longitude,
          kind,
        });
      }

      const fallbackMetrics = estimateFallbackRouteMetrics(
        startLat,
        startLng,
        inc.location.latitude,
        inc.location.longitude,
        kind
      );
      const allocEta = Number(alloc?.estimated_arrival_minutes ?? alloc?.estimatedArrivalMinutes);
      const allocDist = Number(alloc?.distance_km ?? alloc?.distanceKm);
      const etaMinutes = Number.isFinite(allocEta) && allocEta > 0 ? allocEta : fallbackMetrics.etaMinutes;

      // Resume live mid-route progress on browser refresh / multi-device views using server dispatched_at timestamp
      let initialProgress = 0;
      const dispatchIso = alloc?.dispatched_at || alloc?.dispatchedAt || inc.createdAt;
      const dispatchMs = dispatchIso ? new Date(dispatchIso).getTime() : NaN;
      if (Number.isFinite(dispatchMs)) {
        const elapsedSec = (Date.now() - dispatchMs) / 1000;
        const totalDurationSec = Math.max(30, etaMinutes * 60);
        if (elapsedSec > 2 && elapsedSec < 3600) {
          initialProgress = Math.min(0.95, Math.max(0, elapsedSec / totalDurationSec));
        }
      }
      const initPos = interpolatePosition(rawCoords, initialProgress);

      const destHospitalId = alloc?.destination_hospital_id || alloc?.destinationHospitalId;
      const destHospital =
        destHospitalId && Array.isArray(hospitalsList)
          ? hospitalsList.find((h: any) => h.id === destHospitalId)
          : undefined;

      draftUnits.push({
        id,
        callSign,
        kind,
        incidentId: inc.id,
        incidentTracking: inc.trackingNumber,
        incidentLat: Number(inc.location.latitude),
        incidentLng: Number(inc.location.longitude),
        waypoints: rawCoords,
        currentProgress: initialProgress,
        currentLat: initPos.lat,
        currentLng: initPos.lng,
        bearing: initPos.bearing,
        status: 'EN_ROUTE',
        destinationName: destHospital?.name,
        destinationHospitalLat: destHospital?.location?.latitude,
        destinationHospitalLng: destHospital?.location?.longitude,
        speedMultiplier,
        estimatedArrivalMinutes: etaMinutes,
        distanceKm:
          Number.isFinite(allocDist) && allocDist > 0 ? allocDist : fallbackMetrics.distanceKm,
      });
    };

    missions.forEach((mission: any) => {
      const inc = mission.incident;
      const allocations = mission.allocations || [];

      (mission.dispatchedFleet?.ambulances || []).forEach((amb: any, idx: number) => {
        registerUnit({
          id: amb.id,
          callSign: amb.call_sign || `AMB-${idx + 1}`,
          kind: 'AMBULANCE',
          inc,
          allocations,
          startLat: Number(amb.latitude ?? 18.525143),
          startLng: Number(amb.longitude ?? 73.869566),
          speedMultiplier: 1.0,
          roleMatch: 'HOSPITAL',
        });
      });

      (mission.dispatchedFleet?.policeUnits || []).forEach((police: any, idx: number) => {
        registerUnit({
          id: police.id,
          callSign: police.call_sign || `PATROL-${idx + 1}`,
          kind: 'POLICE_UNIT',
          inc,
          allocations,
          startLat: Number(police.latitude ?? 18.5255),
          startLng: Number(police.longitude ?? 73.8766),
          speedMultiplier: 1.15,
          roleMatch: 'POLICE',
        });
      });

      (mission.dispatchedFleet?.fireTrucks || []).forEach((truck: any, idx: number) => {
        registerUnit({
          id: truck.id,
          callSign: truck.call_sign || `ENGINE-${idx + 1}`,
          kind: 'FIRE_TRUCK',
          inc,
          allocations,
          startLat: Number(truck.latitude ?? 18.506553),
          startLng: Number(truck.longitude ?? 73.865258),
          speedMultiplier: 0.95,
          roleMatch: 'FIRE',
        });
      });

      (mission.dispatchedFleet?.disasterTeams || []).forEach((disaster: any, idx: number) => {
        registerUnit({
          id: disaster.id,
          callSign: disaster.team_code || `NDRF-${idx + 1}`,
          kind: 'DISASTER_TEAM',
          inc,
          allocations,
          startLat: Number(disaster.base_latitude ?? 18.729),
          startLng: Number(disaster.base_longitude ?? 73.684),
          speedMultiplier: 0.85,
          roleMatch: 'DISASTER',
        });
      });
    });

    setSimulatedUnits((prevUnits) =>
      draftUnits.map((nextUnit) => {
        const existing = prevUnits.find((p) => p.id === nextUnit.id && p.incidentId === nextUnit.incidentId);
        if (!existing) return nextUnit;
        // Prefer richer road geometry over 2-point straight-line placeholder
        const bestWaypoints =
          nextUnit.waypoints.length >= existing.waypoints.length ? nextUnit.waypoints : existing.waypoints;
        const pos = interpolatePosition(bestWaypoints, existing.currentProgress);
        return {
          ...nextUnit,
          waypoints: bestWaypoints,
          currentProgress: existing.currentProgress,
          currentLat: pos.lat,
          currentLng: pos.lng,
          bearing: pos.bearing,
          status: existing.status,
          clearedSignalIds: existing.clearedSignalIds,
          holdingSignalId: existing.holdingSignalId,
          holdingAtSignal: existing.holdingAtSignal,
          signalHoldSecondsRemaining: existing.signalHoldSecondsRemaining,
        };
      })
    );

    pendingRoadEnrichments.forEach((reqItem) => {
      void enrichRouteGeometry(
        reqItem.key,
        reqItem.startLat,
        reqItem.startLng,
        reqItem.endLat,
        reqItem.endLng,
        reqItem.kind
      );
    });
  };

  // 2. Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [18.535, 73.845],
      zoom: 12,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // OpenStreetMap tiles (no API key required; overridden by /api/proxy/maps-config if configured)
    const tileLayer = L.tileLayer(DEFAULT_TILE_LAYER_URL, {
      attribution: DEFAULT_TILE_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map);

    const boundaryLayer = L.layerGroup().addTo(map);

    fetch(buildApiUrl('/api/proxy/maps-config'))
      .then((res) => (res.ok ? res.json() : null))
      .then((cfg) => {
        if (cfg?.tileLayerUrl && cfg.tileLayerUrl !== DEFAULT_TILE_LAYER_URL) {
          tileLayer.setUrl(cfg.tileLayerUrl);
        }
      })
      .catch(() => undefined);

    fetch(buildApiUrl('/api/city-info'))
      .then((res) => (res.ok ? res.json() : null))
      .then((cityInfo) => {
        if (Array.isArray(cityInfo?.boundaryPolygon) && cityInfo.boundaryPolygon.length >= 3) {
          const latLngs = cityInfo.boundaryPolygon.map(
            (pt: { latitude: number; longitude: number }) => [pt.latitude, pt.longitude] as [number, number]
          );
          L.polygon(latLngs, {
            color: '#06B6D4',
            weight: 2,
            dashArray: '8, 6',
            fillColor: '#06B6D4',
            fillOpacity: 0.04,
            interactive: false,
          }).addTo(boundaryLayer);
        }
      })
      .catch(() => undefined);

    // Create layered groups
    const layers = {
      incidents: L.layerGroup().addTo(map),
      units: L.layerGroup().addTo(map),
      routes: L.layerGroup().addTo(map),
      signals: L.layerGroup().addTo(map),
      hospitals: L.layerGroup().addTo(map),
      police: L.layerGroup().addTo(map),
      fire: L.layerGroup().addTo(map),
      disaster: L.layerGroup().addTo(map),
      evacuation: L.layerGroup().addTo(map),
    };

    layersRef.current = layers;
    mapRef.current = map;

    fetchSimulationState();

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = {
            latitude: Number(pos.coords.latitude.toFixed(6)),
            longitude: Number(pos.coords.longitude.toFixed(6)),
          };
          const insideRegion = isCoordinateInCoverageArea(coords.latitude, coords.longitude, {
            mode: 'PMC_PCMC',
          });
          setUserLocation(coords);
          setDeployAtMyLocation(insideRegion);
          if (!insideRegion) {
            setBackendError(
              'Your device GPS is outside the active Pune (PMC + PCMC) service region. Simulation scenario deployment uses inside-region locations only.'
            );
          } else if (!didInitialAutoFocusRef.current && mapRef.current) {
            mapRef.current.flyTo([coords.latitude, coords.longitude], 13, { duration: 0.8 });
          }
        },
        () => undefined,
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
      );
    }

    // WebSocket listener for real-time dispatch updates
    const socket = io(WS_BASE_URL || undefined, {
      transports: ['websocket', 'polling'],
      withCredentials: true,
    });

    socket.on('INCIDENT_CREATED', (envelope: any) => {
      const incLoc = envelope?.payload?.incident?.location;
      if (incLoc?.latitude && incLoc?.longitude && mapRef.current) {
        mapRef.current.flyTo([incLoc.latitude, incLoc.longitude], 13, { duration: 0.8 });
      }
      void fetchSimulationState();
    });
    socket.on('INCIDENT_VERIFIED', () => fetchSimulationState());
    socket.on('RESOURCE_ALLOCATED', () => fetchSimulationState());
    socket.on('ROUTE_UPDATE', () => fetchSimulationState());
    socket.on('BED_COUNT_UPDATED', () => fetchSimulationState());
    socket.on('INCIDENT_RESOLVED', () => fetchSimulationState());

    return () => {
      socket.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 3. Render Static Map Layers (Incidents, Stations, Hospitals, Evacuation Zones)
  useEffect(() => {
    if (!mapRef.current || !layersRef.current || !simState) return;

    const layers = layersRef.current;

    // A. Incidents Layer
    layers.incidents.clearLayers();
    if (visibleLayers.incidents) {
      simState.incidents.forEach((inc) => {
        const severityColor =
          inc.severity === 5
            ? '#EF4444' // Crimson
            : inc.severity === 4
            ? '#F97316' // Orange-red
            : inc.severity === 3
            ? '#F59E0B' // Amber
            : inc.severity === 2
            ? '#10B981' // Emerald
            : '#3B82F6'; // Blue

        const incidentIcon = L.divIcon({
          className: 'custom-incident-pin',
          html: `
            <div style="position: relative; width: 34px; height: 34px; cursor: pointer;">
              <div style="
                position: absolute;
                inset: 0;
                background: ${severityColor};
                opacity: 0.35;
                border-radius: 50%;
                animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;
              "></div>
              <div style="
                position: absolute;
                inset: 4px;
                background: ${severityColor};
                border: 2.5px solid #ffffff;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                color: #ffffff;
                font-weight: 900;
                font-size: 11px;
                box-shadow: 0 4px 12px rgba(0,0,0,0.5);
              ">
                ${inc.severity}
              </div>
            </div>
          `,
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        });

        const marker = L.marker([inc.location.latitude, inc.location.longitude], {
          icon: incidentIcon,
        });

        marker.on('click', () => {
          setSelectedIncident(inc);
        });

        marker.bindTooltip(
          `<strong>${inc.trackingNumber}</strong><br/>${inc.title}<br/><span style="color: ${severityColor};">Severity ${inc.severity} (${inc.status})</span>`,
          { direction: 'top', offset: [0, -14] }
        );

        layers.incidents.addLayer(marker);
      });
    }

    // B. Hospitals Layer
    layers.hospitals.clearLayers();
    if (visibleLayers.hospitals) {
      simState.hospitals.forEach((hosp) => {
        const shortLabel = hosp.name.split(',')[0].replace(/\s+(Medical|Super-Speciality|General|Institute).*$/i, '');
        const hospIcon = L.divIcon({
          className: 'custom-hosp-pin',
          html: `
            <div style="
              background: #0284C7;
              border: 2px solid #FFFFFF;
              border-radius: 8px;
              padding: 2px 7px;
              color: #FFFFFF;
              font-size: 10px;
              font-weight: 800;
              display: inline-flex;
              align-items: center;
              gap: 4px;
              box-shadow: 0 2px 8px rgba(0,0,0,0.4);
              white-space: nowrap;
              width: max-content;
              transform: translate(-50%, -50%);
            ">
              <span style="color: #A5F3FC;">🏥</span> ${shortLabel} · ${hosp.availableBeds}
            </div>
          `,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = L.marker([hosp.location.latitude, hosp.location.longitude], { icon: hospIcon });
        marker.bindPopup(`
          <div style="font-family: sans-serif; font-size: 12px; min-width: 190px;">
            <strong style="font-size: 13px;">${hosp.name}</strong><br/>
            <span style="color: #64748B; font-size: 11px;">${hosp.address || ''}</span><br/>
            <span style="color: #0284C7; font-weight: 600;">Trauma Level ${hosp.traumaLevel}</span><br/>
            Available Beds: <strong>${hosp.availableBeds} / ${hosp.totalBeds}</strong><br/>
            ICU Available: <strong>${hosp.icuAvailableBeds}</strong><br/>
            Emergency: <strong>${hosp.emergencyAvailableBeds}</strong><br/>
            Ambulances Ready: <strong>${hosp.availableAmbulances}</strong>
          </div>
        `);
        layers.hospitals.addLayer(marker);
      });
    }

    // C. Police Stations Layer
    layers.police.clearLayers();
    if (visibleLayers.police) {
      simState.policeStations.forEach((ps) => {
        const psIcon = L.divIcon({
          className: 'custom-police-pin',
          html: `
            <div style="
              background: #4F46E5;
              border: 2px solid #FFFFFF;
              border-radius: 8px;
              padding: 2px 7px;
              color: #FFFFFF;
              font-size: 10px;
              font-weight: 800;
              display: inline-flex;
              align-items: center;
              gap: 4px;
              box-shadow: 0 2px 8px rgba(0,0,0,0.4);
              white-space: nowrap;
              width: max-content;
              transform: translate(-50%, -50%);
            ">
              <span>🚓</span> ${ps.code || 'PS'} · ${ps.availableUnits}
            </div>
          `,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = L.marker([ps.location.latitude, ps.location.longitude], { icon: psIcon });
        marker.bindPopup(`
          <div style="font-family: sans-serif; font-size: 12px;">
            <strong>${ps.name}</strong><br/>
            <span style="color: #64748B; font-size: 11px;">${ps.address || ps.division}</span><br/>
            Division: <strong>${ps.division}</strong><br/>
            Ready Units: <strong>${ps.availableUnits} / ${ps.totalUnits}</strong>
          </div>
        `);
        layers.police.addLayer(marker);
      });
    }

    // D. Fire Stations Layer
    layers.fire.clearLayers();
    if (visibleLayers.fire) {
      simState.fireStations.forEach((fs) => {
        const fsIcon = L.divIcon({
          className: 'custom-fire-pin',
          html: `
            <div style="
              background: #DC2626;
              border: 2px solid #FFFFFF;
              border-radius: 8px;
              padding: 2px 7px;
              color: #FFFFFF;
              font-size: 10px;
              font-weight: 800;
              display: inline-flex;
              align-items: center;
              gap: 4px;
              box-shadow: 0 2px 8px rgba(0,0,0,0.4);
              white-space: nowrap;
              width: max-content;
              transform: translate(-50%, -50%);
            ">
              <span>🚒</span> ${fs.code || 'FS'} · ${fs.availableTrucks}
            </div>
          `,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = L.marker([fs.location.latitude, fs.location.longitude], { icon: fsIcon });
        marker.bindPopup(`
          <div style="font-family: sans-serif; font-size: 12px;">
            <strong>${fs.name}</strong><br/>
            <span style="color: #64748B; font-size: 11px;">${fs.address || fs.zone}</span><br/>
            Zone: <strong>${fs.zone}</strong><br/>
            Ready Apparatus: <strong>${fs.availableTrucks} / ${fs.totalTrucks}</strong>
          </div>
        `);
        layers.fire.addLayer(marker);
      });
    }

    // D2. Disaster Response Battalions & Rapid Response Bases Layer
    layers.disaster.clearLayers();
    if (visibleLayers.disaster) {
      (simState.disasterTeams || []).forEach((dt) => {
        if (!dt.baseLocation) return;
        const isAssigned = dt.status === 'ASSIGNED';
        const disasterIcon = L.divIcon({
          className: 'custom-disaster-pin',
          html: `
            <div style="
              background: ${isAssigned ? '#047857' : '#059669'};
              border: 2px solid #FFFFFF;
              border-radius: 8px;
              padding: 2px 7px;
              color: #FFFFFF;
              font-size: 10px;
              font-weight: 800;
              display: inline-flex;
              align-items: center;
              gap: 4px;
              box-shadow: 0 2px 8px rgba(0,0,0,0.45);
              white-space: nowrap;
              width: max-content;
              transform: translate(-50%, -50%);
            ">
              <span>🛡️</span> ${dt.teamCode} (${dt.status})
            </div>
          `,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = L.marker([dt.baseLocation.latitude, dt.baseLocation.longitude], { icon: disasterIcon });
        marker.bindPopup(`
          <div style="font-family: sans-serif; font-size: 12px; min-width: 210px;">
            <strong>${dt.name}</strong><br/>
            <span style="color: #059669; font-weight: 700;">${dt.teamCode} (${dt.teamType})</span><br/>
            HQ: <strong>${dt.headquarters}</strong><br/>
            Commander: <strong>${dt.leaderName}</strong><br/>
            Personnel: <strong>${dt.memberCount}</strong> · Status: <strong>${dt.status}</strong><br/>
            <span style="color: #64748B; font-size: 11px;">${(dt.specializedEquipment || []).slice(0, 3).join(', ')}</span>
          </div>
        `);
        layers.disaster.addLayer(marker);
      });
    }

    // E. Evacuation Zones & Shelters
    layers.evacuation.clearLayers();
    if (visibleLayers.evacuation) {
      simState.evacuationZones.forEach((ez) => {
        const circle = L.circle([ez.centerLocation.latitude, ez.centerLocation.longitude], {
          radius: ez.radiusMeters,
          color: ez.riskLevel === 'CRITICAL' ? '#EF4444' : '#F59E0B',
          fillColor: ez.riskLevel === 'CRITICAL' ? '#EF4444' : '#F59E0B',
          fillOpacity: 0.15,
          weight: 2,
          dashArray: '6, 6',
        });
        circle.bindTooltip(`<strong>${ez.name}</strong><br/>Radius: ${ez.radiusMeters}m (${ez.riskLevel})`);
        layers.evacuation.addLayer(circle);
      });

      simState.shelters.forEach((sh) => {
        const shIcon = L.divIcon({
          className: 'custom-shelter-pin',
          html: `
            <div style="
              background: #D97706;
              border: 2px solid #FFFFFF;
              border-radius: 8px;
              padding: 2px 7px;
              color: #FFFFFF;
              font-size: 10px;
              font-weight: 800;
              display: inline-flex;
              align-items: center;
              gap: 4px;
              box-shadow: 0 2px 8px rgba(0,0,0,0.4);
              white-space: nowrap;
              width: max-content;
              transform: translate(-50%, -50%);
            ">
              <span>⛺</span> ${sh.code || 'SHELTER'} · ${sh.availableCapacity}
            </div>
          `,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = L.marker([sh.location.latitude, sh.location.longitude], { icon: shIcon });
        marker.bindPopup(`
          <div style="font-family: sans-serif; font-size: 12px;">
            <strong>${sh.name}</strong><br/>
            <span style="color: #64748B; font-size: 11px;">${sh.address || ''}</span><br/>
            Available: <strong>${sh.availableCapacity} / ${sh.capacity}</strong>
          </div>
        `);
        layers.evacuation.addLayer(marker);
      });
    }
    trafficSignalsRef.current = simState?.trafficSignals || [];
  }, [simState, visibleLayers]);

  // 3B. Live Traffic Signal Phase Clock & Map Layer
  useEffect(() => {
    if (!isPlaying || !visibleLayers.signals || !(simState?.trafficSignals?.length)) return;
    const timer = window.setInterval(() => {
      setSignalClockMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPlaying, visibleLayers.signals, simState?.trafficSignals?.length]);

  useEffect(() => {
    if (!mapRef.current || !layersRef.current) return;
    const signalLayer = layersRef.current.signals;
    const markers = signalMarkersRef.current;

    if (!visibleLayers.signals || !simState?.trafficSignals?.length) {
      signalLayer.clearLayers();
      markers.clear();
      return;
    }

    const activeIds = new Set(simState.trafficSignals.map((s) => s.id));
    for (const [id, entry] of markers.entries()) {
      if (!activeIds.has(id)) {
        signalLayer.removeLayer(entry.marker);
        markers.delete(id);
      }
    }

    simState.trafficSignals.forEach((sig) => {
      const state = getClientSignalState(sig, signalClockMs);
      const color =
        state.phase === 'GREEN'
          ? '#22C55E'
          : state.phase === 'YELLOW'
          ? '#FACC15'
          : '#EF4444';
      const tooltipHtml = `<strong>🚦 ${sig.name}</strong><br/>Phase: <strong style="color:${color}">${state.phase}</strong> (${state.secondsRemaining}s)<br/>Cycle: ${sig.cycleSeconds}s`;

      const existing = markers.get(sig.id);
      if (!existing) {
        const sigIcon = L.divIcon({
          className: 'custom-traffic-signal-pin',
          html: `<div style="width:12px;height:12px;border-radius:50%;background:${color};border:2px solid #0F172A;box-shadow:0 0 8px ${color};transform:translate(-50%,-50%);"></div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        const marker = L.marker([sig.latitude, sig.longitude], { icon: sigIcon });
        marker.bindTooltip(tooltipHtml, { direction: 'top', offset: [0, -6] });
        signalLayer.addLayer(marker);
        markers.set(sig.id, { marker, lastPhase: state.phase, lastTooltip: tooltipHtml });
      } else {
        if (existing.lastPhase !== state.phase) {
          existing.lastPhase = state.phase;
          existing.marker.setIcon(
            L.divIcon({
              className: 'custom-traffic-signal-pin',
              html: `<div style="width:12px;height:12px;border-radius:50%;background:${color};border:2px solid #0F172A;box-shadow:0 0 8px ${color};transform:translate(-50%,-50%);"></div>`,
              iconSize: [0, 0],
              iconAnchor: [0, 0],
            })
          );
        }
        if (existing.lastTooltip !== tooltipHtml) {
          existing.lastTooltip = tooltipHtml;
          existing.marker.setTooltipContent(tooltipHtml);
        }
      }
    });
  }, [simState?.trafficSignals, visibleLayers.signals, signalClockMs]);

  // 4. Animation Engine: Moves active units along road waypoints scaled to real ETA & red-signal siren holds
  useEffect(() => {
    if (!isPlaying || simulatedUnits.length === 0) return;

    let lastTickMs = Date.now();
    const interval = setInterval(() => {
      const nowMs = Date.now();
      const dtSeconds = Math.min(1.0, Math.max(0.02, (nowMs - lastTickMs) / 1000));
      lastTickMs = nowMs;
      const signals = trafficSignalsRef.current;

      setSimulatedUnits((prevUnits) => {
        if (prevUnits.every((unit) => unit.currentProgress >= 1.0)) {
          return prevUnits;
        }
        return prevUnits.map((unit) => {
          if (unit.currentProgress >= 1.0) {
            return unit;
          }

          const cleared = unit.clearedSignalIds ? [...unit.clearedSignalIds] : [];

          // Check if unit is currently paused at a RED intersection under emergency siren preemption (max 5s real hold)
          if (unit.holdingSignalId) {
            const heldSig = signals.find((s) => s.id === unit.holdingSignalId);
            const sigState = heldSig ? getClientSignalState(heldSig, nowMs) : null;
            const nextHold = (unit.signalHoldSecondsRemaining ?? 0) - dtSeconds * speedMultiplier;
            if (heldSig && sigState?.phase === 'RED' && nextHold > 0) {
              return {
                ...unit,
                holdingAtSignal: heldSig.name,
                signalHoldSecondsRemaining: nextHold,
              };
            }
            cleared.push(unit.holdingSignalId);
          }

          // Advance progress calibrated so 1x speed arrives on scene matching estimatedArrivalMinutes
          const totalDurationSeconds = Math.max(30, (unit.estimatedArrivalMinutes || 1) * 60);
          const stepDelta = (dtSeconds / totalDurationSeconds) * speedMultiplier;
          let nextProgress = unit.currentProgress + stepDelta;
          let nextStatus = unit.status;

          if (nextProgress >= 1.0) {
            nextProgress = 1.0;
            nextStatus = 'ON_SCENE';
          } else {
            nextStatus = 'EN_ROUTE';
          }

          const { lat, lng, bearing } = interpolatePosition(unit.waypoints, nextProgress);

          // Check if unit entered a nearby RED signal along the route (< 65m)
          if (nextProgress < 0.98 && signals.length > 0) {
            for (const sig of signals) {
              if (cleared.includes(sig.id)) continue;
              if (haversineDistanceKm(lat, lng, sig.latitude, sig.longitude) <= 0.065) {
                const sigState = getClientSignalState(sig, nowMs);
                if (sigState.phase === 'RED') {
                  return {
                    ...unit,
                    currentProgress: nextProgress,
                    currentLat: lat,
                    currentLng: lng,
                    bearing,
                    status: 'EN_ROUTE',
                    clearedSignalIds: cleared,
                    holdingSignalId: sig.id,
                    holdingAtSignal: sig.name,
                    signalHoldSecondsRemaining: Math.min(5, sigState.secondsRemaining),
                  };
                }
                cleared.push(sig.id);
                break;
              }
            }
          }

          return {
            ...unit,
            currentProgress: nextProgress,
            currentLat: lat,
            currentLng: lng,
            bearing,
            status: nextStatus,
            clearedSignalIds: cleared,
            holdingSignalId: undefined,
            holdingAtSignal: undefined,
            signalHoldSecondsRemaining: undefined,
          };
        });
      });
    }, 100);

    return () => clearInterval(interval);
  }, [isPlaying, speedMultiplier, simulatedUnits.length]);

  // 4B. Auto-resolve incidents once all dispatched units arrive ON_SCENE and finish rescue/response
  useEffect(() => {
    const timers = autoResolveTimersRef.current;

    if (!isPlaying || !autoCloseEnabled || !simState?.incidents?.length) {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
      return;
    }

    const activeIds = new Set(simState.incidents.map((inc: any) => inc.id));
    for (const [incId, timerId] of timers.entries()) {
      if (!activeIds.has(incId)) {
        window.clearTimeout(timerId);
        timers.delete(incId);
      }
    }

    simState.incidents.forEach((inc: any) => {
      if (resolvingIncidentsRef.current.has(inc.id) || timers.has(inc.id)) {
        return;
      }
      const incUnits = simulatedUnits.filter((u) => u.incidentId === inc.id);
      if (incUnits.length === 0) {
        return;
      }
      const allArrived = incUnits.every((u) => u.currentProgress >= 1.0);
      if (!allArrived) {
        return;
      }

      const rescueDelayMs = Math.max(1000, Math.round(4000 / Math.max(1, speedMultiplier)));
      const timerId = window.setTimeout(() => {
        timers.delete(inc.id);
        void handleResolveIncident(inc.id, {
          auto: true,
          trackingNumber: inc.trackingNumber,
        });
      }, rescueDelayMs);
      timers.set(inc.id, timerId);
    });
  }, [isPlaying, autoCloseEnabled, speedMultiplier, simState, simulatedUnits]);

  useEffect(() => {
    const timers = autoResolveTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  // 5A. Draw static route polylines only when simulation state or route visibility changes
  useEffect(() => {
    if (!mapRef.current || !layersRef.current) return;

    const layers = layersRef.current;
    layers.routes.clearLayers();
    if (visibleLayers.routes) {
      simulatedUnits.forEach((unit) => {
        if (unit.waypoints.length < 2) return;

        const routeColor =
          unit.kind === 'AMBULANCE'
            ? '#EF4444'
            : unit.kind === 'POLICE_UNIT'
            ? '#3B82F6'
            : unit.kind === 'FIRE_TRUCK'
            ? '#F59E0B'
            : '#10B981';

        const latLngs = unit.waypoints.map((w) => [w.lat, w.lng] as [number, number]);
        const polyline = L.polyline(latLngs, {
          color: routeColor,
          weight: 3.5,
          opacity: 0.65,
          dashArray: unit.kind === 'AMBULANCE' ? '4, 6' : undefined,
        });

        layers.routes.addLayer(polyline);

        if (
          unit.kind === 'AMBULANCE' &&
          Number.isFinite(unit.destinationHospitalLat) &&
          Number.isFinite(unit.destinationHospitalLng) &&
          unit.destinationName
        ) {
          const hospitalCorridor = L.polyline(
            [
              [unit.incidentLat, unit.incidentLng],
              [unit.destinationHospitalLat as number, unit.destinationHospitalLng as number],
            ],
            {
              color: '#06B6D4',
              weight: 2.5,
              opacity: 0.55,
              dashArray: '6, 8',
            }
          );
          hospitalCorridor.bindTooltip(`🏥 Receiving Corridor → ${unit.destinationName}`);
          layers.routes.addLayer(hospitalCorridor);
        }
      });
    }
  }, [simState, visibleLayers.routes, simulatedUnits.length]);

  // 5B. Update Animated Vehicle Markers on Leaflet Map (in-place updates avoid 10Hz DOM rebuilds)
  useEffect(() => {
    if (!mapRef.current || !layersRef.current) return;

    const unitLayer = layersRef.current.units;
    const markers = unitMarkersRef.current;

    if (!visibleLayers.units) {
      unitLayer.clearLayers();
      markers.clear();
      return;
    }

    const activeUnitKeys = new Set(simulatedUnits.map((u) => `${u.incidentId}:${u.id}`));
    for (const [key, entry] of markers.entries()) {
      if (!activeUnitKeys.has(key)) {
        unitLayer.removeLayer(entry.marker);
        markers.delete(key);
      }
    }

    simulatedUnits.forEach((unit) => {
      const unitKey = `${unit.incidentId}:${unit.id}`;
      const iconSymbol =
        unit.kind === 'AMBULANCE'
          ? '🚑'
          : unit.kind === 'POLICE_UNIT'
          ? '🚓'
          : unit.kind === 'FIRE_TRUCK'
          ? '🚒'
          : '🛡️';

      const unitBg =
        unit.kind === 'AMBULANCE'
          ? '#EF4444'
          : unit.kind === 'POLICE_UNIT'
          ? '#2563EB'
          : unit.kind === 'FIRE_TRUCK'
          ? '#DC2626'
          : '#059669';

      const roundedBearing = Math.round(unit.bearing / 8) * 8;
      const iconKey = `${unit.kind}:${roundedBearing}:${unit.holdingAtSignal ? 'HOLD' : 'MOVE'}`;
      const etaText =
        unit.currentProgress >= 1.0
          ? 'Arrived on scene'
          : `${formatRemainingEta(unit, speedMultiplier)} (${speedMultiplier}x · Est. ${unit.estimatedArrivalMinutes}m @ 1x)`;
      const signalHoldLine = unit.holdingAtSignal
        ? `<br/><span style="color:#FACC15;">🚦 Siren Hold: ${unit.holdingAtSignal}</span>`
        : '';
      const destHospitalLine = unit.destinationName
        ? `<br/><span style="color:#67E8F9;">🏥 → ${unit.destinationName}</span>`
        : '';
      const tooltipHtml = `<strong>${unit.callSign}</strong> (${unit.kind})<br/>Status: <strong>${unit.status}</strong> · ${Math.round(unit.currentProgress * 100)}%<br/>ETA: <strong>${etaText}</strong>${destHospitalLine}${signalHoldLine}<br/>Heading: ${unit.bearing.toFixed(0)}°`;

      const createVehicleIcon = () =>
        L.divIcon({
          className: 'custom-vehicle-marker',
          html: `
            <div style="
              transform: rotate(${roundedBearing}deg);
              transition: transform 0.2s ease;
              width: 32px;
              height: 32px;
              display: flex;
              align-items: center;
              justify-content: center;
            ">
              <div style="
                background: ${unitBg};
                width: 28px;
                height: 28px;
                border-radius: 50%;
                border: 2px solid ${unit.holdingAtSignal ? '#FACC15' : '#FFFFFF'};
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 14px;
                box-shadow: 0 4px 10px rgba(0,0,0,0.5);
              ">
                ${iconSymbol}
              </div>
            </div>
          `,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        });

      const existing = markers.get(unitKey);
      if (!existing) {
        const marker = L.marker([unit.currentLat, unit.currentLng], { icon: createVehicleIcon() });
        marker.bindTooltip(tooltipHtml, { direction: 'top', offset: [0, -12] });
        unitLayer.addLayer(marker);
        markers.set(unitKey, { marker, lastIconKey: iconKey, lastTooltip: tooltipHtml });
      } else {
        existing.marker.setLatLng([unit.currentLat, unit.currentLng]);
        if (existing.lastIconKey !== iconKey) {
          existing.lastIconKey = iconKey;
          existing.marker.setIcon(createVehicleIcon());
        }
        if (existing.lastTooltip !== tooltipHtml) {
          existing.lastTooltip = tooltipHtml;
          existing.marker.setTooltipContent(tooltipHtml);
        }
      }
    });
  }, [simulatedUnits, visibleLayers.units, speedMultiplier]);

  // Trigger test crisis on demand (uses citizen device GPS when available & toggled on)
  const handleTriggerScenario = async (scenario: string) => {
    try {
      setLoading(true);
      const payload: Record<string, any> = { scenario };
      const isUserInsideRegion =
        userLocation &&
        isCoordinateInCoverageArea(userLocation.latitude, userLocation.longitude, { mode: 'PMC_PCMC' });
      if (deployAtMyLocation && isUserInsideRegion && userLocation) {
        payload.location = {
          latitude: userLocation.latitude,
          longitude: userLocation.longitude,
          address: `Citizen Device Location (${userLocation.latitude.toFixed(4)}, ${userLocation.longitude.toFixed(4)})`,
        };
      }
      const res = await fetch(buildApiUrl('/api/simulation/trigger-mission'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const created = await res.json().catch(() => null);
      if (created?.incident?.location?.latitude && mapRef.current) {
        mapRef.current.flyTo([created.incident.location.latitude, created.incident.location.longitude], 13, { duration: 0.8 });
      }
      await fetchSimulationState();
    } catch (err: any) {
      setBackendError(`Failed to deploy scenario (${err?.message || 'network error'}).`);
    } finally {
      setLoading(false);
    }
  };

  // Reset simulation
  const handleResetSimulation = async () => {
    try {
      setLoading(true);
      const res = await fetch(buildApiUrl('/api/simulation/reset'), { method: 'POST' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      setSimulatedUnits([]);
      setSelectedIncident(null);
      await fetchSimulationState();
    } catch (err: any) {
      setBackendError(`Failed to reset simulation (${err?.message || 'network error'}).`);
    } finally {
      setLoading(false);
    }
  };

  // Resolve a single active incident and free its assigned fleet
  const handleResolveIncident = async (
    incidentId: string,
    options?: { auto?: boolean; trackingNumber?: string }
  ) => {
    if (resolvingIncidentsRef.current.has(incidentId)) return;
    resolvingIncidentsRef.current.add(incidentId);
    const pendingTimer = autoResolveTimersRef.current.get(incidentId);
    if (pendingTimer !== undefined) {
      window.clearTimeout(pendingTimer);
      autoResolveTimersRef.current.delete(incidentId);
    }

    try {
      if (!options?.auto) setLoading(true);
      const res = await fetch(buildApiUrl(`/api/incidents/${incidentId}/resolve`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operator: options?.auto ? 'simulation-auto-responder' : 'simulation-operator',
        }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const label = options?.trackingNumber || incidentId;
      setResolutionBanner(
        options?.auto
          ? `Rescue & response complete — closed ${label} and released dispatched units.`
          : `Closed ${label} and released assigned units.`
      );
      window.setTimeout(() => {
        setResolutionBanner((prev) => (prev && prev.includes(label) ? null : prev));
      }, 5000);
      setSelectedIncident((prev: any) => (prev?.id === incidentId ? null : prev));
      await fetchSimulationState();
    } catch (err: any) {
      setBackendError(`Failed to resolve incident (${err?.message || 'network error'}).`);
    } finally {
      resolvingIncidentsRef.current.delete(incidentId);
      setLoading(false);
    }
  };

  // Fit map view cleanly over all Pune + NDRF facilities
  const handleFitFacilities = () => {
    if (!mapRef.current || !simState) return;
    const pts: [number, number][] = [];
    simState.hospitals?.forEach((h) => pts.push([h.location.latitude, h.location.longitude]));
    simState.policeStations?.forEach((p) => pts.push([p.location.latitude, p.location.longitude]));
    simState.fireStations?.forEach((f) => pts.push([f.location.latitude, f.location.longitude]));
    simState.disasterTeams?.forEach((d) => {
      if (d.baseLocation) pts.push([d.baseLocation.latitude, d.baseLocation.longitude]);
    });
    simState.shelters?.forEach((s) => pts.push([s.location.latitude, s.location.longitude]));
    if (pts.length >= 2) {
      mapRef.current.fitBounds(pts, { padding: [45, 45] });
    }
  };

  return (
    <div className="relative w-full h-[calc(100vh-140px)] rounded-2xl overflow-hidden border border-slate-800 shadow-2xl flex flex-col">
      {/* 1. TOP FLOATING CONTROL BAR */}
      <div className="absolute top-4 left-4 right-4 z-[1000] flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 backdrop-blur-md border border-slate-800 p-3 rounded-2xl shadow-xl">
        {/* Play / Pause / Speed Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className={`p-2.5 rounded-xl text-white font-semibold transition flex items-center gap-2 ${
              isPlaying ? 'bg-amber-600 hover:bg-amber-500' : 'bg-emerald-600 hover:bg-emerald-500'
            }`}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span className="text-xs">{isPlaying ? 'Pause Simulation' : 'Resume'}</span>
          </button>

          <div className="flex items-center bg-slate-800 rounded-xl p-1 border border-slate-700" title="1x matches real estimated arrival time; 2x/5x accelerate simulation">
            {[1, 2, 5].map((multiplier) => (
              <button
                key={multiplier}
                onClick={() => setSpeedMultiplier(multiplier)}
                className={`px-2.5 py-1 text-xs font-bold rounded-lg transition ${
                  speedMultiplier === multiplier ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {multiplier}x
              </button>
            ))}
          </div>

          <button
            onClick={handleResetSimulation}
            className="p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl border border-slate-700 transition"
            title="Reset Fleet & Missions"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              setLoading(true);
              void fetchSimulationState();
            }}
            className="p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl border border-slate-700 transition"
            title="Refresh Simulation State"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-emerald-400' : ''}`} />
          </button>

          <button
            onClick={() => setAutoCloseEnabled((prev) => !prev)}
            className={`px-2.5 py-2 rounded-xl border text-[11px] font-semibold transition flex items-center gap-1.5 ${
              autoCloseEnabled
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
            title="Automatically close incidents after dispatched units complete rescue/response on scene"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Auto-Close {autoCloseEnabled ? 'ON' : 'OFF'}</span>
          </button>

          {userLocation &&
            isCoordinateInCoverageArea(userLocation.latitude, userLocation.longitude, {
              mode: 'PMC_PCMC',
            }) && (
            <>
              <button
                onClick={() => mapRef.current?.flyTo([userLocation.latitude, userLocation.longitude], 14, { duration: 0.8 })}
                className="px-2.5 py-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 text-cyan-300 text-[11px] font-semibold transition flex items-center gap-1 hover:bg-cyan-500/25"
                title="Center map on your device GPS location"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>My GPS</span>
              </button>
              <button
                onClick={() => setDeployAtMyLocation((prev) => !prev)}
                className={`px-2.5 py-2 rounded-xl border text-[11px] font-semibold transition ${
                  deployAtMyLocation
                    ? 'bg-blue-500/15 border-blue-500/40 text-blue-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
                title="Deploy test scenarios near your current GPS coordinates"
              >
                {deployAtMyLocation ? 'Deploy: Near Me' : 'Deploy: City Preset'}
              </button>
            </>
          )}

          {loading && (
            <div className="flex items-center gap-1.5 px-2 text-xs text-emerald-400 font-mono">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>SYNCING</span>
            </div>
          )}
        </div>

        {/* Quick Crisis Scenarios */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400 font-medium hidden sm:inline">Deploy Scenario:</span>
          <button
            onClick={() => handleTriggerScenario('COLLAPSE')}
            className="px-3 py-1.5 bg-red-600/20 hover:bg-red-600/30 text-red-400 border border-red-500/30 text-xs font-bold rounded-lg transition flex items-center gap-1.5"
          >
            <Zap className="w-3.5 h-3.5" />
            Structural Collapse (Sev 5)
          </button>
          <button
            onClick={() => handleTriggerScenario('FIRE')}
            className="px-3 py-1.5 bg-orange-600/20 hover:bg-orange-600/30 text-orange-400 border border-orange-500/30 text-xs font-bold rounded-lg transition flex items-center gap-1.5"
          >
            <Flame className="w-3.5 h-3.5" />
            3-Alarm Fire (Sev 4)
          </button>
          <button
            onClick={() => handleTriggerScenario('TRAFFIC')}
            className="px-3 py-1.5 bg-amber-600/20 hover:bg-amber-600/30 text-amber-400 border border-amber-500/30 text-xs font-bold rounded-lg transition flex items-center gap-1.5"
          >
            <Car className="w-3.5 h-3.5" />
            Pileup (Sev 3)
          </button>
        </div>

        {/* Layer Visibility Toggles */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            onClick={() => setVisibleLayers((p) => ({ ...p, routes: !p.routes }))}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
              visibleLayers.routes ? 'bg-slate-800 border-amber-500/50 text-amber-300' : 'bg-slate-900 border-slate-800 text-slate-500'
            }`}
          >
            Routes
          </button>
          <button
            onClick={() => setVisibleLayers((p) => ({ ...p, units: !p.units }))}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
              visibleLayers.units ? 'bg-slate-800 border-blue-500/50 text-blue-300' : 'bg-slate-900 border-slate-800 text-slate-500'
            }`}
          >
            Units ({simulatedUnits.length})
          </button>
          <button
            onClick={() => setVisibleLayers((p) => ({ ...p, hospitals: !p.hospitals }))}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap ${
              visibleLayers.hospitals ? 'bg-slate-800 border-cyan-500/50 text-cyan-300' : 'bg-slate-900 border-slate-800 text-slate-500'
            }`}
          >
            Hospitals
          </button>
          <button
            onClick={() => setVisibleLayers((p) => ({ ...p, police: !p.police }))}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap ${
              visibleLayers.police ? 'bg-slate-800 border-indigo-500/50 text-indigo-300' : 'bg-slate-900 border-slate-800 text-slate-500'
            }`}
          >
            Police
          </button>
          <button
            onClick={() => setVisibleLayers((p) => ({ ...p, fire: !p.fire }))}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap ${
              visibleLayers.fire ? 'bg-slate-800 border-red-500/50 text-red-300' : 'bg-slate-900 border-slate-800 text-slate-500'
            }`}
          >
            Fire
          </button>
          <button
            onClick={() => setVisibleLayers((p) => ({ ...p, disaster: !p.disaster }))}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap ${
              visibleLayers.disaster ? 'bg-slate-800 border-emerald-500/50 text-emerald-300' : 'bg-slate-900 border-slate-800 text-slate-500'
            }`}
          >
            Disaster
          </button>
          <button
            onClick={() => setVisibleLayers((p) => ({ ...p, evacuation: !p.evacuation }))}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap ${
              visibleLayers.evacuation ? 'bg-slate-800 border-amber-500/50 text-amber-300' : 'bg-slate-900 border-slate-800 text-slate-500'
            }`}
          >
            Shelters
          </button>
          <button
            onClick={() => setVisibleLayers((p) => ({ ...p, signals: !p.signals }))}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap ${
              visibleLayers.signals ? 'bg-slate-800 border-emerald-500/50 text-emerald-300' : 'bg-slate-900 border-slate-800 text-slate-500'
            }`}
            title="Show live Pune OSM traffic signals & intersection signal cycles"
          >
            Signals ({simState?.trafficSignals?.length ?? 0})
          </button>
          <button
            onClick={handleFitFacilities}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border bg-slate-800 border-slate-700 text-slate-300 hover:text-white transition whitespace-nowrap"
            title="Fit all facilities including Sudumbare NDRF"
          >
            Fit All
          </button>
        </div>
      </div>

      {/* 2. LEAFLET MAP CONTAINER */}
      <div ref={mapContainerRef} className="w-full h-full z-0 bg-slate-950" />

      {backendError && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 z-[1000] max-w-xl bg-amber-950/95 border border-amber-500/50 text-amber-200 px-4 py-2.5 rounded-xl shadow-xl text-xs flex items-center gap-2">
          <span>⚠️</span>
          <span>{backendError}</span>
        </div>
      )}

      {/* 3. 5-AGENT LIVE HEALTH HUD (Bottom Left Floating) */}
      <div className="absolute bottom-6 left-6 z-[1000] bg-slate-900/90 backdrop-blur-md border border-slate-800 p-3.5 rounded-2xl shadow-xl w-72 space-y-2.5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400 animate-pulse" />
            <span className="text-xs font-bold text-white uppercase tracking-wider">5-Agent Cluster HUD</span>
          </div>
          <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${backendError ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'}`}>
            {backendError ? 'OFFLINE' : 'SYNCED'}
          </span>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-purple-500"></span> Master Coordinator
            </span>
            <span className="text-[11px] font-mono text-purple-400">PMC + PCMC</span>
          </div>
          <div className="flex items-center justify-between text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-blue-500"></span> Hospital Agent
            </span>
            <span className="text-[11px] font-mono text-blue-400">{simState?.hospitals?.length ?? 0} HOSPITALS</span>
          </div>
          <div className="flex items-center justify-between text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-indigo-500"></span> Police Agent
            </span>
            <span className="text-[11px] font-mono text-indigo-400">{simState?.policeStations?.length ?? 0} STATIONS</span>
          </div>
          <div className="flex items-center justify-between text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-red-500"></span> Fire Agent
            </span>
            <span className="text-[11px] font-mono text-red-400">{simState?.fireStations?.length ?? 0} STATIONS</span>
          </div>
          <div className="flex items-center justify-between text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500"></span> Disaster Agent
            </span>
            <span className="text-[11px] font-mono text-amber-400">{simState?.disasterTeams?.length ?? 0} BATTALIONS</span>
          </div>
          {simState?.trafficProfile && (
            <div className="pt-1.5 mt-1.5 border-t border-slate-800/80 flex items-center justify-between text-slate-300" title={simState.trafficProfile.description}>
              <span className="flex items-center gap-1.5 text-[11px]">
                <span>🚦</span> Traffic ({simState.trafficProfile.istTimeLabel})
              </span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                  simState.trafficProfile.level === 'HEAVY'
                    ? 'bg-red-500/20 text-red-400'
                    : simState.trafficProfile.level === 'MODERATE'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-emerald-500/20 text-emerald-400'
                }`}
              >
                {simState.trafficProfile.level} ({simState.trafficProfile.emergencyFactor.toFixed(2)}x)
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 4. ALLOCATION TIMELINE DRAWER (Bottom Right Floating) */}
      <div className="absolute bottom-6 right-6 z-[1000] w-80 bg-slate-900/90 backdrop-blur-md border border-slate-800 rounded-2xl shadow-xl overflow-hidden transition-all">
        <div
          onClick={() => setIsTimelineOpen(!isTimelineOpen)}
          className="p-3 bg-slate-800/60 border-b border-slate-800 flex items-center justify-between cursor-pointer"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
            <Clock className="w-4 h-4 text-amber-400" />
            <span>Allocation Event Log ({simState?.recentLogs.length || 0})</span>
          </div>
          <span className="text-xs text-slate-400">{isTimelineOpen ? '▼' : '▲'}</span>
        </div>

        {isTimelineOpen && (
          <div className="max-h-56 overflow-y-auto p-3 space-y-2">
            {(!simState?.recentLogs || simState.recentLogs.length === 0) ? (
              <p className="text-xs text-slate-500 text-center py-4">Awaiting live dispatch events...</p>
            ) : (
              simState.recentLogs.map((log: any) => (
                <div key={log.id} className="text-xs p-2 rounded-lg bg-slate-950/60 border border-slate-800/80">
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span className="font-bold text-amber-400">{log.agentRole}</span>
                    <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
                  </div>
                  <p className="text-slate-200 font-medium mt-0.5">{log.summary}</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* 1B. AUTO-CLOSE RESOLUTION BANNER */}
      {resolutionBanner && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-[1001] bg-emerald-950/95 border border-emerald-500/50 text-emerald-200 px-4 py-2 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2 backdrop-blur-md">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{resolutionBanner}</span>
        </div>
      )}

      {/* 5. INCIDENT DETAILS DRAWER (Slide-out when an incident marker is clicked) */}
      {selectedIncident && (
        <div className="absolute top-20 right-6 z-[1001] w-96 bg-slate-900 border border-slate-700/80 rounded-2xl p-5 shadow-2xl space-y-4 max-h-[calc(100vh-220px)] overflow-y-auto">
          <div className="flex items-start justify-between border-b border-slate-800 pb-3">
            <div>
              <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-red-500/20 text-red-400 border border-red-500/30">
                {selectedIncident.trackingNumber}
              </span>
              <h3 className="text-base font-bold text-white mt-1">{selectedIncident.title}</h3>
              <p className="text-xs text-slate-400">{selectedIncident.type}</p>
            </div>
            <button
              onClick={() => setSelectedIncident(null)}
              className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between p-2 bg-slate-950/60 rounded-lg">
              <span className="text-slate-400">Severity Rating</span>
              <span className="font-bold text-red-400">Severity {selectedIncident.severity} / 5</span>
            </div>
            <div className="flex justify-between p-2 bg-slate-950/60 rounded-lg">
              <span className="text-slate-400">Confidence Score</span>
              <span className="font-bold text-emerald-400">{selectedIncident.confidenceScore}% (Verified)</span>
            </div>
            <div className="p-2 bg-slate-950/60 rounded-lg">
              <span className="text-slate-400 block mb-0.5">Location</span>
              <span className="text-slate-200 font-medium">
                {selectedIncident.location.address || `${selectedIncident.location.latitude}, ${selectedIncident.location.longitude}`}
              </span>
            </div>
          </div>

          {/* Responding fleet to this incident */}
          <div>
            <span className="text-xs font-bold text-slate-300 uppercase tracking-wider block mb-2">
              Responding Fleet & Waypoints
            </span>
            <div className="space-y-1.5">
              {simulatedUnits.filter((u) => u.incidentId === selectedIncident.id).length === 0 ? (
                <p className="text-xs text-slate-500">Fleet allocation initializing...</p>
              ) : (
                simulatedUnits
                  .filter((u) => u.incidentId === selectedIncident.id)
                  .map((unit) => (
                    <div
                      key={unit.id}
                      className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-xl flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-base">
                          {unit.kind === 'AMBULANCE'
                            ? '🚑'
                            : unit.kind === 'POLICE_UNIT'
                            ? '🚓'
                            : unit.kind === 'FIRE_TRUCK'
                            ? '🚒'
                            : '🛡️'}
                        </span>
                        <div>
                          <div className="font-bold text-slate-200">{unit.callSign}</div>
                          <div className="text-[10px] text-slate-400">
                            {unit.kind} · {unit.waypoints.length > 3 ? 'OSRM Road' : 'Direct'} · {unit.distanceKm.toFixed(1)} km · Est {unit.estimatedArrivalMinutes}m
                          </div>
                          {unit.destinationName && (
                            <div className="text-[10px] text-cyan-400">
                              🏥 Receiving: {unit.destinationName}
                            </div>
                          )}
                          {unit.holdingAtSignal && (
                            <div className="text-[10px] text-amber-400 font-semibold">
                              🚦 Siren Hold: {unit.holdingAtSignal}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-amber-400">
                          {Math.round(unit.currentProgress * 100)}%
                        </span>
                        <div className="text-[10px] text-slate-400">
                          {unit.currentProgress >= 1.0
                            ? 'ON_SCENE'
                            : `${unit.status} · ${formatRemainingEta(unit, speedMultiplier)}`}
                        </div>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800 flex gap-2">
            <button
              onClick={() => {
                if (mapRef.current) {
                  mapRef.current.flyTo([selectedIncident.location.latitude, selectedIncident.location.longitude], 15);
                }
              }}
              className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5"
            >
              <Crosshair className="w-3.5 h-3.5 text-blue-400" />
              Focus
            </button>
            <button
              onClick={() => handleResolveIncident(selectedIncident.id)}
              className="flex-1 py-2 bg-emerald-600/80 hover:bg-emerald-600 text-white text-xs font-semibold rounded-xl transition"
            >
              Resolve
            </button>
            <button
              onClick={() => setSelectedIncident(null)}
              className="px-3.5 py-2 bg-red-600/80 hover:bg-red-600 text-white text-xs font-semibold rounded-xl transition"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
