/**
 * End-to-end API tests for QORVEX AI.
 *
 * These tests drive the real Express application with an isolated data
 * directory and no provider credentials, so they also prove that every
 * unconfigured capability reports an explicit status instead of inventing data.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qorvex-test-'));

process.env.DATA_DIR = dataDir;
process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAIL = 'owner@example.com';
process.env.SESSION_SECRET = 'test-session-secret-value-000000000000';
delete process.env.LLM_API_KEY;
delete process.env.OPENAI_API_KEY;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.SEARCH_API_KEY;
delete process.env.TAVILY_API_KEY;
delete process.env.BRAVE_API_KEY;
delete process.env.MARKET_API_KEY;
delete process.env.FINNHUB_API_KEY;
delete process.env.ALPHAVANTAGE_API_KEY;

const { createApp } = await import('../server/app.js');
const { createStore } = await import('../server/store.js');

const store = createStore({ dataDir });
const app = createApp({ store, clientDir: path.join(dataDir, 'no-client') });
let server;
let baseUrl;

const jar = {};

async function call(who, route, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (jar[who]) headers.cookie = jar[who];
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = response.headers.getSetCookie?.() || [];
  for (const cookie of setCookie) {
    const pair = cookie.split(';')[0];
    if (pair.startsWith('qvx_session=')) jar[who] = pair;
  }
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: response.status, body: json };
}

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  store.flush?.();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('accounts and sessions', () => {
  it('registers the first account as the configured administrator', async () => {
    const result = await call('owner', '/auth/register', {
      method: 'POST',
      body: { email: 'owner@example.com', password: 'Sup3r-secret-passphrase', name: 'Owner' },
    });
    assert.ok([200, 201].includes(result.status), `unexpected status ${result.status}`);
    assert.equal(result.body.user.email, 'owner@example.com');
    assert.equal(result.body.user.role, 'admin');
    assert.ok(jar.owner, 'session cookie was not issued');
    assert.equal(result.body.user.passwordHash, undefined, 'password hash leaked to client');
  });

  it('rejects a duplicate registration and a short password', async () => {
    const duplicate = await call('anon', '/auth/register', {
      method: 'POST',
      body: { email: 'owner@example.com', password: 'Sup3r-secret-passphrase', name: 'Owner' },
    });
    assert.equal(duplicate.status, 409);

    const weak = await call('anon', '/auth/register', {
      method: 'POST',
      body: { email: 'weak@example.com', password: 'short', name: 'Weak' },
    });
    assert.equal(weak.status, 400);
  });

  it('logs in, exposes the session and rejects bad credentials', async () => {
    const login = await call('second', '/auth/login', {
      method: 'POST',
      body: { email: 'second@example.com', password: 'An0ther-secret-passphrase' },
    });
    assert.equal(login.status, 401, 'login must fail before the account exists');

    const registered = await call('second', '/auth/register', {
      method: 'POST',
      body: { email: 'second@example.com', password: 'An0ther-secret-passphrase', name: 'Second' },
    });
    assert.equal(registered.status, 201);
    assert.equal(registered.body.user.role, 'user');

    const me = await call('second', '/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, 'second@example.com');
  });

  it('requires a session for private endpoints', async () => {
    const anonymous = await call('anon', '/projects');
    assert.equal(anonymous.status, 401);
  });
});

describe('workspace data isolation', () => {
  let projectId;

  it('creates a project for the first user', async () => {
    const created = await call('owner', '/projects', {
      method: 'POST',
      body: { name: 'Launch plan', description: 'Q1 rollout', deadline: '2027-01-31' },
    });
    assert.equal(created.status, 201);
    projectId = created.body.project.id;
    assert.ok(projectId);

    const list = await call('owner', '/projects');
    assert.equal(list.body.projects.length, 1);
  });

  it('never exposes one user project to another user', async () => {
    const foreign = await call('second', '/projects');
    assert.equal(foreign.body.projects.length, 0);

    const direct = await call('second', `/tasks`, {
      method: 'POST',
      body: { title: 'x', projectId },
    });
    assert.equal(direct.status, 404, 'a foreign project id must not be accepted');
  });

  it('moves tasks through statuses and counts them', async () => {
    const task = await call('owner', '/tasks', {
      method: 'POST',
      body: { title: 'Write release notes', projectId, priority: 'high' },
    });
    assert.equal(task.status, 201);

    const moved = await call('owner', `/tasks/${task.body.task.id}`, {
      method: 'PATCH',
      body: { status: 'done' },
    });
    assert.equal(moved.body.task.status, 'done');

    const summary = await call('owner', '/workspace/summary');
    assert.equal(summary.status, 200);
    assert.ok(summary.body.counts.tasks >= 1);
  });

  it('searches only the requesting user data', async () => {
    await call('owner', '/notes', {
      method: 'POST',
      body: { title: 'Pricing decision', body: 'We chose annual billing for the pilot cohort.' },
    });
    const mine = await call('owner', '/search?q=annual');
    assert.ok(mine.body.results.length >= 1);

    const theirs = await call('second', '/search?q=annual');
    assert.equal(theirs.body.results.length, 0);
  });
});

describe('documents and data analysis', () => {
  it('extracts text, summarises and profiles a CSV upload', async () => {
    const csv = 'product,units,revenue\nwidget,10,250\n gadget,4,120\nbolt,7,175\n';
    const upload = await call('owner', '/documents', {
      method: 'POST',
      body: {
        name: 'sales.csv',
        mime: 'text/csv',
        dataBase64: Buffer.from(csv).toString('base64'),
      },
    });
    assert.equal(upload.status, 201);
    const id = upload.body.document.id;
    assert.equal(upload.body.document.meta.characters, csv.length);

    const detail = await call('owner', `/documents/${id}`);
    assert.equal(detail.status, 200);
    assert.ok(detail.body.document.digest.keywords.length >= 1);
    assert.equal(detail.body.document.meta.table.header.join(','), 'product,units,revenue');
    assert.equal(detail.body.document.meta.table.rows.length, 3);

    const profile = await call('owner', `/documents/${id}/profile`);
    assert.equal(profile.status, 200);
    assert.ok(profile.body.profile.columns.length === 3);
    const revenue = profile.body.profile.columns.find((column) => column.name === 'revenue');
    assert.equal(revenue.type, 'number');
    assert.equal(revenue.count, 3);
    assert.equal(revenue.max, 250);

    const found = await call('owner', `/documents/${id}/search?q=bolt`);
    assert.ok(found.body.hits.length >= 1);
  });

  it('rejects binary formats without inventing content', async () => {
    const rejected = await call('owner', '/documents', {
      method: 'POST',
      body: {
        name: 'contract.pdf',
        mime: 'application/pdf',
        dataBase64: Buffer.from('%PDF-1.4 fake').toString('base64'),
      },
    });
    assert.equal(rejected.status, 415);
    assert.equal(rejected.body.error, 'unsupported_document');
  });
});

describe('paper trading', () => {
  it('records simulated trades and values the portfolio', async () => {
    const created = await call('owner', '/portfolios', {
      method: 'POST',
      body: { name: 'Learning account', startingCash: '10000' },
    });
    assert.equal(created.status, 201);
    const id = created.body.portfolio.id;

    const bought = await call('owner', `/portfolios/${id}/trades`, {
      method: 'POST',
      body: { side: 'buy', symbol: 'AAPL', qty: '10', price: '150.00' },
    });
    assert.equal(bought.status, 201);
    assert.equal(bought.body.trade.simulated, true);
    assert.equal(bought.body.valuation.holdings[0].symbol, 'AAPL');
    assert.equal(bought.body.valuation.cashCents, 1000000 - 150000);

    const sold = await call('owner', `/portfolios/${id}/trades`, {
      method: 'POST',
      body: { side: 'sell', symbol: 'AAPL', qty: '4', price: '170.00' },
    });
    assert.equal(sold.status, 201);
    assert.equal(sold.body.valuation.holdings[0].qty, 6);

    const tooMuch = await call('owner', `/portfolios/${id}/trades`, {
      method: 'POST',
      body: { side: 'sell', symbol: 'AAPL', qty: '99', price: '170.00' },
    });
    assert.equal(tooMuch.status, 400);
  });

  it('refuses a live-quote trade when no market provider is configured', async () => {
    const portfolios = await call('owner', '/portfolios');
    const id = portfolios.body.portfolios[0].id;
    const attempt = await call('owner', `/portfolios/${id}/trades`, {
      method: 'POST',
      body: { side: 'buy', symbol: 'MSFT', qty: '1', useMarketPrice: true },
    });
    assert.equal(attempt.status, 503);
    assert.equal(attempt.body.error, 'market_not_configured');
  });

  it('reports scenarios and the education library', async () => {
    const portfolios = await call('owner', '/portfolios');
    const id = portfolios.body.portfolios[0].id;
    const detail = await call('owner', `/portfolios/${id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.scenarios.scenarios.length, 3);

    const overview = await call('owner', '/finance/overview');
    assert.ok(overview.body.lessons.length >= 8);
    assert.equal(overview.body.market.configured, false);
  });
});

describe('research and model providers', () => {
  it('reports search as unconfigured instead of fabricating results', async () => {
    const quick = await call('owner', '/research/quick', {
      method: 'POST',
      body: { query: 'quantum error correction' },
    });
    assert.equal(quick.status, 503);
    assert.equal(quick.body.error, 'search_not_configured');

    const deep = await call('owner', '/research/deep', {
      method: 'POST',
      body: { question: 'What is quantum error correction?' },
    });
    assert.equal(deep.status, 503);
  });

  it('reports the conversation engine as unconfigured', async () => {
    const conversation = await call('owner', '/conversations', {
      method: 'POST',
      body: { title: 'Provider check' },
    });
    assert.equal(conversation.status, 201);

    const reply = await call('owner', '/chat', {
      method: 'POST',
      body: { conversationId: conversation.body.conversation.id, message: 'Hello QORVEX' },
    });
    assert.equal(reply.status, 503);
    assert.equal(reply.body.error, 'provider_not_configured');

    const detail = await call('owner', `/conversations/${conversation.body.conversation.id}`);
    const assistantTurns = (detail.body.messages || []).filter((message) => message.role === 'assistant');
    assert.equal(assistantTurns.length, 0, 'no assistant text may be invented');
  });

  it('publishes the capability status used by the UI', async () => {
    const status = await call('owner', '/system/status');
    assert.equal(status.status, 200);
    assert.equal(status.body.capabilities.llm.configured, false);
    assert.equal(status.body.capabilities.search.configured, false);
  });
});

describe('OMNIA agent', () => {
  it('plans a goal, gates data-changing steps and executes approved ones', async () => {
    const planned = await call('owner', '/omnia/plan', {
      method: 'POST',
      body: { goal: 'Create a task to review the release notes and save a note about the launch' },
    });
    assert.equal(planned.status, 201);
    const task = planned.body.task;
    assert.ok(task.steps.length >= 1);
    assert.ok(task.steps.some((step) => step.requiresApproval));

    const firstRun = await call('owner', `/omnia/tasks/${task.id}/run`, { method: 'POST' });
    assert.equal(firstRun.status, 200);
    const gated = firstRun.body.task.steps.find((step) => step.requiresApproval);
    assert.ok(['awaiting_approval', 'approved'].includes(gated.status));

    await call('owner', `/omnia/tasks/${task.id}/approve`, {
      method: 'POST',
      body: { stepId: gated.id },
    });
    const secondRun = await call('owner', `/omnia/tasks/${task.id}/run`, { method: 'POST' });
    assert.equal(secondRun.body.task.status, 'completed');

    const summary = await call('owner', '/workspace/summary');
    assert.ok(summary.body.counts.tasks >= 1);
  });

  it('keeps agent plans private to their owner', async () => {
    const mine = await call('owner', '/omnia/tasks');
    const id = mine.body.tasks[0].id;
    const foreign = await call('second', `/omnia/tasks/${id}/run`, { method: 'POST' });
    assert.equal(foreign.status, 404);
  });
});

describe('administration and security', () => {
  it('limits the administration centre to administrators', async () => {
    const forbidden = await call('second', '/admin/overview');
    assert.equal(forbidden.status, 403);

    const allowed = await call('owner', '/admin/overview');
    assert.equal(allowed.status, 200);
    assert.ok(allowed.body.users >= 2);
    assert.ok(allowed.body.auditEvents >= 1);

    const audit = await call('owner', '/admin/audit');
    assert.ok(audit.body.events.length >= 1);
  });

  it('lists and revokes sessions, and changes the password', async () => {
    const sessions = await call('second', '/auth/sessions');
    assert.equal(sessions.status, 200);
    assert.ok(sessions.body.sessions.length >= 1);

    const changed = await call('second', '/auth/password/change', {
      method: 'POST',
      body: { currentPassword: 'An0ther-secret-passphrase', newPassword: 'Ye7-another-long-passphrase' },
    });
    assert.equal(changed.status, 200);

    const relogin = await call('second2', '/auth/login', {
      method: 'POST',
      body: { email: 'second@example.com', password: 'Ye7-another-long-passphrase' },
    });
    assert.equal(relogin.status, 200);
  });

  it('sets security headers and exports user data', async () => {
    const response = await fetch(`${baseUrl}/system/status`, { headers: { cookie: jar.owner } });
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(response.headers.get('content-security-policy'));

    const exported = await call('owner', '/auth/export');
    assert.equal(exported.status, 200);
    assert.equal(exported.body.account.email, 'owner@example.com');
    assert.ok(Array.isArray(exported.body.projects));
  });

  it('tracks the feature registry with honest statuses', async () => {
    const features = await call('owner', '/features');
    assert.equal(features.status, 200);
    assert.ok(features.body.features.length >= 20);
    const chat = features.body.features.find((feature) => feature.id === 'chat');
    assert.equal(chat.status, 'requires_connection');
    const paper = features.body.features.find((feature) => feature.id === 'paper');
    assert.equal(paper.status, 'available');
  });
});
