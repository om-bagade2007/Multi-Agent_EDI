# Aegis Metropolis - Autonomous Multi-Agent Emergency Response System

> **A mission-critical, production-hardened platform for real-time emergency triage, autonomous multi-agency responder dispatch, live geospatial tracking, hospital bed orchestration, and civil defense coordination.**

---

## 1. Monorepo Directory Structure

The repository is organized into a modular, sorted monorepo structure:

```text
edi 2/
├── admin/                      # Operations Command Center Web Portal (Vite + React)
│   ├── src/
│   │   ├── components/         # 8 Administrative command tabs & inspector modals
│   │   ├── services/           # Authenticated REST & WebSocket API clients
│   │   └── App.tsx             # Root command center dashboard
│   └── vite.config.ts          # Configured for Port 3001
│
├── agents/                     # 5 Autonomous Emergency Coordination Agents
│   └── src/
│       ├── coordination/       # Agent cluster manager & inter-agent event bus
│       ├── disaster/           # Civil Defense, Evacuation & NDRF/SDRF Battalion Agent
│       ├── fire/               # Apparatus matching & Fire Response Agent
│       ├── hospital/           # ICU/Bed Telemetry & Ambulance Triage Agent
│       ├── master/             # Ingestion, Confidence Scoring & Conflict Resolution
│       └── police/             # Sector coverage, Rapid Response & Cordon Agent
│
├── backend/                    # Core REST API & Realtime Gateway (Express + TypeScript)
│   └── src/
│       ├── config/             # Environment, port, and security configurations
│       ├── controllers/        # Express route handlers
│       ├── db/                 # Database connection & automated city seeders
│       ├── middleware/         # Auth, RBAC, Rate Limiting, CSRF, SSRF, Zod validation
│       ├── routes/             # REST endpoint definitions
│       ├── scripts/            # Repository secret scanner & utility scripts
│       ├── services/           # CAD mission tracking, dispatch, and upload pipelines
│       ├── utils/              # Geospatial Haversine & routing calculations
│       └── server.ts           # HTTP server, Socket.IO gateway, and security mounts
│
├── docs/                       # System Documentation & Reference Materials
│   ├── ARCHITECTURE.md         # Comprehensive multi-agent architecture specification
│   ├── SECURITY_AUDIT_REPORT.md# OWASP Top 10 web & mobile penetration testing audit
│   ├── SECURITY_CHECKLIST.md   # Production deployment checklist & rotation playbook
│   ├── emergency_response_system_master_prompt.md # Master project blueprint
│   └── design-mockups/         # UI prototype reference screens & mockups
│       ├── aegis_911_citizen_sos_quick_dispatch/
│       ├── apex_mission_dispatch/
│       ├── emergency_command_center_live_dispatch_map/
│       ├── incident_report_evidence_submission/
│       ├── live_ai_dispatch_responder_tracking/
│       └── nearby_hospitals_live_bed_tracker/
│
├── frontend/                   # Citizen Emergency Web Portal (Vite + React + Leaflet)
│   ├── src/
│   │   ├── components/         # Live Simulation Map, SOS Form, Bed Tracker, CAD HUD
│   │   └── App.tsx             # Single-page citizen emergency application
│   └── vite.config.ts          # Configured for Port 3000
│
├── mobile/                     # Existing Citizen SOS & Responder app (React Native / Expo)
│   ├── src/
│   │   ├── screens/            # Citizen One-Tap SOS, Responder HUD, Milestone Progress
│   │   └── services/           # Offline SQLite queue, SMS fallback, Keystore storage
│   └── android/app/            # ProGuard/R8 obfuscation & security rules
├── flutter_mobile/             # Flutter citizen and responder mobile app
│   ├── lib/                    # Flutter UI, API client, and device location
│   └── android/                # Flutter Android host project (required for Android builds)
│
├── shared/                     # Shared Monorepo Library (Zero external dependencies)
│   └── src/
│       ├── constants/          # City boundaries, speed limits, vehicle types
│       ├── models/             # Shared TypeScript entity models
│       └── types/              # Event bus envelopes & Zod validation schemas
│
├── .env                        # Active local environment variables
├── .env.example                # Canonical template for environment variables
├── .gitignore                  # Git ignore rules for node_modules, logs, and secrets
├── package.json                # Monorepo workspaces & test runner scripts
├── package-lock.json           # Monorepo lockfile
└── README.md                   # Project overview, directory guide, and quickstart
```

---

## 2. Port & URL Reference

