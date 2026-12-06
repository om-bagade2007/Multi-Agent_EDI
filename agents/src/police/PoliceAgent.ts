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
  ResourceUnavailablePayload,
  calculateHaversineDistanceKm,
  estimateTravelTimeMinutes,
  generateSimulatedRouteWaypoints,
  PoliceUnit,
  PoliceUnitType,
  RouteWaypoint,
  RoadRouteResolver,
  AllocationRecorder,
} from '@emergency/shared';

export interface PoliceDispatchRequirement {
  count: number;
  requiredTypes: PoliceUnitType[];
  tacticalNotes: string;
}

export interface SelectedPoliceUnitMatch {
  unit: PoliceUnit;
  distanceKm: number;
  etaMinutes: number;
  routeWaypoints: RouteWaypoint[];
}

export interface PoliceAgentDelegates {
  queryPoliceUnits?: () => Promise<PoliceUnit[]> | PoliceUnit[];
  assignPoliceUnit?: (unitId: string, incidentId: string) => Promise<boolean> | boolean;
  resolveRoadRoute?: RoadRouteResolver;
  recordAllocation?: AllocationRecorder;
}

export class PoliceAgent extends BaseAgent {
  private dbQueryPoliceUnits?: () => Promise<PoliceUnit[]> | PoliceUnit[];
  private dbAssignPoliceUnit?: (unitId: string, incidentId: string) => Promise<boolean> | boolean;
  private dbResolveRoadRoute?: RoadRouteResolver;
  private dbRecordAllocation?: AllocationRecorder;

  constructor(
    publisher: AgentBusPublisher,
    subscriber: AgentBusSubscriber,
    delegates?: PoliceAgentDelegates
  ) {
    super('POLICE', publisher, subscriber);
    if (delegates) {
      this.dbQueryPoliceUnits = delegates.queryPoliceUnits;
      this.dbAssignPoliceUnit = delegates.assignPoliceUnit;
      this.dbResolveRoadRoute = delegates.resolveRoadRoute;
      this.dbRecordAllocation = delegates.recordAllocation;
    }
  }

  public setDatabaseDelegates(delegates: PoliceAgentDelegates) {
    this.dbQueryPoliceUnits = delegates.queryPoliceUnits;
    this.dbAssignPoliceUnit = delegates.assignPoliceUnit;
    this.dbResolveRoadRoute = delegates.resolveRoadRoute;
    this.dbRecordAllocation = delegates.recordAllocation;
  }

  protected registerEventSubscriptions(): void {
    this.subscribeToBus(
      AgentEventType.RESOURCE_REQUEST,
      async (envelope: MessageEnvelope<ResourceRequestPayload>) => {
        if (envelope.payload.targetAgent === 'POLICE') {
          await this.handleResourceRequest(envelope);
        }
      },
      { consumerGroup: 'AGENT:POLICE' }
    );
  }

  /**
   * Determine exact force requirements based on Severity (1 to 5) and Incident Type
   */
  public determineDispatchRequirements(severity: number, incidentType: string): PoliceDispatchRequirement {
    switch (severity) {
      case 1:
        return {
          count: 1,
          requiredTypes: ['PATROL'],
          tacticalNotes: 'Tier 1 Minor: Single patrol unit assigned for verification and scene monitoring.',
        };

      case 2:
        return {
          count: 1,
          requiredTypes: incidentType === 'TRAFFIC_ACCIDENT' ? ['TRAFFIC'] : ['PATROL'],
          tacticalNotes: 'Tier 2 Moderate: Single specialized police unit assigned for on-scene control.',
        };

      case 3:
        return {
          count: 1,
          requiredTypes: [incidentType === 'TRAFFIC_ACCIDENT' ? 'TRAFFIC' : 'RAPID_RESPONSE'],
          tacticalNotes: 'Tier 3 Urgent: Single priority Rapid Response / Traffic unit assigned.',
        };

      case 4:
        return {
          count: 2,
          requiredTypes: incidentType === 'TRAFFIC_ACCIDENT' ? ['TRAFFIC', 'PATROL'] : ['RAPID_RESPONSE', 'SUPERVISOR'],
          tacticalNotes: 'Tier 4 Severe: Dual police response (2 units max) with command/traffic support.',
        };

      case 5:
      default:
        return {
          count: 2,
          requiredTypes: ['RAPID_RESPONSE', 'TRAFFIC'],
          tacticalNotes: 'Tier 5 Critical: Dual rapid-response and traffic perimeter control (2 units max).',
        };
    }
  }

