import http from 'http';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { config } from './config/index.js';
import { db } from './db/index.js';
import { socketService } from './services/socketService.js';
import { eventBus } from './services/eventBus.js';
import { incidentService } from './services/incidentService.js';
import { hospitalService } from './services/hospitalService.js';
import { dispatchService } from './services/dispatchService.js';
import { disasterService } from './services/disasterService.js';
import { responderService } from './services/responderService.js';
import { adminService } from './services/adminService.js';
import { AgentClusterManager } from '../../agents/src/index.js';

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
      phase: 'Phase 2: Incident Reporting Page and Master Coordinator Agent',
      endpoints: {
        health: '/api/health',
        city: '/api/city-info',
        resources: '/api/resources/summary',
        incidents: {
          create: 'POST /api/incidents',
          list: 'GET /api/incidents',
          reviewQueue: 'GET /api/incidents/review-queue',
          reviewAction: 'POST /api/incidents/:id/review',
          getById: 'GET /api/incidents/:id',
        },
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Health check endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    try {
      const hospitalCount = db.queryOne<{ count: number }>('SELECT count(*) as count FROM hospitals');
      const incidentCount = db.queryOne<{ count: number }>('SELECT count(*) as count FROM incidents');
      res.json({
        status: 'UP',
        timestamp: new Date().toISOString(),
        database: {
          provider: config.db.provider,
          status: 'CONNECTED',
          hospitalsConfigured: hospitalCount?.count || 0,
          totalIncidents: incidentCount?.count || 0,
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

  // ==========================================
  // PHASE 2: INCIDENT REPORTING & MASTER AGENT
  // ==========================================

  // 1. Submit new incident report
  app.post('/api/incidents', async (req: Request, res: Response) => {
    try {
      const {
        type,
        title,
        description,
        severity,
        location,
        reporter,
        mediaUrls,
        audioUrl,
        submittedVia,
      } = req.body;

      if (!type || !description || !severity || !location?.latitude || !location?.longitude) {
        return res.status(400).json({
          error: 'Validation Error',
          message: 'Missing required incident fields: type, description, severity (1-5), and location (latitude, longitude).',
        });
      }

      if (severity < 1 || severity > 5) {
        return res.status(400).json({
          error: 'Validation Error',
          message: 'Severity rating must be an integer between 1 and 5.',
        });
      }

      // Capture client IP & user agent
      const clientIp = req.headers['x-forwarded-for']?.toString() || req.socket.remoteAddress || '';
      const clientUserAgent = req.headers['user-agent'] || '';

      const incident = await incidentService.createIncident({
        type,
        title,
        description,
        severity: Number(severity) as any,
        location: {
          latitude: Number(location.latitude),
          longitude: Number(location.longitude),
          address: location.address,
          landmark: location.landmark,
          accuracyMeters: location.accuracyMeters,
        },
        reporter: {
          name: reporter?.name,
          phone: reporter?.phone,
          ipAddress: clientIp,
          userAgent: clientUserAgent,
        },
        mediaUrls: mediaUrls || [],
        audioUrl,
        submittedVia: submittedVia || 'WEB_PORTAL',
      });

      return res.status(201).json({
        message: 'Incident report submitted and evaluated successfully',
        incident,
      });
    } catch (err: any) {
      console.error('[API] Failed to submit incident:', err);
      return res.status(500).json({ error: 'Failed to process incident report', details: err.message });
    }
  });

  // 2. Get list of incidents (with optional status filter)
  app.get('/api/incidents', (req: Request, res: Response) => {
    try {
      const status = req.query.status as string | undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
      const incidents = incidentService.getIncidents({ status, limit });
      res.json({ incidents, count: incidents.length });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 3. Get suspicious incidents awaiting manual review
  app.get('/api/incidents/review-queue', (_req: Request, res: Response) => {
    try {
      const reviewQueue = incidentService.getReviewQueue();
      res.json({
        reviewQueue,
        count: reviewQueue.length,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 4. Operator manual review action (Approve or Reject suspicious report)
  app.post('/api/incidents/:id/review', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { action, notes, operatorId } = req.body;

      if (!action || !['APPROVE', 'REJECT'].includes(action)) {
        return res.status(400).json({
          error: "Invalid action. Must be 'APPROVE' or 'REJECT'",
        });
      }

      const updatedIncident = await incidentService.reviewIncident(
        id,
        action,
        operatorId || 'operator-admin',
        notes
      );

      if (!updatedIncident) {
        return res.status(404).json({ error: `Incident ${id} not found` });
      }

      return res.json({
        message: `Incident ${id} successfully reviewed with action: ${action}`,
        incident: updatedIncident,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 5. Get incident details by ID (including allocations and logs)
  app.get('/api/incidents/:id', (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const result = incidentService.getIncidentById(id);
      if (!result.incident) {
        return res.status(404).json({ error: `Incident ${id} not found` });
      }
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 6. Photo upload endpoint (simulated / base64 payload handler)
  app.post('/api/incidents/upload', (req: Request, res: Response) => {
    try {
      const { fileName, fileType, base64 } = req.body;
      if (!base64) {
        return res.status(400).json({ error: 'No image payload provided' });
      }
      // Return simulated secure storage URL
      const mockUrl = `https://cdn.aegis.gov/evidence/${Date.now()}-${fileName || 'incident_photo.jpg'}`;
      return res.json({ url: mockUrl, fileType: fileType || 'image/jpeg' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // PHASE 3: HOSPITAL AGENT & BED MANAGEMENT
  // ==========================================

  // 1. Hospital Staff Login
  app.post('/api/auth/hospital-login', async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password required' });
      }

      const authResult = await hospitalService.authenticateStaff(email, password);
      if (!authResult) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      return res.json({
        message: 'Hospital authentication successful',
        user: authResult.user,
        token: authResult.token,
        hospital: authResult.hospital,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 2. List all hospitals with live capacity
  app.get('/api/hospitals', (_req: Request, res: Response) => {
    try {
      const hospitals = hospitalService.getAllHospitals();
      return res.json({ hospitals, count: hospitals.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 3. Get single hospital details
  app.get('/api/hospitals/:id', (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const hospital = hospitalService.getHospitalById(id);
      if (!hospital) {
        return res.status(404).json({ error: `Hospital ${id} not found` });
      }
      const ambulances = hospitalService.getAmbulancesByHospital(hospital.id);
      const history = hospitalService.getBedHistory(hospital.id, 10);

      return res.json({
        hospital,
        ambulances,
        bedHistory: history,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 4. Update hospital bed inventory (Executed by Hospital Staff)
  app.put('/api/hospitals/:id/beds', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { availableBeds, icuAvailableBeds, emergencyAvailableBeds, availableAmbulances, totalBeds, updatedByUserId } = req.body;

      if (availableBeds === undefined || availableBeds < 0) {
        return res.status(400).json({ error: 'availableBeds must be a non-negative number' });
      }

      const updated = await hospitalService.updateBeds(
        id,
        {
          availableBeds: Number(availableBeds),
          icuAvailableBeds: icuAvailableBeds !== undefined ? Number(icuAvailableBeds) : undefined,
          emergencyAvailableBeds: emergencyAvailableBeds !== undefined ? Number(emergencyAvailableBeds) : undefined,
          availableAmbulances: availableAmbulances !== undefined ? Number(availableAmbulances) : undefined,
          totalBeds: totalBeds !== undefined ? Number(totalBeds) : undefined,
        },
        updatedByUserId
      );

      if (!updated) {
        return res.status(404).json({ error: `Hospital ${id} not found` });
      }

      return res.json({
        message: 'Hospital bed inventory updated and broadcasted live',
        hospital: updated,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 5. Get ambulances of a hospital
  app.get('/api/hospitals/:id/ambulances', (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const ambulances = hospitalService.getAmbulancesByHospital(id);
      return res.json({ ambulances, count: ambulances.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // PHASE 4: POLICE & FIRE DISPATCH AGENTS
  // ==========================================

  // 1. Get all police stations
  app.get('/api/police/stations', (_req: Request, res: Response) => {
    try {
      const stations = dispatchService.getAllPoliceStations();
      return res.json({ stations, count: stations.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 2. Get all police units
  app.get('/api/police/units', (_req: Request, res: Response) => {
    try {
      const units = dispatchService.getAllPoliceUnits();
      return res.json({ units, count: units.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 3. Get all fire stations
  app.get('/api/fire/stations', (_req: Request, res: Response) => {
    try {
      const stations = dispatchService.getAllFireStations();
      return res.json({ stations, count: stations.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 4. Get all fire trucks
  app.get('/api/fire/trucks', (_req: Request, res: Response) => {
    try {
      const trucks = dispatchService.getAllFireTrucks();
      return res.json({ trucks, count: trucks.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 5. Get active multi-agency dispatch missions
  app.get('/api/dispatch/active-missions', (_req: Request, res: Response) => {
    try {
      const missions = dispatchService.getActiveMissions();
      return res.json({ missions, count: missions.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ============================================================================
  // DISASTER & CIVIL DEFENSE ENDPOINTS (PHASE 5)
  // ============================================================================

  // 1. Get all disaster response battalions (NDRF / SDRF)
  app.get('/api/disaster/teams', (_req: Request, res: Response) => {
    try {
      const teams = disasterService.getAllDisasterTeams();
      return res.json({ teams, count: teams.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 2. Deploy disaster relief team to an incident
  app.post('/api/disaster/deploy', async (req: Request, res: Response) => {
    try {
      const { teamId, incidentId } = req.body;
      if (!teamId || !incidentId) {
        return res.status(400).json({ error: 'teamId and incidentId are required' });
      }

      disasterService.assignDisasterTeam(teamId, incidentId);
      return res.json({ message: `Disaster team ${teamId} assigned to incident ${incidentId}` });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 3. Get all emergency shelters
  app.get('/api/disaster/shelters', (_req: Request, res: Response) => {
    try {
      const shelters = disasterService.getAllShelters();
      return res.json({ shelters, count: shelters.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 4. Allocate evacuee slots in shelter
  app.post('/api/disaster/shelters/:id/allocate', (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { incidentId, evacueeCount } = req.body;
      const count = Number(evacueeCount) || 50;

      const success = disasterService.allocateShelterCapacity(id, incidentId || 'manual-alloc', count);
      if (!success) {
        return res.status(404).json({ error: `Shelter ${id} not found` });
      }

      return res.json({ message: `Allocated ${count} evacuee slots in shelter ${id}` });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 5. Get active evacuation perimeter zones
  app.get('/api/disaster/evacuation-zones', (_req: Request, res: Response) => {
    try {
      const zones = disasterService.getActiveEvacuationZones();
      return res.json({ zones, count: zones.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 6. Create evacuation zone
  app.post('/api/disaster/evacuation-zones', (req: Request, res: Response) => {
    try {
      const {
        incidentId,
        name,
        radiusMeters,
        centerLatitude,
        centerLongitude,
        riskLevel,
        designatedShelterId,
        safeRouteDescription,
      } = req.body;

      if (!name || !radiusMeters || !centerLatitude || !centerLongitude) {
        return res.status(400).json({ error: 'name, radiusMeters, centerLatitude, centerLongitude are required' });
      }

      const zone = {
        id: `evac-zone-${Date.now()}`,
        incidentId: incidentId || 'inc-manual',
        name,
        radiusMeters: Number(radiusMeters),
        centerLocation: {
          latitude: Number(centerLatitude),
          longitude: Number(centerLongitude),
        },
        riskLevel: riskLevel || 'HIGH',
        designatedShelterId,
        safeRouteDescription,
        status: 'ACTIVE' as const,
        createdAt: new Date().toISOString(),
      };

      disasterService.createEvacuationZone(zone);
      return res.status(201).json({ message: 'Evacuation zone established', zone });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 7. Resolve resource conflict between two competing incidents
  app.post('/api/disaster/resolve-conflict', async (req: Request, res: Response) => {
    try {
      const { incidentAId, incidentBId, resourceKind, resourceId } = req.body;
      if (!incidentAId || !incidentBId || !resourceKind || !resourceId) {
        return res.status(400).json({
          error: 'incidentAId, incidentBId, resourceKind, and resourceId are required',
        });
      }

      const incA = incidentService.getIncidentById(incidentAId);
      const incB = incidentService.getIncidentById(incidentBId);

      if (!incA || !incB) {
        return res.status(404).json({ error: 'One or both incidents could not be found' });
      }

      const record = await disasterService.resolveConflict(incA, incB, resourceKind, resourceId);
      return res.json({ message: 'Conflict resolved successfully', resolution: record });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 8. Get explainability agent activity logs
  app.get('/api/logs/agent-activity', (req: Request, res: Response) => {
    try {
      const { agentRole, incidentId, conflictResolved, limit } = req.query;
      const logs = disasterService.getAgentActivityLogs({
        agentRole: agentRole as string,
        incidentId: incidentId as string,
        conflictResolved: conflictResolved ? conflictResolved === 'true' : undefined,
        limit: limit ? Number(limit) : 50,
      });

      return res.json({ logs, count: logs.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ============================================================================
  // SIMULATION & LIVE MAP STATE ENDPOINTS (PHASE 6)
  // ============================================================================

  // 1. Get full aggregated simulation state for live map visualization
  app.get('/api/simulation/state', (_req: Request, res: Response) => {
    try {
      const incidents = incidentService.getIncidents({ limit: 100 }).filter((i) => i.status !== 'REJECTED');
      const hospitals = hospitalService.getAllHospitals();
      const policeStations = dispatchService.getAllPoliceStations();
      const fireStations = dispatchService.getAllFireStations();
      const disasterTeams = disasterService.getAllDisasterTeams();
      const shelters = disasterService.getAllShelters();
      const evacuationZones = disasterService.getActiveEvacuationZones();
      const activeMissions = dispatchService.getActiveMissions();
      const recentLogs = disasterService.getAgentActivityLogs({ limit: 20 });

      return res.json({
        simulationTime: new Date().toISOString(),
        incidents,
        hospitals,
        policeStations,
        fireStations,
        disasterTeams,
        shelters,
        evacuationZones,
        activeMissions,
        recentLogs,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 2. Trigger automated multi-agency test mission
  app.post('/api/simulation/trigger-mission', async (req: Request, res: Response) => {
    try {
      const { scenario } = req.body;

      const scenarios: Record<string, any> = {
        COLLAPSE: {
          type: 'BUILDING_COLLAPSE',
          title: 'Structural Failure at Phoenix Marketcity Aegis Wing',
          description: 'Reported partial ceiling collapse in retail atrium with trapped individuals and dust plume',
          severity: 5,
          location: {
            latitude: 18.5621,
            longitude: 73.9167,
            address: 'Phoenix Marketcity, Viman Nagar East',
          },
        },
        FIRE: {
          type: 'FIRE_STRUCTURE',
          title: '3-Alarm Commercial Fire at World Trade Center Tower 2',
          description: 'Heavy black smoke and visible flames on floors 4-6, multiple office workers evacuating',
          severity: 4,
          location: {
            latitude: 18.5529,
            longitude: 73.9352,
            address: 'World Trade Center, Kharadi IT Park',
          },
        },
        TRAFFIC: {
          type: 'TRAFFIC_ACCIDENT',
          title: 'Mass Pileup on Western Expressway Bypass',
          description: 'Multiple vehicle collision involving tanker truck and commuter bus with injured passengers',
          severity: 3,
          location: {
            latitude: 18.5714,
            longitude: 73.7842,
            address: 'Western Expressway Exit 14, Hinjawadi',
          },
        },
      };

      const selected = scenarios[scenario] || scenarios.COLLAPSE;

      const incident = await incidentService.createIncident({
        type: selected.type,
        title: selected.title,
        description: selected.description,
        severity: selected.severity,
        location: selected.location,
        reporter: {
          name: 'City Simulation Controller',
          phone: '+91-20-25550000',
          ipAddress: '127.0.0.1',
          isRegisteredUser: true,
        },
        submittedVia: 'OPERATOR_SOS',
      });

      return res.status(201).json({
        message: 'Simulation mission triggered successfully across all 5 agents',
        incident,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 3. Reset vehicle states and active missions
  app.post('/api/simulation/reset', (_req: Request, res: Response) => {
    try {
      db.run("UPDATE ambulances SET status = 'AVAILABLE', assigned_incident_id = NULL");
      db.run("UPDATE police_units SET status = 'AVAILABLE', assigned_incident_id = NULL");
      db.run("UPDATE fire_trucks SET status = 'AVAILABLE', assigned_incident_id = NULL");
      db.run("UPDATE disaster_teams SET status = 'AVAILABLE', assigned_incident_id = NULL");
      db.run("UPDATE incidents SET status = 'RESOLVED' WHERE tracking_number LIKE 'AEGIS-SIM%'");

      return res.json({ message: 'Simulation fleet state reset successfully' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ============================================================================
  // FIELD RESPONDER MOBILE ENDPOINTS (PHASE 7)
  // ============================================================================

  // 1. Responder Login (Call Sign or User Email)
  app.post('/api/responder/login', async (req: Request, res: Response) => {
    try {
      const { identifier, password } = req.body;
      if (!identifier) {
        return res.status(400).json({ error: 'Call sign or email identifier is required' });
      }

      const session = await responderService.loginResponder(identifier, password);
      if (!session) {
        return res.status(401).json({ error: `Invalid responder identifier '${identifier}'. Try 'MEDIC-101', 'PATROL-11', 'TENDER-01', or staff email.` });
      }

      return res.json({ message: 'Responder authentication successful', session });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 2. Get active assignment for responder
  app.get('/api/responder/assignments/:unitId', (req: Request, res: Response) => {
    try {
      const { unitId } = req.params;
      const assignment = responderService.getResponderAssignment(unitId);
      if (!assignment) {
        return res.json({ assignment: null, message: 'No active assignments for this unit.' });
      }
      return res.json({ assignment });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 3. Update assignment milestone status
  app.post('/api/responder/assignments/:allocationId/status', async (req: Request, res: Response) => {
    try {
      const { allocationId } = req.params;
      const { status, responderGps } = req.body;

      if (!status || !['ACCEPTED', 'DECLINED', 'EN_ROUTE', 'ON_SCENE', 'COMPLETED'].includes(status)) {
        return res.status(400).json({ error: "Invalid status. Must be ACCEPTED, DECLINED, EN_ROUTE, ON_SCENE, or COMPLETED" });
      }

      const success = await responderService.updateAssignmentStatus(allocationId, status, responderGps);
      if (!success) {
        return res.status(404).json({ error: `Allocation ${allocationId} not found` });
      }

      return res.json({ message: `Assignment status updated to ${status}` });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 4. Live responder GPS broadcast
  app.post('/api/responder/telemetry', async (req: Request, res: Response) => {
    try {
      const { unitId, unitKind, latitude, longitude, heading, speedKmh } = req.body;
      if (!unitId || latitude === undefined || longitude === undefined) {
        return res.status(400).json({ error: 'unitId, latitude, and longitude are required' });
      }

      await responderService.updateResponderGps(unitId, unitKind || 'AMBULANCE', Number(latitude), Number(longitude), heading, speedKmh);
      return res.json({ message: 'Responder GPS telemetry broadcast successfully' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ===========================================================================
  // PHASE 8: ADMIN WEBSITE PORTAL & SYSTEM CONTROL ENDPOINTS
  // ===========================================================================

  // 1. Command Center Metrics & KPIs
  app.get('/api/admin/metrics', (_req: Request, res: Response) => {
    try {
      const metrics = adminService.getCommandCenterMetrics();
      return res.json(metrics);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 2. 5-Agent Status & Controls (Pause / Resume)
  app.get('/api/admin/agents/status', (_req: Request, res: Response) => {
    try {
      const statuses = adminService.getAgentStatuses();
      return res.json(statuses);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/agents/:role/pause', (req: Request, res: Response) => {
    try {
      const role = req.params.role.toUpperCase() as any;
      const operator = req.body.operator || 'admin@aegis.gov';
      const result = adminService.setAgentPauseState(role, true, operator);
      return res.json({ message: `Agent ${role} has been PAUSED`, ...result });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/admin/agents/:role/resume', (req: Request, res: Response) => {
    try {
      const role = req.params.role.toUpperCase() as any;
      const operator = req.body.operator || 'admin@aegis.gov';
      const result = adminService.setAgentPauseState(role, false, operator);
      return res.json({ message: `Agent ${role} has been RESUMED`, ...result });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 3. Incident Controls: Force Escalation & Duplicate Merging
  app.post('/api/admin/incidents/:id/force-escalate', (req: Request, res: Response) => {
    try {
      const { notes, operator } = req.body;
      const escalated = adminService.forceEscalateToDisaster(req.params.id, notes, operator);
      if (!escalated) {
        return res.status(404).json({ error: `Incident ${req.params.id} not found` });
      }
      return res.json({ message: 'Incident escalated to Disaster Agent', incident: escalated });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/incidents/:id/merge', (req: Request, res: Response) => {
    try {
      const { targetIncidentId, operator } = req.body;
      if (!targetIncidentId) {
        return res.status(400).json({ error: 'targetIncidentId is required' });
      }
      const merged = adminService.mergeDuplicateIncidents(req.params.id, targetIncidentId, operator);
      if (!merged) {
        return res.status(404).json({ error: 'Incident or target incident not found' });
      }
      return res.json({ message: 'Incident merged as duplicate', incident: merged });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 4. Allocation Override
  app.post('/api/admin/allocations/:id/override', (req: Request, res: Response) => {
    try {
      const { action, newResourceId, newStatus, notes, operator } = req.body;
      if (!action || !['CANCEL', 'REASSIGN', 'UPDATE_STATUS'].includes(action)) {
        return res.status(400).json({ error: 'Valid action (CANCEL, REASSIGN, UPDATE_STATUS) is required' });
      }
      const updated = adminService.overrideAllocation(
        req.params.id,
        action,
        { newResourceId, newStatus, notes },
        operator
      );
      if (!updated) {
        return res.status(404).json({ error: `Allocation ${req.params.id} not found` });
      }
      return res.json({ message: `Allocation overridden with action ${action}`, allocation: updated });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 5. Resource Management CRUD
  // Hospitals
  app.post('/api/admin/resources/hospitals', (req: Request, res: Response) => {
    try {
      const created = adminService.createHospital(req.body, req.body.operator);
      return res.status(201).json(created);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/admin/resources/hospitals/:id', (req: Request, res: Response) => {
    try {
      const updated = adminService.updateHospital(req.params.id, req.body, req.body.operator);
      if (!updated) return res.status(404).json({ error: 'Hospital not found' });
      return res.json(updated);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/admin/resources/hospitals/:id', (req: Request, res: Response) => {
    try {
      const ok = adminService.deleteHospital(req.params.id, (req.query.operator as string) || undefined);
      if (!ok) return res.status(404).json({ error: 'Hospital not found' });
      return res.json({ message: 'Hospital deactivated successfully' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // Police Stations & Units
  app.post('/api/admin/resources/police-stations', (req: Request, res: Response) => {
    try {
      const created = adminService.createPoliceStation(req.body, req.body.operator);
      return res.status(201).json(created);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/resources/police-units', (req: Request, res: Response) => {
    try {
      const created = adminService.createPoliceUnit(req.body, req.body.operator);
      return res.status(201).json(created);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // Fire Stations & Apparatus
  app.post('/api/admin/resources/fire-stations', (req: Request, res: Response) => {
    try {
      const created = adminService.createFireStation(req.body, req.body.operator);
      return res.status(201).json(created);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/resources/fire-trucks', (req: Request, res: Response) => {
    try {
      const created = adminService.createFireTruck(req.body, req.body.operator);
      return res.status(201).json(created);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 6. User Management
  app.get('/api/admin/users', (_req: Request, res: Response) => {
    try {
      const users = adminService.getAllUsers();
      return res.json(users);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/users', async (req: Request, res: Response) => {
    try {
      const { email, password, fullName, phone, role, organizationId, operator } = req.body;
      if (!email || !password || !fullName || !role) {
        return res.status(400).json({ error: 'email, password, fullName, and role are required' });
      }
      const user = await adminService.createUser({ email, password, fullName, phone: phone || '', role, organizationId }, operator);
      return res.status(201).json(user);
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.put('/api/admin/users/:id', (req: Request, res: Response) => {
    try {
      const updated = adminService.updateUser(req.params.id, req.body, req.body.operator);
      if (!updated) return res.status(404).json({ error: 'User not found' });
      return res.json(updated);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/users/:id/reset-password', async (req: Request, res: Response) => {
    try {
      const { newPassword, operator } = req.body;
      if (!newPassword) return res.status(400).json({ error: 'newPassword is required' });
      const ok = await adminService.resetUserPassword(req.params.id, newPassword, operator);
      if (!ok) return res.status(404).json({ error: 'User not found' });
      return res.json({ message: 'Password reset successfully' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/users/:id/force-logout', (req: Request, res: Response) => {
    try {
      const ok = adminService.forceUserLogout(req.params.id, req.body.operator);
      if (!ok) return res.status(404).json({ error: 'User not found' });
      return res.json({ message: 'User session terminated' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/admin/users/:id', (req: Request, res: Response) => {
    try {
      const ok = adminService.toggleUserActive(req.params.id, false, (req.query.operator as string) || undefined);
      if (!ok) return res.status(404).json({ error: 'User not found' });
      return res.json({ message: 'User account deactivated' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 7. Audit Logs & Agent Activity Search
  app.get('/api/admin/audit-logs', (req: Request, res: Response) => {
    try {
      const { search, action, userRole, status, limit, offset } = req.query;
      const result = adminService.getAuditLogs({
        search: search as string,
        action: action as string,
        userRole: userRole as string,
        status: status as string,
        limit: limit ? Number(limit) : 50,
        offset: offset ? Number(offset) : 0,
      });
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/admin/audit-logs/export', (_req: Request, res: Response) => {
    try {
      const csv = adminService.exportAuditLogsCSV();
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="aegis-audit-logs.csv"');
      return res.send(csv);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 8. Reports & Aggregated Analytics
  app.get('/api/admin/reports', (req: Request, res: Response) => {
    try {
      const timeframe = (req.query.timeframe as any) || 'daily';
      const report = adminService.getAggregatedReport(timeframe);
      return res.json(report);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 9. Emergency Broadcast Alerts
  app.post('/api/admin/broadcasts', (req: Request, res: Response) => {
    try {
      const { title, message, severity, targetArea, latitude, longitude, radiusMeters, operator } = req.body;
      if (!title || !message) {
        return res.status(400).json({ error: 'title and message are required' });
      }
      const record = adminService.sendBroadcastAlert(
        { title, message, severity: severity || 'WARNING', targetArea, latitude, longitude, radiusMeters },
        operator
      );
      return res.status(201).json(record);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/admin/broadcasts', (_req: Request, res: Response) => {
    try {
      const broadcasts = adminService.getBroadcastAlerts();
      return res.json(broadcasts);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 10. System Health & Infrastructure Diagnostics
  app.get('/api/admin/system-health', (_req: Request, res: Response) => {
    try {
      const health = adminService.getSystemHealth();
      return res.json(health);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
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

  // Initialize and run the 5-Agent Cluster concurrently
  const agentCluster = new AgentClusterManager(
    async (envelope) => eventBus.publish(envelope),
    (eventType, handler) => eventBus.subscribe(eventType, handler)
  );

  agentCluster.startAll().catch((err) => {
    console.error('[AgentCluster] Startup error:', err);
  });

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
