# MARCO – Multi-Agent Response & Crisis Operations (Pune PMC + PCMC)

> **An autonomous multi-agent emergency response platform for real-time citizen triage, multi-agency responder dispatch, live geospatial tracking, hospital bed orchestration, civil defense coordination, and adaptive System/Light/Dark theming.**

---

## 1. Monorepo Directory Structure

```text
Multi-Agent_EDI/
├── admin/                      # Operations Command Center Web Portal (Vite + React)
│   ├── src/
│   │   ├── components/         # Administrative command tabs, 2FA login & inspector modals
│   │   ├── services/           # Authenticated REST & WebSocket API clients
│   │   └── App.tsx             # Root command center dashboard
│   ├── vercel.json             # Vercel monorepo build & SPA routing config
│   └── vite.config.ts          # Configured for Port 3001
│
├── agents/                     # 5 Autonomous Emergency Coordination Agents
│   └── src/
│       ├── base/               # Shared BaseAgent lifecycle & bus subscriptions
│       ├── coordination/       # Agent cluster manager & inter-agent orchestration
│       ├── disaster/           # Civil Defense, Evacuation & NDRF/SDRF Battalion Agent
│       ├── fire/               # Apparatus matching & Fire Response Agent
│       ├── hospital/           # ICU/Bed Telemetry & Ambulance Triage Agent
│       ├── master/             # Ingestion, Confidence Scoring & Conflict Resolution
│       └── police/             # Sector coverage, Rapid Response & Cordon Agent
│
├── backend/                    # Core REST API & Realtime Gateway (Express + TypeScript)
│   └── src/
│       ├── config/             # Environment, port, Pune coverage & security configs
│       ├── db/                 # Dual PostgreSQL/SQLite connector, schema.sql, seed & migration
│       ├── middleware/         # Auth, RBAC, Rate Limiting, CSRF, SSRF, Zod validation
│       ├── scripts/            # Repository secret scanner & utility scripts
│       ├── services/           # Dispatch, Incident lifecycle, OSRM/ORS Routing, Traffic Signals, EventBus & uploads
│       ├── test-phase1..10.ts  # 10-phase automated verification suites
│       ├── test-cloud-readiness.ts # PostgreSQL SQL translator, PMC+PCMC & concurrency tests
│       └── server.ts           # HTTP server, Socket.IO gateway & security middleware mounts
│
├── docs/                       # System Documentation & Reference Materials
│   ├── ARCHITECTURE.md         # Multi-agent architecture specification
│   ├── FINAL_PROJECT_REPORT.md # Comprehensive engineering & deployment final report
│   ├── SECURITY_AUDIT_REPORT.md# OWASP Top 10 web & mobile security audit
│   ├── SECURITY_CHECKLIST.md   # Production deployment checklist & rotation playbook
│   └── design-mockups/         # UI prototype reference screens & mockups
│
├── flutter_mobile/             # Citizen-Only Flutter Mobile App (Login, SOS, Complaint Tracking)
│   ├── lib/                    # Citizen login, sample templates, SOS form & Server settings
│   ├── test/                   # Flutter API client & widget tests
│   ├── android/                # Flutter Android host project
│   └── ios/                    # Flutter iOS host project
│
├── frontend/                   # Citizen Emergency Web Portal (Vite + React + Leaflet/OSM)
│   ├── src/
│   │   ├── components/         # Live Simulation Map, SOS Form, Bed Tracker, CAD HUD
│   │   ├── config.ts           # API/WS URLs & OpenStreetMap tile configuration
│   │   └── App.tsx             # Single-page citizen emergency application
│   ├── vercel.json             # Vercel monorepo build & SPA routing config
│   └── vite.config.ts          # Configured for Port 3000
│
├── mobile/                     # Legacy Citizen SOS & Responder App (React Native / Expo)
│   └── src/                    # Offline queue & SMS utilities (shared with Phase 7 tests)
│
├── shared/                     # Shared Monorepo Library (Zero external dependencies)
│   └── src/
│       ├── constants.ts        # Pune (PMC + PCMC) boundary polygon & thresholds
│       ├── protocol/           # Inter-agent event bus message envelopes
│       ├── types/              # Core TypeScript domain models & interfaces
│       └── utils/geo.ts        # Haversine, bearing, ETA & point-in-polygon utilities
│
├── Dockerfile                  # Multi-stage Docker build for backend deployment
├── render.yaml                 # Render Blueprint for cloud backend + Neon PostgreSQL
├── .env.example                # Canonical template for environment variables
├── .gitignore                  # Git ignore rules for node_modules, logs, DBs & secrets
├── package.json                # Monorepo workspaces & test runner scripts
└── README.md                   # Project overview, hosting guide & quickstart
```

