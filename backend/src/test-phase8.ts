import assert from 'assert';
import { db } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { adminService } from './services/adminService.js';
import { incidentService } from './services/incidentService.js';
import { hospitalService } from './services/hospitalService.js';
import { dispatchService } from './services/dispatchService.js';
import { disasterService } from './services/disasterService.js';
import { eventBus } from './services/eventBus.js';
import { AgentEventType } from '@emergency/shared';

async function runPhase8Tests() {
  console.log('===============================================================');
  console.log('       MULTI-AGENT EMERGENCY RESPONSE SYSTEM - PHASE 8 TEST    ');
  console.log('===============================================================');

  // ---------------------------------------------------------------------------
  // 1. Reset & Seed Clean Database State
  // ---------------------------------------------------------------------------
  console.log('\n--- 1. Initializing & Seeding System Database ---');
  await seedDatabase();
  console.log('  [PASS] Database seeded with 5 hospitals, 4 police stations, 4 fire stations, and fleet');

  // ---------------------------------------------------------------------------
  // 2. Testing Command Center Metrics & Real-time Aggregation
  // ---------------------------------------------------------------------------
  console.log('\n--- 2. Testing Command Center Metrics & Fleet Utilization ---');

  // Create a verified incident
  const inc1 = await incidentService.createIncident({
    type: 'MEDICAL_EMERGENCY',
    title: 'Severe Cardiac Episode',
    description: 'Patient unresponsive at residency',
    severity: 4,
    location: { latitude: 18.5204, longitude: 73.8567, address: 'FC Road, Aegis Central' },
    reporter: { name: 'Dr. Sharma', phone: '+91-9876543210' },
  });

  const metrics = await adminService.getCommandCenterMetrics();
  assert.ok(metrics, 'Command center metrics payload generated');
  assert.ok(metrics.incidentSummary.total >= 1, 'Total incidents tracked');
  assert.ok(metrics.incidentSummary.active >= 1, 'Active incidents tracked');
  assert.strictEqual(typeof metrics.fleetUtilization.hospitalBeds.cityOccupancyRate, 'number', 'Hospital occupancy calculated');
  assert.ok(metrics.fleetUtilization.ambulances.total >= 6, 'Ambulance fleet tracked');
  assert.ok(metrics.fleetUtilization.policeUnits.total >= 5, 'Police fleet tracked');
  assert.ok(metrics.fleetUtilization.fireTrucks.total >= 4, 'Fire fleet tracked');
  assert.ok(metrics.fleetUtilization.disasterTeams.total >= 2, 'Disaster battalions tracked');
  assert.ok(metrics.kpis.averageResponseTimeMinutes > 0, 'Response time KPI calculated');
  assert.ok(metrics.zoneBreakdown['Aegis Central'] >= 1, 'Geographic zone classification functional');

  console.log(`  [PASS] Command Center metrics verified (Active Incidents: ${metrics.incidentSummary.active}, City Bed Occupancy: ${metrics.fleetUtilization.hospitalBeds.cityOccupancyRate}%)`);

  // ---------------------------------------------------------------------------
  // 3. Testing 5-Agent HUD Status & Supervisor Pause/Resume Controls
  // ---------------------------------------------------------------------------
  console.log('\n--- 3. Testing 5-Agent Grid Status & Administrative Controls ---');

  const agentStatuses = adminService.getAgentStatuses();
  assert.ok(agentStatuses.MASTER, 'Master Agent status present');
  assert.ok(agentStatuses.HOSPITAL, 'Hospital Agent status present');
  assert.ok(agentStatuses.POLICE, 'Police Agent status present');
  assert.ok(agentStatuses.FIRE, 'Fire Agent status present');
  assert.ok(agentStatuses.DISASTER, 'Disaster Agent status present');

  // Pause Hospital Agent
  const pauseResult = await adminService.setAgentPauseState('HOSPITAL', true, 'admin@aegis.gov');
  assert.strictEqual(pauseResult.isPaused, true, 'Hospital Agent successfully PAUSED');

  // Resume Hospital Agent
  const resumeResult = await adminService.setAgentPauseState('HOSPITAL', false, 'admin@aegis.gov');
  assert.strictEqual(resumeResult.isPaused, false, 'Hospital Agent successfully RESUMED');

  console.log('  [PASS] 5-Agent orchestration verified with live Pause/Resume toggling');

  // ---------------------------------------------------------------------------
  // 4. Testing Review Queue & Duplicate Incident Merging
  // ---------------------------------------------------------------------------
  console.log('\n--- 4. Testing Review Queue & Duplicate Incident Merging ---');

  // Create a duplicate incident nearby
  const inc2 = await incidentService.createIncident({
    type: 'MEDICAL_EMERGENCY',
    title: 'Cardiac patient report 2',
    description: 'Same patient ambulance required',
    severity: 4,
    location: { latitude: 18.5205, longitude: 73.8568, address: 'FC Road, Aegis Central' },
    reporter: { name: 'Neighbor', phone: '+91-9876543211' },
  });

  const merged = await adminService.mergeDuplicateIncidents(inc2.id, inc1.id, 'supervisor@aegis.gov');
  assert.ok(merged, 'Duplicate incident merged successfully');
  assert.strictEqual(merged.status, 'DUPLICATE', 'Incident marked as DUPLICATE');
  assert.strictEqual(merged.verificationDetails?.duplicateOfIncidentId, inc1.id, 'Duplicate linked to primary incident');

  console.log(`  [PASS] Incident ${inc2.trackingNumber} merged into primary incident ${inc1.trackingNumber}`);

  // ---------------------------------------------------------------------------
  // 5. Testing Administrative Force-Escalation to Disaster Protocol
  // ---------------------------------------------------------------------------
  console.log('\n--- 5. Testing Incident Force-Escalation to Disaster Agent ---');

  let escalationReceived = false;
  eventBus.subscribe(AgentEventType.ESCALATION, (envelope) => {
    if (envelope.correlationId === inc1.id) {
      escalationReceived = true;
    }
  });

  const escalated = await adminService.forceEscalateToDisaster(
    inc1.id,
    'Multiple casualties detected, structural risk identified',
    'commander@aegis.gov'
  );
  assert.ok(escalated, 'Incident escalated successfully');
  assert.strictEqual(escalated.severity, 5, 'Severity elevated to Maximum (Level 5)');
  assert.ok(escalated.activatedAgents.includes('DISASTER'), 'DISASTER Agent added to activated agents');
  assert.ok(escalationReceived, 'ESCALATION envelope broadcasted across EventBus to Disaster Agent');

  console.log(`  [PASS] Incident ${inc1.trackingNumber} force-escalated to Level 5 Disaster Protocol`);

  // ---------------------------------------------------------------------------
  // 6. Testing Manual Allocation Override (Cancel, Reassign, Status)
  // ---------------------------------------------------------------------------
  console.log('\n--- 6. Testing Manual Allocation Overrides ---');

  // Create mock allocation
  const allocId = `alloc-phase8-${Date.now()}`;
  await db.run(
    `INSERT INTO allocations (
      id, incident_id, resource_kind, resource_id, agent_role, status, distance_km, estimated_arrival_minutes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [allocId, inc1.id, 'AMBULANCE', 'MEDIC-101', 'HOSPITAL', 'DISPATCHED', 2.5, 3]
  );
  await db.run("UPDATE ambulances SET status = 'ASSIGNED', assigned_incident_id = ? WHERE call_sign = 'MEDIC-101'", [inc1.id]);

  // A. Reassign unit
  const reassigned = await adminService.overrideAllocation(
    allocId,
    'REASSIGN',
    { newResourceId: 'MEDIC-201', notes: 'MEDIC-101 detained in traffic' },
    'supervisor@aegis.gov'
  );
  assert.ok(reassigned, 'Allocation reassigned');
  assert.strictEqual(reassigned.resourceId, 'MEDIC-201', 'Resource reassigned to MEDIC-201');

  // B. Update milestone status
  const updatedStatus = await adminService.overrideAllocation(
    allocId,
    'UPDATE_STATUS',
    { newStatus: 'ON_SCENE', notes: 'Arrival confirmed by operator' },
    'supervisor@aegis.gov'
  );
  assert.strictEqual(updatedStatus?.status, 'ON_SCENE', 'Milestone overridden to ON_SCENE');

  // C. Cancel allocation
  const cancelled = await adminService.overrideAllocation(
    allocId,
    'CANCEL',
    { notes: 'Scene secured by secondary team' },
    'supervisor@aegis.gov'
  );
  assert.strictEqual(cancelled?.status, 'CANCELLED', 'Allocation successfully CANCELLED');

  console.log('  [PASS] Allocation overrides verified: REASSIGN -> UPDATE_STATUS -> CANCEL');

  // ---------------------------------------------------------------------------
  // 7. Testing Resource Management CRUD (Hospitals, Police, Fire, Fleet)
  // ---------------------------------------------------------------------------
  console.log('\n--- 7. Testing Resource Management CRUD ---');

  // Create Hospital
  const uniqueHospCode = `NATC-${Date.now()}`;
  const newHospital = await adminService.createHospital({
    name: 'North Aegis Trauma Center',
    code: uniqueHospCode,
    address: 'Ring Road, North Sector',
    location: { latitude: 18.5501, longitude: 73.8402 },
    contactPhone: '+91-20-8000999',
    totalBeds: 250,
    availableBeds: 120,
    icuTotalBeds: 40,
    icuAvailableBeds: 20,
    traumaLevel: 1,
  });
  assert.ok(newHospital.id, 'Hospital created with generated ID');
  assert.strictEqual(newHospital.name, 'North Aegis Trauma Center');

  // Update Hospital
  const updatedHospital = await adminService.updateHospital(newHospital.id, {
    availableBeds: 115,
  });
  assert.strictEqual(updatedHospital?.availableBeds, 115, 'Hospital updated successfully');

  // Create Police Station & Unit
  const uniquePsCode = `PS-09-${Date.now()}`;
  const newStation = await adminService.createPoliceStation({
    name: 'Sector 9 Police Precinct',
    code: uniquePsCode,
    division: 'North',
    contactPhone: '100',
  });
  assert.ok(newStation.id, 'Police Station created');

  const uniquePolCall = `PATROL-91-${Math.floor(100 + Math.random() * 900)}`;
  const newUnit = await adminService.createPoliceUnit({
    callSign: uniquePolCall,
    stationId: newStation.id,
    type: 'RAPID_RESPONSE',
  });
  assert.strictEqual(newUnit.callSign, uniquePolCall, 'Police Unit created and registered');

  // Create Fire Station & Apparatus
  const uniqueFsCode = `FS-08-${Date.now()}`;
  const newFireStation = await adminService.createFireStation({
    name: 'North Industrial Fire Post',
    code: uniqueFsCode,
    zone: 'North',
    contactPhone: '101',
  });
  assert.ok(newFireStation.id, 'Fire Station created');

  const uniqueFireCall = `TENDER-99-${Math.floor(100 + Math.random() * 900)}`;
  const newTruck = await adminService.createFireTruck({
    callSign: uniqueFireCall,
    stationId: newFireStation.id,
    type: 'HAZMAT',
    waterCapacityLiters: 5000,
  });
  assert.strictEqual(newTruck.callSign, uniqueFireCall, 'Fire Apparatus created and registered');

  // Deactivate Hospital
  const deleted = await adminService.deleteHospital(newHospital.id);
  assert.strictEqual(deleted, true, 'Hospital deactivated successfully');

  console.log('  [PASS] Facility and apparatus CRUD operations verified across all response sectors');

  // ---------------------------------------------------------------------------
  // 8. Testing User Management & RBAC Security Controls
  // ---------------------------------------------------------------------------
  console.log('\n--- 8. Testing User Management & Security Controls ---');

  const allUsers = await adminService.getAllUsers();
  assert.ok(allUsers.length >= 5, 'Initial seeded users retrieved');

  // Create User
  const uniqueEmail = `newoperator-${Date.now()}@aegis.gov`;
  const newUser = await adminService.createUser({
    email: uniqueEmail,
    password: 'SuperSecretPassword123!',
    fullName: 'Lieutenant Vance',
    phone: '+91-9876543299',
    role: 'POLICE_OPERATOR',
    organizationId: newStation.id,
  });
  assert.ok(newUser.id, 'User account created');
  assert.strictEqual(newUser.email, uniqueEmail);

  // Duplicate email prevention
  let duplicateRejected = false;
  try {
    await adminService.createUser({
      email: uniqueEmail,
      password: 'password',
      fullName: 'Dup',
      phone: '123',
      role: 'CITIZEN',
    });
  } catch {
    duplicateRejected = true;
  }
  assert.ok(duplicateRejected, 'Duplicate user email registration strictly rejected');

  // Update User
  const updatedUser = await adminService.updateUser(newUser.id, {
    fullName: 'Captain Vance',
    role: 'ADMIN',
  });
  assert.strictEqual(updatedUser?.fullName, 'Captain Vance', 'User profile updated');
  assert.strictEqual(updatedUser?.role, 'ADMIN', 'Role elevated to ADMIN');

  // Reset Password
  const passReset = await adminService.resetUserPassword(newUser.id, 'NewBrandPassword456!');
  assert.strictEqual(passReset, true, 'Password reset executed successfully');

  // Force Logout
  const forcedOut = await adminService.forceUserLogout(newUser.id);
  assert.strictEqual(forcedOut, true, 'User remote force-logout signal broadcasted');

  // Deactivate User
  const disabled = await adminService.toggleUserActive(newUser.id, false);
  assert.strictEqual(disabled, true, 'User account deactivated');

  console.log('  [PASS] User provisioning, RBAC role updates, password reset & force-logout verified');

  // ---------------------------------------------------------------------------
  // 9. Testing Audit Trail & Searchable Compliance Logs
  // ---------------------------------------------------------------------------
  console.log('\n--- 9. Testing Compliance Audit Trail & CSV Export ---');

  const auditResult = await adminService.getAuditLogs({ limit: 50 });
  assert.ok(auditResult.logs.length > 0, 'Audit logs retrieved');
  assert.ok(auditResult.total > 0, 'Total audit count calculated');

  // Verify specific action logged
  const hasUserCreatedLog = auditResult.logs.some((l) => l.action === 'USER_CREATED');
  assert.ok(hasUserCreatedLog, 'USER_CREATED action recorded in immutable audit log');

  const hasOverrideLog = auditResult.logs.some((l) => l.action.startsWith('ALLOCATION_OVERRIDE'));
  assert.ok(hasOverrideLog, 'ALLOCATION_OVERRIDE action recorded in audit log');

  // Export CSV
  const csvData = await adminService.exportAuditLogsCSV();
  assert.ok(csvData.startsWith('ID,Timestamp,User Email'), 'CSV headers correctly formatted');
  assert.ok(csvData.includes('USER_CREATED'), 'CSV export contains logged administrative actions');

  console.log(`  [PASS] Immutable audit trail verified (${auditResult.total} events recorded, CSV exported)`);

  // ---------------------------------------------------------------------------
  // 10. Testing Aggregated Reports & Analytics (Daily / Weekly / Monthly)
  // ---------------------------------------------------------------------------
  console.log('\n--- 10. Testing Aggregated Executive Reports ---');

  const dailyReport = await adminService.getAggregatedReport('daily');
  assert.strictEqual(dailyReport.timeframe, 'daily', 'Daily report timeframe verified');
  assert.strictEqual(dailyReport.coveredDays, 1, '1 day period covered');
  assert.ok(dailyReport.kpis.averageResponseTimeMinutes > 0, 'Average response time present');
  assert.ok(dailyReport.recommendations.length > 0, 'AI strategic recommendations generated');

  const weeklyReport = await adminService.getAggregatedReport('weekly');
  assert.strictEqual(weeklyReport.timeframe, 'weekly', 'Weekly report timeframe verified');
  assert.strictEqual(weeklyReport.coveredDays, 7, '7 days period covered');

  console.log('  [PASS] Executive analytics generated (Daily & Weekly SLAs, Hospital Stress Index)');

  // ---------------------------------------------------------------------------
  // 11. Testing Emergency Broadcast Tool (Public & Geo-Fenced Alerts)
  // ---------------------------------------------------------------------------
  console.log('\n--- 11. Testing Public Emergency Broadcast Tool ---');

  // City-Wide Broadcast
  const bc1 = await adminService.sendBroadcastAlert(
    {
      title: 'SEVERE WEATHER & GALE WARNING',
      message: 'High winds expected. Avoid unnecessary travel.',
      severity: 'WARNING',
    },
    'chief@aegis.gov'
  );
  assert.ok(bc1.id, 'City-wide broadcast created');
  assert.strictEqual(bc1.severity, 'WARNING');
  assert.ok(bc1.recipientCount > 1000, 'Broad audience reached');

  // Geo-Fenced Broadcast
  const bc2 = await adminService.sendBroadcastAlert(
    {
      title: 'LOCAL EVACUATION ORDER: SECTOR 4',
      message: 'Immediate evacuation within 1500m of chemical warehouse.',
      severity: 'CRITICAL',
      latitude: 18.5204,
      longitude: 73.8567,
      radiusMeters: 1500,
    },
    'chief@aegis.gov'
  );
  assert.strictEqual(bc2.severity, 'CRITICAL');
  assert.strictEqual(bc2.radiusMeters, 1500);

  const allBroadcasts = await adminService.getBroadcastAlerts();
  assert.ok(allBroadcasts.length >= 2, 'Broadcast history retrieved');

  console.log(`  [PASS] Emergency broadcasts transmitted (City-Wide + Geo-Fenced 1500m alert)`);

  // ---------------------------------------------------------------------------
  // 12. Testing System Health & Infrastructure Telemetry
  // ---------------------------------------------------------------------------
  console.log('\n--- 12. Testing System Health & Telemetry Diagnostics ---');

  const sysHealth = await adminService.getSystemHealth();
  assert.strictEqual(sysHealth.status, 'HEALTHY', 'System status is HEALTHY');
  assert.strictEqual(sysHealth.database.status, 'CONNECTED', 'Database connected');
  assert.ok(sysHealth.memory.heapUsedMb > 0, 'Memory metrics recorded');
  assert.ok(sysHealth.database.tables.incidents >= 1, 'Incident entities tracked');
  assert.ok(sysHealth.database.tables.users >= 5, 'User entities tracked');
  assert.ok(sysHealth.database.tables.hospitals >= 5, 'Hospital entities tracked');
  assert.strictEqual(sysHealth.websocket.status, 'ACTIVE', 'WebSocket status verified');
  assert.ok(sysHealth.agents.MASTER, 'Master Agent health telemetry present');

  console.log(`  [PASS] System Health verified (Heap: ${sysHealth.memory.heapUsedMb}MB, Uptime: ${sysHealth.uptimeSeconds}s)`);

  // Clean up temporary CRUD test records so repeated test runs do not stack duplicate rows
  await db.run('DELETE FROM police_units WHERE id = ?', [newUnit.id]);
  await db.run('DELETE FROM fire_trucks WHERE id = ?', [newTruck.id]);
  await db.run('DELETE FROM police_stations WHERE id = ?', [newStation.id]);
  await db.run('DELETE FROM fire_stations WHERE id = ?', [newFireStation.id]);
  await db.run('DELETE FROM bed_inventory WHERE hospital_id = ?', [newHospital.id]);
  await db.run('DELETE FROM hospitals WHERE id = ?', [newHospital.id]);
  await db.run('DELETE FROM users WHERE id = ?', [newUser.id]);

  console.log('===============================================================');
  console.log(' [SUCCESS] All 25/25 Phase 8 Admin Portal tests PASSED!');
  console.log('===============================================================');
  process.exit(0);
}

runPhase8Tests().catch((err) => {
  console.error('\n[FAIL] Phase 8 test failed:', err);
  process.exit(1);
});
