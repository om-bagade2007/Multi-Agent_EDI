import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { db } from './index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function seedDatabase() {
  console.log(`[SEED] Starting ${db.getProvider().toUpperCase()} database initialization and seeding...`);

  // 1. Initialize schema
  await db.initializeSchema();

  // 2. Load seed data JSON
  const seedDataPath = path.resolve(__dirname, 'seedData.json');
  const rawData = fs.readFileSync(seedDataPath, 'utf8');
  const seedData = JSON.parse(rawData);

  const standardPasswordHash = bcrypt.hashSync('emergency123', 10);
  const masterAdminPasswordHash = bcrypt.hashSync('Admin@123', 10);

  await db.transaction(async (tx) => {
    // 3. Insert Roles
    console.log(`[SEED] Seeding ${seedData.roles.length} roles...`);
    for (const role of seedData.roles) {
      await tx.run(
        `INSERT INTO roles (name, description, permissions)
         VALUES (?, ?, ?)
         ON CONFLICT (name) DO UPDATE SET
           description = EXCLUDED.description,
           permissions = EXCLUDED.permissions,
           updated_at = CURRENT_TIMESTAMP`,
        [role.name, role.description, JSON.stringify(role.permissions)]
      );
    }

    // 4. Insert Users
    console.log(`[SEED] Seeding ${seedData.users.length} users...`);
    for (const user of seedData.users) {
      await tx.run(
        `INSERT INTO users (id, email, password_hash, full_name, phone, role, organization_id, is_2fa_enabled, is_active, is_verified, verification_status, verified_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           email = EXCLUDED.email,
           password_hash = EXCLUDED.password_hash,
           full_name = EXCLUDED.full_name,
           phone = EXCLUDED.phone,
           role = EXCLUDED.role,
           organization_id = EXCLUDED.organization_id,
           is_2fa_enabled = EXCLUDED.is_2fa_enabled,
           two_factor_secret = NULL,
           failed_login_attempts = 0,
           lockout_until = NULL,
           is_active = EXCLUDED.is_active,
           is_verified = EXCLUDED.is_verified,
           verification_status = EXCLUDED.verification_status,
           verified_by = EXCLUDED.verified_by,
           updated_at = CURRENT_TIMESTAMP`,
        [
          user.id,
          user.email,
          user.email === 'masteradmin@marco.gov' ? masterAdminPasswordHash : standardPasswordHash,
          user.fullName,
          user.phone,
          user.role,
          user.organizationId,
          db.bool(Boolean(user.is2FAEnabled)),
          db.bool(true),
          db.bool(true),
          'VERIFIED',
          'system-seed',
        ]
      );
    }

    // 5. Insert Hospitals
    console.log(`[SEED] Seeding ${seedData.hospitals.length} hospitals...`);
    for (const h of seedData.hospitals) {
      await tx.run(
        `INSERT INTO hospitals (
          id, name, code, address, latitude, longitude, contact_phone, emergency_contact,
          total_beds, available_beds, icu_total_beds, icu_available_beds,
          emergency_total_beds, emergency_available_beds, trauma_level,
          has_helipad, has_burn_unit, has_cath_lab, total_ambulances, available_ambulances, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          code = EXCLUDED.code,
          address = EXCLUDED.address,
          latitude = EXCLUDED.latitude,
          longitude = EXCLUDED.longitude,
          contact_phone = EXCLUDED.contact_phone,
          emergency_contact = EXCLUDED.emergency_contact,
          total_beds = EXCLUDED.total_beds,
          available_beds = EXCLUDED.available_beds,
          icu_total_beds = EXCLUDED.icu_total_beds,
          icu_available_beds = EXCLUDED.icu_available_beds,
          emergency_total_beds = EXCLUDED.emergency_total_beds,
          emergency_available_beds = EXCLUDED.emergency_available_beds,
          trauma_level = EXCLUDED.trauma_level,
          has_helipad = EXCLUDED.has_helipad,
          has_burn_unit = EXCLUDED.has_burn_unit,
          has_cath_lab = EXCLUDED.has_cath_lab,
          total_ambulances = EXCLUDED.total_ambulances,
          available_ambulances = EXCLUDED.available_ambulances,
          is_active = EXCLUDED.is_active,
          last_bed_update = CURRENT_TIMESTAMP`,
        [
          h.id,
          h.name,
          h.code,
          h.address,
          h.location.latitude,
          h.location.longitude,
          h.contactPhone,
          h.emergencyContact,
          h.totalBeds,
          h.availableBeds,
          h.icuTotalBeds,
          h.icuAvailableBeds,
          h.emergencyTotalBeds,
          h.emergencyAvailableBeds,
          h.traumaLevel,
          db.bool(Boolean(h.hasHelipad)),
          db.bool(Boolean(h.hasBurnUnit)),
          db.bool(Boolean(h.hasCathLab)),
          h.totalAmbulances,
          h.availableAmbulances,
          db.bool(Boolean(h.isActive)),
        ]
      );

      // Initial bed inventory snapshot
      const occupancy = Number((((h.totalBeds - h.availableBeds) / h.totalBeds) * 100).toFixed(1));
      await tx.run(
        `INSERT INTO bed_inventory (
          id, hospital_id, general_total, general_available, icu_total, icu_available,
          emergency_total, emergency_available, occupancy_percentage
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (id) DO NOTHING`,
        [
          `bed-inv-${h.id}-${Date.now()}`,
          h.id,
          h.totalBeds - h.icuTotalBeds - h.emergencyTotalBeds,
          h.availableBeds - h.icuAvailableBeds - h.emergencyAvailableBeds,
          h.icuTotalBeds,
          h.icuAvailableBeds,
          h.emergencyTotalBeds,
          h.emergencyAvailableBeds,
          occupancy,
        ]
      );
    }

    // 6. Insert Police Stations
    console.log(`[SEED] Seeding ${seedData.policeStations.length} police stations...`);
    for (const ps of seedData.policeStations) {
      await tx.run(
        `INSERT INTO police_stations (id, name, code, division, address, latitude, longitude, contact_phone, total_units, available_units)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           code = EXCLUDED.code,
           division = EXCLUDED.division,
           address = EXCLUDED.address,
           latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           contact_phone = EXCLUDED.contact_phone,
           total_units = EXCLUDED.total_units,
           available_units = EXCLUDED.available_units`,
        [
          ps.id,
          ps.name,
          ps.code,
          ps.division,
          ps.address,
          ps.location.latitude,
          ps.location.longitude,
          ps.contactPhone,
          ps.totalUnits,
          ps.availableUnits,
        ]
      );
    }

    // 7. Insert Fire Stations
    console.log(`[SEED] Seeding ${seedData.fireStations.length} fire stations...`);
    for (const fsStation of seedData.fireStations) {
      await tx.run(
        `INSERT INTO fire_stations (id, name, code, zone, address, latitude, longitude, contact_phone, total_trucks, available_trucks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           code = EXCLUDED.code,
           zone = EXCLUDED.zone,
           address = EXCLUDED.address,
           latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           contact_phone = EXCLUDED.contact_phone,
           total_trucks = EXCLUDED.total_trucks,
           available_trucks = EXCLUDED.available_trucks`,
        [
          fsStation.id,
          fsStation.name,
          fsStation.code,
          fsStation.zone,
          fsStation.address,
          fsStation.location.latitude,
          fsStation.location.longitude,
          fsStation.contactPhone,
          fsStation.totalTrucks,
          fsStation.availableTrucks,
        ]
      );
    }

    // 8. Insert Disaster Bases / Teams
    console.log(`[SEED] Seeding ${seedData.disasterBases.length} disaster bases...`);
    for (const dbBase of seedData.disasterBases) {
      await tx.run(
        `INSERT INTO disaster_teams (id, team_code, team_type, name, headquarters, base_latitude, base_longitude, member_count, leader_name, contact_phone, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           team_code = EXCLUDED.team_code,
           team_type = EXCLUDED.team_type,
           name = EXCLUDED.name,
           headquarters = EXCLUDED.headquarters,
           base_latitude = EXCLUDED.base_latitude,
           base_longitude = EXCLUDED.base_longitude,
           member_count = EXCLUDED.member_count,
           leader_name = EXCLUDED.leader_name,
           contact_phone = EXCLUDED.contact_phone,
           status = EXCLUDED.status,
           assigned_incident_id = NULL`,
        [
          dbBase.id,
          dbBase.teamCode,
          dbBase.teamType,
          dbBase.name,
          dbBase.headquarters,
          dbBase.baseLocation.latitude,
          dbBase.baseLocation.longitude,
          dbBase.memberCount,
          dbBase.leaderName,
          dbBase.contactPhone,
          dbBase.status,
        ]
      );
    }

    // 8B. Insert Emergency Shelters
    if (seedData.shelters && seedData.shelters.length > 0) {
      console.log(`[SEED] Seeding ${seedData.shelters.length} emergency shelters...`);
      for (const sh of seedData.shelters) {
        await tx.run(
          `INSERT INTO shelters (id, name, code, address, latitude, longitude, capacity, current_occupancy, available_capacity, facilities, contact_phone, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name,
             code = EXCLUDED.code,
             address = EXCLUDED.address,
             latitude = EXCLUDED.latitude,
             longitude = EXCLUDED.longitude,
             capacity = EXCLUDED.capacity,
             current_occupancy = EXCLUDED.current_occupancy,
             available_capacity = EXCLUDED.available_capacity,
             facilities = EXCLUDED.facilities,
             contact_phone = EXCLUDED.contact_phone,
             is_active = EXCLUDED.is_active`,
          [
            sh.id,
            sh.name,
            sh.code,
            sh.address,
            sh.location.latitude,
            sh.location.longitude,
            sh.capacity,
            sh.currentOccupancy || 0,
            sh.capacity - (sh.currentOccupancy || 0),
            JSON.stringify(sh.facilities || []),
            sh.contactPhone,
            db.bool(Boolean(sh.isActive)),
          ]
        );
      }
    }

    // 9. Reset stale allocations / active incidents before resetting fleets to AVAILABLE
    await tx.run(
      "UPDATE allocations SET status = 'COMPLETED', completed_at = CURRENT_TIMESTAMP WHERE status NOT IN ('COMPLETED', 'CANCELLED', 'FAILED')"
    );
    await tx.run(
      "UPDATE incidents SET status = 'RESOLVED', resolved_at = CURRENT_TIMESTAMP WHERE status NOT IN ('RESOLVED', 'REJECTED', 'DUPLICATE')"
    );

    // 10. Insert Initial Fleets
    console.log(
      `[SEED] Seeding fleet: ${seedData.initialFleets.ambulances.length} ambulances, ${seedData.initialFleets.policeUnits.length} police units, ${seedData.initialFleets.fireTrucks.length} fire trucks...`
    );
    for (const amb of seedData.initialFleets.ambulances) {
      await tx.run(
        `INSERT INTO ambulances (id, call_sign, hospital_id, vehicle_number, type, status, latitude, longitude)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           call_sign = EXCLUDED.call_sign,
           hospital_id = EXCLUDED.hospital_id,
           vehicle_number = EXCLUDED.vehicle_number,
           type = EXCLUDED.type,
           status = EXCLUDED.status,
           latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           assigned_incident_id = NULL`,
        [amb.id, amb.callSign, amb.hospitalId, amb.vehicleNumber, amb.type, amb.status, amb.location.latitude, amb.location.longitude]
      );
    }

    for (const pu of seedData.initialFleets.policeUnits) {
      await tx.run(
        `INSERT INTO police_units (id, call_sign, station_id, vehicle_number, type, status, latitude, longitude)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           call_sign = EXCLUDED.call_sign,
           station_id = EXCLUDED.station_id,
           vehicle_number = EXCLUDED.vehicle_number,
           type = EXCLUDED.type,
           status = EXCLUDED.status,
           latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           assigned_incident_id = NULL`,
        [pu.id, pu.callSign, pu.stationId, pu.vehicleNumber, pu.type, pu.status, pu.location.latitude, pu.location.longitude]
      );
    }

    for (const ft of seedData.initialFleets.fireTrucks) {
      await tx.run(
        `INSERT INTO fire_trucks (id, call_sign, station_id, vehicle_number, type, water_capacity_liters, foam_capacity_liters, ladder_height_meters, status, latitude, longitude)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           call_sign = EXCLUDED.call_sign,
           station_id = EXCLUDED.station_id,
           vehicle_number = EXCLUDED.vehicle_number,
           type = EXCLUDED.type,
           water_capacity_liters = EXCLUDED.water_capacity_liters,
           foam_capacity_liters = EXCLUDED.foam_capacity_liters,
           ladder_height_meters = EXCLUDED.ladder_height_meters,
           status = EXCLUDED.status,
           latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           assigned_incident_id = NULL`,
        [
          ft.id,
          ft.callSign,
          ft.stationId,
          ft.vehicleNumber,
          ft.type,
          ft.waterCapacityLiters,
          ft.foamCapacityLiters,
          ft.ladderHeightMeters,
          ft.status,
          ft.location.latitude,
          ft.location.longitude,
        ]
      );
    }

    // 10. Insert Initial Audit Log
    await tx.run(
      `INSERT INTO audit_logs (id, user_email, user_role, action, resource_type, resource_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        `audit-seed-${Date.now()}`,
        'system@aegis.gov',
        'ADMIN',
        'SYSTEM_INITIAL_SEED',
        'SYSTEM_DATABASE',
        'pune-pmc-pcmc-v1',
        'SUCCESS',
      ]
    );
  });

  console.log('[SEED] Database initialization & seeding completed successfully.');
}

/**
 * Safely upgrades pre-existing seeded facilities and parked fleet units from legacy
 * placeholder coordinates ("Aegis Metropolis") to verified Pune OSM coordinates,
 * and inserts any newly added canonical Pune facilities/units without altering
 * live incident history or admin-customized resources.
 */
export async function upgradeLegacySeedFacilitiesIfNeeded(): Promise<void> {
  const seedDataPath = path.resolve(__dirname, 'seedData.json');
  const seedData = JSON.parse(fs.readFileSync(seedDataPath, 'utf8'));

  // Run if legacy markers exist OR newly added Pune facilities (hosp-006..008, pol-005..006, fire-005) = 6 missing
  const existingExtras = await db.queryOne<{ cnt: number }>(
    `SELECT (
       (SELECT COUNT(*) FROM hospitals WHERE id IN ('hosp-006', 'hosp-007', 'hosp-008')) +
       (SELECT COUNT(*) FROM police_stations WHERE id IN ('pol-005', 'pol-006')) +
       (SELECT COUNT(*) FROM fire_stations WHERE id = 'fire-005')
     ) as cnt`
  );
  const legacyCoordRow = await db.queryOne<{ cnt: number }>(
    `SELECT (
       (SELECT COUNT(*) FROM hospitals WHERE id = 'hosp-001' AND (address LIKE '%Aegis Metropolis%' OR name LIKE 'Central General%')) +
       (SELECT COUNT(*) FROM disaster_teams WHERE id = 'disaster-001' AND (headquarters LIKE '%Aegis Metropolis%' OR ABS(base_latitude - 18.5714) < 0.002))
     ) as cnt`
  );

  const needsCoordUpgrade = Number(legacyCoordRow?.cnt || 0) > 0;
  const needsExtraFacilities = Number(existingExtras?.cnt || 0) < 6;

  if (!needsCoordUpgrade && !needsExtraFacilities) {
    return;
  }

  console.log('[SEED] Upgrading seeded facilities to verified Pune OSM coordinates...');

  await db.transaction(async (tx) => {
    for (const h of seedData.hospitals) {
      const existing = await tx.queryOne<{ id: string; name: string; address: string }>('SELECT id, name, address FROM hospitals WHERE id = ?', [h.id]);
      if (!existing) {
        await tx.run(
          `INSERT INTO hospitals (
            id, name, code, address, latitude, longitude, contact_phone, emergency_contact,
            total_beds, available_beds, icu_total_beds, icu_available_beds,
            emergency_total_beds, emergency_available_beds, trauma_level,
            has_helipad, has_burn_unit, has_cath_lab, total_ambulances, available_ambulances, is_active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (id) DO NOTHING`,
          [
            h.id, h.name, h.code, h.address, h.location.latitude, h.location.longitude,
            h.contactPhone, h.emergencyContact, h.totalBeds, h.availableBeds,
            h.icuTotalBeds, h.icuAvailableBeds, h.emergencyTotalBeds, h.emergencyAvailableBeds,
            h.traumaLevel, db.bool(Boolean(h.hasHelipad)), db.bool(Boolean(h.hasBurnUnit)),
            db.bool(Boolean(h.hasCathLab)), h.totalAmbulances, h.availableAmbulances, db.bool(Boolean(h.isActive)),
          ]
        );
      } else if (needsCoordUpgrade && (existing.address?.includes('Aegis Metropolis') || existing.name?.includes('Central General') || existing.name?.includes('St. Jude') || existing.name?.includes('Westside Memorial') || existing.name?.includes('South Bay') || existing.name?.includes('Metro East'))) {
        await tx.run(
          `UPDATE hospitals SET name = ?, address = ?, latitude = ?, longitude = ?, contact_phone = ?, emergency_contact = ?, trauma_level = ?, has_helipad = ?, has_burn_unit = ?, has_cath_lab = ? WHERE id = ?`,
          [
            h.name, h.address, h.location.latitude, h.location.longitude,
            h.contactPhone, h.emergencyContact, h.traumaLevel,
            db.bool(Boolean(h.hasHelipad)), db.bool(Boolean(h.hasBurnUnit)), db.bool(Boolean(h.hasCathLab)), h.id,
          ]
        );
      }
    }

    for (const ps of seedData.policeStations) {
      const existing = await tx.queryOne<{ id: string; address: string }>('SELECT id, address FROM police_stations WHERE id = ?', [ps.id]);
      if (!existing) {
        await tx.run(
          `INSERT INTO police_stations (id, name, code, division, address, latitude, longitude, contact_phone, total_units, available_units)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
          [ps.id, ps.name, ps.code, ps.division, ps.address, ps.location.latitude, ps.location.longitude, ps.contactPhone, ps.totalUnits, ps.availableUnits]
        );
      } else if (needsCoordUpgrade && existing.address?.includes('Aegis Metropolis')) {
        await tx.run(
          `UPDATE police_stations SET name = ?, address = ?, latitude = ?, longitude = ? WHERE id = ?`,
          [ps.name, ps.address, ps.location.latitude, ps.location.longitude, ps.id]
        );
      }
    }

    for (const fsStation of seedData.fireStations) {
      const existing = await tx.queryOne<{ id: string; address: string }>('SELECT id, address FROM fire_stations WHERE id = ?', [fsStation.id]);
      if (!existing) {
        await tx.run(
          `INSERT INTO fire_stations (id, name, code, zone, address, latitude, longitude, contact_phone, total_trucks, available_trucks)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
          [fsStation.id, fsStation.name, fsStation.code, fsStation.zone, fsStation.address, fsStation.location.latitude, fsStation.location.longitude, fsStation.contactPhone, fsStation.totalTrucks, fsStation.availableTrucks]
        );
      } else if (needsCoordUpgrade && existing.address?.includes('Aegis Metropolis')) {
        await tx.run(
          `UPDATE fire_stations SET name = ?, address = ?, latitude = ?, longitude = ? WHERE id = ?`,
          [fsStation.name, fsStation.address, fsStation.location.latitude, fsStation.location.longitude, fsStation.id]
        );
      }
    }

    for (const dbBase of seedData.disasterBases) {
      const existing = await tx.queryOne<{ id: string; headquarters: string; base_latitude: number }>('SELECT id, headquarters, base_latitude FROM disaster_teams WHERE id = ?', [dbBase.id]);
      if (!existing) {
        await tx.run(
          `INSERT INTO disaster_teams (id, team_code, team_type, name, headquarters, base_latitude, base_longitude, member_count, leader_name, contact_phone, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
          [dbBase.id, dbBase.teamCode, dbBase.teamType, dbBase.name, dbBase.headquarters, dbBase.baseLocation.latitude, dbBase.baseLocation.longitude, dbBase.memberCount, dbBase.leaderName, dbBase.contactPhone, dbBase.status]
        );
      } else if (needsCoordUpgrade && (existing.headquarters?.includes('Aegis Metropolis') || (dbBase.id === 'disaster-001' && Math.abs(existing.base_latitude - 18.5714) < 0.002))) {
        await tx.run(
          `UPDATE disaster_teams SET name = ?, headquarters = ?, base_latitude = ?, base_longitude = ? WHERE id = ?`,
          [dbBase.name, dbBase.headquarters, dbBase.baseLocation.latitude, dbBase.baseLocation.longitude, dbBase.id]
        );
      }
    }

    for (const sh of seedData.shelters || []) {
      const existing = await tx.queryOne<{ id: string; address: string }>('SELECT id, address FROM shelters WHERE id = ?', [sh.id]);
      if (!existing) {
        await tx.run(
          `INSERT INTO shelters (id, name, code, address, latitude, longitude, capacity, current_occupancy, available_capacity, facilities, contact_phone, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
          [sh.id, sh.name, sh.code, sh.address, sh.location.latitude, sh.location.longitude, sh.capacity, sh.currentOccupancy || 0, sh.capacity - (sh.currentOccupancy || 0), JSON.stringify(sh.facilities || []), sh.contactPhone, db.bool(Boolean(sh.isActive))]
        );
      } else if (needsCoordUpgrade && existing.address?.includes('Aegis Metropolis')) {
        await tx.run(
          `UPDATE shelters SET name = ?, address = ?, latitude = ?, longitude = ? WHERE id = ?`,
          [sh.name, sh.address, sh.location.latitude, sh.location.longitude, sh.id]
        );
      }
    }

    for (const amb of seedData.initialFleets.ambulances) {
      const existing = await tx.queryOne<{ id: string; status: string }>('SELECT id, status FROM ambulances WHERE id = ?', [amb.id]);
      if (!existing) {
        await tx.run(
          `INSERT INTO ambulances (id, call_sign, hospital_id, vehicle_number, type, status, latitude, longitude)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
          [amb.id, amb.callSign, amb.hospitalId, amb.vehicleNumber, amb.type, amb.status, amb.location.latitude, amb.location.longitude]
        );
      } else if (needsCoordUpgrade && existing.status === 'AVAILABLE') {
        await tx.run(`UPDATE ambulances SET latitude = ?, longitude = ? WHERE id = ?`, [amb.location.latitude, amb.location.longitude, amb.id]);
      }
    }

    for (const pu of seedData.initialFleets.policeUnits) {
      const existing = await tx.queryOne<{ id: string; status: string }>('SELECT id, status FROM police_units WHERE id = ?', [pu.id]);
      if (!existing) {
        await tx.run(
          `INSERT INTO police_units (id, call_sign, station_id, vehicle_number, type, status, latitude, longitude)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
          [pu.id, pu.callSign, pu.stationId, pu.vehicleNumber, pu.type, pu.status, pu.location.latitude, pu.location.longitude]
        );
      } else if (needsCoordUpgrade && existing.status === 'AVAILABLE') {
        await tx.run(`UPDATE police_units SET latitude = ?, longitude = ? WHERE id = ?`, [pu.location.latitude, pu.location.longitude, pu.id]);
      }
    }

    for (const ft of seedData.initialFleets.fireTrucks) {
      const existing = await tx.queryOne<{ id: string; status: string }>('SELECT id, status FROM fire_trucks WHERE id = ?', [ft.id]);
      if (!existing) {
        await tx.run(
          `INSERT INTO fire_trucks (id, call_sign, station_id, vehicle_number, type, water_capacity_liters, foam_capacity_liters, ladder_height_meters, status, latitude, longitude)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
          [ft.id, ft.callSign, ft.stationId, ft.vehicleNumber, ft.type, ft.waterCapacityLiters, ft.foamCapacityLiters, ft.ladderHeightMeters, ft.status, ft.location.latitude, ft.location.longitude]
        );
      } else if (needsCoordUpgrade && existing.status === 'AVAILABLE') {
        await tx.run(`UPDATE fire_trucks SET latitude = ?, longitude = ? WHERE id = ?`, [ft.location.latitude, ft.location.longitude, ft.id]);
      }
    }
  });

  console.log('[SEED] Legacy seeded facilities upgraded to Pune OSM coordinates.');
}

// Execute if run directly
if (process.argv[1] && (process.argv[1].endsWith('seed.ts') || process.argv[1].endsWith('seed.js'))) {
  seedDatabase()
    .then(() => db.close())
    .catch((err) => {
      console.error('[SEED] Seed failed:', err);
      process.exit(1);
    });
}
