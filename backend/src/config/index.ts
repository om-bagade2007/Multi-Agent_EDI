import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from project root or current directory
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const corsOrigins = (process.env.CORS_ORIGIN || 'http://localhost:3000,http://localhost:3001')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowVercelOrigins = process.env.ALLOW_VERCEL_ORIGINS === 'true';

export function isOriginAllowed(origin?: string): boolean {
  if (!origin) return false;
  const normalized = origin.trim().toLowerCase();
  if (
    corsOrigins.some((allowed) => {
      const target = allowed.toLowerCase();
      if (target === '*') return true;
      if (target === normalized) return true;
      if (target.startsWith('https://*.')) {
        const suffix = target.slice('https://*'.length);
        return normalized.startsWith('https://') && normalized.endsWith(suffix) && !normalized.slice(8).includes('/');
      }
      return false;
    })
  ) {
    return true;
  }
  if (allowVercelOrigins && /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.vercel\.app$/.test(normalized)) {
    return true;
  }
  return false;
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5000', 10),
  host: process.env.HOST || '0.0.0.0',
  corsOrigins,
  allowVercelOrigins,

  db: {
    provider: (process.env.DB_PROVIDER || 'sqlite') as 'postgres' | 'sqlite',
    url: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/emergency_db',
    sqlitePath: process.env.SQLITE_DB_PATH || path.resolve(__dirname, '../../emergency.db'),
    poolMax: parseInt(process.env.DB_POOL_MAX || '20', 10),
    ssl: process.env.DB_SSL === 'true',
    cloudSqlInstance: process.env.CLOUD_SQL_CONNECTION_NAME || '',
  },

  eventBus: {
    type: (process.env.EVENT_BUS_TYPE || 'in-memory') as 'in-memory' | 'redis',
    redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
    channelPrefix: process.env.REDIS_CHANNEL_PREFIX || 'aegis',
  },

  jwt: {
    secret: process.env.JWT_SECRET || 'dev_emergency_super_secret_jwt_key_min_32_chars_long',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_emergency_super_secret_refresh_key_min_32_chars_long',
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },

  security: {
    adminIpAllowlist: (process.env.ADMIN_IP_ALLOWLIST || '*').split(',').map((s) => s.trim()),
    lockoutMaxAttempts: parseInt(process.env.LOCKOUT_MAX_ATTEMPTS || '5', 10),
    lockoutDurationMinutes: parseInt(process.env.LOCKOUT_DURATION_MINUTES || '15', 10),
    enforceHttps: process.env.ENFORCE_HTTPS === 'true',
    cookieSameSite: (['strict', 'lax', 'none'].includes((process.env.COOKIE_SAME_SITE || '').toLowerCase())
      ? (process.env.COOKIE_SAME_SITE || '').toLowerCase()
      : 'strict') as 'strict' | 'lax' | 'none',
    captchaSecret: process.env.CAPTCHA_SECRET_KEY || 'test-dev-captcha-secret-key-aegis',
    captchaEnabled: process.env.CAPTCHA_ENABLED === 'true',
    rateLimits: {
      incidentWindowMs: parseInt(process.env.RATE_LIMIT_INCIDENT_WINDOW_MS || '60000', 10), // 1 min
      incidentMax: parseInt(process.env.RATE_LIMIT_INCIDENT_MAX || '5', 10), // 5 reports/min
      loginWindowMs: parseInt(process.env.RATE_LIMIT_LOGIN_WINDOW_MS || '900000', 10), // 15 min
      loginMax: parseInt(process.env.RATE_LIMIT_LOGIN_MAX || '10', 10), // 10 attempts/15 min
      passwordResetWindowMs: parseInt(process.env.RATE_LIMIT_PW_RESET_WINDOW_MS || '3600000', 10), // 1 hr
      passwordResetMax: parseInt(process.env.RATE_LIMIT_PW_RESET_MAX || '3', 10), // 3 resets/hr
      apiWindowMs: parseInt(process.env.RATE_LIMIT_API_WINDOW_MS || '60000', 10), // 1 min
      apiMax: parseInt(process.env.RATE_LIMIT_API_MAX || '120', 10), // 120 req/min
    },
    proxy: {
      mapsApiKey: process.env.MAPS_API_KEY || 'mock-server-side-maps-key-aegis',
      routingApiKey: process.env.OPEN_ROUTE_SERVICE_API_KEY || 'mock-server-side-ors-key-aegis',
    },
  },

  routing: {
    provider: (process.env.ROUTING_PROVIDER || 'osrm') as 'osrm' | 'ors' | 'haversine_simulated',
    osrmBaseUrl: (process.env.OSRM_BASE_URL || 'https://router.project-osrm.org').replace(/\/+$/, ''),
    timeoutMs: parseInt(process.env.ROUTING_TIMEOUT_MS || '4000', 10),
  },

  agentThresholds: {
    genuinenessMinScore: parseInt(process.env.GENUINENESS_MIN_CONFIDENCE_THRESHOLD || '50', 10),
    duplicateDistanceMeters: parseInt(process.env.DUPLICATE_DISTANCE_THRESHOLD_METERS || '300', 10),
    duplicateTimeWindowMinutes: parseInt(process.env.DUPLICATE_TIME_WINDOW_MINUTES || '30', 10),
    disasterSeverityThreshold: parseInt(process.env.DISASTER_SEVERITY_THRESHOLD || '4', 10),
  },

  city: {
    name: process.env.CITY_NAME || 'Pune (PMC + PCMC)',
    coverageMode: (process.env.COVERAGE_BOUNDARY_MODE || 'PMC_PCMC') as 'PMC_PCMC' | 'RADIUS',
    centerLat: parseFloat(process.env.CITY_CENTER_LAT || '18.52043'),
    centerLng: parseFloat(process.env.CITY_CENTER_LNG || '73.856743'),
    radiusKm: parseFloat(process.env.CITY_RADIUS_KM || '25'),
  },

  storage: {
    provider: (process.env.STORAGE_PROVIDER || (process.env.GCS_BUCKET_NAME ? 'gcs' : 'local')) as 'gcs' | 'local',
    gcsBucketName: process.env.GCS_BUCKET_NAME || '',
    gcsPrefix: (process.env.GCS_UPLOAD_PREFIX || 'evidence').replace(/^\/+|\/+$/g, ''),
    localUploadDir: process.env.LOCAL_UPLOAD_DIR || path.resolve(process.cwd(), 'uploads/evidence'),
  },
};

