import crypto from 'node:crypto';

export const ADMIN_EMAIL = 'masonwaynerose@gmail.com';
export const DAILY_BOOKING_MAX = 4;
export const SHIELD_NAME = 'CERBERUS BLACKSITE™ v9.4';
export const SHIELD_SUBTITLE = 'Autonomous Counter-Intrusion & Zero-Trust Core';
export const CSRF_COOKIE_NAME = '__cerberus_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';
const CSRF_TTL_MS = 2 * 60 * 60 * 1000;

export const ACTIVE_DEFENSES = [
  { id: 'csp', name: 'Strict CSP Armor', status: 'ACTIVE' },
  { id: 'csrf', name: 'HMAC-CSRF Seal', status: 'ACTIVE' },
  { id: 'vault', name: 'Zero-Trust Data Vault', status: 'ACTIVE' },
  { id: 'ratelimit', name: 'Brute-Force Containment', status: 'ACTIVE' },
  { id: 'honeypot', name: 'Bot Honeypot Trap', status: 'ACTIVE' },
  { id: 'auth', name: 'Verified Owner Auth', status: 'ACTIVE' }
];

const BOOT_SALT = crypto.randomBytes(32).toString('hex');

export function hashIp(ip) {
  const safe = typeof ip === 'string' && ip.length > 0 ? ip : 'unknown';
  return crypto.createHash('sha256').update(`${BOOT_SALT}:${safe}`).digest('hex').slice(0, 24);
}

export function getKingsportDayKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

export function secondsUntilKingsportMidnight(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).formatToParts(date);
  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const h = (parseInt(byType.hour || '0', 10) || 0) % 24;
  const m = parseInt(byType.minute || '0', 10) || 0;
  const s = parseInt(byType.second || '0', 10) || 0;
  const remaining = 86400 - (h * 3600 + m * 60 + s);
  return Math.max(60, Math.min(86400, remaining));
}

function hashQuotaIdentifier(scopeSalt, prefix, dayKey, rawValue) {
  return `${prefix}_${dayKey}_${crypto
    .createHash('sha256')
    .update(`${scopeSalt}:${prefix}:${dayKey}:${rawValue}`)
    .digest('hex')
    .slice(0, 24)}`;
}

export function buildDailyQuotaKeys({ dayKey, ip, email, phone, scopeSalt = 'rose-auto-detailing' }) {
  const normIp = typeof ip === 'string' && ip.trim() ? ip.trim().toLowerCase() : 'unknown';
  const normEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const normPhone = typeof phone === 'string' ? phone.replace(/\D/g, '') : '';
  return {
    ipKey: hashQuotaIdentifier(scopeSalt, 'ip', dayKey, normIp),
    emailKey: normEmail ? hashQuotaIdentifier(scopeSalt, 'email', dayKey, normEmail) : null,
    phoneKey: normPhone ? hashQuotaIdentifier(scopeSalt, 'phone', dayKey, normPhone) : null
  };
}

export function generateBookingRef() {
  const year = new Date().getUTCFullYear();
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `RAD-${year}-${suffix}`;
}

export function safePath(rawUrl) {
  if (typeof rawUrl !== 'string') return '/';
  const cleaned = rawUrl.split('?')[0].replace(/[\x00-\x1f\x7f]/g, '');
  return cleaned.slice(0, 180) || '/';
}

export function parseCookies(cookieHeader) {
  const out = Object.create(null);
  if (typeof cookieHeader !== 'string' || !cookieHeader) return out;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const rawVal = pair.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function securityHeadersMiddleware(_req, res, next) {
  res.removeHeader('X-Powered-By');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: https://lh3.googleusercontent.com",
      "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com wss://*.firebaseio.com",
      "frame-src https://*.firebaseapp.com https://accounts.google.com",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'"
    ].join('; ')
  );
  res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  // Required for Firebase Google Sign-In popup communication
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Shield-Core', 'Cerberus-Blacksite-9.4');
  next();
}

const SENSITIVE_PATH_PATTERNS = [
  /(^|\/)\.\.(\/|$)/,
  /(^|\/)\.(?!well-known(\/|$))[a-z0-9._-]+/i,
  /^\/(server\.js|package(-lock)?\.json|firebase-applet-config\.json|firebase-blueprint\.json|firestore\.rules|README\.md)(\/|$)/i,
  /^\/(src|tests|node_modules)(\/|$)/i,
  /\.(env|pem|key|crt|sql|bak|swp|log)$/i
];

function decodeTwice(value) {
  let out = value;
  for (let i = 0; i < 2; i += 1) {
    try {
      const next = decodeURIComponent(out);
      if (next === out) break;
      out = next;
    } catch {
      return null;
    }
  }
  return out;
}

