/**
 * QORVEX AI — authentication middleware, per-user data isolation helpers and
 * audit logging.
 */
import { parseCookies, hashToken } from '../security.js';
import { config } from '../config.js';

export function createAuth({ store }) {
  function currentSession(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[config.cookieName];
    if (!token) return null;
    const tokenHash = hashToken(token);
    const session = store.findBy('sessions', (row) => row.tokenHash === tokenHash);
    if (!session) return null;
    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      store.remove('sessions', session.id);
      return null;
    }
    const user = store.get('users', session.userId);
    if (!user) return null;
    return { session, user };
  }

  function attachUser(req, _res, next) {
    const found = currentSession(req);
    if (found) {
      req.user = found.user;
      req.session = found.session;
      // Touch last-seen at most once an hour to avoid write amplification.
      if (!found.session.lastSeenAt || Date.now() - new Date(found.session.lastSeenAt).getTime() > 3600000) {
        store.update('sessions', found.session.id, { lastSeenAt: new Date().toISOString() });
      }
    }
    next();
  }

  function requireUser(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: 'authentication_required', message: 'Sign in to continue.' });
    }
    return next();
  }

  function requireAdmin(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: 'authentication_required', message: 'Sign in to continue.' });
    }
    if (req.user.role !== 'admin') {
      audit(req, 'admin.denied', { path: req.originalUrl });
      return res.status(403).json({ error: 'forbidden', message: 'Administrator access is required.' });
    }
    return next();
  }

  function audit(req, action, meta = {}) {
    try {
      store.insert('auditLogs', {
        userId: req.user?.id || null,
        actorEmail: req.user?.email || null,
        action,
        meta,
        ip: req.ip,
        userAgent: req.get('user-agent')?.slice(0, 200) || null,
      });
    } catch {
      /* auditing must never break a request */
    }
  }

  return { attachUser, requireUser, requireAdmin, audit, currentSession };
}

/** Owned-document accessor: guarantees a record belongs to the requester. */
export function owned(store, collection, id, userId) {
  const record = store.get(collection, id);
  if (!record) return null;
  if (record.userId !== userId) return null;
  return record;
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    locale: user.locale || 'en',
    plan: user.plan || 'free',
    createdAt: user.createdAt,
    memoryEnabled: Boolean(user.memoryEnabled),
  };
}
