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
  DisasterTeam,
  Shelter,
  EvacuationZone,
  AgentLog,
  Incident,
  calculateHaversineDistanceKm,
  estimateTravelTimeMinutes,
  generateSimulatedRouteWaypoints,
  RouteWaypoint,
  RoadRouteResolver,
  SYSTEM_CONSTANTS,
} from '@emergency/shared';

export interface DisasterDeploymentResult {
  disasterActivated: boolean;
  isMassCasualty: boolean;
  selectedTeam?: DisasterTeam;
  distanceKm: number;
  estimatedArrivalMinutes: number;
  routeGeometry: { lat: number; lng: number }[];
  evacuationZone?: EvacuationZone;
  allocatedShelter?: {
    shelter: Shelter;
    evacueesAllocated: number;
    distanceKm: number;
  };
  interAgentRequestsEmitted: string[];
  decisionReasons: string[];
}

export interface DisasterTeamAssignmentDetails {
  distanceKm?: number;
  estimatedArrivalMinutes?: number;
  routeGeometry?: RouteWaypoint[];
  notes?: string;
}

export interface DisasterAgentDelegates {
  queryTeams?: () => Promise<DisasterTeam[]> | DisasterTeam[];
  assignTeam?: (
    teamId: string,
    incidentId: string,
    details?: DisasterTeamAssignmentDetails
  ) => Promise<boolean> | boolean;
  queryShelters?: () => Promise<Shelter[]> | Shelter[];
  allocateShelter?: (shelterId: string, incidentId: string, count: number) => Promise<boolean> | boolean;
  createEvacuationZone?: (zone: EvacuationZone) => Promise<boolean> | boolean;
  logDecision?: (log: AgentLog) => Promise<void> | void;
  resolveRoadRoute?: RoadRouteResolver;
}

export class DisasterAgent extends BaseAgent {
  // Database access delegates injected by DisasterService
  private dbQueryTeams?: () => Promise<DisasterTeam[]> | DisasterTeam[];
  private dbAssignTeam?: (
    teamId: string,
    incidentId: string,
    details?: DisasterTeamAssignmentDetails
  ) => Promise<boolean> | boolean;
  private dbQueryShelters?: () => Promise<Shelter[]> | Shelter[];
  private dbAllocateShelter?: (shelterId: string, incidentId: string, count: number) => Promise<boolean> | boolean;
  private dbCreateEvacuationZone?: (zone: EvacuationZone) => Promise<boolean> | boolean;
  private dbLogDecision?: (log: AgentLog) => Promise<void> | void;
  private dbResolveRoadRoute?: RoadRouteResolver;
  private mobilizedEscalations: Set<string> = new Set();

  // Fallback state when run in standalone cluster
  private fallbackTeams: DisasterTeam[] = [
    {
      id: 'disaster-001',
      teamCode: 'NDRF-BAT-05',
      teamType: 'NDRF_BATTALION',
      name: '5th National Disaster Response Battalion (NDRF)',
      headquarters: '5th NDRF Battalion HQ, Sudumbare (Talegaon-Chakan Rd), Pune',
      baseLocation: { latitude: 18.729, longitude: 73.684 },
      memberCount: 90,
      leaderName: 'Commandant Rajesh Varma',
      contactPhone: '+91-20-27660100',
      specializedEquipment: [
        'Heavy Hydraulic Cutters',
        'Canine Search Units',
        'Inflatable Rescue Boats',
        'Chemical Decontamination Tents',
        'Mobile Satellite Comms',
      ],
      status: 'AVAILABLE',
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'disaster-002',
      teamCode: 'SDRF-CO-09',
      teamType: 'SDRF_QUICK_RESPONSE',
      name: '9th State Disaster Rapid Response Force (SDRF)',
      headquarters: 'Shivajinagar Police Parade Ground, Shivajinagar, Pune',
      baseLocation: { latitude: 18.530363, longitude: 73.845024 },
      memberCount: 50,
      leaderName: 'Deputy Commandant Sunita Deshmukh',
      contactPhone: '+91-20-25530200',
      specializedEquipment: [
        'High-angle Rope Rescue Kits',
        'Structural Acoustic Sensors',
        'Mass Casualty Trauma Kits',
        'Portable Water Purification Systems',
      ],
      status: 'AVAILABLE',
      updatedAt: new Date().toISOString(),
    },
  ];