  /**
   * Selects the closest available police units matching tactical requirements
   */
  public selectNearestUnits(
    units: PoliceUnit[],
    incidentLat: number,
    incidentLng: number,
    requirements: PoliceDispatchRequirement
  ): SelectedPoliceUnitMatch[] {
    const available = units.filter((u) => u.status === 'AVAILABLE');
    if (available.length === 0) return [];

    const selected: SelectedPoliceUnitMatch[] = [];
    const usedUnitIds = new Set<string>();

    for (const targetType of requirements.requiredTypes) {
      let bestUnit: PoliceUnit | null = null;
      let shortestDist = Infinity;

      // 1. Try to find unit of exact requested type
      for (const u of available) {
        if (usedUnitIds.has(u.id)) continue;

        if (u.type === targetType) {
          const dist = calculateHaversineDistanceKm(
            u.location.latitude,
            u.location.longitude,
            incidentLat,
            incidentLng
          );
          if (dist < shortestDist) {
            shortestDist = dist;
            bestUnit = u;
          }
        }
      }

      // 2. Fallback to any closest available unit if exact type is unavailable
      if (!bestUnit) {
        for (const u of available) {
          if (usedUnitIds.has(u.id)) continue;

          const dist = calculateHaversineDistanceKm(
            u.location.latitude,
            u.location.longitude,
            incidentLat,
            incidentLng
          );
          if (dist < shortestDist) {
            shortestDist = dist;
            bestUnit = u;
          }
        }
      }

      if (bestUnit) {
        usedUnitIds.add(bestUnit.id);
        const etaMinutes = estimateTravelTimeMinutes(shortestDist, 'POLICE_UNIT');
        const waypoints = generateSimulatedRouteWaypoints(
          bestUnit.location.latitude,
          bestUnit.location.longitude,
          incidentLat,
          incidentLng,
          6
        );

        selected.push({
          unit: bestUnit,
          distanceKm: shortestDist,
          etaMinutes,
          routeWaypoints: waypoints,
        });
      }
    }

    return selected;
  }

