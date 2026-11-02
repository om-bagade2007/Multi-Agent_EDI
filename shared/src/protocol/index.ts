/**
 * Inter-Agent Message Protocol
 * Standardized schema, event definitions, and validation for 5-agent coordination.
 */

import { AgentRole, Incident, Allocation, ResourceKind, SeverityRating, RouteWaypoint } from '../types/index.js';

export const AgentEventType = {
  INCIDENT_CREATED: 'INCIDENT_CREATED',
  INCIDENT_VERIFIED: 'INCIDENT_VERIFIED',
  RESOURCE_REQUEST: 'RESOURCE_REQUEST',
  RESOURCE_ALLOCATED: 'RESOURCE_ALLOCATED',
  RESOURCE_UNAVAILABLE: 'RESOURCE_UNAVAILABLE',
  ESCALATION: 'ESCALATION',
  BED_COUNT_UPDATED: 'BED_COUNT_UPDATED',
  ROUTE_UPDATE: 'ROUTE_UPDATE',
  AGENT_HEARTBEAT: 'AGENT_HEARTBEAT',
  CONFLICT_DETECTED: 'CONFLICT_DETECTED',
  INCIDENT_RESOLVED: 'INCIDENT_RESOLVED',
} as const;

export type AgentEventTypeEnum = (typeof AgentEventType)[keyof typeof AgentEventType];

export interface MessageEnvelope<T = unknown> {
  messageId: string;
  correlationId: string; // Typically the incidentId or master execution trace ID
  timestamp: string;
  sender: AgentRole | 'API_GATEWAY' | 'SYSTEM';
  recipient: AgentRole | 'BROADCAST';
  eventType: AgentEventTypeEnum;
  priority: 1 | 2 | 3 | 4 | 5; // 5 is highest priority
  payload: T;
}

export interface IncidentCreatedPayload {
  incident: Incident;
  submittedVia: 'WEB_PORTAL' | 'MOBILE_APP' | 'OPERATOR_SOS' | 'EXTERNAL_API';
}

export interface IncidentVerifiedPayload {
  incidentId: string;
  confidenceScore: number;
  isGenuine: boolean;
  isDuplicate: boolean;
  duplicateOfIncidentId?: string;
  activatedAgents: AgentRole[];
  urgencyLevel: SeverityRating;
  verificationNotes: string;
}

export interface ResourceRequestPayload {
  incidentId: string;
  incidentType: string;
  severity: SeverityRating;
  targetAgent: AgentRole;
  location: {
    latitude: number;
    longitude: number;
    address?: string;
  };
  requiredResources: {
    kind: ResourceKind;
    count: number;
    specialRequirements?: string[];
  };
}

export interface ResourceAllocatedPayload {
  incidentId: string;
  agentRole: AgentRole;
  allocation: Allocation;
  resourceDetails: {
    callSign: string;
    vehicleNumber?: string;
    type: string;
    originLocation: {
      latitude: number;
      longitude: number;
    };
    estimatedArrivalMinutes: number;
    routeCoordinates?: RouteWaypoint[];
  };
}

export interface ResourceUnavailablePayload {
  incidentId: string;
  agentRole: AgentRole;
  requestedResourceKind: ResourceKind;
  requestedCount: number;
  availableCount: number;
  reason: string;
  suggestedEscalation: boolean;
}

export interface EscalationPayload {
  incidentId: string;
  initiatingAgent: AgentRole;
  targetAgent: 'DISASTER' | 'MASTER';
  severity: SeverityRating;
  reason: 'RESOURCE_EXHAUSTION' | 'SEVERITY_SPIKE' | 'MULTI_CASUALTY' | 'HAZMAT_CONTAMINATION' | 'ZONE_FAILURE';
  deficitDescription: string;
  recommendedAction: string;
}

export interface BedCountUpdatedPayload {
  hospitalId: string;
  hospitalName: string;
  availableBeds: number;
  totalBeds: number;
  icuAvailable: number;
  emergencyAvailable: number;
  updatedAt: string;
  occupancyRatePercent: number;
}

export interface RouteUpdatePayload {
  allocationId: string;
  incidentId: string;
  resourceId: string;
  resourceKind: ResourceKind;
  currentLocation: {
    latitude: number;
    longitude: number;
  };
  heading: number;
  speedKmh: number;
  remainingDistanceKm: number;
  remainingDurationMinutes: number;
  status: string;
}

export interface AgentHeartbeatPayload {
  agentRole: AgentRole;
  status: 'HEALTHY' | 'DEGRADED' | 'OVERLOADED';
  activeIncidentCount: number;
  allocatedResourcesCount: number;
  uptimeSeconds: number;
  memoryUsageMb: number;
  timestamp: string;
}

