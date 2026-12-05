import { db } from '../db/index.js';
import { eventBus } from './eventBus.js';
import { routingService } from './routingService.js';
import {
  DisasterTeam,
  Shelter,
  EvacuationZone,
  AgentLog,
  ConflictResolutionRecord,
  ResourceKind,
  Incident,
  AgentEventType,
} from '@emergency/shared';
import { DisasterAgent, DisasterTeamAssignmentDetails } from '@emergency/agents';

export class DisasterService {
  private disasterAgent: DisasterAgent;

  constructor() {
    this.disasterAgent = new DisasterAgent(
      async (envelope) => eventBus.publish(envelope),
      (eventType, handler, options) => eventBus.subscribe(eventType, handler, options)
    );

    // Bind Database delegates
    this.disasterAgent.setDatabaseDelegates({
      queryTeams: () => this.getAllDisasterTeams(),
      assignTeam: (teamId, incidentId, details) => this.assignDisasterTeam(teamId, incidentId, details),
      queryShelters: () => this.getAllShelters(),
      allocateShelter: (shelterId, incidentId, count) => this.allocateShelterCapacity(shelterId, incidentId, count),
      createEvacuationZone: (zone) => this.createEvacuationZone(zone),
      logDecision: (log) => this.recordAgentLog(log),
      resolveRoadRoute: (sLat, sLng, eLat, eLng, type) =>
        routingService.getRoadRoute(sLat, sLng, eLat, eLng, type || 'DISASTER_TEAM'),
    });

    this.disasterAgent.start().catch((err) => console.error('[DisasterService] Disaster Agent start failed:', err));
  }

  public getDisasterAgent(): DisasterAgent {
    return this.disasterAgent;
  }

  // --- DISASTER TEAMS DATA ACCESS ---

  public async getAllDisasterTeams(): Promise<DisasterTeam[]> {
    const rows = await db.query('SELECT * FROM disaster_teams');
    return rows.map((r: any) => ({
      id: r.id,
      teamCode: r.team_code,
      teamType: r.team_type,
      name: r.name,
      headquarters: r.headquarters,
      baseLocation: {
        latitude: Number(r.base_latitude),
        longitude: Number(r.base_longitude),
      },
      memberCount: r.member_count,
      leaderName: r.leader_name,
      contactPhone: r.contact_phone,
      specializedEquipment:
        r.team_type === 'NDRF_BATTALION'
          ? [
              'Heavy Hydraulic Cutters',
              'Canine Search Units',
              'Inflatable Rescue Boats',
              'Chemical Decontamination Tents',
              'Mobile Satellite Comms',
            ]
          : [
              'High-angle Rope Rescue Kits',
              'Structural Acoustic Sensors',
              'Mass Casualty Trauma Kits',
              'Portable Water Purification Systems',
            ],
      status: r.status,
      assignedIncidentId: r.assigned_incident_id,
      updatedAt: r.updated_at,
    }));
  }

