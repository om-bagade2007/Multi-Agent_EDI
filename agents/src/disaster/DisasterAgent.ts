import {
  BaseAgent,
  AgentBusPublisher,
  AgentBusSubscriber,
} from '../base/BaseAgent.js';
import {
  AgentEventType,
  MessageEnvelope,
  ResourceRequestPayload,
  ResourceAllocatedPayload,
  estimateTravelTimeMinutes,
  generateSimulatedRouteWaypoints,
} from '@emergency/shared';

export class DisasterAgent extends BaseAgent {
  constructor(publisher: AgentBusPublisher, subscriber: AgentBusSubscriber) {
    super('DISASTER', publisher, subscriber);
  }

  protected registerEventSubscriptions(): void {
    this.subscribeToBus(AgentEventType.RESOURCE_REQUEST, (envelope: MessageEnvelope<ResourceRequestPayload>) => {
      if (envelope.payload.targetAgent === 'DISASTER') {
        this.handleResourceRequest(envelope);
      }
    });

    this.subscribeToBus(AgentEventType.ESCALATION, (envelope: MessageEnvelope<any>) => {
      console.warn(`[Disaster Agent] Escalation alert received from ${envelope.sender}. Activating emergency disaster contingency.`);
    });
  }

  private async handleResourceRequest(envelope: MessageEnvelope<ResourceRequestPayload>): Promise<void> {
    const { incidentId, location, severity, incidentType } = envelope.payload;
    console.log(`[Disaster Agent] *** DISASTER PROTOCOL ACTIVATED *** for Incident ${incidentId} (${incidentType}, Severity: ${severity})`);

    const simulatedDistKm = 8.5;
    const estMinutes = estimateTravelTimeMinutes(simulatedDistKm, 'DISASTER_TEAM');
    const routeCoords = generateSimulatedRouteWaypoints(
      location.latitude + 0.05,
      location.longitude - 0.07,
      location.latitude,
      location.longitude,
      12
    );

    const allocationPayload: ResourceAllocatedPayload = {
      incidentId,
      agentRole: 'DISASTER',
      allocation: {
        id: `alloc-disaster-${Date.now()}`,
        incidentId,
        resourceKind: 'DISASTER_TEAM',
        resourceId: 'disaster-001',
        agentRole: 'DISASTER',
        status: 'DISPATCHED',
        dispatchedAt: new Date().toISOString(),
        distanceKm: simulatedDistKm,
        estimatedArrivalDurationMinutes: estMinutes,
        routeGeometry: routeCoords,
        notes: `NDRF Battalion 05 deployed under Disaster Command Protocol (Severity ${severity})`,
        updatedAt: new Date().toISOString(),
      },
      resourceDetails: {
        callSign: 'NDRF-BAT-05-ALPHA',
        type: 'NDRF_BATTALION',
        originLocation: {
          latitude: location.latitude + 0.05,
          longitude: location.longitude - 0.07,
        },
        estimatedArrivalMinutes: estMinutes,
        routeCoordinates: routeCoords,
      },
    };

    this.allocatedResourcesCount++;

    await this.emitEvent(
      AgentEventType.RESOURCE_ALLOCATED,
      'MASTER',
      incidentId,
      severity,
      allocationPayload
    );

    console.log(`[Disaster Agent] Deployed NDRF-BAT-05-ALPHA to Incident ${incidentId} (ETA: ${estMinutes} min)`);
  }
}

