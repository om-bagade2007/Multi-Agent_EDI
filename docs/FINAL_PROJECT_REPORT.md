# MARCO – Multi-Agent Response & Crisis Operations
## Final Project & Engineering Report

- **Project Name:** MARCO – Multi-Agent Response & Crisis Operations
- **Service Region:** Pune Municipal Corporation (PMC) & Pimpri-Chinchwad Municipal Corporation (PCMC)
- **Repository:** `Multi-Agent_EDI` (TypeScript Monorepo + Flutter Citizen App)
- **Cloud Stack:** Render (`https://aegis-backend-s1fu.onrender.com`), Neon Managed PostgreSQL + PostGIS, Vercel (`https://aegis-citizen-brown.vercel.app/` & Operations Command Center), GitHub Actions APK CI

---

## 1. Executive Summary

MARCO is an autonomous, event-driven multi-agent emergency response platform engineered to automate citizen SOS triage, coordinate five specialized operational agents over a typed event bus, calculate road-following dispatch routes with Pune traffic and signal-timing delays, manage hospital bed capacity atomically, and provide real-time situational awareness across web, admin, and mobile clients.

The system eliminates slow manual call-center handoffs by validating GPS boundaries (`PMC_PCMC` polygon), filtering duplicate/spam complaints, selecting 1–2 matched vehicles from the genuinely nearest emergency stations, projecting live unit trajectories synchronized with estimated arrival times (`1x` real-time / `2x` / `5x`), and resolving incidents automatically upon rescue completion.

---

## 2. System Architecture & Monorepo Layout

```text
Multi-Agent_EDI/
├── shared/          # Core TypeScript models, event envelopes, geo utilities & PMC+PCMC polygon
├── agents/          # 5 autonomous agents: MASTER, HOSPITAL, POLICE, FIRE, DISASTER
├── backend/         # Express REST API, Socket.IO gateway, PostgreSQL/SQLite DAL, security & tests
├── frontend/        # Citizen Emergency Portal & Live Simulation Map (Vite + React + Leaflet)
├── admin/           # Operations Command Center for Master Admin / Admin teams (Vite + React)
├── flutter_mobile/  # Native Flutter Citizen Android/iOS application + APK CI workflow
├── mobile/          # Legacy React Native / Expo module (SMS/offline queue helpers)
└── docs/            # Architecture, security audit, deployment checklist & final report
```

### Technology Stack

| Layer | Technologies Used |
| :--- | :--- |
| **Backend & Gateway** | Node.js (v22.5+), TypeScript, Express, Socket.IO, Zod validation, `tsx` |
| **Multi-Agent Engine** | Typed `InterAgentEventBus` (In-Memory / Redis Pub-Sub), `AgentClusterManager` |
| **Database** | Dual DAL supporting Neon PostgreSQL (+ PostGIS schema) and SQLite (`node:sqlite` / `better-sqlite3`) |
| **Routing & Traffic** | OSRM (`router.project-osrm.org`), OpenRouteService fallback, OpenStreetMap Overpass signals, IST congestion model |
| **Web Portals (`frontend/`, `admin/`)** | React, Vite, Tailwind CSS, Leaflet, OpenStreetMap tiles, dark/light/system theme engine |
| **Citizen Mobile (`flutter_mobile/`)** | Flutter (`aegis_emergency_mobile`), Geolocator GPS, secure token storage + automatic refresh rotation |
| **Security** | JWT + Refresh token rotation, bcrypt hashing, optional TOTP 2FA, RBAC, CSRF origin guard, SSRF validation, sliding-window rate limiters, magic-byte upload verification |

---

## 3. Multi-Agent Coordination Design (`agents/`)

Five autonomous agents inherit lifecycle wiring from `BaseAgent` and communicate exclusively via typed `MessageEnvelope` events (`INCIDENT_CREATED`, `INCIDENT_VERIFIED`, `RESOURCE_REQUEST`, `RESOURCE_ALLOCATED`, `RESOURCE_UNAVAILABLE`, `BED_COUNT_UPDATED`, `CONFLICT_DETECTED`, `ESCALATION`, `INCIDENT_RESOLVED`):

