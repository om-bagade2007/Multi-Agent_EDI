/**
 * System Constants and Default Configuration
 */

export const SYSTEM_CONSTANTS = {
  CITY_NAME: 'Aegis Metropolis',
  DEFAULT_CENTER_LAT: 18.52043,
  DEFAULT_CENTER_LNG: 73.856743,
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

