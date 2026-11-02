import http from 'http';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { config } from './config/index.js';
import { db } from './db/index.js';
import { socketService } from './services/socketService.js';
import { eventBus } from './services/eventBus.js';

export function createApp() {
  const app = express();

  // Basic security and parsing middleware
  app.use(cors({ origin: config.corsOrigins, credentials: true }));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Root endpoint
  app.get('/', (_req: Request, res: Response) => {
    res.json({
      name: 'Multi-Agent Emergency Response System API Gateway',
      version: '1.0.0',
      status: 'OPERATIONAL',
      phase: 'Phase 1: Architecture, Project Setup and Data Models',
      endpoints: {
        health: '/api/health',
        city: '/api/city-info',
        resources: '/api/resources/summary',
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Health check endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    try {
      // Test DB responsiveness
      const hospitalCount = db.queryOne<{ count: number }>('SELECT count(*) as count FROM hospitals');
      res.json({
        status: 'UP',
        timestamp: new Date().toISOString(),
        database: {
          provider: config.db.provider,
          status: 'CONNECTED',
          hospitalsConfigured: hospitalCount?.count || 0,
        },
        eventBus: {
          type: config.eventBus.type,
          status: 'ACTIVE',
        },
      });
    } catch (err: any) {
      res.status(503).json({
        status: 'DOWN',
        error: err.message,
      });
    }
  });

  // City metadata endpoint
  app.get('/api/city-info', (_req: Request, res: Response) => {
    res.json({
      cityName: config.city.name,
      center: {
        latitude: config.city.centerLat,
        longitude: config.city.centerLng,
      },
      radiusKm: config.city.radiusKm,
    });
  });

  // Resources overview endpoint
  app.get('/api/resources/summary', (_req: Request, res: Response) => {
    try {
      const hospitals = db.query('SELECT id, name, code, latitude, longitude, available_beds, total_beds, available_ambulances, total_ambulances FROM hospitals WHERE is_active = 1');
      const policeStations = db.query('SELECT id, name, code, latitude, longitude, available_units, total_units FROM police_stations');
      const fireStations = db.query('SELECT id, name, code, latitude, longitude, available_trucks, total_trucks FROM fire_stations');
      const disasterTeams = db.query('SELECT id, team_code, name, base_latitude, base_longitude, status FROM disaster_teams');
      const ambulances = db.query('SELECT id, call_sign, hospital_id, type, status, latitude, longitude FROM ambulances');
      const policeUnits = db.query('SELECT id, call_sign, station_id, type, status, latitude, longitude FROM police_units');
      const fireTrucks = db.query('SELECT id, call_sign, station_id, type, status, latitude, longitude FROM fire_trucks');

      res.json({
        summary: {
          totalHospitals: hospitals.length,
          totalPoliceStations: policeStations.length,
          totalFireStations: fireStations.length,
          totalDisasterTeams: disasterTeams.length,
          fleet: {
            ambulances: ambulances.length,
            policeUnits: policeUnits.length,
            fireTrucks: fireTrucks.length,
          },
        },
        hospitals,
        policeStations,
        fireStations,
        disasterTeams,
        ambulances,
        policeUnits,
        fireTrucks,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Global error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[API Error]:', err);
    res.status(500).json({
      error: 'Internal Server Error',
      message: config.env === 'development' ? err.message : undefined,
    });
  });

  return app;
}

export function startServer() {
  const app = createApp();
  const server = http.createServer(app);

  socketService.init(server, config.corsOrigins);

  server.listen(config.port, config.host, () => {
    console.log(`[Backend] Emergency Response API running at http://${config.host}:${config.port}`);
    console.log(`[Backend] WebSocket server attached.`);
  });

  return server;
}

// Start when executed directly
if (process.argv[1] && process.argv[1].endsWith('server.ts')) {
  startServer();
}
