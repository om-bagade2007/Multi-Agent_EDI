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

export class FireAgent extends BaseAgent {
  constructor(publisher: AgentBusPublisher, subscriber: AgentBusSubscriber) {
    super('FIRE', publisher, subscriber);
  }

  protected registerEventSubscriptions(): void {
    this.subscribeToBus(AgentEventType.RESOURCE_REQUEST, (envelope: MessageEnvelope<ResourceRequestPayload>) => {
      if (envelope.payload.targetAgent === 'FIRE') {
        this.handleResourceRequest(envelope);
      }
    });
  }

  private async handleResourceRequest(envelope: MessageEnvelope<ResourceRequestPayload>): Promise<void> {
    const { incidentId, location, severity, incidentType } = envelope.payload;
    console.log(`[Fire Agent] Received request for ${incidentType} at Incident ${incidentId}, Severity: ${severity}`);

    // Apparatus selection based on incident type:
    // HAZMAT_SPILL / GAS_LEAK -> HAZMAT unit
    // BUILDING_COLLAPSE / HIGH_RISE -> LADDER unit
    // Others -> PUMPER / TENDER
    const apparatusType =
      incidentType === 'HAZMAT_SPILL' || incidentType === 'GAS_LEAK'
        ? 'HAZMAT'
        : incidentType === 'BUILDING_COLLAPSE'
        ? 'LADDER'
        : 'PUMPER';

    const simulatedDistKm = 3.5;
    const estMinutes = estimateTravelTimeMinutes(simulatedDistKm, 'FIRE_TRUCK');
    const routeCoords = generateSimulatedRouteWaypoints(
      location.latitude + 0.025,
      location.longitude - 0.018,
      location.latitude,
      location.longitude,
      7
    );

    const allocationPayload: ResourceAllocatedPayload = {
      incidentId,
      agentRole: 'FIRE',
      allocation: {
        id: `alloc-fire-${Date.now()}`,
        incidentId,
        resourceKind: 'FIRE_TRUCK',
        resourceId: apparatusType === 'HAZMAT' ? 'ft-003' : apparatusType === 'LADDER' ? 'ft-002' : 'ft-001',
        agentRole: 'FIRE',
        status: 'DISPATCHED',
        dispatchedAt: new Date().toISOString(),
        distanceKm: simulatedDistKm,
        estimatedArrivalDurationMinutes: estMinutes,
        routeGeometry: routeCoords,
        notes: `Matched apparatus ${apparatusType} for incident type ${incidentType}`,
        updatedAt: new Date().toISOString(),
      },
      resourceDetails: {
        callSign: apparatusType === 'HAZMAT' ? 'HAZMAT-01' : apparatusType === 'LADDER' ? 'LADDER-01' : 'TENDER-01',
        vehicleNumber: 'MH-12-FD-0011',
        type: apparatusType,
        originLocation: {
          latitude: location.latitude + 0.025,
          longitude: location.longitude - 0.018,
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

    console.log(`[Fire Agent] Dispatched ${allocationPayload.resourceDetails.callSign} to Incident ${incidentId} (ETA: ${estMinutes} min)`);
  }
}