  private fallbackShelters: Shelter[] = [
    {
      id: 'shelter-001',
      code: 'SHELTER-BALEWADI',
      name: 'Shree Shiv Chhatrapati Sports Complex, Balewadi',
      address: 'Mahalunge-Balewadi Road, Balewadi, Pune',
      location: { latitude: 18.574742, longitude: 73.7606 },
      capacity: 1500,
      currentOccupancy: 0,
      availableCapacity: 1500,
      facilities: ['Medical Triage Station', 'Mobile Emergency Power', 'Potable Water Filtration', 'Sanitation Blocks'],
      contactPhone: '+91-20-27390111',
      isActive: true,
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'shelter-002',
      code: 'SHELTER-NEHRU',
      name: 'Jawaharlal Nehru Stadium Relief Arena, Swargate',
      address: 'Tilak Road, Swargate, Pune',
      location: { latitude: 18.502265, longitude: 73.855671 },
      capacity: 1200,
      currentOccupancy: 0,
      availableCapacity: 1200,
      facilities: ['General First Aid', 'Blankets & Emergency Cots', 'High-Volume Kitchen', 'Satellite Comms'],
      contactPhone: '+91-20-24440222',
      isActive: true,
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'shelter-003',
      code: 'SHELTER-KOREGAON',
      name: 'Koregaon Park Municipal Relief Ground',
      address: 'Lane 7, Koregaon Park, Pune',
      location: { latitude: 18.536623, longitude: 73.893274 },
      capacity: 800,
      currentOccupancy: 0,
      availableCapacity: 800,
      facilities: ['Decontamination Tent', 'Pediatric Care', 'Drinking Water Supply'],
      contactPhone: '+91-20-26120333',
      isActive: true,
      updatedAt: new Date().toISOString(),
    },
  ];

  constructor(
    publisher: AgentBusPublisher,
    subscriber: AgentBusSubscriber,
    delegates?: DisasterAgentDelegates
  ) {
    super('DISASTER', publisher, subscriber);
    if (delegates) {
      this.dbQueryTeams = delegates.queryTeams;
      this.dbAssignTeam = delegates.assignTeam;
      this.dbQueryShelters = delegates.queryShelters;
      this.dbAllocateShelter = delegates.allocateShelter;
      this.dbCreateEvacuationZone = delegates.createEvacuationZone;
      this.dbLogDecision = delegates.logDecision;
      this.dbResolveRoadRoute = delegates.resolveRoadRoute;
    }
  }

  public setDatabaseDelegates(delegates: DisasterAgentDelegates): void {
    this.dbQueryTeams = delegates.queryTeams;
    this.dbAssignTeam = delegates.assignTeam;
    this.dbQueryShelters = delegates.queryShelters;
    this.dbAllocateShelter = delegates.allocateShelter;
    this.dbCreateEvacuationZone = delegates.createEvacuationZone;
    this.dbLogDecision = delegates.logDecision;
    this.dbResolveRoadRoute = delegates.resolveRoadRoute;
  }

  public resetState(): void {
    this.mobilizedEscalations.clear();
  }

  protected registerEventSubscriptions(): void {
    const group = { consumerGroup: 'AGENT:DISASTER' };

    // 1. Listen for explicit RESOURCE_REQUEST directed to DISASTER
    this.subscribeToBus(
      AgentEventType.RESOURCE_REQUEST,
      async (envelope: MessageEnvelope<ResourceRequestPayload>) => {
        if (envelope.payload.targetAgent === 'DISASTER') {
          await this.handleResourceRequest(envelope);
        }
      },
      group
    );

    // 2. Listen for ESCALATION alerts across the municipal network
    this.subscribeToBus(
      AgentEventType.ESCALATION,
      async (envelope: MessageEnvelope<any>) => {
        await this.handleEscalationAlert(envelope);
      },
      group
    );
  }

