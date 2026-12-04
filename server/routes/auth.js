/**
 * QORVEX AI — accounts, sessions, recovery and data controls.
 */
import express from 'express';
import {
  hashPassword,
  verifyPassword,
  newToken,
  hashToken,
  passwordProblems,
  sessionCookie,
  clearedSessionCookie,
} from '../security.js';
import { config, capabilities } from '../config.js';
import { publicUser } from '../middleware/auth.js';
import { badRequest, requireFields, notFound } from '../lib/http.js';
import { newId } from '../store.js';
import { rateLimit } from '../security.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function authRoutes({ store, auth }) {
  const router = express.Router();
  const loginLimiter = rateLimit({ windowMs: 5 * 60 * 1000, max: 12, bucket: 'login' });
  const registerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 12, bucket: 'register' });

  function issueSession(req, res, user) {
    const token = newToken(32);
    const expiresAt = new Date(Date.now() + config.sessionTtlMs).toISOString();
    store.insert('sessions', {
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt,
      ip: req.ip,
      userAgent: req.get('user-agent')?.slice(0, 200) || null,
      lastSeenAt: new Date().toISOString(),
    });
    res.set('Set-Cookie', sessionCookie(token, Math.floor(config.sessionTtlMs / 1000)));
    return expiresAt;
  }

  function defaultSettings(userId, locale) {
    return store.insert('settings', {
      userId,
      locale: locale || 'en',
      theme: 'dark',
      accent: 'aurora',
      homeSections: ['chat', 'tasks', 'projects', 'research', 'status'],
      notifications: false,
      createdAt: new Date().toISOString(),
    });
  }

  router.post('/register', registerLimiter, (req, res) => {
    if (!config.allowRegistration) {
      return res.status(403).json({ error: 'registration_disabled', message: 'Registration is currently disabled on this deployment.' });
    }
    const missing = requireFields(req.body, ['email', 'password']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    const email = String(req.body.email).trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return badRequest(res, 'Enter a valid email address.');
    const problems = passwordProblems(req.body.password);
    if (problems.length) return res.status(400).json({ error: 'weak_password', message: problems.join(' '), problems });
    if (store.findBy('users', (user) => user.email === email)) {
      return res.status(409).json({ error: 'email_in_use', message: 'An account with this email already exists.' });
    }
    const isFirstUser = store.all('users').length === 0;
    const role = isFirstUser || (config.adminEmail && email === config.adminEmail.toLowerCase()) ? 'admin' : 'user';
    const user = store.insert('users', {
      email,
      name: String(req.body.name || '').trim().slice(0, 80) || email.split('@')[0],
      passwordHash: hashPassword(req.body.password),
      role,
      locale: req.body.locale === 'ar' ? 'ar' : 'en',
      plan: 'free',
      memoryEnabled: false,
    });
    const settings = defaultSettings(user.id, user.locale);
    issueSession(req, res, user);
    store.insert('usageEvents', { userId: user.id, type: 'auth.register', meta: { role } });
    return res.status(201).json({ user: publicUser(user), settings, capabilities: capabilities() });
  });

  router.post('/login', loginLimiter, (req, res) => {
    const missing = requireFields(req.body, ['email', 'password']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    const email = String(req.body.email).trim().toLowerCase();
    const user = store.findBy('users', (row) => row.email === email);
    if (!user || !verifyPassword(req.body.password, user.passwordHash)) {
      return res.status(401).json({ error: 'invalid_credentials', message: 'Email or password is incorrect.' });
    }
    const expiresAt = issueSession(req, res, user);
    const settings = store.findBy('settings', (row) => row.userId === user.id) || defaultSettings(user.id, user.locale);
    store.insert('usageEvents', { userId: user.id, type: 'auth.login', meta: {} });
    return res.json({ user: publicUser(user), settings, capabilities: capabilities(), expiresAt });
  });

  router.post('/logout', (req, res) => {
    const cookies = req.headers.cookie || '';
    const match = new RegExp(`${config.cookieName}=([^;]+)`).exec(cookies);
    if (match) {
      const tokenHash = hashToken(decodeURIComponent(match[1]));
      store.removeWhere('sessions', (session) => session.tokenHash === tokenHash);
    }
    res.set('Set-Cookie', clearedSessionCookie());
    return res.json({ ok: true });
  });

  router.get('/me', (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'authentication_required', message: 'Sign in to continue.' });
    const settings = store.findBy('settings', (row) => row.userId === req.user.id);
    return res.json({ user: publicUser(req.user), settings, capabilities: capabilities() });
  });

  router.patch('/me', auth.requireUser, (req, res) => {
    const patch = {};
    if (typeof req.body.name === 'string') patch.name = req.body.name.trim().slice(0, 80);
    if (typeof req.body.locale === 'string') patch.locale = req.body.locale === 'ar' ? 'ar' : 'en';
    if (typeof req.body.memoryEnabled === 'boolean') patch.memoryEnabled = req.body.memoryEnabled;
    const user = store.update('users', req.user.id, patch);
    auth.audit(req, 'account.update', { fields: Object.keys(patch) });
    return res.json({ user: publicUser(user) });
  });

  router.post('/password/change', auth.requireUser, (req, res) => {
    const missing = requireFields(req.body, ['currentPassword', 'newPassword']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    if (!verifyPassword(req.body.currentPassword, req.user.passwordHash)) {
      return res.status(403).json({ error: 'invalid_password', message: 'Current password is incorrect.' });
    }
    const problems = passwordProblems(req.body.newPassword);
    if (problems.length) return res.status(400).json({ error: 'weak_password', message: problems.join(' '), problems });
    store.update('users', req.user.id, { passwordHash: hashPassword(req.body.newPassword) });
    store.removeWhere('sessions', (session) => session.userId === req.user.id && session.id !== req.session.id);
    auth.audit(req, 'account.password_change', {});
    return res.json({ ok: true, message: 'Password updated. Other sessions were signed out.' });
  });

  router.post('/password/request-reset', rateLimit({ windowMs: 15 * 60 * 1000, max: 6, bucket: 'reset' }), (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const caps = capabilities();
    // Never reveal whether an account exists.
    if (EMAIL_RE.test(email)) {
      const user = store.findBy('users', (row) => row.email === email);
      if (user) {
        const token = newToken(32);
        store.insert('passwordResets', {
          userId: user.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          usedAt: null,
        });
        store.insert('auditLogs', { userId: user.id, action: 'account.reset_requested', meta: { delivered: caps.email.configured }, ip: req.ip });
      }
    }
    return res.status(202).json({
      ok: true,
      delivery: caps.email.configured ? 'email' : 'not_configured',
      message: caps.email.configured
        ? 'If that account exists, a reset link is on its way.'
        : 'If that account exists, a reset link was created — but no email provider is configured, so it cannot be delivered. Ask an administrator to issue a reset link from the Administration Center.',
    });
  });

  router.post('/password/reset', rateLimit({ windowMs: 15 * 60 * 1000, max: 10, bucket: 'reset-confirm' }), (req, res) => {
    const missing = requireFields(req.body, ['token', 'password']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    const tokenHash = hashToken(req.body.token);
    const record = store.findBy('passwordResets', (row) => row.tokenHash === tokenHash);
    if (!record || record.usedAt || new Date(record.expiresAt).getTime() <= Date.now()) {
      return res.status(400).json({ error: 'invalid_token', message: 'This reset link is invalid or has expired.' });
    }
    const problems = passwordProblems(req.body.password);
    if (problems.length) return res.status(400).json({ error: 'weak_password', message: problems.join(' '), problems });
    store.update('users', record.userId, { passwordHash: hashPassword(req.body.password) });
    store.update('passwordResets', record.id, { usedAt: new Date().toISOString() });
    store.removeWhere('sessions', (session) => session.userId === record.userId);
    return res.json({ ok: true, message: 'Password reset. Sign in with your new password.' });
  });

  router.get('/sessions', auth.requireUser, (req, res) => {
    const sessions = store
      .where('sessions', (session) => session.userId === req.user.id)
      .map((session) => ({
        id: session.id,
        createdAt: session.createdAt,
        lastSeenAt: session.lastSeenAt || session.createdAt,
        expiresAt: session.expiresAt,
        ip: session.ip,
        userAgent: session.userAgent,
        current: session.id === req.session.id,
      }))
      .sort((a, b) => String(b.lastSeenAt).localeCompare(String(a.lastSeenAt)));
    return res.json({ sessions });
  });

  router.delete('/sessions/:id', auth.requireUser, (req, res) => {
    const session = store.get('sessions', req.params.id);
    if (!session || session.userId !== req.user.id) return notFound(res, 'Session not found.');
    store.remove('sessions', session.id);
    auth.audit(req, 'account.session_revoked', { sessionId: session.id });
    return res.json({ ok: true });
  });

  router.delete('/sessions', auth.requireUser, (req, res) => {
    const removed = store.removeWhere('sessions', (session) => session.userId === req.user.id && session.id !== req.session.id);
    auth.audit(req, 'account.sessions_revoked_all', { removed });
    return res.json({ ok: true, removed });
  });

  router.get('/export', auth.requireUser, (req, res) => {
    const userId = req.user.id;
    const pick = (collection) => store.where(collection, (doc) => doc.userId === userId);
    const conversations = pick('conversations');
    const conversationIds = new Set(conversations.map((row) => row.id));
    const payload = {
      exportedAt: new Date().toISOString(),
      account: publicUser(req.user),
      settings: store.findBy('settings', (row) => row.userId === userId) || null,
      conversations,
      messages: store.where('messages', (message) => conversationIds.has(message.conversationId)),
      documents: pick('documents').map(({ text, ...rest }) => ({ ...rest, textPreview: String(text || '').slice(0, 2000) })),
      projects: pick('projects'),
      tasks: pick('tasks'),
      notes: pick('notes'),
      researchRuns: pick('researchRuns'),
      portfolios: pick('portfolios'),
      positions: pick('positions'),
      trades: pick('trades'),
      agentTasks: pick('agentTasks'),
    };
    res.set('Content-Disposition', 'attachment; filename="qorvex-export.json"');
    return res.json(payload);
  });

  router.delete('/me', auth.requireUser, (req, res) => {
    if (!verifyPassword(req.body?.password, req.user.passwordHash)) {
      return res.status(403).json({ error: 'invalid_password', message: 'Enter your password to delete the account.' });
    }
    const userId = req.user.id;
    const conversations = store.where('conversations', (row) => row.userId === userId);
    const conversationIds = new Set(conversations.map((row) => row.id));
    const portfolios = store.where('portfolios', (row) => row.userId === userId);
    const portfolioIds = new Set(portfolios.map((row) => row.id));
    store.removeWhere('messages', (row) => conversationIds.has(row.conversationId));
    for (const collection of ['conversations', 'documents', 'projects', 'tasks', 'notes', 'researchRuns', 'portfolios', 'agentTasks', 'settings', 'passwordResets', 'sessions']) {
      store.removeWhere(collection, (row) => row.userId === userId);
    }
    store.removeWhere('positions', (row) => portfolioIds.has(row.portfolioId));
    store.removeWhere('trades', (row) => portfolioIds.has(row.portfolioId));
    store.removeWhere('usageEvents', (row) => row.userId === userId);
    store.removeWhere('users', (row) => row.id === userId);
    store.insert('auditLogs', { userId: null, action: 'account.deleted', meta: { deletedUserId: userId }, ip: req.ip });
    res.set('Set-Cookie', clearedSessionCookie());
    return res.json({ ok: true, message: 'Account and associated data deleted.' });
  });

  return router;
}

export { newId };
