import {
  BaseAgent,
  AgentBusPublisher,
  AgentBusSubscriber,
} from '../base/BaseAgent.js';
import {
  AgentEventType,
  MessageEnvelope,
  IncidentCreatedPayload,
  IncidentVerifiedPayload,
  ResourceRequestPayload,
  Incident,
  AgentRole,
  ResourceKind,
  ConflictResolutionRecord,
  AgentLog,
  CoverageBoundaryMode,
  calculateHaversineDistanceKm,
  isCoordinateInCoverageArea,
  SYSTEM_CONSTANTS,
} from '@emergency/shared';

export interface VerificationResult {
  confidenceScore: number;
  isGenuine: boolean;
  isDuplicate: boolean;
  duplicateOfId?: string;
  reasons: string[];
  activatedAgents: AgentRole[];
}

export interface MasterAgentDelegates {
  logDecision?: (log: AgentLog) => Promise<void> | void;
  queryRecentIncidents?: (sinceIso: string) => Promise<Incident[]> | Incident[];
}

export class MasterCoordinatorAgent extends BaseAgent {
  // In-memory cache of recent active incidents for rapid duplicate checking & standalone unit tests
  private activeIncidents: Map<string, Incident> = new Map();
  // IP / Device submission timestamps for rate-limiting
  private reporterSubmissionHistory: Map<string, number[]> = new Map();
  // Set of already-escalated incident IDs to prevent cyclic escalation loops
  private escalatedIncidents: Set<string> = new Set();
  // Database delegates
  private dbLogDecision?: (log: AgentLog) => Promise<void> | void;
  private dbQueryRecentIncidents?: (sinceIso: string) => Promise<Incident[]> | Incident[];
  private coverageMode: CoverageBoundaryMode = SYSTEM_CONSTANTS.COVERAGE_BOUNDARY_MODE;
  private duplicateDistanceMeters = 300;
  private duplicateTimeWindowMinutes = 30;

  constructor(
    publisher: AgentBusPublisher,
    subscriber: AgentBusSubscriber,
    delegates?: MasterAgentDelegates
  ) {
    super('MASTER', publisher, subscriber);
    if (delegates) {
      this.dbLogDecision = delegates.logDecision;
      this.dbQueryRecentIncidents = delegates.queryRecentIncidents;
    }
  }

  public setDatabaseDelegates(delegates: MasterAgentDelegates): void {
    this.dbLogDecision = delegates.logDecision;
    this.dbQueryRecentIncidents = delegates.queryRecentIncidents;
  }

  public setCoverageMode(mode: CoverageBoundaryMode): void {
    this.coverageMode = mode;
  }

  public setThresholds(thresholds: {
    duplicateDistanceMeters?: number;
    duplicateTimeWindowMinutes?: number;
  }): void {
    if (typeof thresholds.duplicateDistanceMeters === 'number' && thresholds.duplicateDistanceMeters > 0) {
      this.duplicateDistanceMeters = thresholds.duplicateDistanceMeters;
    }
    if (typeof thresholds.duplicateTimeWindowMinutes === 'number' && thresholds.duplicateTimeWindowMinutes > 0) {
      this.duplicateTimeWindowMinutes = thresholds.duplicateTimeWindowMinutes;
    }
  }

  public resetState(): void {
    this.activeIncidents.clear();
    this.reporterSubmissionHistory.clear();
    this.escalatedIncidents.clear();
    this.activeIncidentsCount = 0;
  }

  protected registerEventSubscriptions(): void {
    const group = { consumerGroup: 'AGENT:MASTER' };

    // 1. Listen for new incident reports from Web, Mobile, or Operators
    this.subscribeToBus(
      AgentEventType.INCIDENT_CREATED,
      async (envelope: MessageEnvelope<IncidentCreatedPayload>) => {
        await this.handleIncidentCreated(envelope);
      },
      group
    );

    // 2. Listen for resource allocations reported by sub-agents
    this.subscribeToBus(AgentEventType.RESOURCE_ALLOCATED, (envelope: MessageEnvelope<any>) => {
      this.handleResourceAllocated(envelope);
    });

    // 3. Listen for resource unavailable notifications
    this.subscribeToBus(
      AgentEventType.RESOURCE_UNAVAILABLE,
      async (envelope: MessageEnvelope<any>) => {
        await this.handleResourceUnavailable(envelope);
      },
      group
    );

    // 4. Listen for escalations from sub-agents
    this.subscribeToBus(
      AgentEventType.ESCALATION,
      async (envelope: MessageEnvelope<any>) => {
        await this.handleEscalation(envelope);
      },
      group
    );

    // 5. Listen for incident resolution
    this.subscribeToBus(AgentEventType.INCIDENT_RESOLVED, (envelope: MessageEnvelope<{ incidentId: string }>) => {
      this.activeIncidents.delete(envelope.payload.incidentId);
      this.activeIncidentsCount = Math.max(0, this.activeIncidentsCount - 1);
    });
  }