| Service | Port | Local URL | Description |
| :--- | :---: | :--- | :--- |
| **Citizen Emergency Web Portal** | `3000` | [http://localhost:3000](http://localhost:3000) | Live Simulation Map, Citizen SOS form, Hospital Bed tracker, Tactical CAD HUD |
| **Operations Command Center** | `3001` | [http://localhost:3001](http://localhost:3001) | Full-screen administrator portal, 5-Agent controls, User management, Audit logs |
| **Backend REST & WebSocket API** | `5000` | [http://localhost:5000/api/health](http://localhost:5000/api/health) | Realtime event bus, 5-agent coordinator engine, API proxies, and security middleware |
| **Existing Mobile App (Expo)** | `8081` | Metro Bundler | Existing React Native client |
| **Flutter Mobile App** | N/A | Android/iOS app | Flutter citizen SOS, incident, hospital, and responder client |

---

## 3. Quickstart Guide

### Prerequisites
- **Node.js**: v18.0.0 or higher
- **npm**: v9.0.0 or higher

### Step 1: Install Dependencies & Initialize Database
```bash
# 1. Install dependencies across all monorepo workspaces:
npm install

# 2. Seed database with Aegis Metropolis sample city, facilities, fleet, and test users:
npm run seed
```

### Step 2: Start All Applications

You can start the background services independently in separate terminal windows:

```bash
# Terminal 1: Backend API & 5 Autonomous Agents
npm run dev:backend

# Terminal 2: Citizen Emergency Web Portal
npm run dev:frontend

# Terminal 3: Operations Command Center (Admin Portal)
npm run dev:admin

# Terminal 4: Citizen & Responder Mobile App (Optional)
cd mobile
npm start
```

### Flutter Mobile App

The Flutter client lives alongside the existing Expo client and uses the same backend. Install Flutter and Android Studio/Android SDK, then from the repository root run:

```bash
cd flutter_mobile
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:5000
```

`10.0.2.2` reaches the host computer from an Android emulator. On a physical device, open the app's **Server** tab to set and test the backend address. For USB, run `adb reverse tcp:5000 tcp:5000` and use `http://127.0.0.1:5000`; over Wi-Fi, use the computer's LAN IP (for example `http://192.168.1.20:5000`) and ensure the phone can reach the backend. Use an HTTPS API URL for release builds. The app requests foreground location permission before submitting an incident; calls and SMS open the phone's dialer or message composer for the user to confirm.

### Admin Portal Sign-In

The admin portal requires an administrator account and two-factor authentication. On first sign-in, if the account has not enrolled TOTP yet, the portal displays a setup key to add to an authenticator app; enter the generated 6-digit code to finish signing in and enable 2FA.

---

## 4. Test Credentials

The database is pre-seeded with role-based accounts:

| Role | Username / Email | Password | Access Level |
| :--- | :--- | :--- | :--- |
| **Admin / Dispatcher** | `admin@aegis.gov` | `emergency123` | Full administrative control, 5-agent controls, broadcast authorization |
| **Hospital Staff** | `staff.central@hospital.aegis.gov` | `emergency123` | Central General Hospital bed management & triage telemetry |
| **Police Responder** | `patrol11@police.aegis.gov` | `emergency123` | Call Sign `PATROL-11` (Rapid Response Unit) |
| **Fire Responder** | `tender01@fire.aegis.gov` | `emergency123` | Call Sign `TENDER-01` (Heavy Pumper Engine) |
| **Disaster Battalion** | `ndrf05@disaster.aegis.gov` | `emergency123` | Battalion `NDRF-BAT-05` (5th National Disaster Response Battalion) |

---

## 5. Automated Verification & Regression Testing

The system includes a 10-phase automated test suite with **327 automated tests passing with a 100% success rate**:

```bash
# Run all 327 regression tests across all 10 phases:
npm run test:all

# Run individual phase test suites:
npm run test:phase1    # Phase 1: Models, Monorepo Setup, Event Bus (23 tests)
npm run test:phase2    # Phase 2: Ingestion & Master Coordinator (19 tests)
npm run test:phase3    # Phase 3: Hospital Agent & Bed Management (24 tests)
npm run test:phase4    # Phase 4: Police & Fire CAD Dispatch (28 tests)
npm run test:phase5    # Phase 5: Disaster Protocol & Conflict Resolution (26 tests)
npm run test:phase6    # Phase 6: Live Map & Vehicle Telemetry (25 tests)
npm run test:phase7    # Phase 7: Mobile App, SOS & SMS Fallback (25 tests)
npm run test:phase8    # Phase 8: Command Center Portal & Controls (25 tests)
npm run test:phase9    # Phase 9: Auth, RBAC, TOTP 2FA & Token Rotation (71 tests)
npm run test:phase10   # Phase 10: Security Hardening, SSRF, Proxies & Audit (61 tests)

# Run automated repository secret scanner:
npm run scan:secrets   # Scans all files: 0 exposed secrets
```

---

## 6. Detailed Documentation

- [**System Architecture Specification**](docs/ARCHITECTURE.md): Full breakdown of the 5-agent autonomous protocol, finite state machines, and data schemas.
- [**Security Audit & Penetration Testing Report**](docs/SECURITY_AUDIT_REPORT.md): In-depth OWASP Top 10 (Web) and OWASP Mobile Top 10 compliance audit.
- [**Production Security Checklist & Operations Runbook**](docs/SECURITY_CHECKLIST.md): Zero-downtime key rotation playbook, pre-deployment checklist, and incident response protocols.

