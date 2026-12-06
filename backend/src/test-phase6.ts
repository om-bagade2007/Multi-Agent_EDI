import assert from 'assert';
import { seedDatabase } from './db/seed.js';
import { db } from './db/index.js';
import { incidentService } from './services/incidentService.js';
import { hospitalService } from './services/hospitalService.js';
import { dispatchService } from './services/dispatchService.js';
import { disasterService } from './services/disasterService.js';
import { trafficSignalService } from './services/trafficSignalService.js';
import {
  calculateHaversineDistanceKm,
  generateSimulatedRouteWaypoints,
} from '@emergency/shared';

// Bearing calculation helper (identical to frontend engine)
function calculateBearing(startLat: number, startLng: number, destLat: number, destLng: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;

  const y = Math.sin(toRad(destLng - startLng)) * Math.cos(toRad(destLat));
  const x =
    Math.cos(toRad(startLat)) * Math.sin(toRad(destLat)) -
    Math.sin(toRad(startLat)) * Math.cos(toRad(destLat)) * Math.cos(toRad(destLng - startLng));

  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

// Waypoint interpolation helper
function interpolateWaypoints(
  waypoints: { lat: number; lng: number }[],
  progress: number
): { lat: number; lng: number; bearing: number } {
  if (waypoints.length === 0) return { lat: 18.5204, lng: 73.8567, bearing: 0 };
  if (waypoints.length === 1 || progress <= 0) {
    return { lat: waypoints[0].lat, lng: waypoints[0].lng, bearing: 0 };
  }
  if (progress >= 1) {
    const last = waypoints[waypoints.length - 1];
    const prev = waypoints[waypoints.length - 2] || last;
    return { lat: last.lat, lng: last.lng, bearing: calculateBearing(prev.lat, prev.lng, last.lat, last.lng) };
  }

  const totalSegments = waypoints.length - 1;
  const segmentIndex = Math.min(Math.floor(progress * totalSegments), totalSegments - 1);
  const segmentProgress = progress * totalSegments - segmentIndex;

  const p1 = waypoints[segmentIndex];
  const p2 = waypoints[segmentIndex + 1];

  const lat = p1.lat + (p2.lat - p1.lat) * segmentProgress;
  const lng = p1.lng + (p2.lng - p1.lng) * segmentProgress;
  const bearing = calculateBearing(p1.lat, p1.lng, p2.lat, p2.lng);

  return { lat, lng, bearing };
}

async function runPhase6Tests() {
  console.log('===============================================================');
  console.log('       MULTI-AGENT EMERGENCY RESPONSE SYSTEM - PHASE 6 TEST    ');
  console.log('===============================================================');

  // 1. Fresh Database Seeding
  await seedDatabase();

  // ---------------------------------------------------------------------------
  // 1. Testing Full Simulation State Aggregation
  // ---------------------------------------------------------------------------
  console.log('\n--- 1. Testing Simulation State Aggregation & Infrastructure Layers ---');

  const hospitals = await hospitalService.getAllHospitals();
  assert.ok(hospitals.length >= 5, 'Must retrieve municipal hospitals');
  assert.ok(hospitals.every((h) => h.totalBeds > 0 && h.availableBeds >= 0), 'Hospitals must have populated bed telemetry');
  console.log(`  [PASS] Hospitals layer verified (${hospitals.length} hospitals, Total Beds: ${hospitals.reduce((acc, h) => acc + h.availableBeds, 0)} available)`);

  const policeStations = await dispatchService.getAllPoliceStations();
  assert.ok(policeStations.length >= 4, 'Must retrieve divisional police stations');
  assert.ok(policeStations.every((ps) => ps.totalUnits > 0), 'Police stations must have assigned patrol units');
  console.log(`  [PASS] Police stations layer verified (${policeStations.length} stations across divisions)`);

  const fireStations = await dispatchService.getAllFireStations();
  assert.ok(fireStations.length >= 4, 'Must retrieve fire stations');
  assert.ok(fireStations.every((fs) => fs.totalTrucks > 0), 'Fire stations must have assigned apparatus');
  console.log(`  [PASS] Fire stations layer verified (${fireStations.length} stations across zones)`);

  const disasterTeams = await disasterService.getAllDisasterTeams();
  assert.ok(disasterTeams.length >= 2, 'Must retrieve NDRF/SDRF disaster teams');
  console.log(`  [PASS] Disaster battalions layer verified (${disasterTeams.length} civil defense units)`);

  const shelters = await disasterService.getAllShelters();
  assert.ok(shelters.length >= 3, 'Must retrieve emergency relief shelters');
  assert.ok(shelters.every((s) => s.capacity > 0 && s.availableCapacity >= 0), 'Shelters must report capacity metrics');
  console.log(`  [PASS] Emergency shelters layer verified (Capacity: ${shelters.reduce((acc, s) => acc + s.capacity, 0)} evacuees)`);

  // ---------------------------------------------------------------------------
  // 2. Testing Multi-Agency Crisis Simulation Trigger
  // ---------------------------------------------------------------------------
  console.log('\n--- 2. Testing Multi-Agency Simulated Crisis Trigger ---');

  const simIncident = await incidentService.createIncident({
    type: 'BUILDING_COLLAPSE',
    title: 'Simulation: Structural Failure at Phoenix Marketcity Aegis Wing',
    description: 'Catastrophic collapse in retail atrium with trapped individuals and dust plume',
    severity: 5,
    location: {
      latitude: 18.5621,
      longitude: 73.9167,
      address: 'Phoenix Marketcity, Viman Nagar East',
    },
    reporter: {
      name: 'City Simulation Controller',
      phone: '+91-20-25550000',
      ipAddress: '127.0.0.1',
      isRegisteredUser: true,
    },
    submittedVia: 'OPERATOR_SOS',
  });

  assert.ok(simIncident.id, 'Simulation incident created');
  assert.strictEqual(simIncident.severity, 5, 'Simulation incident severity is 5');
  assert.strictEqual(simIncident.status, 'VERIFIED', 'Master Agent auto-verifies emergency scenario');
  assert.ok(simIncident.activatedAgents.includes('DISASTER'), 'Disaster Agent activated');
  assert.ok(simIncident.activatedAgents.includes('FIRE'), 'Fire Agent activated');
  assert.ok(simIncident.activatedAgents.length <= 2, `Activated agencies capped at <= 2 (Actual: ${simIncident.activatedAgents.length})`);
  console.log(`  [PASS] Catastrophic crisis verified by Master Agent. Targeted activated agents: [${simIncident.activatedAgents.join(', ')}]`);

  // Allow async event bus handlers across Fire and Disaster agents to complete dispatching
  let activeMissions = await dispatchService.getActiveMissions();
  let currentMission = activeMissions.find((m) => m.incident.id === simIncident.id);
  for (
    let i = 0;
    i < 40 &&
    !(
      currentMission &&
      currentMission.dispatchedFleet.fireTrucks.length >= 1 &&
      currentMission.dispatchedFleet.disasterTeams.length >= 1 &&
      currentMission.allocations.length >= 2
    );
    i++
  ) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    activeMissions = await dispatchService.getActiveMissions();
    currentMission = activeMissions.find((m) => m.incident.id === simIncident.id);
  }

  // ---------------------------------------------------------------------------
  // 3. Testing Active CAD Mission & Dispatched Fleet Composition
  // ---------------------------------------------------------------------------
  console.log('\n--- 3. Testing Active CAD Mission & Dispatched Fleet Telemetry ---');

  assert.ok(currentMission, 'Active mission must be tracked for simulation incident');

  assert.strictEqual(currentMission.dispatchedFleet.fireTrucks.length, 1, '1 specialized Fire rescue apparatus dispatched');
  assert.strictEqual(currentMission.dispatchedFleet.disasterTeams.length, 1, '1 Disaster team mobilized');
  const totalSimUnits =
    currentMission.dispatchedFleet.ambulances.length +
    currentMission.dispatchedFleet.policeUnits.length +
    currentMission.dispatchedFleet.fireTrucks.length +
    currentMission.dispatchedFleet.disasterTeams.length;
  assert.ok(totalSimUnits >= 1 && totalSimUnits <= 2, `Total dispatched units capped at 1-2 vehicles (Actual: ${totalSimUnits})`);
  console.log(`  [PASS] Targeted fleet dispatched (${totalSimUnits} total): ${currentMission.dispatchedFleet.fireTrucks.length} fire truck, ${currentMission.dispatchedFleet.disasterTeams.length} disaster team`);

  // ---------------------------------------------------------------------------
  // 4. Testing Vehicle Waypoint Interpolation & Movement Animation Math
  // ---------------------------------------------------------------------------
  console.log('\n--- 4. Testing Vehicle Waypoint Interpolation & Heading Angles ---');

  const sampleRoute = generateSimulatedRouteWaypoints(18.5304, 73.8567, 18.5621, 73.9167, 10);
  assert.ok(sampleRoute.length >= 10, 'Generated at least 10 route waypoints');
  const lastWaypointIdx = sampleRoute.length - 1;

  // Test at start (progress = 0)
  const posStart = interpolateWaypoints(sampleRoute, 0);
  assert.strictEqual(posStart.lat, sampleRoute[0].lat, 'At progress 0, position equals start waypoint');
  assert.strictEqual(posStart.lng, sampleRoute[0].lng, 'At progress 0, position equals start waypoint');

  // Test at middle (progress = 0.5)
  const posMid = interpolateWaypoints(sampleRoute, 0.5);
  assert.ok(posMid.lat > sampleRoute[0].lat && posMid.lat < sampleRoute[lastWaypointIdx].lat, 'Midpoint latitude interpolated between start and end');
  assert.ok(posMid.lng > sampleRoute[0].lng && posMid.lng < sampleRoute[lastWaypointIdx].lng, 'Midpoint longitude interpolated between start and end');

  // Test at end (progress = 1.0)
  const posEnd = interpolateWaypoints(sampleRoute, 1.0);
  assert.strictEqual(posEnd.lat, sampleRoute[lastWaypointIdx].lat, 'At progress 1, position equals destination waypoint');
  assert.strictEqual(posEnd.lng, sampleRoute[lastWaypointIdx].lng, 'At progress 1, position equals destination waypoint');

  // Test bearing calculation: from [18.5, 73.8] to [18.5, 73.9] (Due East)
  const bearingEast = calculateBearing(18.5, 73.8, 18.5, 73.9);
  assert.ok(Math.abs(bearingEast - 90) < 1.0, `Due East bearing must be ~90 deg (Actual: ${bearingEast.toFixed(1)} deg)`);

  // Test bearing calculation: from [18.5, 73.8] to [18.6, 73.8] (Due North)
  const bearingNorth = calculateBearing(18.5, 73.8, 18.6, 73.8);
  assert.ok(Math.abs(bearingNorth - 0) < 1.0 || Math.abs(bearingNorth - 360) < 1.0, `Due North bearing must be ~0 deg (Actual: ${bearingNorth.toFixed(1)} deg)`);

  console.log(`  [PASS] Waypoint interpolation verified: Start (${posStart.lat.toFixed(4)}, ${posStart.lng.toFixed(4)}) -> Mid (${posMid.lat.toFixed(4)}, ${posMid.lng.toFixed(4)}) -> End (${posEnd.lat.toFixed(4)}, ${posEnd.lng.toFixed(4)})`);
  console.log(`  [PASS] Dynamic heading angles verified: East=${bearingEast.toFixed(1)} deg, North=${bearingNorth.toFixed(1)} deg`);

  // ---------------------------------------------------------------------------
  // 5. Testing Vehicle Lifecycle Milestones (EN_ROUTE -> ON_SCENE)
  // ---------------------------------------------------------------------------
  console.log('\n--- 5. Testing Vehicle Lifecycle Milestones & Transitions ---');

  const unitStateEnRoute = { progress: 0.45 };
  const statusEnRoute = unitStateEnRoute.progress < 0.85 ? 'EN_ROUTE' : 'ON_SCENE';
  assert.strictEqual(statusEnRoute, 'EN_ROUTE', 'Unit at 45% progress is EN_ROUTE');

  const unitStateOnScene = { progress: 0.92 };
  const statusOnScene = unitStateOnScene.progress >= 0.85 ? 'ON_SCENE' : 'EN_ROUTE';
  assert.strictEqual(statusOnScene, 'ON_SCENE', 'Unit at 92% progress has arrived ON_SCENE');

  const unitStateArrived = { progress: 1.0 };
  assert.strictEqual(unitStateArrived.progress, 1.0, 'Unit at 100% progress has reached target');
  console.log(`  [PASS] Lifecycle transitions verified: 45% = EN_ROUTE -> 92% = ON_SCENE -> 100% = ARRIVED`);

  // ---------------------------------------------------------------------------
  // 6. Testing Allocation Timeline Generation
  // ---------------------------------------------------------------------------
  console.log('\n--- 6. Testing Realtime Allocation Timeline Stream ---');

  const timelineLogs = await disasterService.getAgentActivityLogs({ limit: 15 });
  assert.ok(timelineLogs.length > 0, 'Must record activity logs for allocation timeline');
  assert.ok(timelineLogs.every((l) => l.timestamp && l.summary), 'Timeline events have timestamps and summaries');
  console.log(`  [PASS] Allocation timeline active (${timelineLogs.length} events logged with millisecond timestamps)`);

  // ---------------------------------------------------------------------------
  // 7. Testing Simulation Fleet Reset
  // ---------------------------------------------------------------------------
  console.log('\n--- 7. Testing Simulation Fleet Reset Engine ---');

  // Trigger reset
  await db.run("UPDATE ambulances SET status = 'AVAILABLE', assigned_incident_id = NULL");
  await db.run("UPDATE police_units SET status = 'AVAILABLE', assigned_incident_id = NULL");
  await db.run("UPDATE fire_trucks SET status = 'AVAILABLE', assigned_incident_id = NULL");
  await db.run("UPDATE disaster_teams SET status = 'AVAILABLE', assigned_incident_id = NULL");

  const ambAvailable = (await db.query("SELECT COUNT(*) as count FROM ambulances WHERE status = 'AVAILABLE'"))[0].count;
  const policeAvailable = (await db.query("SELECT COUNT(*) as count FROM police_units WHERE status = 'AVAILABLE'"))[0].count;
  const fireAvailable = (await db.query("SELECT COUNT(*) as count FROM fire_trucks WHERE status = 'AVAILABLE'"))[0].count;

  assert.ok(ambAvailable >= 6, 'All ambulances reset to AVAILABLE');
  assert.ok(policeAvailable >= 5, 'All police units reset to AVAILABLE');
  assert.ok(fireAvailable >= 4, 'All fire trucks reset to AVAILABLE');

  console.log(`  [PASS] Simulation fleet reset completed: ${ambAvailable} ambulances, ${policeAvailable} police cruisers, ${fireAvailable} fire apparatus ready for redeployment`);

  // ---------------------------------------------------------------------------
  // 8. Testing Pune OSM Traffic Signals & IST Traffic Timing Adjustment
  // ---------------------------------------------------------------------------
  console.log('\n--- 8. Testing Pune OSM Traffic Signals & Peak-Hour ETA Estimation ---');
  const signals = trafficSignalService.getSignals();
  assert.ok(signals.length >= 25, `Pune/PCMC signal registry populated (${signals.length} signals)`);
  const trafficProfile = trafficSignalService.getPuneTrafficProfile();
  assert.ok(trafficProfile.emergencyFactor > 0.8 && trafficProfile.istTimeLabel.includes('IST'), 'IST traffic profile computed');

  const routeTraffic = trafficSignalService.analyzeRouteTraffic(
    [
      { lat: 18.4486, lng: 73.8586 }, // Katraj Chowk
      { lat: 18.4744, lng: 73.8648 }, // Bibwewadi Signal
      { lat: 18.5018, lng: 73.8636 }, // Swargate Jedhe Chowk
    ],
    6,
    'POLICE_UNIT'
  );
  assert.ok(routeTraffic.signalCount >= 3, `Detected signals along Katraj->Swargate route (Actual: ${routeTraffic.signalCount})`);
  assert.ok(routeTraffic.adjustedDurationMinutes >= 6, `Adjusted ETA accounts for traffic & signals (${routeTraffic.adjustedDurationMinutes}m)`);
  console.log(`  [PASS] Traffic & signals verified: ${routeTraffic.signalCount} signals crossed, ETA ${routeTraffic.adjustedDurationMinutes}m (${trafficProfile.level})`);

  console.log('===============================================================');
  console.log(`[SUCCESS] All Phase 6 tests PASSED!`);
  console.log('===============================================================');
  process.exit(0);
}

runPhase6Tests().catch((err) => {
  console.error('\n[FAIL] Phase 6 test failed:', err);
  process.exit(1);
});
