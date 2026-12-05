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
  BedCountUpdatedPayload,
  calculateHaversineDistanceKm,
  estimateTravelTimeMinutes,
  generateSimulatedRouteWaypoints,
  Hospital,
  Ambulance,
  RouteWaypoint,
  RoadRouteResolver,
  AllocationRecorder,
} from '@emergency/shared';

export interface HospitalRankingResult {
  hospital: Hospital;
  distanceKm: number;
  score: number;
  matchReasons: string[];
}

export interface HospitalAgentDelegates {
  queryHospitals?: () => Promise<Hospital[]> | Hospital[];
  queryAmbulances?: () => Promise<Ambulance[]> | Ambulance[];
  reserveBed?: (hospitalId: string, isIcu: boolean) => Promise<boolean> | boolean;
  assignAmbulance?: (ambulanceId: string, incidentId: string) => Promise<boolean> | boolean;
  resolveRoadRoute?: RoadRouteResolver;
  recordAllocation?: AllocationRecorder;
}

export class HospitalAgent extends BaseAgent {
  // Direct database query delegates injected to maintain agent independence
  private dbQueryHospitals?: () => Promise<Hospital[]> | Hospital[];
  private dbQueryAmbulances?: () => Promise<Ambulance[]> | Ambulance[];
  private dbReserveBed?: (hospitalId: string, isIcu: boolean) => Promise<boolean> | boolean;
  private dbAssignAmbulance?: (ambulanceId: string, incidentId: string) => Promise<boolean> | boolean;
  private dbResolveRoadRoute?: RoadRouteResolver;
  private dbRecordAllocation?: AllocationRecorder;

  constructor(
    publisher: AgentBusPublisher,
    subscriber: AgentBusSubscriber,
    delegates?: HospitalAgentDelegates
  ) {
    super('HOSPITAL', publisher, subscriber);
    if (delegates) {
      this.dbQueryHospitals = delegates.queryHospitals;
      this.dbQueryAmbulances = delegates.queryAmbulances;
      this.dbReserveBed = delegates.reserveBed;
      this.dbAssignAmbulance = delegates.assignAmbulance;
      this.dbResolveRoadRoute = delegates.resolveRoadRoute;
      this.dbRecordAllocation = delegates.recordAllocation;
    }
  }

  public setDatabaseDelegates(delegates: HospitalAgentDelegates) {
    this.dbQueryHospitals = delegates.queryHospitals;
    this.dbQueryAmbulances = delegates.queryAmbulances;
    this.dbReserveBed = delegates.reserveBed;
    this.dbAssignAmbulance = delegates.assignAmbulance;
    this.dbResolveRoadRoute = delegates.resolveRoadRoute;
    this.dbRecordAllocation = delegates.recordAllocation;
  }

  protected registerEventSubscriptions(): void {
    // 1. Listen for parallel RESOURCE_REQUEST directed to HOSPITAL
    this.subscribeToBus(
      AgentEventType.RESOURCE_REQUEST,
      async (envelope: MessageEnvelope<ResourceRequestPayload>) => {
        if (envelope.payload.targetAgent === 'HOSPITAL') {
          await this.handleResourceRequest(envelope);
        }
      },
      { consumerGroup: 'AGENT:HOSPITAL' }
    );

    // 2. Listen for external BED_COUNT_UPDATED events
    this.subscribeToBus(AgentEventType.BED_COUNT_UPDATED, (envelope: MessageEnvelope<BedCountUpdatedPayload>) => {
      console.log(`[Hospital Agent] Synced live bed telemetry: ${envelope.payload.hospitalName} has ${envelope.payload.availableBeds} beds available.`);
    });
  }

