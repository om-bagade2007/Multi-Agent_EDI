import { db } from '../db/index.js';
import { eventBus } from './eventBus.js';
import { config } from '../config/index.js';
import {
  Incident,
  AgentEventType,
  MessageEnvelope,
  IncidentCreatedPayload,
  SeverityRating,
  IncidentType,
  calculateHaversineDistanceKm,
  isCoordinateInCoverageArea,
} from '@emergency/shared';
import { MasterCoordinatorAgent } from '@emergency/agents';
import { disasterService } from './disasterService.js';

export class IncidentService {
  private masterAgent: MasterCoordinatorAgent;

  constructor() {
    this.masterAgent = new MasterCoordinatorAgent(
      async (envelope) => eventBus.publish(envelope),
      (eventType, handler, options) => eventBus.subscribe(eventType, handler, options)
    );

    this.masterAgent.setCoverageMode(config.city.coverageMode);
    this.masterAgent.setThresholds({
      duplicateDistanceMeters: config.agentThresholds.duplicateDistanceMeters,
      duplicateTimeWindowMinutes: config.agentThresholds.duplicateTimeWindowMinutes,
    });
    this.masterAgent.setDatabaseDelegates({
      logDecision: (log) => disasterService.recordAgentLog(log),
      queryRecentIncidents: (sinceIso) => this.getRecentIncidentsForDuplicateCheck(sinceIso),
    });

    this.masterAgent.start().catch((err) => {
      console.error('[IncidentService] Failed to start Master Coordinator Agent:', err);
    });
  }

  public getMasterAgent(): MasterCoordinatorAgent {
    return this.masterAgent;
  }

  /**
   * Queries recent non-duplicate, non-rejected incidents from the database
   * so duplicate detection works across Cloud Run instances.
   */
  public async getRecentIncidentsForDuplicateCheck(sinceIso: string): Promise<Incident[]> {
    const timePredicate = db.isPostgres() ? 'created_at >= ?' : 'datetime(created_at) >= datetime(?)';
    const rows = await db.query(
      `SELECT * FROM incidents
       WHERE ${timePredicate}
         AND status NOT IN ('REJECTED', 'DUPLICATE', 'RESOLVED')
       ORDER BY created_at DESC
       LIMIT 200`,
      [sinceIso]
    );
    return rows.map((r) => this.mapRowToIncident(r));
  }

