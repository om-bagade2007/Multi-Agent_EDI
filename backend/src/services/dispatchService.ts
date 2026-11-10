import { db } from '../db/index.js';
import { eventBus } from './eventBus.js';
import {
  PoliceUnit,
  FireTruck,
  PoliceStation,
  FireStation,
  Allocation,
  AgentRole,
} from '@emergency/shared';
import { PoliceAgent } from '../../../agents/src/police/PoliceAgent.js';
import { FireAgent } from '../../../agents/src/fire/FireAgent.js';

export class DispatchService {
  private policeAgent: PoliceAgent;
  private fireAgent: FireAgent;

  constructor() {
    this.policeAgent = new PoliceAgent(
      async (envelope) => eventBus.publish(envelope),
      (eventType, handler) => eventBus.subscribe(eventType, handler)
    );

    this.fireAgent = new FireAgent(
      async (envelope) => eventBus.publish(envelope),
      (eventType, handler) => eventBus.subscribe(eventType, handler)
    );

    // Wire up database delegates for Police Agent
    this.policeAgent.setDatabaseDelegates({
      queryPoliceUnits: () => this.getAllPoliceUnits(),
      assignPoliceUnit: (unitId, incidentId) => this.assignPoliceUnit(unitId, incidentId),
    });

    // Wire up database delegates for Fire Agent
    this.fireAgent.setDatabaseDelegates({
      queryFireTrucks: () => this.getAllFireTrucks(),
      assignFireTruck: (truckId, incidentId) => this.assignFireTruck(truckId, incidentId),
    });

    this.policeAgent.start().catch((err) => console.error('[DispatchService] Police Agent start failed:', err));
    this.fireAgent.start().catch((err) => console.error('[DispatchService] Fire Agent start failed:', err));
  }

  public getPoliceAgent(): PoliceAgent {
    return this.policeAgent;
  }

  public getFireAgent(): FireAgent {
    return this.fireAgent;
  }

  // --- POLICE DATA ACCESS ---

  public getAllPoliceStations(): PoliceStation[] {
    const rows = db.query('SELECT * FROM police_stations');
    return rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      division: r.division,
      address: r.address,
      location: { latitude: r.latitude, longitude: r.longitude },
      contactPhone: r.contact_phone,
      totalUnits: r.total_units,
      availableUnits: r.available_units,
    }));
  }

  public getAllPoliceUnits(): PoliceUnit[] {
    const rows = db.query('SELECT * FROM police_units');
    return rows.map((r: any) => ({
      id: r.id,
      callSign: r.call_sign,
      stationId: r.station_id,
      vehicleNumber: r.vehicle_number,
      type: r.type,
      status: r.status,
      location: { latitude: r.latitude, longitude: r.longitude },
      assignedIncidentId: r.assigned_incident_id,
      officers: ['Officer ' + r.call_sign.split('-')[1]],
      updatedAt: r.updated_at,
    }));
  }

  public assignPoliceUnit(unitId: string, incidentId: string): boolean {
    const unit = db.queryOne('SELECT * FROM police_units WHERE id = ?', [unitId]);
    if (!unit) return false;

    // Check incident FK constraint
    const incExists = db.queryOne('SELECT id FROM incidents WHERE id = ?', [incidentId]);
    const validIncId = incExists ? incidentId : null;

    db.run(
      `UPDATE police_units SET status = 'ASSIGNED', assigned_incident_id = ?, updated_at = ? WHERE id = ?`,
      [validIncId, new Date().toISOString(), unitId]
    );

    db.run(
      `UPDATE police_stations SET available_units = MAX(0, available_units - 1) WHERE id = ?`,
      [unit.station_id]
    );

    return true;
  }

  // --- FIRE DATA ACCESS ---

  public getAllFireStations(): FireStation[] {
    const rows = db.query('SELECT * FROM fire_stations');
    return rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      zone: r.zone,
      address: r.address,
      location: { latitude: r.latitude, longitude: r.longitude },
      contactPhone: r.contact_phone,
      totalTrucks: r.total_trucks,
      availableTrucks: r.available_trucks,
    }));
  }

  public getAllFireTrucks(): FireTruck[] {
    const rows = db.query('SELECT * FROM fire_trucks');
    return rows.map((r: any) => ({
      id: r.id,
      callSign: r.call_sign,
      stationId: r.station_id,
      vehicleNumber: r.vehicle_number,
      type: r.type,
      waterCapacityLiters: r.water_capacity_liters,
      foamCapacityLiters: r.foam_capacity_liters,
      ladderHeightMeters: r.ladder_height_meters,
      status: r.status,
      location: { latitude: r.latitude, longitude: r.longitude },
      assignedIncidentId: r.assigned_incident_id,
      captainName: 'Capt. Station ' + r.station_id,
      updatedAt: r.updated_at,
    }));
  }

  public assignFireTruck(truckId: string, incidentId: string): boolean {
    const truck = db.queryOne('SELECT * FROM fire_trucks WHERE id = ?', [truckId]);
    if (!truck) return false;

    // Check incident FK constraint
    const incExists = db.queryOne('SELECT id FROM incidents WHERE id = ?', [incidentId]);
    const validIncId = incExists ? incidentId : null;

    db.run(
      `UPDATE fire_trucks SET status = 'ASSIGNED', assigned_incident_id = ?, updated_at = ? WHERE id = ?`,
      [validIncId, new Date().toISOString(), truckId]
    );

    db.run(
      `UPDATE fire_stations SET available_trucks = MAX(0, available_trucks - 1) WHERE id = ?`,
      [truck.station_id]
    );

    return true;
  }

  // --- MULTI-AGENCY ACTIVE MISSIONS ---

  public getActiveMissions(): any[] {
    const incidents = db.query("SELECT * FROM incidents WHERE status IN ('VERIFIED', 'DISPATCHING', 'IN_PROGRESS') ORDER BY severity DESC");

    return incidents.map((inc: any) => {
      const rawAllocations = db.query('SELECT * FROM allocations WHERE incident_id = ?', [inc.id]);
      const allocations = rawAllocations.map((a: any) => ({
        ...a,
        route_geometry: typeof a.route_geometry === 'string' ? JSON.parse(a.route_geometry) : a.route_geometry,
      }));
      const policeUnits = db.query('SELECT * FROM police_units WHERE assigned_incident_id = ?', [inc.id]);
      const fireTrucks = db.query('SELECT * FROM fire_trucks WHERE assigned_incident_id = ?', [inc.id]);
      const ambulances = db.query('SELECT * FROM ambulances WHERE assigned_incident_id = ?', [inc.id]);
      const disasterTeams = db.query('SELECT * FROM disaster_teams WHERE assigned_incident_id = ?', [inc.id]);

      return {
        incident: {
          id: inc.id,
          trackingNumber: inc.tracking_number,
          type: inc.type,
          title: inc.title,
          severity: inc.severity,
          location: {
            latitude: inc.latitude,
            longitude: inc.longitude,
            address: inc.address,
          },
          status: inc.status,
          confidenceScore: inc.confidence_score,
          activatedAgents: inc.activated_agents ? JSON.parse(inc.activated_agents) : [],
        },
        dispatchedFleet: {
          policeUnits,
          fireTrucks,
          ambulances,
          disasterTeams,
        },
        allocations,
      };
    });
  }
}

export const dispatchService = new DispatchService();

