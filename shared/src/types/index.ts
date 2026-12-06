/**
 * Core Data Models & Type Definitions for Multi-Agent Emergency Response System
 * Covers Incident, Hospital, BedInventory, Ambulance, PoliceUnit, FireTruck,
 * DisasterTeam, Allocation, AgentLog, User, Role, AuditLog.
 */

export type SeverityRating = 1 | 2 | 3 | 4 | 5;

export type IncidentType =
  | 'MEDICAL_EMERGENCY'
  | 'CARDIAC_ARREST'
  | 'TRAFFIC_ACCIDENT'
  | 'FIRE_STRUCTURE'
  | 'FIRE_WILDFIRE'
  | 'EXPLOSION'
  | 'GAS_LEAK'
  | 'HAZMAT_SPILL'
  | 'BUILDING_COLLAPSE'
  | 'NATURAL_DISASTER'
  | 'FLOOD'
  | 'EARTHQUAKE'
  | 'CRIME_VIOLENT'
  | 'ROBBERY'
  | 'CIVIL_UNREST'
  | 'OTHER';

export type IncidentStatus =
  | 'REPORTED'
  | 'VERIFYING'
  | 'VERIFIED'
  | 'SUSPICIOUS'
  | 'DISPATCHING'
  | 'IN_PROGRESS'
  | 'RESOLVED'
  | 'REJECTED'
  | 'DUPLICATE';

export interface GeoLocation {
  latitude: number;
  longitude: number;
  address?: string;
  landmark?: string;
  accuracyMeters?: number;
}

export interface ReporterInfo {
  name?: string;
  phone?: string;
  ipAddress?: string;
  userAgent?: string;
  deviceId?: string;
  isRegisteredUser: boolean;
  userId?: string;
}

export interface Incident {
  id: string;
  trackingNumber: string;
  type: IncidentType;
  title: string;
  description: string;
  severity: SeverityRating;
  location: GeoLocation;
  reporter: ReporterInfo;
  mediaUrls?: string[];
  audioUrl?: string;
  status: IncidentStatus;
  confidenceScore: number; // 0 - 100 calculated by Master Agent
  verificationDetails?: {
    isDuplicate: boolean;
    duplicateOfIncidentId?: string;
    locationSanityPassed: boolean;
    rateLimitPassed: boolean;
    verificationNotes?: string;
    verifiedAt?: string;
  };
  activatedAgents: AgentRole[];
  assignedResourceSummary?: {
    ambulancesCount: number;
    policeUnitsCount: number;
    fireTrucksCount: number;
    disasterTeamsCount: number;
    reservedHospitalId?: string;
  };
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
}

export interface Hospital {
  id: string;
  name: string;
  code: string;
  address: string;
  location: GeoLocation;
  contactPhone: string;
  emergencyContact: string;
  totalBeds: number;
  availableBeds: number;
  icuTotalBeds: number;
  icuAvailableBeds: number;
  emergencyTotalBeds: number;
  emergencyAvailableBeds: number;
  traumaLevel: 1 | 2 | 3 | 4; // Level 1 is highest trauma center
  hasHelipad: boolean;
  hasBurnUnit: boolean;
  hasCathLab: boolean;
  totalAmbulances: number;
  availableAmbulances: number;
  isActive: boolean;
  lastBedUpdate: string;
}

export interface BedInventory {
  id: string;
  hospitalId: string;
  recordedAt: string;
  generalTotal: number;
  generalAvailable: number;
  icuTotal: number;
  icuAvailable: number;
  emergencyTotal: number;
  emergencyAvailable: number;
  occupancyPercentage: number;
  updatedByUserId?: string;
}

export type AmbulanceType = 'BASIC_LIFE_SUPPORT' | 'ADVANCED_LIFE_SUPPORT' | 'PATIENT_TRANSPORT' | 'NEONATAL';

export type ResourceStatus =
  | 'AVAILABLE'
  | 'ASSIGNED'
  | 'EN_ROUTE_INCIDENT'
  | 'ON_SCENE'
  | 'EN_ROUTE_HOSPITAL'
  | 'RETURNING'
  | 'MAINTENANCE'
  | 'OFF_DUTY';

