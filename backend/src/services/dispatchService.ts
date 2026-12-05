import { db } from '../db/index.js';
import { eventBus } from './eventBus.js';
import { routingService, persistAllocationRecord } from './routingService.js';
import {
  PoliceUnit,
  FireTruck,
  PoliceStation,
  FireStation,
} from '@emergency/shared';
import { PoliceAgent, FireAgent } from '@emergency/agents';

export class DispatchService {
  private policeAgent: PoliceAgent;
  private fireAgent: FireAgent;

  constructor() {
    this.policeAgent = new PoliceAgent(
      async (envelope) => eventBus.publish(envelope),
      (eventType, handler, options) => eventBus.subscribe(eventType, handler, options)
    );

    this.fireAgent = new FireAgent(
      async (envelope) => eventBus.publish(envelope),
      (eventType, handler, options) => eventBus.subscribe(eventType, handler, options)
    );

    // Wire up database delegates for Police Agent
    this.policeAgent.setDatabaseDelegates({
      queryPoliceUnits: () => this.getAllPoliceUnits(),
      assignPoliceUnit: (unitId, incidentId) => this.assignPoliceUnit(unitId, incidentId),
      resolveRoadRoute: (sLat, sLng, eLat, eLng, type) =>
        routingService.getRoadRoute(sLat, sLng, eLat, eLng, type || 'POLICE_UNIT'),
      recordAllocation: (input) => persistAllocationRecord(input),
    });

    // Wire up database delegates for Fire Agent
    this.fireAgent.setDatabaseDelegates({
      queryFireTrucks: () => this.getAllFireTrucks(),
      assignFireTruck: (truckId, incidentId) => this.assignFireTruck(truckId, incidentId),
      resolveRoadRoute: (sLat, sLng, eLat, eLng, type) =>
        routingService.getRoadRoute(sLat, sLng, eLat, eLng, type || 'FIRE_TRUCK'),
      recordAllocation: (input) => persistAllocationRecord(input),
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

  public async getAllPoliceStations(): Promise<PoliceStation[]> {
    const rows = await db.query('SELECT * FROM police_stations');
    return rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      division: r.division,
      address: r.address,
      location: { latitude: Number(r.latitude), longitude: Number(r.longitude) },
      contactPhone: r.contact_phone,
      totalUnits: r.total_units,
      availableUnits: r.available_units,
    }));
  }

  public async getAllPoliceUnits(): Promise<PoliceUnit[]> {
    const rows = await db.query('SELECT * FROM police_units');
    return rows.map((r: any) => ({
      id: r.id,
      callSign: r.call_sign,
      stationId: r.station_id,
      vehicleNumber: r.vehicle_number,
      type: r.type,
      status: r.status,
      location: { latitude: Number(r.latitude), longitude: Number(r.longitude) },
      assignedIncidentId: r.assigned_incident_id,
      officers: ['Officer ' + r.call_sign.split('-')[1]],
      updatedAt: r.updated_at,
    }));
  }

  public async assignPoliceUnit(unitId: string, incidentId: string): Promise<boolean> {
    return db.transaction(async (tx) => {
      const unit = await tx.queryOne<{ id: string; station_id: string }>(
        'SELECT id, station_id FROM police_units WHERE id = ?',
        [unitId]
      );
      if (!unit) return false;

      const incExists = await tx.queryOne('SELECT id FROM incidents WHERE id = ?', [incidentId]);
      const validIncId = incExists ? incidentId : null;

      const res = await tx.run(
        `UPDATE police_units
         SET status = 'ASSIGNED', assigned_incident_id = ?, updated_at = ?
         WHERE id = ? AND status = 'AVAILABLE'`,
        [validIncId, new Date().toISOString(), unitId]
      );

      if (res.changes !== 1) return false;

      await tx.run(
        `UPDATE police_stations
         SET available_units = CASE WHEN available_units > 0 THEN available_units - 1 ELSE 0 END
         WHERE id = ?`,
        [unit.station_id]
      );

      return true;
    });
  }