| Agent | File | Responsibilities |
| :--- | :--- | :--- |
| **Master Coordinator** | `agents/src/master/MasterCoordinatorAgent.ts` | Validates location inside `PMC_PCMC`, checks rate limits & type-aware 300m/30m duplicate window, scores confidence, selects 1–2 matched agencies (`classifyAndSelectAgents`), resolves scarce-resource conflicts (`resolveResourceConflict`), and escalates depletion to `DISASTER`. |
| **Hospital Agent** | `agents/src/hospital/HospitalAgent.ts` | Ranks facilities by trauma level, ICU/emergency availability, specialty, and distance; atomically reserves beds; claims closest ambulance via proximity-first scoring (`2.0 km` ALS/BLS tie-breaker); records Leg 1 road geometry (`Ambulance → Scene`) and `destinationHospitalId`. |
| **Police Agent** | `agents/src/police/PoliceAgent.ts` | Evaluates incident tier (max 1–2 units); uses proximity-first scoring (`1.5 km` specialty tie-breaker) so distant specialty cruisers (e.g., Kothrud `PATROL-31`) never bypass closer stations (e.g., Bibwewadi `PATROL-51` for Katraj/Kondhwa). |
| **Fire Agent** | `agents/src/fire/FireAgent.ts` | Evaluates apparatus tier (max 1–2 trucks) across `PUMPER`, `LADDER`, `HAZMAT`, `WATER_TANKER`, and `RESCUE_TENDER` using proximity-first scoring (`2.5 km` apparatus tie-breaker). |
| **Disaster Agent** | `agents/src/disaster/DisasterAgent.ts` | Mobilizes `NDRF-BAT-05` / `SDRF-CO-09` teams for collapses, floods, earthquakes, and resource-exhaustion escalations; allocates relief shelters and establishes evacuation radius zones. |

### Emergency-Matched Dispatch Policy (1–2 Vehicles Maximum)

| Emergency Category | Activated Agencies | Max Units |
| :--- | :--- | :---: |
| `MEDICAL_EMERGENCY`, `CARDIAC_ARREST` | `HOSPITAL` | 1 Ambulance |
| `TRAFFIC_ACCIDENT` | `HOSPITAL` + `POLICE` | 2 (1 Ambulance + 1 Police Unit) |
| `FIRE_STRUCTURE`, `FIRE_WILDFIRE`, `GAS_LEAK` | `FIRE` (Sev 1–2) / `FIRE` + `HOSPITAL` (Sev 3–5) | 1–2 Units |
| `EXPLOSION`, `HAZMAT_SPILL` | `FIRE` + `HOSPITAL` | 2 (1 Fire/Hazmat + 1 Ambulance) |
| `BUILDING_COLLAPSE` | `DISASTER` + `FIRE` | 2 (1 Battalion + 1 Fire Rescue) |
| `FLOOD`, `EARTHQUAKE`, `NATURAL_DISASTER` | `DISASTER` + `HOSPITAL` | 2 (1 Battalion + 1 Ambulance) |
| `CRIME_VIOLENT`, `ROBBERY`, `CIVIL_UNREST`, `OTHER` | `POLICE` (+ `HOSPITAL` if `CRIME_VIOLENT` Sev 4–5) | 1–2 Units |

---

## 4. Database Schema & Seeded Infrastructure (`backend/src/db/`)

The PostgreSQL schema (`schema.sql`) and SQLite schema (`sqlite-schema.sql`) define **19 tables**:
`roles`, `users`, `hospitals`, `bed_inventory`, `police_stations`, `fire_stations`, `incidents`, `ambulances`, `police_units`, `fire_trucks`, `disaster_teams`, `shelters`, `evacuation_zones`, `allocations`, `agent_logs`, `audit_logs`, `broadcast_alerts`, `refresh_tokens`, and `password_resets`.

- **Atomic Concurrency Safeguards:** Vehicle claiming and bed/shelter reservations use conditional atomic updates (`WHERE status = 'AVAILABLE' AND assigned_incident_id IS NULL` / `WHERE available_beds > 0`), preventing double-booking under concurrent emergency bursts.
- **Seeded Pune PMC + PCMC Baseline (`seedData.json`):** 8 Hospitals (9 Ambulances), 6 Police Stations (7 Police Units including Katraj/Bibwewadi), 5 Fire Stations (6 Fire Trucks including Katraj & Kondhwa), 2 Disaster Battalions (`NDRF-BAT-05` & `SDRF-CO-09`), 3 Relief Shelters, and 8 default RBAC roles/users.