export function pathAndMethodGuard(onThreat) {
  return (req, res, next) => {
    const method = (req.method || 'GET').toUpperCase();
    const rawUrl = req.originalUrl || req.url || '/';

    if (method === 'TRACE' || method === 'TRACK' || method === 'CONNECT') {
      onThreat(req, 'method_probe', 'medium', `Disallowed HTTP method ${method}`);
      return res.status(405).json({ error: 'Method not allowed.' });
    }

    const rawPathOnly = rawUrl.split('?')[0];
    if (!rawPathOnly.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      onThreat(req, 'defacement_probe', 'high', `Blocked ${method} against static route`);
      return res.status(405).json({ error: 'Method not allowed on this resource.' });
    }

    if (rawUrl.includes('\0') || /%00/i.test(rawUrl) || /%5c/i.test(rawUrl) || rawUrl.includes('\\')) {
      onThreat(req, 'path_traversal', 'critical', 'Null byte or backslash traversal detected');
      return res.status(403).json({ error: 'Blocked by Cerberus Blacksite.' });
    }

    if (/%2e/i.test(rawPathOnly)) {
      onThreat(req, 'path_traversal', 'high', 'Encoded dot traversal attempt detected');
      return res.status(403).json({ error: 'Blocked by Cerberus Blacksite.' });
    }

    const decoded = decodeTwice(rawPathOnly);
    if (decoded === null) {
      onThreat(req, 'malformed_uri', 'medium', 'Malformed percent-encoding rejected');
      return res.status(400).json({ error: 'Invalid request path.' });
    }

    const normalized = decoded.replace(/\/+/g, '/');
    for (const pattern of SENSITIVE_PATH_PATTERNS) {
      if (pattern.test(rawPathOnly) || pattern.test(normalized)) {
        onThreat(req, 'file_exfil_probe', 'high', `Blocked sensitive path probe`);
        return res.status(403).json({ error: 'Blocked by Cerberus Blacksite.' });
      }
    }

    next();
  };
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function detectDangerousPayload(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return null;
  if (typeof value !== 'object') return null;

  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = detectDangerousPayload(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }

  const keys = Object.getOwnPropertyNames(value);
  for (const key of keys) {
    if (DANGEROUS_KEYS.has(key)) {
      return `Dangerous key "${key}" detected`;
    }
    if (key.startsWith('$') || key.includes('.')) {
      return 'Operator-style key rejected';
    }
    const hit = detectDangerousPayload(value[key], depth + 1);
    if (hit) return hit;
  }
  return null;
}

export function rawJsonPollutionCheck(req, _res, buf) {
  if (!buf || buf.length === 0) return;
  const raw = buf.toString('utf8');
  if (/"(?:__proto__|constructor|prototype)"\s*:/i.test(raw)) {
    const err = new Error('Prototype pollution payload blocked');
    err.status = 400;
    err.securityEvent = { type: 'prototype_pollution', severity: 'critical', reason: 'Blocked __proto__/constructor key in raw JSON' };
    throw err;
  }
}

const RAW_POLLUTION_QUERY_REGEX = /(?:^|[?&])(?:__proto__|constructor|prototype)(?:\[|%5b|=|&|$)|(?:\[|%5b)(?:__proto__|constructor|prototype)(?:\]|%5d)/i;

export function prototypePollutionGuard(onThreat) {
  return (req, res, next) => {
    const rawUrl = req.originalUrl || req.url || '';
    const qIdx = rawUrl.indexOf('?');
    if (qIdx !== -1) {
      const rawQuery = rawUrl.slice(qIdx + 1);
      let decodedQuery = rawQuery;
      try {
        decodedQuery = decodeURIComponent(rawQuery);
      } catch {
        onThreat(req, 'malformed_uri', 'medium', 'Malformed percent-encoding in query string');
        return res.status(400).json({ error: 'Invalid query string.' });
      }
      if (RAW_POLLUTION_QUERY_REGEX.test(rawQuery) || RAW_POLLUTION_QUERY_REGEX.test(decodedQuery)) {
        onThreat(req, 'prototype_pollution', 'critical', 'Blocked __proto__/constructor key in query string');
        return res.status(400).json({ error: 'Request rejected by security filter.' });
      }
    }
    const queryHit = detectDangerousPayload(req.query);
    if (queryHit) {
      onThreat(req, 'prototype_pollution', 'critical', queryHit);
      return res.status(400).json({ error: 'Request rejected by security filter.' });
    }
    const bodyHit = detectDangerousPayload(req.body);
    if (bodyHit) {
      onThreat(req, 'prototype_pollution', 'critical', bodyHit);
      return res.status(400).json({ error: 'Request rejected by security filter.' });
    }
    next();
  };
}

export function createRateLimiter({ windowMs, maxRequests, keyPrefix = 'global', onThreat }) {
  const buckets = new Map();
  const MAX_BUCKETS = 10000;

  function prune(now) {
    for (const [k, entry] of buckets) {
      if (entry.resetAt <= now) {
        buckets.delete(k);
      }
    }
    if (buckets.size > MAX_BUCKETS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey) buckets.delete(oldestKey);
    }
  }

  return (req, res, next) => {
    const now = Date.now();
    if (buckets.size > 500 && Math.random() < 0.05) {
      prune(now);
    }
    const id = `${keyPrefix}:${hashIp(req.ip || req.socket?.remoteAddress || 'unknown')}`;
    let entry = buckets.get(id);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(id, entry);
    }
    entry.count += 1;

    const remaining = Math.max(0, maxRequests - entry.count);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > maxRequests) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      if (onThreat) {
        onThreat(req, 'rate_limit_exceeded', 'medium', `Rate limit breached (${keyPrefix})`);
      }
      return res.status(429).json({
        error: 'Too many requests detected. Please pause briefly and try again.',
        retryAfter
      });
    }
    next();
  };
}

