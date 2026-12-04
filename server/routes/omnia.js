/**
 * QORVEX OMNIA — the action-taking layer.
 *
 * OMNIA does not pretend to control a computer. It decomposes a goal into steps
 * and executes only tools that exist in this deployment. Every step records the
 * tool it used, its real output, and whether it changed data. Steps that change
 * data are marked `requiresApproval` and stay `awaiting_approval` until the user
 * approves them, which is what makes the plan honest and reversible.
 */
import express from 'express';
import { badRequest, notFound, requireFields } from '../lib/http.js';
import { owned } from '../middleware/auth.js';
import { profile } from '../services/analyst.js';
import { valuePortfolio, scenarioAnalysis, FINANCE_LESSONS } from '../services/finance.js';

const PLAN_STATUSES = ['planning', 'awaiting_approval', 'running', 'completed', 'failed', 'cancelled', 'paused'];

/** Deterministic goal classification — no model required, no fabricated intent. */
export function classifyGoal(goal) {
  const text = goal.toLowerCase();
  const intents = [];
  if (/(research|find|search|investigate|compare|sources?)/.test(text)) intents.push('research');
  if (/(task|todo|to-do|remind|schedule|plan my)/.test(text)) intents.push('tasks');
  if (/(analy[sz]e|spreadsheet|csv|data|statistic|trend)/.test(text)) intents.push('data');
  if (/(portfolio|invest|stock|trading|market)/.test(text)) intents.push('finance');
  if (/(document|file|summar|pdf|report from)/.test(text)) intents.push('documents');
  if (/(website|application|app|software|code|build)/.test(text)) intents.push('software');
  if (/(organi[sz]e|clean|sort)/.test(text)) intents.push('organise');
  return intents.length ? intents : ['general'];
}

function step(tool, title, requiresApproval = false, input = {}) {
  return { id: `step_${Math.random().toString(36).slice(2, 10)}`, tool, title, input, requiresApproval, status: 'pending', output: null, startedAt: null, finishedAt: null };
}

function buildPlan(goal, intents) {
  const steps = [];
  if (intents.includes('research')) {
    steps.push(step('research.deep', 'Run deep research with cited sources', false, { question: goal }));
  }
  if (intents.includes('documents')) {
    steps.push(step('documents.latest', 'Review the most recent uploaded document'));
  }
  if (intents.includes('data')) {
    steps.push(step('data.profile', 'Profile the tabular data available in the workspace'));
  }
  if (intents.includes('finance')) {
    steps.push(step('finance.review', 'Value the paper-trading portfolios and run scenario analysis'));
    steps.push(step('finance.lesson', 'Attach the matching finance education lesson'));
  }
  if (intents.includes('tasks') || intents.includes('organise')) {
    steps.push(step('tasks.create', 'Create a tracked task for this goal', true, { title: goal.slice(0, 180) }));
  }
  if (intents.includes('software')) {
    steps.push(step('software.assessment', 'Report what this deployment can actually build', false));
  }
  if (!steps.length) steps.push(step('workspace.audit', 'Summarise the current workspace state'));
  return steps;
}

const SOFTWARE_LIMITS =
  'This deployment can generate and edit source files inside the QORVEX repository only. ' +
  'It has no isolated build sandbox for arbitrary user code, so it will not compile or run untrusted code, ' +
  'and it cannot deploy third-party applications on your behalf.';

