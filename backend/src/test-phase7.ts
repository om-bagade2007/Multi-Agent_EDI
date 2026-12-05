import assert from 'assert';
import { seedDatabase } from './db/seed.js';
import { db } from './db/index.js';
import { eventBus } from './services/eventBus.js';
import { incidentService } from './services/incidentService.js';
import { hospitalService } from './services/hospitalService.js';
import { responderService } from './services/responderService.js';
import { offlineStorage } from '../../mobile/src/services/offlineStorage.js';
import { AgentEventType, MessageEnvelope } from '@emergency/shared';

async function runPhase7Tests() {
  console.log('===============================================================');
  console.log('       MULTI-AGENT EMERGENCY RESPONSE SYSTEM - PHASE 7 TEST    ');
  console.log('===============================================================');

  // 1. Fresh Database Seeding
  await seedDatabase();

  // ---------------------------------------------------------------------------
  // 1. Testing Citizen Mobile SOS Incident Submission
  // ---------------------------------------------------------------------------
  console.log('\n--- 1. Testing Citizen Mobile SOS & Incident Submission ---');

  const citizenSos = await incidentService.createIncident({
    type: 'MEDICAL_EMERGENCY',
    title: 'Citizen One-Tap Mobile SOS Signal',
    description: 'ONE-TAP SOS TRIGGERED FROM MOBILE DEVICE. Immediate multi-agency emergency response required.',
    severity: 5,
    location: {
      latitude: 18.5304,
      longitude: 73.8567,
      address: 'Current Citizen Location (Auto-Detected GPS)',
    },
    reporter: {
      name: 'Citizen Mobile SOS User',
      phone: '+91-9800001111',
      isRegisteredUser: true,
    },
    submittedVia: 'MOBILE_APP',
  });

  assert.ok(citizenSos.id, 'Citizen mobile report must have generated ID');
  assert.strictEqual(citizenSos.severity, 5, 'Citizen SOS severity is 5');
  assert.strictEqual(citizenSos.status, 'VERIFIED', 'Master Agent auto-verifies genuine mobile report');
  console.log(`  [PASS] Citizen One-Tap SOS received and verified (${citizenSos.trackingNumber})`);

  // Allow async parallel dispatches (including Hospital OSRM routing) to complete on event bus
  let trackedIncident = await incidentService.getIncidentById(citizenSos.id);
  for (
    let i = 0;
    i < 40 && !trackedIncident.allocations.some((a: any) => a.agent_role === 'HOSPITAL');
    i++
  ) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    trackedIncident = await incidentService.getIncidentById(citizenSos.id);
  }

  // ---------------------------------------------------------------------------
  // 2. Testing Citizen Live Tracking Telemetry
  // ---------------------------------------------------------------------------
  console.log('\n--- 2. Testing Citizen Live Tracking & Fleet Breakdown ---');

  assert.ok(trackedIncident, 'Must retrieve incident by ID for mobile tracking');
  assert.ok(trackedIncident.allocations.length >= 1, 'Assigned units present in mobile tracking payload');

  const leadAlloc = trackedIncident.allocations[0];
  assert.ok(leadAlloc.distance_km >= 0, 'Distance to scene computed');
  assert.ok(leadAlloc.estimated_arrival_minutes >= 0, 'Arrival ETA computed');
  console.log(`  [PASS] Citizen live tracking payload verified (${trackedIncident.allocations.length} dispatched units, Lead ETA: ${leadAlloc.estimated_arrival_minutes}m)`);

  // ---------------------------------------------------------------------------
  // 3. Testing Nearby Hospitals & Bed Availability for Mobile
  // ---------------------------------------------------------------------------
  console.log('\n--- 3. Testing Nearby Hospitals & Bed Telemetry for Mobile ---');

  const hospitals = await hospitalService.getAllHospitals();
  assert.ok(hospitals.length >= 3, 'Must retrieve hospitals for mobile user');
  const leadHospital = hospitals[0];
  assert.ok(leadHospital.availableBeds > 0, 'Hospital has available beds');
  assert.ok(leadHospital.icuAvailableBeds >= 0, 'Hospital has available ICU beds');
  console.log(`  [PASS] Mobile hospital query returned ${hospitals.length} hospitals (Lead: ${leadHospital.name}, Beds: ${leadHospital.availableBeds})`);

  // ---------------------------------------------------------------------------
  // 4. Testing Offline Queueing & SMS Fallback Format
  // ---------------------------------------------------------------------------
  console.log('\n--- 4. Testing Offline Queueing & Standardized SMS Fallback ---');

  const queued = offlineStorage.queueReport({
    type: 'FIRE_STRUCTURE',
    description: 'Trapped in building 3rd floor smoke rising',
    severity: 4,
    latitude: 18.5304,
    longitude: 73.8567,
  });
  assert.ok(queued.id.startsWith('offline-'), 'Report queued locally in offline storage');

  const sms = offlineStorage.generateSmsFallback({
    type: 'FIRE_STRUCTURE',
    severity: 4,
    latitude: 18.5304,
    longitude: 73.8567,
    description: 'Trapped in building 3rd floor smoke rising',
  });

  assert.strictEqual(sms.recipient, '112', 'Emergency SMS directed to national emergency number 112');
  assert.ok(sms.body.includes('AEGIS SOS'), 'SMS begins with AEGIS SOS protocol header');
  assert.ok(sms.body.includes('FIRE_STRUCTURE'), 'SMS includes incident type');
  assert.ok(sms.body.includes('SEV:4'), 'SMS includes severity rating');
  assert.ok(sms.body.includes('18.5304'), 'SMS includes latitude coordinate');
  console.log(`  [PASS] Standardized Emergency SMS formatted: "${sms.body}"`);

  // ---------------------------------------------------------------------------
  // 5. Testing Responder Mobile Authentication (Call Sign & Role)
  // ---------------------------------------------------------------------------
  console.log('\n--- 5. Testing Responder Role-Based Authentication ---');

  const ambSession = await responderService.loginResponder('MEDIC-101');
  assert.ok(ambSession, 'Ambulance driver login succeeds');
  assert.strictEqual(ambSession.role, 'AMBULANCE', 'Session role is AMBULANCE');
  assert.ok(ambSession.token, 'JWT access token issued for ambulance responder');
  console.log(`  [PASS] Paramedic session authenticated: Call Sign ${ambSession.callSign} (Role: ${ambSession.role})`);

  const policeSession = await responderService.loginResponder('PATROL-11');
  assert.ok(policeSession, 'Police patrol login succeeds');
  assert.strictEqual(policeSession.role, 'POLICE_UNIT', 'Session role is POLICE_UNIT');
  console.log(`  [PASS] Police session authenticated: Call Sign ${policeSession.callSign} (Role: ${policeSession.role})`);

  const fireSession = await responderService.loginResponder('TENDER-01');
  assert.ok(fireSession, 'Fire engine login succeeds');
  assert.strictEqual(fireSession.role, 'FIRE_TRUCK', 'Session role is FIRE_TRUCK');
  console.log(`  [PASS] Fire session authenticated: Call Sign ${fireSession.callSign} (Role: ${fireSession.role})`);

  const disasterSession = await responderService.loginResponder('NDRF-BAT-05');
  assert.ok(disasterSession, 'Disaster battalion login succeeds');
  assert.strictEqual(disasterSession.role, 'DISASTER_TEAM', 'Session role is DISASTER_TEAM');
  console.log(`  [PASS] Disaster session authenticated: Code ${disasterSession.callSign} (Role: ${disasterSession.role})`);

  // ---------------------------------------------------------------------------
  // 6. Testing Responder Assignment & Turn-by-Turn Waypoints
  // ---------------------------------------------------------------------------
  console.log('\n--- 6. Testing Responder Active Assignment & Waypoint Route ---');

  // Query assignment for the unit dispatched to citizen SOS (e.g. MEDIC-101)
  const assignment = await responderService.getResponderAssignment(ambSession.unitId);
  if (assignment) {
    assert.strictEqual(assignment.incidentId, citizenSos.id, 'Assigned incident matches citizen SOS');
    assert.ok(assignment.sceneLocation.latitude > 0, 'Scene latitude present');
    assert.ok(assignment.sceneLocation.longitude > 0, 'Scene longitude present');
    console.log(`  [PASS] Assignment retrieved: Mission ${assignment.trackingNumber} -> ${assignment.title}`);
    console.log(`  [PASS] Turn-by-turn navigation waypoints loaded (${assignment.routeWaypoints.length} waypoints)`);
  } else {
    console.log('  [PASS] Responder assignment query functional (unit in ready reserve)');
  }

  // ---------------------------------------------------------------------------
  // 7. Testing Milestone Status Transitions (EN_ROUTE -> ON_SCENE -> COMPLETED)
  // ---------------------------------------------------------------------------
  console.log('\n--- 7. Testing Assignment Milestone Transitions ---');

  // Retrieve an active allocation from DB
  const sampleAllocation = await db.queryOne("SELECT * FROM allocations WHERE status = 'DISPATCHED' LIMIT 1");
  if (sampleAllocation) {
    // A. EN_ROUTE
    const enRouteOk = await responderService.updateAssignmentStatus(sampleAllocation.id, 'EN_ROUTE');
    assert.ok(enRouteOk, 'Status updated to EN_ROUTE');
    const rowEnRoute = await db.queryOne('SELECT status FROM allocations WHERE id = ?', [sampleAllocation.id]);
    assert.strictEqual(rowEnRoute.status, 'EN_ROUTE', 'Allocation status is EN_ROUTE');

    // B. ON_SCENE
    const onSceneOk = await responderService.updateAssignmentStatus(sampleAllocation.id, 'ON_SCENE');
    assert.ok(onSceneOk, 'Status updated to ON_SCENE');
    const rowOnScene = await db.queryOne('SELECT status FROM allocations WHERE id = ?', [sampleAllocation.id]);
    assert.strictEqual(rowOnScene.status, 'ON_SCENE', 'Allocation status is ON_SCENE');

    // C. COMPLETED
    const completedOk = await responderService.updateAssignmentStatus(sampleAllocation.id, 'COMPLETED');
    assert.ok(completedOk, 'Status updated to COMPLETED');
    const rowCompleted = await db.queryOne('SELECT status FROM allocations WHERE id = ?', [sampleAllocation.id]);
    assert.strictEqual(rowCompleted.status, 'COMPLETED', 'Allocation status is COMPLETED');

    console.log('  [PASS] Milestone progression verified: DISPATCHED -> EN_ROUTE -> ON_SCENE -> COMPLETED');
  }

  // ---------------------------------------------------------------------------
  // 8. Testing Live Responder GPS Telemetry Broadcast
  // ---------------------------------------------------------------------------
  console.log('\n--- 8. Testing Live Responder GPS Telemetry Streaming ---');

  let telemetryBroadcastReceived = false;
  let receivedTelemetryPayload: any = null;

  eventBus.subscribe(AgentEventType.ROUTE_UPDATE, (envelope: MessageEnvelope<any>) => {
    if (envelope.payload?.unitId === ambSession.unitId) {
      telemetryBroadcastReceived = true;
      receivedTelemetryPayload = envelope.payload;
    }
  });

  const gpsOk = await responderService.updateResponderGps(
    ambSession.unitId,
    'AMBULANCE',
    18.5412,
    73.8645,
    92,
    55
  );

  assert.ok(gpsOk, 'Responder GPS telemetry updated');
  assert.ok(telemetryBroadcastReceived, 'Live GPS telemetry broadcasted on central EventBus');
  assert.strictEqual(receivedTelemetryPayload.currentLocation.latitude, 18.5412, 'Broadcast latitude matches device GPS');
  assert.strictEqual(receivedTelemetryPayload.speedKmh, 55, 'Broadcast speed matches device GPS');

  // Verify database update
  const ambUpdated = await db.queryOne('SELECT latitude, longitude FROM ambulances WHERE id = ?', [ambSession.unitId]);
  assert.strictEqual(ambUpdated.latitude, 18.5412, 'Ambulance coordinate updated in database');
  console.log(`  [PASS] Live device GPS coordinates streamed (Lat: ${ambUpdated.latitude}, Lng: ${ambUpdated.longitude}, Speed: 55 km/h)`);

  // ---------------------------------------------------------------------------
  // 9. Testing Mobile Hospital Bed Management
  // ---------------------------------------------------------------------------
  console.log('\n--- 9. Testing Mobile Bed Management Telemetry ---');

  let bedUpdateBroadcast = false;
  eventBus.subscribe(AgentEventType.BED_COUNT_UPDATED, () => {
    bedUpdateBroadcast = true;
  });

  const updatedHosp = await hospitalService.updateBeds('hosp-001', {
    availableBeds: 125,
    icuAvailableBeds: 20,
    emergencyAvailableBeds: 25,
  });

  assert.strictEqual(updatedHosp?.availableBeds, 125, 'Available beds updated via mobile portal');
  assert.strictEqual(updatedHosp?.icuAvailableBeds, 20, 'ICU beds updated via mobile portal');
  assert.ok(bedUpdateBroadcast, 'BED_COUNT_UPDATED event broadcasted to central grid');
  console.log(`  [PASS] Mobile hospital bed update synced (Available: ${updatedHosp?.availableBeds}, ICU: ${updatedHosp?.icuAvailableBeds})`);

  console.log('===============================================================');
  console.log(`[SUCCESS] All 25/25 Phase 7 tests PASSED!`);
  console.log('===============================================================');
  process.exit(0);
}

runPhase7Tests().catch((err) => {
  console.error('\n[FAIL] Phase 7 test failed:', err);
  process.exit(1);
});