  /**
   * Evaluates available hospitals and ranks them by Distance, Capacity, and Specialty
   */
  public rankHospitals(
    hospitals: Hospital[],
    incidentLat: number,
    incidentLng: number,
    severity: number,
    incidentType: string
  ): HospitalRankingResult[] {
    const scoredHospitals: HospitalRankingResult[] = [];

    for (const hospital of hospitals) {
      if (!hospital.isActive || hospital.availableBeds <= 0) {
        continue;
      }

      const distanceKm = calculateHaversineDistanceKm(
        incidentLat,
        incidentLng,
        hospital.location.latitude,
        hospital.location.longitude
      );

      let score = 100;
      const matchReasons: string[] = [];

      // 1. Distance penalty (closer is better: subtract 4 points per km)
      score -= Math.min(60, distanceKm * 4);
      matchReasons.push(`Distance: ${distanceKm} km`);

      // 2. Capacity bonus
      const bedAvailabilityPercent = (hospital.availableBeds / hospital.totalBeds) * 100;
      if (bedAvailabilityPercent > 20) {
        score += 15;
        matchReasons.push(`Healthy Bed Capacity (${hospital.availableBeds} open)`);
      }

      // 3. Specialty / Trauma Matching
      if (severity >= 4) {
        if (hospital.traumaLevel === 1) {
          score += 25;
          matchReasons.push('Level 1 Trauma Center match for high severity');
        } else if (hospital.traumaLevel === 2) {
          score += 15;
          matchReasons.push('Level 2 Trauma Center capability');
        }
      }

      if (['CARDIAC_ARREST', 'MEDICAL_EMERGENCY'].includes(incidentType) && hospital.hasCathLab) {
        score += 15;
        matchReasons.push('Cath Lab equipped for acute cardiac intervention');
      }

      if (['FIRE_STRUCTURE', 'EXPLOSION'].includes(incidentType) && hospital.hasBurnUnit) {
        score += 20;
        matchReasons.push('Burn Unit on site for thermal trauma');
      }

      if (hospital.icuAvailableBeds > 0 && severity >= 3) {
        score += 10;
        matchReasons.push(`${hospital.icuAvailableBeds} ICU beds free`);
      }

      scoredHospitals.push({
        hospital,
        distanceKm,
        score: Math.max(0, Math.round(score)),
        matchReasons,
      });
    }

    // Sort descending by score
    scoredHospitals.sort((a, b) => b.score - a.score);
    return scoredHospitals;
  }

  /**
   * Finds the closest available ambulance matching the medical requirements
   */
  public selectNearestAmbulance(
    ambulances: Ambulance[],
    incidentLat: number,
    incidentLng: number,
    severity: number
  ): { ambulance: Ambulance; distanceKm: number; etaMinutes: number } | null {
    const available = ambulances.filter((a) => a.status === 'AVAILABLE');
    if (available.length === 0) return null;

    let bestAmbulance: Ambulance | null = null;
    let shortestDist = Infinity;

    // Prioritize Advanced Life Support (ALS) for severity >= 3
    const preferredType = severity >= 3 ? 'ADVANCED_LIFE_SUPPORT' : 'BASIC_LIFE_SUPPORT';

    // First check preferred type
    for (const amb of available) {
      if (amb.type === preferredType) {
        const dist = calculateHaversineDistanceKm(
          amb.location.latitude,
          amb.location.longitude,
          incidentLat,
          incidentLng
        );
        if (dist < shortestDist) {
          shortestDist = dist;
          bestAmbulance = amb;
        }
      }
    }

    // Fallback to any available ambulance if no preferred type found
    if (!bestAmbulance) {
      for (const amb of available) {
        const dist = calculateHaversineDistanceKm(
          amb.location.latitude,
          amb.location.longitude,
          incidentLat,
          incidentLng
        );
        if (dist < shortestDist) {
          shortestDist = dist;
          bestAmbulance = amb;
        }
      }
    }

    if (!bestAmbulance) return null;

    const etaMinutes = estimateTravelTimeMinutes(shortestDist, 'AMBULANCE');
    return {
      ambulance: bestAmbulance,
      distanceKm: shortestDist,
      etaMinutes,
    };
  }