  /**
   * Main AI Verification, Duplicate Detection, and Routing Pipeline
   */
  public async evaluateIncident(incident: Incident): Promise<VerificationResult> {
    const reasons: string[] = [];
    let score = 50; // Neutral baseline

    // 1. Location Sanity Check (PMC + PCMC municipal boundary or configured radius)
    const isWithinCity = isCoordinateInCoverageArea(
      incident.location.latitude,
      incident.location.longitude,
      { mode: this.coverageMode }
    );

    if (isWithinCity) {
      score += 15;
      reasons.push(`Location sanity check passed (within ${this.coverageMode === 'PMC_PCMC' ? 'PMC + PCMC twin-city' : 'municipal'} coverage boundary)`);
    } else {
      score -= 35;
      reasons.push('Location outside normal coverage boundary or coordinate anomaly');
    }

    // 2. Reporter Verification & Rate Limiting
    const reporterKey = incident.reporter.phone || incident.reporter.ipAddress || 'anonymous';
    const isRateLimited = this.checkRateLimit(reporterKey);
    if (isRateLimited) {
      score -= 30;
      reasons.push('High frequency submissions detected from reporter (rate-limit warning)');
    }

    if (incident.reporter.phone && incident.reporter.phone.length >= 10) {
      score += 15;
      reasons.push('Valid verified contact phone number provided');
    } else {
      score -= 10;
      reasons.push('Anonymous or unverified phone contact');
    }

    if (incident.reporter.name && incident.reporter.name.trim().length > 2) {
      score += 5;
    }

    // 3. Evidence & Details Completeness
    if (incident.mediaUrls && incident.mediaUrls.length > 0) {
      score += 15;
      reasons.push(`Photographic/media evidence attached (${incident.mediaUrls.length} file[s])`);
    }

    if (incident.description && incident.description.trim().length >= 25) {
      score += 10;
      reasons.push('Substantive descriptive detail provided');
    } else if (!incident.description || incident.description.trim().length < 10) {
      score -= 15;
      reasons.push('Extremely short or vague incident description');
    }

    // Accuracy score bonus
    if (incident.location.accuracyMeters && incident.location.accuracyMeters < 30) {
      score += 5;
    }

    // Bound score strictly between 0 and 100; out-of-coverage incidents cannot auto-dispatch
    const rawConfidence = Math.min(100, Math.max(0, score));
    const confidenceScore = isWithinCity ? rawConfidence : Math.min(25, rawConfidence);

    // 4. Duplicate Detection (300m radius across active cache + shared DB)
    const duplicateMatch = await this.findDuplicate(incident);
    let isDuplicate = false;
    let duplicateOfId: string | undefined;

    if (duplicateMatch) {
      isDuplicate = true;
      duplicateOfId = duplicateMatch.id;
      reasons.push(`Duplicate incident identified (matches active incident ${duplicateMatch.trackingNumber} within ${duplicateMatch.distanceMeters}m)`);
    }

    // 5. Classification (Must be strictly inside the service boundary to auto-dispatch)
    const isGenuine =
      isWithinCity &&
      confidenceScore >= SYSTEM_CONSTANTS.CONFIDENCE.MINIMUM_AUTO_DISPATCH &&
      !isDuplicate;
    const activatedAgents = isGenuine ? this.classifyAndSelectAgents(incident) : [];

    return {
      confidenceScore,
      isGenuine,
      isDuplicate,
      duplicateOfId,
      reasons,
      activatedAgents,
    };
  }

