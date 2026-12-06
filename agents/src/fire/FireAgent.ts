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
  FireTruck,
  FireTruckType,
  RouteWaypoint,
  RoadRouteResolver,
  AllocationRecorder,
} from '@emergency/shared';

export interface FireDispatchRequirement {
  count: number;
  requiredTypes: FireTruckType[];
  minimumWaterCapacityLiters: number;
  tacticalNotes: string;
}

export interface SelectedFireTruckMatch {
  truck: FireTruck;
  distanceKm: number;
  etaMinutes: number;
  routeWaypoints: RouteWaypoint[];
}

export interface FireAgentDelegates {
  queryFireTrucks?: () => Promise<FireTruck[]> | FireTruck[];
  assignFireTruck?: (truckId: string, incidentId: string) => Promise<boolean> | boolean;
  resolveRoadRoute?: RoadRouteResolver;
  recordAllocation?: AllocationRecorder;
}

export class FireAgent extends BaseAgent {
  private dbQueryFireTrucks?: () => Promise<FireTruck[]> | FireTruck[];
  private dbAssignFireTruck?: (truckId: string, incidentId: string) => Promise<boolean> | boolean;
  private dbResolveRoadRoute?: RoadRouteResolver;
  private dbRecordAllocation?: AllocationRecorder;

  constructor(
    publisher: AgentBusPublisher,
    subscriber: AgentBusSubscriber,
    delegates?: FireAgentDelegates
  ) {
    super('FIRE', publisher, subscriber);
    if (delegates) {
      this.dbQueryFireTrucks = delegates.queryFireTrucks;
      this.dbAssignFireTruck = delegates.assignFireTruck;
      this.dbResolveRoadRoute = delegates.resolveRoadRoute;
      this.dbRecordAllocation = delegates.recordAllocation;
    }
  }

  public setDatabaseDelegates(delegates: FireAgentDelegates) {
    this.dbQueryFireTrucks = delegates.queryFireTrucks;
    this.dbAssignFireTruck = delegates.assignFireTruck;
    this.dbResolveRoadRoute = delegates.resolveRoadRoute;
    this.dbRecordAllocation = delegates.recordAllocation;
  }

  protected registerEventSubscriptions(): void {
    this.subscribeToBus(
      AgentEventType.RESOURCE_REQUEST,
      async (envelope: MessageEnvelope<ResourceRequestPayload>) => {
        if (envelope.payload.targetAgent === 'FIRE') {
          await this.handleResourceRequest(envelope);
        }
      },
      { consumerGroup: 'AGENT:FIRE' }
    );
  }

  /**
   * Determine exact apparatus requirements based on Incident Type and Severity (1 to 5)
   */
  public determineApparatusRequirements(severity: number, incidentType: string): FireDispatchRequirement {
    // 1. Toxic Chemical or Gas Leak incidents
    if (incidentType === 'HAZMAT_SPILL' || incidentType === 'GAS_LEAK') {
      return {
        count: severity >= 4 ? 3 : severity >= 3 ? 2 : 1,
        requiredTypes: severity >= 4 ? ['HAZMAT', 'PUMPER'] : ['HAZMAT'],
        minimumWaterCapacityLiters: 2500,
        tacticalNotes: 'Hazmat Containment Protocol: Dispatched specialized decontamination apparatus and chemical suppression foam.',
      };
    }

    // 2. Building Structural Collapse
    if (incidentType === 'BUILDING_COLLAPSE') {
      return {
        count: severity >= 4 ? 2 : 1,
        requiredTypes: severity >= 4 ? ['LADDER', 'RESCUE_TENDER'] : ['LADDER'],
        minimumWaterCapacityLiters: 2000,
        tacticalNotes: 'Heavy Rescue & Structural Collapse: Deployed 42m aerial ladder and hydraulic search & rescue apparatus.',
      };
    }

    // 3. Structure Fire / Explosion
    if (incidentType === 'FIRE_STRUCTURE' || incidentType === 'EXPLOSION') {
      if (severity >= 4) {
        return {
          count: 2,
          requiredTypes: ['PUMPER', 'LADDER'],
          minimumWaterCapacityLiters: 6500,
          tacticalNotes: 'Major Structure Fire: Heavy pumper and 42m aerial ladder apparatus dispatched (2 units max).',
        };
      } else if (severity === 3) {
        return {
          count: 1,
          requiredTypes: ['PUMPER'],
          minimumWaterCapacityLiters: 4500,
          tacticalNotes: 'Structure Fire Response: Primary heavy pumper engine dispatched.',
        };
      } else {
        return {
          count: 1,
          requiredTypes: ['PUMPER'],
          minimumWaterCapacityLiters: 3000,
          tacticalNotes: 'Single Engine Response: Heavy pumper dispatched for localized fire control.',
        };
      }
    }

    // 4. Wildfire
    if (incidentType === 'FIRE_WILDFIRE') {
      return {
        count: severity >= 4 ? 2 : 1,
        requiredTypes: severity >= 4 ? ['PUMPER', 'WATER_TANKER'] : ['PUMPER'],
        minimumWaterCapacityLiters: 8000,
        tacticalNotes: 'Wildfire Rapid Suppression: High-volume water tanker and wildland pumper assigned.',
      };
    }

    // 5. Default Response (e.g. Traffic accidents with trapped victims or vehicle fires)
    return {
      count: severity >= 4 ? 2 : 1,
      requiredTypes: severity >= 4 ? ['RESCUE_TENDER', 'PUMPER'] : ['PUMPER'],
      minimumWaterCapacityLiters: 3000,
      tacticalNotes: 'Standard Fire & Rescue Response: Extrication equipment and engine standby assigned.',
    };
  }

