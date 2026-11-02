# MASTER PROMPT: Multi-Agent Emergency Response System (Web + Mobile App + Admin Portal, 10 Phases)

## ROLE
You are a senior full-stack engineer and systems architect. Build a **Multi-Agent Emergency Response System** step by step, in exactly 10 phases. Complete ONE phase at a time. At the end of each phase: summarize what you built, list the files created or changed, explain how to run and test it, then STOP and wait for me to say "next phase" before continuing.

## PROJECT OVERVIEW
A platform (public website, mobile app and admin portal) where a citizen or operator reports an incident, and 5 cooperating agents automatically coordinate the response. The entire allocation is shown live on a map.

### The 5 Agents
1. **Hospital Agent**: tracks bed availability per hospital and allocates ambulances along the shortest route. Hospitals log in to a secure dashboard to update total beds and available beds (general, ICU, emergency).
2. **Police Agent**: dispatches police units based on the **severity rating** given in the incident report (1 to 5). Higher severity means more units and faster dispatch.
3. **Fire Agent**: allocates fire trucks based on incident type (fire, explosion, gas leak, collapse, etc.) and severity.
4. **Disaster Agent**: handles major disasters (flood, earthquake, building collapse, chemical spill, large fire, etc.). It activates when severity or incident type crosses a threshold, and can pull in extra resources from the other three agents (NDRF/SDRF-style teams, relief shelters, extra ambulances).
5. **Master Coordinator Agent (the main agent)**:
   - Receives every incident report.
   - **Verifies genuineness** of the report (duplicate detection, spam/fake scoring, location sanity check, rate limiting per user/IP, confidence score 0-100). Low-confidence reports go to a manual review queue instead of dispatching.
   - Classifies the incident and decides which agents to activate.
   - Runs the agents **simultaneously** (parallel/async), resolves resource conflicts, and handles escalation if an agent has no available resources.
   - Streams live status to the website, mobile app and admin portal.

## SUGGESTED TECH STACK (adjust if you recommend something better, and explain why)
- **Web frontend:** React (Vite) + Tailwind CSS + Leaflet or Mapbox GL
- **Mobile app:** React Native (Expo) or Flutter; recommend one and explain why
- **Backend:** Node.js + Express (or Python FastAPI), WebSockets / Socket.IO for realtime
- **Agents:** independent modules/services running concurrently (async workers or a message queue such as Redis pub/sub), each with its own logic and a defined message schema
- **Database:** PostgreSQL (with PostGIS if possible) or MongoDB
- **Routing:** OpenRouteService / OSRM / Google Directions for shortest-route calculation (fall back to Dijkstra/A* on a road graph if no API)
- **Push notifications:** Firebase Cloud Messaging
- **Auth:** JWT (short-lived access token + refresh token) with argon2/bcrypt password hashing

## THE 10 PHASES

### PHASE 1: Architecture, Project Setup and Data Models
- Folder structure (monorepo: `/frontend`, `/mobile`, `/admin`, `/backend`, `/agents`, `/shared`).
- Full architecture diagram (text/Mermaid) showing how the 5 agents communicate and how web, mobile and admin clients connect to the backend.
- Database schema: Incident, Hospital, Bed inventory, Ambulance, PoliceUnit, FireTruck, DisasterTeam, Allocation, AgentLog, User, Role, AuditLog.
- Inter-agent message protocol (JSON schema for events such as `INCIDENT_CREATED`, `RESOURCE_REQUEST`, `RESOURCE_ALLOCATED`, `ESCALATION`).
- Environment config using `.env` files and a `.env.example` (no secrets in code from day one).
- Seed data for a sample city (hospitals, police stations, fire stations with coordinates).

### PHASE 2: Incident Reporting Page and Master Coordinator Agent
- Main page with an incident report form: incident type, description, **severity rating (1-5)**, live location (GPS + click on map), optional photo, reporter contact.
- Backend API to receive reports.
- Master Coordinator Agent: genuineness scoring, duplicate merging, classification, and routing to the correct agents.
- Manual review queue for suspicious reports.
- Realtime incident feed via WebSockets.

### PHASE 3: Hospital Agent (with Hospital Login and Bed Management)
- Hospital login page and dashboard where each hospital updates **total beds, available beds, ICU beds, and ambulances available**.
- Hospital Agent logic: find hospitals with available beds near the incident, rank by distance + bed availability + specialty, reserve beds, and assign the nearest free ambulance.
- Shortest-route calculation from ambulance to incident and then to the hospital.
- Real-time bed count updates reflected everywhere.

### PHASE 4: Police Agent and Fire Agent
- **Police Agent:** dispatch rules driven by severity (e.g., 1-2 = 1 unit, 3 = 2 units, 4 = 3 units + supervisor, 5 = max units + traffic control). Nearest available unit selection with route.
- **Fire Agent:** truck allocation by incident type and severity, nearest fire station, water/ladder/hazmat unit matching, and route calculation.
- Both agents run in parallel with the Hospital Agent and report allocations back to the Master Agent.

### PHASE 5: Disaster Agent and Inter-Agent Coordination
- Disaster Agent: activation thresholds, multi-incident handling, mass-casualty mode, shelter and evacuation zone allocation, requesting extra resources from other agents.
- Master Agent conflict resolution (e.g., two incidents competing for the same ambulance, so apply priority by severity).
- Escalation and fallback logic (no resources available, so request mutual aid from the next zone).
- Agent activity log with timestamps for every decision (explainability).

### PHASE 6: Live Map Simulation and Dashboard
- Interactive map showing incidents, hospitals (with bed counts), police stations, fire stations, and moving units.
- Animated vehicles travelling along their calculated routes in real time.
- Color-coded severity markers, agent status panel, allocation timeline, and incident details drawer.
- Responsive design with loading/error states.