  /**
   * Handles incoming INCIDENT_CREATED envelope
   */
  public async handleIncidentCreated(envelope: MessageEnvelope<IncidentCreatedPayload>): Promise<void> {
    const { incident } = envelope.payload;
    if (this.isPaused) {
      console.warn(`[Master Agent] Incident ${incident.trackingNumber} evaluation held: Master Agent is PAUSED by Admin.`);
      return;
    }
    console.log(`[Master Agent] Analyzing report ${incident.trackingNumber} (${incident.type}, Severity: ${incident.severity})...`);

    // If IncidentService already evaluated and flagged DUPLICATE or SUSPICIOUS, do not re-evaluate or double-count rate limits.
    if (['DUPLICATE', 'SUSPICIOUS', 'REJECTED'].includes(incident.status)) {
      return;
    }

    // If already verified by synchronous pre-check in IncidentService, proceed directly to broadcast & dispatch.
    if (incident.status === 'VERIFIED' && incident.verificationDetails?.verifiedAt) {
      this.activeIncidents.set(incident.id, incident);
      this.activeIncidentsCount++;

      const verifiedPayload: IncidentVerifiedPayload = {
        incidentId: incident.id,
        confidenceScore: incident.confidenceScore,
        isGenuine: true,
        isDuplicate: false,
        activatedAgents: incident.activatedAgents,
        urgencyLevel: incident.severity,
        verificationNotes: incident.verificationDetails.verificationNotes || 'Verified',
      };

      await this.emitEvent(
        AgentEventType.INCIDENT_VERIFIED,
        'BROADCAST',
        incident.id,
        incident.severity,
        verifiedPayload
      );

      console.log(`[Master Agent] Incident ${incident.trackingNumber} VERIFIED. Activating parallel agents: [${incident.activatedAgents.join(', ')}]`);
      for (const targetAgent of incident.activatedAgents) {
        await this.dispatchResourceRequest(incident, targetAgent);
      }
      return;
    }

    const result = await this.evaluateIncident(incident);

    // Update incident fields
    incident.confidenceScore = result.confidenceScore;
    incident.activatedAgents = result.activatedAgents;

    if (result.isDuplicate) {
      incident.status = 'DUPLICATE';
      incident.verificationDetails = {
        isDuplicate: true,
        duplicateOfIncidentId: result.duplicateOfId,
        locationSanityPassed: true,
        rateLimitPassed: true,
        verificationNotes: result.reasons.join('; '),
        verifiedAt: new Date().toISOString(),
      };
      console.warn(`[Master Agent] Report ${incident.trackingNumber} flagged as DUPLICATE of ${result.duplicateOfId}. Skipping redundant dispatch.`);
      return;
    }

    if (!result.isGenuine) {
      incident.status = 'SUSPICIOUS';
      incident.verificationDetails = {
        isDuplicate: false,
        locationSanityPassed: false,
        rateLimitPassed: true,
        verificationNotes: `Suspicious report flagged (Confidence: ${result.confidenceScore}%). Reasons: ${result.reasons.join(', ')}`,
        verifiedAt: new Date().toISOString(),
      };
      console.warn(`[Master Agent] Report ${incident.trackingNumber} flagged as SUSPICIOUS (Confidence: ${result.confidenceScore}%). Routed to Manual Review Queue.`);
      return;
    }

    // Genuine report confirmed
    incident.status = 'VERIFIED';
    incident.verificationDetails = {
      isDuplicate: false,
      locationSanityPassed: true,
      rateLimitPassed: true,
      verificationNotes: result.reasons.join('; '),
      verifiedAt: new Date().toISOString(),
    };

    // Cache active incident
    this.activeIncidents.set(incident.id, incident);
    this.activeIncidentsCount++;

    // Broadcast INCIDENT_VERIFIED
    const verifiedPayload: IncidentVerifiedPayload = {
      incidentId: incident.id,
      confidenceScore: result.confidenceScore,
      isGenuine: true,
      isDuplicate: false,
      activatedAgents: result.activatedAgents,
      urgencyLevel: incident.severity,
      verificationNotes: result.reasons.join('; '),
    };

    await this.emitEvent(
      AgentEventType.INCIDENT_VERIFIED,
      'BROADCAST',
      incident.id,
      incident.severity,
      verifiedPayload
    );

    // Launch parallel dispatch to all activated agents
    console.log(`[Master Agent] Incident ${incident.trackingNumber} VERIFIED. Activating parallel agents: [${result.activatedAgents.join(', ')}]`);
    for (const targetAgent of result.activatedAgents) {
      await this.dispatchResourceRequest(incident, targetAgent);
    }
  }

