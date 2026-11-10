# Aegis Metropolis - Multi-Agent Emergency Response System
## Production Security Deployment Checklist & Operations Playbook

This document serves as the mandatory operational runbook for deploying, configuring, maintaining, and responding to security incidents within the **Aegis Multi-Agent Emergency Response System**.

---

## 1. Pre-Deployment Production Security Checklist

Prior to promoting any build of the Aegis platform to staging or production, the deployment engineering team must execute and check off all items in this checklist.

### A. Environment Configuration & Secret Hygiene
- [ ] **`.env` Separation**: Ensure `.env` is listed in `.gitignore` and has NEVER been checked into Git.
- [ ] **Cryptographic Secret Generation**: Verify all production secrets are generated using high-entropy CSPRNG:
  ```bash
  # Generate 256-bit hex secrets:
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- [ ] **Mandatory Variables**: Confirm that all required environment variables are set in the production environment:
  - `NODE_ENV=production`
  - `PORT=3000`
  - `JWT_SECRET` (minimum 64-char high-entropy string)
  - `JWT_REFRESH_SECRET` (distinct from `JWT_SECRET`)
  - `REAUTH_ELEVATION_SECRET` (distinct 256-bit secret)
  - `DATABASE_URL` (production database path or connection string)
  - `CORS_ORIGIN` (exact frontend and admin domains; NEVER `*`)
  - `ROUTING_SERVICE_API_KEY` (secret server-side key for OpenRouteService/OSRM)
  - `GEOCODING_SERVICE_API_KEY` (secret server-side key)
  - `SMS_GATEWAY_API_KEY` (Twilio/AWS SNS emergency fallback gateway)
- [ ] **Automated Secret Scan**: Run the repository secret scanner prior to deployment:
  ```bash
  npm run scan:secrets
  ```
  *Requirement: 0 violations found.*

### B. Network & Transport Layer Security
- [ ] **TLS / HTTPS Enforcement**: Ensure all traffic is terminated via TLS 1.3 with HSTS enabled:
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`
- [ ] **No Direct Database Exposure**: Ensure the database (SQLite file or PostgreSQL socket) is strictly accessible via local IPC or private internal VPC, never exposed to public internet.
- [ ] **Third-Party API Isolation**: Verify that client applications (Citizen Web, Admin Portal, Mobile App) NEVER make direct requests using third-party routing or map API keys; all traffic must flow through `/api/proxy/*`.
- [ ] **Reverse Proxy Configuration (Nginx / Cloudflare)**:
  - Enable HTTP/2 or HTTP/3.
  - Set request body size limits (`client_max_body_size 10M`).
  - Configure IP forwarding headers (`X-Forwarded-For`, `CF-Connecting-IP`) and trust proxy settings in Express.

### C. Application Security & Headers
- [ ] **Content Security Policy (CSP)**: Verify CSP header in production:
  - `default-src 'self'`
  - `frame-ancestors 'none'`
  - `object-src 'none'`
- [ ] **Cookie Directives**: Ensure cookies set `Secure`, `HttpOnly`, and `SameSite=Strict`.
- [ ] **Rate Limiting Active**: Verify rate limiters are active on incident submission (5/min), auth logins (10/15min), and password resets (3/hr).
- [ ] **SSRF Filter Enabled**: Confirm that user-provided URLs in incident attachments and media cannot reach `127.0.0.1`, `169.254.169.254`, or RFC 1918 subnets.
- [ ] **Error Sanitization**: Verify `NODE_ENV=production` ensures no database stack traces or internal server error details are leaked to clients.

### D. Mobile Application Release Hardening
- [ ] **ProGuard / R8 Enabled**: Verify `minifyEnabled true` and `proguardFiles` are configured in `android/app/build.gradle`.
- [ ] **Log Stripping**: Ensure ProGuard strips `android.util.Log` calls in production APK/AAB builds.
- [ ] **Root / Jailbreak Detection**: Verify `checkDeviceIntegrity()` is called on app startup and during high-privilege operations.
- [ ] **TLS Certificate Pinning**: Ensure `CERTIFICATE_PINS` in `mobile/src/services/securityHardening.ts` contains the active and backup SHA-256 public key pins for the production domain.
- [ ] **Screen Capture Security**: Ensure `FLAG_SECURE` is active on sensitive triage screens.

---

## 2. Key & Credential Rotation Playbook

To minimize the blast radius of any potential compromise, follow this zero-downtime key rotation playbook according to the defined rotation schedule.

### Credential Rotation Schedule
| Credential / Secret | Recommended Cadence | Severity on Compromise |
| :--- | :---: | :---: |
| **`JWT_SECRET` (Access Tokens)** | Every 90 Days | High |
| **`JWT_REFRESH_SECRET`** | Every 90 Days | Critical |
| **`REAUTH_ELEVATION_SECRET`** | Every 90 Days | High |
| **Third-Party Routing / Maps API Keys** | Every 180 Days | Medium |
| **SMS Gateway Credentials** | Every 180 Days | High |
| **Admin Passwords & TOTP Secrets** | On Staff Offboarding / 90 Days | Critical |

---

### Step-by-Step Rotation Procedures

