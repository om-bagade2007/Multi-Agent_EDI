/**
 * Phase 4 Verification Suite: Police Agent Severity-Driven Dispatch Rules,
 * Fire Agent Apparatus Matching, Nearest Unit Route Calculation, and Parallel Multi-Agent Swarm
 */

import { db } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { dispatchService } from './services/dispatchService.js';
import { incidentService } from './services/incidentService.js';
import { hospitalService } from './services/hospitalService.js';
import { eventBus } from './services/eventBus.js';
import { AgentEventType, MessageEnvelope } from '@emergency/shared';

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

async function runPhase4Tests() {
  console.log('===============================================================');
  console.log('       MULTI-AGENT EMERGENCY RESPONSE SYSTEM - PHASE 4 TEST    ');
  console.log('===============================================================');

  // Initialize DB
  await seedDatabase();

  const hospitalAgent = hospitalService.getHospitalAgent();
  const policeAgent = dispatchService.getPoliceAgent();
  const fireAgent = dispatchService.getFireAgent();

  // TEST 1: Police Agent Severity-Driven Dispatch Rules (1 to 5)
  console.log('\n--- 1. Testing Police Agent Severity-Driven Dispatch Rules ---');
  const ruleSev1 = policeAgent.determineDispatchRequirements(1, 'OTHER');
  assert(ruleSev1.count === 1 && ruleSev1.requiredTypes.includes('PATROL'), 'Severity 1 triggers 1 Patrol unit');

  const ruleSev2 = policeAgent.determineDispatchRequirements(2, 'OTHER');
  assert(ruleSev2.count === 1 && ruleSev2.requiredTypes.includes('PATROL'), 'Severity 2 triggers 1 Patrol unit');

  const ruleSev3 = policeAgent.determineDispatchRequirements(3, 'CIVIL_UNREST');
  assert(ruleSev3.count === 1 && ruleSev3.requiredTypes.includes('RAPID_RESPONSE'), 'Severity 3 triggers 1 Rapid Response unit');

  const ruleSev4 = policeAgent.determineDispatchRequirements(4, 'CRIME_VIOLENT');
  assert(
    ruleSev4.count === 2 && ruleSev4.requiredTypes.includes('SUPERVISOR'),
    'Severity 4 triggers 2 units max including Field Supervisor command'
  );

  const ruleSev5 = policeAgent.determineDispatchRequirements(5, 'CIVIL_UNREST');
  assert(
    ruleSev5.count === 2 && ruleSev5.requiredTypes.includes('TRAFFIC'),
    'Severity 5 triggers 2 units max (Rapid Response + Traffic perimeter)'
  );

  // TEST 2: Police Agent Nearest Unit Selection & Route Geometry
  console.log('\n--- 2. Testing Nearest Police Unit Selection & Route Waypoints ---');
  const allPoliceUnits = await dispatchService.getAllPoliceUnits();
  const matchedPolice = policeAgent.selectNearestUnits(
    allPoliceUnits,
    18.52043,
    73.856743, // Downtown Metro Center
    ruleSev4 // Requires 2 units
  );

  assert(matchedPolice.length === 2, `Selected exactly 2 police units matching Severity 4 requirements (Actual: ${matchedPolice.length})`);
  assert(matchedPolice[0].distanceKm > 0, `Lead police unit distance computed (${matchedPolice[0].distanceKm} km)`);
  assert(matchedPolice[0].etaMinutes > 0, `Lead police unit arrival ETA computed (${matchedPolice[0].etaMinutes} min)`);
  assert(matchedPolice[0].routeWaypoints.length >= 6, `Simulated route waypoints generated (${matchedPolice[0].routeWaypoints.length} points)`);

  // TEST 3: Fire Agent Apparatus Matching by Incident Type & Severity
  console.log('\n--- 3. Testing Fire Agent Apparatus Matching by Incident Type ---');

  // Test Case A: Hazmat / Gas Leak
  const hazmatReqs = fireAgent.determineApparatusRequirements(3, 'HAZMAT_SPILL');
  assert(
    hazmatReqs.requiredTypes.includes('HAZMAT'),
    'Hazmat spill incident matches specialized HAZMAT chemical suppression apparatus'
  );

  // Test Case B: Structural Building Collapse
  const collapseReqs = fireAgent.determineApparatusRequirements(4, 'BUILDING_COLLAPSE');
  assert(
    collapseReqs.requiredTypes.includes('LADDER'),
    'Building collapse incident matches 42m aerial LADDER platform apparatus'
  );

  // Test Case C: High-Severity Structure Fire
  const fireSev4Reqs = fireAgent.determineApparatusRequirements(4, 'FIRE_STRUCTURE');
  assert(
    fireSev4Reqs.requiredTypes.includes('PUMPER') && fireSev4Reqs.minimumWaterCapacityLiters >= 6000,
    `3-Alarm Structure Fire requires heavy Pumper and >= 6000L water volume (Actual: ${fireSev4Reqs.minimumWaterCapacityLiters}L)`
  );

  // TEST 4: Fire Agent Nearest Truck Selection & Travel ETA
  console.log('\n--- 4. Testing Nearest Fire Truck Selection & Apparatus Matching ---');
  const allFireTrucks = await dispatchService.getAllFireTrucks();
  const matchedTrucks = fireAgent.selectNearestTrucks(
    allFireTrucks,
    18.5539,
    73.8821, // Near North Industrial Zone
    hazmatReqs // Hazmat requirement
  );

  assert(matchedTrucks.length > 0, 'Fire agent matched candidate apparatus in municipal fleet');
  assert(
    matchedTrucks[0].truck.type === 'HAZMAT',
    'First apparatus selected is specialized HAZMAT truck (HAZMAT-01)'
  );
  assert(matchedTrucks[0].distanceKm >= 0, `Distance to fire scene computed (${matchedTrucks[0].distanceKm} km)`);
  assert(matchedTrucks[0].etaMinutes > 0, `Fire engine emergency response ETA computed (${matchedTrucks[0].etaMinutes} min)`);

  // TEST 5: Parallel Concurrent Multi-Agent Dispatch (Hospital + Police + Fire)
  console.log('\n--- 5. Testing Parallel Concurrent Multi-Agent Dispatch Execution ---');

  let hospitalAllocated = false;
  let policeAllocated = false;
  let fireAllocated = false;

  eventBus.subscribe(AgentEventType.RESOURCE_ALLOCATED, (env: MessageEnvelope<any>) => {
    if (env.sender === 'HOSPITAL') hospitalAllocated = true;
    if (env.sender === 'POLICE') policeAllocated = true;
    if (env.sender === 'FIRE') fireAllocated = true;
  });

  // Create an incident that requires concurrent response:
  // Major Structure Fire with Casualties (Severity 4)
  const multiAgencyIncident = await incidentService.createIncident({
    type: 'FIRE_STRUCTURE',
    title: 'Multi-Story Commercial Complex Fire with Burn Casualties',
    description: 'Heavy black smoke and visible flame front on floors 2 and 3, multiple occupants trapped, burn injuries reported',
    severity: 4,
    location: {
      latitude: 18.525,
      longitude: 73.865,
      address: 'Central Commercial Avenue, Aegis Metropolis',
      accuracyMeters: 8,
    },
    reporter: {
      name: 'Security Officer More',
      phone: '+91-9822155555',
    },
    submittedVia: 'OPERATOR_SOS',
  });

  assert(multiAgencyIncident.status === 'VERIFIED', 'Multi-agency incident verified by Master Agent');
  assert(multiAgencyIncident.activatedAgents.includes('HOSPITAL'), 'Hospital Agent activated');
  assert(multiAgencyIncident.activatedAgents.includes('FIRE'), 'Fire Agent activated');
  assert(multiAgencyIncident.activatedAgents.length <= 2, `Dispatched at most 2 agencies for structure fire (Actual: ${multiAgencyIncident.activatedAgents.length})`);

  // Wait for parallel asynchronous execution across Fire + Hospital agent event loops
  for (let i = 0; i < 40 && !(hospitalAllocated && fireAllocated); i++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  assert(hospitalAllocated, 'Hospital Agent executed concurrently and emitted RESOURCE_ALLOCATED');
  assert(fireAllocated, 'Fire Agent executed concurrently and emitted RESOURCE_ALLOCATED');
  assert(!policeAllocated, 'Police Agent not over-dispatched to routine structure fire');

  // TEST 6: Fleet Database State Tracking & Active Missions
  console.log('\n--- 6. Testing Fleet State Transitions & Active CAD Missions ---');
  const activeMissions = await dispatchService.getActiveMissions();
  assert(activeMissions.length > 0, 'Active CAD mission created and retrievable via dispatchService');

  const currentMission = activeMissions.find((m) => m.incident.id === multiAgencyIncident.id);
  assert(Boolean(currentMission), 'Current multi-agency incident present in active missions roster');
  assert(currentMission.dispatchedFleet.fireTrucks.length === 1, 'Assigned exactly 1 fire truck in mission fleet');
  assert(currentMission.dispatchedFleet.ambulances.length === 1, 'Assigned exactly 1 ambulance in mission fleet');
  const totalMissionUnits =
    currentMission.dispatchedFleet.policeUnits.length +
    currentMission.dispatchedFleet.fireTrucks.length +
    currentMission.dispatchedFleet.ambulances.length +
    currentMission.dispatchedFleet.disasterTeams.length;
  assert(totalMissionUnits >= 1 && totalMissionUnits <= 2, `Total mission vehicles capped at 1-2 units (Actual: ${totalMissionUnits})`);

  // TEST 7: Nearest-Station Proximity Regression (Katraj/Kondhwa GPS must dispatch Bibwewadi PATROL-51 over Kothrud PATROL-31)
  const katrajPoliceMatch = policeAgent.selectNearestUnits(
    allPoliceUnits.map((u) => ({ ...u, status: 'AVAILABLE' })),
    18.4432,
    73.8810,
    { count: 1, requiredTypes: ['TRAFFIC'], tacticalNotes: 'Traffic accident proximity check' }
  );
  assert(
    katrajPoliceMatch.length === 1 && katrajPoliceMatch[0].unit.callSign === 'PATROL-51',
    `Katraj/Kondhwa accident dispatches closest Bibwewadi unit PATROL-51 (Actual: ${katrajPoliceMatch[0]?.unit.callSign})`
  );

  console.log('===============================================================');
  console.log(`[SUCCESS] All ${passed}/${total} Phase 4 tests PASSED!`);
  console.log('===============================================================');
}

runPhase4Tests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('[TEST ERROR]:', err);
    process.exit(1);
  });
