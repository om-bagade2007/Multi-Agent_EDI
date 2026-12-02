/**
 * Geospatial Calculation and Routing Utilities
 */

import { GeoLocation, RouteWaypoint } from '../types/index.js';
import {
  CoverageBoundaryMode,
  GeoPoint,
  PMC_PCMC_BOUNDARY_POLYGON,
  SYSTEM_CONSTANTS,
} from '../constants.js';

const EARTH_RADIUS_KM = 6371;

/**
 * Calculates great-circle distance between two coordinates using the Haversine formula (km)
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(3));
}

export function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

/**
 * Calculates initial bearing from start to destination in degrees (0 - 360)
 */
export function calculateBearing(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const deltaLambda = toRadians(lon2 - lon1);

  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);

  const theta = Math.atan2(y, x);
  return (toDegrees(theta) + 360) % 360;
}

/**
 * Estimates driving time in minutes based on distance and vehicle category
 */
export function estimateTravelTimeMinutes(
  distanceKm: number,
  vehicleType: 'AMBULANCE' | 'POLICE_UNIT' | 'FIRE_TRUCK' | 'DISASTER_TEAM' = 'AMBULANCE'
): number {
  // Average urban emergency speeds (km/h) accounting for sirens, traffic lights, vehicle weight
  const speedMap = {
    AMBULANCE: 45,
    POLICE_UNIT: 55,
    FIRE_TRUCK: 38,
    DISASTER_TEAM: 35,
  };

  const avgSpeed = speedMap[vehicleType] || 40;
  // Apply urban road factor of 1.25x haversine distance for road curvature
  const roadDistance = distanceKm * 1.25;
  const timeHours = roadDistance / avgSpeed;
  return Math.max(1, Math.round(timeHours * 60));
}

/**
 * Generates intermediate simulated route waypoints between origin and destination
 */
export function generateSimulatedRouteWaypoints(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  totalSteps = 10
): RouteWaypoint[] {
  const waypoints: RouteWaypoint[] = [];
  for (let i = 0; i <= totalSteps; i++) {
    const fraction = i / totalSteps;
    // Add minor realistic jitter to simulate street routing
    const jitterFactor = i > 0 && i < totalSteps ? (Math.sin(i * 1.5) * 0.0008) : 0;
    const lat = startLat + (endLat - startLat) * fraction + jitterFactor;
    const lng = startLng + (endLng - startLng) * fraction + jitterFactor * 0.7;
    waypoints.push({
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
    });
  }
  return waypoints;
}

/**
 * Checks if a coordinate is within a bounding radius of the city center
 */
export function isCoordinateWithinRadius(
  centerLat: number,
  centerLng: number,
  pointLat: number,
  pointLng: number,
  maxRadiusKm: number
): boolean {
  const dist = calculateHaversineDistanceKm(centerLat, centerLng, pointLat, pointLng);
  return dist <= maxRadiusKm;
}

/**
 * Ray-casting point-in-polygon check for municipal coverage boundaries.
 */
export function isCoordinateInPolygon(
  pointLat: number,
  pointLng: number,
  polygon: GeoPoint[] = PMC_PCMC_BOUNDARY_POLYGON
): boolean {
  if (!polygon || polygon.length < 3) return false;

  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].longitude;
    const yi = polygon[i].latitude;
    const xj = polygon[j].longitude;
    const yj = polygon[j].latitude;

    const intersects =
      yi > pointLat !== yj > pointLat &&
      pointLng < ((xj - xi) * (pointLat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersects) inside = !inside;
  }

  return inside;
}

/**
 * Checks if a coordinate lies inside the configured emergency coverage boundary
 * (PMC + PCMC twin-city polygon by default, or circular radius fallback).
 */
export function isCoordinateInCoverageArea(
  pointLat: number,
  pointLng: number,
  options?: {
    mode?: CoverageBoundaryMode;
    polygon?: GeoPoint[];
    centerLat?: number;
    centerLng?: number;
    maxRadiusKm?: number;
  }
): boolean {
  const mode = options?.mode ?? SYSTEM_CONSTANTS.COVERAGE_BOUNDARY_MODE;
  if (mode === 'PMC_PCMC') {
    return isCoordinateInPolygon(pointLat, pointLng, options?.polygon ?? PMC_PCMC_BOUNDARY_POLYGON);
  }
  return isCoordinateWithinRadius(
    options?.centerLat ?? SYSTEM_CONSTANTS.DEFAULT_CENTER_LAT,
    options?.centerLng ?? SYSTEM_CONSTANTS.DEFAULT_CENTER_LNG,
    pointLat,
    pointLng,
    options?.maxRadiusKm ?? SYSTEM_CONSTANTS.DEFAULT_MAX_RADIUS_KM
  );
}