#### 1. Rotating `JWT_SECRET` (Access Tokens)
Because access tokens have a short 15-minute lifespan, rotating `JWT_SECRET` can be performed cleanly:
1. Generate a new 256-bit secret string (`NEW_JWT_SECRET`).
2. Update the secret in the cloud key management service (AWS Secrets Manager, GCP Secret Manager, or HashiCorp Vault).
3. Restart the backend instances using a rolling deployment.
4. Existing users whose access tokens fail validation will automatically invoke the `/api/auth/refresh` endpoint using their long-lived refresh token and receive a new access token signed with the new secret.

#### 2. Rotating `JWT_REFRESH_SECRET` (Zero-Downtime Dual-Key Window)
To rotate refresh tokens without forcing all active hospital staff and responders to re-login:
1. Generate `NEW_REFRESH_SECRET`.
2. Configure backend to sign new refresh tokens with `NEW_REFRESH_SECRET`, while accepting both `NEW_REFRESH_SECRET` and `OLD_REFRESH_SECRET` for token refreshes during a 7-day transition window.
3. After 7 days, remove `OLD_REFRESH_SECRET` from the allowed validation keys.

#### 3. Rotating Third-Party Routing & Geocoding API Keys
Because all third-party keys are abstracted behind backend proxy endpoints (`/api/proxy/routing`, `/api/proxy/geocode`):
1. Provision a new key in the third-party provider dashboard (e.g., OpenRouteService, Mapbox).
2. Update `ROUTING_SERVICE_API_KEY` in the backend environment.
3. Reload or rolling-restart the backend.
4. Verify proxy endpoints return `HTTP 200` with expected routing payload.
5. Revoke the old key in the provider console.
6. *Zero mobile or web client updates required!*

#### 4. Offboarding Staff / Revoking Compromised Accounts
When a dispatcher, administrator, or hospital staff member leaves the organization or reports credential compromise:
1. Administrator accesses the **Admin Portal -> User Management** tab.
2. Select the target user and click **"Revoke All Sessions & Force Logout"**.
   - This marks all active refresh tokens for that user as revoked in `active_sessions`.
   - Any attempt to use those tokens immediately fails with `HTTP 401`.
3. Reset the user's password to a cryptographically generated temporary string and disable 2FA until identity re-verification.
4. The action is permanently recorded in `audit_logs` with the operating administrator's ID.

---

## 3. Emergency Incident Response Protocols

### Scenario A: Suspected Token Theft or Credential Compromise
- **Automatic System Action**: The Aegis token rotation engine automatically detects token reuse. If a revoked refresh token is presented, the system immediately invalidates **ALL** refresh tokens and active device sessions associated with that user ID and logs a `TOKEN_THEFT_DETECTED` security audit event.
- **Operator Action**:
  1. Inspect the compliance audit trail for `TOKEN_THEFT_DETECTED` events:
     ```sql
     SELECT * FROM audit_logs WHERE action = 'TOKEN_THEFT_DETECTED' ORDER BY timestamp DESC;
     ```
  2. Contact the affected user via verified out-of-band communication (secure telephone/radio).
  3. Force password reset and re-provision their 2FA TOTP secret.

### Scenario B: Distributed Denial of Service (DDoS) / Incident Flood
- **Automatic System Action**:
  - Sliding-window rate limiters reject rapid requests exceeding 5 incident submissions per minute per IP with `HTTP 429 Too Many Requests`.
  - Master Coordinator Agent's geospatial deduplication engine automatically clusters duplicate reports submitted within 300 meters, preventing redundant fleet dispatches.
- **Operator Action**:
  1. Review the Dispatcher **Review Queue** in the Admin Portal for flagged suspicious incidents (`confidenceScore < 0.50`).
  2. If an IP or CIDR block is generating fraudulent requests, block the subnet at the edge reverse proxy or Cloudflare WAF:
     ```nginx
     # Block malicious IP in reverse proxy:
     deny 203.0.113.45;
     ```
  3. Temporarily elevate the CAPTCHA enforcement flag (`REQUIRE_CAPTCHA=true`) on the public citizen reporting endpoint.

### Scenario C: Rogue Hospital Bed Telemetry / Data Tampering
- **Operator Action**:
  1. If incorrect hospital bed counts are being pushed, identify the updating user via the immutable audit trail:
     ```sql
     SELECT * FROM audit_logs WHERE action = 'UPDATE_BEDS' AND entity_id = '<HOSPITAL_ID>' ORDER BY timestamp DESC;
     ```
  2. Revoke the compromised user's session credentials via User Management.
  3. Use the Admin Portal **Hospital Controls** panel to manually override and lock the accurate bed count.
  4. Notify hospital triage coordinator via voice intercom.

---

## 4. Operational Maintenance & Diagnostic Commands

```bash
# 1. Run all 327 regression tests across all 10 phases:
npm run test:all

# 2. Run repository secret scanner:
npm run scan:secrets

# 3. Re-seed clean test environment database:
npm run seed

# 4. Start production-hardened backend:
npm run dev:backend

# 5. Start public citizen web portal:
npm run dev:frontend

# 6. Start command center admin portal:
npm run dev:admin
```