export interface Ambulance {
  id: string;
  callSign: string;
  hospitalId: string;
  vehicleNumber: string;
  type: AmbulanceType;
  status: ResourceStatus;
  location: GeoLocation;
  heading?: number;
  speedKmh?: number;
  assignedIncidentId?: string;
  crewDetails?: {
    paramedicName: string;
    driverName: string;
    contactNumber: string;
  };
  updatedAt: string;
}

export type PoliceUnitType = 'PATROL' | 'TRAFFIC' | 'RAPID_RESPONSE' | 'SUPERVISOR' | 'SWAT' | 'K9';

export interface PoliceStation {
  id: string;
  name: string;
  code: string;
  division: string;
  address: string;
  location: GeoLocation;
  contactPhone: string;
  totalUnits: number;
  availableUnits: number;
}

export interface PoliceUnit {
  id: string;
  callSign: string;
  stationId: string;
  vehicleNumber: string;
  type: PoliceUnitType;
  status: ResourceStatus;
  location: GeoLocation;
  assignedIncidentId?: string;
  officers: string[];
  updatedAt: string;
}

export type FireTruckType = 'PUMPER' | 'LADDER' | 'HAZMAT' | 'RESCUE_TENDER' | 'WATER_TANKER' | 'COMMAND_UNIT';

export interface FireStation {
  id: string;
  name: string;
  code: string;
  zone: string;
  address: string;
  location: GeoLocation;
  contactPhone: string;
  totalTrucks: number;
  availableTrucks: number;
}

export interface FireTruck {
  id: string;
  callSign: string;
  stationId: string;
  vehicleNumber: string;
  type: FireTruckType;
  waterCapacityLiters: number;
  foamCapacityLiters: number;
  ladderHeightMeters?: number;
  status: ResourceStatus;
  location: GeoLocation;
  assignedIncidentId?: string;
  captainName: string;
  updatedAt: string;
}

export type DisasterTeamType =
  | 'NDRF_BATTALION'
  | 'SDRF_QUICK_RESPONSE'
  | 'URBAN_SEARCH_AND_RESCUE'
  | 'FLOOD_RESCUE'
  | 'HAZMAT_CONTAINMENT'
  | 'MEDICAL_RELIEF_CORPS';

export interface DisasterTeam {
  id: string;
  teamCode: string;
  teamType: DisasterTeamType;
  name: string;
  headquarters: string;
  baseLocation: GeoLocation;
  memberCount: number;
  leaderName: string;
  contactPhone: string;
  specializedEquipment: string[];
  status: ResourceStatus;
  assignedIncidentId?: string;
  deployedCount?: number;
  updatedAt: string;
}

export interface Shelter {
  id: string;
  name: string;
  code: string;
  address: string;
  location: GeoLocation;
  capacity: number;
  currentOccupancy: number;
  availableCapacity: number;
  facilities: string[];
  contactPhone: string;
  isActive: boolean;
  updatedAt: string;
}

export interface EvacuationZone {
  id: string;
  incidentId: string;
  name: string;
  radiusMeters: number;
  centerLocation: GeoLocation;
  riskLevel: 'CRITICAL' | 'HIGH' | 'MODERATE';
  designatedShelterId?: string;
  designatedShelterName?: string;
  safeRouteDescription?: string;
  status: 'ACTIVE' | 'STANDBY' | 'ALL_CLEAR';
  createdAt: string;
}

export interface ConflictResolutionRecord {
  id: string;
  resourceKind: ResourceKind;
  resourceId: string;
  competingIncidents: {
    incidentId: string;
    trackingNumber: string;
    severity: SeverityRating;
    confidenceScore: number;
    isMassCasualty: boolean;
    priorityScore: number;
  }[];
  winningIncidentId: string;
  resolutionReason: string;
  fallbackAction: string;
  resolvedAt: string;
}

export type ResourceKind = 'AMBULANCE' | 'POLICE_UNIT' | 'FIRE_TRUCK' | 'DISASTER_TEAM' | 'HOSPITAL_BED';

