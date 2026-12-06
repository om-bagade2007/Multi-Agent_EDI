import https from 'node:https';
import { calculateHaversineDistanceKm, isCoordinateInCoverageArea, RouteWaypoint } from '@emergency/shared';

export type SignalPhase = 'GREEN' | 'YELLOW' | 'RED';
export type TrafficCongestionLevel = 'CLEAR' | 'LIGHT' | 'MODERATE' | 'HEAVY';

export interface TrafficSignalNode {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  cycleSeconds: number;
  greenSeconds: number;
  yellowSeconds: number;
  phaseOffsetSeconds: number;
  source: 'OSM_CURATED' | 'OSM_OVERPASS';
}

export interface PuneTrafficProfile {
  istTimeLabel: string;
  level: TrafficCongestionLevel;
  civilianFactor: number;
  emergencyFactor: number;
  description: string;
}

export interface RouteTrafficAnalysis {
  baseDurationMinutes: number;
  adjustedDurationMinutes: number;
  signalCount: number;
  signalDelaySeconds: number;
  trafficFactor: number;
  civilianTrafficFactor: number;
  trafficLevel: TrafficCongestionLevel;
  matchedSignalIds: string[];
}

const CURATED_PUNE_SIGNALS: TrafficSignalNode[] = [
  // South Pune: Katraj, Bibwewadi, Kondhwa, Dhankawadi, Swargate
  { id: 'sig-katraj-chowk', name: 'Katraj Chowk Signal', latitude: 18.4486, longitude: 73.8586, cycleSeconds: 95, greenSeconds: 38, yellowSeconds: 4, phaseOffsetSeconds: 0, source: 'OSM_CURATED' },
  { id: 'sig-bharati-gate', name: 'Bharati Vidyapeeth Signal', latitude: 18.4575, longitude: 73.8576, cycleSeconds: 80, greenSeconds: 36, yellowSeconds: 4, phaseOffsetSeconds: 18, source: 'OSM_CURATED' },
  { id: 'sig-balajinagar', name: 'Balajinagar KK Market Signal', latitude: 18.4648, longitude: 73.8572, cycleSeconds: 75, greenSeconds: 34, yellowSeconds: 4, phaseOffsetSeconds: 34, source: 'OSM_CURATED' },
  { id: 'sig-bibwewadi-chowk', name: 'Bibwewadi Gangadham Signal', latitude: 18.4744, longitude: 73.8648, cycleSeconds: 85, greenSeconds: 36, yellowSeconds: 4, phaseOffsetSeconds: 12, source: 'OSM_CURATED' },
  { id: 'sig-kondhwa-khadi', name: 'Kondhwa Khadi Machine Chowk', latitude: 18.4508, longitude: 73.8888, cycleSeconds: 90, greenSeconds: 36, yellowSeconds: 4, phaseOffsetSeconds: 27, source: 'OSM_CURATED' },
  { id: 'sig-lullanagar', name: 'Lullanagar Junction Signal', latitude: 18.4878, longitude: 73.8842, cycleSeconds: 95, greenSeconds: 38, yellowSeconds: 4, phaseOffsetSeconds: 49, source: 'OSM_CURATED' },
  { id: 'sig-padmavati', name: 'Padmavati Sahakarnagar Signal', latitude: 18.4812, longitude: 73.8568, cycleSeconds: 85, greenSeconds: 38, yellowSeconds: 4, phaseOffsetSeconds: 56, source: 'OSM_CURATED' },
  { id: 'sig-swargate-jedhe', name: 'Swargate Jedhe Chowk', latitude: 18.5018, longitude: 73.8636, cycleSeconds: 105, greenSeconds: 40, yellowSeconds: 4, phaseOffsetSeconds: 22, source: 'OSM_CURATED' },
  { id: 'sig-sinhgad-rajaram', name: 'Rajaram Bridge Sinhagad Rd', latitude: 18.4914, longitude: 73.8358, cycleSeconds: 85, greenSeconds: 36, yellowSeconds: 4, phaseOffsetSeconds: 41, source: 'OSM_CURATED' },

  // Central Pune: Shivaji Nagar, Deccan, JM/FC Road, Camp, Station
  { id: 'sig-goodluck-fc', name: 'Goodluck Chowk (FC Road)', latitude: 18.5169, longitude: 73.8412, cycleSeconds: 80, greenSeconds: 35, yellowSeconds: 4, phaseOffsetSeconds: 15, source: 'OSM_CURATED' },
  { id: 'sig-alaka-tilak', name: 'Alka Talkies Chowk', latitude: 18.5131, longitude: 73.8442, cycleSeconds: 90, greenSeconds: 36, yellowSeconds: 4, phaseOffsetSeconds: 33, source: 'OSM_CURATED' },
  { id: 'sig-sancheti', name: 'Sancheti Hospital Chowk', latitude: 18.5299, longitude: 73.8529, cycleSeconds: 100, greenSeconds: 40, yellowSeconds: 4, phaseOffsetSeconds: 9, source: 'OSM_CURATED' },
  { id: 'sig-university', name: 'Pune University Circle', latitude: 18.5405, longitude: 73.8293, cycleSeconds: 110, greenSeconds: 42, yellowSeconds: 4, phaseOffsetSeconds: 52, source: 'OSM_CURATED' },
  { id: 'sig-sb-chowk', name: 'Senapati Bapat Chowk', latitude: 18.5326, longitude: 73.8298, cycleSeconds: 85, greenSeconds: 36, yellowSeconds: 4, phaseOffsetSeconds: 67, source: 'OSM_CURATED' },
  { id: 'sig-pune-station', name: 'Pune Railway Station Chowk', latitude: 18.5284, longitude: 73.8739, cycleSeconds: 95, greenSeconds: 38, yellowSeconds: 4, phaseOffsetSeconds: 14, source: 'OSM_CURATED' },
  { id: 'sig-bund-garden', name: 'Bund Garden Ruby Hall Signal', latitude: 18.5349, longitude: 73.8814, cycleSeconds: 90, greenSeconds: 38, yellowSeconds: 4, phaseOffsetSeconds: 44, source: 'OSM_CURATED' },
  { id: 'sig-pulgate-camp', name: 'Pulgate Camp Junction', latitude: 18.5082, longitude: 73.8819, cycleSeconds: 85, greenSeconds: 36, yellowSeconds: 4, phaseOffsetSeconds: 29, source: 'OSM_CURATED' },

  // West Pune: Kothrud, Paud, Chandni Chowk, Baner, Balewadi
  { id: 'sig-nal-stop', name: 'Nal Stop Karve Road', latitude: 18.5089, longitude: 73.8297, cycleSeconds: 90, greenSeconds: 38, yellowSeconds: 4, phaseOffsetSeconds: 7, source: 'OSM_CURATED' },
  { id: 'sig-karve-putala', name: 'Karve Statue Kothrud', latitude: 18.5034, longitude: 73.8168, cycleSeconds: 85, greenSeconds: 36, yellowSeconds: 4, phaseOffsetSeconds: 39, source: 'OSM_CURATED' },
  { id: 'sig-chandni-chowk', name: 'Chandni Chowk Highway Hub', latitude: 18.5091, longitude: 73.7797, cycleSeconds: 100, greenSeconds: 42, yellowSeconds: 4, phaseOffsetSeconds: 61, source: 'OSM_CURATED' },
  { id: 'sig-baner-phata', name: 'Baner Phata / Bremen Chowk', latitude: 18.5554, longitude: 73.8091, cycleSeconds: 95, greenSeconds: 40, yellowSeconds: 4, phaseOffsetSeconds: 24, source: 'OSM_CURATED' },
  { id: 'sig-balewadi-high', name: 'Balewadi Phata Signal', latitude: 18.5678, longitude: 73.7764, cycleSeconds: 90, greenSeconds: 38, yellowSeconds: 4, phaseOffsetSeconds: 48, source: 'OSM_CURATED' },

  // East Pune: Yerwada, Viman Nagar, Hadapsar, Kharadi
  { id: 'sig-yerwada-gunjan', name: 'Yerwada Gunjan Chowk', latitude: 18.5542, longitude: 73.8832, cycleSeconds: 95, greenSeconds: 40, yellowSeconds: 4, phaseOffsetSeconds: 19, source: 'OSM_CURATED' },
  { id: 'sig-viman-nagar', name: 'Viman Nagar Phoenix Chowk', latitude: 18.5623, longitude: 73.9165, cycleSeconds: 95, greenSeconds: 38, yellowSeconds: 4, phaseOffsetSeconds: 53, source: 'OSM_CURATED' },
  { id: 'sig-kharadi-bypass', name: 'Kharadi Mundhwa Bypass', latitude: 18.5515, longitude: 73.9378, cycleSeconds: 105, greenSeconds: 42, yellowSeconds: 4, phaseOffsetSeconds: 31, source: 'OSM_CURATED' },
  { id: 'sig-hadapsar-gadital', name: 'Hadapsar Gadital Signal', latitude: 18.5015, longitude: 73.9259, cycleSeconds: 100, greenSeconds: 40, yellowSeconds: 4, phaseOffsetSeconds: 64, source: 'OSM_CURATED' },
  { id: 'sig-magarpatta', name: 'Magarpatta Noble Chowk', latitude: 18.5094, longitude: 73.9255, cycleSeconds: 90, greenSeconds: 36, yellowSeconds: 4, phaseOffsetSeconds: 11, source: 'OSM_CURATED' },

  // PCMC: Hinjewadi, Wakad, Pimpri, Nigdi, Nashik Phata
  { id: 'sig-wakad-bridge', name: 'Wakad Bridge Highway Signal', latitude: 18.5985, longitude: 73.7606, cycleSeconds: 100, greenSeconds: 42, yellowSeconds: 4, phaseOffsetSeconds: 17, source: 'OSM_CURATED' },
  { id: 'sig-hinjewadi-laxmi', name: 'Hinjewadi Laxmi Chowk', latitude: 18.5919, longitude: 73.7385, cycleSeconds: 95, greenSeconds: 38, yellowSeconds: 4, phaseOffsetSeconds: 45, source: 'OSM_CURATED' },
  { id: 'sig-pimpri-finolex', name: 'Pimpri Finolex Chowk', latitude: 18.6279, longitude: 73.8007, cycleSeconds: 95, greenSeconds: 40, yellowSeconds: 4, phaseOffsetSeconds: 28, source: 'OSM_CURATED' },
  { id: 'sig-nashik-phata', name: 'Nashik Phata Flyover Chowk', latitude: 18.6063, longitude: 73.8226, cycleSeconds: 105, greenSeconds: 42, yellowSeconds: 4, phaseOffsetSeconds: 72, source: 'OSM_CURATED' },
  { id: 'sig-nigdi-bhakti', name: 'Nigdi Bhakti-Shakti Chowk', latitude: 18.6584, longitude: 73.7681, cycleSeconds: 95, greenSeconds: 40, yellowSeconds: 4, phaseOffsetSeconds: 36, source: 'OSM_CURATED' },
];