---

## 5. Geospatial Validation, Routing, Traffic & Live Simulation

### Dynamic PMC + PCMC Coverage Polygon (`shared/src/constants.ts`, `shared/src/utils/geo.ts`)
- Any coordinate inside the `PMC_PCMC_BOUNDARY_POLYGON` is accepted automatically without requiring pre-registered neighborhood names.
- Out-of-region coordinates are rejected (`HTTP 400 OUT_OF_COVERAGE_AREA`) across the Citizen Web UI, Flutter app, `MasterCoordinatorAgent`, and simulation scenario triggers.

### Traffic Signals & IST Congestion Estimation (`backend/src/services/trafficSignalService.ts`, `routingService.ts`)
- **Signal Network:** Curated baseline across 30+ key Pune/PCMC chowks (Katraj, Bharati Vidyapeeth, Bibwewadi, Kondhwa, Swargate, FC Road, Nal Stop, Kothrud, Wakad, Hinjewadi, Viman Nagar, Hadapsar, etc.) plus non-blocking **OpenStreetMap Overpass** signal sync (`POST /api/simulation/traffic/sync`).
- **IST Time-of-Day Curve (`UTC+5:30`):** Applies rush-hour multipliers (`HEAVY`: 1.45x civilian / 1.24x emergency during `08:30–11:30` & `17:30–21:00` IST; `MODERATE`: 1.22x / 1.12x daytime; `LIGHT`; `CLEAR` night) plus per-junction siren-preemption delays for signals within `85m` of the route polyline.
- **Routing Resilience:** In-flight corridor request deduplication (`inFlightRoutes`) and a `60s` circuit breaker (`osrmBackoffUntilMs`) after 2 consecutive external OSRM failures ensure immediate fallback without blocking dispatch.

### Simulation Map Engine (`frontend/src/components/LiveSimulationMap.tsx`)
- **ETA-Calibrated Speeds (`1x` / `2x` / `5x`):** Unit travel is governed by elapsed `dtSeconds / totalDurationSeconds * speedMultiplier`, matching real backend ETA at `1x` and accelerating proportionally at `2x` and `5x`.
- **Server-Time Refresh Sync:** Initial unit progress is seeded from `dispatched_at` / `createdAt` (`0..95%` for active missions under 1 hour old) so reloads and multiple viewers stay synchronized.
- **Red-Signal Holds & Receiving Corridors:** Vehicles hold briefly (`~5s` siren priority) at active `RED` OSM signals (`🚦 Siren Hold`) and render dashed cyan receiving-hospital corridors (`Scene → Hospital`) for dispatched ambulances.
- **In-Place Marker Rendering:** Persistent `unitMarkersRef` and `signalMarkersRef` update Leaflet coordinates, tooltips, and phase colors in place without `10 Hz` / `1 Hz` DOM rebuilds.
- **Auto-Close Lifecycle:** Once all dispatched units reach `ON_SCENE` (`100%`), incidents auto-resolve (`POST /api/incidents/:id/resolve`), releasing vehicles back to `AVAILABLE` and syncing clients via Socket.IO.

---

## 6. Governance, Security & Brand System

- **MARCO Branding & Themes:** Updated web portals and Flutter app to **MARCO – Multi-Agent Response & Crisis Operations** with dark, light, and hexagonal emblem assets plus **System (default) / Light / Dark** theme selection.
- **Master Admin & Admin Access:** Direct email/password login without mandatory 2FA challenges; **maximum of 5 `MASTER_ADMIN` accounts** enforced server-side and in Admin UI (`masteradmin@marco.gov` root governance to create/promote/edit/verify/reset/revoke admins, while standard `ADMIN` users manage daily operations and citizen account verification).
- **Citizen Account Verification & Mobile Sync:** Citizens register in web or Flutter (`POST /api/auth/register`) against the Render cloud backend (`https://aegis-backend-s1fu.onrender.com`), receive live **Nearest-Help ETA (`dispatchSummary`)**, and Admins verify citizen accounts in `UserManagementTab`.
- **Security Middleware Stack:** Helmet CSP, strict CORS (`CORS_ORIGIN` / optional `ALLOW_VERCEL_ORIGINS`), CSRF origin verification, SSRF guard (`validateSafeUrl`), Zod payload schemas, per-bucket `SlidingWindowRateLimiter` (including `simulationActionLimiter` on simulation mutations), magic-byte upload inspection, re-authentication tokens for destructive admin actions, and automated `scan:secrets`.