  /**
   * Computes the complete 2-leg route:
   * Leg 1: Ambulance -> Incident Scene
   * Leg 2: Incident Scene -> Receiving Hospital
   */
  public calculateCompleteRoute(
    ambulanceLat: number,
    ambulanceLng: number,
    incidentLat: number,
    incidentLng: number,
    hospitalLat: number,
    hospitalLng: number
  ): {
    totalDistanceKm: number;
    totalDurationMinutes: number;
    waypoints: RouteWaypoint[];
    toSceneEtaMinutes: number;
    toHospitalEtaMinutes: number;
  } {
    const distToScene = calculateHaversineDistanceKm(ambulanceLat, ambulanceLng, incidentLat, incidentLng);
    const toSceneEta = estimateTravelTimeMinutes(distToScene, 'AMBULANCE');
    const leg1Waypoints = generateSimulatedRouteWaypoints(ambulanceLat, ambulanceLng, incidentLat, incidentLng, 6);

    const distToHosp = calculateHaversineDistanceKm(incidentLat, incidentLng, hospitalLat, hospitalLng);
    const toHospitalEta = estimateTravelTimeMinutes(distToHosp, 'AMBULANCE');
    const leg2Waypoints = generateSimulatedRouteWaypoints(incidentLat, incidentLng, hospitalLat, hospitalLng, 6);

    // Combine waypoints avoiding duplicate incident coordinate
    const combinedWaypoints = [...leg1Waypoints, ...leg2Waypoints.slice(1)];
    const totalDist = Number((distToScene + distToHosp).toFixed(2));
    const totalDuration = toSceneEta + toHospitalEta;

    return {
      totalDistanceKm: totalDist,
      totalDurationMinutes: totalDuration,
      waypoints: combinedWaypoints,
      toSceneEtaMinutes: toSceneEta,
      toHospitalEtaMinutes: toHospitalEta,
    };
  }

