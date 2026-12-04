/**
 * QORVEX AI — security primitives: password hashing, session tokens,
 * cookie handling, origin checks and in-process rate limiting.
 */
import crypto from 'node:crypto';
import { config } from './config.js';

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS).toString('hex');
  return `scrypt$${SCRYPT_OPTIONS.N}$${SCRYPT_OPTIONS.r}$${SCRYPT_OPTIONS.p}$${salt}$${derived}`;
}

export function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, salt, expected] = parts;
  try {
    const derived = crypto
      .scryptSync(password, salt, SCRYPT_KEYLEN, { N: Number(N), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 })
      .toString('hex');
    const a = Buffer.from(derived, 'hex');
    const b = Buffer.from(expected, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function newToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashToken(token) {
  return crypto.createHmac('sha256', config.sessionSecret).update(String(token)).digest('hex');
}

export function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function passwordProblems(password) {
  const problems = [];
  if (typeof password !== 'string' || password.length < 10) problems.push('Password must be at least 10 characters long.');
  if (typeof password === 'string' && password.length > 200) problems.push('Password must be shorter than 200 characters.');
  if (typeof password === 'string' && !/[a-zA-Z]/.test(password)) problems.push('Password must contain at least one letter.');
  if (typeof password === 'string' && !/[0-9]/.test(password)) problems.push('Password must contain at least one number.');
  return problems;
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    out[key] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return out;
}

export function sessionCookie(token, maxAgeSeconds) {
  const attrs = [
    `${config.cookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (config.secureCookies) attrs.push('Secure');
  return attrs.join('; ');
}

export function clearedSessionCookie() {
  const attrs = [`${config.cookieName}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (config.secureCookies) attrs.push('Secure');
  return attrs.join('; ');
}

/** Reject state-changing requests that come from a foreign origin. */
export function originGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next(); // same-origin form posts and server-to-server tests
  try {
    const expected = `${req.protocol}://${req.get('host')}`;
    const parsed = new URL(origin);
    if (`${parsed.protocol}//${parsed.host}` === expected) return next();
  } catch {
    /* fall through */
  }
  return res.status(403).json({ error: 'cross_origin_blocked', message: 'Request blocked: origin does not match this host.' });
}

/** Simple fixed-window rate limiter keyed by ip + route bucket. */
export function rateLimit({ windowMs = 60000, max = 60, bucket = 'default', key = (req) => req.ip } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const id = `${bucket}:${key(req) || 'anon'}`;
    const entry = hits.get(id);
    if (!entry || entry.resetAt <= now) {
      hits.set(id, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      const retry = Math.ceil((entry.resetAt - now) / 1000);
      res.set('Retry-After', String(retry));
      return res.status(429).json({ error: 'rate_limited', message: `Too many requests. Try again in ${retry}s.` });
    }
    return next();
  };
}

export function securityHeaders(_req, res, next) {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.set('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  res.set('Cross-Origin-Opener-Policy', 'same-origin');
  res.set(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "img-src 'self' data: blob:",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self'",
      "connect-src 'self'",
      "font-src 'self' data:",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
  );
  next();
}