  // --- FIRE DATA ACCESS ---

  public async getAllFireStations(): Promise<FireStation[]> {
    const rows = await db.query('SELECT * FROM fire_stations');
    return rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      zone: r.zone,
      address: r.address,
      location: { latitude: Number(r.latitude), longitude: Number(r.longitude) },
      contactPhone: r.contact_phone,
      totalTrucks: r.total_trucks,
      availableTrucks: r.available_trucks,
    }));
  }

  public async getAllFireTrucks(): Promise<FireTruck[]> {
    const rows = await db.query('SELECT * FROM fire_trucks');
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
      location: { latitude: Number(r.latitude), longitude: Number(r.longitude) },
      assignedIncidentId: r.assigned_incident_id,
      captainName: 'Capt. Station ' + r.station_id,
      updatedAt: r.updated_at,
    }));
  }

  public async assignFireTruck(truckId: string, incidentId: string): Promise<boolean> {
    return db.transaction(async (tx) => {
      const truck = await tx.queryOne<{ id: string; station_id: string }>(
        'SELECT id, station_id FROM fire_trucks WHERE id = ?',
        [truckId]
      );
      if (!truck) return false;

      const incExists = await tx.queryOne('SELECT id FROM incidents WHERE id = ?', [incidentId]);
      const validIncId = incExists ? incidentId : null;

      const res = await tx.run(
        `UPDATE fire_trucks
         SET status = 'ASSIGNED', assigned_incident_id = ?, updated_at = ?
         WHERE id = ? AND status = 'AVAILABLE'`,
        [validIncId, new Date().toISOString(), truckId]
      );

      if (res.changes !== 1) return false;

      await tx.run(
        `UPDATE fire_stations
         SET available_trucks = CASE WHEN available_trucks > 0 THEN available_trucks - 1 ELSE 0 END
         WHERE id = ?`,
        [truck.station_id]
      );

      return true;
    });
  }

  // --- MULTI-AGENCY ACTIVE MISSIONS ---

  public async getActiveMissions(): Promise<any[]> {
    const incidents = await db.query(
      "SELECT * FROM incidents WHERE status IN ('VERIFIED', 'DISPATCHING', 'IN_PROGRESS') ORDER BY severity DESC"
    );

    return Promise.all(
      incidents.map(async (inc: any) => {
        const rawAllocations = await db.query('SELECT * FROM allocations WHERE incident_id = ?', [inc.id]);
        const allocations = rawAllocations.map((a: any) => ({
          ...a,
          route_geometry: db.parseJson(a.route_geometry, []),
        }));
        const [policeUnits, fireTrucks, ambulances, disasterTeams] = await Promise.all([
          db.query('SELECT * FROM police_units WHERE assigned_incident_id = ?', [inc.id]),
          db.query('SELECT * FROM fire_trucks WHERE assigned_incident_id = ?', [inc.id]),
          db.query('SELECT * FROM ambulances WHERE assigned_incident_id = ?', [inc.id]),
          db.query('SELECT * FROM disaster_teams WHERE assigned_incident_id = ?', [inc.id]),
        ]);

        return {
          incident: {
            id: inc.id,
            trackingNumber: inc.tracking_number,
            type: inc.type,
            title: inc.title,
            severity: inc.severity,
            location: {
              latitude: Number(inc.latitude),
              longitude: Number(inc.longitude),
              address: inc.address,
            },
            status: inc.status,
            confidenceScore: Number(inc.confidence_score),
            activatedAgents: db.parseJson(inc.activated_agents, []),
          },
          dispatchedFleet: {
            policeUnits,
            fireTrucks,
            ambulances,
            disasterTeams,
          },
          allocations,
        };
      })
    );
  }
}

export const dispatchService = new DispatchService();