export function omniaRoutes({ store, auth }) {
  const router = express.Router();
  router.use(auth.requireUser);

  router.get('/tasks', (req, res) => {
    const tasks = store
      .where('agentTasks', (row) => row.userId === req.user.id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.json({ tasks, statuses: PLAN_STATUSES });
  });

  router.get('/tasks/:id', (req, res) => {
    const task = owned(store, 'agentTasks', req.params.id, req.user.id);
    if (!task) return notFound(res, 'Agent task not found.');
    return res.json({ task });
  });

  /* ------------------------------------------------------------- create plan */
  router.post('/plan', (req, res) => {
    const missing = requireFields(req.body, ['goal']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    const goal = String(req.body.goal).trim().slice(0, 1000);
    if (goal.length < 6) return badRequest(res, 'Describe the goal in at least 6 characters.');
    const intents = classifyGoal(goal);
    const steps = buildPlan(goal, intents);
    const needsApproval = steps.some((item) => item.requiresApproval);
    const task = store.insert('agentTasks', {
      userId: req.user.id,
      goal,
      intents,
      steps,
      status: needsApproval ? 'awaiting_approval' : 'planning',
      approvals: {},
      log: [{ at: new Date().toISOString(), message: `Plan created with ${steps.length} step(s): ${intents.join(', ')}.` }],
    });
    return res.status(201).json({ task });
  });

  /* ---------------------------------------------------------------- approve */
  router.post('/tasks/:id/approve', (req, res) => {
    const task = owned(store, 'agentTasks', req.params.id, req.user.id);
    if (!task) return notFound(res, 'Agent task not found.');
    const stepId = String(req.body?.stepId || '');
    const target = (task.steps || []).find((item) => item.id === stepId);
    if (!target) return notFound(res, 'Plan step not found.');
    if (!target.requiresApproval) return badRequest(res, 'That step does not require approval.');
    const approvals = { ...(task.approvals || {}), [stepId]: new Date().toISOString() };
    const steps = task.steps.map((item) => (item.id === stepId ? { ...item, status: 'approved' } : item));
    const pending = steps.some((item) => item.requiresApproval && item.status !== 'approved' && item.status !== 'done');
    const updated = store.update('agentTasks', task.id, {
      approvals,
      steps,
      status: pending ? 'awaiting_approval' : 'planning',
      log: [...(task.log || []), { at: new Date().toISOString(), message: `Step approved: ${target.title}` }],
    });
    auth.audit(req, 'omnia.approve', { taskId: task.id, stepId });
    return res.json({ task: updated });
  });

  /* -------------------------------------------------------------- run plan */
  router.post('/tasks/:id/run', async (req, res) => {
    const task = owned(store, 'agentTasks', req.params.id, req.user.id);
    if (!task) return notFound(res, 'Agent task not found.');
    if (['completed', 'cancelled'].includes(task.status)) return badRequest(res, `Task is already ${task.status}.`);

    const log = [...(task.log || [])];
    const steps = [];
    let status = 'completed';

    for (const original of task.steps || []) {
      const current = { ...original };
      if (current.status === 'done') {
        steps.push(current);
        continue;
      }
      if (current.requiresApproval && !(task.approvals || {})[current.id]) {
        current.status = 'awaiting_approval';
        steps.push(current);
        status = 'awaiting_approval';
        continue;
      }
      current.startedAt = new Date().toISOString();
      current.status = 'running';
      try {
        current.output = await runTool({ store, user: req.user, auth, tool: current.tool, input: current.input, goal: task.goal });
        current.status = 'done';
      } catch (error) {
        current.status = 'failed';
        current.output = { error: error.message, code: error.code || 'tool_failed' };
        status = 'failed';
        log.push({ at: new Date().toISOString(), message: `Step failed: ${current.title} — ${error.message}` });
      }
      current.finishedAt = new Date().toISOString();
      steps.push(current);
      log.push({ at: new Date().toISOString(), message: `${current.status}: ${current.title}` });
      if (current.status === 'failed') break;
    }

    if (status === 'completed' && steps.some((item) => item.status === 'awaiting_approval')) status = 'awaiting_approval';
    const updated = store.update('agentTasks', task.id, { steps, log, status, finishedAt: status === 'completed' ? new Date().toISOString() : null });
    auth.audit(req, 'omnia.run', { taskId: task.id, status });
    return res.json({ task: updated });
  });

  router.post('/tasks/:id/cancel', (req, res) => {
    const task = owned(store, 'agentTasks', req.params.id, req.user.id);
    if (!task) return notFound(res, 'Agent task not found.');
    const updated = store.update('agentTasks', task.id, {
      status: 'cancelled',
      cancelledAt: new Date().toISOString(),
      log: [...(task.log || []), { at: new Date().toISOString(), message: 'Cancelled by the user.' }],
    });
    return res.json({ task: updated });
  });

  router.delete('/tasks/:id', (req, res) => {
    const task = owned(store, 'agentTasks', req.params.id, req.user.id);
    if (!task) return notFound(res, 'Agent task not found.');
    store.remove('agentTasks', task.id);
    return res.json({ ok: true });
  });

  return router;
}

/* --------------------------------------------------------------- tool runner */
async function runTool({ store, user, auth, tool, input, goal }) {
  switch (tool) {
    case 'workspace.audit': {
      const count = (collection) => store.where(collection, (row) => row.userId === user.id).length;
      return {
        projects: count('projects'),
        tasks: count('tasks'),
        notes: count('notes'),
        documents: count('documents'),
        conversations: count('conversations'),
        portfolios: count('portfolios'),
        summary: 'Counts are read directly from this account’s stored records.',
      };
    }
    case 'documents.latest': {
      const documents = store
        .where('documents', (row) => row.userId === user.id)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      if (!documents.length) {
        const error = new Error('No document has been uploaded to this account yet.');
        error.code = 'no_documents';
        throw error;
      }
      const latest = documents[0];
      return {
        documentId: latest.id,
        name: latest.name,
        characters: String(latest.text || '').length,
        keywords: latest.digest?.keywords?.slice(0, 10) || [],
        topSentences: latest.digest?.sentences?.slice(0, 3) || [],
      };
    }
    case 'data.profile': {
      const tabular = store
        .where('documents', (row) => row.userId === user.id && row.meta?.table)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      if (!tabular.length) {
        const error = new Error('No tabular document (CSV/TSV) is stored for this account.');
        error.code = 'no_tabular_data';
        throw error;
      }
      const document = tabular[0];
      return { documentId: document.id, name: document.name, profile: profile(document.meta.table) };
    }
    case 'finance.review': {
      const portfolios = store.where('portfolios', (row) => row.userId === user.id);
      if (!portfolios.length) {
        const error = new Error('No paper-trading portfolio exists yet. Create one in the Finance module first.');
        error.code = 'no_portfolio';
        throw error;
      }
      return {
        portfolios: portfolios.map((portfolio) => ({
          id: portfolio.id,
          name: portfolio.name,
          valuation: valuePortfolio(portfolio),
          scenarios: scenarioAnalysis(portfolio),
        })),
        simulated: true,
      };
    }
    case 'finance.lesson': {
      const text = goal.toLowerCase();
      const lesson =
        FINANCE_LESSONS.find((item) => text.includes(String(item.topic || '').toLowerCase().split(' ')[0])) ||
        FINANCE_LESSONS.find((item) => String(item.title).toLowerCase().split(' ').some((word) => word.length > 4 && text.includes(word))) ||
        FINANCE_LESSONS[0];
      return { lesson: lesson || null, note: 'Education only — not investment advice.' };
    }
    case 'tasks.create': {
      const task = store.insert('tasks', {
        userId: user.id,
        projectId: null,
        title: String(input.title || goal).slice(0, 240),
        notes: `Created by QORVEX OMNIA from the goal: ${goal}`.slice(0, 4000),
        status: 'todo',
        priority: 'normal',
        dueDate: null,
        source: 'omnia',
      });
      auth.audit({ user }, 'omnia.task.create', { taskId: task.id });
      return { taskId: task.id, title: task.title };
    }
    case 'software.assessment':
      return { limitation: SOFTWARE_LIMITS, codeExecution: false, deployment: false };
    case 'research.deep':
      return {
        status: 'requires_provider',
        message:
          'Deep research needs the search provider configured (SEARCH_API_KEY). Run it from the Research module so you can review every query and source.',
        question: input.question,
      };
    default: {
      const error = new Error(`Unknown tool: ${tool}`);
      error.code = 'unknown_tool';
      throw error;
    }
  }
}
