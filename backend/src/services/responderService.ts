import { db } from '../db/index.js';
import { eventBus } from './eventBus.js';
import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { AgentEventType } from '@emergency/shared';

export interface ResponderSession {
  responderId: string;
  role: 'AMBULANCE' | 'POLICE_UNIT' | 'FIRE_TRUCK' | 'DISASTER_TEAM' | 'HOSPITAL_STAFF';
  unitId: string;
  callSign: string;
  vehicleNumber?: string;
  organizationId?: string;
  token: string;
}

export class ResponderService {
  /**
   * Authenticates a field responder via Call Sign or User Email
   */
  public async loginResponder(identifier: string, _password?: string): Promise<ResponderSession | null> {
    const cleanId = identifier.trim().toUpperCase();

    // 1. Check Ambulance call sign
    const amb = await db.queryOne(
      'SELECT a.*, h.name as hospital_name FROM ambulances a LEFT JOIN hospitals h ON a.hospital_id = h.id WHERE UPPER(a.call_sign) = ?',
      [cleanId]
    );
    if (amb) {
      const token = jwt.sign(
        { responderId: amb.id, role: 'AMBULANCE', unitId: amb.id, callSign: amb.call_sign },
        config.jwt.secret,
        { expiresIn: '12h' }
      );
      return {
        responderId: amb.id,
        role: 'AMBULANCE',
        unitId: amb.id,
        callSign: amb.call_sign,
        vehicleNumber: amb.vehicle_number,
        organizationId: amb.hospital_id,
        token,
      };
    }

    // 2. Check Police Unit call sign
    const police = await db.queryOne(
      'SELECT pu.*, ps.name as station_name FROM police_units pu LEFT JOIN police_stations ps ON pu.station_id = ps.id WHERE UPPER(pu.call_sign) = ?',
      [cleanId]
    );
    if (police) {
      const token = jwt.sign(
        { responderId: police.id, role: 'POLICE_UNIT', unitId: police.id, callSign: police.call_sign },
        config.jwt.secret,
        { expiresIn: '12h' }
      );
      return {
        responderId: police.id,
        role: 'POLICE_UNIT',
        unitId: police.id,
        callSign: police.call_sign,
        vehicleNumber: police.vehicle_number,
        organizationId: police.station_id,
        token,
      };
    }

    // 3. Check Fire Truck call sign
    const fire = await db.queryOne(
      'SELECT ft.*, fs.name as station_name FROM fire_trucks ft LEFT JOIN fire_stations fs ON ft.station_id = fs.id WHERE UPPER(ft.call_sign) = ?',
      [cleanId]
    );
    if (fire) {
      const token = jwt.sign(
        { responderId: fire.id, role: 'FIRE_TRUCK', unitId: fire.id, callSign: fire.call_sign },
        config.jwt.secret,
        { expiresIn: '12h' }
      );
      return {
        responderId: fire.id,
        role: 'FIRE_TRUCK',
        unitId: fire.id,
        callSign: fire.call_sign,
        vehicleNumber: fire.vehicle_number,
        organizationId: fire.station_id,
        token,
      };
    }

    // 4. Check Disaster Team code
    const disaster = await db.queryOne('SELECT * FROM disaster_teams WHERE UPPER(team_code) = ?', [cleanId]);
    if (disaster) {
      const token = jwt.sign(
        { responderId: disaster.id, role: 'DISASTER_TEAM', unitId: disaster.id, callSign: disaster.team_code },
        config.jwt.secret,
        { expiresIn: '12h' }
      );
      return {
        responderId: disaster.id,
        role: 'DISASTER_TEAM',
        unitId: disaster.id,
        callSign: disaster.team_code,
        organizationId: disaster.id,
        token,
      };
    }

    // 5. Check User email
    const user = await db.queryOne('SELECT * FROM users WHERE LOWER(email) = ? AND is_active = ?', [
      identifier.toLowerCase().trim(),
      db.bool(true),
    ]);
    if (user) {
      const roleMap: Record<string, any> = {
        HOSPITAL_STAFF: 'HOSPITAL_STAFF',
        POLICE_OPERATOR: 'POLICE_UNIT',
        FIRE_OPERATOR: 'FIRE_TRUCK',
        DISASTER_COORDINATOR: 'DISASTER_TEAM',
        RESPONDER: 'AMBULANCE',
      };

      const token = jwt.sign(
        {
          responderId: user.id,
          role: roleMap[user.role] || 'AMBULANCE',
          unitId: user.organization_id || user.id,
          callSign: user.full_name,
        },
        config.jwt.secret,
        { expiresIn: '12h' }
      );

      return {
        responderId: user.id,
        role: roleMap[user.role] || 'AMBULANCE',
        unitId: user.organization_id || user.id,
        callSign: user.full_name,
        organizationId: user.organization_id,
        token,
      };
    }

    return null;
  }