  /**
   * Creates a new incident report and initiates Master Agent verification & dispatch
   */
  public async createIncident(data: {
    type: IncidentType;
    title?: string;
    description: string;
    severity: SeverityRating;
    location: {
      latitude: number;
      longitude: number;
      address?: string;
      landmark?: string;
      accuracyMeters?: number;
    };
    reporter: {
      name?: string;
      phone?: string;
      ipAddress?: string;
      userAgent?: string;
      deviceId?: string;
      isRegisteredUser?: boolean;
      userId?: string;
    };
    mediaUrls?: string[];
    audioUrl?: string;
    submittedVia?: 'WEB_PORTAL' | 'MOBILE_APP' | 'OPERATOR_SOS' | 'EXTERNAL_API';
  }): Promise<Incident> {
    const id = `inc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const trackingNumber = `AEGIS-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const now = new Date().toISOString();

    const incident: Incident = {
      id,
      trackingNumber,
      type: data.type,
      title: data.title || `${data.type.replace(/_/g, ' ')} Emergency Report`,
      description: data.description,
      severity: data.severity,
      location: data.location,
      reporter: {
        name: data.reporter.name || 'Anonymous',
        phone: data.reporter.phone || '',
        ipAddress: data.reporter.ipAddress || '',
        userAgent: data.reporter.userAgent || '',
        isRegisteredUser: Boolean(data.reporter.isRegisteredUser),
        userId: data.reporter.userId,
      },
      mediaUrls: data.mediaUrls || [],
      audioUrl: data.audioUrl,
      status: 'VERIFYING',
      confidenceScore: 0,
      activatedAgents: [],
      createdAt: now,
      updatedAt: now,
    };

    // 1. Evaluate via Master Coordinator Agent
    const evaluation = await this.masterAgent.evaluateIncident(incident);
    incident.confidenceScore = evaluation.confidenceScore;
    incident.activatedAgents = evaluation.activatedAgents;

    if (evaluation.isDuplicate) {
      incident.status = 'DUPLICATE';
      incident.verificationDetails = {
        isDuplicate: true,
        duplicateOfIncidentId: evaluation.duplicateOfId,
        locationSanityPassed: true,
        rateLimitPassed: true,
        verificationNotes: evaluation.reasons.join('; '),
        verifiedAt: now,
      };
    } else if (!evaluation.isGenuine) {
      incident.status = 'SUSPICIOUS';
      incident.verificationDetails = {
        isDuplicate: false,
        locationSanityPassed: false,
        rateLimitPassed: true,
        verificationNotes: evaluation.reasons.join('; '),
        verifiedAt: now,
      };
    } else {
      incident.status = 'VERIFIED';
      incident.verificationDetails = {
        isDuplicate: false,
        locationSanityPassed: true,
        rateLimitPassed: true,
        verificationNotes: evaluation.reasons.join('; '),
        verifiedAt: now,
      };
    }

    // 2. Persist in Database atomically with initial decision log
    await db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO incidents (
          id, tracking_number, type, title, description, severity, latitude, longitude,
          address, landmark, reporter_name, reporter_phone, reporter_ip, reporter_user_id, media_urls, audio_url,
          status, confidence_score, is_duplicate, duplicate_of_id, activated_agents, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          incident.id,
          incident.trackingNumber,
          incident.type,
          incident.title,
          incident.description,
          incident.severity,
          incident.location.latitude,
          incident.location.longitude,
          incident.location.address || '',
          incident.location.landmark || '',
          incident.reporter.name || '',
          incident.reporter.phone || '',
          incident.reporter.ipAddress || '',
          incident.reporter.userId || null,
          JSON.stringify(incident.mediaUrls || []),
          incident.audioUrl || '',
          incident.status,
          incident.confidenceScore,
          db.bool(Boolean(evaluation.isDuplicate)),
          evaluation.duplicateOfId || null,
          JSON.stringify(incident.activatedAgents),
          incident.createdAt,
          incident.updatedAt,
        ]
      );

      await tx.run(
        `INSERT INTO agent_logs (
          id, incident_id, agent_role, event_type, severity_level, summary, decision_reason,
          input_payload, output_payload, execution_duration_ms, conflict_resolved
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          incident.id,
          'MASTER',
          'INCIDENT_EVALUATION',
          incident.severity,
          `Incident ${incident.trackingNumber} classified as ${incident.status}`,
          evaluation.reasons.join(' | '),
          JSON.stringify({ type: incident.type, severity: incident.severity, location: incident.location }),
          JSON.stringify(evaluation),
          15,
          db.bool(false),
        ]
      );
    });

    // 3. Publish to event bus for real-time WebSocket streaming & agent activation
    const envelope: MessageEnvelope<IncidentCreatedPayload> = {
      messageId: `msg-inc-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      correlationId: incident.id,
      timestamp: now,
      sender: 'API_GATEWAY',
      recipient: 'MASTER',
      eventType: AgentEventType.INCIDENT_CREATED,
      priority: incident.severity,
      payload: {
        incident,
        submittedVia: data.submittedVia || 'WEB_PORTAL',
      },
    };

    await eventBus.publish(envelope);

