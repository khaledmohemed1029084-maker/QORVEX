/**
 * QORVEX AI — workspace routes: projects, tasks, notes, documents and the
 * private search engine over the user's own data.
 */
import express from 'express';
import { badRequest, notFound, requireFields, clampInt } from '../lib/http.js';
import { owned } from '../middleware/auth.js';
import { extractText, summarize, searchInText, SUPPORTED_EXTENSIONS } from '../services/extract.js';
import { profile, aggregate, filterRows, parseDelimited, detectDelimiter } from '../services/analyst.js';
import { config } from '../config.js';

const TASK_STATUSES = ['todo', 'doing', 'blocked', 'done'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

export function workspaceRoutes({ store, auth }) {
  const router = express.Router();
  router.use(auth.requireUser);

  const mine = (collection, userId) => store.where(collection, (row) => row.userId === userId);

  /* ---------------------------------------------------------------- summary */
  router.get('/workspace/summary', (req, res) => {
    const tasks = mine('tasks', req.user.id);
    const projects = mine('projects', req.user.id);
    const documents = mine('documents', req.user.id);
    const conversations = mine('conversations', req.user.id);
    const notes = mine('notes', req.user.id);
    res.json({
      counts: {
        tasks: tasks.length,
        tasksOpen: tasks.filter((task) => task.status !== 'done').length,
        tasksOverdue: tasks.filter((task) => task.status !== 'done' && task.dueDate && task.dueDate < new Date().toISOString().slice(0, 10)).length,
        projects: projects.length,
        documents: documents.length,
        conversations: conversations.length,
        notes: notes.length,
      },
      recentTasks: tasks
        .filter((task) => task.status !== 'done')
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, 6),
      recentProjects: projects.sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt))).slice(0, 6),
      recentConversations: conversations
        .sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)))
        .slice(0, 6)
        .map(({ id, title, updatedAt, createdAt }) => ({ id, title, updatedAt, createdAt })),
      user: { name: req.user.name, plan: req.user.plan || 'free' },
    });
  });

  /* --------------------------------------------------------------- projects */
  router.get('/projects', (req, res) => {
    const projects = mine('projects', req.user.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const tasks = mine('tasks', req.user.id);
    res.json({
      projects: projects.map((project) => {
        const own = tasks.filter((task) => task.projectId === project.id);
        return { ...project, taskCount: own.length, doneCount: own.filter((task) => task.status === 'done').length };
      }),
    });
  });

  router.post('/projects', (req, res) => {
    const missing = requireFields(req.body, ['name']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    const project = store.insert('projects', {
      userId: req.user.id,
      name: String(req.body.name).trim().slice(0, 160),
      description: String(req.body.description || '').slice(0, 4000),
      deadline: req.body.deadline ? String(req.body.deadline).slice(0, 10) : null,
      milestones: Array.isArray(req.body.milestones) ? req.body.milestones.slice(0, 30).map((m) => String(m).slice(0, 200)) : [],
      status: 'active',
    });
    auth.audit(req, 'project.create', { projectId: project.id });
    return res.status(201).json({ project });
  });

  router.patch('/projects/:id', (req, res) => {
    const project = owned(store, 'projects', req.params.id, req.user.id);
    if (!project) return notFound(res, 'Project not found.');
    const patch = {};
    for (const field of ['name', 'description', 'deadline', 'status']) {
      if (typeof req.body?.[field] === 'string') patch[field] = req.body[field].slice(0, 4000);
    }
    if (Array.isArray(req.body?.milestones)) patch.milestones = req.body.milestones.slice(0, 30).map((m) => String(m).slice(0, 200));
    return res.json({ project: store.update('projects', project.id, patch) });
  });

  router.delete('/projects/:id', (req, res) => {
    const project = owned(store, 'projects', req.params.id, req.user.id);
    if (!project) return notFound(res, 'Project not found.');
    store.removeWhere('tasks', (task) => task.projectId === project.id && task.userId === req.user.id);
    store.remove('projects', project.id);
    auth.audit(req, 'project.delete', { projectId: project.id });
    return res.json({ ok: true });
  });

  /* ------------------------------------------------------------------ tasks */
  router.get('/tasks', (req, res) => {
    const tasks = mine('tasks', req.user.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.json({ tasks, statuses: TASK_STATUSES, priorities: PRIORITIES });
  });

  router.post('/tasks', (req, res) => {
    const missing = requireFields(req.body, ['title']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    const projectId = req.body.projectId || null;
    if (projectId && !owned(store, 'projects', projectId, req.user.id)) return notFound(res, 'Unknown project for this account.');
    const task = store.insert('tasks', {
      userId: req.user.id,
      projectId,
      title: String(req.body.title).trim().slice(0, 240),
      notes: String(req.body.notes || '').slice(0, 4000),
      status: TASK_STATUSES.includes(req.body.status) ? req.body.status : 'todo',
      priority: PRIORITIES.includes(req.body.priority) ? req.body.priority : 'normal',
      dueDate: req.body.dueDate ? String(req.body.dueDate).slice(0, 10) : null,
      source: req.body.source === 'omnia' ? 'omnia' : 'user',
    });
    return res.status(201).json({ task });
  });

  router.patch('/tasks/:id', (req, res) => {
    const task = owned(store, 'tasks', req.params.id, req.user.id);
    if (!task) return notFound(res, 'Task not found.');
    const patch = {};
    if (typeof req.body?.title === 'string') patch.title = req.body.title.slice(0, 240);
    if (typeof req.body?.notes === 'string') patch.notes = req.body.notes.slice(0, 4000);
    if (TASK_STATUSES.includes(req.body?.status)) patch.status = req.body.status;
    if (PRIORITIES.includes(req.body?.priority)) patch.priority = req.body.priority;
    if (typeof req.body?.dueDate === 'string') patch.dueDate = req.body.dueDate.slice(0, 10);
    if (req.body?.status === 'done') patch.completedAt = new Date().toISOString();
    return res.json({ task: store.update('tasks', task.id, patch) });
  });

  router.delete('/tasks/:id', (req, res) => {
    const task = owned(store, 'tasks', req.params.id, req.user.id);
    if (!task) return notFound(res, 'Task not found.');
    store.remove('tasks', task.id);
    return res.json({ ok: true });
  });

  /* ------------------------------------------------------------------ notes */
  router.get('/notes', (req, res) => {
    res.json({ notes: mine('notes', req.user.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) });
  });

  router.post('/notes', (req, res) => {
    const missing = requireFields(req.body, ['title']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    const note = store.insert('notes', {
      userId: req.user.id,
      title: String(req.body.title).slice(0, 200),
      body: String(req.body.body || '').slice(0, 40000),
      tags: Array.isArray(req.body.tags) ? req.body.tags.slice(0, 12).map((tag) => String(tag).slice(0, 32)) : [],
      projectId: req.body.projectId && owned(store, 'projects', req.body.projectId, req.user.id) ? req.body.projectId : null,
    });
    return res.status(201).json({ note });
  });

  router.patch('/notes/:id', (req, res) => {
    const note = owned(store, 'notes', req.params.id, req.user.id);
    if (!note) return notFound(res, 'Note not found.');
    const patch = {};
    if (typeof req.body?.title === 'string') patch.title = req.body.title.slice(0, 200);
    if (typeof req.body?.body === 'string') patch.body = req.body.body.slice(0, 40000);
    if (Array.isArray(req.body?.tags)) patch.tags = req.body.tags.slice(0, 12).map((tag) => String(tag).slice(0, 32));
    return res.json({ note: store.update('notes', note.id, patch) });
  });

  router.delete('/notes/:id', (req, res) => {
    const note = owned(store, 'notes', req.params.id, req.user.id);
    if (!note) return notFound(res, 'Note not found.');
    store.remove('notes', note.id);
    return res.json({ ok: true });
  });

  /* -------------------------------------------------------------- documents */
  router.get('/documents', (req, res) => {
    const documents = mine('documents', req.user.id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map(({ text, ...rest }) => ({ ...rest, preview: String(text || '').slice(0, 240) }));
    res.json({ documents, supportedExtensions: SUPPORTED_EXTENSIONS, maxUploadBytes: config.maxUploadBytes });
  });

  router.post('/documents', (req, res) => {
    const missing = requireFields(req.body, ['name', 'dataBase64']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    const estimated = Math.floor((String(req.body.dataBase64).length * 3) / 4);
    if (estimated > config.maxUploadBytes) {
      return res.status(413).json({
        error: 'file_too_large',
        message: `File exceeds the ${Math.round(config.maxUploadBytes / 1024)} KB limit.`,
      });
    }
    const parsedText = extractText({ name: req.body.name, mime: req.body.mime || '', dataBase64: req.body.dataBase64 });
    const { text, extension, characters, words, lines } = parsedText;
    const digest = summarize(text, { maxSentences: 6 });
    const tabular = ['csv', 'tsv'].includes(extension) || /csv|tab-separated/i.test(String(req.body.mime || ''));
    const parsed = tabular ? parseDelimited(text, extension === 'tsv' ? '\t' : detectDelimiter(text)) : null;
    const table = parsed && parsed.header.length ? { header: parsed.header, rows: parsed.rows.slice(0, 5000) } : null;
    const document = store.insert('documents', {
      userId: req.user.id,
      name: String(req.body.name).slice(0, 200),
      mime: String(req.body.mime || '').slice(0, 120),
      sizeBytes: estimated,
      text,
      meta: { extension, characters, words, lines, table },
      digest,
      projectId: req.body.projectId && owned(store, 'projects', req.body.projectId, req.user.id) ? req.body.projectId : null,
    });
    store.insert('usageEvents', { userId: req.user.id, type: 'document.upload', meta: { bytes: estimated } });
    const { text: _omit, ...rest } = document;
    return res.status(201).json({ document: { ...rest, preview: text.slice(0, 240) } });
  });

  router.get('/documents/:id', (req, res) => {
    const document = owned(store, 'documents', req.params.id, req.user.id);
    if (!document) return notFound(res, 'Document not found.');
    return res.json({ document });
  });

  router.get('/documents/:id/search', (req, res) => {
    const document = owned(store, 'documents', req.params.id, req.user.id);
    if (!document) return notFound(res, 'Document not found.');
    const query = String(req.query.q || '').trim();
    if (!query) return badRequest(res, 'Provide a search term with ?q=.');
    return res.json({ query, hits: searchInText(document.text, query, { limit: clampInt(req.query.limit, 1, 50, 20) }) });
  });

  router.get('/documents/:id/profile', (req, res) => {
    const document = owned(store, 'documents', req.params.id, req.user.id);
    if (!document) return notFound(res, 'Document not found.');
    const rows = document.meta?.table;
    if (!rows) {
      return res.status(409).json({
        error: 'not_tabular',
        message: 'This document is not delimited data, so no statistical profile can be computed from it.',
      });
    }
    return res.json({ profile: profile(rows), aggregate: null });
  });

  router.delete('/documents/:id', (req, res) => {
    const document = owned(store, 'documents', req.params.id, req.user.id);
    if (!document) return notFound(res, 'Document not found.');
    store.remove('documents', document.id);
    return res.json({ ok: true });
  });

  /* --------------------------------------------------------- private search */
  router.get('/search', (req, res) => {
    const query = String(req.query.q || '').trim().toLowerCase();
    if (query.length < 2) return badRequest(res, 'Provide at least two characters in ?q=.');
    const limit = clampInt(req.query.limit, 1, 40, 12);
    const results = [];

    for (const note of mine('notes', req.user.id)) {
      const haystack = `${note.title} ${note.body} ${(note.tags || []).join(' ')}`.toLowerCase();
      if (haystack.includes(query)) {
        results.push({ type: 'note', id: note.id, title: note.title, snippet: String(note.body).slice(0, 220), createdAt: note.createdAt });
      }
    }
    for (const document of mine('documents', req.user.id)) {
      const hits = searchInText(document.text, query, { limit: 2 });
      if (hits.length) {
        results.push({ type: 'document', id: document.id, title: document.name, snippet: hits[0].context, createdAt: document.createdAt });
      }
    }
    for (const conversation of mine('conversations', req.user.id)) {
      const messages = store.where('messages', (row) => row.conversationId === conversation.id && row.userId === req.user.id);
      const hit = messages.find((message) => String(message.content).toLowerCase().includes(query));
      if (hit) {
        results.push({ type: 'conversation', id: conversation.id, title: conversation.title, snippet: String(hit.content).slice(0, 220), createdAt: conversation.createdAt });
      }
    }
    for (const task of mine('tasks', req.user.id)) {
      if (`${task.title} ${task.notes || ''}`.toLowerCase().includes(query)) {
        results.push({ type: 'task', id: task.id, title: task.title, snippet: task.notes || '', createdAt: task.createdAt });
      }
    }

    return res.json({ query, count: results.length, results: results.slice(0, limit) });
  });

  /* ------------------------------------------------- document aggregation API */
  router.post('/documents/:id/aggregate', (req, res) => {
    const document = owned(store, 'documents', req.params.id, req.user.id);
    if (!document) return notFound(res, 'Document not found.');
    const rows = document.meta?.table;
    if (!rows) return res.status(409).json({ error: 'not_tabular', message: 'This document has no tabular data.' });
    const missing = requireFields(req.body, ['groupBy', 'metric']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    return res.json({
      aggregate: aggregate(rows, {
        groupBy: req.body.groupBy,
        metric: req.body.metric,
        operation: req.body.operation || 'sum',
        limit: clampInt(req.body.limit, 1, 50, 12),
      }),
    });
  });

  router.post('/documents/:id/filter', (req, res) => {
    const document = owned(store, 'documents', req.params.id, req.user.id);
    if (!document) return notFound(res, 'Document not found.');
    const rows = document.meta?.table;
    if (!rows) return res.status(409).json({ error: 'not_tabular', message: 'This document has no tabular data.' });
    const missing = requireFields(req.body, ['column', 'value']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    const matched = filterRows(rows, { column: req.body.column, operator: req.body.operator || 'contains', value: req.body.value });
    return res.json({ matched: matched.length, rows: matched.slice(0, clampInt(req.body.limit, 1, 200, 25)) });
  });

  return router;
}
