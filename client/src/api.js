/**
 * Thin JSON client for the QORVEX API. Every call is same-origin and carries the
 * session cookie; failures surface the server's error code and message instead
 * of being swallowed, so the UI can show honest "not configured" states.
 */
export class ApiError extends Error {
  constructor(status, payload) {
    super(payload?.message || `Request failed with status ${status}`);
    this.status = status;
    this.code = payload?.error || 'request_failed';
    this.capability = payload?.capability || null;
    this.payload = payload || {};
  }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });

  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { message: text.slice(0, 300) };
    }
  }
  if (!response.ok) throw new ApiError(response.status, payload);
  return payload;
}

export const api = {
  // auth
  me: () => request('/auth/me'),
  register: (body) => request('/auth/register', { method: 'POST', body }),
  login: (body) => request('/auth/login', { method: 'POST', body }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  updateMe: (body) => request('/auth/me', { method: 'PATCH', body }),
  changePassword: (body) => request('/auth/password/change', { method: 'POST', body }),
  sessions: () => request('/auth/sessions'),
  revokeSession: (id) => request(`/auth/sessions/${id}`, { method: 'DELETE' }),
  revokeOtherSessions: () => request('/auth/sessions', { method: 'DELETE' }),
  exportData: () => request('/auth/export'),
  deleteAccount: () => request('/auth/me', { method: 'DELETE' }),

  // system
  status: () => request('/system/status'),
  features: () => request('/features'),
  models: () => request('/models'),

  // conversations
  conversations: () => request('/conversations'),
  conversation: (id) => request(`/conversations/${id}`),
  createConversation: (body) => request('/conversations', { method: 'POST', body }),
  renameConversation: (id, body) => request(`/conversations/${id}`, { method: 'PATCH', body }),
  deleteConversation: (id) => request(`/conversations/${id}`, { method: 'DELETE' }),
  chat: (body) => request('/chat', { method: 'POST', body }),

  // workspace
  summary: () => request('/workspace/summary'),
  projects: () => request('/projects'),
  createProject: (body) => request('/projects', { method: 'POST', body }),
  deleteProject: (id) => request(`/projects/${id}`, { method: 'DELETE' }),
  tasks: () => request('/tasks'),
  createTask: (body) => request('/tasks', { method: 'POST', body }),
  updateTask: (id, body) => request(`/tasks/${id}`, { method: 'PATCH', body }),
  deleteTask: (id) => request(`/tasks/${id}`, { method: 'DELETE' }),
  notes: () => request('/notes'),
  createNote: (body) => request('/notes', { method: 'POST', body }),
  deleteNote: (id) => request(`/notes/${id}`, { method: 'DELETE' }),
  documents: () => request('/documents'),
  document: (id) => request(`/documents/${id}`),
  uploadDocument: (body) => request('/documents', { method: 'POST', body }),
  deleteDocument: (id) => request(`/documents/${id}`, { method: 'DELETE' }),
  documentSearch: (id, q) => request(`/documents/${id}/search?q=${encodeURIComponent(q)}`),
  documentProfile: (id) => request(`/documents/${id}/profile`),
  searchAll: (q) => request(`/search?q=${encodeURIComponent(q)}`),

  // research
  researchStatus: () => request('/research/status'),
  quickSearch: (body) => request('/research/quick', { method: 'POST', body }),
  deepResearch: (body) => request('/research/deep', { method: 'POST', body }),
  researchRuns: () => request('/research/runs'),
  researchRun: (id) => request(`/research/runs/${id}`),
  deleteResearchRun: (id) => request(`/research/runs/${id}`, { method: 'DELETE' }),

  // finance
  financeOverview: () => request('/finance/overview'),
  lesson: (id) => request(`/finance/lessons/${id}`),
  portfolios: () => request('/portfolios'),
  portfolio: (id) => request(`/portfolios/${id}`),
  createPortfolio: (body) => request('/portfolios', { method: 'POST', body }),
  trade: (id, body) => request(`/portfolios/${id}/trades`, { method: 'POST', body }),
  resetPortfolio: (id) => request(`/portfolios/${id}/reset`, { method: 'POST' }),
  deletePortfolio: (id) => request(`/portfolios/${id}`, { method: 'DELETE' }),

  // omnia
  agentTasks: () => request('/omnia/tasks'),
  planGoal: (body) => request('/omnia/plan', { method: 'POST', body }),
  runAgent: (id) => request(`/omnia/tasks/${id}/run`, { method: 'POST' }),
  approveStep: (id, stepId) => request(`/omnia/tasks/${id}/approve`, { method: 'POST', body: { stepId } }),
  cancelAgent: (id) => request(`/omnia/tasks/${id}/cancel`, { method: 'POST' }),
  deleteAgent: (id) => request(`/omnia/tasks/${id}`, { method: 'DELETE' }),

  // admin
  adminOverview: () => request('/admin/overview'),
  adminUsers: () => request('/admin/users'),
  adminUpdateUser: (id, body) => request(`/admin/users/${id}`, { method: 'PATCH', body }),
  adminAudit: () => request('/admin/audit'),
};

export function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('The file could not be read in this browser.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.readAsDataURL(file);
  });
}

export function formatCents(cents, currency = 'USD') {
  const value = (Number(cents) || 0) / 100;
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString();
}