  /**
   * Retrieves active assignment and calculated navigation route for a responder
   */
  public async getResponderAssignment(unitId: string): Promise<any | null> {
    const allocation = await db.queryOne(
      `SELECT a.*, i.tracking_number, i.type as incident_type, i.title, i.description, i.severity,
              i.latitude as inc_latitude, i.longitude as inc_longitude, i.address as inc_address,
              h.name as dest_hospital_name, h.latitude as dest_hosp_lat, h.longitude as dest_hosp_lng
       FROM allocations a
       JOIN incidents i ON a.incident_id = i.id
       LEFT JOIN hospitals h ON a.destination_hospital_id = h.id
       WHERE a.resource_id = ? AND a.status NOT IN ('COMPLETED', 'CANCELLED', 'FAILED')
       ORDER BY a.dispatched_at DESC LIMIT 1`,
      [unitId]
    );

    if (!allocation) {
      return null;
    }

    const routeWaypoints = db.parseJson<any[]>(allocation.route_geometry, []);

    return {
      allocationId: allocation.id,
      incidentId: allocation.incident_id,
      trackingNumber: allocation.tracking_number,
      incidentType: allocation.incident_type,
      title: allocation.title,
      description: allocation.description,
      severity: allocation.severity,
      status: allocation.status,
      dispatchedAt: allocation.dispatched_at,
      distanceKm: Number(allocation.distance_km),
      estimatedArrivalMinutes: allocation.estimated_arrival_minutes,
      sceneLocation: {
        latitude: Number(allocation.inc_latitude),
        longitude: Number(allocation.inc_longitude),
        address: allocation.inc_address,
      },
      receivingHospital: allocation.dest_hospital_name
        ? {
            id: allocation.destination_hospital_id,
            name: allocation.dest_hospital_name,
            latitude: Number(allocation.dest_hosp_lat),
            longitude: Number(allocation.dest_hosp_lng),
          }
        : undefined,
      routeWaypoints,
      notes: allocation.notes,
    };
  }

