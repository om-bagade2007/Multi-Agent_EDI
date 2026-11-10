import { db } from '../db/index.js';
import { eventBus } from './eventBus.js';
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
import { DisasterAgent } from '../../../agents/src/disaster/DisasterAgent.js';

export class DisasterService {
  private disasterAgent: DisasterAgent;

  constructor() {
    this.disasterAgent = new DisasterAgent(
      async (envelope) => eventBus.publish(envelope),
      (eventType, handler) => eventBus.subscribe(eventType, handler)
    );

    // Bind Database delegates
    this.disasterAgent.setDatabaseDelegates({
      queryTeams: () => this.getAllDisasterTeams(),
      assignTeam: (teamId, incidentId) => this.assignDisasterTeam(teamId, incidentId),
      queryShelters: () => this.getAllShelters(),
      allocateShelter: (shelterId, incidentId, count) => this.allocateShelterCapacity(shelterId, incidentId, count),
      createEvacuationZone: (zone) => this.createEvacuationZone(zone),
      logDecision: (log) => this.recordAgentLog(log),
    });

    this.disasterAgent.start().catch((err) => console.error('[DisasterService] Disaster Agent start failed:', err));
  }

  public getDisasterAgent(): DisasterAgent {
    return this.disasterAgent;
  }

  // --- DISASTER TEAMS DATA ACCESS ---

  public getAllDisasterTeams(): DisasterTeam[] {
    const rows = db.query('SELECT * FROM disaster_teams');
    return rows.map((r: any) => ({
      id: r.id,
      teamCode: r.team_code,
      teamType: r.team_type,
      name: r.name,
      headquarters: r.headquarters,
      baseLocation: {
        latitude: r.base_latitude,
        longitude: r.base_longitude,
      },
      memberCount: r.member_count,
      leaderName: r.leader_name,
      contactPhone: r.contact_phone,
      specializedEquipment: [
        'Heavy Hydraulic Cutters',
        'Canine Search Units',
        'Inflatable Rescue Boats',
        'Chemical Decontamination Tents',
        'Mobile Satellite Comms',
      ],
      status: r.status,
      assignedIncidentId: r.assigned_incident_id,
      updatedAt: r.updated_at,
    }));
  }

  public assignDisasterTeam(teamId: string, incidentId: string): boolean {
    const existing = db.queryOne('SELECT id FROM incidents WHERE id = ?', [incidentId]);
    const validIncidentId = existing ? incidentId : null;

    db.run(
      `UPDATE disaster_teams
       SET status = 'ASSIGNED', assigned_incident_id = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [validIncidentId, teamId]
    );

    // Insert allocation record
    if (validIncidentId) {
      db.run(
        `INSERT INTO allocations (id, incident_id, resource_kind, resource_id, agent_role, status, distance_km, estimated_arrival_minutes, notes)
         VALUES (?, ?, 'DISASTER_TEAM', ?, 'DISASTER', 'DISPATCHED', 8.5, 18, 'Mobilized under Civil Protection Command')`,
        [`alloc-disaster-${Date.now()}`, validIncidentId, teamId]
      );
    }

    return true;
  }

  // --- SHELTERS DATA ACCESS ---

  public getAllShelters(): Shelter[] {
    const rows = db.query('SELECT * FROM shelters ORDER BY name ASC');
    return rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      address: r.address,
      location: {
        latitude: r.latitude,
        longitude: r.longitude,
      },
      capacity: r.capacity,
      currentOccupancy: r.current_occupancy,
      availableCapacity: r.available_capacity,
      facilities: r.facilities ? JSON.parse(r.facilities) : [],
      contactPhone: r.contact_phone,
      isActive: r.is_active === 1,
      updatedAt: r.updated_at,
    }));
  }

  public allocateShelterCapacity(shelterId: string, incidentId: string, count: number): boolean {
    const shelter = db.queryOne('SELECT * FROM shelters WHERE id = ?', [shelterId]);
    if (!shelter) return false;

    const newOccupancy = Math.min(shelter.capacity, shelter.current_occupancy + count);
    const newAvailable = Math.max(0, shelter.capacity - newOccupancy);

    db.run(
      `UPDATE shelters
       SET current_occupancy = ?, available_capacity = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [newOccupancy, newAvailable, shelterId]
    );

    return true;
  }

  // --- EVACUATION ZONES DATA ACCESS ---

  public getActiveEvacuationZones(): EvacuationZone[] {
    const rows = db.query(`
      SELECT ez.*, s.name as shelter_name
      FROM evacuation_zones ez
      LEFT JOIN shelters s ON ez.designated_shelter_id = s.id
      ORDER BY ez.created_at DESC
    `);

    return rows.map((r: any) => ({
      id: r.id,
      incidentId: r.incident_id,
      name: r.name,
      radiusMeters: r.radius_meters,
      centerLocation: {
        latitude: r.center_latitude,
        longitude: r.center_longitude,
      },
      riskLevel: r.risk_level,
      designatedShelterId: r.designated_shelter_id,
      designatedShelterName: r.shelter_name,
      safeRouteDescription: r.safe_route_description,
      status: r.status,
      createdAt: r.created_at,
    }));
  }

  public createEvacuationZone(zone: EvacuationZone): boolean {
    const existingInc = db.queryOne('SELECT id FROM incidents WHERE id = ?', [zone.incidentId]);
    const validIncidentId = existingInc ? zone.incidentId : null;

    db.run(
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

  public recordAgentLog(log: AgentLog): void {
    const existingInc = log.incidentId ? db.queryOne('SELECT id FROM incidents WHERE id = ?', [log.incidentId]) : null;
    const validIncidentId = existingInc ? log.incidentId : null;

    db.run(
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
        log.conflictResolved ? 1 : 0,
        log.conflictResolutionDetails || null,
        log.timestamp || new Date().toISOString(),
      ]
    );
  }

  public getAgentActivityLogs(filters?: {
    agentRole?: string;
    incidentId?: string;
    conflictResolved?: boolean;
    limit?: number;
  }): AgentLog[] {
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
      params.push(filters.conflictResolved ? 1 : 0);
    }

    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(filters?.limit || 50);

    const rows = db.query(sql, params);
    return rows.map((r: any) => ({
      id: r.id,
      incidentId: r.incident_id,
      agentRole: r.agent_role,
      eventType: r.event_type,
      severityLevel: r.severity_level,
      summary: r.summary,
      decisionReason: r.decision_reason,
      inputPayload: r.input_payload ? JSON.parse(r.input_payload) : undefined,
      outputPayload: r.output_payload ? JSON.parse(r.output_payload) : undefined,
      executionDurationMs: r.execution_duration_ms,
      conflictResolved: r.conflict_resolved === 1,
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

    // Priority Score Formula:
    // (Severity * 20) + (ConfidenceScore * 0.5) + (isMassCasualty ? 30 : 0) + (timeWeight)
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

    // Log the conflict resolution
    this.recordAgentLog({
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

    // Broadcast conflict resolution event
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

