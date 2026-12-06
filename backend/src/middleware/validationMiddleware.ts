import { Request, Response, NextFunction } from 'express';
import { z, ZodSchema, ZodError } from 'zod';
import path from 'path';

/**
 * XSS & Script Tag Sanitization Filter
 * Strips dangerous HTML tags, javascript pseudo-protocol, and event handlers.
 */
export function sanitizeString(val: string): string {
  if (!val || typeof val !== 'string') return val;
  return val
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '') // Remove <script> tags
    .replace(/javascript:[^"']*/gi, '') // Remove javascript: pseudo-protocols
    .replace(/on\w+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]+)/gi, '') // Remove event handlers like onload, onerror
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '') // Remove iframes
    .replace(/<embed\b[^>]*>/gi, '') // Remove embed
    .replace(/<object\b[^>]*>/gi, '') // Remove object
    .trim();
}

/**
 * Recursive Object Sanitization (Strips Prototype Pollution & XSS)
 */
export function sanitizeObject<T>(input: T): T {
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') return sanitizeString(input) as unknown as T;
  if (Array.isArray(input)) return input.map((item) => sanitizeObject(item)) as unknown as T;

  if (typeof input === 'object') {
    const sanitized: Record<string, any> = {};
    for (const [key, value] of Object.entries(input)) {
      // Guard against object prototype pollution
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }
      sanitized[key] = sanitizeObject(value);
    }
    return sanitized as T;
  }
  return input;
}

/**
 * SSRF (Server-Side Request Forgery) URL Validator
 * Blocks loopback (127.0.0.1, ::1), private RFC 1918 subnets, and AWS/Cloud metadata endpoints (169.254.169.254).
 */
export function validateSafeUrl(urlStr: string): { valid: boolean; reason?: string } {
  try {
    const parsed = new URL(urlStr);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { valid: false, reason: 'Invalid protocol. Only HTTP and HTTPS are permitted.' };
    }

    const host = parsed.hostname.toLowerCase();

    // Block localhost and loopback
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0') {
      return { valid: false, reason: 'Access to loopback or local hostnames is strictly forbidden (SSRF Guard).' };
    }

    // Block cloud instance metadata IP (AWS, GCP, Azure: 169.254.169.254)
    if (host === '169.254.169.254') {
      return { valid: false, reason: 'Access to cloud instance metadata endpoint is blocked (SSRF Guard).' };
    }

    // Block private RFC 1918 IPv4 ranges: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16
    const ipMatch = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (ipMatch) {
      const b0 = parseInt(ipMatch[1], 10);
      const b1 = parseInt(ipMatch[2], 10);
      if (b0 === 10) return { valid: false, reason: 'Access to private 10.0.0.0/8 network is blocked.' };
      if (b0 === 172 && b1 >= 16 && b1 <= 31) return { valid: false, reason: 'Access to private 172.16.0.0/12 network is blocked.' };
      if (b0 === 192 && b1 === 168) return { valid: false, reason: 'Access to private 192.168.0.0/16 network is blocked.' };
    }

    return { valid: true };
  } catch {
    return { valid: false, reason: 'Malformed URL provided.' };
  }
}

/**
 * Path Traversal Validator
 * Verifies that requested path cannot traverse outside target directory.
 */
export function validateSafePath(baseDir: string, requestedPath: string): { valid: boolean; resolvedPath?: string; reason?: string } {
  if (!requestedPath || requestedPath.includes('\0')) {
    return { valid: false, reason: 'Path contains null bytes or is empty.' };
  }

  // Deny path traversal tokens
  if (requestedPath.includes('..') || requestedPath.includes('~')) {
    return { valid: false, reason: 'Path traversal tokens (..) are prohibited.' };
  }

  const resolved = path.resolve(baseDir, requestedPath);
  const normalizedBase = path.resolve(baseDir);

  if (!resolved.startsWith(normalizedBase)) {
    return { valid: false, reason: 'Path traverses outside allowed root directory.' };
  }

  return { valid: true, resolvedPath: resolved };
}

/**
 * Express Middleware: Request Body Validation with Zod & Auto-Sanitization
 */
export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      // 1. Sanitize incoming body against XSS & Prototype pollution
      req.body = sanitizeObject(req.body);

      // 2. Validate against strict Zod schema
      const parsed = schema.parse(req.body);
      req.body = parsed;
      next();
    } catch (err: any) {
      if (err instanceof ZodError) {
        res.status(400).json({
          error: 'Validation failed: Invalid request body structure or types.',
          code: 'VALIDATION_ERROR',
          issues: err.errors.map((e) => ({
            field: e.path.join('.'),
            message: e.message,
          })),
        });
        return;
      }
      res.status(400).json({ error: 'Malformed request body.', code: 'MALFORMED_INPUT' });
    }
  };
}

/**
 * Express Middleware: Query Parameter Validation with Zod
 */
export function validateQuery<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      req.query = sanitizeObject(req.query);
      const parsed = schema.parse(req.query);
      req.query = parsed as any;
      next();
    } catch (err: any) {
      if (err instanceof ZodError) {
        res.status(400).json({
          error: 'Validation failed: Invalid query parameters.',
          code: 'QUERY_VALIDATION_ERROR',
          issues: err.errors.map((e) => ({
            field: e.path.join('.'),
            message: e.message,
          })),
        });
        return;
      }
      res.status(400).json({ error: 'Malformed query parameters.', code: 'MALFORMED_INPUT' });
    }
  };
}

