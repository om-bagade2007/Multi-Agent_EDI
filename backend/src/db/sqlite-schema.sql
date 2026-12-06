-- ============================================================================
-- EMERGENCY RESPONSE SYSTEM - SQLITE COMPATIBLE SCHEMA (Dev / Test)
-- ============================================================================

CREATE TABLE IF NOT EXISTS roles (
    name TEXT PRIMARY KEY,
    description TEXT NOT NULL,
    permissions TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    role TEXT NOT NULL REFERENCES roles(name),
    organization_id TEXT,
    is_2fa_enabled INTEGER DEFAULT 0,
    two_factor_secret TEXT,
    failed_login_attempts INTEGER DEFAULT 0,
    lockout_until TEXT,
    is_active INTEGER DEFAULT 1,
    is_verified INTEGER DEFAULT 0,
    verification_status TEXT DEFAULT 'PENDING',
    verified_at TEXT,
    verified_by TEXT,
    last_login_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS hospitals (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,
    address TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    contact_phone TEXT NOT NULL,
    emergency_contact TEXT NOT NULL,
    total_beds INTEGER NOT NULL DEFAULT 0,
    available_beds INTEGER NOT NULL DEFAULT 0,
    icu_total_beds INTEGER NOT NULL DEFAULT 0,
    icu_available_beds INTEGER NOT NULL DEFAULT 0,
    emergency_total_beds INTEGER NOT NULL DEFAULT 0,
    emergency_available_beds INTEGER NOT NULL DEFAULT 0,
    trauma_level INTEGER NOT NULL DEFAULT 3,
    has_helipad INTEGER DEFAULT 0,
    has_burn_unit INTEGER DEFAULT 0,
    has_cath_lab INTEGER DEFAULT 0,
    total_ambulances INTEGER NOT NULL DEFAULT 0,
    available_ambulances INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    last_bed_update TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS bed_inventory (
    id TEXT PRIMARY KEY,
    hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
    recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    general_total INTEGER NOT NULL,
    general_available INTEGER NOT NULL,
    icu_total INTEGER NOT NULL,
    icu_available INTEGER NOT NULL,
    emergency_total INTEGER NOT NULL,
    emergency_available INTEGER NOT NULL,
    occupancy_percentage REAL NOT NULL,
    updated_by_user_id TEXT REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS police_stations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,
    division TEXT NOT NULL,
    address TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    contact_phone TEXT NOT NULL,
    total_units INTEGER DEFAULT 0,
    available_units INTEGER DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS fire_stations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,
    zone TEXT NOT NULL,
    address TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    contact_phone TEXT NOT NULL,
    total_trucks INTEGER DEFAULT 0,
    available_trucks INTEGER DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS incidents (
    id TEXT PRIMARY KEY,
    tracking_number TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    severity INTEGER NOT NULL CHECK (severity BETWEEN 1 AND 5),
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    address TEXT,
    landmark TEXT,
    reporter_name TEXT,
    reporter_phone TEXT,
    reporter_ip TEXT,
    reporter_user_id TEXT REFERENCES users(id),
    media_urls TEXT,
    audio_url TEXT,
    status TEXT NOT NULL DEFAULT 'REPORTED',
    confidence_score REAL NOT NULL DEFAULT 50.0,
    is_duplicate INTEGER DEFAULT 0,
    duplicate_of_id TEXT REFERENCES incidents(id),
    activated_agents TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS ambulances (
    id TEXT PRIMARY KEY,
    call_sign TEXT UNIQUE NOT NULL,
    hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE CASCADE,
    vehicle_number TEXT NOT NULL,
    type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'AVAILABLE',
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    assigned_incident_id TEXT REFERENCES incidents(id),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS police_units (
    id TEXT PRIMARY KEY,
    call_sign TEXT UNIQUE NOT NULL,
    station_id TEXT NOT NULL REFERENCES police_stations(id) ON DELETE CASCADE,
    vehicle_number TEXT NOT NULL,
    type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'AVAILABLE',
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    assigned_incident_id TEXT REFERENCES incidents(id),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS fire_trucks (
    id TEXT PRIMARY KEY,
    call_sign TEXT UNIQUE NOT NULL,
    station_id TEXT NOT NULL REFERENCES fire_stations(id) ON DELETE CASCADE,
    vehicle_number TEXT NOT NULL,
    type TEXT NOT NULL,
    water_capacity_liters INTEGER DEFAULT 3000,
    foam_capacity_liters INTEGER DEFAULT 500,
    ladder_height_meters INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'AVAILABLE',
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    assigned_incident_id TEXT REFERENCES incidents(id),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS disaster_teams (
    id TEXT PRIMARY KEY,
    team_code TEXT UNIQUE NOT NULL,
    team_type TEXT NOT NULL,
    name TEXT NOT NULL,
    headquarters TEXT NOT NULL,
    base_latitude REAL NOT NULL,
    base_longitude REAL NOT NULL,
    member_count INTEGER NOT NULL DEFAULT 15,
    leader_name TEXT NOT NULL,
    contact_phone TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'AVAILABLE',
    assigned_incident_id TEXT REFERENCES incidents(id),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS shelters (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,
    address TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    capacity INTEGER NOT NULL DEFAULT 500,
    current_occupancy INTEGER NOT NULL DEFAULT 0,
    available_capacity INTEGER NOT NULL DEFAULT 500,
    facilities TEXT NOT NULL DEFAULT '[]',
    contact_phone TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS evacuation_zones (
    id TEXT PRIMARY KEY,
    incident_id TEXT REFERENCES incidents(id),
    name TEXT NOT NULL,
    radius_meters REAL NOT NULL,
    center_latitude REAL NOT NULL,
    center_longitude REAL NOT NULL,
    risk_level TEXT NOT NULL DEFAULT 'HIGH',
    designated_shelter_id TEXT REFERENCES shelters(id),
    safe_route_description TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS allocations (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
    resource_kind TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    agent_role TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    dispatched_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    arrived_at_scene_at TEXT,
    completed_at TEXT,
    distance_km REAL NOT NULL DEFAULT 0.0,
    estimated_arrival_minutes INTEGER NOT NULL DEFAULT 0,
    route_geometry TEXT,
    destination_hospital_id TEXT REFERENCES hospitals(id),
    notes TEXT,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS agent_logs (
    id TEXT PRIMARY KEY,
    incident_id TEXT REFERENCES incidents(id),
    agent_role TEXT NOT NULL,
    event_type TEXT NOT NULL,
    severity_level INTEGER,
    summary TEXT NOT NULL,
    decision_reason TEXT NOT NULL,
    input_payload TEXT,
    output_payload TEXT,
    execution_duration_ms INTEGER NOT NULL DEFAULT 0,
    conflict_resolved INTEGER DEFAULT 0,
    conflict_resolution_details TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id),
    user_email TEXT,
    user_role TEXT,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    ip_address TEXT,
    user_agent TEXT,
    previous_state TEXT,
    new_state TEXT,
    status TEXT NOT NULL DEFAULT 'SUCCESS',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS broadcast_alerts (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'WARNING',
    target_area TEXT,
    latitude REAL,
    longitude REAL,
    radius_meters REAL,
    sent_by TEXT,
    recipient_count INTEGER DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,
    device_id TEXT,
    device_name TEXT,
    ip_address TEXT,
    user_agent TEXT,
    is_revoked INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS password_resets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    is_used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_incidents_dup_lookup ON incidents(type, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_allocations_resource_active ON allocations(resource_id, status, dispatched_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_hash ON refresh_tokens(token_hash);




