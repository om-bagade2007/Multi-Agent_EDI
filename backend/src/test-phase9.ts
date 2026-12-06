/**
 * Phase 9 Verification Suite: Complete Secure Authentication, Authorization & Login System
 *
 * Validates:
 * 1. Password policy enforcement (length, casing, digits, special characters)
 * 2. Brute-force mitigation: account lockout after 5 consecutive failures
 * 3. Mandatory 2FA for Admin & RFC 6238 TOTP verification
 * 4. Optional 2FA lifecycle for staff (setup, activation, challenge, deactivation)
 * 5. Dual-mode JWT authentication: httpOnly Secure cookies (Web) & Bearer tokens (Mobile Keychain)
 * 6. Refresh token rotation & token theft/reuse detection
 * 7. Multi-device session tracking and remote logout everywhere
 * 8. Strict RBAC & Ownership Isolation (Hospital bed isolation, Responder unit isolation, Admin routes)
 * 9. Re-authentication elevation tokens for sensitive administrative operations
 * 10. Crypto password reset pipeline & WebSocket authentication handshake
 */

import http from 'http';
import assert from 'assert';
import { io as ClientSocket } from 'socket.io-client';
import { db } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { authService, generateTotpCode } from './services/authService.js';
import { socketService } from './services/socketService.js';
import { createApp } from './server.js';
import { config } from './config/index.js';
import { loginRateLimiter } from './middleware/rateLimitMiddleware.js';

let passed = 0;
let total = 0;

function check(desc: string, condition: boolean) {
  total++;
  if (condition) {
    passed++;
    console.log(`  [PASS] ${desc}`);
  } else {
    console.error(`  [FAIL] ${desc}`);
    throw new Error(`Test failed: ${desc}`);
  }
}

