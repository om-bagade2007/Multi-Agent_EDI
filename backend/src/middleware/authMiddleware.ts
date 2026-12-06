import { Request, Response, NextFunction } from 'express';
import { UserRole } from '@emergency/shared';
import { authService, AuthTokenPayload } from '../services/authService.js';
import { config } from '../config/index.js';

// Augment Express Request interface with authenticated user payload
declare global {
  namespace Express {
    interface Request {
      user?: AuthTokenPayload;
    }
  }
}

/**
 * Extract JWT access token from cookies or Authorization header
 */
export function extractToken(req: Request): string | null {
  // 1. Check parsed cookies header (httpOnly cookies)
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const cookies = authService.parseCookies(cookieHeader);
    if (cookies.accessToken) {
      return cookies.accessToken;
    }
  }

  // 2. Check req.cookies if express cookie middleware is used
  if ((req as any).cookies?.accessToken) {
    return (req as any).cookies.accessToken;
  }

  // 3. Check Authorization header: Bearer <token>
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7).trim();
  }

  return null;
}

/**
 * Middleware: Enforces user authentication via JWT access token.
 */
export async function authenticateUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractToken(req);

    if (!token) {
      res.status(401).json({
        error: 'Unauthorized: Authentication token is required.',
        code: 'AUTH_TOKEN_MISSING',
      });
      return;
    }

    const payload = await authService.verifyAccessToken(token);
    if (!payload) {
      res.status(401).json({
        error: 'Unauthorized: Invalid, expired, or revoked access token.',
        code: 'AUTH_TOKEN_INVALID',
      });
      return;
    }

    req.user = payload;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Middleware: Optional user authentication (doesn't reject if unauthenticated).
 */
export async function optionalAuthenticateUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractToken(req);
    if (token) {
      const payload = await authService.verifyAccessToken(token);
      if (payload) {
        req.user = payload;
      }
    }
    next();
  } catch {
    next();
  }
}

export function isAdminRole(role?: string | null): boolean {
  return role === 'ADMIN' || role === 'MASTER_ADMIN';
}

export function isMasterAdminRole(role?: string | null): boolean {
  return role === 'MASTER_ADMIN';
}

/**
 * Middleware: Role-Based Access Control (RBAC)
 * Allows access if the user's role is in the allowed list or if the user is an ADMIN / MASTER_ADMIN.
 */
export function authorizeRoles(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        error: 'Unauthorized: Authentication required.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    if (isAdminRole(req.user.role) || roles.includes(req.user.role)) {
      next();
      return;
    }

    res.status(403).json({
      error: `Forbidden: Access requires one of [${roles.join(', ')}]. Your role is ${req.user.role}.`,
      code: 'FORBIDDEN_ROLE',
    });
  };
}

/**
 * Middleware: Enforce Administrator Privileges (ADMIN or MASTER_ADMIN)
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized: Authentication required.', code: 'AUTH_REQUIRED' });
    return;
  }

  if (!isAdminRole(req.user.role)) {
    res.status(403).json({ error: 'Forbidden: Administrator privileges required.', code: 'ADMIN_REQUIRED' });
    return;
  }

  next();
}

/**
 * Middleware: Enforce Master Administrator Privileges (MASTER_ADMIN only)
 */
export function requireMasterAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized: Authentication required.', code: 'AUTH_REQUIRED' });
    return;
  }

  if (!isMasterAdminRole(req.user.role)) {
    res.status(403).json({
      error: 'Forbidden: Master Administrator privileges required.',
      code: 'MASTER_ADMIN_REQUIRED',
    });
    return;
  }

  next();
}

/**
 * Middleware: Hospital Ownership Isolation
 * Ensures a HOSPITAL_STAFF user can only update beds for their own assigned hospital.
 */
export function requireHospitalOwnership(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized: Authentication required.', code: 'AUTH_REQUIRED' });
    return;
  }

  // Superadmins have universal facility access
  if (isAdminRole(req.user.role)) {
    next();
    return;
  }

  const hospitalId = req.params.id || req.params.hospitalId || req.body?.hospitalId;

  if (req.user.role === 'HOSPITAL_STAFF') {
    if (!req.user.organizationId || req.user.organizationId !== hospitalId) {
      res.status(403).json({
        error: 'Forbidden: Hospital staff can only view and update bed inventory for their assigned institution.',
        code: 'HOSPITAL_ACCESS_DENIED',
        assignedHospital: req.user.organizationId || 'NONE',
        targetHospital: hospitalId,
      });
      return;
    }
    next();
    return;
  }

  res.status(403).json({
    error: 'Forbidden: Hospital staff or administrator role required.',
    code: 'INSUFFICIENT_PRIVILEGES',
  });
}

/**
 * Middleware: Responder Unit Ownership Isolation
 * Ensures a RESPONDER can only view/update their own assigned unit.
 */
export function requireResponderOwnership(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized: Authentication required.', code: 'AUTH_REQUIRED' });
    return;
  }

  // Superadmins have universal access
  if (isAdminRole(req.user.role)) {
    next();
    return;
  }

  const unitId = req.params.unitId || req.body?.unitId || req.params.id;

  if (req.user.role === 'RESPONDER') {
    if (!req.user.organizationId || req.user.organizationId !== unitId) {
      res.status(403).json({
        error: 'Forbidden: Responders may only access and update missions for their assigned response unit.',
        code: 'RESPONDER_ACCESS_DENIED',
        assignedUnit: req.user.organizationId || 'NONE',
        targetUnit: unitId,
      });
      return;
    }
    next();
    return;
  }

  res.status(403).json({
    error: 'Forbidden: Responder or administrator role required.',
    code: 'INSUFFICIENT_PRIVILEGES',
  });
}

/**
 * Middleware: Re-Authentication Check for Sensitive Administrative Operations
 * Validates a short-lived (5m) elevation token.
 */
export function requireReauthentication(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized: Authentication required.', code: 'AUTH_REQUIRED' });
    return;
  }

  const elevationToken =
    (req.headers['x-elevation-token'] as string) || req.body?.elevationToken;

  if (!elevationToken) {
    res.status(403).json({
      error: 'Re-authentication required: Sensitive administrative action requires an elevation token.',
      code: 'REAUTH_REQUIRED',
    });
    return;
  }

  const isValid = authService.verifyElevationToken(elevationToken, req.user.userId);
  if (!isValid) {
    res.status(403).json({
      error: 'Forbidden: Invalid or expired elevation token. Please re-authenticate.',
      code: 'REAUTH_INVALID',
    });
    return;
  }

  next();
}

/**
 * Middleware: IP Allowlist Check for Admin Operations
 */
export function requireIpAllowlist(req: Request, res: Response, next: NextFunction): void {
  const allowlist = config.security.adminIpAllowlist;
  if (!allowlist || allowlist.includes('*')) {
    next();
    return;
  }

  const rawIp =
    (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
    req.socket.remoteAddress ||
    req.ip ||
    '127.0.0.1';

  // Normalize IPv6 mapped localhost
  const clientIp = rawIp.replace(/^::ffff:/, '');

  if (allowlist.includes(clientIp) || allowlist.includes('127.0.0.1') && (clientIp === '127.0.0.1' || clientIp === '::1')) {
    next();
    return;
  }

  res.status(403).json({
    error: `Forbidden: IP address ${clientIp} is not authorized for administrative access.`,
    code: 'IP_NOT_ALLOWED',
  });
}

