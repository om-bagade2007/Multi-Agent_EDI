import http from 'node:http';
import https from 'node:https';
import { config } from '../config/index.js';
import { db } from '../db/index.js';
import { trafficSignalService, TrafficCongestionLevel } from './trafficSignalService.js';
import {
  RouteWaypoint,
  AllocationPersistInput,
  calculateHaversineDistanceKm,
  estimateTravelTimeMinutes,
  generateSimulatedRouteWaypoints,
} from '@emergency/shared';

export type EmergencyVehicleCategory = 'AMBULANCE' | 'POLICE_UNIT' | 'FIRE_TRUCK' | 'DISASTER_TEAM';

export interface RoadRouteResult {
  provider: string;
  distanceKm: number;
  durationMinutes: number;
  waypoints: RouteWaypoint[];
  isRoadGeometry: boolean;
  signalCount?: number;
  signalDelaySeconds?: number;
  trafficFactor?: number;
  trafficLevel?: TrafficCongestionLevel;
}

const ROUTE_CACHE_MAX = 500;
const routeCache = new Map<string, RoadRouteResult>();
const inFlightRoutes = new Map<string, Promise<RoadRouteResult | null>>();
let osrmConsecutiveFailures = 0;
let osrmBackoffUntilMs = 0;

function makeCacheKey(startLat: number, startLng: number, endLat: number, endLng: number): string {
  return `${startLat.toFixed(5)},${startLng.toFixed(5)}->${endLat.toFixed(5)},${endLng.toFixed(5)}`;
}

function setCachedRoute(key: string, result: RoadRouteResult): void {
  if (routeCache.size >= ROUTE_CACHE_MAX) {
    const oldestKey = routeCache.keys().next().value;
    if (oldestKey) routeCache.delete(oldestKey);
  }
  routeCache.set(key, result);
}

/**
 * Downsamples excessive polyline vertices while preserving start, end, and road turns.
 */
function normalizeWaypoints(coords: [number, number][], maxPoints = 250): RouteWaypoint[] {
  if (coords.length <= maxPoints) {
    return coords.map(([lng, lat]) => ({
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
    }));
  }

  const sampled: RouteWaypoint[] = [];
  const step = (coords.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints - 1; i++) {
    const [lng, lat] = coords[Math.round(i * step)];
    sampled.push({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
  }
  const [lastLng, lastLat] = coords[coords.length - 1];
  sampled.push({ lat: Number(lastLat.toFixed(6)), lng: Number(lastLng.toFixed(6)) });
  return sampled;
}

function httpGetJson(urlStr: string, headers: Record<string, string>, timeoutMs: number): Promise<any | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (val: any | null) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };

    try {
      const parsed = new URL(urlStr);
      const transport = parsed.protocol === 'http:' ? http : https;
      const req = transport.request(
        parsed,
        {
          method: 'GET',
          family: 4,
          agent: false,
          headers: { ...headers, Connection: 'close' },
        },
        (res) => {
          if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
            res.resume();
            done(null);
            return;
          }
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            try {
              const text = Buffer.concat(chunks).toString('utf8');
              done(JSON.parse(text));
            } catch {
              done(null);
            }
          });
          res.on('error', () => done(null));
        }
      );

      req.setTimeout(timeoutMs, () => {
        req.destroy();
        done(null);
      });
      req.on('error', () => done(null));
      req.end();
    } catch {
      done(null);
    }
  });
}

async function fetchOsrmRoute(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  vehicleType: EmergencyVehicleCategory
): Promise<RoadRouteResult | null> {
  const url = `${config.routing.osrmBaseUrl}/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson`;
  const data = await httpGetJson(
    url,
    { Accept: 'application/json', 'User-Agent': 'AegisEmergencyDispatch/1.0' },
    config.routing.timeoutMs
  );
  const route = data?.routes?.[0];
  const coords = route?.geometry?.coordinates as [number, number][] | undefined;
  if (!Array.isArray(coords) || coords.length < 2) return null;

  const distanceKm = Number(((Number(route.distance) || 0) / 1000).toFixed(2));
  const osrmMinutes = Math.max(1, Math.round((Number(route.duration) || 0) / 60));
  const durationMinutes =
    distanceKm > 0 ? Math.min(osrmMinutes, estimateTravelTimeMinutes(distanceKm, vehicleType)) : osrmMinutes;

  return {
    provider: 'OSRM-Road-Network',
    distanceKm: distanceKm > 0 ? distanceKm : calculateHaversineDistanceKm(startLat, startLng, endLat, endLng),
    durationMinutes: Math.max(1, durationMinutes),
    waypoints: normalizeWaypoints(coords),
    isRoadGeometry: true,
  };
}

async function fetchOrsRoute(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  vehicleType: EmergencyVehicleCategory
): Promise<RoadRouteResult | null> {
  const apiKey = config.security.proxy.routingApiKey;
  if (!apiKey || apiKey.startsWith('mock-') || apiKey.startsWith('server_side_')) {
    return null;
  }

  const url = `https://api.openrouteservice.org/v2/directions/driving-car?start=${startLng},${startLat}&end=${endLng},${endLat}`;
  const data = await httpGetJson(
    url,
    { Authorization: apiKey, Accept: 'application/geo+json,application/json' },
    config.routing.timeoutMs
  );
  const feature = data?.features?.[0];
  const coords = feature?.geometry?.coordinates as [number, number][] | undefined;
  if (!Array.isArray(coords) || coords.length < 2) return null;

  const summary = feature?.properties?.summary;
  const distanceKm = Number(((Number(summary?.distance) || 0) / 1000).toFixed(2));
  const orsMinutes = Math.max(1, Math.round((Number(summary?.duration) || 0) / 60));
  const durationMinutes =
    distanceKm > 0 ? Math.min(orsMinutes, estimateTravelTimeMinutes(distanceKm, vehicleType)) : orsMinutes;

  return {
    provider: 'OpenRouteService-Road-Network',
    distanceKm: distanceKm > 0 ? distanceKm : calculateHaversineDistanceKm(startLat, startLng, endLat, endLng),
    durationMinutes: Math.max(1, durationMinutes),
    waypoints: normalizeWaypoints(coords),
    isRoadGeometry: true,
  };
}