  /**
   * Main Handler for Police Resource Requests
   */
  public async handleResourceRequest(envelope: MessageEnvelope<ResourceRequestPayload>): Promise<void> {
    if (this.isPaused) {
      console.warn(`[Police Agent] Dispatch withheld: Agent is PAUSED by Admin control.`);
      return;
    }
    const { incidentId, incidentType, severity, location } = envelope.payload;
    console.log(`[Police Agent] Evaluating dispatch for Incident ${incidentId} (${incidentType}, Severity: ${severity})...`);

    // Retrieve active fleet via delegate or fallback
    let allUnits = this.dbQueryPoliceUnits ? await this.dbQueryPoliceUnits() : [];

    // Standalone fallback if database delegate not wired
    if (allUnits.length === 0) {
      allUnits = [
        {
          id: 'pol-u-001',
          callSign: 'PATROL-11',
          stationId: 'pol-001',
          vehicleNumber: 'MH-12-PL-0111',
          type: 'RAPID_RESPONSE',
          status: 'AVAILABLE',
          location: { latitude: 18.5255, longitude: 73.8766 },
          officers: ['Officer Deshmukh', 'Officer Patil'],
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'pol-u-002',
          callSign: 'PATROL-12',
          stationId: 'pol-001',
          vehicleNumber: 'MH-12-PL-0112',
          type: 'PATROL',
          status: 'AVAILABLE',
          location: { latitude: 18.5262, longitude: 73.8758 },
          officers: ['Officer Kadam'],
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'pol-u-005',
          callSign: 'PATROL-41',
          stationId: 'pol-004',
          vehicleNumber: 'MH-12-PL-0441',
          type: 'SUPERVISOR',
          status: 'AVAILABLE',
          location: { latitude: 18.500792, longitude: 73.859159 },
          officers: ['Lt. Shinde'],
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'pol-u-004',
          callSign: 'PATROL-31',
          stationId: 'pol-003',
          vehicleNumber: 'MH-12-PL-0331',
          type: 'TRAFFIC',
          status: 'AVAILABLE',
          location: { latitude: 18.506629, longitude: 73.802475 },
          officers: ['Officer Gaikwad'],
          updatedAt: new Date().toISOString(),
        },
      ];
    }

    const baseRequirements = this.determineDispatchRequirements(severity, incidentType);
    const requestedCount = envelope.payload.requiredResources?.count;
    const effectiveCount =
      typeof requestedCount === 'number' && requestedCount > 0
        ? Math.min(baseRequirements.count, Math.max(1, requestedCount))
        : baseRequirements.count;
    const requirements: PoliceDispatchRequirement = {
      ...baseRequirements,
      count: effectiveCount,
      requiredTypes: baseRequirements.requiredTypes.slice(0, effectiveCount),
    };
    let claimedMatches: SelectedPoliceUnitMatch[] = [];
    if (this.dbAssignPoliceUnit) {
      let remainingUnits = [...allUnits];
      while (claimedMatches.length < requirements.count && remainingUnits.length > 0) {
        const candidates = this.selectNearestUnits(remainingUnits, location.latitude, location.longitude, {
          ...requirements,
          count: requirements.count - claimedMatches.length,
        });
        if (candidates.length === 0) break;

        for (const m of candidates) {
          remainingUnits = remainingUnits.filter((u) => u.id !== m.unit.id);
          if (await this.dbAssignPoliceUnit(m.unit.id, incidentId)) {
            claimedMatches.push(m);
            if (claimedMatches.length >= requirements.count) break;
          }
        }
      }
    } else {
      claimedMatches = this.selectNearestUnits(allUnits, location.latitude, location.longitude, requirements);
    }

    if (claimedMatches.length === 0) {
      console.warn(`[Police Agent] NO POLICE UNITS AVAILABLE for Incident ${incidentId}!`);
      const unavailablePayload: ResourceUnavailablePayload = {
        incidentId,
        agentRole: 'POLICE',
        requestedResourceKind: 'POLICE_UNIT',
        requestedCount: requirements.count,
        availableCount: 0,
        reason: 'All regional police units engaged on active priority incidents',
        suggestedEscalation: true,
      };

      await this.emitEvent(
        AgentEventType.RESOURCE_UNAVAILABLE,
        'MASTER',
        incidentId,
        severity,
        unavailablePayload
      );
      return;
    }

    if (this.dbResolveRoadRoute) {
      await Promise.all(
        claimedMatches.map(async (m) => {
          try {
            const road = await this.dbResolveRoadRoute!(
              m.unit.location.latitude,
              m.unit.location.longitude,
              location.latitude,
              location.longitude,
              'POLICE_UNIT'
            );
            if (road?.waypoints?.length >= 2) {
              m.routeWaypoints = road.waypoints;
              m.distanceKm = road.distanceKm;
              m.etaMinutes = road.durationMinutes;
            }
          } catch (err: any) {
            console.warn(`[Police Agent] Road route lookup failed for ${m.unit.callSign}: ${err?.message || err}`);
          }
        })
      );
    }

    // Lead unit represents the primary CAD unit
    const leadMatch = claimedMatches[0];
    const dispatchedCallSigns = claimedMatches.map((m) => `${m.unit.callSign} (${m.unit.type})`).join(', ');

    if (this.dbRecordAllocation) {
      await Promise.all(
        claimedMatches.map((m, idx) =>
          this.dbRecordAllocation!({
            id: `alloc-pol-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
            incidentId,
            resourceKind: 'POLICE_UNIT',
            resourceId: m.unit.id,
            agentRole: 'POLICE',
            status: 'DISPATCHED',
            distanceKm: Number(m.distanceKm.toFixed(2)),
            estimatedArrivalMinutes: m.etaMinutes,
            routeGeometry: m.routeWaypoints,
            notes: `${requirements.tacticalNotes} Unit: ${m.unit.callSign} (${m.unit.type}).`,
          })
        )
      );
    }

    this.allocatedResourcesCount += claimedMatches.length;

    const allocationPayload: ResourceAllocatedPayload = {
      incidentId,
      agentRole: 'POLICE',
      allocation: {
        id: `alloc-pol-${Date.now()}`,
        incidentId,
        resourceKind: 'POLICE_UNIT',
        resourceId: leadMatch.unit.id,
        agentRole: 'POLICE',
        status: 'DISPATCHED',
        dispatchedAt: new Date().toISOString(),
        distanceKm: leadMatch.distanceKm,
        estimatedArrivalDurationMinutes: leadMatch.etaMinutes,
        routeGeometry: leadMatch.routeWaypoints,
        notes: `${requirements.tacticalNotes} Dispatched units: ${dispatchedCallSigns}.`,
        updatedAt: new Date().toISOString(),
      },
      resourceDetails: {
        callSign: leadMatch.unit.callSign,
        vehicleNumber: leadMatch.unit.vehicleNumber,
        type: leadMatch.unit.type,
        originLocation: {
          latitude: leadMatch.unit.location.latitude,
          longitude: leadMatch.unit.location.longitude,
        },
        estimatedArrivalMinutes: leadMatch.etaMinutes,
        routeCoordinates: leadMatch.routeWaypoints,
      },
    };

    await this.emitEvent(
      AgentEventType.RESOURCE_ALLOCATED,
      'MASTER',
      incidentId,
      severity,
      allocationPayload
    );

    console.log(
      `[Police Agent] Successfully dispatched ${claimedMatches.length} unit(s) [${dispatchedCallSigns}] to Incident ${incidentId} (Lead ETA: ${leadMatch.etaMinutes} min)`
    );
  }
}