    return incident;
  }

  /**
   * Resolves an incident, releases assigned fleet units, restores parent station counts,
   * records an audit trail entry, and clears it from active duplicate tracking.
   */
  public async resolveIncident(id: string, operatorId = 'operator-command'): Promise<Incident | null> {
    const row = await db.queryOne('SELECT * FROM incidents WHERE id = ? OR tracking_number = ?', [id, id]);
    if (!row) return null;

    const now = new Date().toISOString();
    await db.transaction(async (tx) => {
      const [assignedAmbs, assignedPol, assignedFire] = await Promise.all([
        tx.query<{ hospital_id: string }>('SELECT hospital_id FROM ambulances WHERE assigned_incident_id = ?', [row.id]),
        tx.query<{ station_id: string }>('SELECT station_id FROM police_units WHERE assigned_incident_id = ?', [row.id]),
        tx.query<{ station_id: string }>('SELECT station_id FROM fire_trucks WHERE assigned_incident_id = ?', [row.id]),
      ]);

      await tx.run("UPDATE incidents SET status = 'RESOLVED', resolved_at = ?, updated_at = ? WHERE id = ?", [
        now,
        now,
        row.id,
      ]);
      await tx.run(
        "UPDATE allocations SET status = 'COMPLETED', completed_at = ?, updated_at = ? WHERE incident_id = ? AND status NOT IN ('COMPLETED', 'CANCELLED', 'FAILED')",
        [now, now, row.id]
      );
      await tx.run("UPDATE ambulances SET status = 'AVAILABLE', assigned_incident_id = NULL WHERE assigned_incident_id = ?", [
        row.id,
      ]);
      await tx.run("UPDATE police_units SET status = 'AVAILABLE', assigned_incident_id = NULL WHERE assigned_incident_id = ?", [
        row.id,
      ]);
      await tx.run("UPDATE fire_trucks SET status = 'AVAILABLE', assigned_incident_id = NULL WHERE assigned_incident_id = ?", [
        row.id,
      ]);
      await tx.run("UPDATE disaster_teams SET status = 'AVAILABLE', assigned_incident_id = NULL WHERE assigned_incident_id = ?", [
        row.id,
      ]);

      const countByKey = <T extends Record<string, string>>(items: T[], key: keyof T) => {
        const counts = new Map<string, number>();
        for (const item of items) {
          const idVal = item[key];
          if (idVal) counts.set(idVal, (counts.get(idVal) || 0) + 1);
        }
        return counts;
      };

      for (const [hospId, count] of countByKey(assignedAmbs, 'hospital_id').entries()) {
        await tx.run(
          `UPDATE hospitals
           SET available_ambulances = CASE WHEN available_ambulances + ? > total_ambulances THEN total_ambulances ELSE available_ambulances + ? END
           WHERE id = ?`,
          [count, count, hospId]
        );
      }

      for (const [stationId, count] of countByKey(assignedPol, 'station_id').entries()) {
        await tx.run(
          `UPDATE police_stations
           SET available_units = CASE WHEN available_units + ? > total_units THEN total_units ELSE available_units + ? END
           WHERE id = ?`,
          [count, count, stationId]
        );
      }

      for (const [stationId, count] of countByKey(assignedFire, 'station_id').entries()) {
        await tx.run(
          `UPDATE fire_stations
           SET available_trucks = CASE WHEN available_trucks + ? > total_trucks THEN total_trucks ELSE available_trucks + ? END
           WHERE id = ?`,
          [count, count, stationId]
        );
      }

      await tx.run(
        `INSERT INTO audit_logs (id, user_email, action, resource_type, resource_id, status)
         VALUES (?, ?, 'INCIDENT_RESOLVED', 'INCIDENT', ?, 'SUCCESS')`,
        [`audit-resolve-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`, operatorId, row.id]
      );
    });

    await eventBus.publish({
      messageId: `msg-resolved-${Date.now()}`,
      correlationId: row.id,
      timestamp: now,
      sender: 'MASTER',
      recipient: 'BROADCAST',
      eventType: AgentEventType.INCIDENT_RESOLVED,
      priority: 2,
      payload: { incidentId: row.id, trackingNumber: row.tracking_number, resolvedAt: now },
    });

    const updated = await db.queryOne('SELECT * FROM incidents WHERE id = ?', [row.id]);
    return updated ? this.mapRowToIncident(updated) : null;
  }

  public resetCoordinatorState(): void {
    this.masterAgent.resetState();
  }

  /**
   * Waits briefly for autonomous agents (Hospital/Police/Fire/Disaster) to persist
   * initial dispatch allocations after an incident is verified.
   */
  public async waitForInitialAllocations(incidentId: string, maxWaitMs = 450): Promise<any[]> {
    const started = Date.now();
    while (Date.now() - started < maxWaitMs) {
      const rows = await db.query('SELECT * FROM allocations WHERE incident_id = ? ORDER BY estimated_arrival_minutes ASC, dispatched_at ASC', [
        incidentId,
      ]);
      if (rows.length > 0) return rows;
      await new Promise((resolve) => setTimeout(resolve, 90));
    }
    return db.query('SELECT * FROM allocations WHERE incident_id = ? ORDER BY estimated_arrival_minutes ASC, dispatched_at ASC', [
      incidentId,
    ]);
  }

  /**
   * Enriches allocations with readable call signs / station names and computes
   * nearest-unit ETA summary for citizen feedback and tracking.
   */
  public async enrichAllocationsAndEta(
    incident: Incident,
    allocations: any[]
  ): Promise<{ allocations: any[]; dispatchSummary: any }> {
    const resolvedStatus = ['RESOLVED', 'REJECTED', 'DUPLICATE'].includes(incident.status);

    const enriched = await Promise.all(
      allocations.map(async (alloc) => {
        const kind = alloc.resource_kind || '';
        const resourceId = alloc.resource_id || '';
        let callSign = resourceId;
        let stationName = '';

        if (kind === 'AMBULANCE') {
          const unit = await db.queryOne<{ call_sign: string; name?: string }>(
            'SELECT a.call_sign, h.name FROM ambulances a LEFT JOIN hospitals h ON a.hospital_id = h.id WHERE a.id = ?',
            [resourceId]
          );
          if (unit) {
            callSign = unit.call_sign || resourceId;
            stationName = unit.name || '';
          }
        } else if (kind === 'POLICE_UNIT') {
          const unit = await db.queryOne<{ call_sign: string; name?: string }>(
            'SELECT p.call_sign, s.name FROM police_units p LEFT JOIN police_stations s ON p.station_id = s.id WHERE p.id = ?',
            [resourceId]
          );
          if (unit) {
            callSign = unit.call_sign || resourceId;
            stationName = unit.name || '';
          }
        } else if (kind === 'FIRE_TRUCK') {
          const unit = await db.queryOne<{ call_sign: string; name?: string }>(
            'SELECT f.call_sign, s.name FROM fire_trucks f LEFT JOIN fire_stations s ON f.station_id = s.id WHERE f.id = ?',
            [resourceId]
          );
          if (unit) {
            callSign = unit.call_sign || resourceId;
            stationName = unit.name || '';
          }
        } else if (kind === 'DISASTER_TEAM') {
          const team = await db.queryOne<{ team_code: string; name?: string }>(
            'SELECT team_code, name FROM disaster_teams WHERE id = ?',
            [resourceId]
          );
          if (team) {
            callSign = team.team_code || resourceId;
            stationName = team.name || '';
          }
        }

        return {
          ...alloc,
          call_sign: callSign,
          station_name: stationName,
          estimatedArrivalMinutes: Number(alloc.estimated_arrival_minutes || 0),
          distanceKm: Number(alloc.distance_km || 0),
        };
      })
    );

    const activeUnits = enriched.filter((a) => !['CANCELLED', 'FAILED'].includes(a.status));
    if (activeUnits.length > 0) {
      const sorted = [...activeUnits].sort(
        (a, b) => Number(a.estimated_arrival_minutes || 999) - Number(b.estimated_arrival_minutes || 999)
      );
      const fastest = sorted[0];
      const etaMinutes = Math.max(1, Number(fastest.estimated_arrival_minutes || 2));
      const distanceKm = Number(Number(fastest.distance_km || 0).toFixed(2));
      return {
        allocations: enriched,
        dispatchSummary: {
          nearestUnit: fastest.call_sign || fastest.resource_kind,
          nearestKind: fastest.resource_kind,
          stationName: fastest.station_name || '',
          etaMinutes,
          distanceKm,
          totalUnitsDispatched: activeUnits.length,
          isEstimated: false,
          units: sorted.map((u) => ({
            id: u.id,
            kind: u.resource_kind,
            callSign: u.call_sign,
            stationName: u.station_name,
            etaMinutes: Math.max(1, Number(u.estimated_arrival_minutes || 2)),
            distanceKm: Number(Number(u.distance_km || 0).toFixed(2)),
            status: u.status,
          })),
        },
      };
    }

    if (
      ['RESOLVED', 'REJECTED', 'DUPLICATE', 'SUSPICIOUS'].includes(incident.status) ||
      !isCoordinateInCoverageArea(incident.location.latitude, incident.location.longitude, {
        mode: config.city.coverageMode,
      })
    ) {
      return { allocations: enriched, dispatchSummary: null };
    }

    // Fallback: compute instant nearest available help estimate from nearby stations/units
    const [ambulances, policeUnits, fireTrucks] = await Promise.all([
      db.query<{ id: string; call_sign: string; latitude: number; longitude: number; name?: string }>(
        "SELECT a.id, a.call_sign, a.latitude, a.longitude, h.name FROM ambulances a LEFT JOIN hospitals h ON a.hospital_id = h.id WHERE a.status = 'AVAILABLE'"
      ),
      db.query<{ id: string; call_sign: string; latitude: number; longitude: number; name?: string }>(
        "SELECT p.id, p.call_sign, p.latitude, p.longitude, s.name FROM police_units p LEFT JOIN police_stations s ON p.station_id = s.id WHERE p.status = 'AVAILABLE'"
      ),
      db.query<{ id: string; call_sign: string; latitude: number; longitude: number; name?: string }>(
        "SELECT f.id, f.call_sign, f.latitude, f.longitude, s.name FROM fire_trucks f LEFT JOIN fire_stations s ON f.station_id = s.id WHERE f.status = 'AVAILABLE'"
      ),
    ]);

    const candidates = [
      ...ambulances.map((u) => ({ ...u, kind: 'AMBULANCE' })),
      ...policeUnits.map((u) => ({ ...u, kind: 'POLICE_UNIT' })),
      ...fireTrucks.map((u) => ({ ...u, kind: 'FIRE_TRUCK' })),
    ];

    let best: { callSign: string; kind: string; stationName: string; distanceKm: number; etaMinutes: number } | null = null;
    for (const c of candidates) {
      const distKm = calculateHaversineDistanceKm(
        incident.location.latitude,
        incident.location.longitude,
        Number(c.latitude),
        Number(c.longitude)
      );
      if (!best || distKm < best.distanceKm) {
        best = {
          callSign: c.call_sign,
          kind: c.kind,
          stationName: c.name || '',
          distanceKm: Number(distKm.toFixed(2)),
          etaMinutes: Math.max(2, Math.round((distKm / 30) * 60)),
        };
      }
    }

    return {
      allocations: enriched,
      dispatchSummary: best
        ? {
            nearestUnit: best.callSign,
            nearestKind: best.kind,
            stationName: best.stationName,
            etaMinutes: best.etaMinutes,
            distanceKm: best.distanceKm,
            totalUnitsDispatched: 0,
            isEstimated: true,
            units: [],
          }
        : null,
    };
  }

  /**
   * Retrieves incidents (with optional status or citizen reporter filters)
   */
  public async getIncidents(filters?: {
    status?: string;
    limit?: number;
    reporterUserId?: string;
    reporterPhone?: string;
  }): Promise<any[]> {
    let sql = 'SELECT * FROM incidents';
    const conditions: string[] = [];
    const params: any[] = [];

    if (filters?.status) {
      conditions.push('status = ?');
      params.push(filters.status);
    }

    if (filters?.reporterUserId) {
      const cleanPhone = filters.reporterPhone?.trim() || '';
      if (cleanPhone) {
        conditions.push('(reporter_user_id = ? OR (reporter_user_id IS NULL AND reporter_phone = ?))');
        params.push(filters.reporterUserId, cleanPhone);
      } else {
        conditions.push('reporter_user_id = ?');
        params.push(filters.reporterUserId);
      }
    }

    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }

    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(filters?.limit || 50);

    const rows = await db.query(sql, params);
    const incidents = rows.map((r) => this.mapRowToIncident(r));
    if (incidents.length === 0) return [];

    const placeholders = incidents.map(() => '?').join(',');
    const allocRows = await db.query(
      `SELECT * FROM allocations WHERE incident_id IN (${placeholders}) ORDER BY estimated_arrival_minutes ASC, dispatched_at ASC`,
      incidents.map((i) => i.id)
    );
    const allocMap = new Map<string, any[]>();
    for (const row of allocRows) {
      const list = allocMap.get(row.incident_id) || [];
      list.push(row);
      allocMap.set(row.incident_id, list);
    }

    return Promise.all(
      incidents.map(async (inc) => {
        const incAllocs = allocMap.get(inc.id) || [];
        if (incAllocs.length === 0 && ['RESOLVED', 'REJECTED', 'DUPLICATE'].includes(inc.status)) {
          return inc;
        }
        const { allocations: enrichedAllocs, dispatchSummary } = await this.enrichAllocationsAndEta(inc, incAllocs);
        return {
          ...inc,
          allocations: enrichedAllocs,
          dispatchSummary,
        };
      })
    );
  }

  /**
   * Retrieves suspicious incidents awaiting manual review
   */
  public async getReviewQueue(): Promise<Incident[]> {
    const rows = await db.query("SELECT * FROM incidents WHERE status = 'SUSPICIOUS' ORDER BY created_at DESC");
    return rows.map((r) => this.mapRowToIncident(r));
  }

  /**
   * Retrieves single incident with allocations and agent logs
   */
  public async getIncidentById(
    id: string
  ): Promise<{ incident: Incident | null; allocations: any[]; logs: any[]; dispatchSummary: any }> {
    const row = await db.queryOne('SELECT * FROM incidents WHERE id = ? OR tracking_number = ?', [id, id]);
    if (!row) {
      return { incident: null, allocations: [], logs: [], dispatchSummary: null };
    }

    const incident = this.mapRowToIncident(row);
    const [rawAllocations, logs] = await Promise.all([
      db.query('SELECT * FROM allocations WHERE incident_id = ? ORDER BY estimated_arrival_minutes ASC, dispatched_at ASC', [
        incident.id,
      ]),
      db.query('SELECT * FROM agent_logs WHERE incident_id = ? ORDER BY created_at ASC', [incident.id]),
    ]);

    const { allocations, dispatchSummary } = await this.enrichAllocationsAndEta(incident, rawAllocations);

    return { incident, allocations, logs, dispatchSummary };
  }

  /**
   * Reviews and overrides a suspicious incident
   */
  public async reviewIncident(
    id: string,
    action: 'APPROVE' | 'REJECT',
    operatorId = 'operator-admin',
    notes?: string
  ): Promise<Incident | null> {
    const row = await db.queryOne('SELECT * FROM incidents WHERE id = ?', [id]);
    if (!row) return null;

    const incident = this.mapRowToIncident(row);
    await this.masterAgent.handleManualReviewAction(incident, action, operatorId, notes);

    await db.run(
      'UPDATE incidents SET status = ?, confidence_score = ?, activated_agents = ?, updated_at = ? WHERE id = ?',
      [
        incident.status,
        incident.confidenceScore,
        JSON.stringify(incident.activatedAgents),
        new Date().toISOString(),
        incident.id,
      ]
    );

    const user = await db.queryOne<{ id: string; email: string }>(
      'SELECT id, email FROM users WHERE id = ? OR email = ?',
      [operatorId, operatorId]
    );
    const validUserId = user ? user.id : null;
    const userEmail = user ? user.email : operatorId;

    await db.run(
      'INSERT INTO audit_logs (id, user_id, user_email, action, resource_type, resource_id, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        `audit-review-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        validUserId,
        userEmail,
        `INCIDENT_MANUAL_REVIEW_${action}`,
        'INCIDENT',
        incident.id,
        'SUCCESS',
      ]
    );

    return incident;
  }

  private mapRowToIncident(row: any): Incident {
    const mediaUrls = db.parseJson<string[]>(row.media_urls, []);
    const activatedAgents = db.parseJson<any[]>(row.activated_agents, []);
    const toIso = (val: any) => (val instanceof Date ? val.toISOString() : val);

    return {
      id: row.id,
      trackingNumber: row.tracking_number,
      type: row.type,
      title: row.title,
      description: row.description,
      severity: row.severity,
      location: {
        latitude: Number(row.latitude),
        longitude: Number(row.longitude),
        address: row.address,
        landmark: row.landmark,
      },
      reporter: {
        name: row.reporter_name,
        phone: row.reporter_phone,
        ipAddress: row.reporter_ip,
        isRegisteredUser: Boolean(row.reporter_user_id),
        userId: row.reporter_user_id,
      },
      mediaUrls,
      audioUrl: row.audio_url,
      status: row.status,
      confidenceScore: Number(row.confidence_score),
      activatedAgents,
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at),
      resolvedAt: toIso(row.resolved_at),
    };
  }
}

export const incidentService = new IncidentService();
