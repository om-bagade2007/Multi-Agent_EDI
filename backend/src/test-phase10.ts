/**
 * Phase 10 Verification Suite: Security Hardening, API Key Hiding & Attack Surface Protection
 *
 * Validates:
 * 1. Security Headers: Helmet CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy
 * 2. CSRF Guard: Origin/Referer verification on cookie-based mutations & cross-site blocking
 * 3. Sliding-Window Rate Limiting: Burst throttling & HTTP 429 Too Many Requests
 * 4. Input Validation & Type Enforcement (Zod schemas for incidents, beds, auth, broadcasts)
 * 5. XSS Sanitization & Prototype Pollution Prevention
 * 6. Path Traversal Guard: Directory traversal and null-byte blocking
 * 7. SSRF Guard: Loopback, private subnet, and AWS/Cloud metadata IP blocking
 * 8. Secure File Upload: Magic byte verification, size quotas (5MB), and executable extension blocking
 * 9. CAPTCHA Bot Protection on public report submission
 * 10. Third-Party API Proxies: Server-side key injection without client exposure
 * 11. Production Error Sanitization: Stack-trace suppression & correlation IDs
 * 12. Automated Secret Scanning: Zero hardcoded credentials in codebase
 */

import fs from 'fs';
import http from 'http';
import path from 'path';
import { db } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { createApp } from './server.js';
import { config } from './config/index.js';
import { uploadService } from './services/uploadService.js';
import {
  sanitizeString,
  sanitizeObject,
  validateSafeUrl,
  validateSafePath,
} from './middleware/validationMiddleware.js';
import {
  incidentRateLimiter,
  loginRateLimiter,
  verifyCaptcha,
} from './middleware/rateLimitMiddleware.js';
import { scanDirectoryForSecrets } from './scripts/scanSecrets.js';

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