  /**
   * Manual Review Override (Executed by Operator/Admin)
   */
  public async handleManualReviewAction(
    incident: Incident,
    action: 'APPROVE' | 'REJECT',
    operatorId: string,
    reviewNotes?: string
  ): Promise<void> {
    if (action === 'APPROVE') {
      incident.status = 'VERIFIED';
      incident.confidenceScore = 100;
      incident.activatedAgents = this.classifyAndSelectAgents(incident);
      incident.verificationDetails = {
        isDuplicate: false,
        locationSanityPassed: true,
        rateLimitPassed: true,
        verificationNotes: `Manually approved by Operator (${operatorId}). Notes: ${reviewNotes || 'Approved for dispatch'}`,
        verifiedAt: new Date().toISOString(),
      };

      this.activeIncidents.set(incident.id, incident);
      this.activeIncidentsCount++;

      // Broadcast verified
      await this.emitEvent(
        AgentEventType.INCIDENT_VERIFIED,
        'BROADCAST',
        incident.id,
        incident.severity,
        {
          incidentId: incident.id,
          confidenceScore: 100,
          isGenuine: true,
          isDuplicate: false,
          activatedAgents: incident.activatedAgents,
          urgencyLevel: incident.severity,
          verificationNotes: incident.verificationDetails.verificationNotes,
        }
      );

      // Trigger parallel agents
      for (const targetAgent of incident.activatedAgents) {
        await this.dispatchResourceRequest(incident, targetAgent);
      }
    } else {
      incident.status = 'REJECTED';
      incident.verificationDetails = {
        isDuplicate: false,
        locationSanityPassed: false,
        rateLimitPassed: false,
        verificationNotes: `Rejected by Operator (${operatorId}). Notes: ${reviewNotes || 'Confirmed false/spam report'}`,
        verifiedAt: new Date().toISOString(),
      };
      console.log(`[Master Agent] Incident ${incident.trackingNumber} REJECTED by operator.`);
    }
  }

  private async findDuplicate(newIncident: Incident): Promise<{ id: string; trackingNumber: string; distanceMeters: number } | null> {
    const windowMs = this.duplicateTimeWindowMinutes * 60 * 1000;
    const cutoffMs = Date.now() - windowMs;
    const sinceIso = new Date(cutoffMs).toISOString();

    // Prune expired or non-active incidents from the in-memory cache
    for (const [id, cached] of this.activeIncidents.entries()) {
      const createdMs = new Date(cached.createdAt).getTime();
      if ((!Number.isNaN(createdMs) && createdMs < cutoffMs) || ['REJECTED', 'DUPLICATE', 'RESOLVED'].includes(cached.status)) {
        this.activeIncidents.delete(id);
      }
    }

    const candidates = new Map<string, Incident>();

    if (this.dbQueryRecentIncidents) {
      try {
        const dbIncidents = await this.dbQueryRecentIncidents(sinceIso);
        const dbIds = new Set(dbIncidents.map((inc) => inc.id));
        // Keep in-memory cache aligned with authoritative database status (e.g. resolved or reset incidents)
        for (const id of this.activeIncidents.keys()) {
          if (!dbIds.has(id)) {
            this.activeIncidents.delete(id);
          }
        }
        for (const inc of dbIncidents) {
          candidates.set(inc.id, inc);
        }
      } catch (err) {
        console.warn('[Master Agent] Failed to query recent incidents from DB for duplicate check:', err);
        for (const [id, inc] of this.activeIncidents.entries()) {
          candidates.set(id, inc);
        }
      }
    } else {
      for (const [id, inc] of this.activeIncidents.entries()) {
        candidates.set(id, inc);
      }
    }

    for (const active of candidates.values()) {
      if (active.id === newIncident.id) continue;
      if (['REJECTED', 'DUPLICATE', 'RESOLVED'].includes(active.status)) continue;
      if (active.type !== newIncident.type) continue;

      const activeCreatedMs = new Date(active.createdAt).getTime();
      if (!Number.isNaN(activeCreatedMs) && activeCreatedMs < cutoffMs) continue;

      const distKm = calculateHaversineDistanceKm(
        newIncident.location.latitude,
        newIncident.location.longitude,
        active.location.latitude,
        active.location.longitude
      );

      const distMeters = Math.round(distKm * 1000);
      if (distMeters <= this.duplicateDistanceMeters) {
        return {
          id: active.id,
          trackingNumber: active.trackingNumber,
          distanceMeters: distMeters,
        };
      }
    }
    return null;
  }

