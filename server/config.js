/**
 * QORVEX AI — runtime configuration and capability detection.
 *
 * Every external capability is reported explicitly. A capability that has no
 * credentials is reported as `configured: false` with a human-readable reason;
 * nothing in the platform pretends to be connected when it is not.
 */
import path from 'node:path';
import crypto from 'node:crypto';

const env = process.env;

function firstEnv(...names) {
  for (const name of names) {
    const value = env[name];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return null;
}

function boolEnv(name, fallback = false) {
  const raw = firstEnv(name);
  if (raw === null) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(raw.toLowerCase());
}

const llmKey = firstEnv('LLM_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY');
const llmProvider =
  firstEnv('LLM_PROVIDER') ||
  (firstEnv('ANTHROPIC_API_KEY') && !firstEnv('LLM_API_KEY', 'OPENAI_API_KEY') ? 'anthropic' : 'openai');
const searchKey = firstEnv('SEARCH_API_KEY', 'TAVILY_API_KEY', 'BRAVE_API_KEY');
const searchProvider = firstEnv('SEARCH_PROVIDER') || (firstEnv('BRAVE_API_KEY') && !firstEnv('TAVILY_API_KEY', 'SEARCH_API_KEY') ? 'brave' : 'tavily');
const marketKey = firstEnv('MARKET_API_KEY', 'FINNHUB_API_KEY', 'ALPHAVANTAGE_API_KEY');
const marketProvider = firstEnv('MARKET_PROVIDER') || (firstEnv('ALPHAVANTAGE_API_KEY') && !firstEnv('FINNHUB_API_KEY', 'MARKET_API_KEY') ? 'alphavantage' : 'finnhub');

const sessionSecret = firstEnv('SESSION_SECRET') || crypto.randomBytes(32).toString('hex');
const sessionSecretGenerated = !firstEnv('SESSION_SECRET');

const defaultLlmModel = firstEnv('LLM_MODEL') || (llmProvider === 'anthropic' ? 'claude-sonnet-4-5' : 'gpt-4o-mini');

export const config = {
  appName: 'QORVEX AI',
  agentName: 'QORVEX OMNIA',
  tagline: 'BEYOND INTELLIGENCE — ONE AI. EVERY POSSIBILITY.',
  version: '0.1.0',
  env: firstEnv('NODE_ENV') || 'development',
  port: Number(firstEnv('PORT') || 3000),
  host: firstEnv('HOST') || '0.0.0.0',
  dataDir: firstEnv('DATA_DIR') || path.resolve(process.cwd(), 'data'),
  sessionSecret,
  sessionSecretGenerated,
  sessionTtlMs: 1000 * 60 * 60 * 24 * 14,
  cookieName: 'qvx_session',
  secureCookies: firstEnv('COOKIE_SECURE') ? boolEnv('COOKIE_SECURE') : (firstEnv('NODE_ENV') || 'development') === 'production',
  adminEmail: firstEnv('ADMIN_EMAIL'),
  allowRegistration: boolEnv('ALLOW_REGISTRATION', true),
  maxUploadBytes: Number(firstEnv('MAX_UPLOAD_BYTES') || 5 * 1024 * 1024),
  llm: {
    provider: llmProvider,
    model: defaultLlmModel,
    baseUrl: firstEnv('LLM_BASE_URL') || (llmProvider === 'anthropic' ? 'https://api.anthropic.com' : 'https://api.openai.com/v1'),
    key: llmKey,
    models: (firstEnv('LLM_MODELS') || '')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean),
    timeoutMs: Number(firstEnv('LLM_TIMEOUT_MS') || 60000),
  },
  search: {
    provider: searchProvider,
    key: searchKey,
    timeoutMs: Number(firstEnv('SEARCH_TIMEOUT_MS') || 20000),
  },
  market: {
    provider: marketProvider,
    key: marketKey,
    timeoutMs: Number(firstEnv('MARKET_TIMEOUT_MS') || 15000),
  },
};

export function capabilities() {
  const llmConfigured = Boolean(config.llm.key);
  const searchConfigured = Boolean(config.search.key);
  const marketConfigured = Boolean(config.market.key);
  return {
    llm: {
      configured: llmConfigured,
      provider: llmConfigured ? config.llm.provider : null,
      model: llmConfigured ? config.llm.model : null,
      models: llmConfigured ? (config.llm.models.length ? config.llm.models : [config.llm.model]) : [],
      reason: llmConfigured
        ? null
        : 'No language-model credentials are configured. Set LLM_API_KEY (and optionally LLM_PROVIDER, LLM_BASE_URL, LLM_MODEL) in Settings → Environment variables, then redeploy.',
      requiredEnv: ['LLM_API_KEY'],
    },
    search: {
      configured: searchConfigured,
      provider: searchConfigured ? config.search.provider : null,
      reason: searchConfigured
        ? null
        : 'No web-search credentials are configured. Set SEARCH_API_KEY (Tavily or Brave) to enable real research with live sources.',
      requiredEnv: ['SEARCH_API_KEY'],
    },
    market: {
      configured: marketConfigured,
      provider: marketConfigured ? config.market.provider : null,
      reason: marketConfigured
        ? null
        : 'No market-data credentials are configured. Set MARKET_API_KEY (Finnhub or Alpha Vantage) to show real quotes. Paper trading stays fully functional with explicitly simulated prices.',
      requiredEnv: ['MARKET_API_KEY'],
    },
    email: {
      configured: false,
      reason: 'No transactional email provider is configured, so password-reset links cannot be emailed. An administrator can issue a reset link from the Administration Center.',
      requiredEnv: ['SMTP_URL'],
    },
    oauth: {
      configured: false,
      reason: 'No OAuth client credentials are registered for third-party services. QORVEX CONNECT integrations stay listed as requiring a connection.',
      requiredEnv: ['OAUTH_CLIENT_ID', 'OAUTH_CLIENT_SECRET'],
    },
    payments: {
      configured: false,
      reason: 'No payment provider is configured. Plans are displayed as limits only; nothing can be charged.',
      requiredEnv: ['PAYMENT_SECRET_KEY'],
    },
    vision: {
      configured: false,
      reason: 'Image/video understanding needs a multimodal model provider. Uploads are stored and metadata is read locally; no visual claims are made.',
      requiredEnv: ['LLM_API_KEY'],
    },
    storage: {
      configured: true,
      driver: 'json-snapshot',
      durableAcrossRedeploy: false,
      reason: 'Data is stored in an atomic JSON snapshot under DATA_DIR. The Free hosting plan has no persistent disk, so data does not survive a redeploy. A Postgres adapter is the documented upgrade path (docs/DATABASE.md).',
      requiredEnv: [],
    },
  };
}
