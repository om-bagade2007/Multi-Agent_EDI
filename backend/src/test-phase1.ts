/**
 * Phase 1 Architecture, Database, Message Protocol & Multi-Agent Verification Suite
 */

import { db } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import {
  AgentEventType,
  MessageEnvelope,
  IncidentCreatedPayload,
  calculateHaversineDistanceKm,
  estimateTravelTimeMinutes,
  generateSimulatedRouteWaypoints,
  Incident,
  JSON_SCHEMAS,
} from '@emergency/shared';
import { eventBus } from './services/eventBus.js';
import { AgentClusterManager } from '@emergency/agents';

let passedChecks = 0;
let totalChecks = 0;

function assert(condition: boolean, testName: string, details?: string) {
  totalChecks++;
  if (condition) {
    passedChecks++;
    console.log(`  [PASS] ${testName}`);
  } else {
    console.error(`  [FAIL] ${testName} ${details ? '- ' + details : ''}`);
    throw new Error(`Test failed: ${testName}`);
  }
}

async function runPhase1Tests() {
  console.log('===============================================================');
  console.log('       MULTI-AGENT EMERGENCY RESPONSE SYSTEM - PHASE 1 TEST    ');
  console.log('===============================================================');

  // TEST 1: Database Initialization & Seeding
  console.log('\n--- 1. Testing Database Schema & Sample City Seed Data ---');
  await seedDatabase();

  const roles = await db.query('SELECT count(*) as count FROM roles');
  assert(roles[0].count >= 7, 'Roles table initialized with at least 7 RBAC roles');

  const users = await db.query('SELECT count(*) as count FROM users');
  assert(users[0].count >= 5, 'Users table seeded with admin, operators and staff');

  const hospitals = await db.query('SELECT * FROM hospitals');
  assert(hospitals.length >= 5, '5 Hospitals seeded for Aegis Metropolis');
  assert(hospitals[0].available_beds > 0, 'Hospital bed counts are properly populated');

  const policeStations = await db.query('SELECT count(*) as count FROM police_stations');
  assert(policeStations[0].count >= 4, '4 Police Stations seeded across zones');

  const fireStations = await db.query('SELECT count(*) as count FROM fire_stations');
  assert(fireStations[0].count >= 4, '4 Fire Stations seeded across zones');

  const disasterBases = await db.query('SELECT count(*) as count FROM disaster_teams');
  assert(disasterBases[0].count >= 2, '2 Disaster Relief Battalions (NDRF / SDRF) seeded');

  const ambulances = await db.query('SELECT count(*) as count FROM ambulances');
  assert(ambulances[0].count >= 6, 'Ambulance fleet seeded with ALS/BLS units');

  const policeUnits = await db.query('SELECT count(*) as count FROM police_units');
  assert(policeUnits[0].count >= 5, 'Police fleet seeded with patrol and rapid response units');

  const fireTrucks = await db.query('SELECT count(*) as count FROM fire_trucks');
  assert(fireTrucks[0].count >= 4, 'Fire fleet seeded with pumper, ladder, and hazmat trucks');

  // TEST 2: Geospatial & Route Calculation Utilities
  console.log('\n--- 2. Testing Geospatial & Routing Calculations ---');
  const cgh = hospitals.find((h: any) => h.code === 'CGH-CENTRAL');
  const sjm = hospitals.find((h: any) => h.code === 'SJM-NORTH');
  const distanceKm = calculateHaversineDistanceKm(cgh.latitude, cgh.longitude, sjm.latitude, sjm.longitude);
  assert(distanceKm > 5 && distanceKm < 15, `Haversine distance between CGH and SJM computed accurately (~${distanceKm} km)`);

  const etaMinutes = estimateTravelTimeMinutes(distanceKm, 'AMBULANCE');
  assert(etaMinutes > 5 && etaMinutes < 30, `Estimated travel time computed reasonably (${etaMinutes} min)`);

  const waypoints = generateSimulatedRouteWaypoints(cgh.latitude, cgh.longitude, sjm.latitude, sjm.longitude, 10);
  assert(waypoints.length === 11, 'Simulated route waypoints interpolated successfully (11 points)');

  // TEST 3: Inter-Agent Message Protocol & Schemas
  console.log('\n--- 3. Testing Inter-Agent Message Protocol Envelopes ---');
  assert(Boolean(JSON_SCHEMAS.EnvelopeSchema), 'EnvelopeSchema defined and accessible');
  assert(Boolean(JSON_SCHEMAS.IncidentCreatedPayloadSchema), 'IncidentCreatedPayloadSchema defined');
  assert(Boolean(JSON_SCHEMAS.ResourceRequestPayloadSchema), 'ResourceRequestPayloadSchema defined');
  assert(Boolean(JSON_SCHEMAS.ResourceAllocatedPayloadSchema), 'ResourceAllocatedPayloadSchema defined');
  assert(Boolean(JSON_SCHEMAS.EscalationPayloadSchema), 'EscalationPayloadSchema defined');

  // TEST 4: Multi-Agent Cluster Execution & Event Coordination
  console.log('\n--- 4. Testing 5-Agent Event Bus & Autonomous Coordination ---');

  const cluster = new AgentClusterManager(
    async (envelope) => eventBus.publish(envelope),
    (eventType, handler) => eventBus.subscribe(eventType, handler)
  );

  await cluster.startAll();

  // Create mock incoming incident
  const mockIncident: Incident = {
    id: `inc-test-${Date.now()}`,
    trackingNumber: 'INC-2026-TEST-001',
    type: 'BUILDING_COLLAPSE',
    title: 'Commercial Building Structural Collapse with Casualties',
    description: '4-story building collapsed after gas explosion, multiple individuals trapped',
    severity: 5,
    location: {
      latitude: 18.52043,
      longitude: 73.856743,
      address: 'Central Square, Shivaji Nagar',
      accuracyMeters: 10,
    },
    reporter: {
      name: 'Witness Reporter',
      phone: '+91-9890123456',
      isRegisteredUser: false,
    },
    mediaUrls: ['https://example.com/incident_photo.jpg'],
    status: 'REPORTED',
    confidenceScore: 0,
    activatedAgents: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const receivedAllocations: string[] = [];
  eventBus.subscribe(AgentEventType.RESOURCE_ALLOCATED, (envelope) => {
    receivedAllocations.push(envelope.sender);
    console.log(`    -> Received RESOURCE_ALLOCATED from Agent:${envelope.sender}`);
  });

  let verifiedEventReceived = false;
  eventBus.subscribe(AgentEventType.INCIDENT_VERIFIED, (_envelope) => {
    verifiedEventReceived = true;
    console.log(`    -> Received INCIDENT_VERIFIED from Master Agent`);
  });

  // Dispatch INCIDENT_CREATED to event bus
  const incidentCreatedEnvelope: MessageEnvelope<IncidentCreatedPayload> = {
    messageId: `msg-test-${Date.now()}`,
    correlationId: mockIncident.id,
    timestamp: new Date().toISOString(),
    sender: 'API_GATEWAY',
    recipient: 'MASTER',
    eventType: AgentEventType.INCIDENT_CREATED,
    priority: 5,
    payload: {
      incident: mockIncident,
      submittedVia: 'WEB_PORTAL',
    },
  };

  console.log('  [Action] Dispatching INCIDENT_CREATED envelope to Master Coordinator Agent...');
  await eventBus.publish(incidentCreatedEnvelope);

  // Wait briefly for asynchronous agent coordination
  await new Promise((resolve) => setTimeout(resolve, 800));

  assert(verifiedEventReceived, 'Master Agent processed incident and emitted INCIDENT_VERIFIED');
  assert(receivedAllocations.includes('FIRE'), 'Fire Agent responded with RESOURCE_ALLOCATED for building collapse');
  assert(receivedAllocations.includes('DISASTER'), 'Disaster Agent responded with RESOURCE_ALLOCATED for Severity 5 collapse');
  assert(receivedAllocations.length <= 2, `Dispatched at most 2 agencies for incident (Actual: ${receivedAllocations.length})`);

  // Also verify Hospital & Police agents respond concurrently for a Traffic Accident (2 units total)
  receivedAllocations.length = 0;
  const trafficIncident: Incident = {
    ...mockIncident,
    id: `inc-test-traffic-${Date.now()}`,
    trackingNumber: 'INC-2026-TEST-002',
    type: 'TRAFFIC_ACCIDENT',
    title: 'Intersection Collision with Minor Injuries',
    severity: 3,
    status: 'REPORTED',
    confidenceScore: 0,
    activatedAgents: [],
    location: {
      latitude: 18.515,
      longitude: 73.852,
      address: 'Swargate Junction, Pune',
      accuracyMeters: 10,
    },
  };
  await eventBus.publish({
    messageId: `msg-test-traffic-${Date.now()}`,
    correlationId: trafficIncident.id,
    timestamp: new Date().toISOString(),
    sender: 'API_GATEWAY',
    recipient: 'MASTER',
    eventType: AgentEventType.INCIDENT_CREATED,
    priority: 3,
    payload: {
      incident: trafficIncident,
      submittedVia: 'WEB_PORTAL',
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 800));
  assert(receivedAllocations.includes('HOSPITAL'), 'Hospital Agent responded with RESOURCE_ALLOCATED');
  assert(receivedAllocations.includes('POLICE'), 'Police Agent responded with RESOURCE_ALLOCATED');
  assert(receivedAllocations.length <= 2, `Traffic accident dispatched at most 2 agencies (Actual: ${receivedAllocations.length})`);

  await cluster.stopAll();

  console.log('===============================================================');
  console.log(`[SUCCESS] All ${passedChecks}/${totalChecks} Phase 1 tests PASSED!`);
  console.log('===============================================================');
}

runPhase1Tests().catch((err) => {
  console.error('[TEST ERROR]:', err);
  process.exit(1);
});

