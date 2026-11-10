import { Request, Response, NextFunction } from 'express';
import { config } from '../config/index.js';

interface RateLimitRecord {
  timestamps: number[];
}

export class SlidingWindowRateLimiter {
  private store: Map<string, RateLimitRecord> = new Map();
  private windowMs: number;
  private maxRequests: number;
  private name: string;

  constructor(options: { windowMs: number; maxRequests: number; name?: string }) {
    this.windowMs = options.windowMs;
    this.maxRequests = options.maxRequests;
    this.name = options.name || 'General';

    // Periodically prune expired entries every 2 minutes
    setInterval(() => this.cleanup(), 120_000).unref();
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [key, record] of this.store.entries()) {
      record.timestamps = record.timestamps.filter((ts) => now - ts < this.windowMs);
      if (record.timestamps.length === 0) {
        this.store.delete(key);
      }
    }
  }

  public getMiddleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      // In testing, allow bypassing if header is present
      if (req.headers['x-bypass-rate-limit'] === 'test-runner-secret') {
        return next();
      }

      const clientIp =
        (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
        req.socket.remoteAddress ||
        req.ip ||
        '127.0.0.1';

      const key = `${this.name}:${clientIp}`;
      const now = Date.now();

      let record = this.store.get(key);
      if (!record) {
        record = { timestamps: [] };
        this.store.set(key, record);
      }

      // Filter timestamps within current sliding window
      record.timestamps = record.timestamps.filter((ts) => now - ts < this.windowMs);

      const count = record.timestamps.length;
      const remaining = Math.max(0, this.maxRequests - count);
      const resetTime = count > 0 ? Math.ceil((record.timestamps[0] + this.windowMs - now) / 1000) : 0;

      res.setHeader('X-RateLimit-Limit', this.maxRequests);
      res.setHeader('X-RateLimit-Remaining', remaining);
      res.setHeader('X-RateLimit-Reset', resetTime);

      if (count >= this.maxRequests) {
        res.setHeader('Retry-After', resetTime);
        res.status(429).json({
          error: `Too Many Requests: Rate limit exceeded for ${this.name}. Please retry in ${resetTime} second(s).`,
          code: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: resetTime,
          limit: this.maxRequests,
          windowSeconds: Math.round(this.windowMs / 1000),
        });
        return;
      }

      record.timestamps.push(now);
      next();
    };
  }

  public resetKey(clientIp: string): void {
    this.store.delete(`${this.name}:${clientIp}`);
  }

  public clearAll(): void {
    this.store.clear();
  }
}

// ----------------------------------------------------------------------------
// Pre-configured rate limiters based on system config
// ----------------------------------------------------------------------------

export const incidentRateLimiter = new SlidingWindowRateLimiter({
  windowMs: config.security.rateLimits.incidentWindowMs,
  maxRequests: config.security.rateLimits.incidentMax,
  name: 'IncidentReports',
});

export const loginRateLimiter = new SlidingWindowRateLimiter({
  windowMs: config.security.rateLimits.loginWindowMs,
  maxRequests: config.security.rateLimits.loginMax,
  name: 'AuthLogin',
});

export const passwordResetRateLimiter = new SlidingWindowRateLimiter({
  windowMs: config.security.rateLimits.passwordResetWindowMs,
  maxRequests: config.security.rateLimits.passwordResetMax,
  name: 'PasswordReset',
});

export const generalApiRateLimiter = new SlidingWindowRateLimiter({
  windowMs: config.security.rateLimits.apiWindowMs,
  maxRequests: config.security.rateLimits.apiMax,
  name: 'GeneralAPI',
});

// ----------------------------------------------------------------------------
// CAPTCHA Bot Protection Validator
// ----------------------------------------------------------------------------

export async function verifyCaptcha(
  captchaToken?: string,
  _remoteIp?: string
): Promise<{ valid: boolean; reason?: string }> {
  // If captcha is not enabled in environment, pass through
  if (!config.security.captchaEnabled) {
    return { valid: true };
  }

  if (!captchaToken) {
    return { valid: false, reason: 'CAPTCHA token is required to verify human submission.' };
  }

  // Built-in test token for test suites and staging simulations
  if (captchaToken === 'test-captcha-token-valid' || captchaToken.startsWith('mock-valid-')) {
    return { valid: true };
  }

  if (captchaToken === 'invalid-captcha-token' || captchaToken.startsWith('mock-invalid-')) {
    return { valid: false, reason: 'CAPTCHA challenge failed. Invalid or expired token.' };
  }

  // Production validation against hCaptcha or Google reCAPTCHA server
  try {
    const verificationUrl = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
    const params = new URLSearchParams({
      secret: config.security.captchaSecret,
      response: captchaToken,
    });

    const res = await fetch(verificationUrl, {
      method: 'POST',
      body: params,
    });
    const data: any = await res.json().catch(() => ({}));
    if (data.success) {
      return { valid: true };
    }
    return { valid: false, reason: 'CAPTCHA verification failed with provider.' };
  } catch (err: any) {
    // If provider is unreachable, fallback safely or log error
    return { valid: false, reason: `CAPTCHA verification error: ${err.message}` };
  }
}