  /**
   * Selects nearest available trucks matching apparatus types
   */
  public selectNearestTrucks(
    trucks: FireTruck[],
    incidentLat: number,
    incidentLng: number,
    requirements: FireDispatchRequirement
  ): SelectedFireTruckMatch[] {
    const available = trucks.filter((t) => t.status === 'AVAILABLE');
    if (available.length === 0) return [];

    const selected: SelectedFireTruckMatch[] = [];
    const usedTruckIds = new Set<string>();

    for (const targetType of requirements.requiredTypes) {
      let bestTruck: FireTruck | null = null;
      let shortestDist = Infinity;

      // 1. Try to find truck of exact requested apparatus type
      for (const t of available) {
        if (usedTruckIds.has(t.id)) continue;

        if (t.type === targetType) {
          const dist = calculateHaversineDistanceKm(
            t.location.latitude,
            t.location.longitude,
            incidentLat,
            incidentLng
          );
          if (dist < shortestDist) {
            shortestDist = dist;
            bestTruck = t;
          }
        }
      }

      // 2. Fallback to any closest available truck if exact type is unavailable
      if (!bestTruck) {
        for (const t of available) {
          if (usedTruckIds.has(t.id)) continue;

          const dist = calculateHaversineDistanceKm(
            t.location.latitude,
            t.location.longitude,
            incidentLat,
            incidentLng
          );
          if (dist < shortestDist) {
            shortestDist = dist;
            bestTruck = t;
          }
        }
      }

      if (bestTruck) {
        usedTruckIds.add(bestTruck.id);
        const etaMinutes = estimateTravelTimeMinutes(shortestDist, 'FIRE_TRUCK');
        const waypoints = generateSimulatedRouteWaypoints(
          bestTruck.location.latitude,
          bestTruck.location.longitude,
          incidentLat,
          incidentLng,
          7
        );

        selected.push({
          truck: bestTruck,
          distanceKm: shortestDist,
          etaMinutes,
          routeWaypoints: waypoints,
        });
      }
    }

    return selected;
  }