// ============================================================================
// CORE ZOD SCHEMAS FOR APPLICATION ENDPOINTS
// ============================================================================

export const IncidentSubmissionSchema = z.object({
  type: z.enum([
    'MEDICAL_EMERGENCY',
    'TRAFFIC_ACCIDENT',
    'FIRE_STRUCTURE',
    'FIRE_WILDFIRE',
    'BUILDING_COLLAPSE',
    'HAZMAT_SPILL',
    'FLOOD',
    'EARTHQUAKE',
    'CRIME_IN_PROGRESS',
    'CRIME_VIOLENT',
    'CIVIL_DISTURBANCE',
    'MASS_CASUALTY',
    'OTHER',
  ]),
  title: z.string().max(120).optional(),
  description: z.string().min(5, 'Description must be at least 5 characters long').max(2000, 'Description exceeds 2000 character maximum limit'),
  severity: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  location: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    address: z.string().max(300).optional(),
    landmark: z.string().max(150).optional(),
    accuracyMeters: z.number().nonnegative().optional(),
  }),
  reporter: z
    .object({
      name: z.string().max(100).optional(),
      phone: z.string().max(25).optional(),
      ipAddress: z.string().max(45).optional(),
      userAgent: z.string().max(300).optional(),
      deviceId: z.string().max(100).optional(),
      isRegisteredUser: z.boolean().optional(),
      userId: z.string().max(128).optional(),
    })
    .optional(),
  mediaUrls: z
    .array(
      z
        .string()
        .max(500)
        .refine(
          (val) =>
            (/^\/api\/evidence\/[a-zA-Z0-9._-]+$/.test(val) && !val.includes('..')) ||
            z.string().url().safeParse(val).success,
          {
            message: 'Media entry must be a valid URL or internal evidence path',
          }
        )
    )
    .max(5)
    .optional(),
  audioUrl: z.string().url().max(500).optional(),
  submittedVia: z
    .enum(['WEB_PORTAL', 'WEB_FORM', 'MOBILE_APP', 'OPERATOR_SOS', 'SMS_GATEWAY', 'EXTERNAL_API'])
    .optional(),
  captchaToken: z.string().optional(),
});

export const BedUpdateSchema = z.object({
  availableBeds: z.number().int().min(0, 'availableBeds must be non-negative'),
  icuAvailableBeds: z.number().int().min(0).optional(),
  emergencyAvailableBeds: z.number().int().min(0).optional(),
  availableAmbulances: z.number().int().min(0).optional(),
  totalBeds: z.number().int().min(1).optional(),
  updatedByUserId: z.string().optional(),
});

export const LoginSchema = z.object({
  email: z.string().email('Invalid email address format').max(150),
  password: z.string().min(1, 'Password is required').max(128),
  totpCode: z.string().max(6).optional(),
  deviceId: z.string().max(100).optional(),
  deviceName: z.string().max(100).optional(),
});

export const RegisterCitizenSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(150),
  email: z.string().trim().email('Enter a valid email address').max(150),
  phone: z
    .string()
    .trim()
    .min(7, 'Enter a valid phone number')
    .max(20, 'Phone number is too long')
    .regex(/^[+0-9()\-\s]+$/, 'Phone number contains invalid characters'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long')
    .max(128, 'Password is too long'),
  deviceId: z.string().max(100).optional(),
  deviceName: z.string().max(100).optional(),
});

export const VerifyUserSchema = z.object({
  status: z.enum(['VERIFIED', 'REJECTED', 'PENDING']),
  notes: z.string().max(500).optional(),
  operator: z.string().max(150).optional(),
});

export const TwoFactorLoginSchema = z.object({
  tempToken: z.string().min(10, 'tempToken is required'),
  totpCode: z.string().length(6, 'TOTP code must be exactly 6 digits'),
  deviceId: z.string().max(100).optional(),
  deviceName: z.string().max(100).optional(),
});

export const PasswordResetRequestSchema = z.object({
  email: z.string().email('Invalid email address format').max(150),
});

export const PasswordResetExecuteSchema = z.object({
  resetToken: z.string().min(16, 'resetToken is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters long').max(128),
});

export const BroadcastAlertSchema = z.object({
  title: z.string().min(3).max(100),
  message: z.string().min(5).max(1000),
  severity: z.enum(['CRITICAL', 'WARNING', 'INFO']).optional(),
  targetArea: z.string().max(150).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  radiusMeters: z.number().positive().max(50000).optional(),
  operator: z.string().optional(),
  elevationToken: z.string().optional(),
});

export const ProxyRoutingQuerySchema = z.object({
  startLat: z.coerce.number().min(-90).max(90),
  startLng: z.coerce.number().min(-180).max(180),
  endLat: z.coerce.number().min(-90).max(90),
  endLng: z.coerce.number().min(-180).max(180),
});

export const ProxyGeocodeQuerySchema = z.object({
  query: z.string().min(2).max(200),
});

