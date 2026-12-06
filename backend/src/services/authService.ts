import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { db } from '../db/index.js';
import { config } from '../config/index.js';
import { adminService } from './adminService.js';
import { User, UserRole } from '@emergency/shared';

// Base32 Alphabet for RFC 6238 TOTP
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(str: string): Buffer {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpCode(secretBase32: string, timeStep = Math.floor(Date.now() / 1000 / 30)): string {
  const key = base32Decode(secretBase32);
  const timeBuf = Buffer.alloc(8);
  timeBuf.writeBigInt64BE(BigInt(timeStep));

  const hmac = crypto.createHmac('sha1', key).update(timeBuf).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = (binary % 1_000_000).toString().padStart(6, '0');
  return otp;
}

export function verifyTotpToken(secretBase32: string, token: string, window = 1): boolean {
  if (!secretBase32 || !token) return false;
  const cleanToken = token.trim();
  if (cleanToken.length !== 6) return false;

  const currentStep = Math.floor(Date.now() / 1000 / 30);
  for (let step = currentStep - window; step <= currentStep + window; step++) {
    const expected = generateTotpCode(secretBase32, step);
    if (crypto.timingSafeEqual(Buffer.from(cleanToken), Buffer.from(expected))) {
      return true;
    }
  }
  return false;
}

export interface AuthTokenPayload {
  userId: string;
  email: string;
  fullName: string;
  role: UserRole;
  organizationId?: string;
  sessionId: string;
}

export interface SessionInfo {
  id: string;
  userId: string;
  deviceId?: string;
  deviceName?: string;
  ipAddress?: string;
  userAgent?: string;
  createdAt: string;
  expiresAt: string;
  isCurrent?: boolean;
}

export class AuthService {
  // ---------------------------------------------------------------------------
  // 1. Password Policy & Verification
  // ---------------------------------------------------------------------------
  public validatePasswordStrength(password: string): { valid: boolean; reasons: string[] } {
    const reasons: string[] = [];
    if (!password || password.length < 8) {
      reasons.push('Password must be at least 8 characters long');
    }
    if (!/[A-Z]/.test(password)) {
      reasons.push('Password must contain at least one uppercase letter (A-Z)');
    }
    if (!/[a-z]/.test(password)) {
      reasons.push('Password must contain at least one lowercase letter (a-z)');
    }
    if (!/[0-9]/.test(password)) {
      reasons.push('Password must contain at least one numeric digit (0-9)');
    }
    if (!/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password)) {
      reasons.push('Password must contain at least one special character (!@#$%^&*...)');
    }
    return {
      valid: reasons.length === 0,
      reasons,
    };
  }

  // ---------------------------------------------------------------------------
  // 2. 2FA (TOTP) Secret Generation & Verification
  // ---------------------------------------------------------------------------
  public generateTotpSecret(userEmail: string): { secret: string; uri: string } {
    const randomBytes = crypto.randomBytes(20);
    const secret = base32Encode(randomBytes);
    return { secret, uri: this.createTotpUri(secret, userEmail) };
  }

  private createTotpUri(secret: string, userEmail: string): string {
    const issuer = 'Aegis Emergency Grid';
    return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(userEmail)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
  }

  public verifyTotp(secret: string, token: string): boolean {
    return verifyTotpToken(secret, token);
  }

  public async setup2FA(userId: string): Promise<{ secret: string; uri: string }> {
    const user = await db.queryOne('SELECT * FROM users WHERE id = ?', [userId]);
    if (!user) throw new Error('User not found');
    const { secret, uri } = this.generateTotpSecret(user.email);

    await db.run('UPDATE users SET two_factor_secret = ? WHERE id = ?', [secret, userId]);

    await adminService.logAudit({
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: '2FA_SETUP_INITIATED',
      resourceType: 'SECURITY',
      resourceId: user.id,
    });

    return { secret, uri };
  }

  public async verifyAndEnable2FA(userId: string, totpCode: string): Promise<boolean> {
    const user = await db.queryOne('SELECT * FROM users WHERE id = ?', [userId]);
    if (!user || !user.two_factor_secret) {
      throw new Error('No pending 2FA secret found. Please initiate 2FA setup first.');
    }

    const isValid = this.verifyTotp(user.two_factor_secret, totpCode);
    if (!isValid) {
      throw new Error('Invalid 2FA code. Please verify the code in your authenticator app.');
    }

    await db.run('UPDATE users SET is_2fa_enabled = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
      db.bool(true),
      userId,
    ]);

    await adminService.logAudit({
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: '2FA_ENABLED',
      resourceType: 'SECURITY',
      resourceId: user.id,
    });

    return true;
  }

  public async disable2FA(userId: string, passwordVerify: string): Promise<boolean> {
    const user = await db.queryOne('SELECT * FROM users WHERE id = ?', [userId]);
    if (!user) throw new Error('User not found');

    if (user.role === 'ADMIN') {
      throw new Error('2FA is strictly mandatory for Administrator accounts and cannot be disabled.');
    }

    const isMatch = await bcrypt.compare(passwordVerify, user.password_hash);
    if (!isMatch) {
      throw new Error('Invalid password. Re-authentication failed.');
    }

    await db.run(
      'UPDATE users SET is_2fa_enabled = ?, two_factor_secret = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [db.bool(false), userId]
    );

    await adminService.logAudit({
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: '2FA_DISABLED',
      resourceType: 'SECURITY',
      resourceId: user.id,
      status: 'WARNING',
    });

    return true;
  }

  // ---------------------------------------------------------------------------
  // 3. User Registration & Authentication Pipeline (Brute-Force & Lockout Guard)
  // ---------------------------------------------------------------------------
  public formatSafeUser(user: any, lastLoginAtOverride?: string): Omit<User, 'passwordHash' | 'twoFactorSecret'> {
    return {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      phone: user.phone,
      role: user.role as UserRole,
      organizationId: user.organization_id,
      is2FAEnabled: Boolean(user.is_2fa_enabled),
      failedLoginAttempts: Number(user.failed_login_attempts || 0),
      isActive: Boolean(user.is_active),
      isVerified: Boolean(user.is_verified),
      verificationStatus: (user.verification_status || (user.is_verified ? 'VERIFIED' : 'PENDING')) as
        | 'PENDING'
        | 'VERIFIED'
        | 'REJECTED',
      verifiedAt: user.verified_at || undefined,
      verifiedBy: user.verified_by || undefined,
      lastLoginAt: lastLoginAtOverride || user.last_login_at,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    };
  }

  public async registerCitizen(
    data: {
      fullName: string;
      email: string;
      phone: string;
      password: string;
    },
    options?: {
      ipAddress?: string;
      userAgent?: string;
      deviceId?: string;
      deviceName?: string;
    }
  ): Promise<{
    require2FA: false;
    user: Omit<User, 'passwordHash' | 'twoFactorSecret'>;
    accessToken: string;
    refreshToken: string;
    sessionId: string;
  }> {
    const cleanEmail = data.email.toLowerCase().trim();
    const existing = await db.queryOne('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existing) {
      throw new Error('An account with this email already exists. Please sign in instead.');
    }

    const id = `usr-cit-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const passwordHash = await bcrypt.hash(data.password, 10);
    const nowIso = new Date().toISOString();

    await db.run(
      `INSERT INTO users (
        id, email, password_hash, full_name, phone, role, organization_id,
        is_2fa_enabled, failed_login_attempts, is_active, is_verified, verification_status,
        last_login_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        cleanEmail,
        passwordHash,
        data.fullName.trim(),
        data.phone.trim(),
        'CITIZEN',
        null,
        db.bool(false),
        0,
        db.bool(true),
        db.bool(false),
        'PENDING',
        nowIso,
        nowIso,
        nowIso,
      ]
    );

    const created = await db.queryOne('SELECT * FROM users WHERE id = ?', [id]);
    if (!created) {
      throw new Error('Failed to create citizen account');
    }

    const { accessToken, refreshToken, sessionId } = await this.createSession(created, options);

    await adminService.logAudit({
      userId: created.id,
      userEmail: created.email,
      userRole: 'CITIZEN',
      action: 'CITIZEN_REGISTERED',
      resourceType: 'AUTH',
      resourceId: created.id,
      ipAddress: options?.ipAddress || '127.0.0.1',
      userAgent: options?.userAgent || 'MARCO-Citizen-App/1.0',
      newState: { fullName: created.full_name, phone: created.phone, verificationStatus: 'PENDING' },
      status: 'SUCCESS',
    });

    return {
      require2FA: false,
      user: this.formatSafeUser(created, nowIso),
      accessToken,
      refreshToken,
      sessionId,
    };
  }

  public async login(
    email: string,
    password: string,
    options?: {
      totpCode?: string;
      ipAddress?: string;
      userAgent?: string;
      deviceId?: string;
      deviceName?: string;
    }
  ): Promise<
    | {
        require2FA: true;
        tempToken: string;
        user: { id: string; email: string; role: UserRole };
        setupUri?: string;
      }
    | {
        require2FA: false;
        user: Omit<User, 'passwordHash' | 'twoFactorSecret'>;
        accessToken: string;
        refreshToken: string;
        sessionId: string;
      }
  > {
    const cleanEmail = email.toLowerCase().trim();
    const user = await db.queryOne('SELECT * FROM users WHERE email = ?', [cleanEmail]);
    const ip = options?.ipAddress || '127.0.0.1';
    const ua = options?.userAgent || 'Aegis-WebClient/1.0';

    if (!user) {
      await adminService.logAudit({
        userEmail: cleanEmail,
        action: 'LOGIN_FAILED_UNKNOWN_USER',
        resourceType: 'AUTH',
        ipAddress: ip,
        userAgent: ua,
        status: 'WARNING',
      });
      throw new Error('Invalid email or password.');
    }

    if (!user.is_active) {
      await adminService.logAudit({
        userId: user.id,
        userEmail: user.email,
        userRole: user.role,
        action: 'LOGIN_FAILED_ACCOUNT_DISABLED',
        resourceType: 'AUTH',
        ipAddress: ip,
        userAgent: ua,
        status: 'WARNING',
      });
      throw new Error('Account has been deactivated. Please contact an administrator.');
    }

    const now = new Date();
    if (user.lockout_until) {
      const lockoutDate = new Date(user.lockout_until);
      if (lockoutDate > now) {
        const remainingMinutes = Math.ceil((lockoutDate.getTime() - now.getTime()) / 60000);
        await adminService.logAudit({
          userId: user.id,
          userEmail: user.email,
          userRole: user.role,
          action: 'LOGIN_BLOCKED_ACCOUNT_LOCKED',
          resourceType: 'AUTH',
          ipAddress: ip,
          userAgent: ua,
          status: 'FAILURE',
        });
        throw new Error(`Account locked due to repeated failed login attempts. Try again in ${remainingMinutes} minute(s).`);
      }
    }

    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      const failedAttempts = (user.failed_login_attempts || 0) + 1;
      let lockoutSql = '';
      const params: any[] = [failedAttempts];

      if (failedAttempts >= config.security.lockoutMaxAttempts) {
        const lockoutUntil = new Date(now.getTime() + config.security.lockoutDurationMinutes * 60000).toISOString();
        lockoutSql = ', lockout_until = ?';
        params.push(lockoutUntil);
      }
      params.push(user.id);

      await db.run(`UPDATE users SET failed_login_attempts = ? ${lockoutSql} WHERE id = ?`, params);

      await adminService.logAudit({
        userId: user.id,
        userEmail: user.email,
        userRole: user.role,
        action: 'LOGIN_FAILED_PASSWORD_MISMATCH',
        resourceType: 'AUTH',
        ipAddress: ip,
        userAgent: ua,
        status: 'WARNING',
      });

      const remaining = Math.max(0, config.security.lockoutMaxAttempts - failedAttempts);
      if (remaining === 0) {
        throw new Error(`Account locked for ${config.security.lockoutDurationMinutes} minutes due to 5 failed attempts.`);
      }
      throw new Error(`Invalid email or password. ${remaining} attempt(s) remaining before account lockout.`);
    }

    const is2FaRequired = Boolean(user.is_2fa_enabled) || user.role === 'ADMIN';

    if (is2FaRequired) {
      if (!options?.totpCode) {
        if (!user.two_factor_secret) {
          const { secret } = this.generateTotpSecret(user.email);
          if (user.role === 'ADMIN') {
            await db.run('UPDATE users SET two_factor_secret = ?, is_2fa_enabled = ? WHERE id = ?', [
              secret,
              db.bool(false),
              user.id,
            ]);
            user.is_2fa_enabled = false;
          } else {
            await db.run('UPDATE users SET two_factor_secret = ? WHERE id = ?', [secret, user.id]);
          }
          user.two_factor_secret = secret;
        }

        const tempToken = jwt.sign(
          { userId: user.id, email: user.email, purpose: '2FA_CHALLENGE' },
          config.jwt.secret,
          { expiresIn: '5m' }
        );

        await adminService.logAudit({
          userId: user.id,
          userEmail: user.email,
          userRole: user.role,
          action: '2FA_CHALLENGE_ISSUED',
          resourceType: 'AUTH',
          ipAddress: ip,
          userAgent: ua,
        });

        return {
          require2FA: true,
          tempToken,
          user: { id: user.id, email: user.email, role: user.role as UserRole },
          ...(user.role === 'ADMIN' && !user.is_2fa_enabled
            ? { setupUri: this.createTotpUri(user.two_factor_secret, user.email) }
            : {}),
        };
      }

      if (!user.two_factor_secret) {
        throw new Error('2FA secret is not configured for this account. Contact system administrator.');
      }

      const isTotpValid = this.verifyTotp(user.two_factor_secret, options.totpCode);
      if (!isTotpValid) {
        await adminService.logAudit({
          userId: user.id,
          userEmail: user.email,
          userRole: user.role,
          action: 'LOGIN_FAILED_INVALID_2FA',
          resourceType: 'AUTH',
          ipAddress: ip,
          userAgent: ua,
          status: 'WARNING',
        });
        throw new Error('Invalid 2FA code. Please verify the code on your authenticator device.');
      }
    }

    const nowIso = now.toISOString();
    await db.run('UPDATE users SET failed_login_attempts = 0, lockout_until = NULL, last_login_at = ? WHERE id = ?', [
      nowIso,
      user.id,
    ]);

    const { accessToken, refreshToken, sessionId } = await this.createSession(user, options);

    await adminService.logAudit({
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: 'LOGIN_SUCCESS',
      resourceType: 'AUTH',
      ipAddress: ip,
      userAgent: ua,
      status: 'SUCCESS',
    });

    const safeUser = this.formatSafeUser(user, nowIso);
    safeUser.failedLoginAttempts = 0;

    return {
      require2FA: false,
      user: safeUser,
      accessToken,
      refreshToken,
      sessionId,
    };
  }

  public async complete2FaLogin(
    tempToken: string,
    totpCode: string,
    options?: {
      ipAddress?: string;
      userAgent?: string;
      deviceId?: string;
      deviceName?: string;
    }
  ): Promise<{
    user: Omit<User, 'passwordHash' | 'twoFactorSecret'>;
    accessToken: string;
    refreshToken: string;
    sessionId: string;
  }> {
    let decoded: any;
    try {
      decoded = jwt.verify(tempToken, config.jwt.secret);
      if (decoded.purpose !== '2FA_CHALLENGE') {
        throw new Error('Invalid token purpose');
      }
    } catch {
      throw new Error('2FA session expired. Please log in again.');
    }

    const user = await db.queryOne('SELECT * FROM users WHERE id = ?', [decoded.userId]);
    if (!user || !user.is_active) {
      throw new Error('User not found or deactivated');
    }

    if (!user.two_factor_secret) {
      throw new Error('2FA secret is not configured');
    }

    const isTotpValid = this.verifyTotp(user.two_factor_secret, totpCode);
    if (!isTotpValid) {
      await adminService.logAudit({
        userId: user.id,
        userEmail: user.email,
        userRole: user.role,
        action: '2FA_CHALLENGE_FAILED',
        resourceType: 'AUTH',
        ipAddress: options?.ipAddress || '127.0.0.1',
        status: 'WARNING',
      });
      throw new Error('Invalid 2FA code. Please verify the code on your authenticator device.');
    }

    if (user.role === 'ADMIN' && !user.is_2fa_enabled) {
      await db.run('UPDATE users SET is_2fa_enabled = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
        db.bool(true),
        user.id,
      ]);
      user.is_2fa_enabled = true;
    }

    const nowIso = new Date().toISOString();
    await db.run('UPDATE users SET failed_login_attempts = 0, lockout_until = NULL, last_login_at = ? WHERE id = ?', [
      nowIso,
      user.id,
    ]);

    const { accessToken, refreshToken, sessionId } = await this.createSession(user, options);

    await adminService.logAudit({
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: '2FA_LOGIN_SUCCESS',
      resourceType: 'AUTH',
      ipAddress: options?.ipAddress || '127.0.0.1',
      status: 'SUCCESS',
    });

    const safeUser = this.formatSafeUser(user, nowIso);
    safeUser.failedLoginAttempts = 0;

    return {
      user: safeUser,
      accessToken,
      refreshToken,
      sessionId,
    };
  }

  // ---------------------------------------------------------------------------
  // 4. Session & Refresh Token Rotation Pipeline
  // ---------------------------------------------------------------------------
  public async createSession(
    user: any,
    options?: {
      ipAddress?: string;
      userAgent?: string;
      deviceId?: string;
      deviceName?: string;
    }
  ): Promise<{ accessToken: string; refreshToken: string; sessionId: string }> {
    const sessionId = `sess-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const refreshToken = crypto.randomBytes(40).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const nowIso = new Date().toISOString();

    await db.run(
      `INSERT INTO refresh_tokens (
        id, user_id, token_hash, device_id, device_name, ip_address, user_agent, is_revoked, expires_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sessionId,
        user.id,
        tokenHash,
        options?.deviceId || null,
        options?.deviceName || 'Standard Terminal',
        options?.ipAddress || '127.0.0.1',
        options?.userAgent || 'Aegis-Client/1.0',
        db.bool(false),
        expiresAt,
        nowIso,
      ]
    );

    const tokenPayload: AuthTokenPayload = {
      userId: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role as UserRole,
      organizationId: user.organization_id || undefined,
      sessionId,
    };

    const accessToken = jwt.sign(tokenPayload, config.jwt.secret, {
      expiresIn: config.jwt.expiresIn as any,
    });

    return { accessToken, refreshToken, sessionId };
  }

  public async rotateRefreshToken(
    oldRefreshToken: string,
    options?: { ipAddress?: string; userAgent?: string }
  ): Promise<{ accessToken: string; refreshToken: string }> {
    if (!oldRefreshToken) {
      throw new Error('Refresh token is required');
    }

    const tokenHash = crypto.createHash('sha256').update(oldRefreshToken).digest('hex');
    const row = await db.queryOne('SELECT * FROM refresh_tokens WHERE token_hash = ?', [tokenHash]);

    if (!row) {
      throw new Error('Invalid refresh token');
    }

    const now = new Date();

    if (Boolean(row.is_revoked)) {
      await db.run('UPDATE refresh_tokens SET is_revoked = ?, revoked_at = ? WHERE user_id = ?', [
        db.bool(true),
        now.toISOString(),
        row.user_id,
      ]);

      await adminService.logAudit({
        userId: row.user_id,
        action: 'SECURITY_ALERT_REFRESH_TOKEN_THEFT_DETECTED',
        resourceType: 'AUTH',
        resourceId: row.id,
        ipAddress: options?.ipAddress || '127.0.0.1',
        status: 'FAILURE',
      });

      throw new Error('Security Alert: Refresh token reuse detected. All active sessions have been invalidated.');
    }

    if (new Date(row.expires_at) < now) {
      throw new Error('Refresh token expired. Please log in again.');
    }

    const nowIso = now.toISOString();
    const user = await db.queryOne('SELECT * FROM users WHERE id = ?', [row.user_id]);
    if (!user || !user.is_active) {
      throw new Error('User account not found or deactivated');
    }

    const newRefreshToken = crypto.randomBytes(40).toString('hex');
    const newTokenHash = crypto.createHash('sha256').update(newRefreshToken).digest('hex');
    const newSessionId = `sess-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const newExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    await db.transaction(async (tx) => {
      await tx.run('UPDATE refresh_tokens SET is_revoked = ?, revoked_at = ? WHERE id = ?', [
        db.bool(true),
        nowIso,
        row.id,
      ]);

      await tx.run(
        `INSERT INTO refresh_tokens (
          id, user_id, token_hash, device_id, device_name, ip_address, user_agent, is_revoked, expires_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newSessionId,
          user.id,
          newTokenHash,
          row.device_id,
          row.device_name,
          options?.ipAddress || row.ip_address,
          options?.userAgent || row.user_agent,
          db.bool(false),
          newExpiresAt,
          nowIso,
        ]
      );
    });

    const tokenPayload: AuthTokenPayload = {
      userId: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role as UserRole,
      organizationId: user.organization_id || undefined,
      sessionId: newSessionId,
    };

    const accessToken = jwt.sign(tokenPayload, config.jwt.secret, {
      expiresIn: config.jwt.expiresIn as any,
    });

    return { accessToken, refreshToken: newRefreshToken };
  }

  public async logout(refreshToken?: string): Promise<void> {
    if (!refreshToken) return;
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    await db.run('UPDATE refresh_tokens SET is_revoked = ?, revoked_at = ? WHERE token_hash = ?', [
      db.bool(true),
      new Date().toISOString(),
      tokenHash,
    ]);
  }

  public async logoutAll(userId: string): Promise<void> {
    await db.run('UPDATE refresh_tokens SET is_revoked = ?, revoked_at = ? WHERE user_id = ?', [
      db.bool(true),
      new Date().toISOString(),
      userId,
    ]);
    await adminService.logAudit({
      userId,
      action: 'LOGOUT_ALL_SESSIONS',
      resourceType: 'AUTH',
      resourceId: userId,
    });
  }

  public async getUserSessions(userId: string, currentSessionId?: string): Promise<SessionInfo[]> {
    const rows = await db.query(
      'SELECT * FROM refresh_tokens WHERE user_id = ? AND is_revoked = ? AND expires_at > ? ORDER BY created_at DESC',
      [userId, db.bool(false), new Date().toISOString()]
    );

    return rows.map((r: any) => ({
      id: r.id,
      userId: r.user_id,
      deviceId: r.device_id,
      deviceName: r.device_name,
      ipAddress: r.ip_address,
      userAgent: r.user_agent,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      isCurrent: r.id === currentSessionId,
    }));
  }

  public async revokeSession(sessionId: string, userId: string): Promise<boolean> {
    const row = await db.queryOne('SELECT id FROM refresh_tokens WHERE id = ? AND user_id = ?', [sessionId, userId]);
    if (!row) return false;

    await db.run('UPDATE refresh_tokens SET is_revoked = ?, revoked_at = ? WHERE id = ?', [
      db.bool(true),
      new Date().toISOString(),
      sessionId,
    ]);
    return true;
  }

  // ---------------------------------------------------------------------------
  // 5. Secure Password Recovery Flow
  // ---------------------------------------------------------------------------
  public async requestPasswordReset(email: string): Promise<{ resetToken: string; expiresAt: string }> {
    const cleanEmail = email.toLowerCase().trim();
    const user = await db.queryOne('SELECT * FROM users WHERE email = ?', [cleanEmail]);
    if (!user) {
      return {
        resetToken: crypto.randomBytes(32).toString('hex'),
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      };
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    const id = `pwd-reset-${Date.now()}`;
    const expiresAt = new Date(Date.now() + 3600000).toISOString();

    await db.run(
      `INSERT INTO password_resets (id, user_id, token_hash, expires_at, is_used) VALUES (?, ?, ?, ?, ?)`,
      [id, user.id, tokenHash, expiresAt, db.bool(false)]
    );

    await adminService.logAudit({
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: 'PASSWORD_RESET_REQUESTED',
      resourceType: 'AUTH',
      resourceId: id,
    });

    return { resetToken, expiresAt };
  }

  public async resetPasswordWithToken(resetToken: string, newPassword: string): Promise<boolean> {
    const policy = this.validatePasswordStrength(newPassword);
    if (!policy.valid) {
      throw new Error(`Password does not meet security requirements: ${policy.reasons.join(', ')}`);
    }

    const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    const row = await db.queryOne('SELECT * FROM password_resets WHERE token_hash = ? AND is_used = ?', [
      tokenHash,
      db.bool(false),
    ]);

    if (!row) {
      throw new Error('Invalid or expired password reset token.');
    }

    if (new Date(row.expires_at) < new Date()) {
      throw new Error('Password reset token has expired. Please request a new one.');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const nowIso = new Date().toISOString();

    await db.transaction(async (tx) => {
      await tx.run(
        'UPDATE users SET password_hash = ?, failed_login_attempts = 0, lockout_until = NULL, updated_at = ? WHERE id = ?',
        [passwordHash, nowIso, row.user_id]
      );

      await tx.run('UPDATE password_resets SET is_used = ? WHERE id = ?', [db.bool(true), row.id]);
    });

    await this.logoutAll(row.user_id);

    await adminService.logAudit({
      userId: row.user_id,
      action: 'PASSWORD_RESET_COMPLETED',
      resourceType: 'AUTH',
      resourceId: row.id,
    });

    return true;
  }

  // ---------------------------------------------------------------------------
  // 6. Re-Authentication for Sensitive Operations
  // ---------------------------------------------------------------------------
  public async reauthenticate(userId: string, password: string): Promise<{ elevationToken: string }> {
    const user = await db.queryOne('SELECT * FROM users WHERE id = ?', [userId]);
    if (!user) throw new Error('User not found');

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      await adminService.logAudit({
        userId: user.id,
        userEmail: user.email,
        userRole: user.role,
        action: 'REAUTHENTICATION_FAILED',
        resourceType: 'SECURITY',
        status: 'WARNING',
      });
      throw new Error('Re-authentication failed. Incorrect password.');
    }

    const elevationToken = jwt.sign(
      { userId: user.id, role: user.role, purpose: 'ADMIN_SENSITIVE_ACTION' },
      config.jwt.secret,
      { expiresIn: '5m' }
    );

    await adminService.logAudit({
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: 'REAUTHENTICATION_SUCCESS',
      resourceType: 'SECURITY',
      status: 'SUCCESS',
    });

    return { elevationToken };
  }

  public verifyElevationToken(elevationToken: string, userId: string): boolean {
    try {
      const decoded: any = jwt.verify(elevationToken, config.jwt.secret);
      return decoded.userId === userId && decoded.purpose === 'ADMIN_SENSITIVE_ACTION';
    } catch {
      return false;
    }
  }

  public async verifyAccessToken(token: string): Promise<AuthTokenPayload | null> {
    try {
      const decoded = jwt.verify(token, config.jwt.secret) as AuthTokenPayload;
      if (decoded.sessionId) {
        const sess = await db.queryOne<{ is_revoked: number | boolean }>(
          'SELECT is_revoked FROM refresh_tokens WHERE id = ?',
          [decoded.sessionId]
        );
        if (sess && Boolean(sess.is_revoked)) {
          return null;
        }
      }
      return decoded;
    } catch {
      return null;
    }
  }

  // Helper to parse cookies from header
  public parseCookies(cookieHeader?: string): Record<string, string> {
    const cookies: Record<string, string> = {};
    if (!cookieHeader) return cookies;
    cookieHeader.split(';').forEach((part) => {
      const [name, ...rest] = part.trim().split('=');
      if (name) {
        cookies[name] = decodeURIComponent(rest.join('='));
      }
    });
    return cookies;
  }
}

export const authService = new AuthService();