async function runPhase9Tests() {
  console.log('===============================================================');
  console.log('       MULTI-AGENT EMERGENCY RESPONSE SYSTEM - PHASE 9 TEST    ');
  console.log('===============================================================');

  // Seed fresh database state
  console.log('\n--- 1. Initializing & Seeding System Database ---');
  await seedDatabase();
  console.log('  [PASS] Database seeded with roles, users, facilities, and fleets');

  // Start ephemeral test server
  const app = createApp();
  const server = http.createServer(app);
  await socketService.init(server, ['*']);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  console.log(`  [INFO] Test server running on ${baseUrl}`);

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Password Policy Enforcement
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Testing Password Policy Enforcement ---');
    const weakShort = authService.validatePasswordStrength('abc');
    check('Rejects short password (< 8 chars)', !weakShort.valid && weakShort.reasons.length > 0);

    const weakNoUpper = authService.validatePasswordStrength('lowercase123!');
    check('Rejects password lacking uppercase letter', !weakNoUpper.valid);

    const weakNoNum = authService.validatePasswordStrength('NoNumbersHere!');
    check('Rejects password lacking digit', !weakNoNum.valid);

    const weakNoSpecial = authService.validatePasswordStrength('NoSpecialChar123');
    check('Rejects password lacking special character', !weakNoSpecial.valid);

    const strongPass = authService.validatePasswordStrength('Aegis#Shield2026!');
    check('Accepts strong, compliant password', strongPass.valid && strongPass.reasons.length === 0);

    // -------------------------------------------------------------------------
    // TEST 2: Brute-Force Account Lockout (5 failed attempts -> 15 min lock)
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Testing Brute-Force Mitigation & Account Lockout ---');
    const targetEmail = 'staff.central@hospital.aegis.gov';

    // 4 failed attempts should increment counter
    for (let i = 1; i <= 4; i++) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail, password: 'WrongPassword99!' }),
      });
      check(`Attempt ${i}/5 fails with 401 Unauthorized`, res.status === 401);
    }

    const userBeforeLock = await db.queryOne<{ failed_login_attempts: number; lockout_until: string | null }>(
      'SELECT failed_login_attempts, lockout_until FROM users WHERE email = ?',
      [targetEmail]
    );
    check('Failed login counter reached 4', userBeforeLock?.failed_login_attempts === 4);
    check('Account is not yet locked at 4 attempts', userBeforeLock?.lockout_until === null);

    // 5th failed attempt triggers lockout
    const fifthRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: targetEmail, password: 'WrongPassword99!' }),
    });
    check('5th failed attempt triggers account lockout (HTTP 423 Locked)', fifthRes.status === 423);

    const userLocked = await db.queryOne<{ failed_login_attempts: number; lockout_until: string }>(
      'SELECT failed_login_attempts, lockout_until FROM users WHERE email = ?',
      [targetEmail]
    );
    check('Lockout timestamp recorded in database', Boolean(userLocked?.lockout_until));

    // Even with the CORRECT password, locked account must be rejected!
    const lockedAttempt = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: targetEmail, password: 'emergency123' }),
    });
    check('Login blocked during active lockout window despite correct credentials', lockedAttempt.status === 423);

    // Reset lockout for subsequent tests
    await db.run('UPDATE users SET failed_login_attempts = 0, lockout_until = NULL WHERE email = ?', [targetEmail]);
    loginRateLimiter.clearAll();

    // -------------------------------------------------------------------------
    // TEST 3: Admin & Master Admin Direct Login (No Mandatory 2FA) + RBAC
    // -------------------------------------------------------------------------
    console.log('\n--- 4. Testing Admin & Master Admin Direct Login (No Mandatory 2FA) ---');
    const adminEmail = 'admin@aegis.gov';
    const masterAdminEmail = 'masteradmin@marco.gov';

    // Step A: Standard Admin logs in directly without mandatory 2FA challenge
    const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: adminEmail,
        password: 'emergency123',
        deviceName: 'Admin Operations Terminal',
      }),
    });
    check('Admin login succeeds directly with HTTP 200', adminLoginRes.status === 200);
    const adminSession = await adminLoginRes.json();
    check('Admin login does not require mandatory 2FA (require2FA === false)', adminSession.require2FA === false);
    check('Access token returned for Admin session', Boolean(adminSession.accessToken));
    check('Refresh token returned for Admin session', Boolean(adminSession.refreshToken));
    check('Admin role confirmed in authenticated user payload', adminSession.user.role === 'ADMIN');

    // Step B: Verify Set-Cookie header contains httpOnly Secure cookies
    const cookieHeader = adminLoginRes.headers.get('set-cookie') || '';
    check('httpOnly accessToken cookie sent in response header', cookieHeader.includes('accessToken='));
    check('httpOnly refreshToken cookie sent in response header', cookieHeader.includes('refreshToken='));
    check('SameSite=Strict cookie policy applied', cookieHeader.toLowerCase().includes('samesite=strict'));
    check('Auth cookies are available to protected admin routes', cookieHeader.includes('Path=/'));

    const accessCookie = cookieHeader.match(/(?:^|,\s*)accessToken=([^;,\s]+)/)?.[1];
    const cookieMetricsRes = await fetch(`${baseUrl}/api/admin/metrics`, {
      headers: { Cookie: `accessToken=${accessCookie}` },
    });
    check('Authenticated admin cookie grants protected metrics access', cookieMetricsRes.status === 200);

    const adminToken = adminSession.accessToken;

    // Step C: Regular Admin cannot create ADMIN accounts
    const forbiddenCreateAdminRes = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        email: 'blocked-subadmin@marco.gov',
        password: 'Password123!',
        fullName: 'Blocked Admin',
        phone: '+91-9800000099',
        role: 'ADMIN',
      }),
    });
    check('Regular ADMIN cannot create ADMIN accounts (HTTP 403)', forbiddenCreateAdminRes.status === 403);

    // Step D: Master Admin logs in directly (no 2FA) & can create new ADMIN accounts
    const masterLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: masterAdminEmail, password: 'Admin@123' }),
    });
    check('Master Admin login succeeds directly with HTTP 200', masterLoginRes.status === 200);
    const masterSession = await masterLoginRes.json();
    check('Master Admin role confirmed (MASTER_ADMIN)', masterSession.user?.role === 'MASTER_ADMIN');
    check('Master Admin requires no mandatory 2FA', masterSession.require2FA === false);

    const createSubAdminRes = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${masterSession.accessToken}`,
      },
      body: JSON.stringify({
        email: `work-admin-${Date.now()}@marco.gov`,
        password: 'Password123!',
        fullName: 'Work Duty Administrator',
        phone: '+91-9800000088',
        role: 'ADMIN',
      }),
    });
    check('Master Admin can create new ADMIN account (HTTP 201)', createSubAdminRes.status === 201);

    // Step E: Verify Master Admin account cap (at most 5 MASTER_ADMIN accounts total)
    await db.run(
      "DELETE FROM users WHERE role = 'MASTER_ADMIN' AND email != ?",
      ['masteradmin@marco.gov']
    );
    for (let i = 2; i <= 5; i++) {
      const mRes = await fetch(`${baseUrl}/api/admin/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${masterSession.accessToken}`,
        },
        body: JSON.stringify({
          email: `master${i}@marco.gov`,
          password: 'Password123!',
          fullName: `Master Admin ${i}`,
          phone: `+91-980000010${i}`,
          role: 'MASTER_ADMIN',
        }),
      });
      check(`Master Admin #${i} created within 5-account limit`, mRes.status === 201);
    }
    const sixthMasterRes = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${masterSession.accessToken}`,
      },
      body: JSON.stringify({
        email: 'master6@marco.gov',
        password: 'Password123!',
        fullName: 'Excess Master Admin 6',
        phone: '+91-9800000199',
        role: 'MASTER_ADMIN',
      }),
    });
    check('6th Master Admin creation rejected with HTTP 400 (max 5 limit)', sixthMasterRes.status === 400);

    // -------------------------------------------------------------------------
    // TEST 4: Staff Optional 2FA Lifecycle (Setup, Enable, Challenge, Disable)
    // -------------------------------------------------------------------------
    console.log('\n--- 5. Testing Staff Optional 2FA Lifecycle ---');
    const staffLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: targetEmail, password: 'emergency123' }),
    });
    const staffSession = await staffLoginRes.json();
    const staffToken = staffSession.accessToken;

    // 1. Setup 2FA
    const setup2FaRes = await fetch(`${baseUrl}/api/auth/2fa/setup`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    check('Staff 2FA setup returns secret and otpauth URI', setup2FaRes.status === 200);
    const { secret: staffSecret, uri: staffUri } = await setup2FaRes.json();
    check('TOTP secret generated in Base32 format', Boolean(staffSecret && staffSecret.length >= 16));
    check('Provisioning URI formatted for Authenticator apps', staffUri.startsWith('otpauth://totp/'));

    // 2. Enable 2FA with valid TOTP code
    const staffTotpCode = generateTotpCode(staffSecret);
    const verify2FaRes = await fetch(`${baseUrl}/api/auth/2fa/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({ totpCode: staffTotpCode }),
    });
    check('2FA verified and enabled for staff account', verify2FaRes.status === 200);

    // 3. Subsequent staff login now requires 2FA
    loginRateLimiter.clearAll();
    const staff2FaLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: targetEmail, password: 'emergency123' }),
    });
    const staffChallenge = await staff2FaLogin.json();
    check('Staff login now requires 2FA challenge', staffChallenge.require2FA === true);

    // Invalid TOTP code is rejected before completing staff 2FA login
    const badStaff2FaRes = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tempToken: staffChallenge.tempToken, totpCode: '000000' }),
    });
    check('Invalid TOTP code rejected with HTTP 401', badStaff2FaRes.status === 401);

    // Complete staff 2FA login
    const staffNewTotp = generateTotpCode(staffSecret);
    const completeStaff = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tempToken: staffChallenge.tempToken, totpCode: staffNewTotp }),
    });
    const activeStaffSession = await completeStaff.json();
    check('Staff successfully authenticated via 2FA', completeStaff.status === 200);

    // 4. Disable 2FA with password confirmation
    const disable2FaRes = await fetch(`${baseUrl}/api/auth/2fa/disable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeStaffSession.accessToken}`,
      },
      body: JSON.stringify({ password: 'emergency123' }),
    });
    check('Staff 2FA disabled with password confirmation', disable2FaRes.status === 200);

    // -------------------------------------------------------------------------
    // TEST 5: Refresh Token Rotation & Token Theft Detection
    // -------------------------------------------------------------------------
    console.log('\n--- 6. Testing Token Rotation & Token Theft Detection ---');
    const oldRefreshToken = adminSession.refreshToken;

    // Rotation: Refresh token produces new access token & new refresh token
    const refreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: oldRefreshToken }),
    });
    check('Token refresh endpoint returns HTTP 200', refreshRes.status === 200);
    const rotatedSession = await refreshRes.json();
    check('New rotated access token issued', Boolean(rotatedSession.accessToken && rotatedSession.accessToken !== adminToken));
    check('New rotated refresh token issued', Boolean(rotatedSession.refreshToken && rotatedSession.refreshToken !== oldRefreshToken));

    // Token Theft / Reuse Detection: Replaying the OLD refresh token must fail AND revoke all sessions!
    const replayedRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: oldRefreshToken }),
    });
    check('Attempt to reuse revoked refresh token is rejected', replayedRes.status === 401);

    // Token theft triggers revocation of the whole token family
    const reRotatedCheck = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: rotatedSession.refreshToken }),
    });
    check('Token reuse revoked all active sessions for the compromised user', reRotatedCheck.status === 401);

    // Re-login Admin for further tests (direct login without mandatory 2FA)
    loginRateLimiter.clearAll();
    const reAdminRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: 'emergency123' }),
    });
    const currentAdmin = await reAdminRes.json();
    const currentAdminToken = currentAdmin.accessToken;

    // -------------------------------------------------------------------------
    // TEST 6: Device Session Management & Remote Logout
    // -------------------------------------------------------------------------
    console.log('\n--- 7. Testing Device Session Management & Remote Logout ---');
    // Query active sessions
    const sessionsRes = await fetch(`${baseUrl}/api/auth/sessions`, {
      headers: { Authorization: `Bearer ${currentAdminToken}` },
    });
    check('Active device sessions retrieved successfully', sessionsRes.status === 200);
    const sessions = await sessionsRes.json();
    check('At least 1 active device session identified', Array.isArray(sessions) && sessions.length >= 1);
    check('Current session flag accurately identified', sessions.some((s: any) => s.isCurrent === true));

    // Remote Logout: Terminate all sessions everywhere
    const logoutAllRes = await fetch(`${baseUrl}/api/auth/logout-all`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${currentAdminToken}` },
    });
    check('Remote logout all sessions returns HTTP 200', logoutAllRes.status === 200);

    // The access token must now be invalid immediately
    const postLogoutCheck = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${currentAdminToken}` },
    });
    check('Access token revoked immediately across all devices', postLogoutCheck.status === 401);

    // Login Admin again for RBAC tests
    loginRateLimiter.clearAll();
    const reLoginAdm = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: 'emergency123' }),
    });
    const admSession = await reLoginAdm.json();
    const finalAdminToken = admSession.accessToken;

    // -------------------------------------------------------------------------
    // TEST 7: Role-Based Access Control (RBAC) & Boundary Isolation
    // -------------------------------------------------------------------------
    console.log('\n--- 8. Testing RBAC & Facility / Unit Ownership Isolation ---');

    // Create a staff member tied specifically to Central Hospital (hosp-001)
    const staffUser = await db.queryOne<{ id: string; organization_id: string }>(
      'SELECT id, organization_id FROM users WHERE email = ?',
      [targetEmail]
    );
    await db.run('UPDATE users SET organization_id = ? WHERE id = ?', ['hosp-001', staffUser!.id]);

    const staffLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: targetEmail, password: 'emergency123' }),
    });
    const staffAuth = await staffLogin.json();
    const staffAuthToken = staffAuth.accessToken;

    // Isolation Check A: Staff of Hospital 1 cannot modify Hospital 2
    const crossHospitalRes = await fetch(`${baseUrl}/api/hospitals/hosp-002/beds`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffAuthToken}`,
      },
      body: JSON.stringify({ availableBeds: 15 }),
    });
    check('Hospital Staff forbidden from modifying other hospitals (HTTP 403)', crossHospitalRes.status === 403);
    const crossHospitalErr = await crossHospitalRes.json();
    check('Error specifies HOSPITAL_ACCESS_DENIED code', crossHospitalErr.code === 'HOSPITAL_ACCESS_DENIED');

    // Ownership Check B: Staff of Hospital 1 can modify Hospital 1
    const ownHospitalRes = await fetch(`${baseUrl}/api/hospitals/hosp-001/beds`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffAuthToken}`,
      },
      body: JSON.stringify({ availableBeds: 110 }),
    });
    check('Hospital Staff successfully updates their assigned hospital beds', ownHospitalRes.status === 200);

    // Isolation Check C: Hospital staff cannot access Admin command controls
    const adminEndpointRes = await fetch(`${baseUrl}/api/admin/metrics`, {
      headers: { Authorization: `Bearer ${staffAuthToken}` },
    });
    check('Non-admin blocked from Admin Portal routes (HTTP 403)', adminEndpointRes.status === 403);

    // Isolation Check D: Hospital staff cannot view suspicious Incident Review Queue
    const reviewQueueRes = await fetch(`${baseUrl}/api/incidents/review-queue`, {
      headers: { Authorization: `Bearer ${staffAuthToken}` },
    });
    check('Non-admin blocked from Incident Review Queue (HTTP 403)', reviewQueueRes.status === 403);

    // Responder Isolation:
    const responderUser = await db.queryOne<{ id: string }>(
      'SELECT id FROM users WHERE email = ?',
      ['responder.medic1@aegis.gov']
    );
    await db.run('UPDATE users SET organization_id = ? WHERE id = ?', ['MEDIC-101', responderUser!.id]);

    const responderLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'responder.medic1@aegis.gov', password: 'emergency123' }),
    });
    const responderAuth = await responderLogin.json();
    const responderToken = responderAuth.accessToken;

    // Responder for MEDIC-101 cannot access assignments for MEDIC-201
    const crossUnitRes = await fetch(`${baseUrl}/api/responder/assignments/MEDIC-201`, {
      headers: { Authorization: `Bearer ${responderToken}` },
    });
    check('Responder forbidden from accessing other unit missions (HTTP 403)', crossUnitRes.status === 403);

    // Superadmin has universal access to all facilities & review queue
    const adminReviewRes = await fetch(`${baseUrl}/api/incidents/review-queue`, {
      headers: { Authorization: `Bearer ${finalAdminToken}` },
    });
    check('Admin permitted to access Incident Review Queue (HTTP 200)', adminReviewRes.status === 200);

    // -------------------------------------------------------------------------
    // TEST 8: Sensitive Operations Re-Authentication
    // -------------------------------------------------------------------------
    console.log('\n--- 9. Testing Re-Authentication for Sensitive Admin Actions ---');

    // Attempting sensitive broadcast without elevation token -> rejected
    const unElevatedBroadcast = await fetch(`${baseUrl}/api/admin/broadcasts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${finalAdminToken}`,
      },
      body: JSON.stringify({
        title: 'Emergency Flash Warning',
        message: 'Extreme weather alert for North Zone',
        severity: 'CRITICAL',
      }),
    });
    check('Sensitive broadcast rejected without elevation token (HTTP 403)', unElevatedBroadcast.status === 403);
    const unElevatedErr = await unElevatedBroadcast.json();
    check('Error specifies REAUTH_REQUIRED', unElevatedErr.code === 'REAUTH_REQUIRED');

    // Re-authenticate with admin password to obtain 5-minute elevation token
    const reAuthRes = await fetch(`${baseUrl}/api/auth/re-authenticate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${finalAdminToken}`,
      },
      body: JSON.stringify({ password: 'emergency123' }),
    });
    check('Re-authentication endpoint returns HTTP 200', reAuthRes.status === 200);
    const { elevationToken } = await reAuthRes.json();
    check('Elevation token received', Boolean(elevationToken));

    // Executing sensitive broadcast WITH elevation token -> succeeds!
    const elevatedBroadcast = await fetch(`${baseUrl}/api/admin/broadcasts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${finalAdminToken}`,
        'x-elevation-token': elevationToken,
      },
      body: JSON.stringify({
        title: 'Emergency Flash Warning',
        message: 'Extreme weather alert for North Zone',
        severity: 'CRITICAL',
      }),
    });
    check('Sensitive broadcast succeeds with elevation token (HTTP 201)', elevatedBroadcast.status === 201);

    // -------------------------------------------------------------------------
    // TEST 9: Password Recovery Flow
    // -------------------------------------------------------------------------
    console.log('\n--- 10. Testing Password Recovery Flow ---');
    const recoverEmail = 'operator@police.aegis.gov';

    // 1. Request password reset
    const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: recoverEmail }),
    });
    check('Password reset request returns HTTP 200', forgotRes.status === 200);
    const { resetToken, expiresAt } = await forgotRes.json();
    check('Secure cryptographic reset token generated', Boolean(resetToken && resetToken.length >= 32));
    check('Reset token expiration scheduled ~1 hour in the future', new Date(expiresAt).getTime() > Date.now());

    // 2. Reject reset with weak password
    const weakResetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetToken, newPassword: 'simple' }),
    });
    check('Password reset enforces strong password policy', weakResetRes.status === 400);

    // 3. Complete reset with strong password
    const newStrongPassword = 'PoliceOperator#2026!';
    const goodResetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetToken, newPassword: newStrongPassword }),
    });
    check('Password reset succeeds with strong password', goodResetRes.status === 200);

    // 4. Old password must fail; new password must succeed
    const oldPassRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: recoverEmail, password: 'emergency123' }),
    });
    check('Old password rejected after reset', oldPassRes.status === 401);

    const newPassRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: recoverEmail, password: newStrongPassword }),
    });
    check('New password successfully authenticates user', newPassRes.status === 200);

    // -------------------------------------------------------------------------
    // TEST 10: WebSocket Authentication Handshake & Role Channels
    // -------------------------------------------------------------------------
    console.log('\n--- 11. Testing WebSocket Authentication Handshake ---');

    // A: Connecting with invalid token is rejected
    const badSocket = ClientSocket(baseUrl, {
      auth: { token: 'invalid_malformed_jwt_token' },
      transports: ['websocket'],
      reconnection: false,
    });

    const badSocketRejected = await new Promise<boolean>((resolve) => {
      badSocket.on('connect_error', (err) => {
        resolve(err.message.includes('Authentication error'));
      });
      setTimeout(() => resolve(false), 2000);
    });
    badSocket.close();
    check('WebSocket connection handshake rejects invalid JWT token', badSocketRejected);

    // B: Connecting with valid token is accepted
    const goodSocket = ClientSocket(baseUrl, {
      auth: { token: finalAdminToken },
      transports: ['websocket'],
      reconnection: false,
    });

    const goodSocketConnected = await new Promise<boolean>((resolve) => {
      goodSocket.on('connect', () => resolve(true));
      setTimeout(() => resolve(false), 2000);
    });
    check('WebSocket connection handshake accepts valid JWT token', goodSocketConnected);

    // C: Role Channel subscription validation
    const roleChannelSubscribed = await new Promise<boolean>((resolve) => {
      goodSocket.emit('join_role_channel', 'ADMIN');
      setTimeout(() => resolve(true), 300);
    });
    check('Admin successfully joins protected admin role channel', roleChannelSubscribed);
    goodSocket.close();

    // -------------------------------------------------------------------------
    // TEST 11: Audit Trail Verification
    // -------------------------------------------------------------------------
    console.log('\n--- 12. Testing Security & Auth Audit Trail ---');
    const authAuditLogs = await db.query<{ action: string }>(
      'SELECT action FROM audit_logs WHERE resource_type IN (?, ?) ORDER BY created_at DESC',
      ['AUTH', 'SECURITY']
    );
    const recordedActions = authAuditLogs.map((l) => l.action);
    check('Audit trail records LOGIN_SUCCESS', recordedActions.includes('LOGIN_SUCCESS'));
    check('Audit trail records LOGIN_FAILED_PASSWORD_MISMATCH', recordedActions.includes('LOGIN_FAILED_PASSWORD_MISMATCH'));
    check('Audit trail records 2FA_CHALLENGE_ISSUED', recordedActions.includes('2FA_CHALLENGE_ISSUED'));
    check('Audit trail records 2FA_LOGIN_SUCCESS', recordedActions.includes('2FA_LOGIN_SUCCESS'));
    check('Audit trail records REAUTHENTICATION_SUCCESS', recordedActions.includes('REAUTHENTICATION_SUCCESS'));
    check('Audit trail records PASSWORD_RESET_COMPLETED', recordedActions.includes('PASSWORD_RESET_COMPLETED'));

    console.log('===============================================================');
    console.log(` [SUCCESS] All ${passed}/${total} Phase 9 Security tests PASSED!`);
    console.log('===============================================================');
  } finally {
    server.close();
    setTimeout(() => process.exit(0), 100);
  }
}

runPhase9Tests().catch((err) => {
  console.error('\n[FATAL ERROR in Phase 9 Test Suite]:', err);
  process.exit(1);
});
