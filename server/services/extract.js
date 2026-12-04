/**
 * QORVEX AI — document intelligence (local extraction only).
 *
 * Text is extracted from formats that can be parsed without external services.
 * Formats that genuinely require a converter or a multimodal model are rejected
 * with an explicit, honest error instead of a pretend summary.
 */
export const SUPPORTED_EXTENSIONS = [
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'jsonl',
  'html',
  'htm',
  'xml',
  'yaml',
  'yml',
  'log',
  'sql',
  'js',
  'mjs',
  'ts',
  'tsx',
  'jsx',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'cs',
  'php',
  'c',
  'cpp',
  'h',
  'css',
  'scss',
  'sh',
];

export const BINARY_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'zip', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'mp4', 'mov', 'mp3', 'wav'];

export class UnsupportedDocumentError extends Error {
  constructor(message) {
    super(message);
    this.code = 'UNSUPPORTED_DOCUMENT';
    this.status = 415;
  }
}

export function extensionOf(name = '') {
  const match = /\.([a-zA-Z0-9]+)$/.exec(name);
  return match ? match[1].toLowerCase() : '';
}

function stripHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * @param {{ name: string, mime?: string, dataBase64: string }} file
 * @returns {{ text: string, extension: string, characters: number, words: number, lines: number }}
 */
export function extractText({ name, mime = '', dataBase64 }) {
  const extension = extensionOf(name);
  if (!dataBase64 || typeof dataBase64 !== 'string') {
    throw new UnsupportedDocumentError('The uploaded file had no readable content.');
  }
  if (BINARY_EXTENSIONS.includes(extension)) {
    throw new UnsupportedDocumentError(
      `.${extension} files need a document-conversion or multimodal provider, which is not configured. Upload .txt, .md, .csv, .json, .html or source-code files, or configure a provider first.`,
    );
  }
  if (extension && !SUPPORTED_EXTENSIONS.includes(extension)) {
    throw new UnsupportedDocumentError(
      `.${extension} is not in the supported extraction list (${SUPPORTED_EXTENSIONS.slice(0, 12).join(', ')}…).`,
    );
  }
  if (!extension && mime && !/^text\/|json|xml|javascript|csv/.test(mime)) {
    throw new UnsupportedDocumentError(`MIME type ${mime} cannot be read locally.`);
  }
  let buffer;
  try {
    buffer = Buffer.from(dataBase64, 'base64');
  } catch {
    throw new UnsupportedDocumentError('The file payload could not be decoded.');
  }
  let text = buffer.toString('utf8');
  if (extension === 'html' || extension === 'htm' || extension === 'xml') text = stripHtml(text);
  text = text.replace(/\u0000/g, '');
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return {
    text,
    extension,
    characters: text.length,
    words,
    lines: text ? text.split(/\r?\n/).length : 0,
  };
}

/** Deterministic extractive summary — no model involved. */
export function summarize(text, { maxSentences = 6 } = {}) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return { sentences: [], keywords: [] };
  const stop = new Set(
    'the a an and or of to in for on with is are was were be been it its this that these those as at by from not no than then so if into over under more most other some such only own same very s t we you they he she i'.split(
      ' ',
    ),
  );
  const words = clean.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ').split(/\s+/).filter(Boolean);
  const freq = new Map();
  for (const word of words) {
    if (word.length < 3 || stop.has(word)) continue;
    freq.set(word, (freq.get(word) || 0) + 1);
  }
  const keywords = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([word, count]) => ({ word, count }));
  const sentences = clean.split(/(?<=[.!?؟])\s+/).filter((s) => s.split(/\s+/).length > 4);
  const scored = sentences.map((sentence, index) => {
    const tokens = sentence.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ').split(/\s+/).filter(Boolean);
    let score = 0;
    for (const token of tokens) score += freq.get(token) || 0;
    score = score / Math.sqrt(tokens.length || 1);
    score += Math.max(0, 1 - index * 0.02);
    return { sentence, score, index };
  });
  return {
    sentences: scored
      .sort((a, b) => b.score - a.score)
      .slice(0, maxSentences)
      .sort((a, b) => a.index - b.index)
      .map((entry) => entry.sentence.trim()),
    keywords,
  };
}

/** Case-insensitive content search with surrounding context. */
export function searchInText(text, query, { limit = 20 } = {}) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return [];
  const haystack = String(text || '');
  const lower = haystack.toLowerCase();
  const hits = [];
  let index = lower.indexOf(needle);
  while (index !== -1 && hits.length < limit) {
    hits.push({
      index,
      context: haystack.slice(Math.max(0, index - 120), Math.min(haystack.length, index + needle.length + 160)).replace(/\s+/g, ' '),
    });
    index = lower.indexOf(needle, index + needle.length);
  }
  return hits;
}
