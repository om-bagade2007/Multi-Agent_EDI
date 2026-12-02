import { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import { config } from '../config/index.js';

/**
 * Configure Helmet with strict Content Security Policy & Security Headers
 */
export const helmetMiddleware = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", 'ws:', 'wss:'],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      baseUri: ["'self'"],
      upgradeInsecureRequests: config.env === 'production' ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false, // Allows cross-origin map tile assets
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  dnsPrefetchControl: { allow: false },
  frameguard: { action: 'deny' },
  hidePoweredBy: true,
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
  ieNoOpen: true,
  noSniff: true,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  xssFilter: true,
});

/**
 * Additional Custom Security Headers Middleware
 * Sets Permissions-Policy, X-Download-Options, and Cache-Control on sensitive endpoints.
 */
export function customSecurityHeaders(req: Request, res: Response, next: NextFunction): void {
  // Disallow unnecessary browser features (camera, microphone)
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');

  // IE download guard
  res.setHeader('X-Download-Options', 'noopen');

  // Stricter anti-framing header
  res.setHeader('X-Frame-Options', 'DENY');

  // Prevent MIME type sniffing
  res.setHeader('X-Content-Type-Options', 'nosniff');

  // Ensure sensitive API endpoints are not cached in browser/proxy
  if (req.path.startsWith('/api/auth') || req.path.startsWith('/api/admin')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }

  next();
}

/**
 * HTTPS Enforcement Middleware
 * Redirects insecure HTTP traffic to HTTPS in production
 */
export function httpsEnforcementMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (config.security.enforceHttps && req.path !== '/api/health') {
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    if (!isHttps) {
      const host = req.headers.host || config.host;
      return res.redirect(301, `https://${host}${req.originalUrl}`);
    }
  }
  next();
}

/**
 * CSRF Protection Middleware for Browser Mutation Requests
 * Validates Origin or Referer against allowed CORS origins on cookie-based mutations.
 */
export function csrfProtectionMiddleware(req: Request, res: Response, next: NextFunction): void {
  // Only state-changing methods are susceptible to CSRF
  if (!['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) {
    return next();
  }

  // Exempt mobile apps presenting Bearer Authorization tokens (CSRF only applies to ambient cookies)
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return next();
  }

  // Exempt webhooks or machine-to-machine calls presenting api key header
  if (req.headers['x-api-key']) {
    return next();
  }

  const origin = req.headers.origin;
  const referer = req.headers.referer;

  // If request contains an origin header, verify against configured CORS origins
  if (origin) {
    const isAllowed = config.corsOrigins.some(
      (allowed) => allowed === '*' || allowed.toLowerCase() === origin.toLowerCase()
    );
    if (!isAllowed) {
      res.status(403).json({
        error: 'Forbidden: Cross-Site Request Forgery (CSRF) validation failed. Origin not permitted.',
        code: 'CSRF_ORIGIN_INVALID',
      });
      return;
    }
    return next();
  }

  // Fallback check on Referer header if Origin is absent
  if (referer) {
    try {
      const parsedReferer = new URL(referer);
      const refererOrigin = parsedReferer.origin;
      const isAllowed = config.corsOrigins.some(
        (allowed) => allowed === '*' || allowed.toLowerCase() === refererOrigin.toLowerCase()
      );
      if (!isAllowed) {
        res.status(403).json({
          error: 'Forbidden: Cross-Site Request Forgery (CSRF) validation failed. Referer not permitted.',
          code: 'CSRF_REFERER_INVALID',
        });
        return;
      }
    } catch {
      // Ignore invalid URL format
    }
  }

  next();
}

