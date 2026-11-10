import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { db } from './index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function seedDatabase() {
  console.log('[SEED] Starting database initialization and seeding...');

  // 1. Initialize schema
  db.initializeSchema();

  // 2. Load seed data JSON
  const seedDataPath = path.resolve(__dirname, 'seedData.json');
  const rawData = fs.readFileSync(seedDataPath, 'utf8');
  const seedData = JSON.parse(rawData);

  // 3. Insert Roles
  console.log(`[SEED] Seeding ${seedData.roles.length} roles...`);
  for (const role of seedData.roles) {
    db.run(
      `INSERT OR REPLACE INTO roles (name, description, permissions) VALUES (?, ?, ?)`,
      [role.name, role.description, JSON.stringify(role.permissions)]
    );
  }

  // 4. Insert Users
  console.log(`[SEED] Seeding ${seedData.users.length} users...`);
  const standardPasswordHash = bcrypt.hashSync('emergency123', 10);
  for (const user of seedData.users) {
    const passwordHash = standardPasswordHash;
    db.run(
      `INSERT OR REPLACE INTO users (id, email, password_hash, full_name, phone, role, organization_id, is_2fa_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.id,
        user.email,
        passwordHash,
        user.fullName,
        user.phone,
        user.role,
        user.organizationId,
        user.is2FAEnabled ? 1 : 0,
      ]
    );
  }

  // 5. Insert Hospitals
  console.log(`[SEED] Seeding ${seedData.hospitals.length} hospitals...`);
  for (const h of seedData.hospitals) {
    db.run(
      `INSERT OR REPLACE INTO hospitals (
        id, name, code, address, latitude, longitude, contact_phone, emergency_contact,
        total_beds, available_beds, icu_total_beds, icu_available_beds,
        emergency_total_beds, emergency_available_beds, trauma_level,
        has_helipad, has_burn_unit, has_cath_lab, total_ambulances, available_ambulances, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        h.hasHelipad ? 1 : 0,
        h.hasBurnUnit ? 1 : 0,
        h.hasCathLab ? 1 : 0,
        h.totalAmbulances,
        h.availableAmbulances,
        h.isActive ? 1 : 0,
      ]
    );

    // Initial bed inventory snapshot
    const occupancy = Number((((h.totalBeds - h.availableBeds) / h.totalBeds) * 100).toFixed(1));
    db.run(
      `INSERT INTO bed_inventory (
        id, hospital_id, general_total, general_available, icu_total, icu_available,
        emergency_total, emergency_available, occupancy_percentage
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    db.run(
      `INSERT OR REPLACE INTO police_stations (id, name, code, division, address, latitude, longitude, contact_phone, total_units, available_units)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
  for (const fs of seedData.fireStations) {
    db.run(
      `INSERT OR REPLACE INTO fire_stations (id, name, code, zone, address, latitude, longitude, contact_phone, total_trucks, available_trucks)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        fs.id,
        fs.name,
        fs.code,
        fs.zone,
        fs.address,
        fs.location.latitude,
        fs.location.longitude,
        fs.contactPhone,
        fs.totalTrucks,
        fs.availableTrucks,
      ]
    );
  }

  // 8. Insert Disaster Bases / Teams
  console.log(`[SEED] Seeding ${seedData.disasterBases.length} disaster bases...`);
  for (const dbBase of seedData.disasterBases) {
    db.run(
      `INSERT OR REPLACE INTO disaster_teams (id, team_code, team_type, name, headquarters, base_latitude, base_longitude, member_count, leader_name, contact_phone, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      db.run(
        `INSERT OR REPLACE INTO shelters (id, name, code, address, latitude, longitude, capacity, current_occupancy, available_capacity, facilities, contact_phone, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
          sh.isActive ? 1 : 0,
        ]
      );
    }
  }

  // 9. Insert Initial Fleets
  console.log(`[SEED] Seeding fleet: ${seedData.initialFleets.ambulances.length} ambulances, ${seedData.initialFleets.policeUnits.length} police units, ${seedData.initialFleets.fireTrucks.length} fire trucks...`);
  for (const amb of seedData.initialFleets.ambulances) {
    db.run(
      `INSERT OR REPLACE INTO ambulances (id, call_sign, hospital_id, vehicle_number, type, status, latitude, longitude)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [amb.id, amb.callSign, amb.hospitalId, amb.vehicleNumber, amb.type, amb.status, amb.location.latitude, amb.location.longitude]
    );
  }

  for (const pu of seedData.initialFleets.policeUnits) {
    db.run(
      `INSERT OR REPLACE INTO police_units (id, call_sign, station_id, vehicle_number, type, status, latitude, longitude)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [pu.id, pu.callSign, pu.stationId, pu.vehicleNumber, pu.type, pu.status, pu.location.latitude, pu.location.longitude]
    );
  }

  for (const ft of seedData.initialFleets.fireTrucks) {
    db.run(
      `INSERT OR REPLACE INTO fire_trucks (id, call_sign, station_id, vehicle_number, type, water_capacity_liters, foam_capacity_liters, ladder_height_meters, status, latitude, longitude)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
  db.run(
    `INSERT INTO audit_logs (id, user_email, user_role, action, resource_type, resource_id, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      `audit-seed-${Date.now()}`,
      'system@aegis.gov',
      'ADMIN',
      'SYSTEM_INITIAL_SEED',
      'SYSTEM_DATABASE',
      'aegis-metropolis-v1',
      'SUCCESS',
    ]
  );

  console.log('[SEED] Database initialization & seeding completed successfully.');
}

// Execute if run directly
if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  seedDatabase().catch((err) => {
    console.error('[SEED] Seed failed:', err);
    process.exit(1);
  });
}

