/**
 * System Constants and Default Configuration
 */

export type CoverageBoundaryMode = 'PMC_PCMC' | 'RADIUS';

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

/**
 * Simplified municipal urban envelope covering the Pune Municipal Corporation (PMC)
 * and Pimpri-Chinchwad Municipal Corporation (PCMC) twin-city coverage area.
 * Note: Replace with an official PMC + PCMC GIS boundary dataset before production go-live.
 */
export const PMC_PCMC_BOUNDARY_POLYGON: GeoPoint[] = [
  { latitude: 18.685, longitude: 73.745 }, // Ravet / Dehu Road NW
  { latitude: 18.695, longitude: 73.845 }, // Chikhali / Moshi N
  { latitude: 18.645, longitude: 73.925 }, // Charholi / Lohegaon NE
  { latitude: 18.59, longitude: 73.985 },  // Wagholi / Kharadi E
  { latitude: 18.505, longitude: 73.965 }, // Hadapsar / Manjri E
  { latitude: 18.435, longitude: 73.915 }, // Undri / Kondhwa SE
  { latitude: 18.405, longitude: 73.855 }, // Katraj / Ambegaon S (covers Katraj Ghat & New Katraj)
  { latitude: 18.425, longitude: 73.78 },  // Dhayari / Sinhagad Rd SW
  { latitude: 18.49, longitude: 73.755 },  // Warje / Bavdhan W
  { latitude: 18.585, longitude: 73.715 }, // Sus / Hinjawadi W
  { latitude: 18.64, longitude: 73.73 },   // Wakad / Tathawade NW
];

export const SYSTEM_CONSTANTS = {
  CITY_NAME: 'Pune (PMC + PCMC)',
  COVERAGE_BOUNDARY_MODE: 'PMC_PCMC' as CoverageBoundaryMode,
  DEFAULT_CENTER_LAT: 18.52043,
  DEFAULT_CENTER_LNG: 73.856743,
  TWIN_CITY_CENTER_LAT: 18.56,
  TWIN_CITY_CENTER_LNG: 73.825,
  DEFAULT_MAX_RADIUS_KM: 30,

  SEVERITY_LEVELS: {
    LOW: 1,
    MODERATE: 2,
    HIGH: 3,
    CRITICAL: 4,
    DISASTER: 5,
  } as const,

  CONFIDENCE: {
    MINIMUM_AUTO_DISPATCH: 50,
    HIGH_GENUINENESS: 80,
  },

  DEFAULT_PAGINATION_LIMIT: 50,
};