const OVERPASS_SYNC_TTL_MS = 12 * 60 * 60 * 1000;

function pointToSegmentDistanceKm(
  pLat: number,
  pLng: number,
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number
): number {
  const cosLat = Math.cos(((aLat + bLat) * 0.5 * Math.PI) / 180);
  const ax = aLng * cosLat;
  const ay = aLat;
  const bx = bLng * cosLat;
  const by = bLat;
  const px = pLng * cosLat;
  const py = pLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 1e-12) {
    t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  }
  const projLat = aLat + (bLat - aLat) * t;
  const projLng = aLng + (bLng - aLng) * t;
  return calculateHaversineDistanceKm(pLat, pLng, projLat, projLng);
}

class TrafficSignalService {
  private signals: TrafficSignalNode[] = [...CURATED_PUNE_SIGNALS];
  private lastOsmSyncMs = 0;
  private osmSyncPromise: Promise<{ imported: number; total: number }> | null = null;

  public getSignals(): TrafficSignalNode[] {
    return this.signals;
  }

  /**
   * Computes current IST time-of-day traffic profile for Pune & PCMC roadways.
   */
  public getPuneTrafficProfile(nowMs = Date.now()): PuneTrafficProfile {
    const istDate = new Date(nowMs + 330 * 60 * 1000);
    const hour = istDate.getUTCHours();
    const minute = istDate.getUTCMinutes();
    const totalMinutes = hour * 60 + minute;
    const istTimeLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} IST`;

    // Peak rush: 08:30-11:30 & 17:30-21:00 IST
    if (
      (totalMinutes >= 8 * 60 + 30 && totalMinutes < 11 * 60 + 30) ||
      (totalMinutes >= 17 * 60 + 30 && totalMinutes < 21 * 60)
    ) {
      return {
        istTimeLabel,
        level: 'HEAVY',
        civilianFactor: 1.45,
        emergencyFactor: 1.24,
        description: 'Peak Pune rush hour (arterial congestion, siren lane priority active)',
      };
    }

    // Moderate daytime flow: 11:30-17:30 IST
    if (totalMinutes >= 11 * 60 + 30 && totalMinutes < 17 * 60 + 30) {
      return {
        istTimeLabel,
        level: 'MODERATE',
        civilianFactor: 1.22,
        emergencyFactor: 1.12,
        description: 'Daytime urban traffic flow with moderate intersection queues',
      };
    }

    // Light evening / early morning: 06:30-08:30 & 21:00-23:30 IST
    if (
      (totalMinutes >= 6 * 60 + 30 && totalMinutes < 8 * 60 + 30) ||
      (totalMinutes >= 21 * 60 && totalMinutes < 23 * 60 + 30)
    ) {
      return {
        istTimeLabel,
        level: 'LIGHT',
        civilianFactor: 1.08,
        emergencyFactor: 1.04,
        description: 'Light city traffic with smooth arterial movement',
      };
    }

    // Late night / early dawn: 23:30-06:30 IST
    return {
      istTimeLabel,
      level: 'CLEAR',
      civilianFactor: 0.92,
      emergencyFactor: 0.92,
      description: 'Clear late-night roads with minimal signal congestion',
    };
  }

  /**
   * Computes deterministic current signal light state for map & simulation synchronization.
   */
  public getSignalState(
    signal: TrafficSignalNode,
    nowMs = Date.now()
  ): { phase: SignalPhase; secondsRemaining: number } {
    const cycle = Math.max(30, signal.cycleSeconds);
    const totalSec = Math.floor(nowMs / 1000);
    const elapsed = (((totalSec + signal.phaseOffsetSeconds) % cycle) + cycle) % cycle;

    if (elapsed < signal.greenSeconds) {
      return { phase: 'GREEN', secondsRemaining: signal.greenSeconds - elapsed };
    }
    if (elapsed < signal.greenSeconds + signal.yellowSeconds) {
      return {
        phase: 'YELLOW',
        secondsRemaining: signal.greenSeconds + signal.yellowSeconds - elapsed,
      };
    }
    return { phase: 'RED', secondsRemaining: cycle - elapsed };
  }

  /**
   * Evaluates signals along a route polyline and applies IST peak-hour traffic + red-signal wait times.
   */
  public analyzeRouteTraffic(
    waypoints: RouteWaypoint[],
    baseDurationMinutes: number,
    vehicleType: 'AMBULANCE' | 'POLICE_UNIT' | 'FIRE_TRUCK' | 'DISASTER_TEAM' = 'AMBULANCE',
    nowMs = Date.now()
  ): RouteTrafficAnalysis {
    const profile = this.getPuneTrafficProfile(nowMs);
    const safeBase = Math.max(1, baseDurationMinutes);

    if (!Array.isArray(waypoints) || waypoints.length < 2) {
      const adjusted = Math.max(1, Math.round(safeBase * profile.emergencyFactor));
      return {
        baseDurationMinutes: safeBase,
        adjustedDurationMinutes: adjusted,
        signalCount: 0,
        signalDelaySeconds: 0,
        trafficFactor: profile.emergencyFactor,
        civilianTrafficFactor: profile.civilianFactor,
        trafficLevel: profile.level,
        matchedSignalIds: [],
      };
    }

    const matchedIds: string[] = [];
    let totalDelaySec = 0;

    // Siren preemption weight (ambulances & fire engines clear junctions faster; disaster trucks heavier)
    const sirenPreemptionFactor =
      vehicleType === 'AMBULANCE'
        ? 0.45
        : vehicleType === 'POLICE_UNIT'
        ? 0.48
        : vehicleType === 'FIRE_TRUCK'
        ? 0.55
        : 0.65;

    for (const signal of this.signals) {
      let minDist = Infinity;
      for (let i = 0; i < waypoints.length - 1; i++) {
        const d = pointToSegmentDistanceKm(
          signal.latitude,
          signal.longitude,
          waypoints[i].lat,
          waypoints[i].lng,
          waypoints[i + 1].lat,
          waypoints[i + 1].lng
        );
        if (d < minDist) minDist = d;
        if (minDist <= 0.085) break;
      }

      if (minDist <= 0.085) {
        matchedIds.push(signal.id);
        const redWindow = Math.max(15, signal.cycleSeconds - signal.greenSeconds);
        const redProbability = redWindow / signal.cycleSeconds;
        // Expected wait per crossed intersection accounting for emergency siren preemption
        const expectedWaitSec = redProbability * (redWindow * 0.5) * sirenPreemptionFactor * profile.emergencyFactor;
        totalDelaySec += Math.round(expectedWaitSec);
      }
    }

    const signalDelayMinutes = totalDelaySec / 60;
    const adjustedDurationMinutes = Math.max(
      1,
      Math.round(safeBase * profile.emergencyFactor + signalDelayMinutes)
    );

    return {
      baseDurationMinutes: safeBase,
      adjustedDurationMinutes,
      signalCount: matchedIds.length,
      signalDelaySeconds: totalDelaySec,
      trafficFactor: profile.emergencyFactor,
      civilianTrafficFactor: profile.civilianFactor,
      trafficLevel: profile.level,
      matchedSignalIds: matchedIds,
    };
  }

  /**
   * Non-blocking OpenStreetMap Overpass query to enrich real Pune/PCMC traffic signal coordinates.
   */
  public async syncOsmTrafficSignals(force = false): Promise<{ imported: number; total: number }> {
    const now = Date.now();
    if (!force && now - this.lastOsmSyncMs < OVERPASS_SYNC_TTL_MS && this.signals.length > CURATED_PUNE_SIGNALS.length) {
      return { imported: this.signals.length - CURATED_PUNE_SIGNALS.length, total: this.signals.length };
    }
    if (this.osmSyncPromise) {
      return this.osmSyncPromise;
    }

    this.osmSyncPromise = this.fetchOsmSignalsInternal()
      .finally(() => {
        this.osmSyncPromise = null;
      });
    return this.osmSyncPromise;
  }

  public triggerBackgroundOsmSyncIfStale(): void {
    if (process.env.DISABLE_OSM_SYNC === 'true') return;
    if (Date.now() - this.lastOsmSyncMs < OVERPASS_SYNC_TTL_MS) return;
    void this.syncOsmTrafficSignals(false).catch(() => {
      // Curated Pune baseline remains active if Overpass is unreachable
    });
  }

  private async fetchOsmSignalsInternal(): Promise<{ imported: number; total: number }> {
    const query = '[out:json][timeout:6];node["highway"="traffic_signals"](18.38,73.68,18.70,74.02);out body 180;';
    const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;

    const payload = await new Promise<any | null>((resolve) => {
      let settled = false;
      const done = (val: any | null) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      try {
        const req = https.get(
          url,
          {
            family: 4,
            timeout: 6000,
            headers: {
              Accept: 'application/json',
              'User-Agent': 'MARCO-EmergencyDispatch/1.0',
            },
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
                done(JSON.parse(Buffer.concat(chunks).toString('utf8')));
              } catch {
                done(null);
              }
            });
            res.on('error', () => done(null));
          }
        );
        req.on('timeout', () => {
          req.destroy();
          done(null);
        });
        req.on('error', () => done(null));
      } catch {
        done(null);
      }
    });

    this.lastOsmSyncMs = Date.now();
    const elements = Array.isArray(payload?.elements) ? payload.elements : [];
    if (elements.length === 0) {
      return { imported: 0, total: this.signals.length };
    }

    const merged: TrafficSignalNode[] = [...CURATED_PUNE_SIGNALS];
    let importedCount = 0;

    for (const el of elements) {
      const lat = Number(el?.lat);
      const lng = Number(el?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      if (!isCoordinateInCoverageArea(lat, lng, { mode: 'PMC_PCMC' })) continue;

      // Deduplicate within 180m so dense multi-node OSM intersections stay clean on map
      const tooClose = merged.some(
        (existing) => calculateHaversineDistanceKm(existing.latitude, existing.longitude, lat, lng) < 0.18
      );
      if (tooClose) continue;

      const numericId = Number(el.id) || merged.length;
      const cycleSeconds = 75 + (numericId % 4) * 10;
      const greenSeconds = Math.round(cycleSeconds * 0.42);
      const phaseOffsetSeconds = numericId % cycleSeconds;
      const tagName = typeof el?.tags?.name === 'string' && el.tags.name.trim()
        ? el.tags.name.trim()
        : `OSM Signal #${String(el.id).slice(-5)}`;

      merged.push({
        id: `osm-sig-${el.id}`,
        name: tagName,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        cycleSeconds,
        greenSeconds,
        yellowSeconds: 4,
        phaseOffsetSeconds,
        source: 'OSM_OVERPASS',
      });
      importedCount++;
      if (merged.length >= 120) break;
    }

    this.signals = merged;
    console.log(`[TrafficSignalService] Synced ${importedCount} additional OSM traffic signals (Total active: ${merged.length}).`);
    return { imported: importedCount, total: merged.length };
  }
}

export const trafficSignalService = new TrafficSignalService();