  /**
   * Evaluates if incident meets activation thresholds for Disaster & Civil Protection
   */
  public evaluateActivationThreshold(
    severity: number,
    incidentType: string,
    isMassCasualty = false,
    casualtyCount = 0
  ): { shouldActivate: boolean; reasons: string[] } {
    const reasons: string[] = [];
    let shouldActivate = false;

    if (severity === 5) {
      shouldActivate = true;
      reasons.push('Maximum municipal catastrophe threshold reached (Severity 5)');
    }

    const disasterTypes = [
      'BUILDING_COLLAPSE',
      'NATURAL_DISASTER',
      'FLOOD',
      'EARTHQUAKE',
      'EXPLOSION',
      'HAZMAT_SPILL',
    ];

    if (disasterTypes.includes(incidentType)) {
      shouldActivate = true;
      reasons.push(`Incident category '${incidentType}' requires specialized national/state disaster response`);
    }

    if (isMassCasualty || casualtyCount >= 5) {
      shouldActivate = true;
      reasons.push(`Mass casualty threshold declared (${casualtyCount || 5}+ affected casualties)`);
    }

    return { shouldActivate, reasons };
  }

  /**
   * Main disaster planning, battalion mobilization, and shelter/evacuation pipeline
   */
  public async planDisasterResponse(
    incidentId: string,
    incidentType: string,
    severity: number,
    location: { latitude: number; longitude: number; address?: string },
    isMassCasualty = false,
    estimatedEvacuees = 50,
    emitInterAgentRequests = true
  ): Promise<DisasterDeploymentResult> {
    const startTime = Date.now();
    const decisionReasons: string[] = [];
    const interAgentRequestsEmitted: string[] = [];

    // 1. Check activation criteria
    const threshold = this.evaluateActivationThreshold(severity, incidentType, isMassCasualty);
    decisionReasons.push(...threshold.reasons);

    // 2. Retrieve disaster relief teams
    const teams = this.dbQueryTeams ? await this.dbQueryTeams() : this.fallbackTeams;
    const availableTeams = teams.filter((t) => t.status === 'AVAILABLE');

    if (availableTeams.length === 0) {
      // Trigger regional mutual-aid escalation
      decisionReasons.push('All local disaster battalions currently deployed. Mobilizing standby reserve battalion.');
    }

    // 3. Match battalion equipment & distance
    const rankedTeams = availableTeams.map((team) => {
      const dist = calculateHaversineDistanceKm(
        location.latitude,
        location.longitude,
        team.baseLocation.latitude,
        team.baseLocation.longitude
      );

      let specialtyScore = 0;
      if (incidentType === 'BUILDING_COLLAPSE' || incidentType === 'EARTHQUAKE') {
        if (team.specializedEquipment.some((eq) => eq.includes('Hydraulic') || eq.includes('Canine'))) {
          specialtyScore += 60;
        }
        if (team.teamType === 'NDRF_BATTALION') {
          specialtyScore += 30; // Heavy national USAR battalion
        }
      } else if (incidentType === 'FLOOD') {
        if (team.specializedEquipment.some((eq) => eq.includes('Boats') || eq.includes('Water Purification'))) {
          specialtyScore += 50;
        }
      } else if (incidentType === 'HAZMAT_SPILL' || incidentType === 'EXPLOSION') {
        if (team.specializedEquipment.some((eq) => eq.includes('Decontamination'))) {
          specialtyScore += 50;
        }
      }

      // Total score: specialty bonus - distance penalty
      const score = specialtyScore - dist * 2;
      return { team, distanceKm: dist, score };
    });

    rankedTeams.sort((a, b) => b.score - a.score);

    const selectedCandidate = rankedTeams[0] || (teams[0] ? { team: teams[0], distanceKm: 8.5, score: 0 } : undefined);
    const selectedTeam = selectedCandidate?.team;
    const originLat = selectedTeam ? selectedTeam.baseLocation.latitude : location.latitude + 0.05;
    const originLng = selectedTeam ? selectedTeam.baseLocation.longitude : location.longitude - 0.07;

    let distanceKm = selectedCandidate ? Number(selectedCandidate.distanceKm.toFixed(2)) : 8.5;
    let estimatedArrivalMinutes = estimateTravelTimeMinutes(distanceKm, 'DISASTER_TEAM');
    let routeGeometry: RouteWaypoint[] = generateSimulatedRouteWaypoints(
      originLat,
      originLng,
      location.latitude,
      location.longitude,
      12
    );

    if (selectedTeam && this.dbResolveRoadRoute) {
      try {
        const roadRoute = await this.dbResolveRoadRoute(
          originLat,
          originLng,
          location.latitude,
          location.longitude,
          'DISASTER_TEAM'
        );
        if (roadRoute?.waypoints?.length >= 2) {
          routeGeometry = roadRoute.waypoints;
          distanceKm = roadRoute.distanceKm;
          estimatedArrivalMinutes = roadRoute.durationMinutes;
        }
      } catch (err: any) {
        console.warn(`[Disaster Agent] Road route resolution failed, using fallback path: ${err?.message || err}`);
      }
    }

    if (selectedTeam) {
      decisionReasons.push(
        `Selected ${selectedTeam.name} (${selectedTeam.teamCode}) at ${distanceKm} km (ETA: ${estimatedArrivalMinutes} min) based on apparatus match [${selectedTeam.specializedEquipment.slice(0, 2).join(', ')}]`
      );

      // Update DB status if delegate is bound
      if (this.dbAssignTeam) {
        await this.dbAssignTeam(selectedTeam.id, incidentId, {
          distanceKm,
          estimatedArrivalMinutes,
          routeGeometry,
          notes: `Mobilized ${selectedTeam.teamCode} from ${selectedTeam.headquarters}`,
        });
      } else {
        selectedTeam.status = 'ASSIGNED';
      }
    }

    // 4. Handle Mass-Casualty Protocol: Evacuation Zone & Shelter Allocation
    let evacuationZone: EvacuationZone | undefined;
    let allocatedShelter: { shelter: Shelter; evacueesAllocated: number; distanceKm: number } | undefined;

    const requiresEvacuation = isMassCasualty || severity >= 4 || ['BUILDING_COLLAPSE', 'HAZMAT_SPILL', 'FLOOD', 'EARTHQUAKE'].includes(incidentType);

    if (requiresEvacuation) {
      // Find nearest shelter with capacity
      const shelters = this.dbQueryShelters ? await this.dbQueryShelters() : this.fallbackShelters;
      const eligibleShelters = shelters
        .filter((s) => s.isActive && s.availableCapacity >= estimatedEvacuees)
        .map((s) => {
          const dist = calculateHaversineDistanceKm(
            location.latitude,
            location.longitude,
            s.location.latitude,
            s.location.longitude
          );
          return { shelter: s, distanceKm: Number(dist.toFixed(2)) };
        });

      eligibleShelters.sort((a, b) => a.distanceKm - b.distanceKm);
      const chosenShelterEntry = eligibleShelters[0] || { shelter: shelters[0], distanceKm: 4.2 };

      if (chosenShelterEntry && chosenShelterEntry.shelter) {
        if (this.dbAllocateShelter) {
          await this.dbAllocateShelter(chosenShelterEntry.shelter.id, incidentId, estimatedEvacuees);
        } else {
          chosenShelterEntry.shelter.currentOccupancy += estimatedEvacuees;
          chosenShelterEntry.shelter.availableCapacity = Math.max(0, chosenShelterEntry.shelter.capacity - chosenShelterEntry.shelter.currentOccupancy);
        }

        allocatedShelter = {
          shelter: chosenShelterEntry.shelter,
          evacueesAllocated: estimatedEvacuees,
          distanceKm: chosenShelterEntry.distanceKm,
        };

        decisionReasons.push(
          `Allocated emergency shelter: ${chosenShelterEntry.shelter.name} (${chosenShelterEntry.distanceKm} km away) with capacity for ${estimatedEvacuees} evacuees`
        );
      }

      // Establish Evacuation Perimeter Zone
      const perimeterRadiusMeters = incidentType === 'HAZMAT_SPILL' ? 1200 : incidentType === 'BUILDING_COLLAPSE' ? 800 : 500;
      evacuationZone = {
        id: `evac-zone-${Date.now()}`,
        incidentId,
        name: `Civil Protection Evacuation Perimeter (${incidentType})`,
        radiusMeters: perimeterRadiusMeters,
        centerLocation: {
          latitude: location.latitude,
          longitude: location.longitude,
          address: location.address,
        },
        riskLevel: severity >= 4 ? 'CRITICAL' : 'HIGH',
        designatedShelterId: chosenShelterEntry?.shelter.id,
        designatedShelterName: chosenShelterEntry?.shelter.name,
        safeRouteDescription: `Direct egress eastward toward ${chosenShelterEntry?.shelter.name}. Avoid downwind plume areas.`,
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
      };

      if (this.dbCreateEvacuationZone) {
        await this.dbCreateEvacuationZone(evacuationZone);
      }

      decisionReasons.push(
        `Established ${perimeterRadiusMeters}m radius active evacuation zone with safe corridor toward ${chosenShelterEntry?.shelter.name}`
      );
    }

    // 5. Inter-Agent Requests for Joint Disaster Coordination
    if (emitInterAgentRequests && (requiresEvacuation || isMassCasualty)) {
      // Request Medical Transport
      await this.emitEvent(
        AgentEventType.RESOURCE_REQUEST,
        'HOSPITAL',
        incidentId,
        5,
        {
          incidentId,
          incidentType,
          severity: 5,
          targetAgent: 'HOSPITAL',
          location,
          requiredResources: {
            kind: 'AMBULANCE',
            count: 1,
            specialRequirements: ['MASS_CASUALTY_TRIAGE'],
          },
        }
      );
      interAgentRequestsEmitted.push('HOSPITAL (1x Multi-Casualty Transport Ambulance)');

      // Request Police Perimeter Cordoning
      await this.emitEvent(
        AgentEventType.RESOURCE_REQUEST,
        'POLICE',
        incidentId,
        5,
        {
          incidentId,
          incidentType,
          severity: 5,
          targetAgent: 'POLICE',
          location,
          requiredResources: {
            kind: 'POLICE_UNIT',
            count: 1,
            specialRequirements: ['EVACUATION_PERIMETER_CORDON'],
          },
        }
      );
      interAgentRequestsEmitted.push('POLICE (1x Perimeter Cordon & Evacuation Corridor Unit)');
    }

    // 6. Record Explainable Decision Log
    const durationMs = Date.now() - startTime;
    const logEntry: AgentLog = {
      id: `log-disaster-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      incidentId,
      agentRole: 'DISASTER',
      eventType: 'DISASTER_MOBILIZATION',
      severityLevel: (severity as any),
      summary: `Disaster Protocol Executed: ${selectedTeam?.teamCode || 'NDRF'} dispatched to Incident ${incidentId}`,
      decisionReason: decisionReasons.join('. '),
      inputPayload: { incidentId, incidentType, severity, location, isMassCasualty },
      outputPayload: {
        teamDeployed: selectedTeam?.teamCode,
        shelter: allocatedShelter?.shelter.name,
        evacuationRadiusMeters: evacuationZone?.radiusMeters,
        interAgentRequestsEmitted,
      },
      executionDurationMs: durationMs,
      conflictResolved: false,
      timestamp: new Date().toISOString(),
    };

    if (this.dbLogDecision) {
      await this.dbLogDecision(logEntry);
    }

    return {
      disasterActivated: true,
      isMassCasualty,
      selectedTeam,
      distanceKm,
      estimatedArrivalMinutes,
      routeGeometry,
      evacuationZone,
      allocatedShelter,
      interAgentRequestsEmitted,
      decisionReasons,
    };
  }

  /**
   * Internal Event Handler for RESOURCE_REQUEST
   */
  private async handleResourceRequest(envelope: MessageEnvelope<ResourceRequestPayload>): Promise<void> {
    if (this.isPaused) {
      console.warn(`[Disaster Agent] Protocol withheld: Agent is PAUSED by Admin control.`);
      return;
    }
    const { incidentId, location, severity, incidentType } = envelope.payload;
    console.log(`[Disaster Agent] *** DISASTER PROTOCOL ACTIVATED *** for Incident ${incidentId} (${incidentType}, Severity: ${severity})`);

    const result = await this.planDisasterResponse(
      incidentId,
      incidentType,
      severity,
      location,
      severity >= 4,
      0,
      false
    );

    const allocationPayload: ResourceAllocatedPayload = {
      incidentId,
      agentRole: 'DISASTER',
      allocation: {
        id: `alloc-disaster-${Date.now()}`,
        incidentId,
        resourceKind: 'DISASTER_TEAM',
        resourceId: result.selectedTeam?.id || 'disaster-001',
        agentRole: 'DISASTER',
        status: 'DISPATCHED',
        dispatchedAt: new Date().toISOString(),
        distanceKm: result.distanceKm,
        estimatedArrivalDurationMinutes: result.estimatedArrivalMinutes,
        routeGeometry: result.routeGeometry,
        notes: `NDRF/SDRF Battalion mobilized. Shelter: ${result.allocatedShelter?.shelter.name || 'None'}. Reasons: ${result.decisionReasons.slice(0, 2).join('; ')}`,
        updatedAt: new Date().toISOString(),
      },
      resourceDetails: {
        callSign: result.selectedTeam?.teamCode || 'NDRF-BAT-05-ALPHA',
        type: result.selectedTeam?.teamType || 'NDRF_BATTALION',
        originLocation: {
          latitude: result.selectedTeam?.baseLocation.latitude || location.latitude + 0.05,
          longitude: result.selectedTeam?.baseLocation.longitude || location.longitude - 0.07,
        },
        estimatedArrivalMinutes: result.estimatedArrivalMinutes,
        routeCoordinates: result.routeGeometry,
      },
    };

    this.allocatedResourcesCount++;

    await this.emitEvent(
      AgentEventType.RESOURCE_ALLOCATED,
      'MASTER',
      incidentId,
      (severity as any),
      allocationPayload
    );

    console.log(`[Disaster Agent] Deployed ${result.selectedTeam?.teamCode || 'NDRF-BAT-05-ALPHA'} to Incident ${incidentId} (ETA: ${result.estimatedArrivalMinutes} min)`);
  }

  /**
   * Internal Event Handler for ESCALATION
   */
  private async handleEscalationAlert(envelope: MessageEnvelope<any>): Promise<void> {
    const incidentId = envelope.correlationId || `escalated-${Date.now()}`;
    if (this.mobilizedEscalations.has(incidentId)) {
      return;
    }
    this.mobilizedEscalations.add(incidentId);

    console.warn(`[Disaster Agent] Escalation alert received from ${envelope.sender} for correlation ${incidentId}. Mobilizing emergency disaster contingency.`);

    const escalationLocation =
      envelope.payload?.location?.latitude != null && envelope.payload?.location?.longitude != null
        ? envelope.payload.location
        : {
            latitude: SYSTEM_CONSTANTS.DEFAULT_CENTER_LAT,
            longitude: SYSTEM_CONSTANTS.DEFAULT_CENTER_LNG,
          };

    // Auto-mobilize SDRF Quick Response if not already engaged
    await this.planDisasterResponse(
      incidentId,
      envelope.payload?.incidentType || 'MASS_CASUALTY',
      5,
      escalationLocation,
      true,
      100
    );
  }
}
