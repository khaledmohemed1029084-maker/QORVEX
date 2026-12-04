/**
 * QORVEX AI — model orchestration.
 *
 * Adapters for official provider APIs. When no credentials exist the caller
 * receives a ProviderNotConfiguredError carrying the exact setup instructions;
 * QORVEX never fabricates a model response.
 */
import { config, capabilities } from '../config.js';

export class ProviderNotConfiguredError extends Error {
  constructor(capability) {
    super(capability.reason || 'The required provider is not configured.');
    this.name = 'ProviderNotConfiguredError';
    this.code = 'PROVIDER_NOT_CONFIGURED';
    this.status = 503;
    this.capability = capability;
  }
}

export class ProviderError extends Error {
  constructor(message, { status = 502, detail = null } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.code = 'PROVIDER_ERROR';
    this.status = status;
    this.detail = detail;
  }
}

export function llmStatus() {
  return capabilities().llm;
}

export function availableModels() {
  const cap = capabilities().llm;
  if (!cap.configured) return [];
  return cap.models.length ? cap.models : [cap.model];
}

async function postJson(url, { headers, body, timeoutMs }) {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new ProviderError('The model provider did not respond before the timeout.', { status: 504 });
    }
    throw new ProviderError(`Could not reach the model provider: ${error.message}`);
  }
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* keep raw text for the error message */
  }
  if (!response.ok) {
    const detail = json?.error?.message || json?.message || text.slice(0, 400) || `HTTP ${response.status}`;
    throw new ProviderError(`Model provider rejected the request: ${detail}`, { status: 502, detail });
  }
  return json;
}

function normalizeMessages(messages, system) {
  const out = [];
  if (system) out.push({ role: 'system', content: system });
  for (const message of messages) {
    if (!message || typeof message.content !== 'string') continue;
    const role = message.role === 'assistant' ? 'assistant' : 'user';
    out.push({ role, content: message.content });
  }
  return out;
}

async function callAnthropic({ messages, system, model, maxTokens, temperature }) {
  const json = await postJson(`${config.llm.baseUrl.replace(/\/$/, '')}/v1/messages`, {
    headers: {
      'x-api-key': config.llm.key,
      'anthropic-version': '2023-06-01',
    },
    body: {
      model,
      max_tokens: maxTokens,
      temperature,
      ...(system ? { system } : {}),
      messages: normalizeMessages(messages).filter((m) => m.role !== 'system'),
    },
    timeoutMs: config.llm.timeoutMs,
  });
  const content = (json?.content || [])
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n')
    .trim();
  if (!content) throw new ProviderError('The model provider returned an empty response.');
  return {
    content,
    provider: 'anthropic',
    model: json?.model || model,
    usage: {
      inputTokens: json?.usage?.input_tokens ?? null,
      outputTokens: json?.usage?.output_tokens ?? null,
    },
  };
}

async function callOpenAiCompatible({ messages, system, model, maxTokens, temperature }) {
  const url = `${config.llm.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const body = {
    model,
    messages: normalizeMessages(messages, system),
    max_tokens: maxTokens,
    temperature,
  };
  let json;
  try {
    json = await postJson(url, {
      headers: { authorization: `Bearer ${config.llm.key}` },
      body,
      timeoutMs: config.llm.timeoutMs,
    });
  } catch (error) {
    // Some newer OpenAI models only accept max_completion_tokens.
    if (error instanceof ProviderError && /max_tokens|max_completion_tokens/i.test(error.detail || '')) {
      const { max_tokens: _drop, ...rest } = body;
      json = await postJson(url, {
        headers: { authorization: `Bearer ${config.llm.key}` },
        body: { ...rest, max_completion_tokens: maxTokens },
        timeoutMs: config.llm.timeoutMs,
      });
    } else {
      throw error;
    }
  }
  const content = (json?.choices?.[0]?.message?.content || '').trim();
  if (!content) throw new ProviderError('The model provider returned an empty response.');
  return {
    content,
    provider: config.llm.provider,
    model: json?.model || model,
    usage: {
      inputTokens: json?.usage?.prompt_tokens ?? null,
      outputTokens: json?.usage?.completion_tokens ?? null,
    },
  };
}

/**
 * Send a real completion request to the configured provider.
 * @param {{ messages: {role: string, content: string}[], system?: string, model?: string, maxTokens?: number, temperature?: number }} request
 */
export async function complete({ messages, system, model, maxTokens = 1200, temperature = 0.6 }) {
  const cap = capabilities().llm;
  if (!cap.configured) throw new ProviderNotConfiguredError(cap);
  const chosen = model || cap.model;
  if (config.llm.provider === 'anthropic') {
    return callAnthropic({ messages, system, model: chosen, maxTokens, temperature });
  }
  return callOpenAiCompatible({ messages, system, model: chosen, maxTokens, temperature });
}

export const QORVEX_SYSTEM_PROMPT = [
  'You are QORVEX AI, a rigorous all-purpose assistant inside the QORVEX AI workspace.',
  'Answer in the language of the user. Be precise, structured and honest.',
  'Never claim you performed an action, opened a file, searched the web or contacted a service unless the tool output you were given shows it actually happened.',
  'If information is missing or unverifiable, say so explicitly instead of inventing it.',
  'For financial topics, provide education and clearly label simulations as simulations; never guarantee returns or give personalised buy/sell instructions.',
].join(' ');