  /**
   * Updates assignment milestone status (ACCEPTED, EN_ROUTE, ON_SCENE, COMPLETED)
   */
  public async updateAssignmentStatus(
    allocationId: string,
    status: 'ACCEPTED' | 'DECLINED' | 'EN_ROUTE' | 'ON_SCENE' | 'COMPLETED',
    responderGps?: { latitude: number; longitude: number }
  ): Promise<boolean> {
    const allocation = await db.queryOne('SELECT * FROM allocations WHERE id = ?', [allocationId]);
    if (!allocation) return false;

    const now = new Date().toISOString();

    await db.transaction(async (tx) => {
      if (status === 'ON_SCENE') {
        await tx.run(
          `UPDATE allocations SET status = 'ON_SCENE', arrived_at_scene_at = ?, updated_at = ? WHERE id = ?`,
          [now, now, allocationId]
        );
      } else if (status === 'COMPLETED') {
        await tx.run(
          `UPDATE allocations SET status = 'COMPLETED', completed_at = ?, updated_at = ? WHERE id = ?`,
          [now, now, allocationId]
        );

        await tx.run("UPDATE ambulances SET status = 'AVAILABLE', assigned_incident_id = NULL WHERE id = ?", [
          allocation.resource_id,
        ]);
        await tx.run("UPDATE police_units SET status = 'AVAILABLE', assigned_incident_id = NULL WHERE id = ?", [
          allocation.resource_id,
        ]);
        await tx.run("UPDATE fire_trucks SET status = 'AVAILABLE', assigned_incident_id = NULL WHERE id = ?", [
          allocation.resource_id,
        ]);
        await tx.run("UPDATE disaster_teams SET status = 'AVAILABLE', assigned_incident_id = NULL WHERE id = ?", [
          allocation.resource_id,
        ]);
      } else if (status === 'DECLINED') {
        await tx.run(`UPDATE allocations SET status = 'CANCELLED', updated_at = ? WHERE id = ?`, [now, allocationId]);
        await tx.run("UPDATE ambulances SET status = 'AVAILABLE', assigned_incident_id = NULL WHERE id = ?", [
          allocation.resource_id,
        ]);
        await tx.run("UPDATE police_units SET status = 'AVAILABLE', assigned_incident_id = NULL WHERE id = ?", [
          allocation.resource_id,
        ]);
        await tx.run("UPDATE fire_trucks SET status = 'AVAILABLE', assigned_incident_id = NULL WHERE id = ?", [
          allocation.resource_id,
        ]);
      } else {
        await tx.run(`UPDATE allocations SET status = ?, updated_at = ? WHERE id = ?`, [status, now, allocationId]);
      }
    });

    if (responderGps) {
      await this.updateResponderGps(
        allocation.resource_id,
        allocation.resource_kind,
        responderGps.latitude,
        responderGps.longitude
      );
    }

    await eventBus.publish({
      messageId: `msg-alloc-${Date.now()}`,
      correlationId: allocation.incident_id,
      timestamp: now,
      sender: allocation.agent_role,
      recipient: 'BROADCAST',
      eventType: AgentEventType.ROUTE_UPDATE,
      priority: 3,
      payload: {
        allocationId,
        incidentId: allocation.incident_id,
        resourceId: allocation.resource_id,
        status,
        timestamp: now,
      },
    });

    return true;
  }

  /**
   * Broadcasts live responder GPS telemetry from device to backend & WebSocket grid
   */
  public async updateResponderGps(
    unitId: string,
    unitKind: string,
    latitude: number,
    longitude: number,
    heading = 0,
    speedKmh = 45
  ): Promise<boolean> {
    const now = new Date().toISOString();

    await Promise.all([
      db.run('UPDATE ambulances SET latitude = ?, longitude = ?, updated_at = ? WHERE id = ?', [
        latitude,
        longitude,
        now,
        unitId,
      ]),
      db.run('UPDATE police_units SET latitude = ?, longitude = ?, updated_at = ? WHERE id = ?', [
        latitude,
        longitude,
        now,
        unitId,
      ]),
      db.run('UPDATE fire_trucks SET latitude = ?, longitude = ?, updated_at = ? WHERE id = ?', [
        latitude,
        longitude,
        now,
        unitId,
      ]),
      db.run('UPDATE disaster_teams SET base_latitude = ?, base_longitude = ?, updated_at = ? WHERE id = ?', [
        latitude,
        longitude,
        now,
        unitId,
      ]),
    ]);

    await eventBus.publish({
      messageId: `gps-${unitId}-${Date.now()}`,
      correlationId: unitId,
      timestamp: now,
      sender: 'SYSTEM',
      recipient: 'BROADCAST',
      eventType: AgentEventType.ROUTE_UPDATE,
      priority: 2,
      payload: {
        unitId,
        unitKind,
        currentLocation: { latitude, longitude },
        heading,
        speedKmh,
        updatedAt: now,
      },
    });

    return true;
  }
}

export const responderService = new ResponderService();
