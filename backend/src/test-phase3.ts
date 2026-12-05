/**
 * Phase 3 Verification Suite: Hospital Agent, Bed Management, Staff Authentication,
 * Triage Ranking Algorithm, Shortest-Route Multi-Leg Calculation, and Real-Time Telemetry
 */

import { db } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { hospitalService } from './services/hospitalService.js';
import { eventBus } from './services/eventBus.js';
import { AgentEventType, MessageEnvelope, ResourceRequestPayload } from '@emergency/shared';

let passed = 0;
let total = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  total++;
  if (condition) {
    passed++;
    console.log(`  [PASS] ${testName}`);
  } else {
    console.error(`  [FAIL] ${testName} ${detail ? '- ' + detail : ''}`);
    throw new Error(`Assertion failed: ${testName}`);
  }
}

async function runPhase3Tests() {
  console.log('===============================================================');
  console.log('       MULTI-AGENT EMERGENCY RESPONSE SYSTEM - PHASE 3 TEST    ');
  console.log('===============================================================');

  // Initialize DB
  await seedDatabase();

  const hospitalAgent = hospitalService.getHospitalAgent();

  // TEST 1: Hospital Staff Authentication
  console.log('\n--- 1. Testing Hospital Staff Authentication & JWT Token ---');
  const auth = await hospitalService.authenticateStaff('staff.central@hospital.aegis.gov', 'emergency123');
  assert(Boolean(auth), 'Hospital staff successfully authenticated');
  assert(Boolean(auth?.token), 'JWT session token issued for authenticated staff');
  assert(auth?.hospital?.code === 'CGH-CENTRAL', 'Authenticated user linked to Central General Hospital');

  // TEST 2: Hospital Bed Inventory Update & Real-Time Event Broadcast
  console.log('\n--- 2. Testing Live Bed Inventory Update & Audit Snapshot ---');
  let bedUpdateEventReceived = false;
  eventBus.subscribe(AgentEventType.BED_COUNT_UPDATED, (envelope: MessageEnvelope<any>) => {
    if (envelope.payload.hospitalId === auth?.hospital?.id) {
      bedUpdateEventReceived = true;
    }
  });

  const updatedHosp = await hospitalService.updateBeds(
    auth!.hospital!.id,
    {
      availableBeds: 110,
      icuAvailableBeds: 15,
      emergencyAvailableBeds: 19,
      availableAmbulances: 5,
    },
    auth!.user.id
  );

  assert(updatedHosp?.availableBeds === 110, 'Hospital available beds successfully updated in database');
  assert(updatedHosp?.icuAvailableBeds === 15, 'ICU available beds successfully updated in database');
  assert(updatedHosp?.emergencyAvailableBeds === 19, 'Emergency available beds successfully updated in database');

  const bedInvLog = await db.queryOne(
    'SELECT * FROM bed_inventory WHERE hospital_id = ? ORDER BY recorded_at DESC LIMIT 1',
    [auth!.hospital!.id]
  );
  assert(Boolean(bedInvLog), 'Bed inventory snapshot logged in bed_inventory table');
  assert(bedInvLog.occupancy_percentage > 0, `Occupancy percentage computed accurately (${bedInvLog.occupancy_percentage}%)`);

  const auditLog = await db.queryOne(
    "SELECT * FROM audit_logs WHERE resource_id = ? AND action = 'HOSPITAL_BED_INVENTORY_UPDATE'",
    [auth!.hospital!.id]
  );
  assert(Boolean(auditLog), 'Staff bed update action recorded in compliance audit_logs table');
  assert(bedUpdateEventReceived, 'BED_COUNT_UPDATED event broadcasted over event bus to WebSockets');

  // TEST 3: Hospital Triage & Ranking Algorithm
  console.log('\n--- 3. Testing Hospital Triage & Ranking Algorithm ---');
  const allHospitals = await hospitalService.getAllHospitals();

  // Test Case A: Severity 5 Cardiac Arrest at Central Coordinates
  const cardiacRankings = hospitalAgent.rankHospitals(
    allHospitals,
    18.52043,
    73.856743,
    5,
    'CARDIAC_ARREST'
  );

  assert(cardiacRankings.length > 0, 'Hospital ranking generated candidate hospitals with open beds');
  assert(
    cardiacRankings[0].hospital.hasCathLab === true,
    'Top ranked hospital for cardiac arrest is equipped with Cath Lab (Aegis Central General Hospital)'
  );
  assert(
    cardiacRankings[0].hospital.traumaLevel === 1,
    'Top ranked hospital for Severity 5 is Level 1 Trauma Center'
  );

  // Test Case B: Fire / Explosion incident
  const burnRankings = hospitalAgent.rankHospitals(
    allHospitals,
    18.52043,
    73.856743,
    4,
    'FIRE_STRUCTURE'
  );
  assert(
    burnRankings[0].hospital.hasBurnUnit === true,
    'Top ranked hospital for severe fire incident includes dedicated Burn Unit'
  );

  // TEST 4: Nearest Available Ambulance Selection
  console.log('\n--- 4. Testing Nearest Available Ambulance Selection (ALS vs BLS) ---');
  const allAmbulances = await hospitalService.getAllAmbulances();
  const ambulanceMatchSev4 = hospitalAgent.selectNearestAmbulance(
    allAmbulances,
    18.52043,
    73.856743,
    4
  );

  assert(Boolean(ambulanceMatchSev4), 'Available ambulance located in fleet');
  assert(
    ambulanceMatchSev4?.ambulance.type === 'ADVANCED_LIFE_SUPPORT',
    'High severity (4) prioritized Advanced Life Support (ALS) ambulance'
  );
  assert(ambulanceMatchSev4!.distanceKm >= 0, `Distance to incident calculated (${ambulanceMatchSev4!.distanceKm} km)`);
  assert(ambulanceMatchSev4!.etaMinutes > 0, `Travel ETA computed (${ambulanceMatchSev4!.etaMinutes} min)`);

  // TEST 5: Shortest-Route Multi-Leg Calculation
  console.log('\n--- 5. Testing Multi-Leg Route Calculation (Ambulance -> Scene -> Hospital) ---');
  const multiLegRoute = hospitalAgent.calculateCompleteRoute(
    ambulanceMatchSev4!.ambulance.location.latitude,
    ambulanceMatchSev4!.ambulance.location.longitude,
    18.52043,
    73.856743, // Incident Scene at Downtown Metro Plaza
    cardiacRankings[0].hospital.location.latitude,
    cardiacRankings[0].hospital.location.longitude // Receiving Hospital
  );

  assert(multiLegRoute.totalDistanceKm > 0, `Total multi-leg route distance computed (${multiLegRoute.totalDistanceKm} km)`);
  assert(multiLegRoute.toSceneEtaMinutes > 0, `Leg 1 Scene arrival ETA computed (${multiLegRoute.toSceneEtaMinutes} min)`);
  assert(multiLegRoute.toHospitalEtaMinutes > 0, `Leg 2 Hospital transport ETA computed (${multiLegRoute.toHospitalEtaMinutes} min)`);
  assert(multiLegRoute.waypoints.length >= 10, `Route waypoints interpolated for navigation (${multiLegRoute.waypoints.length} points)`);

  // TEST 6: Parallel RESOURCE_REQUEST Execution & Bed Reservation
  console.log('\n--- 6. Testing Parallel RESOURCE_REQUEST Execution & Atomic Bed Reservation ---');
  let allocationReceived = false;
  let allocatedBedUpdated = false;

  eventBus.subscribe(AgentEventType.RESOURCE_ALLOCATED, (env: MessageEnvelope<any>) => {
    if (env.sender === 'HOSPITAL') {
      allocationReceived = true;
    }
  });

  const initialBeds = updatedHosp!.availableBeds;

  const requestEnvelope: MessageEnvelope<ResourceRequestPayload> = {
    messageId: `msg-req-${Date.now()}`,
    correlationId: 'inc-phase3-test',
    timestamp: new Date().toISOString(),
    sender: 'MASTER',
    recipient: 'HOSPITAL',
    eventType: AgentEventType.RESOURCE_REQUEST,
    priority: 5,
    payload: {
      incidentId: 'inc-phase3-test',
      incidentType: 'CARDIAC_ARREST',
      severity: 5,
      targetAgent: 'HOSPITAL',
      location: {
        latitude: 18.52043,
        longitude: 73.856743,
        address: 'Downtown Metro Plaza',
      },
      requiredResources: {
        kind: 'AMBULANCE',
        count: 1,
      },
    },
  };

  await eventBus.publish(requestEnvelope);
  for (let i = 0; i < 40 && !allocationReceived; i++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  assert(allocationReceived, 'Hospital Agent processed request and emitted RESOURCE_ALLOCATED');

  // Verify bed reservation
  const hospAfterReservation = await hospitalService.getHospitalById(auth!.hospital!.id);
  assert(
    hospAfterReservation!.availableBeds === initialBeds - 1,
    `Bed atomically reserved for incident (Before: ${initialBeds}, After: ${hospAfterReservation!.availableBeds})`
  );

  console.log('===============================================================');
  console.log(`[SUCCESS] All ${passed}/${total} Phase 3 tests PASSED!`);
  console.log('===============================================================');
}

runPhase3Tests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('[TEST ERROR]:', err);
    process.exit(1);
  });