### PHASE 7: MOBILE APPLICATION
Build the mobile app using the **same backend and the same agents**. No logic duplication: the app only calls the existing APIs and WebSocket events.

**Citizen mode**
- One-tap **SOS button** (big, always visible) plus a full incident form: type, description, severity 1-5, photo/voice note.
- Auto-detect GPS location and send it with the report.
- Live tracking of the report: status (Verified, Ambulance assigned, Police dispatched, etc.) and a map showing assigned units moving toward the location with ETA.
- Report history, emergency contacts, and nearby hospitals with bed availability.
- Push notifications for status updates.
- Offline fallback: queue the report if there is no internet and offer an SMS fallback.

**Responder mode (role-based login)**
- Ambulance drivers, police and fire crews log in and receive assignments.
- Accept/decline an assignment, navigation along the shortest route, and status buttons (En route, Arrived, Completed).
- The responder's live GPS is sent to the backend so the map on the website and admin portal shows real movement.
- Hospital staff can update bed counts from the app as well.

Deliver: app screens, navigation, API integration layer, notification setup, and run/build instructions for Android (and iOS if possible).

### PHASE 8: ADMIN WEBSITE PORTAL
A separate protected admin web app (own route such as `/admin`, or a separate frontend) for system control.

- **Command center dashboard:** all active incidents, all agents' live status, resource utilization (beds, ambulances, police units, fire trucks), response-time and incident statistics, charts (by type, severity, area, time).
- **Master Agent controls:** review queue for low-confidence/fake reports (approve, reject, merge duplicates), manual override of any allocation, force-escalate an incident to the Disaster Agent, pause/resume an agent.
- **Resource management:** add/edit/remove hospitals, police stations, fire stations, vehicles and teams; set service areas.
- **User management:** create/disable accounts, assign roles (Admin, Hospital Staff, Police Operator, Fire Operator, Responder), reset passwords, force logout.
- **Audit and logs:** searchable log of every agent decision, login, bed update and admin action, with export to CSV/PDF.
- **Reports and analytics:** daily/weekly/monthly reports, average response time, false-report rate, hospital load.
- **Broadcast tool:** send alerts and announcements to all app users or users within a selected area on the map.
- **System health page:** agent uptime, queue status, API errors.

### PHASE 9: SECURITY PART 1 (Authentication, Authorization and Login System)
Covers the website, the mobile app and the admin portal.
- Complete secure login system for all roles: **Hospital Staff, Police/Fire Operators, Responders, Admin**.
- Password hashing with argon2/bcrypt, strong password policy, account lockout after repeated failed attempts, optional 2FA (TOTP) for all staff and **mandatory 2FA for admin**.
- Web: JWT access + refresh tokens in **httpOnly, Secure, SameSite cookies** (not localStorage).
- Mobile: tokens stored in the **secure keychain/keystore** (not plain AsyncStorage), refresh-token rotation, device session list with remote logout.
- Role-Based Access Control (RBAC): a hospital can only edit **its own** bed data; a responder can only see their own assignments; only admin can access the review queue, user management and agent controls.
- Protect every API route and WebSocket connection with auth middleware.
- Admin portal: strict RBAC, optional IP allowlist, short session timeouts, and re-authentication for sensitive actions (overrides, user changes, broadcasts).
- Session expiry, logout everywhere, and password reset flow.
- Audit log of every login, bed-data change and admin action.

### PHASE 10: SECURITY PART 2 (Secrets, API Keys and Attack Surface Hardening)
Covers the website, the mobile app and the admin portal.
- **Hide all API keys and secrets:** move every key (map, routing, database, JWT secret, Firebase server key) to server-side environment variables. **No key may ever appear in frontend code, the mobile app bundle, or Git history.** Route all third-party API calls through a backend proxy. Add `.gitignore`, a secret-scanning check (gitleaks/trufflehog), and instructions to rotate any exposed key.
- If a client-side key is unavoidable (Maps, Firebase), restrict it by domain/referrer, app signature/bundle ID, and quota.
- Input validation and sanitization on every endpoint (Zod/Joi), protection against **SQL/NoSQL injection, XSS, CSRF, SSRF, and path traversal**.
- Security headers (Helmet: CSP, HSTS, X-Frame-Options, etc.), strict CORS allowlist, HTTPS enforcement.
- Rate limiting and bot protection (especially on the incident report, SOS and login endpoints), CAPTCHA on the public report form, so fake mass reports cannot flood the system.
- Secure file uploads (type/size checks, safe storage).
- Mobile hardening: certificate pinning, root/jailbreak detection, code obfuscation (ProGuard/R8, Hermes), disable debug logs in release builds, secure local storage.
- Separate the admin portal from the public site (different origin or route protection) with a stricter CSP and no admin code or routes in the public bundle.
- Remove verbose errors, stack traces, and debug routes in production; use generic error messages.
- Run `npm audit` / dependency checks, and set up logging and monitoring for suspicious activity.
- Final deliverable: a **security checklist report** covering the website, mobile app and admin portal, plus a penetration-test style self-review listing remaining risks.

## RULES FOR YOU (THE IDE AGENT)
1. Build only one phase at a time and wait for my approval.
2. Write clean, commented, production-quality code with error handling.
3. Never hardcode secrets or credentials; always use environment variables.
4. Use simulated/mock data where real services (real ambulance GPS, etc.) are not available, and mark clearly what is simulated.
5. After each phase, give: (a) files created/changed, (b) how to run it, (c) how to test it, (d) what comes next.
6. If a requirement is ambiguous, ask me before assuming.

**Start with Phase 1 now.**