  public async assignDisasterTeam(
    teamId: string,
    incidentId: string,
    details?: DisasterTeamAssignmentDetails
  ): Promise<boolean> {
    return db.transaction(async (tx) => {
      const existing = await tx.queryOne('SELECT id FROM incidents WHERE id = ?', [incidentId]);
      const validIncidentId = existing ? incidentId : null;

      const res = await tx.run(
        `UPDATE disaster_teams
         SET status = 'ASSIGNED', assigned_incident_id = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [validIncidentId, teamId]
      );

      if (res.changes === 0) return false;

      if (validIncidentId) {
        const serializedRoute =
          details?.routeGeometry && details.routeGeometry.length > 0
            ? JSON.stringify(details.routeGeometry)
            : null;
        await tx.run(
          `INSERT INTO allocations (
             id, incident_id, resource_kind, resource_id, agent_role, status,
             distance_km, estimated_arrival_minutes, route_geometry, notes
           )
           VALUES (?, ?, 'DISASTER_TEAM', ?, 'DISASTER', 'DISPATCHED', ?, ?, ?, ?)`,
          [
            `alloc-disaster-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            validIncidentId,
            teamId,
            details?.distanceKm ?? 8.5,
            details?.estimatedArrivalMinutes ?? 18,
            serializedRoute,
            details?.notes || 'Mobilized under Civil Protection Command',
          ]
        );
      }

      return true;
    });
  }

  // --- SHELTERS DATA ACCESS ---

  public async getAllShelters(): Promise<Shelter[]> {
    const rows = await db.query('SELECT * FROM shelters ORDER BY name ASC');
    return rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      address: r.address,
      location: {
        latitude: Number(r.latitude),
        longitude: Number(r.longitude),
      },
      capacity: r.capacity,
      currentOccupancy: r.current_occupancy,
      availableCapacity: r.available_capacity,
      facilities: db.parseJson<string[]>(r.facilities, []),
      contactPhone: r.contact_phone,
      isActive: Boolean(r.is_active),
      updatedAt: r.updated_at,
    }));
  }

  public async allocateShelterCapacity(shelterId: string, _incidentId: string, count: number): Promise<boolean> {
    return db.transaction(async (tx) => {
      const selectSql = db.isPostgres()
        ? 'SELECT * FROM shelters WHERE id = ? FOR UPDATE'
        : 'SELECT * FROM shelters WHERE id = ?';
      const shelter = await tx.queryOne(selectSql, [shelterId]);
      if (!shelter) return false;

      const newOccupancy = Math.min(shelter.capacity, shelter.current_occupancy + count);
      const newAvailable = Math.max(0, shelter.capacity - newOccupancy);

      await tx.run(
        `UPDATE shelters
         SET current_occupancy = ?, available_capacity = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [newOccupancy, newAvailable, shelterId]
      );

      return true;
    });
  }

  // --- EVACUATION ZONES DATA ACCESS ---

  public async getActiveEvacuationZones(): Promise<EvacuationZone[]> {
    const rows = await db.query(`
      SELECT ez.*, s.name as shelter_name
      FROM evacuation_zones ez
      LEFT JOIN shelters s ON ez.designated_shelter_id = s.id
      ORDER BY ez.created_at DESC
    `);

    return rows.map((r: any) => ({
      id: r.id,
      incidentId: r.incident_id,
      name: r.name,
      radiusMeters: Number(r.radius_meters),
      centerLocation: {
        latitude: Number(r.center_latitude),
        longitude: Number(r.center_longitude),
      },
      riskLevel: r.risk_level,
      designatedShelterId: r.designated_shelter_id,
      designatedShelterName: r.shelter_name,
      safeRouteDescription: r.safe_route_description,
      status: r.status,
      createdAt: r.created_at,
    }));
  }

  public async createEvacuationZone(zone: EvacuationZone): Promise<boolean> {
    const existingInc = await db.queryOne('SELECT id FROM incidents WHERE id = ?', [zone.incidentId]);
    const validIncidentId = existingInc ? zone.incidentId : null;

    await db.run(
      `INSERT INTO evacuation_zones (
        id, incident_id, name, radius_meters, center_latitude, center_longitude,
        risk_level, designated_shelter_id, safe_route_description, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        zone.id,
        validIncidentId,
        zone.name,
        zone.radiusMeters,
        zone.centerLocation.latitude,
        zone.centerLocation.longitude,
        zone.riskLevel,
        zone.designatedShelterId || null,
        zone.safeRouteDescription || 'Follow designated high-capacity evacuation corridor',
        zone.status,
        zone.createdAt,
      ]
    );

    return true;
  }

  // --- AGENT ACTIVITY & EXPLAINABILITY LOGGING ---

  public async recordAgentLog(log: AgentLog): Promise<void> {
    const existingInc = log.incidentId
      ? await db.queryOne('SELECT id FROM incidents WHERE id = ?', [log.incidentId])
      : null;
    const validIncidentId = existingInc ? log.incidentId : null;

    await db.run(
      `INSERT INTO agent_logs (
        id, incident_id, agent_role, event_type, severity_level, summary,
        decision_reason, input_payload, output_payload, execution_duration_ms,
        conflict_resolved, conflict_resolution_details, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        log.id,
        validIncidentId,
        log.agentRole,
        log.eventType,
        log.severityLevel || null,
        log.summary,
        log.decisionReason,
        log.inputPayload ? JSON.stringify(log.inputPayload) : null,
        log.outputPayload ? JSON.stringify(log.outputPayload) : null,
        log.executionDurationMs || 0,
        db.bool(Boolean(log.conflictResolved)),
        log.conflictResolutionDetails || null,
        log.timestamp || new Date().toISOString(),
      ]
    );
  }

  public async getAgentActivityLogs(filters?: {
    agentRole?: string;
    incidentId?: string;
    conflictResolved?: boolean;
    limit?: number;
  }): Promise<AgentLog[]> {
    let sql = 'SELECT * FROM agent_logs WHERE 1=1';
    const params: any[] = [];

    if (filters?.agentRole) {
      sql += ' AND agent_role = ?';
      params.push(filters.agentRole);
    }
    if (filters?.incidentId) {
      sql += ' AND incident_id = ?';
      params.push(filters.incidentId);
    }
    if (filters?.conflictResolved !== undefined) {
      sql += ' AND conflict_resolved = ?';
      params.push(db.bool(filters.conflictResolved));
    }

    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(filters?.limit || 50);

    const rows = await db.query(sql, params);
    return rows.map((r: any) => ({
      id: r.id,
      incidentId: r.incident_id,
      agentRole: r.agent_role,
      eventType: r.event_type,
      severityLevel: r.severity_level,
      summary: r.summary,
      decisionReason: r.decision_reason,
      inputPayload: db.parseJson(r.input_payload, undefined),
      outputPayload: db.parseJson(r.output_payload, undefined),
      executionDurationMs: r.execution_duration_ms,
      conflictResolved: Boolean(r.conflict_resolved),
      conflictResolutionDetails: r.conflict_resolution_details,
      timestamp: r.created_at,
    }));
  }

  // --- RESOURCE CONFLICT RESOLUTION ---

  public async resolveConflict(
    incidentA: Incident,
    incidentB: Incident,
    resourceKind: ResourceKind,
    resourceId: string
  ): Promise<ConflictResolutionRecord> {
    const startTime = Date.now();

    const isMassCasualtyA = incidentA.severity === 5 || ['BUILDING_COLLAPSE', 'NATURAL_DISASTER'].includes(incidentA.type);
    const isMassCasualtyB = incidentB.severity === 5 || ['BUILDING_COLLAPSE', 'NATURAL_DISASTER'].includes(incidentB.type);

    const scoreA = incidentA.severity * 20 + incidentA.confidenceScore * 0.5 + (isMassCasualtyA ? 30 : 0);
    const scoreB = incidentB.severity * 20 + incidentB.confidenceScore * 0.5 + (isMassCasualtyB ? 30 : 0);

    const winner = scoreA >= scoreB ? incidentA : incidentB;
    const loser = scoreA >= scoreB ? incidentB : incidentA;
    const winnerScore = Math.max(scoreA, scoreB);
    const loserScore = Math.min(scoreA, scoreB);

    const resolutionReason = `Priority algorithm awarded ${resourceKind} (${resourceId}) to ${winner.trackingNumber} [Score: ${winnerScore.toFixed(1)}] over ${loser.trackingNumber} [Score: ${loserScore.toFixed(1)}]. Factors: Severity difference (${winner.severity} vs ${loser.severity}), confidence score, and catastrophic hazard classification.`;

    const fallbackAction = `Triggered secondary unit reroute / mutual-aid reserve allocation for lower-priority incident ${loser.trackingNumber}.`;

    const record: ConflictResolutionRecord = {
      id: `conflict-${Date.now()}`,
      resourceKind,
      resourceId,
      competingIncidents: [
        {
          incidentId: incidentA.id,
          trackingNumber: incidentA.trackingNumber,
          severity: incidentA.severity,
          confidenceScore: incidentA.confidenceScore,
          isMassCasualty: isMassCasualtyA,
          priorityScore: scoreA,
        },
        {
          incidentId: incidentB.id,
          trackingNumber: incidentB.trackingNumber,
          severity: incidentB.severity,
          confidenceScore: incidentB.confidenceScore,
          isMassCasualty: isMassCasualtyB,
          priorityScore: scoreB,
        },
      ],
      winningIncidentId: winner.id,
      resolutionReason,
      fallbackAction,
      resolvedAt: new Date().toISOString(),
    };

    await this.recordAgentLog({
      id: `log-conflict-${Date.now()}`,
      incidentId: winner.id,
      agentRole: 'MASTER',
      eventType: AgentEventType.CONFLICT_DETECTED,
      severityLevel: winner.severity,
      summary: `Resource Conflict Resolved: ${resourceKind} awarded to ${winner.trackingNumber}`,
      decisionReason: resolutionReason,
      inputPayload: {
        competingIncidents: [incidentA.trackingNumber, incidentB.trackingNumber],
        resourceId,
      },
      outputPayload: {
        winner: winner.trackingNumber,
        loser: loser.trackingNumber,
        fallbackAction,
      },
      executionDurationMs: Date.now() - startTime,
      conflictResolved: true,
      conflictResolutionDetails: resolutionReason,
      timestamp: new Date().toISOString(),
    });

    await eventBus.publish({
      messageId: `msg-conflict-${Date.now()}`,
      correlationId: winner.id,
      timestamp: new Date().toISOString(),
      sender: 'MASTER',
      recipient: 'BROADCAST',
      eventType: AgentEventType.CONFLICT_DETECTED,
      priority: 5,
      payload: record,
    });

    return record;
  }
}

export const disasterService = new DisasterService();