  /**
   * Main Allocation Handler for RESOURCE_REQUEST
   */
  public async handleResourceRequest(envelope: MessageEnvelope<ResourceRequestPayload>): Promise<void> {
    if (this.isPaused) {
      console.warn(`[Hospital Agent] Dispatch withheld: Agent is PAUSED by Admin control.`);
      return;
    }
    const { incidentId, incidentType, severity, location } = envelope.payload;
    console.log(`[Hospital Agent] Analyzing medical resource request for Incident ${incidentId} (Severity: ${severity})...`);

    // Retrieve hospitals and ambulances via delegates or fallback
    let hospitals = this.dbQueryHospitals ? await this.dbQueryHospitals() : [];
    let ambulances = this.dbQueryAmbulances ? await this.dbQueryAmbulances() : [];

    // Standalone fallback if database delegates were not injected
    if (hospitals.length === 0) {
      hospitals = [
        {
          id: 'hosp-001',
          name: 'Sassoon General Hospital',
          code: 'CGH-CENTRAL',
          address: 'Jayaprakash Narayan Road, Somwar Peth, Pune',
          location: { latitude: 18.525143, longitude: 73.869566 },
          contactPhone: '+91-20-26128000',
          emergencyContact: '+91-20-26127301',
          totalBeds: 450,
          availableBeds: 120,
          icuTotalBeds: 60,
          icuAvailableBeds: 18,
          emergencyTotalBeds: 50,
          emergencyAvailableBeds: 22,
          traumaLevel: 1,
          hasHelipad: true,
          hasBurnUnit: true,
          hasCathLab: true,
          totalAmbulances: 10,
          availableAmbulances: 6,
          isActive: true,
          lastBedUpdate: new Date().toISOString(),
        },
      ];
    }

    if (ambulances.length === 0) {
      ambulances = [
        {
          id: 'amb-001',
          callSign: 'MEDIC-101',
          hospitalId: 'hosp-001',
          vehicleNumber: 'MH-12-EM-1001',
          type: 'ADVANCED_LIFE_SUPPORT',
          status: 'AVAILABLE',
          location: { latitude: 18.525143, longitude: 73.869566 },
          updatedAt: new Date().toISOString(),
        },
      ];
    }

    // 1. Rank hospitals
    const rankedHospitals = this.rankHospitals(
      hospitals,
      location.latitude,
      location.longitude,
      severity,
      incidentType
    );

    if (rankedHospitals.length === 0) {
      console.warn(`[Hospital Agent] NO HOSPITALS WITH BEDS AVAILABLE for Incident ${incidentId}! Escalating...`);
      const unavailablePayload: ResourceUnavailablePayload = {
        incidentId,
        agentRole: 'HOSPITAL',
        requestedResourceKind: 'HOSPITAL_BED',
        requestedCount: 1,
        availableCount: 0,
        reason: 'Zero regional hospital beds available across all facilities in network',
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

    // 1. Atomically reserve bed across ranked hospitals (retrying if another concurrent dispatch took the last bed)
    const isIcuNeeded = severity >= 4;
    let selectedHospitalMatch = rankedHospitals[0];
    if (this.dbReserveBed) {
      let reserved = false;
      for (const candidate of rankedHospitals) {
        if (await this.dbReserveBed(candidate.hospital.id, isIcuNeeded)) {
          selectedHospitalMatch = candidate;
          reserved = true;
          break;
        }
      }
      if (!reserved) {
        console.warn(`[Hospital Agent] Concurrent bed reservation exhausted beds for Incident ${incidentId}!`);
        await this.emitEvent(AgentEventType.RESOURCE_UNAVAILABLE, 'MASTER', incidentId, severity, {
          incidentId,
          agentRole: 'HOSPITAL',
          requestedResourceKind: 'HOSPITAL_BED',
          requestedCount: 1,
          availableCount: 0,
          reason: 'Zero regional hospital beds available after concurrent reservation attempts',
          suggestedEscalation: true,
        } as ResourceUnavailablePayload);
        return;
      }
    }
    const destinationHospital = selectedHospitalMatch.hospital;

    // 2. Select and atomically claim closest available ambulance (retrying if claimed concurrently)
    let remainingAmbulances = [...ambulances];
    let assignedAmbulance: Ambulance | null = null;
    while (remainingAmbulances.length > 0) {
      const candidateMatch = this.selectNearestAmbulance(
        remainingAmbulances,
        location.latitude,
        location.longitude,
        severity
      );
      if (!candidateMatch) break;

      if (!this.dbAssignAmbulance) {
        assignedAmbulance = candidateMatch.ambulance;
        break;
      }

      const claimed = await this.dbAssignAmbulance(candidateMatch.ambulance.id, incidentId);
      if (claimed) {
        assignedAmbulance = candidateMatch.ambulance;
        break;
      }
      remainingAmbulances = remainingAmbulances.filter((a) => a.id !== candidateMatch.ambulance.id);
    }

    if (!assignedAmbulance) {
      console.warn(`[Hospital Agent] NO AMBULANCES AVAILABLE for Incident ${incidentId}!`);
      const unavailablePayload: ResourceUnavailablePayload = {
        incidentId,
        agentRole: 'HOSPITAL',
        requestedResourceKind: 'AMBULANCE',
        requestedCount: 1,
        availableCount: 0,
        reason: 'All regional fleet ambulances currently assigned or in transit',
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

    // 3. Calculate full 2-leg road route (Ambulance -> Scene -> Receiving Hospital)
    let route = this.calculateCompleteRoute(
      assignedAmbulance.location.latitude,
      assignedAmbulance.location.longitude,
      location.latitude,
      location.longitude,
      destinationHospital.location.latitude,
      destinationHospital.location.longitude
    );

    if (this.dbResolveRoadRoute) {
      try {
        const [leg1, leg2] = await Promise.all([
          this.dbResolveRoadRoute(
            assignedAmbulance.location.latitude,
            assignedAmbulance.location.longitude,
            location.latitude,
            location.longitude,
            'AMBULANCE'
          ),
          this.dbResolveRoadRoute(
            location.latitude,
            location.longitude,
            destinationHospital.location.latitude,
            destinationHospital.location.longitude,
            'AMBULANCE'
          ),
        ]);
        if (leg1?.waypoints?.length >= 2 && leg2?.waypoints?.length >= 2) {
          route = {
            totalDistanceKm: Number((leg1.distanceKm + leg2.distanceKm).toFixed(2)),
            totalDurationMinutes: leg1.durationMinutes + leg2.durationMinutes,
            waypoints: [...leg1.waypoints, ...leg2.waypoints.slice(1)],
            toSceneEtaMinutes: leg1.durationMinutes,
            toHospitalEtaMinutes: leg2.durationMinutes,
          };
        }
      } catch (err: any) {
        console.warn(`[Hospital Agent] Road route lookup failed, using fallback waypoints: ${err?.message || err}`);
      }
    }

    this.allocatedResourcesCount++;
    const allocId = `alloc-hosp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const allocNotes = `Assigned ${assignedAmbulance.callSign} (${assignedAmbulance.type}) to ${destinationHospital.name} [Trauma Level ${destinationHospital.traumaLevel}]. Reasons: ${selectedHospitalMatch.matchReasons.join(', ')}`;

    if (this.dbRecordAllocation) {
      await this.dbRecordAllocation({
        id: allocId,
        incidentId,
        resourceKind: 'AMBULANCE',
        resourceId: assignedAmbulance.id,
        agentRole: 'HOSPITAL',
        status: 'DISPATCHED',
        distanceKm: route.totalDistanceKm,
        estimatedArrivalMinutes: route.toSceneEtaMinutes,
        routeGeometry: route.waypoints,
        destinationHospitalId: destinationHospital.id,
        notes: allocNotes,
      });
    }

    // 5. Build allocation payload
    const allocationPayload: ResourceAllocatedPayload = {
      incidentId,
      agentRole: 'HOSPITAL',
      allocation: {
        id: allocId,
        incidentId,
        resourceKind: 'AMBULANCE',
        resourceId: assignedAmbulance.id,
        agentRole: 'HOSPITAL',
        status: 'DISPATCHED',
        dispatchedAt: new Date().toISOString(),
        distanceKm: route.totalDistanceKm,
        estimatedArrivalDurationMinutes: route.toSceneEtaMinutes,
        routeGeometry: route.waypoints,
        destinationHospitalId: destinationHospital.id,
        notes: allocNotes,
        updatedAt: new Date().toISOString(),
      },
      resourceDetails: {
        callSign: assignedAmbulance.callSign,
        vehicleNumber: assignedAmbulance.vehicleNumber,
        type: assignedAmbulance.type,
        originLocation: {
          latitude: assignedAmbulance.location.latitude,
          longitude: assignedAmbulance.location.longitude,
        },
        estimatedArrivalMinutes: route.toSceneEtaMinutes,
        routeCoordinates: route.waypoints,
      },
    };

    // Broadcast allocation to Master Agent & WebSocket Stream
    await this.emitEvent(
      AgentEventType.RESOURCE_ALLOCATED,
      'MASTER',
      incidentId,
      severity,
      allocationPayload
    );

    // Broadcast Bed Count Telemetry Update
    const bedUpdatePayload: BedCountUpdatedPayload = {
      hospitalId: destinationHospital.id,
      hospitalName: destinationHospital.name,
      availableBeds: destinationHospital.availableBeds - 1,
      totalBeds: destinationHospital.totalBeds,
      icuAvailable: isIcuNeeded ? Math.max(0, destinationHospital.icuAvailableBeds - 1) : destinationHospital.icuAvailableBeds,
      emergencyAvailable: Math.max(0, destinationHospital.emergencyAvailableBeds - 1),
      occupancyRatePercent: Number((((destinationHospital.totalBeds - (destinationHospital.availableBeds - 1)) / destinationHospital.totalBeds) * 100).toFixed(1)),
      updatedAt: new Date().toISOString(),
    };

    await this.emitEvent(
      AgentEventType.BED_COUNT_UPDATED,
      'BROADCAST',
      destinationHospital.id,
      2,
      bedUpdatePayload
    );

    console.log(
      `[Hospital Agent] Dispatched ${assignedAmbulance.callSign} -> Scene ETA: ${route.toSceneEtaMinutes}m -> Receiving: ${destinationHospital.name} (Bed Reserved)`
    );
  }
}
