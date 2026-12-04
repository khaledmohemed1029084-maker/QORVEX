/**
 * QORVEX AI — shared HTTP helpers and error mapping.
 */
export function badRequest(res, message, extra = {}) {
  return res.status(400).json({ error: 'invalid_request', message, ...extra });
}

export function notFound(res, message = 'Not found.') {
  return res.status(404).json({ error: 'not_found', message });
}

export function requireFields(body, fields) {
  const missing = fields.filter((field) => {
    const value = body?.[field];
    return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
  });
  return missing;
}

export function clampInt(value, { min = 1, max = 100, fallback = 20 } = {}) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(num)));
}

export function errorPayload(error) {
  if (error?.code && typeof error.status === 'number') {
    return {
      status: error.status,
      body: {
        error: error.code.toLowerCase(),
        message: error.message,
        ...(error.capability ? { capability: error.capability } : {}),
        ...(error.detail ? { detail: error.detail } : {}),
      },
    };
  }
  return null;
}

export function errorHandler(error, req, res, _next) {
  const mapped = errorPayload(error);
  if (mapped) return res.status(mapped.status).json(mapped.body);
  if (error?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'payload_too_large', message: 'The uploaded content exceeds the size limit.' });
  }
  if (error instanceof SyntaxError && 'body' in error) {
    return res.status(400).json({ error: 'invalid_json', message: 'Request body was not valid JSON.' });
  }
  // eslint-disable-next-line no-console
  console.error('[qorvex] unhandled error', req.method, req.originalUrl, error);
  return res.status(500).json({ error: 'internal_error', message: 'An unexpected server error occurred.' });
}

export function isoDay(date = new Date()) {
  return date.toISOString().slice(0, 10);
}
