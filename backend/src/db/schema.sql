-- ============================================================================
-- EMERGENCY RESPONSE SYSTEM - POSTGRESQL + POSTGIS PRODUCTION SCHEMA
-- ============================================================================

-- Enable PostGIS extension for high-performance spatial queries
CREATE EXTENSION IF NOT EXISTS "postgis";

-- Automatically synchronize PostGIS Point geometry whenever lat/lng columns change
CREATE OR REPLACE FUNCTION sync_geom_from_lat_lng()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.latitude IS NOT NULL AND NEW.longitude IS NOT NULL THEN
        NEW.geom := ST_SetSRID(ST_MakePoint(NEW.longitude::double precision, NEW.latitude::double precision), 4326);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_base_geom_from_lat_lng()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.base_latitude IS NOT NULL AND NEW.base_longitude IS NOT NULL THEN
        NEW.geom := ST_SetSRID(ST_MakePoint(NEW.base_longitude::double precision, NEW.base_latitude::double precision), 4326);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. ROLES TABLE (RBAC Definition)
CREATE TABLE IF NOT EXISTS roles (
    name VARCHAR(50) PRIMARY KEY,
    description TEXT NOT NULL,
    permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. USERS TABLE
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    role VARCHAR(50) NOT NULL REFERENCES roles(name) ON DELETE RESTRICT,
    organization_id VARCHAR(128),
    is_2fa_enabled BOOLEAN DEFAULT FALSE,
    two_factor_secret VARCHAR(255),
    failed_login_attempts INT DEFAULT 0,
    lockout_until TIMESTAMPTZ,
    is_active BOOLEAN DEFAULT TRUE,
    is_verified BOOLEAN DEFAULT FALSE,
    verification_status VARCHAR(20) DEFAULT 'PENDING',
    verified_at TIMESTAMPTZ,
    verified_by VARCHAR(255),
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- 3. HOSPITALS TABLE
CREATE TABLE IF NOT EXISTS hospitals (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name VARCHAR(200) NOT NULL,
    code VARCHAR(50) UNIQUE NOT NULL,
    address TEXT NOT NULL,
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(10, 7) NOT NULL,
    geom GEOMETRY(Point, 4326),
    contact_phone VARCHAR(30) NOT NULL,
    emergency_contact VARCHAR(30) NOT NULL,
    total_beds INT NOT NULL DEFAULT 0,
    available_beds INT NOT NULL DEFAULT 0,
    icu_total_beds INT NOT NULL DEFAULT 0,
    icu_available_beds INT NOT NULL DEFAULT 0,
    emergency_total_beds INT NOT NULL DEFAULT 0,
    emergency_available_beds INT NOT NULL DEFAULT 0,
    trauma_level SMALLINT NOT NULL DEFAULT 3,
    has_helipad BOOLEAN DEFAULT FALSE,
    has_burn_unit BOOLEAN DEFAULT FALSE,
    has_cath_lab BOOLEAN DEFAULT FALSE,
    total_ambulances INT NOT NULL DEFAULT 0,
    available_ambulances INT NOT NULL DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE,
    last_bed_update TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_hospitals_geom ON hospitals USING GIST(geom);
CREATE INDEX IF NOT EXISTS idx_hospitals_available_beds ON hospitals(available_beds);
DROP TRIGGER IF EXISTS trg_hospitals_geom ON hospitals;
CREATE TRIGGER trg_hospitals_geom BEFORE INSERT OR UPDATE ON hospitals FOR EACH ROW EXECUTE FUNCTION sync_geom_from_lat_lng();

-- 4. BED INVENTORY LOGS (Audit History of Bed Capacities)
CREATE TABLE IF NOT EXISTS bed_inventory (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    hospital_id VARCHAR(128) NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
    recorded_at TIMESTAMPTZ DEFAULT NOW(),
    general_total INT NOT NULL,
    general_available INT NOT NULL,
    icu_total INT NOT NULL,
    icu_available INT NOT NULL,
    emergency_total INT NOT NULL,
    emergency_available INT NOT NULL,
    occupancy_percentage DECIMAL(5, 2) NOT NULL,
    updated_by_user_id VARCHAR(128) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_bed_inventory_hospital ON bed_inventory(hospital_id, recorded_at DESC);

-- 5. POLICE STATIONS TABLE
CREATE TABLE IF NOT EXISTS police_stations (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name VARCHAR(200) NOT NULL,
    code VARCHAR(50) UNIQUE NOT NULL,
    division VARCHAR(100) NOT NULL,
    address TEXT NOT NULL,
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(10, 7) NOT NULL,
    geom GEOMETRY(Point, 4326),
    contact_phone VARCHAR(30) NOT NULL,
    total_units INT DEFAULT 0,
    available_units INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_police_stations_geom ON police_stations USING GIST(geom);
DROP TRIGGER IF EXISTS trg_police_stations_geom ON police_stations;
CREATE TRIGGER trg_police_stations_geom BEFORE INSERT OR UPDATE ON police_stations FOR EACH ROW EXECUTE FUNCTION sync_geom_from_lat_lng();

-- 6. FIRE STATIONS TABLE
CREATE TABLE IF NOT EXISTS fire_stations (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name VARCHAR(200) NOT NULL,
    code VARCHAR(50) UNIQUE NOT NULL,
    zone VARCHAR(100) NOT NULL,
    address TEXT NOT NULL,
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(10, 7) NOT NULL,
    geom GEOMETRY(Point, 4326),
    contact_phone VARCHAR(30) NOT NULL,
    total_trucks INT DEFAULT 0,
    available_trucks INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fire_stations_geom ON fire_stations USING GIST(geom);
DROP TRIGGER IF EXISTS trg_fire_stations_geom ON fire_stations;
CREATE TRIGGER trg_fire_stations_geom BEFORE INSERT OR UPDATE ON fire_stations FOR EACH ROW EXECUTE FUNCTION sync_geom_from_lat_lng();

-- 7. INCIDENTS TABLE
CREATE TABLE IF NOT EXISTS incidents (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    tracking_number VARCHAR(50) UNIQUE NOT NULL,
    type VARCHAR(50) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    severity SMALLINT NOT NULL CHECK (severity BETWEEN 1 AND 5),
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(10, 7) NOT NULL,
    geom GEOMETRY(Point, 4326),
    address TEXT,
    landmark TEXT,
    reporter_name VARCHAR(150),
    reporter_phone VARCHAR(30),
    reporter_ip VARCHAR(45),
    reporter_user_id VARCHAR(128) REFERENCES users(id) ON DELETE SET NULL,
    media_urls JSONB DEFAULT '[]'::jsonb,
    audio_url TEXT,
    status VARCHAR(30) NOT NULL DEFAULT 'REPORTED',
    confidence_score DECIMAL(5, 2) NOT NULL DEFAULT 50.0,
    is_duplicate BOOLEAN DEFAULT FALSE,
    duplicate_of_id VARCHAR(128) REFERENCES incidents(id) ON DELETE SET NULL,
    activated_agents JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_incidents_geom ON incidents USING GIST(geom);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON incidents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_dup_lookup ON incidents(type, status, created_at DESC);
DROP TRIGGER IF EXISTS trg_incidents_geom ON incidents;
CREATE TRIGGER trg_incidents_geom BEFORE INSERT OR UPDATE ON incidents FOR EACH ROW EXECUTE FUNCTION sync_geom_from_lat_lng();

-- 8. AMBULANCES TABLE
CREATE TABLE IF NOT EXISTS ambulances (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    call_sign VARCHAR(50) UNIQUE NOT NULL,
    hospital_id VARCHAR(128) NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
    vehicle_number VARCHAR(50) NOT NULL,
    type VARCHAR(40) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE',
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(10, 7) NOT NULL,
    geom GEOMETRY(Point, 4326),
    assigned_incident_id VARCHAR(128) REFERENCES incidents(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ambulances_geom ON ambulances USING GIST(geom);
CREATE INDEX IF NOT EXISTS idx_ambulances_status ON ambulances(status);
DROP TRIGGER IF EXISTS trg_ambulances_geom ON ambulances;
CREATE TRIGGER trg_ambulances_geom BEFORE INSERT OR UPDATE ON ambulances FOR EACH ROW EXECUTE FUNCTION sync_geom_from_lat_lng();

-- 9. POLICE UNITS TABLE
CREATE TABLE IF NOT EXISTS police_units (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    call_sign VARCHAR(50) UNIQUE NOT NULL,
    station_id VARCHAR(128) NOT NULL REFERENCES police_stations(id) ON DELETE CASCADE,
    vehicle_number VARCHAR(50) NOT NULL,
    type VARCHAR(40) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE',
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(10, 7) NOT NULL,
    geom GEOMETRY(Point, 4326),
    assigned_incident_id VARCHAR(128) REFERENCES incidents(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_police_units_geom ON police_units USING GIST(geom);
CREATE INDEX IF NOT EXISTS idx_police_units_status ON police_units(status);
DROP TRIGGER IF EXISTS trg_police_units_geom ON police_units;
CREATE TRIGGER trg_police_units_geom BEFORE INSERT OR UPDATE ON police_units FOR EACH ROW EXECUTE FUNCTION sync_geom_from_lat_lng();

-- 10. FIRE TRUCKS TABLE
CREATE TABLE IF NOT EXISTS fire_trucks (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    call_sign VARCHAR(50) UNIQUE NOT NULL,
    station_id VARCHAR(128) NOT NULL REFERENCES fire_stations(id) ON DELETE CASCADE,
    vehicle_number VARCHAR(50) NOT NULL,
    type VARCHAR(40) NOT NULL,
    water_capacity_liters INT DEFAULT 3000,
    foam_capacity_liters INT DEFAULT 500,
    ladder_height_meters INT DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE',
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(10, 7) NOT NULL,
    geom GEOMETRY(Point, 4326),
    assigned_incident_id VARCHAR(128) REFERENCES incidents(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fire_trucks_geom ON fire_trucks USING GIST(geom);
CREATE INDEX IF NOT EXISTS idx_fire_trucks_status ON fire_trucks(status);
DROP TRIGGER IF EXISTS trg_fire_trucks_geom ON fire_trucks;
CREATE TRIGGER trg_fire_trucks_geom BEFORE INSERT OR UPDATE ON fire_trucks FOR EACH ROW EXECUTE FUNCTION sync_geom_from_lat_lng();

-- 11. DISASTER TEAMS TABLE
CREATE TABLE IF NOT EXISTS disaster_teams (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    team_code VARCHAR(50) UNIQUE NOT NULL,
    team_type VARCHAR(50) NOT NULL,
    name VARCHAR(200) NOT NULL,
    headquarters TEXT NOT NULL,
    base_latitude DECIMAL(10, 7) NOT NULL,
    base_longitude DECIMAL(10, 7) NOT NULL,
    geom GEOMETRY(Point, 4326),
    member_count INT NOT NULL DEFAULT 15,
    leader_name VARCHAR(150) NOT NULL,
    contact_phone VARCHAR(30) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE',
    assigned_incident_id VARCHAR(128) REFERENCES incidents(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_disaster_teams_geom ON disaster_teams USING GIST(geom);
DROP TRIGGER IF EXISTS trg_disaster_teams_geom ON disaster_teams;
CREATE TRIGGER trg_disaster_teams_geom BEFORE INSERT OR UPDATE ON disaster_teams FOR EACH ROW EXECUTE FUNCTION sync_base_geom_from_lat_lng();

-- 11B. SHELTERS TABLE
CREATE TABLE IF NOT EXISTS shelters (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name VARCHAR(250) NOT NULL,
    code VARCHAR(50) UNIQUE NOT NULL,
    address TEXT NOT NULL,
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(10, 7) NOT NULL,
    geom GEOMETRY(Point, 4326),
    capacity INT NOT NULL DEFAULT 500,
    current_occupancy INT NOT NULL DEFAULT 0,
    available_capacity INT NOT NULL DEFAULT 500,
    facilities JSONB DEFAULT '[]'::jsonb,
    contact_phone VARCHAR(30) NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_shelters_geom ON shelters USING GIST(geom);
DROP TRIGGER IF EXISTS trg_shelters_geom ON shelters;
CREATE TRIGGER trg_shelters_geom BEFORE INSERT OR UPDATE ON shelters FOR EACH ROW EXECUTE FUNCTION sync_geom_from_lat_lng();

-- 11C. EVACUATION ZONES TABLE
CREATE TABLE IF NOT EXISTS evacuation_zones (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    incident_id VARCHAR(128) REFERENCES incidents(id) ON DELETE CASCADE,
    name VARCHAR(250) NOT NULL,
    radius_meters DECIMAL(8, 2) NOT NULL,
    center_latitude DECIMAL(10, 7) NOT NULL,
    center_longitude DECIMAL(10, 7) NOT NULL,
    risk_level VARCHAR(30) NOT NULL DEFAULT 'HIGH',
    designated_shelter_id VARCHAR(128) REFERENCES shelters(id) ON DELETE SET NULL,
    safe_route_description TEXT,
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 12. ALLOCATIONS TABLE
CREATE TABLE IF NOT EXISTS allocations (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    incident_id VARCHAR(128) NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
    resource_kind VARCHAR(40) NOT NULL,
    resource_id VARCHAR(128) NOT NULL,
    agent_role VARCHAR(30) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    dispatched_at TIMESTAMPTZ DEFAULT NOW(),
    arrived_at_scene_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    distance_km DECIMAL(6, 2) NOT NULL DEFAULT 0.0,
    estimated_arrival_minutes INT NOT NULL DEFAULT 0,
    route_geometry JSONB,
    destination_hospital_id VARCHAR(128) REFERENCES hospitals(id) ON DELETE SET NULL,
    notes TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_allocations_incident ON allocations(incident_id);
CREATE INDEX IF NOT EXISTS idx_allocations_resource ON allocations(resource_kind, resource_id);
CREATE INDEX IF NOT EXISTS idx_allocations_resource_active ON allocations(resource_id, status, dispatched_at DESC);

-- 13. AGENT LOGS TABLE (Explainable AI / Decision Traceability)
CREATE TABLE IF NOT EXISTS agent_logs (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    incident_id VARCHAR(128) REFERENCES incidents(id) ON DELETE SET NULL,
    agent_role VARCHAR(30) NOT NULL,
    event_type VARCHAR(80) NOT NULL,
    severity_level SMALLINT,
    summary TEXT NOT NULL,
    decision_reason TEXT NOT NULL,
    input_payload JSONB,
    output_payload JSONB,
    execution_duration_ms INT NOT NULL DEFAULT 0,
    conflict_resolved BOOLEAN DEFAULT FALSE,
    conflict_resolution_details TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_agent_logs_incident ON agent_logs(incident_id);
CREATE INDEX IF NOT EXISTS idx_agent_logs_agent ON agent_logs(agent_role, created_at DESC);

-- 14. AUDIT LOGS TABLE (Compliance and Security Monitoring)
CREATE TABLE IF NOT EXISTS audit_logs (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id VARCHAR(128) REFERENCES users(id) ON DELETE SET NULL,
    user_email VARCHAR(255),
    user_role VARCHAR(50),
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(80) NOT NULL,
    resource_id VARCHAR(128),
    ip_address VARCHAR(45),
    user_agent TEXT,
    previous_state JSONB,
    new_state JSONB,
    status VARCHAR(20) NOT NULL DEFAULT 'SUCCESS',
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);

-- 15. BROADCAST ALERTS TABLE (Emergency Public & Geo-Fenced Alerts)
CREATE TABLE IF NOT EXISTS broadcast_alerts (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    severity VARCHAR(20) NOT NULL DEFAULT 'WARNING',
    target_area VARCHAR(100),
    latitude DECIMAL(10, 7),
    longitude DECIMAL(10, 7),
    radius_meters INT,
    sent_by VARCHAR(255),
    recipient_count INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_broadcast_alerts_time ON broadcast_alerts(created_at DESC);

-- 16. REFRESH TOKENS TABLE (Secure Session Management & Token Rotation)
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id VARCHAR(128) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL,
    device_id VARCHAR(100),
    device_name VARCHAR(100),
    ip_address VARCHAR(45),
    user_agent TEXT,
    is_revoked BOOLEAN DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_hash ON refresh_tokens(token_hash);

-- 17. PASSWORD RESETS TABLE (Secure Password Recovery Flow)
CREATE TABLE IF NOT EXISTS password_resets (
    id VARCHAR(128) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id VARCHAR(128) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    is_used BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(token_hash);