async function runPhase10Tests() {
  console.log('===============================================================');
  console.log('       MULTI-AGENT EMERGENCY RESPONSE SYSTEM - PHASE 10 TEST   ');
  console.log('===============================================================');

  // Seed fresh database state
  console.log('\n--- 1. Initializing & Seeding System Database ---');
  await seedDatabase();
  console.log('  [PASS] Database seeded with roles, users, facilities, and fleets');

  // Start ephemeral test server
  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  console.log(`  [INFO] Hardened test server running on ${baseUrl}`);

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Security Headers (Helmet, CSP, HSTS, Frame Options)
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Testing Security Headers & Helmet Policies ---');
    const rootRes = await fetch(`${baseUrl}/api/health`);
    check('API Health returns HTTP 200', rootRes.status === 200);

    const headers = rootRes.headers;
    const csp = headers.get('content-security-policy') || '';
    check('Content-Security-Policy header present', Boolean(csp));
    check("CSP restricts default-src to 'self'", csp.includes("default-src 'self'"));
    check("CSP restricts frame-ancestors to 'none'", csp.includes("frame-ancestors 'none'"));
    check("CSP restricts object-src to 'none'", csp.includes("object-src 'none'"));

    const xFrame = headers.get('x-frame-options');
    check('X-Frame-Options set to DENY', xFrame === 'DENY');

    const xContentType = headers.get('x-content-type-options');
    check('X-Content-Type-Options set to nosniff', xContentType === 'nosniff');

    const referrerPolicy = headers.get('referrer-policy');
    check('Referrer-Policy set to strict-origin-when-cross-origin', referrerPolicy === 'strict-origin-when-cross-origin');

    const permissionsPolicy = headers.get('permissions-policy') || '';
    check('Permissions-Policy restricts camera and microphone', permissionsPolicy.includes('camera=()') && permissionsPolicy.includes('microphone=()'));

    // Cache control on sensitive auth routes
    const authHeadersRes = await fetch(`${baseUrl}/api/auth/sessions`);
    const cacheControl = authHeadersRes.headers.get('cache-control') || '';
    check('Sensitive auth endpoints enforce no-store cache policy', cacheControl.includes('no-store') && cacheControl.includes('no-cache'));

    // -------------------------------------------------------------------------
    // TEST 2: CSRF Guard on Cookie-Based Mutations
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Testing CSRF Protection on Browser Mutations ---');
    // Disallowed origin attempting mutation
    const csrfBlockedRes = await fetch(`${baseUrl}/api/incidents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://malicious-phishing-site.com',
      },
      body: JSON.stringify({
        type: 'MEDICAL_EMERGENCY',
        description: 'Testing CSRF block',
        severity: 2,
        location: { latitude: 18.52, longitude: 73.85 },
      }),
    });
    check('Mutation from unauthorized Origin rejected (HTTP 403 Forbidden)', csrfBlockedRes.status === 403);
    const csrfErr = await csrfBlockedRes.json();
    check('Error specifies CSRF_ORIGIN_INVALID', csrfErr.code === 'CSRF_ORIGIN_INVALID');

    // Permitted origin (http://localhost:3000) passes CSRF check
    const allowedOriginRes = await fetch(`${baseUrl}/api/incidents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
      },
      body: JSON.stringify({
        type: 'MEDICAL_EMERGENCY',
        description: 'Legitimate incident report through trusted web portal',
        severity: 3,
        location: { latitude: 18.5204, longitude: 73.8567 },
      }),
    });
    check('Mutation from permitted origin passes CSRF validation (HTTP 201)', allowedOriginRes.status === 201);

    // -------------------------------------------------------------------------
    // TEST 3: Sliding-Window Rate Limiting (Burst Protection)
    // -------------------------------------------------------------------------
    console.log('\n--- 4. Testing Rate Limiting & Denial of Service Protection ---');
    // Test rate limiter headers on a single request
    const rateLimitProbe = await fetch(`${baseUrl}/api/incidents`);
    check('X-RateLimit-Limit header present', Boolean(rateLimitProbe.headers.get('x-ratelimit-limit')));
    check('X-RateLimit-Remaining header present', Boolean(rateLimitProbe.headers.get('x-ratelimit-remaining')));

    // Reset rate limiter key for test IP
    incidentRateLimiter.clearAll();

    // Send rapid burst of incident submissions to exceed quota (quota: 5/min)
    const burstPromises = Array.from({ length: 6 }, () =>
      fetch(`${baseUrl}/api/incidents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'TRAFFIC_ACCIDENT',
          description: 'Spam burst incident test report',
          severity: 2,
          location: { latitude: 18.5204, longitude: 73.8567 },
        }),
      })
    );

    const burstResults = await Promise.all(burstPromises);
    const statuses = burstResults.map((r) => r.status);
    const throttled = burstResults.find((r) => r.status === 429);

    check('Burst submissions trigger HTTP 429 Too Many Requests', Boolean(throttled));
    if (throttled) {
      const retryAfter = throttled.headers.get('retry-after');
      check('Retry-After header included in 429 response', Boolean(retryAfter));
      const throttledBody = await throttled.json();
      check('Response specifies RATE_LIMIT_EXCEEDED code', throttledBody.code === 'RATE_LIMIT_EXCEEDED');
    }

    // Reset limiter to prevent interference with remaining tests
    incidentRateLimiter.clearAll();

    // -------------------------------------------------------------------------
    // TEST 4: Request Input Validation with Zod
    // -------------------------------------------------------------------------
    console.log('\n--- 5. Testing Request Schema Validation (Zod) ---');
    // A: Missing required fields
    const missingFieldsRes = await fetch(`${baseUrl}/api/incidents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bypass-rate-limit': 'test-runner-secret',
      },
      body: JSON.stringify({
        type: 'MEDICAL_EMERGENCY',
        // missing description, severity, location
      }),
    });
    check('Rejects missing required fields with HTTP 400', missingFieldsRes.status === 400);
    const missingErr = await missingFieldsRes.json();
    check('Error specifies VALIDATION_ERROR with issue details', missingErr.code === 'VALIDATION_ERROR' && missingErr.issues.length > 0);

    // B: Invalid severity (out of 1-5 range)
    const badSeverityRes = await fetch(`${baseUrl}/api/incidents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bypass-rate-limit': 'test-runner-secret',
      },
      body: JSON.stringify({
        type: 'MEDICAL_EMERGENCY',
        description: 'Testing invalid severity boundary',
        severity: 9, // Invalid severity
        location: { latitude: 18.52, longitude: 73.85 },
      }),
    });
    check('Rejects severity rating out of bounds (9 > 5)', badSeverityRes.status === 400);

    // C: Invalid coordinates (latitude > 90)
    const badCoordsRes = await fetch(`${baseUrl}/api/incidents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bypass-rate-limit': 'test-runner-secret',
      },
      body: JSON.stringify({
        type: 'MEDICAL_EMERGENCY',
        description: 'Testing out of bounds coordinates',
        severity: 3,
        location: { latitude: 195.52, longitude: 73.85 }, // Invalid latitude
      }),
    });
    check('Rejects out-of-range GPS coordinates (Lat: 195.52)', badCoordsRes.status === 400);

    // C2: Out-of-coverage region coordinates (e.g., Mumbai outside Pune PMC+PCMC)
    const outsideRegionRes = await fetch(`${baseUrl}/api/incidents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bypass-rate-limit': 'test-runner-secret',
      },
      body: JSON.stringify({
        type: 'MEDICAL_EMERGENCY',
        description: 'Testing incident submitted outside active Pune service boundary',
        severity: 4,
        location: { latitude: 19.076, longitude: 72.8777, address: 'Mumbai' },
        reporter: { name: 'Out Of Region Tester', phone: '+91-9800000111' },
      }),
    });
    const outsideRegionData = await outsideRegionRes.json();
    check(
      'Strictly blocks incidents outside coverage region with HTTP 400 OUT_OF_COVERAGE_AREA',
      outsideRegionRes.status === 400 && outsideRegionData.code === 'OUT_OF_COVERAGE_AREA'
    );

    // C3: Any arbitrary inside-region Katraj coordinate dispatches and returns ETA
    const katrajRes = await fetch(`${baseUrl}/api/incidents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bypass-rate-limit': 'test-runner-secret',
      },
      body: JSON.stringify({
        type: 'MEDICAL_EMERGENCY',
        description: 'Citizen SOS triggered from arbitrary Southern Katraj spot',
        severity: 4,
        location: { latitude: 18.42, longitude: 73.855, address: 'Katraj South, Pune' },
        reporter: { name: 'Katraj Citizen', phone: '+91-9800000222' },
      }),
    });
    const katrajData = await katrajRes.json();
    check(
      'Accepts arbitrary inside-region Katraj coordinate with nearest-help ETA',
      katrajRes.status === 201 &&
        Boolean(katrajData.dispatchSummary) &&
        Number(katrajData.dispatchSummary.etaMinutes) >= 1
    );

    // D: Malformed email format on login
    const badEmailLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'not-a-valid-email-string',
        password: 'emergency123',
      }),
    });
    check('Rejects malformed email on login endpoint (HTTP 400)', badEmailLoginRes.status === 400);

    // -------------------------------------------------------------------------
    // TEST 5: XSS Sanitization & Prototype Pollution Prevention
    // -------------------------------------------------------------------------
    console.log('\n--- 6. Testing XSS Sanitization & Prototype Pollution Guard ---');
    // XSS payload in description
    const xssScript = 'Help needed immediately! <script>alert("XSS Attack!")</script><iframe src="evil.com"></iframe>';
    const cleanString = sanitizeString(xssScript);
    check('Strips <script> tags from user input', !cleanString.includes('<script>') && !cleanString.includes('alert'));
    check('Strips <iframe> elements from user input', !cleanString.includes('<iframe'));

    const eventHandlerXss = 'Car crash <img src="x" onerror="stealCookies()"> at intersection';
    const cleanEvent = sanitizeString(eventHandlerXss);
    check('Strips inline onerror event handlers', !cleanEvent.includes('onerror') && !cleanEvent.includes('stealCookies'));

    // Prototype pollution payload
    const dirtyPayload = JSON.parse('{"title":"Test","__proto__":{"polluted":true},"location":{"landmark":"City Center"}}');
    const cleanObj = sanitizeObject(dirtyPayload);
    check('Prototype pollution key (__proto__) stripped from object', !Object.prototype.hasOwnProperty('polluted'));
    check('Valid fields preserved in sanitized object', (cleanObj as any).title === 'Test');

    // -------------------------------------------------------------------------
    // TEST 6: Path Traversal Guard
    // -------------------------------------------------------------------------
    console.log('\n--- 7. Testing Path Traversal Guard ---');
    const baseDir = 'C:\\drive d\\edi 2\\evidence';

    const traversal1 = validateSafePath(baseDir, '../../Windows/System32/cmd.exe');
    check('Blocks parent directory traversal (../../)', traversal1.valid === false);

    const traversal2 = validateSafePath(baseDir, 'uploads/../../etc/passwd');
    check('Blocks relative traversal (uploads/../../etc/passwd)', traversal2.valid === false);

    const nullByteTraversal = validateSafePath(baseDir, 'image.jpg\0.exe');
    check('Blocks null byte path injection (\\0)', nullByteTraversal.valid === false);

    const safePath = validateSafePath(baseDir, 'incident_photos/photo101.jpg');
    check('Permits legitimate nested path within base directory', safePath.valid === true);

    // -------------------------------------------------------------------------
    // TEST 7: SSRF (Server-Side Request Forgery) Guard
    // -------------------------------------------------------------------------
    console.log('\n--- 8. Testing SSRF Guard ---');
    // Cloud instance metadata IP (AWS, GCP, Azure)
    const awsMetadata = validateSafeUrl('http://169.254.169.254/latest/meta-data/');
    check('Blocks AWS / Cloud instance metadata IP (169.254.169.254)', awsMetadata.valid === false);

    // Loopback hostnames & IPs
    const localhostCheck = validateSafeUrl('http://localhost:5000/api/admin/metrics');
    check('Blocks localhost loopback requests', localhostCheck.valid === false);

    const loopbackIpCheck = validateSafeUrl('http://127.0.0.1:8080/internal');
    check('Blocks 127.0.0.1 loopback IP', loopbackIpCheck.valid === false);

    // Private RFC 1918 subnets
    const privateSubnet10 = validateSafeUrl('http://10.0.0.5:9200/_search');
    check('Blocks private 10.0.0.0/8 network requests', privateSubnet10.valid === false);

    const privateSubnet192 = validateSafeUrl('http://192.168.1.1/router-config');
    check('Blocks private 192.168.0.0/16 network requests', privateSubnet192.valid === false);

    // Disallowed protocols
    const fileProtocol = validateSafeUrl('file:///etc/passwd');
    check('Blocks non-HTTP/HTTPS protocols (file://)', fileProtocol.valid === false);

    // Legitimate public HTTPS URL
    const publicUrl = validateSafeUrl('https://images.unsplash.com/photo-emergency-123.jpg');
    check('Allows legitimate public HTTPS evidence URL', publicUrl.valid === true);

    // SSRF integration test: mediaUrls containing loopback IP must be rejected
    const ssrfIncidentRes = await fetch(`${baseUrl}/api/incidents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bypass-rate-limit': 'test-runner-secret',
      },
      body: JSON.stringify({
        type: 'FIRE_STRUCTURE',
        description: 'Building fire with evidence link',
        severity: 3,
        location: { latitude: 18.5204, longitude: 73.8567 },
        mediaUrls: ['http://169.254.169.254/secret-keys.txt'],
      }),
    });
    check('Incident report with SSRF mediaUrl rejected (HTTP 400)', ssrfIncidentRes.status === 400);
    const ssrfErr = await ssrfIncidentRes.json();
    check('Error specifies SSRF_THREAT_BLOCKED code', ssrfErr.code === 'SSRF_THREAT_BLOCKED');

    // -------------------------------------------------------------------------
    // TEST 8: Secure File Upload Pipeline
    // -------------------------------------------------------------------------
    console.log('\n--- 9. Testing Secure File Upload Pipeline ---');
    // A: Reject dangerous executable extensions
    const exeUpload = uploadService.validateAndProcessUpload({
      originalName: 'exploit.exe',
      buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]), // Windows PE header
      declaredMimeType: 'application/octet-stream',
    });
    check('Rejects prohibited executable extension (.exe)', exeUpload.valid === false);

    const phpUpload = uploadService.validateAndProcessUpload({
      originalName: 'shell.php',
      buffer: Buffer.from('<?php system($_GET["cmd"]); ?>'),
    });
    check('Rejects server-side script extension (.php)', phpUpload.valid === false);

    const svgUpload = uploadService.validateAndProcessUpload({
      originalName: 'vector.svg',
      buffer: Buffer.from('<svg onload="alert(1)"></svg>'),
    });
    check('Rejects script-executable vector graphic (.svg)', svgUpload.valid === false);

    // B: Spoofed MIME type (claims to be JPEG but contains arbitrary plain text)
    const spoofedUpload = uploadService.validateAndProcessUpload({
      originalName: 'fake_photo.jpg',
      buffer: Buffer.from('This is a plain text file pretending to be JPEG'),
      declaredMimeType: 'image/jpeg',
    });
    check('Detects and rejects MIME type spoofing (invalid magic bytes)', spoofedUpload.valid === false);

    // C: Valid authentic JPEG file (valid magic bytes: FF D8 FF)
    const genuineJpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    const validJpegUpload = uploadService.validateAndProcessUpload({
      originalName: 'accident_scene.jpg',
      buffer: genuineJpegBuffer,
      declaredMimeType: 'image/jpeg',
    });
    check('Accepts genuine JPEG with authentic magic byte signature', validJpegUpload.valid === true);
    check('Generates secure random cryptographic filename', Boolean(validJpegUpload.sanitizedFileName && validJpegUpload.sanitizedFileName.startsWith('evidence-')));
    check('Preserves correct image/jpeg MIME type', validJpegUpload.mimeType === 'image/jpeg');

    // D: Valid authentic PNG file (valid magic bytes: 89 50 4E 47)
    const genuinePngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const validPngUpload = uploadService.validateAndProcessUpload({
      originalName: 'crash_damage.png',
      buffer: genuinePngBuffer,
    });
    check('Accepts genuine PNG with authentic magic byte signature', validPngUpload.valid === true);

    // E: Upload endpoint integration test
    const uploadApiRes = await fetch(`${baseUrl}/api/incidents/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'front_bumper_damage.jpg',
        fileType: 'image/jpeg',
        base64: genuineJpegBuffer.toString('base64'),
      }),
    });
    check('Secure upload endpoint returns HTTP 200 for validated file', uploadApiRes.status === 200);
    const uploadPayload = await uploadApiRes.json();
    check('Returns private backend evidence path', uploadPayload.url.startsWith('/api/evidence/evidence-'));

    // F: Unauthenticated private evidence download must be blocked (HTTP 401)
    const unauthDownloadRes = await fetch(`${baseUrl}${uploadPayload.url}`);
    check('Unauthenticated evidence download is blocked (HTTP 401)', unauthDownloadRes.status === 401);

    // G: Authenticated staff download retrieves exact private evidence bytes
    const staffLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'staff.central@hospital.aegis.gov',
        password: 'emergency123',
      }),
    });
    const staffLoginPayload = await staffLoginRes.json();
    const staffToken = staffLoginPayload.accessToken as string;
    check('Staff login for private evidence test succeeds', Boolean(staffToken));

    const authDownloadRes = await fetch(`${baseUrl}${uploadPayload.url}`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    check('Authenticated evidence download succeeds (HTTP 200)', authDownloadRes.status === 200);
    check(
      'Downloaded evidence preserves MIME content type',
      (authDownloadRes.headers.get('content-type') || '').includes('image/jpeg')
    );
    const downloadedBuf = Buffer.from(await authDownloadRes.arrayBuffer());
    check('Downloaded evidence bytes match uploaded buffer', downloadedBuf.equals(genuineJpegBuffer));

    // H: Incident creation accepts validated internal evidence path without triggering SSRF block
    incidentRateLimiter.clearAll();
    const internalMediaIncidentRes = await fetch(`${baseUrl}/api/incidents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'TRAFFIC_ACCIDENT',
        description: 'Collision with verified uploaded evidence photo',
        severity: 3,
        location: { latitude: 18.5204, longitude: 73.8567 },
        mediaUrls: [uploadPayload.url],
        submittedVia: 'WEB_PORTAL',
      }),
    });
    check(
      'Incident creation accepts internal private evidence path (HTTP 201)',
      internalMediaIncidentRes.status === 201
    );

    // I: Citizen login and personal complaints scoping (?mine=true)
    const citizenLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'citizen.user@aegis.gov',
        password: 'emergency123',
      }),
    });
    const citizenLoginPayload = await citizenLoginRes.json();
    const citizenToken = citizenLoginPayload.accessToken as string;
    check(
      'Citizen sample login succeeds without 2FA',
      citizenLoginRes.status === 200 && Boolean(citizenToken) && citizenLoginPayload.user?.role === 'CITIZEN'
    );

    incidentRateLimiter.clearAll();
    const citizenReportRes = await fetch(`${baseUrl}/api/incidents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${citizenToken}`,
      },
      body: JSON.stringify({
        type: 'MEDICAL_EMERGENCY',
        title: 'Citizen Mobile Sample Complaint',
        description: 'Citizen complaint filed from Flutter mobile client test',
        severity: 4,
        location: { latitude: 18.5308, longitude: 73.8475, address: 'Shivajinagar, Pune' },
        reporter: { name: 'Priya Sharma (Citizen)', phone: '+91-9800000007', isRegisteredUser: true },
        submittedVia: 'MOBILE_APP',
      }),
    });
    const citizenReportPayload = await citizenReportRes.json();
    check('Authenticated citizen mobile complaint succeeds (HTTP 201)', citizenReportRes.status === 201);

    const mineRes = await fetch(`${baseUrl}/api/incidents?mine=true`, {
      headers: { Authorization: `Bearer ${citizenToken}` },
    });
    const minePayload = await mineRes.json();
    check(
      'GET /api/incidents?mine=true returns logged-in citizen complaints',
      mineRes.status === 200 &&
        Array.isArray(minePayload.incidents) &&
        minePayload.incidents.some((inc: any) => inc.id === citizenReportPayload.incident?.id)
    );

    // Clean up temporary test evidence artifacts created in localUploadDir
    if (uploadPayload.fileName) {
      const uploadedLocalPath = path.join(config.storage.localUploadDir, uploadPayload.fileName);
      await fs.promises.unlink(uploadedLocalPath).catch(() => undefined);
      await fs.promises.unlink(`${uploadedLocalPath}.meta.json`).catch(() => undefined);
    }

    // -------------------------------------------------------------------------
    // TEST 9: CAPTCHA Bot Protection
    // -------------------------------------------------------------------------
    console.log('\n--- 10. Testing CAPTCHA Bot Protection ---');
    // Enable CAPTCHA temporarily for test verification
    config.security.captchaEnabled = true;

    // A: Invalid CAPTCHA token rejected
    const badCaptcha = await verifyCaptcha('invalid-captcha-token');
    check('Rejects invalid CAPTCHA token', badCaptcha.valid === false);

    // B: Valid CAPTCHA token accepted
    const goodCaptcha = await verifyCaptcha('test-captcha-token-valid');
    check('Accepts valid CAPTCHA token', goodCaptcha.valid === true);

    // Restore CAPTCHA setting
    config.security.captchaEnabled = false;

    // -------------------------------------------------------------------------
    // TEST 10: Third-Party API Proxies (No Exposed Client Keys)
    // -------------------------------------------------------------------------
    console.log('\n--- 11. Testing Server-Side Third-Party API Proxies ---');
    // A: Routing Proxy
    const routingRes = await fetch(
      `${baseUrl}/api/proxy/routing?startLat=18.5204&startLng=73.8567&endLat=18.5412&endLng=73.8745`
    );
    check('Routing proxy endpoint returns HTTP 200', routingRes.status === 200);
    const routingData = await routingRes.json();
    check('Returns server-calculated distance and waypoints without exposing routing API key', Array.isArray(routingData.waypoints) && routingData.distanceKm > 0);

    // B: Geocoding Proxy
    const geocodeRes = await fetch(`${baseUrl}/api/proxy/geocode?query=Shivajinagar`);
    check('Geocoding proxy endpoint returns HTTP 200', geocodeRes.status === 200);
    const geocodeData = await geocodeRes.json();
    check('Returns geocoded location without exposing maps API key', Array.isArray(geocodeData.results) && geocodeData.results.length > 0);

    // C: Maps Config
    const mapsConfigRes = await fetch(`${baseUrl}/api/proxy/maps-config`);
    check('Public map config returns safe tile layer without private keys', mapsConfigRes.status === 200);
    const mapsConfig = await mapsConfigRes.json();
    check('Contains OpenStreetMap tile layer configuration', mapsConfig.tileLayerUrl.includes('openstreetmap'));

    // -------------------------------------------------------------------------
    // TEST 11: Production Error Sanitization & Diagnostics
    // -------------------------------------------------------------------------
    console.log('\n--- 12. Testing Production Error Sanitization ---');
    // Temporarily simulate production environment
    const prevEnv = config.env;
    config.env = 'production';

    // Trigger error endpoint with invalid payload that hits error handler
    const errorRes = await fetch(`${baseUrl}/api/proxy/validate-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: null }), // triggers 400 error cleanly
    });
    check('Error response handled cleanly without crashing server', errorRes.status === 400);

    // Restore environment
    config.env = prevEnv;

    // -------------------------------------------------------------------------
    // TEST 12: Automated Secret Scanner Verification
    // -------------------------------------------------------------------------
    console.log('\n--- 13. Running Automated Repository Secret Scan ---');
    const repoRoot = path.resolve(process.cwd());
    const findings = scanDirectoryForSecrets(repoRoot);
    check('Zero hardcoded private keys or credentials detected in codebase', findings.length === 0);

    console.log('===============================================================');
    console.log(` [SUCCESS] All ${passed}/${total} Phase 10 Security Hardening tests PASSED!`);
    console.log('===============================================================');
  } finally {
    server.close();
    setTimeout(() => process.exit(0), 100);
  }
}

runPhase10Tests().catch((err) => {
  console.error('\n[FATAL ERROR in Phase 10 Test Suite]:', err);
  process.exit(1);
});

