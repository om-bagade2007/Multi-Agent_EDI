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
   * Retrieves incidents (with optional status or citizen reporter filters)
   */
  public async getIncidents(filters?: {
    status?: string;
    limit?: number;
    reporterUserId?: string;
    reporterPhone?: string;
  }): Promise<Incident[]> {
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
    return rows.map((r) => this.mapRowToIncident(r));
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
  public async getIncidentById(id: string): Promise<{ incident: Incident | null; allocations: any[]; logs: any[] }> {
    const row = await db.queryOne('SELECT * FROM incidents WHERE id = ? OR tracking_number = ?', [id, id]);
    if (!row) {
      return { incident: null, allocations: [], logs: [] };
    }

    const incident = this.mapRowToIncident(row);
    const [allocations, logs] = await Promise.all([
      db.query('SELECT * FROM allocations WHERE incident_id = ? ORDER BY dispatched_at ASC', [incident.id]),
      db.query('SELECT * FROM agent_logs WHERE incident_id = ? ORDER BY created_at ASC', [incident.id]),
    ]);

    return { incident, allocations, logs };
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