  private checkRateLimit(reporterKey: string): boolean {
    const now = Date.now();
    const tenMinutesAgo = now - 10 * 60 * 1000;
    const history = this.reporterSubmissionHistory.get(reporterKey) || [];
    const recent = history.filter((ts) => ts > tenMinutesAgo);
    recent.push(now);
    this.reporterSubmissionHistory.set(reporterKey, recent);

    return recent.length > 4; // flag if more than 4 reports within 10 min
  }

  private classifyAndSelectAgents(incident: Incident): AgentRole[] {
    const agents: Set<AgentRole> = new Set();

    switch (incident.type) {
      case 'MEDICAL_EMERGENCY':
      case 'CARDIAC_ARREST':
        agents.add('HOSPITAL');
        break;

      case 'TRAFFIC_ACCIDENT':
        agents.add('HOSPITAL');
        agents.add('POLICE');
        break;

      case 'FIRE_STRUCTURE':
      case 'FIRE_WILDFIRE':
      case 'GAS_LEAK':
        agents.add('FIRE');
        if (incident.severity >= 3) {
          agents.add('HOSPITAL');
        }
        break;

      case 'EXPLOSION':
      case 'HAZMAT_SPILL':
        agents.add('FIRE');
        agents.add('HOSPITAL');
        break;

      case 'BUILDING_COLLAPSE':
        agents.add('DISASTER');
        agents.add('FIRE');
        break;

      case 'FLOOD':
      case 'EARTHQUAKE':
      case 'NATURAL_DISASTER':
        agents.add('DISASTER');
        agents.add('HOSPITAL');
        break;

      case 'CRIME_VIOLENT':
        agents.add('POLICE');
        if (incident.severity >= 4) {
          agents.add('HOSPITAL');
        }
        break;

      case 'ROBBERY':
      case 'CIVIL_UNREST':
      case 'OTHER':
      default:
        agents.add('POLICE');
        break;
    }

    return Array.from(agents).slice(0, 2);
  }

  private async dispatchResourceRequest(incident: Incident, targetAgent: AgentRole): Promise<void> {
    const isSingleAgencyPoliceSurge =
      incident.activatedAgents.length === 1 &&
      targetAgent === 'POLICE' &&
      incident.severity >= 4 &&
      ['CRIME_VIOLENT', 'ROBBERY', 'CIVIL_UNREST'].includes(incident.type);

    const requestPayload: ResourceRequestPayload = {
      incidentId: incident.id,
      incidentType: incident.type,
      severity: incident.severity,
      targetAgent,
      location: {
        latitude: incident.location.latitude,
        longitude: incident.location.longitude,
        address: incident.location.address,
      },
      requiredResources: {
        kind: targetAgent === 'HOSPITAL' ? 'AMBULANCE' : targetAgent === 'POLICE' ? 'POLICE_UNIT' : targetAgent === 'FIRE' ? 'FIRE_TRUCK' : 'DISASTER_TEAM',
        count: isSingleAgencyPoliceSurge ? 2 : 1,
      },
    };

    await this.emitEvent(
      AgentEventType.RESOURCE_REQUEST,
      targetAgent,
      incident.id,
      incident.severity,
      requestPayload
    );
  }

  private handleResourceAllocated(envelope: MessageEnvelope<any>): void {
    console.log(`[Master Agent] Allocation confirmed by Agent:${envelope.sender} for incident ${envelope.correlationId}`);
  }

