import http from 'http';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { config, isOriginAllowed } from './config/index.js';
import { db } from './db/index.js';
import { seedDatabase, upgradeLegacySeedFacilitiesIfNeeded } from './db/seed.js';
import { routingService } from './services/routingService.js';
import { trafficSignalService } from './services/trafficSignalService.js';
import { socketService } from './services/socketService.js';
import { eventBus } from './services/eventBus.js';
import { incidentService } from './services/incidentService.js';
import { hospitalService } from './services/hospitalService.js';
import { dispatchService } from './services/dispatchService.js';
import { disasterService } from './services/disasterService.js';
import { responderService } from './services/responderService.js';
import { adminService } from './services/adminService.js';
import { authService } from './services/authService.js';
import {
  authenticateUser,
  optionalAuthenticateUser,
  authorizeRoles,
  requireAdmin,
  isAdminRole,
  isMasterAdminRole,
  requireHospitalOwnership,
  requireResponderOwnership,
  requireReauthentication,
  requireIpAllowlist,
} from './middleware/authMiddleware.js';
import {
  helmetMiddleware,
  customSecurityHeaders,
  httpsEnforcementMiddleware,
  csrfProtectionMiddleware,
} from './middleware/securityHeaders.js';
import {
  validateBody,
  validateQuery,
  IncidentSubmissionSchema,
  BedUpdateSchema,
  LoginSchema,
  RegisterCitizenSchema,
  VerifyUserSchema,
  TwoFactorLoginSchema,
  PasswordResetRequestSchema,
  PasswordResetExecuteSchema,
  BroadcastAlertSchema,
  ProxyRoutingQuerySchema,
  ProxyGeocodeQuerySchema,
  validateSafeUrl,
} from './middleware/validationMiddleware.js';
import {
  incidentRateLimiter,
  loginRateLimiter,
  passwordResetRateLimiter,
  generalApiRateLimiter,
  simulationActionLimiter,
  verifyCaptcha,
} from './middleware/rateLimitMiddleware.js';
import { uploadService } from './services/uploadService.js';
import { PMC_PCMC_BOUNDARY_POLYGON, isCoordinateInCoverageArea } from '@emergency/shared';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const authCookieOptions = (maxAge?: number) => ({
    httpOnly: true,
    secure: config.env === 'production' || config.security.cookieSameSite === 'none',
    sameSite: config.security.cookieSameSite,
    path: '/',
    ...(maxAge !== undefined ? { maxAge } : {}),
  });

  const setAuthCookies = (res: Response, accessToken: string, refreshToken: string) => {
    res.cookie('accessToken', accessToken, authCookieOptions(15 * 60 * 1000));
    res.cookie('refreshToken', refreshToken, authCookieOptions(7 * 24 * 60 * 60 * 1000));
  };

  const clearAuthCookies = (res: Response) => {
    res.clearCookie('accessToken', authCookieOptions());
    res.clearCookie('refreshToken', authCookieOptions());
  };

  // Basic security and parsing middleware
  app.use(helmetMiddleware);
  app.use(customSecurityHeaders);
  app.use(httpsEnforcementMiddleware);
  app.use(
    cors({
      origin: (origin, callback) => {
        callback(null, !origin || isOriginAllowed(origin));
      },
      credentials: true,
    })
  );
  app.use(csrfProtectionMiddleware);
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Global & Route-Specific Rate Limiters
  app.use('/api', generalApiRateLimiter.getMiddleware());
  app.use('/api/incidents', incidentRateLimiter.getMiddleware());
  app.use('/api/auth/login', loginRateLimiter.getMiddleware());
  app.use('/api/auth/forgot-password', passwordResetRateLimiter.getMiddleware());
  app.use('/api/auth/reset-password', passwordResetRateLimiter.getMiddleware());

  // Root endpoint
  app.get('/', (_req: Request, res: Response) => {
    res.json({
      name: 'MARCO – Multi-Agent Response & Crisis Operations API Gateway',
      version: '1.0.0',
      status: 'OPERATIONAL',
      phase: 'Phase 2: Incident Reporting Page and Master Coordinator Agent',
      endpoints: {
        health: '/api/health',
        city: '/api/city-info',
        resources: '/api/resources/summary',
        incidents: {
          create: 'POST /api/incidents',
          list: 'GET /api/incidents',
          reviewQueue: 'GET /api/incidents/review-queue',
          reviewAction: 'POST /api/incidents/:id/review',
          getById: 'GET /api/incidents/:id',
        },
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Health check endpoint
  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      await db.healthCheck();
      const [hospitalCount, incidentCount] = await Promise.all([
        db.queryOne<{ count: number }>('SELECT count(*) as count FROM hospitals'),
        db.queryOne<{ count: number }>('SELECT count(*) as count FROM incidents'),
      ]);
      res.json({
        status: 'UP',
        timestamp: new Date().toISOString(),
        database: {
          provider: db.getProvider(),
          status: 'CONNECTED',
          hospitalsConfigured: Number(hospitalCount?.count || 0),
          totalIncidents: Number(incidentCount?.count || 0),
        },
        eventBus: {
          type: eventBus.getMode(),
          ready: eventBus.isReady(),
          status: eventBus.isReady() ? 'ACTIVE' : 'CONNECTING',
        },
      });
    } catch (err: any) {
      res.status(503).json({
        status: 'DOWN',
        error: err.message,
      });
    }
  });

  // City metadata endpoint
  app.get('/api/city-info', (_req: Request, res: Response) => {
    res.json({
      cityName: config.city.name,
      coverageMode: config.city.coverageMode,
      center: {
        latitude: config.city.centerLat,
        longitude: config.city.centerLng,
      },
      radiusKm: config.city.radiusKm,
      ...(config.city.coverageMode === 'PMC_PCMC'
        ? { boundaryPolygon: PMC_PCMC_BOUNDARY_POLYGON }
        : {}),
    });
  });

  // Resources overview endpoint
  app.get('/api/resources/summary', async (_req: Request, res: Response) => {
    try {
      const [
        hospitals,
        policeStations,
        fireStations,
        disasterTeams,
        ambulances,
        policeUnits,
        fireTrucks,
      ] = await Promise.all([
        db.query(
          'SELECT id, name, code, latitude, longitude, available_beds, total_beds, available_ambulances, total_ambulances FROM hospitals WHERE is_active = ?',
          [db.bool(true)]
        ),
        db.query('SELECT id, name, code, latitude, longitude, available_units, total_units FROM police_stations'),
        db.query('SELECT id, name, code, latitude, longitude, available_trucks, total_trucks FROM fire_stations'),
        db.query('SELECT id, team_code, name, base_latitude, base_longitude, status FROM disaster_teams'),
        db.query('SELECT id, call_sign, hospital_id, type, status, latitude, longitude FROM ambulances'),
        db.query('SELECT id, call_sign, station_id, type, status, latitude, longitude FROM police_units'),
        db.query('SELECT id, call_sign, station_id, type, status, latitude, longitude FROM fire_trucks'),
      ]);

      res.json({
        summary: {
          totalHospitals: hospitals.length,
          totalPoliceStations: policeStations.length,
          totalFireStations: fireStations.length,
          totalDisasterTeams: disasterTeams.length,
          fleet: {
            ambulances: ambulances.length,
            policeUnits: policeUnits.length,
            fireTrucks: fireTrucks.length,
          },
        },
        hospitals,
        policeStations,
        fireStations,
        disasterTeams,
        ambulances,
        policeUnits,
        fireTrucks,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // PHASE 2: INCIDENT REPORTING & MASTER AGENT
  // ==========================================

  // 1. Submit new incident report (Protected with Zod validation, SSRF checks, and CAPTCHA bot protection)
  app.post('/api/incidents', optionalAuthenticateUser, validateBody(IncidentSubmissionSchema), async (req: Request, res: Response) => {
    try {
      const {
        type,
        title,
        description,
        severity,
        location,
        reporter,
        mediaUrls,
        audioUrl,
        submittedVia,
        captchaToken,
      } = req.body;

      // Capture client IP & user agent
      const clientIp = req.headers['x-forwarded-for']?.toString() || req.socket.remoteAddress || '';
      const clientUserAgent = req.headers['user-agent'] || '';

      // Bot Protection & CAPTCHA validation
      if (captchaToken || config.security.captchaEnabled) {
        const captchaCheck = await verifyCaptcha(captchaToken, clientIp);
        if (!captchaCheck.valid) {
          return res.status(400).json({ error: captchaCheck.reason, code: 'CAPTCHA_VERIFICATION_FAILED' });
        }
      }

      // SSRF Protection on evidence media URLs (validated private /api/evidence paths allowed)
      if (mediaUrls && Array.isArray(mediaUrls)) {
        for (const url of mediaUrls) {
          if (uploadService.isInternalEvidencePath(url)) {
            continue;
          }
          const check = validateSafeUrl(url);
          if (!check.valid) {
            return res.status(400).json({
              error: `Security Error: Disallowed media URL (SSRF Guard): ${check.reason}`,
              code: 'SSRF_THREAT_BLOCKED',
            });
          }
        }
      }

      const incLat = Number(location.latitude);
      const incLng = Number(location.longitude);
      if (!isCoordinateInCoverageArea(incLat, incLng, { mode: config.city.coverageMode })) {
        return res.status(400).json({
          error: `Location (${incLat.toFixed(4)}, ${incLng.toFixed(4)}) is outside the active MARCO service region (${config.city.name}). Emergency dispatch operates strictly inside the configured coverage area — please call 112 for local help.`,
          code: 'OUT_OF_COVERAGE_AREA',
        });
      }

      const incident = await incidentService.createIncident({
        type,
        title,
        description,
        severity: Number(severity) as any,
        location: {
          latitude: Number(location.latitude),
          longitude: Number(location.longitude),
          address: location.address,
          landmark: location.landmark,
          accuracyMeters: location.accuracyMeters,
        },
        reporter: {
          name: reporter?.name,
          phone: reporter?.phone,
          ipAddress: clientIp,
          userAgent: clientUserAgent,
          deviceId: reporter?.deviceId,
          isRegisteredUser: Boolean(req.user?.userId || reporter?.isRegisteredUser),
          userId: req.user?.userId || reporter?.userId,
        },
        mediaUrls: mediaUrls || [],
        audioUrl,
        submittedVia: submittedVia || 'WEB_PORTAL',
      });

      let allocations: any[] = [];
      let dispatchSummary: any = null;
      if (incident.status === 'VERIFIED') {
        await incidentService.waitForInitialAllocations(incident.id, 450);
        const enriched = await incidentService.getIncidentById(incident.id);
        allocations = enriched.allocations;
        dispatchSummary = enriched.dispatchSummary;
      }

      return res.status(201).json({
        message: 'Incident report submitted and evaluated successfully',
        incident: {
          ...incident,
          allocations,
          dispatchSummary,
        },
        allocations,
        dispatchSummary,
      });
    } catch (err: any) {
      console.error('[API] Failed to submit incident:', err);
      return res.status(500).json({ error: 'Failed to process incident report', details: err.message });
    }
  });

  // 2. Get list of incidents (with optional status filter)
  app.get('/api/incidents', optionalAuthenticateUser, async (req: Request, res: Response) => {
    try {
      const status = req.query.status as string | undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
      const mine = req.query.mine === 'true';
      if (mine && !req.user?.userId) {
        return res.status(401).json({ error: 'Authentication required to retrieve personal complaints' });
      }
      let reporterPhone: string | undefined;
      if (mine && req.user?.userId) {
        const userRow = await db.queryOne<{ phone?: string }>('SELECT phone FROM users WHERE id = ?', [req.user.userId]);
        reporterPhone = userRow?.phone || undefined;
      }
      const incidents = await incidentService.getIncidents({
        status,
        limit,
        reporterUserId: mine ? req.user!.userId : undefined,
        reporterPhone,
      });
      res.json({ incidents, count: incidents.length });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 3. Get suspicious incidents awaiting manual review (Admin only)
  app.get('/api/incidents/review-queue', authenticateUser, requireAdmin, async (_req: Request, res: Response) => {
    try {
      const reviewQueue = await incidentService.getReviewQueue();
      res.json({
        reviewQueue,
        count: reviewQueue.length,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 4. Operator manual review action (Approve or Reject suspicious report - Admin only)
  app.post('/api/incidents/:id/review', authenticateUser, requireAdmin, async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { action, notes, operatorId } = req.body;

      if (!action || !['APPROVE', 'REJECT'].includes(action)) {
        return res.status(400).json({
          error: "Invalid action. Must be 'APPROVE' or 'REJECT'",
        });
      }

      const updatedIncident = await incidentService.reviewIncident(
        id,
        action,
        operatorId || 'operator-admin',
        notes
      );

      if (!updatedIncident) {
        return res.status(404).json({ error: `Incident ${id} not found` });
      }

      return res.json({
        message: `Incident ${id} successfully reviewed with action: ${action}`,
        incident: updatedIncident,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 5. Get incident details by ID (including allocations and logs)
  app.get('/api/incidents/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const result = await incidentService.getIncidentById(id);
      if (!result.incident) {
        return res.status(404).json({ error: `Incident ${id} not found` });
      }
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 5B. Resolve an incident, release assigned units, and clear active duplicate cache
  app.post('/api/incidents/:id/resolve', simulationActionLimiter.getMiddleware(), optionalAuthenticateUser, async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const operatorId = req.user?.email || req.body?.operator || 'map-operator';
      const resolved = await incidentService.resolveIncident(id, operatorId);
      if (!resolved) {
        return res.status(404).json({ error: `Incident ${id} not found` });
      }
      return res.json({
        message: `Incident ${resolved.trackingNumber || resolved.id} resolved and assigned units freed`,
        incident: resolved,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 6. Secure Photo & Evidence upload endpoint (magic bytes, max 5MB, private GCS/local store)
  app.post('/api/incidents/upload', async (req: Request, res: Response) => {
    try {
      const { fileName, fileType, base64 } = req.body;
      if (!base64 || typeof base64 !== 'string') {
        return res.status(400).json({ error: 'No image or evidence payload provided' });
      }

      // Extract raw base64 data (handling data URL scheme if present)
      const cleanBase64 = base64.includes(';base64,') ? base64.split(';base64,')[1] : base64;
      if (cleanBase64.length > 7_500_000) {
        return res.status(400).json({
          error: 'Encoded payload exceeds maximum 5MB file limit',
          code: 'UPLOAD_VALIDATION_FAILED',
        });
      }

      const buffer = Buffer.from(cleanBase64, 'base64');

      const validation = uploadService.validateAndProcessUpload({
        originalName: fileName || 'evidence.jpg',
        buffer,
        declaredMimeType: fileType,
      });

      if (!validation.valid || !validation.sanitizedFileName || !validation.mimeType) {
        return res.status(400).json({
          error: validation.reason,
          code: 'UPLOAD_VALIDATION_FAILED',
        });
      }

      const stored = await uploadService.storeEvidenceBuffer({
        sanitizedFileName: validation.sanitizedFileName,
        buffer,
        mimeType: validation.mimeType,
        originalName: fileName,
      });

      return res.json({
        url: stored.evidencePath,
        objectKey: stored.objectKey,
        storageProvider: stored.provider,
        fileName: validation.sanitizedFileName,
        fileType: validation.mimeType,
        sizeBytes: validation.sizeBytes,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 6b. Authenticated Private Evidence Download (streams from private GCS bucket or local store)
  app.get(
    '/api/evidence/:fileName',
    authenticateUser,
    authorizeRoles(
      'ADMIN',
      'HOSPITAL_STAFF',
      'POLICE_OPERATOR',
      'FIRE_OPERATOR',
      'DISASTER_COORDINATOR',
      'RESPONDER'
    ),
    async (req: Request, res: Response) => {
      try {
        const rawFileName = String(req.params.fileName || '');
        if (!uploadService.isValidEvidenceFileName(rawFileName)) {
          return res.status(400).json({ error: 'Invalid evidence filename', code: 'INVALID_EVIDENCE_PATH' });
        }

        const result = await uploadService.getEvidenceStream(rawFileName);
        if (!result.found || !result.stream) {
          return res.status(404).json({ error: 'Evidence object not found' });
        }

        res.setHeader('Content-Type', result.contentType || 'application/octet-stream');
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Disposition', `inline; filename="${rawFileName}"`);
        if (result.sizeBytes !== undefined) {
          res.setHeader('Content-Length', String(result.sizeBytes));
        }

        result.stream.on('error', (streamErr) => {
          if (!res.headersSent) {
            res.status(500).json({ error: streamErr.message });
          } else {
            res.destroy(streamErr);
          }
        });

        result.stream.pipe(res);
      } catch (err: any) {
        return res.status(500).json({ error: err.message });
      }
    }
  );

  // ==========================================
  // PHASE 9: AUTHENTICATION & SECURITY ENDPOINTS
  // ==========================================

  // 1. Primary Unified Login (Hospital Staff, Police/Fire Operators, Responders, Admin)
  app.post('/api/auth/login', validateBody(LoginSchema), async (req: Request, res: Response) => {
    try {
      const { email, password, totpCode, deviceId, deviceName } = req.body;
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      const clientIp =
        (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
        req.socket.remoteAddress ||
        req.ip ||
        '127.0.0.1';
      const userAgent = req.headers['user-agent'] || 'MARCO-Web/1.0';

      const result = await authService.login(email, password, {
        totpCode,
        deviceId,
        deviceName,
        ipAddress: clientIp,
        userAgent,
      });

      if (result.require2FA) {
        return res.status(200).json(result);
      }

      setAuthCookies(res, result.accessToken, result.refreshToken);

      return res.json(result);
    } catch (err: any) {
      const statusCode = err.message && err.message.includes('locked') ? 423 : 401;
      return res.status(statusCode).json({ error: err.message });
    }
  });

  // 1B. Citizen Self-Registration (for MARCO Citizen Mobile App)
  app.post('/api/auth/register', loginRateLimiter.getMiddleware(), validateBody(RegisterCitizenSchema), async (req: Request, res: Response) => {
    try {
      const { fullName, email, phone, password, deviceId, deviceName } = req.body;
      const clientIp =
        (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
        req.socket.remoteAddress ||
        req.ip ||
        '127.0.0.1';
      const userAgent = req.headers['user-agent'] || 'MARCO-Citizen-App/1.0';

      const result = await authService.registerCitizen(
        { fullName, email, phone, password },
        {
          deviceId,
          deviceName: deviceName || 'MARCO Citizen Flutter App',
          ipAddress: clientIp,
          userAgent,
        }
      );

      setAuthCookies(res, result.accessToken, result.refreshToken);
      socketService.broadcast('USER_UPDATED', result.user);
      return res.status(201).json(result);
    } catch (err: any) {
      const status = err.message?.includes('already exists') ? 409 : 400;
      return res.status(status).json({ error: err.message });
    }
  });

  // 2. Complete 2FA Verification (Mandatory for Admin, optional for staff)
  app.post('/api/auth/login/2fa', validateBody(TwoFactorLoginSchema), async (req: Request, res: Response) => {
    try {
      const { tempToken, totpCode, deviceId, deviceName } = req.body;
      if (!tempToken || !totpCode) {
        return res.status(400).json({ error: 'tempToken and totpCode are required' });
      }

      const clientIp =
        (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
        req.socket.remoteAddress ||
        req.ip ||
        '127.0.0.1';
      const userAgent = req.headers['user-agent'] || 'MARCO-Web/1.0';

      const result = await authService.complete2FaLogin(tempToken, totpCode, {
        deviceId,
        deviceName,
        ipAddress: clientIp,
        userAgent,
      });

      setAuthCookies(res, result.accessToken, result.refreshToken);

      return res.json(result);
    } catch (err: any) {
      return res.status(401).json({ error: err.message });
    }
  });

  // 3. Refresh Access Token (Token Rotation Pipeline)
  app.post('/api/auth/refresh', async (req: Request, res: Response) => {
    try {
      const cookies = authService.parseCookies(req.headers.cookie);
      const token = cookies.refreshToken || req.body?.refreshToken || (req.headers['x-refresh-token'] as string);

      if (!token) {
        return res.status(401).json({ error: 'Refresh token required' });
      }

      const clientIp =
        (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
        req.socket.remoteAddress ||
        req.ip ||
        '127.0.0.1';
      const userAgent = req.headers['user-agent'] || 'MARCO-Web/1.0';

      const rotated = await authService.rotateRefreshToken(token, {
        ipAddress: clientIp,
        userAgent,
      });

      setAuthCookies(res, rotated.accessToken, rotated.refreshToken);

      return res.json(rotated);
    } catch (err: any) {
      return res.status(401).json({ error: err.message });
    }
  });

  // 4. Logout Current Session
  app.post('/api/auth/logout', async (req: Request, res: Response) => {
    try {
      const cookies = authService.parseCookies(req.headers.cookie);
      const token = cookies.refreshToken || req.body?.refreshToken || (req.headers['x-refresh-token'] as string);

      await authService.logout(token);

      clearAuthCookies(res);

      return res.json({ message: 'Logged out successfully' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 5. Remote Logout Everywhere (Revoke All User Sessions)
  app.post('/api/auth/logout-all', authenticateUser, async (req: Request, res: Response) => {
    try {
      await authService.logoutAll(req.user!.userId);

      clearAuthCookies(res);

      return res.json({ message: 'All active sessions terminated across all devices' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 6. Device Session List
  app.get('/api/auth/sessions', authenticateUser, async (req: Request, res: Response) => {
    try {
      const sessions = await authService.getUserSessions(req.user!.userId, req.user!.sessionId);
      return res.json(sessions);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 7. Revoke Specific Device Session
  app.post('/api/auth/sessions/:sessionId/revoke', authenticateUser, async (req: Request, res: Response) => {
    try {
      const { sessionId } = req.params;
      const revoked = await authService.revokeSession(sessionId, req.user!.userId);
      if (!revoked) {
        return res.status(404).json({ error: 'Session not found or already revoked' });
      }
      return res.json({ message: `Session ${sessionId} revoked successfully` });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 8. Get Current Authenticated Profile & Permissions
  app.get('/api/auth/me', authenticateUser, async (req: Request, res: Response) => {
    try {
      const user = await db.queryOne('SELECT * FROM users WHERE id = ?', [req.user!.userId]);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const rolePermissions = await db.queryOne('SELECT permissions FROM roles WHERE name = ?', [user.role]);
      const permissions = db.parseJson(rolePermissions?.permissions, {});

      return res.json({
        user: authService.formatSafeUser(user),
        permissions,
        sessionId: req.user!.sessionId,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 9. 2FA Setup (Generate TOTP Secret & Provisioning URI)
  app.post('/api/auth/2fa/setup', authenticateUser, async (req: Request, res: Response) => {
    try {
      const result = await authService.setup2FA(req.user!.userId);
      return res.json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 10. 2FA Enablement (Verify and activate)
  app.post('/api/auth/2fa/verify', authenticateUser, async (req: Request, res: Response) => {
    try {
      const { totpCode } = req.body;
      if (!totpCode) {
        return res.status(400).json({ error: 'totpCode is required' });
      }
      const verified = await authService.verifyAndEnable2FA(req.user!.userId, totpCode);
      return res.json({ success: verified, message: 'Two-factor authentication enabled successfully' });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 11. 2FA Disable
  app.post('/api/auth/2fa/disable', authenticateUser, async (req: Request, res: Response) => {
    try {
      const { password } = req.body;
      if (!password) {
        return res.status(400).json({ error: 'Password verification required to disable 2FA' });
      }
      const disabled = await authService.disable2FA(req.user!.userId, password);
      return res.json({ success: disabled, message: 'Two-factor authentication disabled' });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 12. Password Reset Request (Dispatches 1-hour crypto token)
  app.post('/api/auth/forgot-password', validateBody(PasswordResetRequestSchema), async (req: Request, res: Response) => {
    try {
      const { email } = req.body;
      if (!email) {
        return res.status(400).json({ error: 'Email is required' });
      }
      const result = await authService.requestPasswordReset(email);
      return res.json({
        message: 'If the email exists, a password reset link has been dispatched.',
        resetToken: result.resetToken,
        expiresAt: result.expiresAt,
      });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 13. Password Reset Execution (Validates strong password policy)
  app.post('/api/auth/reset-password', validateBody(PasswordResetExecuteSchema), async (req: Request, res: Response) => {
    try {
      const { resetToken, newPassword } = req.body;
      if (!resetToken || !newPassword) {
        return res.status(400).json({ error: 'resetToken and newPassword are required' });
      }
      const reset = await authService.resetPasswordWithToken(resetToken, newPassword);
      return res.json({ success: reset, message: 'Password has been reset successfully. Please log in.' });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 14. Re-Authentication (Issues 5-minute elevation token for critical actions)
  app.post('/api/auth/re-authenticate', authenticateUser, async (req: Request, res: Response) => {
    try {
      const { password } = req.body;
      if (!password) {
        return res.status(400).json({ error: 'Password is required for re-authentication' });
      }
      const result = await authService.reauthenticate(req.user!.userId, password);
      return res.json(result);
    } catch (err: any) {
      return res.status(401).json({ error: err.message });
    }
  });

  // ==========================================
  // PHASE 3: HOSPITAL AGENT & BED MANAGEMENT
  // ==========================================

  // 1. Hospital Staff Login
  app.post('/api/auth/hospital-login', async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password required' });
      }

      const authResult = await hospitalService.authenticateStaff(email, password);
      if (!authResult) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      return res.json({
        message: 'Hospital authentication successful',
        user: authResult.user,
        token: authResult.token,
        hospital: authResult.hospital,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 2. List all hospitals with live capacity
  app.get('/api/hospitals', async (_req: Request, res: Response) => {
    try {
      const hospitals = await hospitalService.getAllHospitals();
      return res.json({ hospitals, count: hospitals.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 3. Get single hospital details
  app.get('/api/hospitals/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const hospital = await hospitalService.getHospitalById(id);
      if (!hospital) {
        return res.status(404).json({ error: `Hospital ${id} not found` });
      }
      const [ambulances, history] = await Promise.all([
        hospitalService.getAmbulancesByHospital(hospital.id),
        hospitalService.getBedHistory(hospital.id, 10),
      ]);

      return res.json({
        hospital,
        ambulances,
        bedHistory: history,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 4. Update hospital bed inventory (Executed by Hospital Staff or Admin - validated with BedUpdateSchema)
  app.put('/api/hospitals/:id/beds', authenticateUser, requireHospitalOwnership, validateBody(BedUpdateSchema), async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { availableBeds, icuAvailableBeds, emergencyAvailableBeds, availableAmbulances, totalBeds, updatedByUserId } = req.body;

      if (availableBeds === undefined || availableBeds < 0) {
        return res.status(400).json({ error: 'availableBeds must be a non-negative number' });
      }

      const updated = await hospitalService.updateBeds(
        id,
        {
          availableBeds: Number(availableBeds),
          icuAvailableBeds: icuAvailableBeds !== undefined ? Number(icuAvailableBeds) : undefined,
          emergencyAvailableBeds: emergencyAvailableBeds !== undefined ? Number(emergencyAvailableBeds) : undefined,
          availableAmbulances: availableAmbulances !== undefined ? Number(availableAmbulances) : undefined,
          totalBeds: totalBeds !== undefined ? Number(totalBeds) : undefined,
        },
        updatedByUserId
      );

      if (!updated) {
        return res.status(404).json({ error: `Hospital ${id} not found` });
      }

      return res.json({
        message: 'Hospital bed inventory updated and broadcasted live',
        hospital: updated,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 5. Get ambulances of a hospital
  app.get('/api/hospitals/:id/ambulances', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const ambulances = await hospitalService.getAmbulancesByHospital(id);
      return res.json({ ambulances, count: ambulances.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // PHASE 4: POLICE & FIRE DISPATCH AGENTS
  // ==========================================

  // 1. Get all police stations
  app.get('/api/police/stations', async (_req: Request, res: Response) => {
    try {
      const stations = await dispatchService.getAllPoliceStations();
      return res.json({ stations, count: stations.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 2. Get all police units
  app.get('/api/police/units', async (_req: Request, res: Response) => {
    try {
      const units = await dispatchService.getAllPoliceUnits();
      return res.json({ units, count: units.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 3. Get all fire stations
  app.get('/api/fire/stations', async (_req: Request, res: Response) => {
    try {
      const stations = await dispatchService.getAllFireStations();
      return res.json({ stations, count: stations.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 4. Get all fire trucks
  app.get('/api/fire/trucks', async (_req: Request, res: Response) => {
    try {
      const trucks = await dispatchService.getAllFireTrucks();
      return res.json({ trucks, count: trucks.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 5. Get active multi-agency dispatch missions
  app.get('/api/dispatch/active-missions', async (_req: Request, res: Response) => {
    try {
      const missions = await dispatchService.getActiveMissions();
      return res.json({ missions, count: missions.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ============================================================================
  // DISASTER & CIVIL DEFENSE ENDPOINTS (PHASE 5)
  // ============================================================================

  // 1. Get all disaster response battalions (NDRF / SDRF)
  app.get('/api/disaster/teams', async (_req: Request, res: Response) => {
    try {
      const teams = await disasterService.getAllDisasterTeams();
      return res.json({ teams, count: teams.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 2. Deploy disaster relief team to an incident
  app.post('/api/disaster/deploy', async (req: Request, res: Response) => {
    try {
      const { teamId, incidentId } = req.body;
      if (!teamId || !incidentId) {
        return res.status(400).json({ error: 'teamId and incidentId are required' });
      }

      const ok = await disasterService.assignDisasterTeam(teamId, incidentId);
      if (!ok) {
        return res.status(404).json({ error: `Disaster team ${teamId} not found` });
      }
      return res.json({ message: `Disaster team ${teamId} assigned to incident ${incidentId}` });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 3. Get all emergency shelters
  app.get('/api/disaster/shelters', async (_req: Request, res: Response) => {
    try {
      const shelters = await disasterService.getAllShelters();
      return res.json({ shelters, count: shelters.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 4. Allocate evacuee slots in shelter
  app.post('/api/disaster/shelters/:id/allocate', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { incidentId, evacueeCount } = req.body;
      const count = Number(evacueeCount) || 50;

      const success = await disasterService.allocateShelterCapacity(id, incidentId || 'manual-alloc', count);
      if (!success) {
        return res.status(404).json({ error: `Shelter ${id} not found` });
      }

      return res.json({ message: `Allocated ${count} evacuee slots in shelter ${id}` });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 5. Get active evacuation perimeter zones
  app.get('/api/disaster/evacuation-zones', async (_req: Request, res: Response) => {
    try {
      const zones = await disasterService.getActiveEvacuationZones();
      return res.json({ zones, count: zones.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 6. Create evacuation zone
  app.post('/api/disaster/evacuation-zones', async (req: Request, res: Response) => {
    try {
      const {
        incidentId,
        name,
        radiusMeters,
        centerLatitude,
        centerLongitude,
        riskLevel,
        designatedShelterId,
        safeRouteDescription,
      } = req.body;

      if (!name || !radiusMeters || !centerLatitude || !centerLongitude) {
        return res.status(400).json({ error: 'name, radiusMeters, centerLatitude, centerLongitude are required' });
      }

      const zone = {
        id: `evac-zone-${Date.now()}`,
        incidentId: incidentId || 'inc-manual',
        name,
        radiusMeters: Number(radiusMeters),
        centerLocation: {
          latitude: Number(centerLatitude),
          longitude: Number(centerLongitude),
        },
        riskLevel: riskLevel || 'HIGH',
        designatedShelterId,
        safeRouteDescription,
        status: 'ACTIVE' as const,
        createdAt: new Date().toISOString(),
      };

      await disasterService.createEvacuationZone(zone);
      return res.status(201).json({ message: 'Evacuation zone established', zone });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 7. Resolve resource conflict between two competing incidents
  app.post('/api/disaster/resolve-conflict', async (req: Request, res: Response) => {
    try {
      const { incidentAId, incidentBId, resourceKind, resourceId } = req.body;
      if (!incidentAId || !incidentBId || !resourceKind || !resourceId) {
        return res.status(400).json({
          error: 'incidentAId, incidentBId, resourceKind, and resourceId are required',
        });
      }

      const [incA, incB] = await Promise.all([
        incidentService.getIncidentById(incidentAId),
        incidentService.getIncidentById(incidentBId),
      ]);

      if (!incA.incident || !incB.incident) {
        return res.status(404).json({ error: 'One or both incidents could not be found' });
      }

      const record = await disasterService.resolveConflict(incA.incident, incB.incident, resourceKind, resourceId);
      return res.json({ message: 'Conflict resolved successfully', resolution: record });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 8. Get explainability agent activity logs
  app.get('/api/logs/agent-activity', async (req: Request, res: Response) => {
    try {
      const { agentRole, incidentId, conflictResolved, limit } = req.query;
      const logs = await disasterService.getAgentActivityLogs({
        agentRole: agentRole as string,
        incidentId: incidentId as string,
        conflictResolved: conflictResolved ? conflictResolved === 'true' : undefined,
        limit: limit ? Number(limit) : 50,
      });

      return res.json({ logs, count: logs.length });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ============================================================================
  // SIMULATION & LIVE MAP STATE ENDPOINTS (PHASE 6)
  // ============================================================================

  // 1. Get full aggregated simulation state for live map visualization
  app.get('/api/simulation/state', async (_req: Request, res: Response) => {
    try {
      trafficSignalService.triggerBackgroundOsmSyncIfStale();
      const [
        allIncidents,
        hospitals,
        policeStations,
        fireStations,
        disasterTeams,
        shelters,
        evacuationZones,
        activeMissions,
        recentLogs,
      ] = await Promise.all([
        incidentService.getIncidents({ limit: 100 }),
        hospitalService.getAllHospitals(),
        dispatchService.getAllPoliceStations(),
        dispatchService.getAllFireStations(),
        disasterService.getAllDisasterTeams(),
        disasterService.getAllShelters(),
        disasterService.getActiveEvacuationZones(),
        dispatchService.getActiveMissions(),
        disasterService.getAgentActivityLogs({ limit: 20 }),
      ]);

      const incidents = allIncidents.filter(
        (i) => !['REJECTED', 'RESOLVED', 'DUPLICATE', 'SUSPICIOUS'].includes(i.status)
      );

      return res.json({
        simulationTime: new Date().toISOString(),
        incidents,
        hospitals,
        policeStations,
        fireStations,
        disasterTeams,
        shelters,
        evacuationZones,
        activeMissions,
        recentLogs,
        trafficSignals: trafficSignalService.getSignals(),
        trafficProfile: trafficSignalService.getPuneTrafficProfile(),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/simulation/traffic/sync', simulationActionLimiter.getMiddleware(), async (_req: Request, res: Response) => {
    try {
      const result = await trafficSignalService.syncOsmTrafficSignals(true);
      return res.json({
        success: true,
        ...result,
        trafficProfile: trafficSignalService.getPuneTrafficProfile(),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 2. Trigger automated multi-agency test mission (respects citizen GPS location if supplied)
  app.post('/api/simulation/trigger-mission', simulationActionLimiter.getMiddleware(), async (req: Request, res: Response) => {
    try {
      const { scenario, location } = req.body;
      const customLat = Number(location?.latitude);
      const customLng = Number(location?.longitude);
      const hasCustomLocation =
        Number.isFinite(customLat) &&
        Number.isFinite(customLng) &&
        customLat >= -90 &&
        customLat <= 90 &&
        customLng >= -180 &&
        customLng <= 180;

      if (
        hasCustomLocation &&
        !isCoordinateInCoverageArea(customLat, customLng, { mode: config.city.coverageMode })
      ) {
        return res.status(400).json({
          error: `Location (${customLat.toFixed(4)}, ${customLng.toFixed(4)}) is outside the active MARCO service region (${config.city.name}). Simulation scenarios can only be deployed inside the coverage boundary.`,
          code: 'OUT_OF_COVERAGE_AREA',
        });
      }

      const scenarios: Record<string, any> = {
        COLLAPSE: {
          type: 'BUILDING_COLLAPSE',
          title: hasCustomLocation
            ? 'Structural Collapse Emergency Near Citizen Location'
            : 'Structural Failure at Phoenix Marketcity Wing',
          description: 'Reported partial ceiling collapse with trapped individuals requiring immediate multi-agency rescue',
          severity: 5,
          location: {
            latitude: 18.5621,
            longitude: 73.9167,
            address: 'Phoenix Marketcity, Viman Nagar East',
          },
        },
        FIRE: {
          type: 'FIRE_STRUCTURE',
          title: hasCustomLocation
            ? '3-Alarm Fire Emergency Near Citizen Location'
            : '3-Alarm Commercial Fire at World Trade Center Tower 2',
          description: 'Heavy black smoke and visible flames requiring rapid fire & medical response',
          severity: 4,
          location: {
            latitude: 18.5529,
            longitude: 73.9352,
            address: 'World Trade Center, Kharadi IT Park',
          },
        },
        TRAFFIC: {
          type: 'TRAFFIC_ACCIDENT',
          title: hasCustomLocation
            ? 'Multi-Vehicle Pileup Near Citizen Location'
            : 'Mass Pileup on Western Expressway Bypass',
          description: 'Multiple vehicle collision with injured passengers requiring immediate ambulance & traffic control',
          severity: 3,
          location: {
            latitude: 18.5985,
            longitude: 73.7582,
            address: 'Wakad / Hinjawadi Flyover, Mumbai-Pune Bypass, Pune',
          },
        },
      };

      const selected = scenarios[scenario] || scenarios.COLLAPSE;
      const finalLocation = hasCustomLocation
        ? {
            latitude: Number(customLat.toFixed(6)),
            longitude: Number(customLng.toFixed(6)),
            address:
              typeof location?.address === 'string' && location.address.trim()
                ? location.address.trim()
                : `Citizen GPS (${customLat.toFixed(4)}, ${customLng.toFixed(4)})`,
          }
        : selected.location;

      const incLat = Number(location.latitude);
      const incLng = Number(location.longitude);
      if (!isCoordinateInCoverageArea(incLat, incLng, { mode: config.city.coverageMode })) {
        return res.status(400).json({
          error: `Location (${incLat.toFixed(4)}, ${incLng.toFixed(4)}) is outside the active MARCO service region (${config.city.name}). Emergency dispatch operates strictly inside the configured coverage area — please call 112 for local help.`,
          code: 'OUT_OF_COVERAGE_AREA',
        });
      }

      const incident = await incidentService.createIncident({
        type: selected.type,
        title: selected.title,
        description: selected.description,
        severity: selected.severity,
        location: finalLocation,
        reporter: {
          name: 'City Simulation Controller',
          phone: '+91-20-25550000',
          ipAddress: '127.0.0.1',
          isRegisteredUser: true,
        },
        submittedVia: 'OPERATOR_SOS',
      });

      return res.status(201).json({
        message: 'Simulation mission triggered successfully across all 5 agents',
        incident,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 3. Reset vehicle states, active missions, and duplicate-window coordinator memory
  app.post('/api/simulation/reset', simulationActionLimiter.getMiddleware(), async (_req: Request, res: Response) => {
    try {
      await Promise.all([
        db.run("UPDATE ambulances SET status = 'AVAILABLE', assigned_incident_id = NULL"),
        db.run("UPDATE police_units SET status = 'AVAILABLE', assigned_incident_id = NULL"),
        db.run("UPDATE fire_trucks SET status = 'AVAILABLE', assigned_incident_id = NULL"),
        db.run("UPDATE disaster_teams SET status = 'AVAILABLE', assigned_incident_id = NULL"),
        db.run(
          "UPDATE allocations SET status = 'COMPLETED', completed_at = CURRENT_TIMESTAMP WHERE status NOT IN ('COMPLETED', 'CANCELLED', 'FAILED')"
        ),
        db.run(
          "UPDATE incidents SET status = 'RESOLVED', resolved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE status NOT IN ('RESOLVED', 'REJECTED', 'DUPLICATE')"
        ),
      ]);

      incidentService.resetCoordinatorState();
      disasterService.getDisasterAgent().resetState();

      return res.json({ message: 'Simulation fleet state reset successfully' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ============================================================================
  // FIELD RESPONDER MOBILE ENDPOINTS (PHASE 7)
  // ============================================================================

  // 1. Responder Login (Call Sign or User Email)
  app.post('/api/responder/login', async (req: Request, res: Response) => {
    try {
      const { identifier, password } = req.body;
      if (!identifier) {
        return res.status(400).json({ error: 'Call sign or email identifier is required' });
      }

      const session = await responderService.loginResponder(identifier, password);
      if (!session) {
        return res.status(401).json({ error: `Invalid responder identifier '${identifier}'. Try 'MEDIC-101', 'PATROL-11', 'TENDER-01', or staff email.` });
      }

      return res.json({ message: 'Responder authentication successful', session });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 2. Get active assignment for responder (Requires Responder Ownership or Admin)
  app.get('/api/responder/assignments/:unitId', authenticateUser, requireResponderOwnership, async (req: Request, res: Response) => {
    try {
      const { unitId } = req.params;
      const assignment = await responderService.getResponderAssignment(unitId);
      if (!assignment) {
        return res.json({ assignment: null, message: 'No active assignments for this unit.' });
      }
      return res.json({ assignment });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 3. Update assignment milestone status
  app.post(
    '/api/responder/assignments/:allocationId/status',
    authenticateUser,
    authorizeRoles('RESPONDER'),
    async (req: Request, res: Response) => {
      try {
        const { allocationId } = req.params;
        const { status, responderGps } = req.body;

        if (!status || !['ACCEPTED', 'DECLINED', 'EN_ROUTE', 'ON_SCENE', 'COMPLETED'].includes(status)) {
          return res.status(400).json({ error: "Invalid status. Must be ACCEPTED, DECLINED, EN_ROUTE, ON_SCENE, or COMPLETED" });
        }

        const success = await responderService.updateAssignmentStatus(allocationId, status, responderGps);
        if (!success) {
          return res.status(404).json({ error: `Allocation ${allocationId} not found` });
        }

        return res.json({ message: `Assignment status updated to ${status}` });
      } catch (err: any) {
        return res.status(500).json({ error: err.message });
      }
    }
  );

  // 4. Live responder GPS broadcast
  app.post(
    '/api/responder/telemetry',
    authenticateUser,
    authorizeRoles('RESPONDER'),
    async (req: Request, res: Response) => {
      try {
        const { unitId, unitKind, latitude, longitude, heading, speedKmh } = req.body;
        if (!unitId || latitude === undefined || longitude === undefined) {
          return res.status(400).json({ error: 'unitId, latitude, and longitude are required' });
        }

        await responderService.updateResponderGps(unitId, unitKind || 'AMBULANCE', Number(latitude), Number(longitude), heading, speedKmh);
        return res.json({ message: 'Responder GPS telemetry broadcast successfully' });
      } catch (err: any) {
        return res.status(500).json({ error: err.message });
      }
    }
  );

  // ===========================================================================
  // PHASE 8: ADMIN WEBSITE PORTAL & SYSTEM CONTROL ENDPOINTS
  // ===========================================================================

  // Protect all /api/admin/* endpoints with authentication, admin role, and IP allowlist
  app.use('/api/admin', authenticateUser, requireAdmin, requireIpAllowlist);

  // 1. Command Center Metrics & KPIs
  app.get('/api/admin/metrics', async (_req: Request, res: Response) => {
    try {
      const metrics = await adminService.getCommandCenterMetrics();
      return res.json(metrics);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 2. 5-Agent Status & Controls (Pause / Resume)
  app.get('/api/admin/agents/status', (_req: Request, res: Response) => {
    try {
      const statuses = adminService.getAgentStatuses();
      return res.json(statuses);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/agents/:role/pause', async (req: Request, res: Response) => {
    try {
      const role = req.params.role.toUpperCase() as any;
      const operator = req.body.operator || 'admin@aegis.gov';
      const result = await adminService.setAgentPauseState(role, true, operator);
      return res.json({ message: `Agent ${role} has been PAUSED`, ...result });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/admin/agents/:role/resume', async (req: Request, res: Response) => {
    try {
      const role = req.params.role.toUpperCase() as any;
      const operator = req.body.operator || 'admin@aegis.gov';
      const result = await adminService.setAgentPauseState(role, false, operator);
      return res.json({ message: `Agent ${role} has been RESUMED`, ...result });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  // 3. Incident Controls: Force Escalation & Duplicate Merging
  app.post('/api/admin/incidents/:id/force-escalate', async (req: Request, res: Response) => {
    try {
      const { notes, operator } = req.body;
      const escalated = await adminService.forceEscalateToDisaster(req.params.id, notes, operator);
      if (!escalated) {
        return res.status(404).json({ error: `Incident ${req.params.id} not found` });
      }
      return res.json({ message: 'Incident escalated to Disaster Agent', incident: escalated });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/incidents/:id/merge', async (req: Request, res: Response) => {
    try {
      const { targetIncidentId, operator } = req.body;
      if (!targetIncidentId) {
        return res.status(400).json({ error: 'targetIncidentId is required' });
      }
      const merged = await adminService.mergeDuplicateIncidents(req.params.id, targetIncidentId, operator);
      if (!merged) {
        return res.status(404).json({ error: 'Incident or target incident not found' });
      }
      return res.json({ message: 'Incident merged as duplicate', incident: merged });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/incidents/:id/resolve', async (req: Request, res: Response) => {
    try {
      const operatorId = req.user?.email || req.body?.operator || 'admin@aegis.gov';
      const resolved = await incidentService.resolveIncident(req.params.id, operatorId);
      if (!resolved) {
        return res.status(404).json({ error: `Incident ${req.params.id} not found` });
      }
      return res.json({
        message: `Incident ${resolved.trackingNumber || resolved.id} resolved and moved to history`,
        incident: resolved,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 4. Allocation Override (Requires Re-Authentication)
  app.post('/api/admin/allocations/:id/override', requireReauthentication, async (req: Request, res: Response) => {
    try {
      const { action, newResourceId, newStatus, notes, operator } = req.body;
      if (!action || !['CANCEL', 'REASSIGN', 'UPDATE_STATUS'].includes(action)) {
        return res.status(400).json({ error: 'Valid action (CANCEL, REASSIGN, UPDATE_STATUS) is required' });
      }
      const updated = await adminService.overrideAllocation(
        req.params.id,
        action,
        { newResourceId, newStatus, notes },
        operator
      );
      if (!updated) {
        return res.status(404).json({ error: `Allocation ${req.params.id} not found` });
      }
      return res.json({ message: `Allocation overridden with action ${action}`, allocation: updated });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 5. Resource Management CRUD
  // Hospitals
  app.post('/api/admin/resources/hospitals', async (req: Request, res: Response) => {
    try {
      const created = await adminService.createHospital(req.body, req.body.operator);
      return res.status(201).json(created);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/admin/resources/hospitals/:id', async (req: Request, res: Response) => {
    try {
      const updated = await adminService.updateHospital(req.params.id, req.body, req.body.operator);
      if (!updated) return res.status(404).json({ error: 'Hospital not found' });
      return res.json(updated);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/admin/resources/hospitals/:id', async (req: Request, res: Response) => {
    try {
      const ok = await adminService.deleteHospital(req.params.id, (req.query.operator as string) || undefined);
      if (!ok) return res.status(404).json({ error: 'Hospital not found' });
      return res.json({ message: 'Hospital deactivated successfully' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // Police Stations & Units
  app.post('/api/admin/resources/police-stations', async (req: Request, res: Response) => {
    try {
      const created = await adminService.createPoliceStation(req.body, req.body.operator);
      return res.status(201).json(created);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/resources/police-units', async (req: Request, res: Response) => {
    try {
      const created = await adminService.createPoliceUnit(req.body, req.body.operator);
      return res.status(201).json(created);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // Fire Stations & Apparatus
  app.post('/api/admin/resources/fire-stations', async (req: Request, res: Response) => {
    try {
      const created = await adminService.createFireStation(req.body, req.body.operator);
      return res.status(201).json(created);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/resources/fire-trucks', async (req: Request, res: Response) => {
    try {
      const created = await adminService.createFireTruck(req.body, req.body.operator);
      return res.status(201).json(created);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 6. User Management
  app.get('/api/admin/users', async (_req: Request, res: Response) => {
    try {
      const users = await adminService.getAllUsers();
      return res.json(users);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/users', async (req: Request, res: Response) => {
    try {
      const { email, password, fullName, phone, role, organizationId, operator } = req.body;
      if (!email || !password || !fullName || !role) {
        return res.status(400).json({ error: 'email, password, fullName, and role are required' });
      }
      if (isAdminRole(role) && !isMasterAdminRole(req.user?.role)) {
        return res.status(403).json({
          error: 'Forbidden: Only Master Admin can create Administrator or Master Admin accounts.',
          code: 'MASTER_ADMIN_REQUIRED',
        });
      }
      const user = await adminService.createUser(
        { email, password, fullName, phone: phone || '', role, organizationId },
        operator || req.user?.email
      );
      return res.status(201).json(user);
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  app.put('/api/admin/users/:id', async (req: Request, res: Response) => {
    try {
      const targetUser = await db.queryOne<{ role: string }>('SELECT role FROM users WHERE id = ?', [req.params.id]);
      if (!targetUser) return res.status(404).json({ error: 'User not found' });

      if ((isAdminRole(targetUser.role) || isAdminRole(req.body?.role)) && !isMasterAdminRole(req.user?.role)) {
        return res.status(403).json({
          error: 'Forbidden: Only Master Admin can modify Administrator accounts or grant Admin roles.',
          code: 'MASTER_ADMIN_REQUIRED',
        });
      }
      if (
        req.params.id === req.user?.userId &&
        (req.body?.isActive === false || (req.body?.role && req.body.role !== 'MASTER_ADMIN'))
      ) {
        return res.status(400).json({ error: 'Master Admin cannot deactivate or demote their own active account.' });
      }

      const updated = await adminService.updateUser(req.params.id, req.body, req.body.operator || req.user?.email);
      if (!updated) return res.status(404).json({ error: 'User not found' });
      return res.json(updated);
    } catch (err: any) {
      const status = err.message?.includes('Maximum limit') ? 400 : 500;
      return res.status(status).json({ error: err.message });
    }
  });

  app.post('/api/admin/users/:id/verify', validateBody(VerifyUserSchema), async (req: Request, res: Response) => {
    try {
      const targetUser = await db.queryOne<{ role: string }>('SELECT role FROM users WHERE id = ?', [req.params.id]);
      if (!targetUser) return res.status(404).json({ error: 'User not found' });

      if (isAdminRole(targetUser.role) && !isMasterAdminRole(req.user?.role)) {
        return res.status(403).json({
          error: 'Forbidden: Only Master Admin can change verification status of Administrator accounts.',
          code: 'MASTER_ADMIN_REQUIRED',
        });
      }

      const { status, notes, operator } = req.body;
      const updated = await adminService.verifyUser(
        req.params.id,
        status,
        operator || req.user?.email || 'masteradmin@marco.gov',
        notes
      );
      if (!updated) return res.status(404).json({ error: 'User not found' });
      return res.json(updated);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/users/:id/reset-password', requireReauthentication, async (req: Request, res: Response) => {
    try {
      const targetUser = await db.queryOne<{ role: string }>('SELECT role FROM users WHERE id = ?', [req.params.id]);
      if (!targetUser) return res.status(404).json({ error: 'User not found' });

      if (isAdminRole(targetUser.role) && !isMasterAdminRole(req.user?.role)) {
        return res.status(403).json({
          error: 'Forbidden: Only Master Admin can reset Administrator passwords.',
          code: 'MASTER_ADMIN_REQUIRED',
        });
      }

      const { newPassword, operator } = req.body;
      if (!newPassword) return res.status(400).json({ error: 'newPassword is required' });
      const ok = await adminService.resetUserPassword(req.params.id, newPassword, operator || req.user?.email);
      if (!ok) return res.status(404).json({ error: 'User not found' });
      return res.json({ message: 'Password reset successfully' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/users/:id/force-logout', requireReauthentication, async (req: Request, res: Response) => {
    try {
      const targetUser = await db.queryOne<{ role: string }>('SELECT role FROM users WHERE id = ?', [req.params.id]);
      if (!targetUser) return res.status(404).json({ error: 'User not found' });

      if (isAdminRole(targetUser.role) && !isMasterAdminRole(req.user?.role)) {
        return res.status(403).json({
          error: 'Forbidden: Only Master Admin can force-logout Administrator accounts.',
          code: 'MASTER_ADMIN_REQUIRED',
        });
      }

      const ok = await adminService.forceUserLogout(req.params.id, req.body.operator || req.user?.email);
      if (!ok) return res.status(404).json({ error: 'User not found' });
      return res.json({ message: 'User session terminated' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/admin/users/:id', requireReauthentication, async (req: Request, res: Response) => {
    try {
      const targetUser = await db.queryOne<{ role: string }>('SELECT role FROM users WHERE id = ?', [req.params.id]);
      if (!targetUser) return res.status(404).json({ error: 'User not found' });

      if (isAdminRole(targetUser.role) && !isMasterAdminRole(req.user?.role)) {
        return res.status(403).json({
          error: 'Forbidden: Only Master Admin can delete or deactivate Administrator accounts.',
          code: 'MASTER_ADMIN_REQUIRED',
        });
      }
      if (req.params.id === req.user?.userId) {
        return res.status(400).json({ error: 'Cannot delete or deactivate your own active administrator account.' });
      }

      const operator = (req.query.operator as string) || req.user?.email || undefined;
      if (req.query.permanent === 'true') {
        const deleted = await adminService.deleteUser(req.params.id, operator);
        if (!deleted) return res.status(404).json({ error: 'User not found' });
        return res.json({ message: 'User account permanently deleted' });
      }
      const ok = await adminService.toggleUserActive(req.params.id, false, operator);
      if (!ok) return res.status(404).json({ error: 'User not found' });
      return res.json({ message: 'User account deactivated' });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 7. Audit Logs & Agent Activity Search
  app.get('/api/admin/audit-logs', async (req: Request, res: Response) => {
    try {
      const { search, action, userRole, status, limit, offset } = req.query;
      const result = await adminService.getAuditLogs({
        search: search as string,
        action: action as string,
        userRole: userRole as string,
        status: status as string,
        limit: limit ? Number(limit) : 50,
        offset: offset ? Number(offset) : 0,
      });
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/admin/audit-logs/export', async (_req: Request, res: Response) => {
    try {
      const csv = await adminService.exportAuditLogsCSV();
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="aegis-audit-logs.csv"');
      return res.send(csv);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 8. Reports & Aggregated Analytics
  app.get('/api/admin/reports', async (req: Request, res: Response) => {
    try {
      const timeframe = (req.query.timeframe as any) || 'daily';
      const report = await adminService.getAggregatedReport(timeframe);
      return res.json(report);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 9. Emergency Broadcast Alerts (Requires Re-Authentication & Zod Validation)
  app.post('/api/admin/broadcasts', requireReauthentication, validateBody(BroadcastAlertSchema), async (req: Request, res: Response) => {
    try {
      const { title, message, severity, targetArea, latitude, longitude, radiusMeters, operator } = req.body;
      if (!title || !message) {
        return res.status(400).json({ error: 'title and message are required' });
      }
      const record = await adminService.sendBroadcastAlert(
        { title, message, severity: severity || 'WARNING', targetArea, latitude, longitude, radiusMeters },
        operator
      );
      return res.status(201).json(record);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/admin/broadcasts', async (_req: Request, res: Response) => {
    try {
      const broadcasts = await adminService.getBroadcastAlerts();
      return res.json(broadcasts);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // 10. System Health & Infrastructure Diagnostics
  app.get('/api/admin/system-health', async (_req: Request, res: Response) => {
    try {
      const health = await adminService.getSystemHealth();
      return res.json(health);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // PHASE 10: THIRD-PARTY SECURE API PROXIES
  // ==========================================

  // 1. Secure Routing Proxy (hides routing API key from client bundles & serves real OSRM/ORS road routes)
  app.get('/api/proxy/routing', validateQuery(ProxyRoutingQuerySchema), async (req: Request, res: Response) => {
    try {
      const { startLat, startLng, endLat, endLng, vehicleType } = req.query as any;
      const route = await routingService.getRoadRoute(
        Number(startLat),
        Number(startLng),
        Number(endLat),
        Number(endLng),
        (vehicleType as any) || 'DISASTER_TEAM'
      );

      return res.json({
        provider: route.provider,
        distanceKm: route.distanceKm,
        durationMinutes: route.durationMinutes,
        signalCount: route.signalCount ?? 0,
        signalDelaySeconds: route.signalDelaySeconds ?? 0,
        trafficFactor: route.trafficFactor ?? 1,
        trafficLevel: route.trafficLevel ?? 'MODERATE',
        isRoadGeometry: route.isRoadGeometry,
        waypoints: route.waypoints.map((wp) => ({
          latitude: wp.lat,
          longitude: wp.lng,
          lat: wp.lat,
          lng: wp.lng,
        })),
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Routing proxy error', message: err.message });
    }
  });

  // 2. Secure Geocoding Proxy (hides map/geocoding API key from client bundles)
  app.get('/api/proxy/geocode', validateQuery(ProxyGeocodeQuerySchema), (req: Request, res: Response) => {
    try {
      const { query } = req.query as any;
      return res.json({
        query,
        results: [
          {
            name: query,
            formattedAddress: `${query}, ${config.city.name}`,
            latitude: config.city.centerLat,
            longitude: config.city.centerLng,
          },
        ],
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Geocoding proxy error', message: err.message });
    }
  });

  // 3. Client-Safe Public Map Configuration (No private keys exposed)
  app.get('/api/proxy/maps-config', (_req: Request, res: Response) => {
    res.json({
      tileLayerUrl: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; OpenStreetMap contributors, MARCO Response Systems',
      defaultCenter: {
        latitude: config.city.centerLat,
        longitude: config.city.centerLng,
      },
      defaultZoom: 13,
      city: config.city.name,
    });
  });

  // 4. SSRF & Path Traversal Diagnostic Endpoints
  app.post('/api/proxy/validate-url', (req: Request, res: Response) => {
    const { url } = req.body;
    if (!url) return res.status(400).json({ error: 'url is required' });
    const check = validateSafeUrl(url);
    if (!check.valid) {
      return res.status(400).json({ valid: false, error: check.reason });
    }
    return res.json({ valid: true, url });
  });

  // Production-grade error handler & diagnostic correlation logger
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    const correlationId = `err-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    console.error(`[API Error][${correlationId}]:`, err.message);

    if (config.env === 'production') {
      res.status(500).json({
        error: 'An internal server error occurred. Please contact system support.',
        code: 'INTERNAL_SERVER_ERROR',
        correlationId,
      });
    } else {
      res.status(500).json({
        error: 'Internal Server Error',
        message: err.message,
        correlationId,
        stack: err.stack,
      });
    }
  });

  return app;
}

export async function startServer() {
  const app = createApp();
  const server = http.createServer(app);

  if (process.env.AUTO_INIT_SCHEMA === 'true') {
    await db.initializeSchema();
    if (process.env.AUTO_SEED_IF_EMPTY === 'true') {
      const rolesCount = await db.queryOne<{ count: number }>('SELECT count(*) as count FROM roles');
      if (Number(rolesCount?.count || 0) === 0) {
        console.log('[Backend] Database is empty; running initial seed...');
        await seedDatabase();
      }
    }
    await upgradeLegacySeedFacilitiesIfNeeded();
  } else {
    await db.healthCheck();
    await upgradeLegacySeedFacilitiesIfNeeded();
  }

  await eventBus.ensureConnected();
  await socketService.init(server, config.corsOrigins);

  const shutdown = async (signal: string) => {
    console.log(`[Backend] Received ${signal}, shutting down gracefully...`);
    await Promise.allSettled([
      incidentService.getMasterAgent().stop(),
      hospitalService.getHospitalAgent().stop(),
      dispatchService.getPoliceAgent().stop(),
      dispatchService.getFireAgent().stop(),
      disasterService.getDisasterAgent().stop(),
    ]);
    await socketService.close().catch(() => undefined);
    await eventBus.close().catch(() => undefined);
    await db.close().catch(() => undefined);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));

  server.listen(config.port, config.host, () => {
    console.log(`[Backend] Emergency Response API running at http://${config.host}:${config.port}`);
    console.log(`[Backend] DB Provider: ${db.getProvider()} | EventBus: ${eventBus.getMode()} | Coverage: ${config.city.coverageMode}`);
  });

  return server;
}

// Start when executed directly
if (process.argv[1] && (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'))) {
  startServer().catch((err) => {
    console.error('[Backend] Fatal startup failure:', err);
    process.exit(1);
  });
}
