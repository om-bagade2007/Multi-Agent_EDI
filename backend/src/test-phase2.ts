/**
 * Phase 2 Verification Suite: Incident Reporting API, Master Coordinator Genuineness Scoring,
 * Duplicate Merging, Classification, and Manual Review Queue
 */

import { db } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { incidentService } from './services/incidentService.js';
import { eventBus } from './services/eventBus.js';
import { AgentEventType } from '@emergency/shared';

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

async function runPhase2Tests() {
  console.log('===============================================================');
  console.log('       MULTI-AGENT EMERGENCY RESPONSE SYSTEM - PHASE 2 TEST    ');
  console.log('===============================================================');

  // Initialize DB and clear stale test incidents so repeated runs remain deterministic
  await seedDatabase();
  await db.run('DELETE FROM evacuation_zones');
  await db.run('DELETE FROM allocations');
  await db.run('DELETE FROM agent_logs');
  await db.run("UPDATE ambulances SET assigned_incident_id = NULL, status = 'AVAILABLE'");
  await db.run("UPDATE police_units SET assigned_incident_id = NULL, status = 'AVAILABLE'");
  await db.run("UPDATE fire_trucks SET assigned_incident_id = NULL, status = 'AVAILABLE'");
  await db.run("UPDATE disaster_teams SET assigned_incident_id = NULL, status = 'AVAILABLE'");
  await db.run('UPDATE incidents SET duplicate_of_id = NULL');
  await db.run('DELETE FROM incidents');

  // TEST 1: Genuine Incident Submission & Master Agent Scoring
  console.log('\n--- 1. Testing Genuine Incident Submission & AI Confidence Scoring ---');
  let verifiedEventCaught = false;
  let allocatedEventsCount = 0;

  eventBus.subscribe(AgentEventType.INCIDENT_VERIFIED, () => {
    verifiedEventCaught = true;
  });
  eventBus.subscribe(AgentEventType.RESOURCE_REQUEST, () => {
    allocatedEventsCount++;
  });

  const genuineReport = await incidentService.createIncident({
    type: 'TRAFFIC_ACCIDENT',
    title: '3-Vehicle Multi-Car Pileup with Inverted Van',
    description: 'High impact collision on Shivaji Nagar overpass, multiple victims trapped, fluid leaking',
    severity: 4,
    location: {
      latitude: 18.5312,
      longitude: 73.8445,
      address: 'Shivaji Nagar Flyover, Aegis Metropolis',
      accuracyMeters: 12,
    },
    reporter: {
      name: 'Aditya Kulkarni',
      phone: '+91-9822012345',
    },
    mediaUrls: ['https://cdn.aegis.gov/evidence/accident_scene_1.jpg'],
    submittedVia: 'WEB_PORTAL',
  });

  assert(Boolean(genuineReport.id), 'Incident successfully generated with unique ID');
  assert(Boolean(genuineReport.trackingNumber.startsWith('AEGIS-')), 'Tracking number generated with prefix AEGIS-');
  assert(genuineReport.confidenceScore >= 70, `Confidence score calculated above 70% (Actual: ${genuineReport.confidenceScore}%)`);
  assert(genuineReport.status === 'VERIFIED', 'Genuine incident marked as VERIFIED');
  assert(genuineReport.activatedAgents.includes('HOSPITAL'), 'Hospital Agent activated for Traffic Accident');
  assert(genuineReport.activatedAgents.includes('POLICE'), 'Police Agent activated for Traffic Accident');
  assert(genuineReport.activatedAgents.length <= 2, `At most 2 agents activated for Traffic Accident (Actual: ${genuineReport.activatedAgents.length})`);

  // Verify DB Persistence
  const dbRecord = await db.queryOne('SELECT * FROM incidents WHERE id = ?', [genuineReport.id]);
  assert(Boolean(dbRecord), 'Incident successfully persisted in SQLite database');

  const agentLog = await db.queryOne('SELECT * FROM agent_logs WHERE incident_id = ?', [genuineReport.id]);
  assert(Boolean(agentLog), 'Master Coordinator decision audit logged in agent_logs table');

  // TEST 2: Duplicate Incident Detection & Proximity Merging (<300m)
  console.log('\n--- 2. Testing Duplicate Incident Proximity Merging (<300m) ---');
  const duplicateReport = await incidentService.createIncident({
    type: 'TRAFFIC_ACCIDENT',
    title: 'Car crash on the flyover near bus stop',
    description: 'Accident just happened right here, cars are blocked',
    severity: 3,
    location: {
      // 100 meters away from genuineReport coordinates
      latitude: 18.5318,
      longitude: 73.8449,
      address: 'Near Shivaji Nagar Bus Stop',
    },
    reporter: {
      name: 'Commuter Witness',
      phone: '+91-9822099999',
    },
    submittedVia: 'MOBILE_APP',
  });

  assert(duplicateReport.status === 'DUPLICATE', 'Second incident within 300m detected and flagged as DUPLICATE');
  assert(duplicateReport.verificationDetails?.isDuplicate === true, 'Verification details flag isDuplicate as true');
  assert(
    duplicateReport.verificationDetails?.duplicateOfIncidentId === genuineReport.id,
    'Duplicate correctly linked to original incident ID'
  );

  // TEST 3: Suspicious Report & Manual Review Queue
  console.log('\n--- 3. Testing Suspicious / Bogus Report Quarantining ---');
  const suspiciousReport = await incidentService.createIncident({
    type: 'OTHER',
    title: 'something weird happening',
    description: 'test', // Vague, < 10 characters
    severity: 1,
    location: {
      // Out of bounds / invalid city radius coordinate
      latitude: 19.9999,
      longitude: 75.9999,
      address: 'Unknown remote location',
    },
    reporter: {
      name: '',
      phone: '', // Anonymous, no phone
    },
    submittedVia: 'EXTERNAL_API',
  });

  assert(suspiciousReport.confidenceScore < 50, `Confidence score penalized below 50% (Actual: ${suspiciousReport.confidenceScore}%)`);
  assert(suspiciousReport.status === 'SUSPICIOUS', 'Low-confidence incident flagged as SUSPICIOUS');

  const reviewQueue = await incidentService.getReviewQueue();
  const queuedItem = reviewQueue.find((i) => i.id === suspiciousReport.id);
  assert(Boolean(queuedItem), 'Suspicious report successfully routed to Dispatcher Manual Review Queue');

  // TEST 4: Dispatcher Manual Review Override (Approve Action)
  console.log('\n--- 4. Testing Dispatcher Manual Review Override & Force Dispatch ---');
  const reviewedIncident = await incidentService.reviewIncident(
    suspiciousReport.id,
    'APPROVE',
    'operator-supervisor-01',
    'Verified via CCTV operator review - real disturbance'
  );

  assert(reviewedIncident?.status === 'VERIFIED', 'Reviewed incident status transitioned to VERIFIED');
  assert(reviewedIncident?.confidenceScore === 100, 'Confidence score updated to 100% on manual operator approval');

  const auditRecord = await db.queryOne(
    "SELECT * FROM audit_logs WHERE resource_id = ? AND action = 'INCIDENT_MANUAL_REVIEW_APPROVE'",
    [suspiciousReport.id]
  );
  assert(Boolean(auditRecord), 'Operator approval action logged in compliance audit_logs table');

  // TEST 5: Verify Active Incidents Query
  console.log('\n--- 5. Testing Incident Listing & Query Filters ---');
  const allIncidents = await incidentService.getIncidents();
  assert(allIncidents.length >= 3, `Retrieved ${allIncidents.length} incidents from service query`);

  console.log('===============================================================');
  console.log(`[SUCCESS] All ${passed}/${total} Phase 2 tests PASSED!`);
  console.log('===============================================================');
}

runPhase2Tests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('[TEST ERROR]:', err);
    process.exit(1);
  });