export type AllocationStatus =
  | 'PENDING'
  | 'DISPATCHED'
  | 'EN_ROUTE'
  | 'ON_SCENE'
  | 'TRANSPORTING'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'FAILED';

export interface RouteWaypoint {
  lat: number;
  lng: number;
  timestamp?: string;
}

export interface RoadRouteResult {
  waypoints: RouteWaypoint[];
  distanceKm: number;
  durationMinutes: number;
  provider?: string;
}

export type RoadRouteVehicleType = 'AMBULANCE' | 'POLICE_UNIT' | 'FIRE_TRUCK' | 'DISASTER_TEAM';

export type RoadRouteResolver = (
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  vehicleType?: RoadRouteVehicleType
) => Promise<RoadRouteResult>;

export interface AllocationPersistInput {
  id?: string;
  incidentId: string;
  resourceKind: ResourceKind;
  resourceId: string;
  agentRole: AgentRole;
  status?: AllocationStatus;
  distanceKm: number;
  estimatedArrivalMinutes: number;
  routeGeometry?: RouteWaypoint[];
  destinationHospitalId?: string;
  notes?: string;
}

export type AllocationRecorder = (input: AllocationPersistInput) => Promise<void>;

export interface Allocation {
  id: string;
  incidentId: string;
  resourceKind: ResourceKind;
  resourceId: string;
  agentRole: AgentRole;
  status: AllocationStatus;
  dispatchedAt: string;
  arrivedAtSceneAt?: string;
  completedAt?: string;
  distanceKm: number;
  estimatedArrivalDurationMinutes: number;
  routeGeometry?: RouteWaypoint[];
  destinationHospitalId?: string;
  notes?: string;
  updatedAt: string;
}

export type AgentRole = 'MASTER' | 'HOSPITAL' | 'POLICE' | 'FIRE' | 'DISASTER';

export interface AgentLog {
  id: string;
  incidentId?: string;
  agentRole: AgentRole;
  eventType: string;
  severityLevel?: SeverityRating;
  summary: string;
  decisionReason: string;
  inputPayload?: Record<string, unknown>;
  outputPayload?: Record<string, unknown>;
  executionDurationMs: number;
  conflictResolved?: boolean;
  conflictResolutionDetails?: string;
  timestamp: string;
}

export type UserRole =
  | 'MASTER_ADMIN'
  | 'ADMIN'
  | 'HOSPITAL_STAFF'
  | 'POLICE_OPERATOR'
  | 'FIRE_OPERATOR'
  | 'DISASTER_COORDINATOR'
  | 'RESPONDER'
  | 'CITIZEN';

export interface User {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  phone: string;
  role: UserRole;
  organizationId?: string; // Links to Hospital, Police Station, Fire Station, or Disaster Base
  is2FAEnabled: boolean;
  twoFactorSecret?: string;
  failedLoginAttempts: number;
  lockoutUntil?: string;
  isActive: boolean;
  isVerified?: boolean;
  verificationStatus?: 'PENDING' | 'VERIFIED' | 'REJECTED';
  verifiedAt?: string;
  verifiedBy?: string;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RolePermissions {
  role: UserRole;
  canReportIncident: boolean;
  canViewIncidents: boolean;
  canReviewFlaggedIncidents: boolean;
  canManageHospitalBeds: boolean;
  canDispatchPolice: boolean;
  canDispatchFire: boolean;
  canDeployDisasterRelief: boolean;
  canOverrideAgentAllocations: boolean;
  canManageUsers: boolean;
  canViewAuditLogs: boolean;
  canBroadcastAlerts: boolean;
}

export interface AuditLog {
  id: string;
  userId?: string;
  userEmail?: string;
  userRole?: UserRole;
  action: string;
  resourceType: string;
  resourceId?: string;
  ipAddress?: string;
  userAgent?: string;
  previousState?: Record<string, unknown>;
  newState?: Record<string, unknown>;
  status: 'SUCCESS' | 'FAILURE' | 'WARNING';
  timestamp: string;
}