/**
 * Standard JSON Schemas for Runtime Validation
 */
export const JSON_SCHEMAS = {
  EnvelopeSchema: {
    $id: 'https://emergency.schema/message-envelope.json',
    type: 'object',
    required: ['messageId', 'correlationId', 'timestamp', 'sender', 'recipient', 'eventType', 'priority', 'payload'],
    properties: {
      messageId: { type: 'string', minLength: 8 },
      correlationId: { type: 'string', minLength: 4 },
      timestamp: { type: 'string', format: 'date-time' },
      sender: { type: 'string', enum: ['MASTER', 'HOSPITAL', 'POLICE', 'FIRE', 'DISASTER', 'API_GATEWAY', 'SYSTEM'] },
      recipient: { type: 'string', enum: ['MASTER', 'HOSPITAL', 'POLICE', 'FIRE', 'DISASTER', 'BROADCAST'] },
      eventType: {
        type: 'string',
        enum: Object.values(AgentEventType),
      },
      priority: { type: 'integer', minimum: 1, maximum: 5 },
      payload: { type: 'object' },
    },
  },

  IncidentCreatedPayloadSchema: {
    $id: 'https://emergency.schema/incident-created.json',
    type: 'object',
    required: ['incident', 'submittedVia'],
    properties: {
      incident: {
        type: 'object',
        required: ['id', 'trackingNumber', 'type', 'severity', 'location', 'status'],
        properties: {
          id: { type: 'string' },
          trackingNumber: { type: 'string' },
          type: { type: 'string' },
          severity: { type: 'integer', minimum: 1, maximum: 5 },
          location: {
            type: 'object',
            required: ['latitude', 'longitude'],
            properties: {
              latitude: { type: 'number', minimum: -90, maximum: 90 },
              longitude: { type: 'number', minimum: -180, maximum: 180 },
            },
          },
          status: { type: 'string' },
        },
      },
      submittedVia: { type: 'string', enum: ['WEB_PORTAL', 'MOBILE_APP', 'OPERATOR_SOS', 'EXTERNAL_API'] },
    },
  },

  ResourceRequestPayloadSchema: {
    $id: 'https://emergency.schema/resource-request.json',
    type: 'object',
    required: ['incidentId', 'incidentType', 'severity', 'targetAgent', 'location', 'requiredResources'],
    properties: {
      incidentId: { type: 'string' },
      incidentType: { type: 'string' },
      severity: { type: 'integer', minimum: 1, maximum: 5 },
      targetAgent: { type: 'string', enum: ['HOSPITAL', 'POLICE', 'FIRE', 'DISASTER'] },
      location: {
        type: 'object',
        required: ['latitude', 'longitude'],
        properties: {
          latitude: { type: 'number' },
          longitude: { type: 'number' },
        },
      },
      requiredResources: {
        type: 'object',
        required: ['kind', 'count'],
        properties: {
          kind: { type: 'string', enum: ['AMBULANCE', 'POLICE_UNIT', 'FIRE_TRUCK', 'DISASTER_TEAM', 'HOSPITAL_BED'] },
          count: { type: 'integer', minimum: 1 },
        },
      },
    },
  },

  ResourceAllocatedPayloadSchema: {
    $id: 'https://emergency.schema/resource-allocated.json',
    type: 'object',
    required: ['incidentId', 'agentRole', 'allocation', 'resourceDetails'],
    properties: {
      incidentId: { type: 'string' },
      agentRole: { type: 'string', enum: ['HOSPITAL', 'POLICE', 'FIRE', 'DISASTER'] },
      allocation: { type: 'object' },
      resourceDetails: {
        type: 'object',
        required: ['callSign', 'type', 'originLocation', 'estimatedArrivalMinutes'],
        properties: {
          callSign: { type: 'string' },
          type: { type: 'string' },
          estimatedArrivalMinutes: { type: 'number', minimum: 0 },
        },
      },
    },
  },

  EscalationPayloadSchema: {
    $id: 'https://emergency.schema/escalation.json',
    type: 'object',
    required: ['incidentId', 'initiatingAgent', 'targetAgent', 'severity', 'reason', 'deficitDescription'],
    properties: {
      incidentId: { type: 'string' },
      initiatingAgent: { type: 'string', enum: ['MASTER', 'HOSPITAL', 'POLICE', 'FIRE'] },
      targetAgent: { type: 'string', enum: ['DISASTER', 'MASTER'] },
      severity: { type: 'integer', minimum: 1, maximum: 5 },
      reason: { type: 'string' },
      deficitDescription: { type: 'string' },
      recommendedAction: { type: 'string' },
    },
  },
};

