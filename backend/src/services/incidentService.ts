import { db } from '../db/index.js';
import { eventBus } from './eventBus.js';
import {
  Incident,
  AgentEventType,
  MessageEnvelope,
  IncidentCreatedPayload,
  SeverityRating,
  IncidentType,
} from '@emergency/shared';
import { MasterCoordinatorAgent } from '../../../agents/src/master/MasterCoordinatorAgent.js';

import { disasterService } from './disasterService.js';

export class IncidentService {
  private masterAgent: MasterCoordinatorAgent;

  constructor() {
    this.masterAgent = new MasterCoordinatorAgent(
      async (envelope) => eventBus.publish(envelope),
      (eventType, handler) => eventBus.subscribe(eventType, handler)
    );

    this.masterAgent.setDatabaseDelegates({
      logDecision: (log) => disasterService.recordAgentLog(log),
    });

    this.masterAgent.start().catch((err) => {
      console.error('[IncidentService] Failed to start Master Coordinator Agent:', err);
    });
  }

  public getMasterAgent(): MasterCoordinatorAgent {
    return this.masterAgent;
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
        isRegisteredUser: false,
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

    // 2. Persist in Database
    db.run(
      `INSERT INTO incidents (
        id, tracking_number, type, title, description, severity, latitude, longitude,
        address, landmark, reporter_name, reporter_phone, reporter_ip, media_urls, audio_url,
        status, confidence_score, is_duplicate, duplicate_of_id, activated_agents, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        JSON.stringify(incident.mediaUrls || []),
        incident.audioUrl || '',
        incident.status,
        incident.confidenceScore,
        evaluation.isDuplicate ? 1 : 0,
        evaluation.duplicateOfId || null,
        JSON.stringify(incident.activatedAgents),
        incident.createdAt,
        incident.updatedAt,
      ]
    );

    // 3. Log Master Agent Decision in agent_logs
    db.run(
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
        0,
      ]
    );

    // 4. Publish to event bus for real-time WebSocket streaming & agent activation
    const envelope: MessageEnvelope<IncidentCreatedPayload> = {
      messageId: `msg-inc-${Date.now()}`,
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
   * Retrieves active incidents
   */
  public getIncidents(filters?: { status?: string; limit?: number }): Incident[] {
    let sql = 'SELECT * FROM incidents';
    const params: any[] = [];

    if (filters?.status) {
      sql += ' WHERE status = ?';
      params.push(filters.status);
    }

    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(filters?.limit || 50);

    const rows = db.query(sql, params);
    return rows.map(this.mapRowToIncident);
  }

  /**
   * Retrieves suspicious incidents awaiting manual review
   */
  public getReviewQueue(): Incident[] {
    const rows = db.query("SELECT * FROM incidents WHERE status = 'SUSPICIOUS' ORDER BY created_at DESC");
    return rows.map(this.mapRowToIncident);
  }

  /**
   * Retrieves single incident with allocations and agent logs
   */
  public getIncidentById(id: string): { incident: Incident | null; allocations: any[]; logs: any[] } {
    const row = db.queryOne('SELECT * FROM incidents WHERE id = ? OR tracking_number = ?', [id, id]);
    if (!row) {
      return { incident: null, allocations: [], logs: [] };
    }

    const incident = this.mapRowToIncident(row);
    const allocations = db.query('SELECT * FROM allocations WHERE incident_id = ? ORDER BY dispatched_at ASC', [incident.id]);
    const logs = db.query('SELECT * FROM agent_logs WHERE incident_id = ? ORDER BY created_at ASC', [incident.id]);

    return { incident, allocations, logs };
  }

  /**
   * Reviews and overrides a suspicious incident
   */
  public async reviewIncident(id: string, action: 'APPROVE' | 'REJECT', operatorId = 'operator-admin', notes?: string): Promise<Incident | null> {
    const row = db.queryOne('SELECT * FROM incidents WHERE id = ?', [id]);
    if (!row) return null;

    const incident = this.mapRowToIncident(row);
    await this.masterAgent.handleManualReviewAction(incident, action, operatorId, notes);

    // Update DB
    db.run(
      'UPDATE incidents SET status = ?, confidence_score = ?, activated_agents = ?, updated_at = ? WHERE id = ?',
      [
        incident.status,
        incident.confidenceScore,
        JSON.stringify(incident.activatedAgents),
        new Date().toISOString(),
        incident.id,
      ]
    );

    // Add audit log safely checking foreign key reference
    const user = db.queryOne<{ id: string; email: string }>('SELECT id, email FROM users WHERE id = ? OR email = ?', [operatorId, operatorId]);
    const validUserId = user ? user.id : null;
    const userEmail = user ? user.email : operatorId;

    db.run(
      'INSERT INTO audit_logs (id, user_id, user_email, action, resource_type, resource_id, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        `audit-review-${Date.now()}`,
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
    let mediaUrls: string[] = [];
    let activatedAgents: any[] = [];
    try {
      mediaUrls = typeof row.media_urls === 'string' ? JSON.parse(row.media_urls) : row.media_urls || [];
      activatedAgents = typeof row.activated_agents === 'string' ? JSON.parse(row.activated_agents) : row.activated_agents || [];
    } catch {
      // Fallback
    }

    return {
      id: row.id,
      trackingNumber: row.tracking_number,
      type: row.type,
      title: row.title,
      description: row.description,
      severity: row.severity,
      location: {
        latitude: row.latitude,
        longitude: row.longitude,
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
      confidenceScore: row.confidence_score,
      activatedAgents,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      resolvedAt: row.resolved_at,
    };
  }
}

export const incidentService = new IncidentService();
