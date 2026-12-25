import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  ADMIN_EMAIL,
  DAILY_BOOKING_MAX,
  SHIELD_NAME,
  SHIELD_SUBTITLE,
  ACTIVE_DEFENSES,
  securityHeadersMiddleware,
  pathAndMethodGuard,
  rawJsonPollutionCheck,
  prototypePollutionGuard,
  createRateLimiter,
  createCsrfProtection,
  hashIp,
  getKingsportDayKey,
  secondsUntilKingsportMidnight,
  buildDailyQuotaKeys,
  generateBookingRef,
  safePath
} from './src/security.js';
import {
  validateBookingPayload,
  validateBookingUpdate,
  validateCatalogUpdate
} from './src/validation.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

export function createApp({ store, csrfSecret, rateLimitConfig = {} }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const onThreat = (req, eventType, severity, reason) => {
    Promise.resolve(
      store.logSecurityEvent({
        eventType,
        severity,
        path: safePath(req.originalUrl || req.url),
        method: (req.method || 'GET').toUpperCase().slice(0, 16),
        reason,
        ipHash: hashIp(req.ip || req.socket?.remoteAddress || 'unknown')
      })
    ).catch(() => {});
  };

  app.use(securityHeadersMiddleware);
  app.use(pathAndMethodGuard(onThreat));

  const apiLimiter = createRateLimiter({
    windowMs: rateLimitConfig.apiWindowMs || 60 * 1000,
    maxRequests: rateLimitConfig.apiMax || 90,
    keyPrefix: 'api',
    onThreat
  });
  const bookingLimiter = createRateLimiter({
    windowMs: rateLimitConfig.bookingWindowMs || 15 * 60 * 1000,
    maxRequests: rateLimitConfig.bookingMax || 12,
    keyPrefix: 'booking',
    onThreat
  });
  const dailyBookingMax = rateLimitConfig.dailyBookingMax ?? DAILY_BOOKING_MAX;

  app.use('/api', apiLimiter);
  app.use(
    express.json({
      limit: '32kb',
      strict: true,
      verify: rawJsonPollutionCheck
    })
  );
  app.use(prototypePollutionGuard(onThreat));

  const csrf = createCsrfProtection(csrfSecret, onThreat);

  function extractBearerToken(req) {
    const authHeader = req.get('authorization') || '';
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    if (!token || token.length > 4096 || !/^[A-Za-z0-9._-]+$/.test(token)) {
      return null;
    }
    return token;
  }

  async function requireAdmin(req, res, next) {
    const token = extractBearerToken(req);
    if (!token) {
      onThreat(req, 'unauth_admin_access', 'high', 'Missing bearer token on owner endpoint');
      return res.status(401).json({ error: 'Authentication required.' });
    }
    try {
      const decoded = await store.verifyToken(token);
      if (
        decoded?.email !== ADMIN_EMAIL ||
        decoded?.email_verified !== true ||
        decoded?.firebase?.sign_in_provider !== 'google.com'
      ) {
        onThreat(req, 'admin_escalation_blocked', 'critical', 'Non-owner attempted admin endpoint');
        return res.status(403).json({ error: 'Access restricted to verified shop owner.' });
      }
      req.user = decoded;
      return next();
    } catch {
      onThreat(req, 'invalid_jwt_probe', 'high', 'Invalid or forged JWT rejected');
      return res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }
  }

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ status: 'ok', service: 'rose-auto-detailing' });
  });

  app.get('/api/security/csrf', (req, res) => {
    return csrf.issue(req, res);
  });

  app.get('/api/security/status', async (_req, res, next) => {
    try {
      const summary = await store.getSecuritySummary();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        shieldName: SHIELD_NAME,
        subtitle: SHIELD_SUBTITLE,
        state: 'ACTIVE',
        posture: 'ZERO BREACHES',
        blockedCount: summary.blockedTotal || 0,
        defenses: ACTIVE_DEFENSES,
        verifiedAt: new Date().toISOString()
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/catalog', async (_req, res, next) => {
    try {
      const items = await store.getCatalog();
      const visible = items.filter((item) => item.active !== false);
      res.setHeader('Cache-Control', 'public, max-age=30');
      res.json({ items: visible });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/my-bookings', async (req, res, next) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    try {
      const decoded = await store.verifyToken(token);
      if (!decoded || typeof decoded.uid !== 'string' || decoded.uid.length === 0) {
        return res.status(401).json({ error: 'Invalid authentication token.' });
      }
      const rawBookings = await store.getBookingsForCustomer(decoded.uid);
      // Explicit allowlist projection — never leak ownerNotes or ipHash to customers
      const bookings = rawBookings.map((b) => ({
        id: b.id,
        bookingRef: b.bookingRef,
        customerName: b.customerName,
        customerPhone: b.customerPhone,
        customerEmail: b.customerEmail,
        vehicleInfo: b.vehicleInfo,
        vehicleSize: b.vehicleSize,
        conditionLevel: b.conditionLevel,
        selectedServices: b.selectedServices,
        estimatedStartMin: b.estimatedStartMin,
        estimatedStartMax: b.estimatedStartMax,
        preferredDate: b.preferredDate,
        preferredWindow: b.preferredWindow,
        serviceArea: b.serviceArea,
        notes: b.notes,
        status: b.status,
        quotedPrice: b.quotedPrice,
        createdAt: b.createdAt
      }));
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ bookings });
    } catch {
      onThreat(req, 'invalid_jwt_probe', 'medium', 'Invalid JWT on /api/my-bookings');
      return res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }
  });

  app.post('/api/bookings', bookingLimiter, csrf.verify, async (req, res, next) => {
    try {
      const catalog = await store.getCatalog();
      const validation = validateBookingPayload(req.body, catalog);
      if (!validation.ok) {
        if (validation.threatType) {
          onThreat(req, validation.threatType, validation.severity || 'medium', validation.error);
        }
        return res.status(validation.status || 400).json({ error: validation.error });
      }

      let customerUid = '';
      const bearer = extractBearerToken(req);
      if (bearer) {
        try {
          const decoded = await store.verifyToken(bearer);
          if (decoded && typeof decoded.uid === 'string') {
            customerUid = decoded.uid.slice(0, 128);
          }
        } catch {
          onThreat(req, 'invalid_jwt_probe', 'medium', 'Invalid bearer token supplied during booking');
          return res.status(401).json({ error: 'Invalid sign-in token. Please sign in again or submit as guest.' });
        }
      }

      const bookingRef = generateBookingRef();
      const requesterIp = req.ip || req.socket?.remoteAddress || 'unknown';
      const dayKey = getKingsportDayKey();
      const quotaKeys = buildDailyQuotaKeys({
        dayKey,
        ip: requesterIp,
        email: validation.data.customerEmail,
        phone: validation.data.customerPhone,
        scopeSalt: store.quotaScopeSalt || 'rose-auto-detailing'
      });

      const created = await store.createBookingWithDailyLimit(
        {
          bookingRef,
          ...validation.data,
          customerUid,
          ipHash: hashIp(requesterIp)
        },
        {
          quotaKeys,
          maxPerDay: dailyBookingMax,
          dayKey
        }
      );

      res.setHeader('Cache-Control', 'no-store');
      return res.status(201).json({
        id: created.id,
        bookingRef,
        status: 'new',
        estimatedStartMin: validation.data.estimatedStartMin,
        estimatedStartMax: validation.data.estimatedStartMax,
        remainingToday: created.remainingToday
      });
    } catch (err) {
      if (err?.code === 'DAILY_BOOKING_LIMIT') {
        const retryAfter = secondsUntilKingsportMidnight();
        res.setHeader('Retry-After', String(retryAfter));
        onThreat(req, 'daily_booking_limit', 'medium', `Daily booking spam cap (${dailyBookingMax}/day) reached`);
        return res.status(429).json({
          error: `Daily booking limit reached (maximum ${dailyBookingMax} requests per day). Need an update? Call or text (423) 863-6491.`,
          code: 'DAILY_BOOKING_LIMIT',
          maxPerDay: dailyBookingMax,
          retryAfter
        });
      }
      next(err);
    }
  });

  app.patch('/api/admin/bookings/:id', csrf.verify, requireAdmin, async (req, res, next) => {
    try {
      const id = String(req.params.id || '');
      if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) {
        return res.status(400).json({ error: 'Invalid booking identifier.' });
      }
      const validation = validateBookingUpdate(req.body);
      if (!validation.ok) {
        if (validation.threatType) {
          onThreat(req, validation.threatType, validation.severity || 'high', validation.error);
        }
        return res.status(validation.status || 400).json({ error: validation.error });
      }
      const updated = await store.updateBooking(id, validation.patch);
      if (!updated) {
        return res.status(404).json({ error: 'Booking not found.' });
      }
      return res.json({ ok: true, id, ...validation.patch });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/admin/catalog/:id', csrf.verify, requireAdmin, async (req, res, next) => {
    try {
      const id = String(req.params.id || '');
      if (!/^[a-z0-9-]{2,40}$/.test(id)) {
        return res.status(400).json({ error: 'Invalid service identifier.' });
      }
      const validation = validateCatalogUpdate(req.body);
      if (!validation.ok) {
        if (validation.threatType) {
          onThreat(req, validation.threatType, validation.severity || 'high', validation.error);
        }
        return res.status(validation.status || 400).json({ error: validation.error });
      }
      const updated = await store.updateCatalogItem(id, validation.patch);
      if (!updated) {
        return res.status(404).json({ error: 'Service not found.' });
      }
      return res.json({ ok: true, id, ...validation.patch });
    } catch (err) {
      next(err);
    }
  });

  // Block unknown API methods/routes cleanly with JSON
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    express.static(PUBLIC_DIR, {
      dotfiles: 'deny',
      index: ['index.html'],
      etag: true,
      maxAge: '1h',
      setHeaders(res, filePath) {
        if (filePath.endsWith('.html') || filePath.endsWith('.css') || filePath.endsWith('.js')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      }
    })
  );

  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  // Hardened global error handler (no stack trace leaks)
  app.use((err, req, res, _next) => {
    if (err?.securityEvent) {
      onThreat(req, err.securityEvent.type, err.securityEvent.severity, err.securityEvent.reason);
      return res.status(err.status || 400).json({ error: 'Request blocked by Cerberus Blacksite.' });
    }
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      onThreat(req, 'oversized_payload', 'medium', 'Payload exceeded 32KB ceiling');
      return res.status(413).json({ error: 'Payload too large.' });
    }
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      onThreat(req, 'malformed_json', 'low', 'Malformed JSON body rejected');
      return res.status(400).json({ error: 'Malformed JSON payload.' });
    }
    console.error('Unhandled server error:', err?.message || 'unknown');
    return res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { createFirestoreStore } = await import('./src/firestoreStore.js');
  const store = createFirestoreStore();
  try {
    await store.ensureCatalogSeeded();
  } catch (err) {
    console.error('Catalog seed check failed:', err?.message || err);
  }
  const csrfSecret = process.env.CSRF_SECRET || crypto.randomBytes(32).toString('hex');
  const app = createApp({ store, csrfSecret });
  const port = Number(process.env.PORT || 8080);
  const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
  app.listen(port, host, () => {
    console.log(`Rose Auto Detailing listening at http://localhost:${port}`);
  });
}
