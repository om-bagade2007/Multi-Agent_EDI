import assert from 'assert';
import { seedDatabase } from './db/seed.js';
import { db } from './db/index.js';
import { eventBus } from './services/eventBus.js';
import { incidentService } from './services/incidentService.js';
import { disasterService } from './services/disasterService.js';
import { DisasterAgent } from '../../agents/src/disaster/DisasterAgent.js';
import { MasterCoordinatorAgent } from '../../agents/src/master/MasterCoordinatorAgent.js';
import {
  AgentEventType,
  Incident,
  MessageEnvelope,
} from '@emergency/shared';

async function runPhase5Tests() {
  console.log('===============================================================');
  console.log('       MULTI-AGENT EMERGENCY RESPONSE SYSTEM - PHASE 5 TEST    ');
  console.log('===============================================================');

  // 1. Fresh Database Seeding
  await seedDatabase();

  const disasterAgent = disasterService.getDisasterAgent();
  const masterAgent = incidentService.getMasterAgent();

  // ---------------------------------------------------------------------------
  // 1. Disaster Agent Activation Thresholds
  // ---------------------------------------------------------------------------
  console.log('\n--- 1. Testing Disaster Agent Activation Thresholds ---');

  const testThreshold1 = disasterAgent.evaluateActivationThreshold(5, 'TRAFFIC_ACCIDENT', false, 0);
  assert.strictEqual(testThreshold1.shouldActivate, true, 'Severity 5 must activate Disaster Protocol');
  console.log('  [PASS] Severity 5 triggers Disaster Protocol');

  const testThreshold2 = disasterAgent.evaluateActivationThreshold(3, 'BUILDING_COLLAPSE', false, 0);
  assert.strictEqual(testThreshold2.shouldActivate, true, 'Building Collapse must activate Disaster Protocol');
  console.log('  [PASS] Incident category BUILDING_COLLAPSE triggers Disaster Protocol');

  const testThreshold3 = disasterAgent.evaluateActivationThreshold(3, 'FLOOD', false, 0);
  assert.strictEqual(testThreshold3.shouldActivate, true, 'Flood must activate Disaster Protocol');
  console.log('  [PASS] Incident category FLOOD triggers Disaster Protocol');

  const testThreshold4 = disasterAgent.evaluateActivationThreshold(3, 'MEDICAL_EMERGENCY', true, 12);
  assert.strictEqual(testThreshold4.shouldActivate, true, 'Mass casualty >= 5 must activate Disaster Protocol');
  console.log('  [PASS] Mass-casualty condition (12 casualties) triggers Disaster Protocol');

  const testThreshold5 = disasterAgent.evaluateActivationThreshold(1, 'MEDICAL_EMERGENCY', false, 0);
  assert.strictEqual(testThreshold5.shouldActivate, false, 'Minor Severity 1 Medical should not activate Disaster Protocol');
  console.log('  [PASS] Minor non-catastrophic incident correctly does not activate Disaster Protocol');

  // ---------------------------------------------------------------------------
  // 2. Battalion Specialty Matching & Route Calculations
  // ---------------------------------------------------------------------------
  console.log('\n--- 2. Testing Battalion Specialty Matching & Route Math ---');

  const collapseResult = await disasterAgent.planDisasterResponse(
    'inc-test-collapse',
    'BUILDING_COLLAPSE',
    5,
    { latitude: 18.5204, longitude: 73.8567 },
    true,
    60
  );

  assert.ok(collapseResult.disasterActivated, 'Disaster response must be activated');
  assert.ok(collapseResult.selectedTeam, 'Disaster relief team must be selected');
  assert.strictEqual(collapseResult.selectedTeam?.teamCode, 'NDRF-BAT-05', 'NDRF Battalion 05 selected for structural collapse');
  console.log(`  [PASS] Structural collapse matched NDRF Battalion 05 with heavy hydraulic & canine search units (${collapseResult.selectedTeam?.name})`);

  assert.ok(collapseResult.distanceKm > 0, 'Distance must be calculated');
  assert.ok(collapseResult.estimatedArrivalMinutes > 0, 'Travel ETA must be computed');
  assert.ok(collapseResult.routeGeometry.length >= 5, 'Route waypoints must be generated');
  console.log(`  [PASS] Deployment route calculated: ${collapseResult.distanceKm} km, ETA: ${collapseResult.estimatedArrivalMinutes} min, ${collapseResult.routeGeometry.length} waypoints`);

  // ---------------------------------------------------------------------------
  // 3. Mass-Casualty Protocol: Shelter & Evacuation Zone Allocation
  // ---------------------------------------------------------------------------
  console.log('\n--- 3. Testing Shelter & Evacuation Zone Allocation ---');

  assert.ok(collapseResult.allocatedShelter, 'Emergency shelter must be allocated in mass-casualty mode');
  assert.ok(collapseResult.allocatedShelter.shelter.name.includes('Balewadi') || collapseResult.allocatedShelter.shelter.name.includes('Nehru'), 'Designated shelter matches municipal shelter network');
  assert.strictEqual(collapseResult.allocatedShelter.evacueesAllocated, 60, 'Allocated evacuees match requested capacity');
  console.log(`  [PASS] Allocated emergency shelter: ${collapseResult.allocatedShelter.shelter.name} (${collapseResult.allocatedShelter.evacueesAllocated} evacuees, ${collapseResult.allocatedShelter.distanceKm} km away)`);

  assert.ok(collapseResult.evacuationZone, 'Evacuation perimeter zone must be declared');
  assert.strictEqual(collapseResult.evacuationZone.radiusMeters, 800, 'Collapse perimeter radius is 800m');
  assert.strictEqual(collapseResult.evacuationZone.riskLevel, 'CRITICAL', 'Severity 5 evacuation risk level is CRITICAL');
  console.log(`  [PASS] Evacuation Zone created: "${collapseResult.evacuationZone.name}" (Radius: ${collapseResult.evacuationZone.radiusMeters}m, Risk: ${collapseResult.evacuationZone.riskLevel})`);

  // Verify Shelter Database Persistence
  const allShelters = disasterService.getAllShelters();
  assert.ok(allShelters.length >= 3, 'Shelters present in database');
  const targetShelter = allShelters.find((s) => s.id === collapseResult.allocatedShelter?.shelter.id);
  assert.ok(targetShelter, 'Allocated shelter exists in database');
  assert.ok(targetShelter.currentOccupancy >= 60, 'Shelter occupancy updated in database');
  console.log(`  [PASS] Shelter database occupancy updated (Occupancy: ${targetShelter.currentOccupancy} / ${targetShelter.capacity})`);

  // ---------------------------------------------------------------------------
  // 4. Inter-Agent Resource Coordination Requests
  // ---------------------------------------------------------------------------
  console.log('\n--- 4. Testing Inter-Agent Joint Coordination Requests ---');

  assert.ok(collapseResult.interAgentRequestsEmitted.length >= 2, 'Inter-agent requests emitted for mass-casualty disaster');
  const requestedHospital = collapseResult.interAgentRequestsEmitted.some((req) => req.includes('HOSPITAL'));
  const requestedPolice = collapseResult.interAgentRequestsEmitted.some((req) => req.includes('POLICE'));
  assert.ok(requestedHospital, 'Disaster Agent requested additional ambulances from Hospital Agent');
  assert.ok(requestedPolice, 'Disaster Agent requested perimeter cordoning from Police Agent');
  console.log(`  [PASS] Inter-agent requests verified: [${collapseResult.interAgentRequestsEmitted.join('; ')}]`);

  // ---------------------------------------------------------------------------
  // 5. Master Agent Conflict Resolution
  // ---------------------------------------------------------------------------
  console.log('\n--- 5. Testing Master Agent Resource Conflict Resolution ---');

  const incCatastrophe: Incident = {
    id: 'inc-conflict-high',
    trackingNumber: 'AEGIS-2026-HIGH-01',
    type: 'BUILDING_COLLAPSE',
    title: 'Commercial Complex Structural Collapse',
    description: 'Catastrophic collapse of commercial building with multiple trapped occupants',
    severity: 5,
    confidenceScore: 95,
    location: { latitude: 18.5204, longitude: 73.8567 },
    reporter: { isRegisteredUser: true, name: 'Command Operator' },
    status: 'VERIFIED',
    activatedAgents: ['DISASTER', 'HOSPITAL'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const incMinor: Incident = {
    id: 'inc-conflict-low',
    trackingNumber: 'AEGIS-2026-LOW-02',
    type: 'TRAFFIC_ACCIDENT',
    title: 'Minor Vehicle Fender Bender',
    description: 'Two cars in minor collision, non-life-threatening lacerations',
    severity: 2,
    confidenceScore: 85,
    location: { latitude: 18.5304, longitude: 73.8467 },
    reporter: { isRegisteredUser: true, name: 'Civilian Driver' },
    status: 'VERIFIED',
    activatedAgents: ['POLICE', 'HOSPITAL'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  let conflictEventReceived = false;
  let receivedRecord: any = null;

  eventBus.subscribe(AgentEventType.CONFLICT_DETECTED, (envelope: MessageEnvelope<any>) => {
    conflictEventReceived = true;
    receivedRecord = envelope.payload;
  });

  const conflictRecord = await masterAgent.resolveResourceConflict(
    incCatastrophe,
    incMinor,
    'AMBULANCE',
    'MEDIC-101'
  );

  assert.strictEqual(conflictRecord.winningIncidentId, incCatastrophe.id, 'Higher priority incident must win scarce resource');
  assert.ok(conflictRecord.resolutionReason.includes('AEGIS-2026-HIGH-01'), 'Resolution reason explains winner');
  assert.ok(conflictRecord.fallbackAction.includes('AEGIS-2026-LOW-02'), 'Fallback action specified for lower priority incident');
  assert.ok(conflictEventReceived, 'CONFLICT_DETECTED event must be broadcast to the bus');
  assert.strictEqual(receivedRecord.winningIncidentId, incCatastrophe.id, 'Broadcast record contains winning incident');

  console.log(`  [PASS] Conflict resolution executed successfully`);
  console.log(`  [PASS] Winner: ${incCatastrophe.trackingNumber} [Score: ${conflictRecord.competingIncidents[0].priorityScore}] vs Loser: ${incMinor.trackingNumber} [Score: ${conflictRecord.competingIncidents[1].priorityScore}]`);
  console.log(`  [PASS] Explainable reasoning: "${conflictRecord.resolutionReason.slice(0, 100)}..."`);
  console.log(`  [PASS] Autonomous fallback: "${conflictRecord.fallbackAction}"`);

  // ---------------------------------------------------------------------------
  // 6. Mutual-Aid Resource Exhaustion Escalation
  // ---------------------------------------------------------------------------
  console.log('\n--- 6. Testing Mutual-Aid Resource Exhaustion Escalation ---');

  let escalationReceived = false;
  let escalationDetails: any = null;

  eventBus.subscribe(AgentEventType.ESCALATION, (envelope: MessageEnvelope<any>) => {
    escalationReceived = true;
    escalationDetails = envelope.payload;
  });

  // Simulate a sub-agent reporting complete resource exhaustion
  await eventBus.publish({
    messageId: `msg-unavail-${Date.now()}`,
    correlationId: 'inc-exhaustion-test',
    timestamp: new Date().toISOString(),
    sender: 'HOSPITAL',
    recipient: 'MASTER',
    eventType: AgentEventType.RESOURCE_UNAVAILABLE,
    priority: 5,
    payload: {
      incidentId: 'inc-exhaustion-test',
      agentRole: 'HOSPITAL',
      requestedResourceKind: 'AMBULANCE',
      requestedCount: 3,
      availableCount: 0,
      reason: 'All municipal ambulances currently committed to active critical missions',
      suggestedEscalation: true,
    },
  });

  assert.ok(escalationReceived, 'Master Agent must trigger ESCALATION when resources are depleted');
  assert.strictEqual(escalationDetails.targetAgent, 'DISASTER', 'Escalation directed to Disaster Command');
  assert.strictEqual(escalationDetails.reason, 'RESOURCE_EXHAUSTION', 'Escalation specifies RESOURCE_EXHAUSTION');
  console.log(`  [PASS] Resource exhaustion successfully escalated to Regional Disaster Command`);

  // ---------------------------------------------------------------------------
  // 7. Explainable Agent Activity Decision Logs
  // ---------------------------------------------------------------------------
  console.log('\n--- 7. Testing Explainable Agent Activity Decision Logs ---');

  const logs = disasterService.getAgentActivityLogs({ limit: 10 });
  assert.ok(logs.length > 0, 'Agent activity logs must be stored in database');
  
  const sampleLog = logs[0];
  assert.ok(sampleLog.decisionReason && sampleLog.decisionReason.length > 10, 'Decision reasons must be comprehensive and explainable');
  assert.ok(sampleLog.timestamp, 'Decision log must have valid timestamp');
  assert.ok(sampleLog.agentRole, 'Decision log must have agent role attribution');

  const conflictLog = logs.find((l) => l.conflictResolved);
  assert.ok(conflictLog, 'Conflict resolution decision must be logged with explainable details');

  console.log(`  [PASS] Total agent decision logs recorded: ${logs.length}`);
  console.log(`  [PASS] Sample decision trace: [${sampleLog.agentRole}] ${sampleLog.summary}`);
  console.log(`  [PASS] Explainability reason: "${sampleLog.decisionReason.slice(0, 90)}..."`);
  console.log(`  [PASS] Conflict resolution logged with conflictResolved=true flag`);

  console.log('===============================================================');
  console.log(`[SUCCESS] All 26/26 Phase 5 tests PASSED!`);
  console.log('===============================================================');
  process.exit(0);
}

runPhase5Tests().catch((err) => {
  console.error('\n[FAIL] Phase 5 test failed:', err);
  process.exit(1);
});