---

## 2. Port & URL Reference

| Service | Port | Local URL | Description |
| :--- | :---: | :--- | :--- |
| **Citizen Emergency Web Portal** | `3000` | [http://localhost:3000](http://localhost:3000) | Live Simulation Map, Citizen SOS form, Hospital Bed tracker, Tactical CAD HUD |
| **Operations Command Center** | `3001` | [http://localhost:3001](http://localhost:3001) | Full-screen administrator portal, 5-Agent controls, User management, Audit logs |
| **Backend REST & WebSocket API** | `5000` | [http://localhost:5000/api/health](http://localhost:5000/api/health) | Realtime event bus, 5-agent coordinator engine, API proxies, and security middleware |
| **Flutter Citizen Mobile App** | N/A | Android / iOS | Citizen-only SOS & complaint tracking app (`flutter_mobile/`) |
| **Legacy Mobile App (Expo)** | `8081` | Metro Bundler | Legacy React Native client (`mobile/`) |

---

## 3. Local Quickstart Guide

### Prerequisites
- **Node.js**: v22.5.0 or higher (uses built-in `node:sqlite` cleanly on v22.5+/v24+)
- **npm**: v9.0.0 or higher
- **Flutter SDK** *(optional, for mobile builds/tests)*: v3.24+ (tested on Flutter 3.47.2)

### Step 1: Install Dependencies & Initialize Database
```bash
# 1. Install dependencies across all monorepo workspaces:
npm install

# 2. Seed local SQLite database with sample facilities, fleet, and test users:
npm run seed
```

### Step 2: Start Local Services
```bash
# Terminal 1: Backend API & 5 Autonomous Agents
npm run dev:backend

# Terminal 2: Citizen Emergency Web Portal
npm run dev:frontend

# Terminal 3: Operations Command Center (Admin Portal)
npm run dev:admin
```

### Flutter Citizen App (`flutter_mobile/`)
The Flutter citizen app connects directly to the live Render cloud backend (`https://aegis-backend-s1fu.onrender.com` + Neon PostgreSQL) with no server-switching UI, silent cold-start wake-up ping, automatic JWT token rotation (`/api/auth/refresh`), citizen self-registration (`POST /api/auth/register`) with Admin verification status tracking, automatic device GPS acquisition, **Nearest Help ETA (`~X min · Y km`)** feedback on submission and detail tracking, and automatic refresh of **My Complaints** when switching tabs.

- **Android APK Download (GitHub Releases):** Automatically built via [.github/workflows/build-citizen-apk.yml](.github/workflows/build-citizen-apk.yml) and published at:
  `https://github.com/om-bagade2007/Multi-Agent_EDI/releases/latest/download/aegis-citizen.apk`

To run from source:
```powershell
cd flutter_mobile
flutter pub get
flutter run
```

### Admin Portal Sign-In & Master Admin Governance
- **No Mandatory 2FA:** Administrators and Master Administrators sign in directly with email and password without mandatory two-factor authentication challenges (optional 2FA remains supported if manually enabled).
- **Master Admin Authority (Max 5):** Up to **5 `MASTER_ADMIN` accounts** are permitted platform-wide (enforced in backend APIs and Admin Portal). Only a Master Admin can create, promote, edit, verify, reset passwords for, force-logout, deactivate, or delete `ADMIN` and `MASTER_ADMIN` accounts. Regular `ADMIN` accounts manage operations, review queues, fleet/hospitals, and citizen account verification.

---

## 4. Key Operational Capabilities & Cloud Hosting

### Live Simulation Map, Device-GPS Dispatch, Nearest-Help ETA & Auto-Close
- **Verified Pune PMC + PCMC Facility Network:** Seeded via [seedData.json](backend/src/db/seedData.json) with 8 Hospitals (Sassoon General, Manipal Kharadi, Deenanath Mangeshkar, Sahyadri Bibwewadi & Hadapsar, Bharati Vidyapeeth Katraj, Aditya Birla Memorial PCMC, Sancheti), 6 Police Stations, 5 Fire Stations (including Katraj & Kondhwa), 2 Disaster Battalions (`NDRF-BAT-05` Sudumbare & `SDRF-CO-09` Shivajinagar), and 3 Relief Shelters. The coverage boundary spans PMC + PCMC including Southern Pune / Katraj (`18.405°N` through PCMC).
- **Dynamic Point-in-Polygon Region Validation (Zero Static Location Lists):** Any arbitrary GPS coordinate inside the `PMC + PCMC` polygon works automatically—streets or localities inside the shaded region do **not** need to be pre-registered. Conversely, any report or simulation mission outside the polygon is **strictly blocked** across the Citizen Web UI, Flutter app, `MasterCoordinatorAgent`, and API (`HTTP 400 OUT_OF_COVERAGE_AREA`), preventing dispatch outside the service boundary.
- **Citizen Location-First Reporting & Simulation:** Both the web **Incident Report Form** and Flutter **SOS Screen** auto-detect the citizen's live device GPS on launch (preserving device GPS even when testing sample complaint presets). The [LiveSimulationMap.tsx](frontend/src/components/LiveSimulationMap.tsx) view automatically pans to active/new citizen incidents, supports **My GPS** & **Deploy: Near Me** scenario testing at the user's coordinates, and animates nearest dispatched units along OSRM road polylines.
- **Emergency-Matched 1–2 Vehicle Dispatch & Proximity-First Station Routing:** `MasterCoordinatorAgent` routes each emergency type strictly to **1–2 targeted vehicles** instead of over-allocating multi-unit convoys, while `PoliceAgent`, `HospitalAgent`, and `FireAgent` use proximity-first scoring (`dist - specialtyBonusKm`) so distant specialist units never bypass closer stations (e.g., Bibwewadi `PATROL-51` wins over Kothrud `PATROL-31` for Katraj/Kondhwa incidents).
- **Pune OSM Traffic Signals & IST Congestion-Aware ETAs:** [trafficSignalService.ts](backend/src/services/trafficSignalService.ts) maintains Pune + PCMC signal intersections enriched via OpenStreetMap Overpass (`POST /api/simulation/traffic/sync`) with deterministic live `GREEN`/`YELLOW`/`RED` signal phases, IST (`UTC+5:30`) peak-hour traffic multipliers (`CLEAR`/`LIGHT`/`MODERATE`/`HEAVY`), siren-priority red-signal holds on the simulation map (`Signals` layer toggle), and OSRM route caching with in-flight deduplication and a `60s` failure circuit breaker.
- **ETA-Synchronized Simulation Speed (`1x` / `2x` / `5x`), Refresh Sync & Hospital Corridors:** Vehicle speed in [LiveSimulationMap.tsx](frontend/src/components/LiveSimulationMap.tsx) scales to real `estimatedArrivalMinutes` (`1x` equals real ETA travel time, `2x`/`5x` accelerate proportionally), resumes elapsed progress across browser reloads from `dispatched_at`, draws dashed receiving-hospital corridors (`Scene → Hospital`) for dispatched ambulances, and updates Leaflet markers in place to eliminate DOM rebuild churn.
- **Citizen Nearest-Help ETA:** `POST /api/incidents`, `GET /api/incidents`, and `GET /api/incidents/:id` compute and return `dispatchSummary` with the nearest unit call sign, facility/station name, distance (`km`), and **estimated arrival time (`etaMinutes`)** (incorporating Pune traffic & route signal delays) displayed in both web and mobile citizen views.
- **Auto-Close After Rescue Completion:** Once all dispatched units reach `ON_SCENE` (`100%` route progress) and complete on-scene rescue (~4s scaled by simulation speed), [LiveSimulationMap.tsx](frontend/src/components/LiveSimulationMap.tsx) automatically resolves the incident via `POST /api/incidents/:id/resolve` (`Auto-Close ON/OFF` toggle, rate-limited by `simulationActionLimiter`), freeing fleet units and notifying clients over Socket.IO.

### Incident Resolution Lifecycle & Type-Aware Deduplication
- **Type-Aware & DB-Synced Duplicate Check:** `MasterCoordinatorAgent` checks proximity (`300m` default) and time window (`30m` default) only against active (`REPORTED`/`VERIFIED`/`DISPATCHING`/`IN_PROGRESS`) incidents of the **same category**, pruning expired, resolved, rejected, or reset incidents.
- **Resolve & Archive Workflow:** Active incidents can be resolved from either the **Live Map Drawer** (`POST /api/incidents/:id/resolve`) or the **Admin Command Center** (`POST /api/admin/incidents/:id/resolve`), removing them from the live map, releasing assigned vehicles back to stations/hospitals, clearing active duplicate caches via `INCIDENT_RESOLVED`, and archiving them in the searchable **Command Center Incident History** table.

### Cloud Hosting Architecture (Render + Neon + Vercel)

- **Backend API & Socket.IO (`render.yaml` / `Dockerfile`):** Deployed on Render (`https://aegis-backend-s1fu.onrender.com`) using `DB_PROVIDER=postgres`, `DB_SSL=true`, `AUTO_INIT_SCHEMA=true`, `AUTO_SEED_IF_EMPTY=true`, and `COOKIE_SAME_SITE=none`.
- **Database:** Managed PostgreSQL + PostGIS on Neon (`DATABASE_URL`).
- **Web Portals (`frontend/vercel.json`, `admin/vercel.json`):** Deploy both Vite apps as separate Vercel projects from branch `main` with `VITE_API_URL` and `VITE_WS_URL` set to `https://aegis-backend-s1fu.onrender.com`, then list both Vercel origins in Render's `CORS_ORIGIN`.

---

## 5. Seeded Test Credentials

> **Note:** Seeded Pune facility counts, bed inventories, and accounts in `backend/src/db/seedData.json` are simulation/demo defaults for `Pune (PMC + PCMC)`. Replace credentials and connect live municipal feeds before real-world emergency operations.

| Role | Email | Password | Access Level |
| :--- | :--- | :--- | :--- |
| **Master Admin** | `masteradmin@marco.gov` | `Admin@123` | Root authority (max 5 total): add/edit/remove Admins, grant Admin access & full system control (no 2FA) |
| **Citizen (Flutter / Web)** | `citizen.user@aegis.gov` | `emergency123` | Citizen login/registration, complaint/SOS filing & status tracking |
| **Admin / Dispatcher** | `admin@aegis.gov` | `emergency123` | Operational control, citizen verification, Resolve & History (no mandatory 2FA) |
| **Hospital Staff** | `staff.central@hospital.aegis.gov` | `emergency123` | Hospital bed management & triage telemetry (`hosp-001`) |
| **Police Operator** | `operator@police.aegis.gov` | `emergency123` | Police dispatch monitoring & force coordination (`pol-001`) |
| **Fire Operator** | `dispatch@fire.aegis.gov` | `emergency123` | Fire apparatus & hazmat dispatch operations (`fire-001`) |
| **Disaster Coordinator** | `coordinator@disaster.aegis.gov` | `emergency123` | NDRF/SDRF mobilization & shelter allocation (`disaster-001`) |
| **Field Responder** | `responder.medic1@aegis.gov` | `emergency123` | Responder unit (`MEDIC-101` — or call signs `PATROL-11`, `TENDER-01`, `NDRF-BAT-05`) |

---

## 6. Automated Verification & Regression Testing

The system includes a 10-phase regression suite (**365 assertions**) plus **11 cloud-readiness & concurrency checks** (and **16 Flutter mobile tests**):

```bash
# Run all 10 phase suites + cloud readiness suite:
npm run test:all

# Run individual test suites:
npm run test:phase1    # Phase 1: Models, Monorepo Setup, Event Bus (25 checks)
npm run test:phase2    # Phase 2: Ingestion & Master Coordinator (19 checks)
npm run test:phase3    # Phase 3: Hospital Agent & Bed Management (24 checks)
npm run test:phase4    # Phase 4: Police & Fire CAD Dispatch & Nearest Station (29 checks)
npm run test:phase5    # Phase 5: Disaster Protocol & Conflict Resolution (26 checks)
npm run test:phase6    # Phase 6: Live Map, Telemetry, Traffic & Signals (40 assertions)
npm run test:phase7    # Phase 7: Mobile App, SOS & SMS Fallback (25 checks)
npm run test:phase8    # Phase 8: Command Center Portal & Controls (25 checks)
npm run test:phase9    # Phase 9: Auth, RBAC, 2FA & Token Rotation (80 checks)
npm run test:phase10   # Phase 10: Security Hardening, SSRF, Proxies & Audit (72 checks)
npm run test:cloud     # Cloud-Readiness: SQL Translator, Schema, PMC+PCMC & Concurrency (11 checks)

# Run automated repository secret scanner:
npm run scan:secrets   # Scans all files: 0 exposed secrets
```

For Flutter tests:
```powershell
cd flutter_mobile
flutter analyze
flutter test
```

---

## 7. Detailed Documentation

- [**Final Project Report**](docs/FINAL_PROJECT_REPORT.md): Executive summary, multi-agent design, database schema, security controls, verification results, and known limitations.
- [**System Architecture Specification**](docs/ARCHITECTURE.md): Breakdown of the 5-agent autonomous protocol, finite state machines, and data schemas.
- [**Security Audit & Penetration Testing Report**](docs/SECURITY_AUDIT_REPORT.md): OWASP Top 10 (Web) and OWASP Mobile Top 10 audit.
- [**Production Security Checklist & Operations Runbook**](docs/SECURITY_CHECKLIST.md): Key rotation playbook, pre-deployment checklist, and incident response protocols.
