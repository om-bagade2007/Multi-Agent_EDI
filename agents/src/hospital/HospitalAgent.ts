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
  calculateHaversineDistanceKm,
  estimateTravelTimeMinutes,
  generateSimulatedRouteWaypoints,
} from '@emergency/shared';

export class HospitalAgent extends BaseAgent {
  constructor(publisher: AgentBusPublisher, subscriber: AgentBusSubscriber) {
    super('HOSPITAL', publisher, subscriber);
  }

  protected registerEventSubscriptions(): void {
    this.subscribeToBus(AgentEventType.RESOURCE_REQUEST, (envelope: MessageEnvelope<ResourceRequestPayload>) => {
      if (envelope.payload.targetAgent === 'HOSPITAL') {
        this.handleResourceRequest(envelope);
      }
    });

    this.subscribeToBus(AgentEventType.BED_COUNT_UPDATED, (envelope: MessageEnvelope<any>) => {
      console.log(`[Hospital Agent] Bed count updated for hospital: ${envelope.payload.hospitalName}`);
    });
  }

  private async handleResourceRequest(envelope: MessageEnvelope<ResourceRequestPayload>): Promise<void> {
    const { incidentId, location, severity } = envelope.payload;
    console.log(`[Hospital Agent] Received request for Incident ${incidentId} at [${location.latitude}, ${location.longitude}], Severity: ${severity}`);

    // In full implementation, queries DB for nearest hospital with open beds and ambulances
    // Here we generate the allocation envelope adhering to schema
    const simulatedDistanceKm = 4.2;
    const estMinutes = estimateTravelTimeMinutes(simulatedDistanceKm, 'AMBULANCE');
    const routeCoords = generateSimulatedRouteWaypoints(
      location.latitude + 0.03,
      location.longitude + 0.02,
      location.latitude,
      location.longitude,
      8
    );

    const allocationPayload: ResourceAllocatedPayload = {
      incidentId,
      agentRole: 'HOSPITAL',
      allocation: {
        id: `alloc-amb-${Date.now()}`,
        incidentId,
        resourceKind: 'AMBULANCE',
        resourceId: 'amb-001',
        agentRole: 'HOSPITAL',
        status: 'DISPATCHED',
        dispatchedAt: new Date().toISOString(),
        distanceKm: simulatedDistanceKm,
        estimatedArrivalDurationMinutes: estMinutes,
        routeGeometry: routeCoords,
        destinationHospitalId: 'hosp-001',
        updatedAt: new Date().toISOString(),
      },
      resourceDetails: {
        callSign: 'MEDIC-101',
        vehicleNumber: 'MH-12-EM-1001',
        type: 'ADVANCED_LIFE_SUPPORT',
        originLocation: {
          latitude: location.latitude + 0.03,
          longitude: location.longitude + 0.02,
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

    console.log(`[Hospital Agent] Dispatched MEDIC-101 to Incident ${incidentId} (ETA: ${estMinutes} min)`);
  }
}

