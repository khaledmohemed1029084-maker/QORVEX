/**
 * QORVEX AI — QORVEX SEARCH.
 *
 * Real web search through an official search API (Tavily or Brave). Without
 * credentials the service refuses to run: no simulated results, ever.
 */
import { config, capabilities } from '../config.js';

export class SearchNotConfiguredError extends Error {
  constructor(capability) {
    super(capability.reason || 'Web search is not configured.');
    this.code = 'SEARCH_NOT_CONFIGURED';
    this.status = 503;
    this.capability = capability;
  }
}

export class SearchError extends Error {
  constructor(message, { status = 502 } = {}) {
    super(message);
    this.code = 'SEARCH_ERROR';
    this.status = status;
  }
}

export function searchStatus() {
  return capabilities().search;
}

function normalizeUrl(raw) {
  try {
    const url = new URL(raw);
    return url.toString();
  } catch {
    return null;
  }
}

async function searchTavily(query, { limit }) {
  const response = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      api_key: config.search.key,
      query,
      max_results: limit,
      search_depth: 'advanced',
      include_answer: false,
      include_raw_content: false,
    }),
    signal: AbortSignal.timeout(config.search.timeoutMs),
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* handled below */
  }
  if (!response.ok) {
    throw new SearchError(`Search provider error: ${json?.detail || json?.error || text.slice(0, 200) || response.status}`, {
      status: 502,
    });
  }
  return (json?.results || []).map((item) => ({
    title: item.title || item.url,
    url: normalizeUrl(item.url),
    snippet: (item.content || '').slice(0, 900),
    publishedAt: item.published_date || null,
    provider: 'tavily',
  }));
}

async function searchBrave(query, { limit }) {
  const url = new URL('https://api.search.brave.com/res/v1/web/search');
  url.searchParams.set('q', query);
  url.searchParams.set('count', String(limit));
  const response = await fetch(url, {
    headers: {
      accept: 'application/json',
      'x-subscription-token': config.search.key,
    },
    signal: AbortSignal.timeout(config.search.timeoutMs),
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* handled below */
  }
  if (!response.ok) {
    throw new SearchError(`Search provider error: ${json?.error?.detail || text.slice(0, 200) || response.status}`, {
      status: 502,
    });
  }
  return (json?.web?.results || []).map((item) => ({
    title: item.title,
    url: normalizeUrl(item.url),
    snippet: (item.description || '').replace(/<[^>]+>/g, '').slice(0, 900),
    publishedAt: item.age || item.page_age || null,
    provider: 'brave',
  }));
}

/**
 * Run one real web search.
 * @param {string} query
 * @param {{ limit?: number }} options
 */
export async function webSearch(query, { limit = 6 } = {}) {
  const cap = capabilities().search;
  if (!cap.configured) throw new SearchNotConfiguredError(cap);
  if (!query || !query.trim()) throw new SearchError('A search query is required.', { status: 400 });
  const results = config.search.provider === 'brave' ? await searchBrave(query.trim(), { limit }) : await searchTavily(query.trim(), { limit });
  return results.filter((item) => item.url);
}

/**
 * Break a research question into focused sub-queries without a language model:
 * deterministic decomposition keeps the behaviour reproducible and honest.
 */
export function planQueries(question) {
  const base = question.trim().replace(/\s+/g, ' ');
  const queries = [base];
  const lower = base.toLowerCase();
  if (/(compare|versus|vs\.?|difference)/.test(lower)) {
    queries.push(`${base} comparison table`);
  }
  if (/(market|industry|business|startup|revenue|pricing)/.test(lower)) {
    queries.push(`${base} market size statistics 2024 2025`);
  }
  if (/(research|study|paper|academic|evidence|scientific)/.test(lower)) {
    queries.push(`${base} peer reviewed study`);
  }
  if (/(how to|guide|tutorial|install|configure|api)/.test(lower)) {
    queries.push(`${base} official documentation`);
  }
  queries.push(`${base} latest news`);
  return [...new Set(queries)].slice(0, 4);
}

/**
 * Extractive digest of real source snippets: scores sentences by term overlap
 * with the question. This is a deterministic summariser, not a language model.
 */
export function extractiveDigest(question, sources, { maxSentences = 8 } = {}) {
  const stop = new Set(
    'the a an and or of to in for on with is are was were be been it its this that these those how what why when where which who do does did can could should would about from as at by not no than then so if into over under more most other some such only own same very s t'.split(
      ' ',
    ),
  );
  const terms = new Set(
    question
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 2 && !stop.has(word)),
  );
  const candidates = [];
  sources.forEach((source, sourceIndex) => {
    const sentences = String(source.snippet || '')
      .replace(/\s+/g, ' ')
      .split(/(?<=[.!?])\s+/)
      .filter((sentence) => sentence.length > 40);
    sentences.forEach((sentence, sentenceIndex) => {
      const words = sentence.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/);
      let score = 0;
      for (const word of words) if (terms.has(word)) score += 1;
      score = score / Math.sqrt(words.length || 1);
      score += Math.max(0, 1 - sourceIndex * 0.15);
      score -= sentenceIndex * 0.01;
      candidates.push({ sentence: sentence.trim(), score, sourceIndex });
    });
  });
  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSentences)
    .map((entry) => ({ text: entry.sentence, sourceIndex: entry.sourceIndex }));
}