---

## 7. Verification Summary

All workspace builds, secret scans, and automated verification suites ran and passed cleanly on the final codebase:

| Check | Scope | Observed Result |
| :--- | :--- | :--- |
| **Workspace Builds** | `shared`, `agents`, `backend`, `frontend` (Vite), `admin` (Vite) | `exit code 0` (All 5 passed) |
| **Secret Scanner (`npm run scan:secrets`)** | Full codebase scan for hardcoded secrets/keys | `PASS` (0 exposed secrets) |
| **Phase 1 (`test:phase1`)** | Schema, seed counts, geospatial helpers, 5-agent event bus | `25/25 PASSED` |
| **Phase 2 (`test:phase2`)** | Citizen ingestion, Master coordinator scoring, deduplication | `19/19 PASSED` |
| **Phase 3 (`test:phase3`)** | Hospital staff auth, atomic bed reservation, ambulance route | `24/24 PASSED` |
| **Phase 4 (`test:phase4`)** | Police & Fire CAD dispatch, 1–2 vehicle cap, Bibwewadi vs Kothrud proximity | `29/29 PASSED` |
| **Phase 5 (`test:phase5`)** | Disaster battalions, shelters, conflict resolution, escalations | `26/26 PASSED` |
| **Phase 6 (`test:phase6`)** | Simulation fleet, bearing/interpolation math, OSM signals & IST traffic ETA | `40 assertions PASSED` |
| **Phase 7 (`test:phase7`)** | Mobile offline queue, SOS dispatch & SMS fallback alerts | `25/25 PASSED` |
| **Phase 8 (`test:phase8`)** | Admin portal metrics, agent pause/resume, resource CRUD | `25/25 PASSED` |
| **Phase 9 (`test:phase9`)** | JWT + refresh token rotation, RBAC, 2FA flows, session audit logs | `80/80 PASSED` |
| **Phase 10 (`test:phase10`)** | CSP/CSRF/CORS, rate limits, SSRF, CAPTCHA, upload & proxy security | `72/72 PASSED` |
| **Cloud Readiness (`test:cloud`)** | PostgreSQL SQL translator, schema checks, PMC+PCMC boundary, race concurrency | `11 checks PASSED` |

---

## 8. Known Limitations & Future Production Roadmap

1. **Public Routing & Signal Data:** Relies on free public OSRM (`router.project-osrm.org`) and OSM Overpass signal nodes with IST congestion modeling rather than live traffic feeds (TomTom/HERE/Google Routes) or municipal PMC ATMS signal controllers.
2. **Real-Time Responder GPS Streaming:** Simulation map interpolates routes from dispatch timestamps; integrating live responder GPS pings over Socket.IO would override synthetic movement with actual field vehicle telemetry.
3. **Ephemeral Media Storage & Free-Tier Cold Starts:** Attachments stored in local `uploads/` reset on container redeploys unless wired to external object storage (S3 / R2 / GCS), and Render free-tier backends incur a ~30–50s wake-up delay when idle.
4. **External Alert Providers & Multi-Instance Scaling:** SMS/email/push alerts require external credentials (Twilio/SMTP/FCM), and multi-node horizontal scaling requires provisioning Redis (`EVENT_BUS_TYPE=redis` + Socket.IO Redis adapter).
5. **Browser E2E & Legacy Mobile Cleanup:** Backend/API suites cover `376` checks alongside `flutter_mobile` widget tests, while Playwright E2E browser UI automation and retiring the legacy React Native `mobile/` folder remain future cleanup items.