  private async handleResourceUnavailable(envelope: MessageEnvelope<any>): Promise<void> {
    if (this.escalatedIncidents.has(envelope.correlationId)) {
      console.warn(`[Master Agent] Incident ${envelope.correlationId} already escalated to Disaster Protocol. Skipping redundant escalation.`);
      return;
    }
    this.escalatedIncidents.add(envelope.correlationId);

    console.warn(`[Master Agent] Resource unavailable reported by Agent:${envelope.sender} for incident ${envelope.correlationId}. Triggering auto-escalation.`);

    const escalatedInc = this.activeIncidents.get(envelope.correlationId);
    await this.emitEvent(
      AgentEventType.ESCALATION,
      'DISASTER',
      envelope.correlationId,
      5,
      {
        incidentId: envelope.correlationId,
        incidentType: escalatedInc?.type,
        location: escalatedInc?.location,
        initiatingAgent: envelope.sender,
        targetAgent: 'DISASTER',
        severity: 5,
        reason: 'RESOURCE_EXHAUSTION',
        deficitDescription: `Municipal resources exhausted for agent ${envelope.sender}. Escalating to Regional Disaster Command.`,
        recommendedAction: 'Mobilize NDRF/SDRF emergency battalions and secondary reserve fleets.',
      }
    );

    if (this.dbLogDecision) {
      await this.dbLogDecision({
        id: `log-master-esc-${Date.now()}`,
        incidentId: envelope.correlationId,
        agentRole: 'MASTER',
        eventType: AgentEventType.ESCALATION,
        severityLevel: 5,
        summary: `Automatic Escalation Triggered for ${envelope.sender} Resource Exhaustion`,
        decisionReason: `Municipal units of type ${envelope.sender} depleted. Transferred operational priority to Regional Disaster Management.`,
        executionDurationMs: 0,
        conflictResolved: false,
        timestamp: new Date().toISOString(),
      });
    }
  }

  private async handleEscalation(envelope: MessageEnvelope<any>): Promise<void> {
    console.error(`[Master Agent] Escalation alert received from Agent:${envelope.sender} for incident ${envelope.correlationId}. Activating disaster mutual aid protocol.`);

    const active = this.activeIncidents.get(envelope.correlationId);
    if (active) {
      active.severity = 5;
      if (!active.activatedAgents.includes('DISASTER')) {
        active.activatedAgents.push('DISASTER');
      }
    }
  }

  /**
   * Master Agent Conflict Resolution: Evaluates two incidents competing for a single scarce resource.
   */
  public async resolveResourceConflict(
    incidentA: Incident,
    incidentB: Incident,
    resourceKind: ResourceKind,
    resourceId: string
  ): Promise<ConflictResolutionRecord> {
    const isMassCasualtyA = incidentA.severity === 5 || ['BUILDING_COLLAPSE', 'NATURAL_DISASTER', 'FLOOD', 'EARTHQUAKE'].includes(incidentA.type);
    const isMassCasualtyB = incidentB.severity === 5 || ['BUILDING_COLLAPSE', 'NATURAL_DISASTER', 'FLOOD', 'EARTHQUAKE'].includes(incidentB.type);

    const scoreA = incidentA.severity * 20 + incidentA.confidenceScore * 0.5 + (isMassCasualtyA ? 30 : 0);
    const scoreB = incidentB.severity * 20 + incidentB.confidenceScore * 0.5 + (isMassCasualtyB ? 30 : 0);

    const winner = scoreA >= scoreB ? incidentA : incidentB;
    const loser = scoreA >= scoreB ? incidentB : incidentA;
    const winnerScore = Math.max(scoreA, scoreB);
    const loserScore = Math.min(scoreA, scoreB);

    const resolutionReason = `Conflict priority algorithm awarded ${resourceKind} (${resourceId}) to Incident ${winner.trackingNumber} [Score: ${winnerScore.toFixed(1)}] over ${loser.trackingNumber} [Score: ${loserScore.toFixed(1)}]. Criteria: Severity rating (${winner.severity} vs ${loser.severity}), confidence score, and catastrophic disaster hazard classification.`;

    const fallbackAction = `Dispatched secondary unit / requested regional mutual aid for Incident ${loser.trackingNumber}.`;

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

    await this.emitEvent(
      AgentEventType.CONFLICT_DETECTED,
      'BROADCAST',
      winner.id,
      5,
      record
    );

    if (this.dbLogDecision) {
      await this.dbLogDecision({
        id: `log-conflict-${Date.now()}`,
        incidentId: winner.id,
        agentRole: 'MASTER',
        eventType: AgentEventType.CONFLICT_DETECTED,
        severityLevel: winner.severity,
        summary: `Conflict Resolved: ${resourceKind} awarded to ${winner.trackingNumber}`,
        decisionReason: resolutionReason,
        conflictResolved: true,
        conflictResolutionDetails: resolutionReason,
        executionDurationMs: 0,
        timestamp: new Date().toISOString(),
      });
    }

    return record;
  }
}