  /**
   * Main Handler for Fire Resource Requests
   */
  public async handleResourceRequest(envelope: MessageEnvelope<ResourceRequestPayload>): Promise<void> {
    if (this.isPaused) {
      console.warn(`[Fire Agent] Dispatch withheld: Agent is PAUSED by Admin control.`);
      return;
    }
    const { incidentId, incidentType, severity, location } = envelope.payload;
    console.log(`[Fire Agent] Analyzing fire apparatus dispatch for ${incidentType} at Incident ${incidentId} (Severity: ${severity})...`);

    // Retrieve active fire fleet via delegate or fallback
    let allTrucks = this.dbQueryFireTrucks ? await this.dbQueryFireTrucks() : [];

    // Standalone fallback if database delegate not wired
    if (allTrucks.length === 0) {
      allTrucks = [
        {
          id: 'ft-001',
          callSign: 'TENDER-01',
          stationId: 'fire-001',
          vehicleNumber: 'MH-12-FD-0011',
          type: 'PUMPER',
          waterCapacityLiters: 4500,
          foamCapacityLiters: 600,
          ladderHeightMeters: 0,
          status: 'AVAILABLE',
          location: { latitude: 18.506553, longitude: 73.865258 },
          captainName: 'Capt. R. Kulkarni',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ft-002',
          callSign: 'LADDER-01',
          stationId: 'fire-001',
          vehicleNumber: 'MH-12-FD-0012',
          type: 'LADDER',
          waterCapacityLiters: 2000,
          foamCapacityLiters: 300,
          ladderHeightMeters: 42,
          status: 'AVAILABLE',
          location: { latitude: 18.5069, longitude: 73.8657 },
          captainName: 'Capt. V. Rao',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ft-003',
          callSign: 'HAZMAT-01',
          stationId: 'fire-002',
          vehicleNumber: 'MH-12-FD-0021',
          type: 'HAZMAT',
          waterCapacityLiters: 2500,
          foamCapacityLiters: 1200,
          ladderHeightMeters: 0,
          status: 'AVAILABLE',
          location: { latitude: 18.5562, longitude: 73.8735 },
          captainName: 'Capt. D. More',
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'ft-004',
          callSign: 'TENDER-03',
          stationId: 'fire-003',
          vehicleNumber: 'MH-12-FD-0031',
          type: 'PUMPER',
          waterCapacityLiters: 4000,
          foamCapacityLiters: 500,
          ladderHeightMeters: 0,
          status: 'AVAILABLE',
          location: { latitude: 18.506727, longitude: 73.832804 },
          captainName: 'Capt. P. Joshi',
          updatedAt: new Date().toISOString(),
        },
      ];
    }

    const baseRequirements = this.determineApparatusRequirements(severity, incidentType);
    const requestedCount = envelope.payload.requiredResources?.count;
    const effectiveCount =
      typeof requestedCount === 'number' && requestedCount > 0
        ? Math.min(baseRequirements.count, Math.max(1, requestedCount))
        : baseRequirements.count;
    const requirements: FireDispatchRequirement = {
      ...baseRequirements,
      count: effectiveCount,
      requiredTypes: baseRequirements.requiredTypes.slice(0, effectiveCount),
    };
    let claimedMatches: SelectedFireTruckMatch[] = [];
    if (this.dbAssignFireTruck) {
      let remainingTrucks = [...allTrucks];
      while (claimedMatches.length < requirements.count && remainingTrucks.length > 0) {
        const candidates = this.selectNearestTrucks(remainingTrucks, location.latitude, location.longitude, {
          ...requirements,
          count: requirements.count - claimedMatches.length,
        });
        if (candidates.length === 0) break;

        for (const m of candidates) {
          remainingTrucks = remainingTrucks.filter((t) => t.id !== m.truck.id);
          if (await this.dbAssignFireTruck(m.truck.id, incidentId)) {
            claimedMatches.push(m);
            if (claimedMatches.length >= requirements.count) break;
          }
        }
      }
    } else {
      claimedMatches = this.selectNearestTrucks(allTrucks, location.latitude, location.longitude, requirements);
    }

    if (claimedMatches.length === 0) {
      console.warn(`[Fire Agent] NO FIRE APPARATUS AVAILABLE for Incident ${incidentId}!`);
      const unavailablePayload: ResourceUnavailablePayload = {
        incidentId,
        agentRole: 'FIRE',
        requestedResourceKind: 'FIRE_TRUCK',
        requestedCount: requirements.count,
        availableCount: 0,
        reason: 'All regional fire apparatus and pumper engines deployed on active fire scenes',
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
              m.truck.location.latitude,
              m.truck.location.longitude,
              location.latitude,
              location.longitude,
              'FIRE_TRUCK'
            );
            if (road?.waypoints?.length >= 2) {
              m.routeWaypoints = road.waypoints;
              m.distanceKm = road.distanceKm;
              m.etaMinutes = road.durationMinutes;
            }
          } catch (err: any) {
            console.warn(`[Fire Agent] Road route lookup failed for ${m.truck.callSign}: ${err?.message || err}`);
          }
        })
      );
    }

    // Lead apparatus represents the primary command engine
    const leadMatch = claimedMatches[0];
    const totalWater = claimedMatches.reduce((acc, m) => acc + m.truck.waterCapacityLiters, 0);
    const dispatchedCallSigns = claimedMatches
      .map((m) => `${m.truck.callSign} (${m.truck.type}, ${m.truck.waterCapacityLiters}L)`)
      .join(', ');

    if (this.dbRecordAllocation) {
      await Promise.all(
        claimedMatches.map((m, idx) =>
          this.dbRecordAllocation!({
            id: `alloc-fire-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
            incidentId,
            resourceKind: 'FIRE_TRUCK',
            resourceId: m.truck.id,
            agentRole: 'FIRE',
            status: 'DISPATCHED',
            distanceKm: Number(m.distanceKm.toFixed(2)),
            estimatedArrivalMinutes: m.etaMinutes,
            routeGeometry: m.routeWaypoints,
            notes: `${requirements.tacticalNotes} Apparatus: ${m.truck.callSign} (${m.truck.type}, ${m.truck.waterCapacityLiters}L).`,
          })
        )
      );
    }

    this.allocatedResourcesCount += claimedMatches.length;

    const allocationPayload: ResourceAllocatedPayload = {
      incidentId,
      agentRole: 'FIRE',
      allocation: {
        id: `alloc-fire-${Date.now()}`,
        incidentId,
        resourceKind: 'FIRE_TRUCK',
        resourceId: leadMatch.truck.id,
        agentRole: 'FIRE',
        status: 'DISPATCHED',
        dispatchedAt: new Date().toISOString(),
        distanceKm: leadMatch.distanceKm,
        estimatedArrivalDurationMinutes: leadMatch.etaMinutes,
        routeGeometry: leadMatch.routeWaypoints,
        notes: `${requirements.tacticalNotes} Dispatched apparatus: ${dispatchedCallSigns}. Combined water volume: ${totalWater} Liters.`,
        updatedAt: new Date().toISOString(),
      },
      resourceDetails: {
        callSign: leadMatch.truck.callSign,
        vehicleNumber: leadMatch.truck.vehicleNumber,
        type: leadMatch.truck.type,
        originLocation: {
          latitude: leadMatch.truck.location.latitude,
          longitude: leadMatch.truck.location.longitude,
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
      `[Fire Agent] Dispatched ${claimedMatches.length} apparatus [${dispatchedCallSigns}] to Incident ${incidentId} (Lead ETA: ${leadMatch.etaMinutes} min)`
    );
  }
}
