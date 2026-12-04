/**
 * QORVEX SEARCH — research routes.
 *
 * Quick search returns live provider results. Deep search runs the deterministic
 * planner against the real provider, stores every query and source, and returns
 * an extractive digest. If a language model is configured the report is also
 * written by the model, clearly marked as model-authored and grounded in the
 * returned sources only.
 */
import express from 'express';
import { badRequest, notFound, requireFields, clampInt } from '../lib/http.js';
import { owned } from '../middleware/auth.js';
import { webSearch, planQueries, extractiveDigest, searchStatus } from '../services/search.js';
import { complete, llmStatus } from '../services/llm.js';

const REPORT_TYPES = ['short', 'standard', 'detailed', 'comparison', 'timeline', 'executive'];

function providerFailure(error, res) {
  if (error.code === 'SEARCH_NOT_CONFIGURED') {
    return res.status(503).json({ error: 'search_not_configured', message: error.message, capability: error.capability, fabricated: false });
  }
  return res.status(error.status || 502).json({ error: 'search_failed', message: error.message, fabricated: false });
}

export function researchRoutes({ store, auth }) {
  const router = express.Router();
  router.use(auth.requireUser);

  router.get('/research/status', (_req, res) => {
    res.json({ search: searchStatus(), llm: llmStatus(), reportTypes: REPORT_TYPES });
  });

  router.get('/research/runs', (req, res) => {
    const runs = store
      .where('researchRuns', (row) => row.userId === req.user.id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map(({ sources, digest, report, ...rest }) => ({
        ...rest,
        sourceCount: (sources || []).length,
        preview: String(digest || report || '').slice(0, 240),
      }));
    res.json({ runs });
  });

  router.get('/research/runs/:id', (req, res) => {
    const run = owned(store, 'researchRuns', req.params.id, req.user.id);
    if (!run) return notFound(res, 'Research run not found.');
    return res.json({ run });
  });

  router.delete('/research/runs/:id', (req, res) => {
    const run = owned(store, 'researchRuns', req.params.id, req.user.id);
    if (!run) return notFound(res, 'Research run not found.');
    store.remove('researchRuns', run.id);
    return res.json({ ok: true });
  });

  /* --------------------------------------------------------- quick search */
  router.post('/research/quick', async (req, res) => {
    const missing = requireFields(req.body, ['query']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    const query = String(req.body.query).trim().slice(0, 500);
    if (!query) return badRequest(res, 'Search query cannot be empty.');
    try {
      const results = await webSearch(query, { limit: clampInt(req.body.limit, 1, 20, 6) });
      store.insert('usageEvents', { userId: req.user.id, type: 'search.quick', meta: { query, results: results.length } });
      return res.json({ query, provider: searchStatus().provider, results, resultCount: results.length });
    } catch (error) {
      return providerFailure(error, res);
    }
  });

  /* ---------------------------------------------------------- deep search */
  router.post('/research/deep', async (req, res) => {
    const missing = requireFields(req.body, ['question']);
    if (missing.length) return badRequest(res, `Missing required field(s): ${missing.join(', ')}.`);
    const question = String(req.body.question).trim().slice(0, 1000);
    if (question.length < 8) return badRequest(res, 'Describe the research question in at least 8 characters.');
    const reportType = REPORT_TYPES.includes(req.body.reportType) ? req.body.reportType : 'standard';
    const queries = planQueries(question);
    const startedAt = new Date().toISOString();

    const run = store.insert('researchRuns', {
      userId: req.user.id,
      question,
      reportType,
      queries,
      status: 'running',
      startedAt,
      sources: [],
      digest: '',
      report: null,
      reportAuthor: null,
      limitations: [],
      failedQueries: [],
    });

    const sources = [];
    const failedQueries = [];
    for (const query of queries) {
      try {
        const results = await webSearch(query, { limit: 5 });
        for (const result of results) {
          if (sources.some((existing) => existing.url === result.url)) continue;
          sources.push({ ...result, query });
        }
      } catch (error) {
        if (error.code === 'SEARCH_NOT_CONFIGURED') {
          store.update('researchRuns', run.id, { status: 'failed', finishedAt: new Date().toISOString(), error: error.message });
          return res.status(503).json({ error: 'search_not_configured', message: error.message, capability: error.capability, run, fabricated: false });
        }
        failedQueries.push({ query, error: error.message });
      }
    }

    if (!sources.length) {
      const updated = store.update('researchRuns', run.id, {
        status: 'failed',
        finishedAt: new Date().toISOString(),
        failedQueries,
        error: 'No sources were returned by the search provider.',
        limitations: ['The provider returned no results for these queries; nothing was generated to fill the gap.'],
      });
      return res.status(502).json({ error: 'no_sources', message: 'The search provider returned no usable sources.', run: updated, fabricated: false });
    }

    const digest = extractiveDigest(question, sources, { maxSentences: reportType === 'detailed' ? 12 : 7 });
    const limitations = [
      'The digest is extractive: it quotes sentences from the returned sources and does not add claims of its own.',
      'Publication dates are only shown when the provider supplies them; undated sources may be outdated.',
      'Conflicting claims are listed side by side rather than resolved.',
    ];
    if (failedQueries.length) limitations.push(`${failedQueries.length} sub-query(ies) failed and are recorded below.`);

    let report = null;
    let reportAuthor = 'extractive-digest';
    const llm = llmStatus();
    if (llm.configured && req.body.writeReport !== false) {
      try {
        const context = sources
          .slice(0, 14)
          .map((source, index) => `[${index + 1}] ${source.title}\nURL: ${source.url}\nPublished: ${source.publishedAt || 'unknown'}\nSnippet: ${String(source.snippet || '').slice(0, 600)}`)
          .join('\n\n');
        const authored = await complete({
          system:
            'You are QORVEX SEARCH. Write a research report using ONLY the numbered sources provided. ' +
            'Cite sources inline as [1], [2]. Never add facts that are absent from the sources. ' +
            'If the sources do not answer part of the question, say so explicitly. Do not invent URLs.',
          messages: [
            {
              role: 'user',
              content: `Research question: ${question}\nReport format: ${reportType}\n\nSources:\n${context}`,
            },
          ],
          maxTokens: reportType === 'detailed' ? 2200 : 1200,
          temperature: 0.2,
        });
        report = authored.content;
        reportAuthor = `${authored.provider}:${authored.model}`;
      } catch (error) {
        limitations.push(`The model-authored report could not be produced (${error.message}); the extractive digest below is complete on its own.`);
      }
    } else if (!llm.configured) {
      limitations.push('No language model is configured, so the report is the extractive digest rather than model-written prose.');
    }

    const updated = store.update('researchRuns', run.id, {
      status: 'completed',
      finishedAt: new Date().toISOString(),
      sources,
      digest,
      report,
      reportAuthor,
      limitations,
      failedQueries,
    });
    store.insert('usageEvents', { userId: req.user.id, type: 'search.deep', meta: { queries: queries.length, sources: sources.length } });
    auth.audit(req, 'research.deep', { runId: run.id, sources: sources.length });
    return res.json({ run: updated });
  });

  return router;
}
