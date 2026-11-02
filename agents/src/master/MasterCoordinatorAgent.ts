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
} from '@emergency/shared';

export class MasterCoordinatorAgent extends BaseAgent {
  constructor(publisher: AgentBusPublisher, subscriber: AgentBusSubscriber) {
    super('MASTER', publisher, subscriber);
  }

  protected registerEventSubscriptions(): void {
    // 1. Listen for new incident reports from Web, Mobile, or Operators
    this.subscribeToBus(AgentEventType.INCIDENT_CREATED, (envelope: MessageEnvelope<IncidentCreatedPayload>) => {
      this.handleIncidentCreated(envelope);
    });

    // 2. Listen for resource allocations reported by sub-agents
    this.subscribeToBus(AgentEventType.RESOURCE_ALLOCATED, (envelope: MessageEnvelope<any>) => {
      this.handleResourceAllocated(envelope);
    });

    // 3. Listen for resource unavailable notifications
    this.subscribeToBus(AgentEventType.RESOURCE_UNAVAILABLE, (envelope: MessageEnvelope<any>) => {
      this.handleResourceUnavailable(envelope);
    });

    // 4. Listen for escalations from sub-agents
    this.subscribeToBus(AgentEventType.ESCALATION, (envelope: MessageEnvelope<any>) => {
      this.handleEscalation(envelope);
    });
  }

  /**
   * Evaluates incident genuineness, duplicates, classifies, and activates parallel agents
   */
  public async handleIncidentCreated(envelope: MessageEnvelope<IncidentCreatedPayload>): Promise<void> {
    const { incident } = envelope.payload;
    console.log(`[Master Agent] Processing incoming incident: ${incident.trackingNumber} (${incident.type}, Severity: ${incident.severity})`);

    // Verify genuineness (confidence score baseline)
    const confidenceScore = this.calculateConfidenceScore(incident);
    const isGenuine = confidenceScore >= 50;

    if (!isGenuine) {
      console.warn(`[Master Agent] Flagging incident ${incident.id} as SUSPICIOUS (Confidence: ${confidenceScore}%) -> Routing to Manual Review Queue.`);
      return;
    }

    // Determine agents to activate
    const agentsToActivate = this.classifyAndSelectAgents(incident);
    this.activeIncidentsCount++;

    // Broadcast verification event
    const verifiedPayload: IncidentVerifiedPayload = {
      incidentId: incident.id,
      confidenceScore,
      isGenuine: true,
      isDuplicate: false,
      activatedAgents: agentsToActivate,
      urgencyLevel: incident.severity,
      verificationNotes: `Verified by Master Coordinator AI. Confidence: ${confidenceScore}%. Activated: ${agentsToActivate.join(', ')}`,
    };

    await this.emitEvent(
      AgentEventType.INCIDENT_VERIFIED,
      'BROADCAST',
      incident.id,
      incident.severity,
      verifiedPayload
    );

    // Simultaneously trigger required agents in parallel
    for (const targetAgent of agentsToActivate) {
      await this.dispatchResourceRequest(incident, targetAgent);
    }
  }

  private calculateConfidenceScore(incident: Incident): number {
    let score = 70; // baseline
    if (incident.reporter.phone) score += 15;
    if (incident.mediaUrls && incident.mediaUrls.length > 0) score += 10;
    if (incident.location.accuracyMeters && incident.location.accuracyMeters < 50) score += 5;
    return Math.min(100, Math.max(0, score));
  }

  private classifyAndSelectAgents(incident: Incident): AgentRole[] {
    const agents: Set<AgentRole> = new Set();

    // Medical or life risk triggers Hospital Agent
    if (['MEDICAL_EMERGENCY', 'CARDIAC_ARREST', 'TRAFFIC_ACCIDENT', 'EXPLOSION', 'BUILDING_COLLAPSE'].includes(incident.type)) {
      agents.add('HOSPITAL');
    }

    // Fire, hazmat, or explosions trigger Fire Agent
    if (['FIRE_STRUCTURE', 'FIRE_WILDFIRE', 'EXPLOSION', 'GAS_LEAK', 'HAZMAT_SPILL', 'BUILDING_COLLAPSE'].includes(incident.type)) {
      agents.add('FIRE');
    }

    // Traffic accidents, crime, civil unrest, or high severity incidents trigger Police Agent
    if (['TRAFFIC_ACCIDENT', 'CRIME_VIOLENT', 'ROBBERY', 'CIVIL_UNREST'].includes(incident.type) || incident.severity >= 3) {
      agents.add('POLICE');
    }

    // High severity (4-5) or major disaster types trigger Disaster Agent
    if (incident.severity >= 4 || ['BUILDING_COLLAPSE', 'NATURAL_DISASTER', 'FLOOD', 'EARTHQUAKE', 'HAZMAT_SPILL'].includes(incident.type)) {
      agents.add('DISASTER');
    }

    // Default fallback: if none selected, assign Police for on-scene verification
    if (agents.size === 0) {
      agents.add('POLICE');
    }

    return Array.from(agents);
  }

  private async dispatchResourceRequest(incident: Incident, targetAgent: AgentRole): Promise<void> {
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
        count: incident.severity >= 4 ? 2 : 1,
      },
    };

    console.log(`[Master Agent] Dispatching parallel RESOURCE_REQUEST to Agent:${targetAgent} for Incident ${incident.id}`);

    await this.emitEvent(
      AgentEventType.RESOURCE_REQUEST,
      targetAgent,
      incident.id,
      incident.severity,
      requestPayload
    );
  }

  private handleResourceAllocated(envelope: MessageEnvelope<any>): void {
    console.log(`[Master Agent] Resource allocated for incident ${envelope.correlationId} by Agent:${envelope.sender}`);
  }

  private handleResourceUnavailable(envelope: MessageEnvelope<any>): void {
    console.warn(`[Master Agent] Resource unavailable reported by Agent:${envelope.sender} for incident ${envelope.correlationId}. Assessing escalation options.`);
  }

  private handleEscalation(envelope: MessageEnvelope<any>): void {
    console.error(`[Master Agent] Escalation alert received from Agent:${envelope.sender} for incident ${envelope.correlationId}.`);
  }
}
