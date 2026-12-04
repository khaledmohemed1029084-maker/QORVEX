/**
 * System routes: capability discovery, the feature-status registry and the
 * administration centre. Capability answers come from live configuration, so the
 * UI can never claim a provider is connected when it is not.
 */
import express from 'express';
import { notFound, badRequest, clampInt } from '../lib/http.js';
import { capabilities, config } from '../config.js';
import { featureStatuses, findFeature, STATUSES } from '../services/features.js';
import { llmStatus, availableModels } from '../services/llm.js';
import { searchStatus } from '../services/search.js';

export function systemRoutes({ store, auth }) {
  const router = express.Router();

  router.get('/system/status', (req, res) => {
    const registry = featureStatuses();
    const features = registry.features;
    const counts = {};
    for (const feature of features) counts[feature.status] = (counts[feature.status] || 0) + 1;
    res.json({
      app: 'QORVEX AI',
      version: config.version,
      environment: config.env,
      uptimeSeconds: Math.round(process.uptime()),
      capabilities: capabilities(),
      llm: llmStatus(),
      search: searchStatus(),
      featureCounts: counts,
      statuses: STATUSES,
      authenticated: Boolean(req.user),
    });
  });

  router.get('/features', (req, res) => {
    const registry = featureStatuses();
    res.json({
      features: registry.features,
      statuses: registry.statuses || STATUSES,
      summary: { total: registry.total, byStatus: registry.summary },
      generatedAt: registry.generatedAt,
      capabilities: registry.capabilities,
    });
  });

  router.get('/features/:key', (req, res) => {
    const feature = findFeature(req.params.key);
    if (!feature) return notFound(res, 'Unknown feature key.');
    return res.json({ feature });
  });

  router.get('/models', (req, res) => {
    const status = llmStatus();
    res.json({
      configured: status.configured,
      provider: status.provider,
      defaultModel: status.defaultModel,
      models: availableModels(),
      message: status.configured ? null : status.message,
    });
  });

  /* ------------------------------------------------------------ admin area */
  router.get('/admin/overview', auth.requireAdmin, (_req, res) => {
    const users = store.all('users');
    const sessions = store.all('sessions');
    const now = Date.now();
    res.json({
      users: users.length,
      activeSessions: sessions.filter((session) => new Date(session.expiresAt).getTime() > now).length,
      conversations: store.all('conversations').length,
      messages: store.all('messages').length,
      documents: store.all('documents').length,
      researchRuns: store.all('researchRuns').length,
      agentTasks: store.all('agentTasks').length,
      portfolios: store.all('portfolios').length,
      auditEvents: store.all('auditLogs').length,
      storageBytes: store.stats?.().bytes ?? null,
      capabilities: capabilities(),
      recentAudit: store
        .all('auditLogs')
        .sort((a, b) => String(b.at).localeCompare(String(a.at)))
        .slice(0, 25),
    });
  });

  router.get('/admin/users', auth.requireAdmin, (req, res) => {
    const limit = clampInt(req.query.limit, 1, 200, 50);
    const users = store
      .all('users')
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, limit)
      .map((user) => ({
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        plan: user.plan,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt || null,
        disabled: Boolean(user.disabled),
      }));
    res.json({ users, total: store.all('users').length });
  });

  router.patch('/admin/users/:id', auth.requireAdmin, (req, res) => {
    const user = store.get('users', req.params.id);
    if (!user) return notFound(res, 'User not found.');
    const patch = {};
    if (req.body?.role === 'admin' || req.body?.role === 'user') patch.role = req.body.role;
    if (req.body?.plan) patch.plan = String(req.body.plan).slice(0, 40);
    if (typeof req.body?.disabled === 'boolean') patch.disabled = req.body.disabled;
    if (!Object.keys(patch).length) return badRequest(res, 'Provide role, plan or disabled.');
    if (user.id === req.user.id && patch.disabled) return badRequest(res, 'You cannot disable your own account.');
    const updated = store.update('users', user.id, patch);
    if (patch.disabled) store.removeWhere('sessions', (session) => session.userId === user.id);
    auth.audit(req, 'admin.user.update', { userId: user.id, patch });
    return res.json({ user: { id: updated.id, email: updated.email, role: updated.role, plan: updated.plan, disabled: Boolean(updated.disabled) } });
  });

  router.get('/admin/audit', auth.requireAdmin, (req, res) => {
    const limit = clampInt(req.query.limit, 1, 500, 100);
    const events = store
      .all('auditLogs')
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))
      .slice(0, limit);
    res.json({ events, total: store.all('auditLogs').length });
  });

  return router;
}