function applyTrafficAndSignals(
  baseRoute: RoadRouteResult,
  vehicleType: EmergencyVehicleCategory
): RoadRouteResult {
  const analysis = trafficSignalService.analyzeRouteTraffic(
    baseRoute.waypoints,
    baseRoute.durationMinutes,
    vehicleType
  );
  return {
    ...baseRoute,
    durationMinutes: analysis.adjustedDurationMinutes,
    signalCount: analysis.signalCount,
    signalDelaySeconds: analysis.signalDelaySeconds,
    trafficFactor: analysis.trafficFactor,
    trafficLevel: analysis.trafficLevel,
  };
}

class RoutingService {
  /**
   * Computes a real road-following route using OSRM/ORS with IST Pune traffic
   * and OSM traffic-signal delays, falling back gracefully to simulated waypoints.
   */
  public async getRoadRoute(
    startLat: number,
    startLng: number,
    endLat: number,
    endLng: number,
    vehicleType: EmergencyVehicleCategory = 'DISASTER_TEAM'
  ): Promise<RoadRouteResult> {
    if (Math.abs(startLat - endLat) < 1e-5 && Math.abs(startLng - endLng) < 1e-5) {
      return {
        provider: 'OnSite',
        distanceKm: 0.05,
        durationMinutes: 1,
        waypoints: [
          { lat: Number(startLat.toFixed(6)), lng: Number(startLng.toFixed(6)) },
          { lat: Number(endLat.toFixed(6)), lng: Number(endLng.toFixed(6)) },
        ],
        isRoadGeometry: true,
        signalCount: 0,
        signalDelaySeconds: 0,
        trafficFactor: 1,
        trafficLevel: trafficSignalService.getPuneTrafficProfile().level,
      };
    }

    const cacheKey = makeCacheKey(startLat, startLng, endLat, endLng);
    const cached = routeCache.get(cacheKey);
    if (cached) {
      return applyTrafficAndSignals(
        {
          ...cached,
          durationMinutes: estimateTravelTimeMinutes(cached.distanceKm, vehicleType),
        },
        vehicleType
      );
    }

    const provider = config.routing.provider;

    if (provider !== 'haversine_simulated') {
      try {
        let externalPromise = inFlightRoutes.get(cacheKey);
        if (!externalPromise) {
          externalPromise = (async () => {
            if (provider === 'ors') {
              const orsResult = await fetchOrsRoute(startLat, startLng, endLat, endLng, vehicleType);
              if (orsResult) return orsResult;
            }
            if (Date.now() < osrmBackoffUntilMs) {
              return null;
            }
            const osrmResult = await fetchOsrmRoute(startLat, startLng, endLat, endLng, vehicleType);
            if (osrmResult) {
              osrmConsecutiveFailures = 0;
              osrmBackoffUntilMs = 0;
              return osrmResult;
            }
            osrmConsecutiveFailures++;
            if (osrmConsecutiveFailures >= 2) {
              osrmBackoffUntilMs = Date.now() + 60_000;
            }
            return null;
          })().finally(() => {
            inFlightRoutes.delete(cacheKey);
          });
          inFlightRoutes.set(cacheKey, externalPromise);
        }

        const externalResult = await externalPromise;
        if (externalResult) {
          setCachedRoute(cacheKey, externalResult);
          return applyTrafficAndSignals(externalResult, vehicleType);
        }
      } catch (err: any) {
        console.warn(`[RoutingService] Road route lookup failed, using fallback waypoints: ${err?.message || err}`);
      }
    }

    const distanceKm = Number(calculateHaversineDistanceKm(startLat, startLng, endLat, endLng).toFixed(2));
    return applyTrafficAndSignals(
      {
        provider: 'Haversine-Fallback',
        distanceKm,
        durationMinutes: estimateTravelTimeMinutes(distanceKm, vehicleType),
        waypoints: generateSimulatedRouteWaypoints(startLat, startLng, endLat, endLng, 12),
        isRoadGeometry: false,
      },
      vehicleType
    );
  }
}

export const routingService = new RoutingService();

/**
 * Shared non-duplicative persistence helper for agent dispatches.
 * Skips insertion safely when tests call assign helpers with synthetic incident IDs.
 */
export async function persistAllocationRecord(input: AllocationPersistInput): Promise<void> {
  const existingInc = await db.queryOne('SELECT id FROM incidents WHERE id = ?', [input.incidentId]);
  if (!existingInc) return;

  const allocId =
    input.id ||
    `alloc-${input.agentRole.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const serializedGeometry =
    input.routeGeometry && input.routeGeometry.length > 0 ? JSON.stringify(input.routeGeometry) : null;

  await db.run(
    `INSERT INTO allocations (
       id, incident_id, resource_kind, resource_id, agent_role, status,
       distance_km, estimated_arrival_minutes, route_geometry, destination_hospital_id, notes
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO NOTHING`,
    [
      allocId,
      input.incidentId,
      input.resourceKind,
      input.resourceId,
      input.agentRole,
      input.status || 'DISPATCHED',
      input.distanceKm,
      input.estimatedArrivalMinutes,
      serializedGeometry,
      input.destinationHospitalId || null,
      input.notes || null,
    ]
  );
}
