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

export class PoliceAgent extends BaseAgent {
  constructor(publisher: AgentBusPublisher, subscriber: AgentBusSubscriber) {
    super('POLICE', publisher, subscriber);
  }

  protected registerEventSubscriptions(): void {
    this.subscribeToBus(AgentEventType.RESOURCE_REQUEST, (envelope: MessageEnvelope<ResourceRequestPayload>) => {
      if (envelope.payload.targetAgent === 'POLICE') {
        this.handleResourceRequest(envelope);
      }
    });
  }

  private async handleResourceRequest(envelope: MessageEnvelope<ResourceRequestPayload>): Promise<void> {
    const { incidentId, location, severity } = envelope.payload;
    console.log(`[Police Agent] Received request for Incident ${incidentId}, Severity: ${severity}`);

    // Severity rules:
    // 1-2: 1 unit (Patrol)
    // 3: 2 units (Patrol + Rapid Response)
    // 4: 3 units + Supervisor
    // 5: Max units + Traffic Control
    const unitsToDispatch = severity >= 4 ? 3 : severity === 3 ? 2 : 1;
    const simulatedDistKm = 2.8;
    const estMinutes = estimateTravelTimeMinutes(simulatedDistKm, 'POLICE_UNIT');
    const routeCoords = generateSimulatedRouteWaypoints(
      location.latitude - 0.02,
      location.longitude + 0.015,
      location.latitude,
      location.longitude,
      6
    );

    const allocationPayload: ResourceAllocatedPayload = {
      incidentId,
      agentRole: 'POLICE',
      allocation: {
        id: `alloc-pol-${Date.now()}`,
        incidentId,
        resourceKind: 'POLICE_UNIT',
        resourceId: 'pol-u-001',
        agentRole: 'POLICE',
        status: 'DISPATCHED',
        dispatchedAt: new Date().toISOString(),
        distanceKm: simulatedDistKm,
        estimatedArrivalDurationMinutes: estMinutes,
        routeGeometry: routeCoords,
        notes: `Dispatched ${unitsToDispatch} police unit(s) based on Severity Level ${severity}`,
        updatedAt: new Date().toISOString(),
      },
      resourceDetails: {
        callSign: 'PATROL-11',
        vehicleNumber: 'MH-12-PL-0111',
        type: 'RAPID_RESPONSE',
        originLocation: {
          latitude: location.latitude - 0.02,
          longitude: location.longitude + 0.015,
        },
        estimatedArrivalMinutes: estMinutes,
        routeCoordinates: routeCoords,
      },
    };

    this.allocatedResourcesCount += unitsToDispatch;

    await this.emitEvent(
      AgentEventType.RESOURCE_ALLOCATED,
      'MASTER',
      incidentId,
      severity,
      allocationPayload
    );

    console.log(`[Police Agent] Dispatched PATROL-11 (${unitsToDispatch} units assigned) to Incident ${incidentId} (ETA: ${estMinutes} min)`);
  }
}