function signCsrfPayload(secret, nonce, ts) {
  return crypto.createHmac('sha256', secret).update(`${nonce}.${ts}`).digest('hex');
}

function verifyCsrfToken(secret, token) {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [nonce, tsStr, sig] = parts;
  if (!/^[a-f0-9]{32}$/.test(nonce)) return false;
  if (!/^[a-z0-9]{4,14}$/.test(tsStr)) return false;
  if (!/^[a-f0-9]{64}$/.test(sig)) return false;
  const ts = parseInt(tsStr, 36);
  if (!Number.isFinite(ts)) return false;
  const age = Date.now() - ts;
  if (age < -60000 || age > CSRF_TTL_MS) return false;
  const expected = signCsrfPayload(secret, nonce, tsStr);
  return timingSafeEqualStr(sig, expected);
}

function getExpectedHosts(req) {
  const hosts = new Set();
  const host = req.get('host');
  if (host) hosts.add(host.toLowerCase());
  const fwd = req.get('x-forwarded-host');
  if (fwd) {
    for (const part of fwd.split(',')) {
      const trimmed = part.trim().toLowerCase();
      if (trimmed) hosts.add(trimmed);
    }
  }
  return hosts;
}

export function createCsrfProtection(secret, onThreat) {
  const effectiveSecret = secret || crypto.randomBytes(32).toString('hex');

  function issue(req, res) {
    const nonce = crypto.randomBytes(16).toString('hex');
    const ts = Date.now().toString(36);
    const sig = signCsrfPayload(effectiveSecret, nonce, ts);
    const token = `${nonce}.${ts}.${sig}`;
    const isHttps = req.secure || (req.get('x-forwarded-proto') || '').split(',')[0].trim() === 'https';
    const cookieParts = [
      `${CSRF_COOKIE_NAME}=${encodeURIComponent(token)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
      'Max-Age=7200'
    ];
    if (isHttps) {
      cookieParts.push('Secure');
    }
    res.setHeader('Set-Cookie', cookieParts.join('; '));
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ csrfToken: token });
  }

  function verify(req, res, next) {
    const method = (req.method || 'GET').toUpperCase();
    if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
      return next();
    }

    const expectedHosts = getExpectedHosts(req);
    const origin = req.get('origin');
    const referer = req.get('referer');

    if (origin) {
      try {
        const originHost = new URL(origin).host.toLowerCase();
        if (!expectedHosts.has(originHost)) {
          onThreat(req, 'csrf_origin_mismatch', 'high', 'Cross-origin request rejected');
          return res.status(403).json({ error: 'Cross-origin request blocked by Cerberus Blacksite.' });
        }
      } catch {
        onThreat(req, 'csrf_origin_mismatch', 'high', 'Malformed Origin header rejected');
        return res.status(403).json({ error: 'Invalid Origin header.' });
      }
    } else if (referer) {
      try {
        const refHost = new URL(referer).host.toLowerCase();
        if (!expectedHosts.has(refHost)) {
          onThreat(req, 'csrf_referer_mismatch', 'high', 'Cross-site Referer rejected');
          return res.status(403).json({ error: 'Cross-site request blocked by Cerberus Blacksite.' });
        }
      } catch {
        onThreat(req, 'csrf_referer_mismatch', 'high', 'Malformed Referer header rejected');
        return res.status(403).json({ error: 'Invalid Referer header.' });
      }
    }

    const contentLen = parseInt(req.get('content-length') || '0', 10);
    const hasTransferEncoding = Boolean(req.get('transfer-encoding'));
    if (contentLen > 0 || hasTransferEncoding) {
      const contentType = (req.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('application/json')) {
        onThreat(req, 'content_type_reject', 'low', 'Non-JSON state-changing request blocked');
        return res.status(415).json({ error: 'Only application/json requests are accepted.' });
      }
    }

    const cookies = parseCookies(req.headers.cookie || '');
    const cookieToken = cookies[CSRF_COOKIE_NAME];
    const headerToken = req.get(CSRF_HEADER_NAME);

    if (!cookieToken || !headerToken || !timingSafeEqualStr(cookieToken, headerToken)) {
      onThreat(req, 'csrf_violation', 'high', 'Missing or mismatched CSRF token');
      return res.status(403).json({ error: 'Security verification failed. Please refresh and try again.' });
    }

    if (!verifyCsrfToken(effectiveSecret, headerToken)) {
      onThreat(req, 'csrf_violation', 'high', 'Expired or forged CSRF HMAC signature');
      return res.status(403).json({ error: 'Security token expired. Please refresh and try again.' });
    }

    next();
  }

  return { issue, verify };
}
