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
│       ├── services/           # Dispatch, Incident lifecycle, OSRM/ORS Routing, EventBus & uploads
│       ├── test-phase1..10.ts  # 10-phase automated verification suites
│       ├── test-cloud-readiness.ts # PostgreSQL SQL translator, PMC+PCMC & concurrency tests
│       └── server.ts           # HTTP server, Socket.IO gateway & security middleware mounts
│
├── docs/                       # System Documentation & Reference Materials
│   ├── ARCHITECTURE.md         # Multi-agent architecture specification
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
The Flutter citizen app **connects automatically on startup** to the live Render cloud backend (`https://aegis-backend-s1fu.onrender.com`) with a 60-second cold-start wake-up timeout, automatic JWT token rotation (`/api/auth/refresh`), auto-migration away from unreachable local overrides, and automatic refresh of **My Complaints** when switching tabs (no manual save/reconnect step required). Optional local overrides (`Emulator 10.0.2.2`, `USB 127.0.0.1`, or custom LAN URL) remain available in the **Account & Server** tab.

- **Android APK Download (GitHub Releases):** Automatically built via [.github/workflows/build-citizen-apk.yml](.github/workflows/build-citizen-apk.yml) and published at:
  `https://github.com/om-bagade2007/Multi-Agent_EDI/releases/latest/download/aegis-citizen.apk`

To run against a local backend on an Android emulator:
```powershell
cd flutter_mobile
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:5000
```

### Admin Portal Sign-In
The admin portal requires an administrator account and RFC 6238 TOTP two-factor authentication. On first sign-in, if TOTP is not yet enrolled, the portal displays a setup key to add to an authenticator app; enter the generated 6-digit code to complete sign-in.

---

## 4. Key Operational Capabilities & Cloud Hosting

### Live Simulation Map, Road Routing & Facility Placement
- **Verified Pune PMC + PCMC Facility Network:** Seeded via [seedData.json](backend/src/db/seedData.json) with 8 Hospitals (Sassoon General, Manipal Kharadi, Deenanath Mangeshkar, Sahyadri Bibwewadi & Hadapsar, Bharati Vidyapeeth, Aditya Birla Memorial PCMC, Sancheti), 6 Police Stations, 5 Fire Stations, 2 Disaster Battalions (`NDRF-BAT-05` Sudumbare & `SDRF-CO-09` Shivajinagar), and 3 Relief Shelters. Pre-existing databases automatically upgrade legacy placeholder coordinates on startup via `upgradeLegacySeedFacilitiesIfNeeded()`.
- **OSRM / ORS Road Routing:** `RoutingService` ([routingService.ts](backend/src/services/routingService.ts)) resolves road-following polylines (`ROUTING_PROVIDER=osrm` by default, with optional OpenRouteService key and Haversine fallback) across all 4 dispatch agents (`HOSPITAL`, `POLICE`, `FIRE`, `DISASTER`) and `/api/proxy/routing`, persisting `route_geometry` into `allocations`.
- **Interactive Layer Controls:** [LiveSimulationMap.tsx](frontend/src/components/LiveSimulationMap.tsx) renders all facility layers (**Hospitals**, **Police**, **Fire**, **Disaster** bases, **Shelters / Evac Zones**), active **Routes**, **Units**, and **Fit All** bounds, animating units smoothly by cumulative Haversine distance along road paths.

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
| **Master Admin** | `masteradmin@marco.gov` | `Admin@123` | Root authority: add/edit/remove Admins, grant Admin access & full system control (no mandatory 2FA) |
| **Citizen (Flutter / Web)** | `citizen.user@aegis.gov` | `emergency123` | Citizen login/registration, complaint/SOS filing & status tracking |
| **Admin / Dispatcher** | `admin@aegis.gov` | `emergency123` | Operational control, citizen verification, Resolve & History (no mandatory 2FA) |
| **Hospital Staff** | `staff.central@hospital.aegis.gov` | `emergency123` | Hospital bed management & triage telemetry (`hosp-001`) |
| **Police Operator** | `operator@police.aegis.gov` | `emergency123` | Police dispatch monitoring & force coordination (`pol-001`) |
| **Fire Operator** | `dispatch@fire.aegis.gov` | `emergency123` | Fire apparatus & hazmat dispatch operations (`fire-001`) |
| **Disaster Coordinator** | `coordinator@disaster.aegis.gov` | `emergency123` | NDRF/SDRF mobilization & shelter allocation (`disaster-001`) |
| **Field Responder** | `responder.medic1@aegis.gov` | `emergency123` | Responder unit (`MEDIC-101` — or call signs `PATROL-11`, `TENDER-01`, `NDRF-BAT-05`) |

---

## 6. Automated Verification & Regression Testing

The system includes a 10-phase regression suite (**340 tests**) plus cloud-readiness & concurrency checks:

```bash
# Run all 10 phase suites + cloud readiness suite:
npm run test:all

# Run individual test suites:
npm run test:phase1    # Phase 1: Models, Monorepo Setup, Event Bus (23 tests)
npm run test:phase2    # Phase 2: Ingestion & Master Coordinator (19 tests)
npm run test:phase3    # Phase 3: Hospital Agent & Bed Management (24 tests)
npm run test:phase4    # Phase 4: Police & Fire CAD Dispatch (28 tests)
npm run test:phase5    # Phase 5: Disaster Protocol & Conflict Resolution (26 tests)
npm run test:phase6    # Phase 6: Live Map & Vehicle Telemetry (25 tests)
npm run test:phase7    # Phase 7: Mobile App, SOS & SMS Fallback (25 tests)
npm run test:phase8    # Phase 8: Command Center Portal & Controls (25 tests)
npm run test:phase9    # Phase 9: Auth, RBAC, TOTP 2FA & Token Rotation (75 tests)
npm run test:phase10   # Phase 10: Security Hardening, SSRF, Proxies & Audit (70 tests)
npm run test:cloud     # Cloud-Readiness: SQL Translator, Schema, PMC+PCMC & Concurrency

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

- [**System Architecture Specification**](docs/ARCHITECTURE.md): Breakdown of the 5-agent autonomous protocol, finite state machines, and data schemas.
- [**Security Audit & Penetration Testing Report**](docs/SECURITY_AUDIT_REPORT.md): OWASP Top 10 (Web) and OWASP Mobile Top 10 audit.
- [**Production Security Checklist & Operations Runbook**](docs/SECURITY_CHECKLIST.md): Key rotation playbook, pre-deployment checklist, and incident response protocols.
