import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { db, translateSqlForPostgres } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { hospitalService } from './services/hospitalService.js';
import { dispatchService } from './services/dispatchService.js';
import { disasterService } from './services/disasterService.js';
import { eventBus } from './services/eventBus.js';
import {
  AgentEventType,
  isCoordinateInCoverageArea,
  PMC_PCMC_BOUNDARY_POLYGON,
} from '@emergency/shared';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runCloudReadinessTests() {
  console.log('===============================================================');
  console.log('   MULTI-AGENT EMERGENCY RESPONSE - CLOUD & CONCURRENCY SUITE  ');
  console.log('===============================================================');

  // 1. SQL Placeholder Translator (SQLite ? -> PostgreSQL $1, $2, ...)
  console.log('\n--- 1. Testing PostgreSQL Parameter Placeholder Translator ---');
  const translated = translateSqlForPostgres(
    "SELECT * FROM incidents WHERE status = ? AND description != '?' AND title != 'it''s ? fine' -- ignore ?\n/* block ? */ AND severity >= ?"
  );
  assert.strictEqual(
    translated,
    "SELECT * FROM incidents WHERE status = $1 AND description != '?' AND title != 'it''s ? fine' -- ignore ?\n/* block ? */ AND severity >= $2"
  );
  console.log('  [PASS] Placeholder translator preserves string literals and SQL comments');

  // 2. Schema Compatibility Verification
  console.log('\n--- 2. Verifying PostgreSQL + PostGIS Production Schema ---');
  const schemaPath = path.resolve(__dirname, 'db', 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  assert.ok(schemaSql.includes('CREATE EXTENSION IF NOT EXISTS "postgis";'), 'PostGIS extension enabled');
  assert.ok(!/\bUUID\b/i.test(schemaSql.replace(/uuid_generate_v4/gi, '')), 'No strict UUID column types blocking string IDs');
  assert.ok(schemaSql.includes('trg_incidents_geom'), 'PostGIS geometry sync trigger defined for incidents');
  assert.ok(schemaSql.includes('media_urls JSONB'), 'incidents.media_urls uses JSONB');
  assert.ok(schemaSql.includes('activated_agents JSONB'), 'incidents.activated_agents uses JSONB');
  console.log('  [PASS] Production schema.sql verified compatible with runtime IDs, JSONB, and PostGIS triggers');

  // 3. PMC + PCMC Twin-City Coverage Boundary
  console.log('\n--- 3. Testing PMC + PCMC Twin-City Coverage Boundary ---');
  assert.ok(PMC_PCMC_BOUNDARY_POLYGON.length >= 8, 'PMC + PCMC boundary polygon has >= 8 vertices');

  const insidePoints = [
    { name: 'Shivajinagar (PMC Core)', lat: 18.5312, lng: 73.8445 },
    { name: 'Viman Nagar (PMC East)', lat: 18.5679, lng: 73.9143 },
    { name: 'Katraj (PMC South)', lat: 18.4556, lng: 73.8564 },
    { name: 'Kothrud (PMC West)', lat: 18.5074, lng: 73.8077 },
    { name: 'Pimpri Central (PCMC)', lat: 18.6298, lng: 73.7997 },
    { name: 'Nigdi / Akurdi (PCMC NW)', lat: 18.6532, lng: 73.7712 },
    { name: 'Bhosari (PCMC North)', lat: 18.6345, lng: 73.8476 },
    { name: 'Wakad / Hinjawadi (PCMC West)', lat: 18.5985, lng: 73.7582 },
    { name: 'Katraj South / Ambegaon (PMC South)', lat: 18.42, lng: 73.855 },
  ];

  for (const pt of insidePoints) {
    assert.strictEqual(
      isCoordinateInCoverageArea(pt.lat, pt.lng, { mode: 'PMC_PCMC' }),
      true,
      `Expected ${pt.name} to be inside PMC+PCMC boundary`
    );
  }

  const outsidePoints = [
    { name: 'Lonavala', lat: 18.7546, lng: 73.4062 },
    { name: 'Mumbai', lat: 19.076, lng: 72.8777 },
    { name: 'Remote Out-of-Bounds', lat: 19.9999, lng: 75.9999 },
  ];

  for (const pt of outsidePoints) {
    assert.strictEqual(
      isCoordinateInCoverageArea(pt.lat, pt.lng, { mode: 'PMC_PCMC' }),
      false,
      `Expected ${pt.name} to be outside PMC+PCMC boundary`
    );
  }
  console.log(`  [PASS] Verified ${insidePoints.length} PMC+PCMC coordinates inside and ${outsidePoints.length} remote points outside`);

  // 4. Seed & Dispatch Concurrency Tests
  console.log('\n--- 4. Testing ACID Transactions & Dispatch Concurrency ---');
  await seedDatabase();

  // A. Concurrent claims on the exact same ambulance
  const ambulances = await hospitalService.getAllAmbulances();
  const targetAmb = ambulances.find((a) => a.status === 'AVAILABLE')!;
  assert.ok(targetAmb, 'At least one AVAILABLE ambulance exists');
  const ambClaims = await Promise.all(
    Array.from({ length: 5 }, (_, idx) => hospitalService.assignAmbulance(targetAmb.id, `inc-race-${idx}`))
  );
  assert.strictEqual(ambClaims.filter(Boolean).length, 1, 'Only 1 concurrent request may claim a single ambulance');
  console.log(`  [PASS] Ambulance race test: 1/5 concurrent claims succeeded for ${targetAmb.callSign}`);

  // B. Concurrent claims on the exact same police unit & fire truck
  const policeUnits = await dispatchService.getAllPoliceUnits();
  const fireTrucks = await dispatchService.getAllFireTrucks();
  const targetPolice = policeUnits.find((p) => p.status === 'AVAILABLE')!;
  const targetFire = fireTrucks.find((f) => f.status === 'AVAILABLE')!;
  assert.ok(targetPolice && targetFire, 'Available police unit and fire truck exist');
  const polClaims = await Promise.all(
    Array.from({ length: 4 }, (_, idx) => dispatchService.assignPoliceUnit(targetPolice.id, `inc-race-${idx}`))
  );
  const fireClaims = await Promise.all(
    Array.from({ length: 4 }, (_, idx) => dispatchService.assignFireTruck(targetFire.id, `inc-race-${idx}`))
  );
  assert.strictEqual(polClaims.filter(Boolean).length, 1, 'Only 1 concurrent request may claim a single police unit');
  assert.strictEqual(fireClaims.filter(Boolean).length, 1, 'Only 1 concurrent request may claim a single fire truck');
  console.log(`  [PASS] Police (${targetPolice.callSign}) & fire (${targetFire.callSign}) race tests passed (zero double-booking)`);

  // C. Concurrent bed reservation down to 0 without negative underflow
  await db.run('UPDATE hospitals SET available_beds = 2 WHERE id = ?', ['hosp-001']);
  const bedClaims = await Promise.all(
    Array.from({ length: 6 }, () => hospitalService.reserveBed('hosp-001', true))
  );
  const hospCheck = await hospitalService.getHospitalById('hosp-001');
  assert.strictEqual(bedClaims.filter(Boolean).length, 2, 'Exactly 2 reservations succeed when 2 beds remain');
  assert.strictEqual(hospCheck?.availableBeds, 0, 'Hospital available_beds floors cleanly at 0 without underflow');
  console.log('  [PASS] Bed reservation concurrency test: 2/6 succeeded, 0 remaining, zero underflow');

  // D. Re-seed and test parallel HospitalAgent RESOURCE_REQUEST dispatches (different ambulances assigned)
  await seedDatabase();
  const allocatedAmbIds: string[] = [];
  const collector = (env: any) => {
    if (env.sender === 'HOSPITAL' && env.payload?.allocation?.resourceId) {
      allocatedAmbIds.push(env.payload.allocation.resourceId);
    }
  };
  eventBus.subscribe(AgentEventType.RESOURCE_ALLOCATED, collector);

  await Promise.all(
    [0, 1, 2].map((i) =>
      eventBus.publish({
        messageId: `msg-conc-${Date.now()}-${i}`,
        correlationId: `inc-conc-${i}`,
        timestamp: new Date().toISOString(),
        sender: 'MASTER',
        recipient: 'HOSPITAL',
        eventType: AgentEventType.RESOURCE_REQUEST,
        priority: 4,
        payload: {
          incidentId: `inc-conc-${i}`,
          incidentType: 'MEDICAL_EMERGENCY',
          severity: 4,
          targetAgent: 'HOSPITAL',
          location: { latitude: 18.5312, longitude: 73.8445 },
          requiredResources: { kind: 'AMBULANCE', count: 1 },
        },
      })
    )
  );
  for (let i = 0; i < 40 && allocatedAmbIds.length < 3; i++) {
    await new Promise((r) => setTimeout(r, 100));
  }
  eventBus.unsubscribe(AgentEventType.RESOURCE_ALLOCATED, collector);

  const uniqueAmbIds = new Set(allocatedAmbIds);
  assert.strictEqual(allocatedAmbIds.length, 3, 'All 3 concurrent medical requests received an ambulance');
  assert.strictEqual(uniqueAmbIds.size, 3, 'All 3 concurrent dispatches claimed DISTINCT ambulances');
  console.log(`  [PASS] Concurrent HospitalAgent dispatch assigned 3 distinct units: [${Array.from(uniqueAmbIds).join(', ')}]`);

  // E. Concurrent shelter capacity updates
  const shelters = await disasterService.getAllShelters();
  const targetSh = shelters.find((s) => s.id === 'shelter-001') || shelters[0];
  const beforeOccupancy = targetSh.currentOccupancy;
  await Promise.all(
    Array.from({ length: 4 }, (_, i) => disasterService.allocateShelterCapacity(targetSh.id, `inc-sh-${i}`, 25))
  );
  const updatedShelters = await disasterService.getAllShelters();
  const targetShelter = updatedShelters.find((s) => s.id === targetSh.id)!;
  assert.strictEqual(
    targetShelter.currentOccupancy,
    beforeOccupancy + 100,
    '4 concurrent shelter allocations of 25 summed atomically to +100'
  );
  console.log(`  [PASS] Concurrent shelter capacity allocations serialized accurately (${beforeOccupancy} -> ${targetShelter.currentOccupancy})`);

  // 5. EventBus Mode Check
  console.log('\n--- 5. Checking EventBus & DB Provider Health ---');
  assert.ok(await db.healthCheck(), 'Database healthCheck passed');
  assert.strictEqual(eventBus.isReady(), true, 'EventBus reports ready');
  console.log(`  [PASS] Provider=${db.getProvider()}, EventBus=${eventBus.getMode()}, Ready=${eventBus.isReady()}`);

  console.log('===============================================================');
  console.log(' [SUCCESS] All Cloud-Readiness & Dispatch Concurrency tests PASSED!');
  console.log('===============================================================');
}

runCloudReadinessTests()
  .then(async () => {
    await eventBus.close();
    await db.close();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('[TEST ERROR]:', err);
    await eventBus.close().catch(() => undefined);
    await db.close().catch(() => undefined);
    process.exit(1);
  });
