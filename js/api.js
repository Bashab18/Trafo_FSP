/* Live backend bridge. The Cloudflare UI authenticates against Render. */
const TFSPApi = (() => {
  const base = () => {
    // Never let a deployed Pages build inherit an old localhost override from
    // a previous offline test. Local overrides remain available on localhost.
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
      try { return localStorage.getItem('tfsp_api_url') || 'http://127.0.0.1:8001'; } catch (_) { return 'http://127.0.0.1:8001'; }
    }
    return 'https://transformer-fsp-api.onrender.com';
  };
  const enabled = () => true;
  let csrf = null;
  /* status: HTTP status, code: server error code, network: no answer at all (the request may still have arrived). */
  function apiError(message, fields) { return Object.assign(new Error(message), { status: 0, code: null, network: false }, fields); }
  function errorText(detail, status) {
    if (Array.isArray(detail)) return detail.map(d => [(d.loc || []).filter(x => x !== 'body').join('.'), d.msg].filter(Boolean).join(': ')).join('; ') || `API ${status}`;
    return detail?.message || (typeof detail === 'string' && detail) || detail?.code || `API ${status}`;
  }
  const timeLimit = ms => ({ signal: globalThis.AbortSignal?.timeout?.(ms) });
  async function request(path, options = {}, retried = false) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (csrf) headers['X-CSRF-Token'] = csrf;
    let res, data;
    try {
      res = await fetch(base() + path, { credentials: 'include', ...options, headers });
      data = res.status === 204 ? {} : await res.json().catch(error => { if (res.ok) throw error; return {}; });
    } catch (cause) {
      throw apiError('The server could not be reached. Check your connection and try again.', { network: true, code: 'NETWORK', cause });
    }
    if (res.ok) return data;
    if (res.status === 403 && data.detail?.code === 'CSRF_REQUIRED' && csrf && !retried) {
      csrf = null;                       // signed in again in another tab
      await ensureSession();
      return request(path, options, true);
    }
    throw apiError(errorText(data.detail, res.status), { status: res.status, code: data.detail?.code || null, details: data.detail?.details });
  }
  async function login(email, password) { const data = await request('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }); csrf = data.csrf_token; return data; }
  async function ensureSession() { if (!csrf) { const data = await request('/api/v1/auth/me'); csrf = data.csrf_token; return data; } return null; }
  async function logout() { await ensureSession(); const data = await request('/api/v1/auth/logout', { method: 'POST' }); csrf = null; return data; }
  async function ready() { const res = await fetch(base() + '/health/ready', { credentials: 'include' }); return res.json(); }
  async function push(operations) { await ensureSession(); return request('/api/v1/sync/push', { method: 'POST', body: JSON.stringify({ operations }), ...timeLimit(120000) }); }
  async function pull(cursor = 0) { return request(`/api/v1/sync/pull?cursor=${encodeURIComponent(cursor)}`, { method: 'GET', ...timeLimit(120000) }); }
  async function listUsers() { return request('/api/v1/admin/users'); }
  async function updateUserRole(id, role) { await ensureSession(); return request(`/api/v1/admin/users/${encodeURIComponent(id)}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }); }
  async function updateUserExtraRoles(id, role, roles) { await ensureSession(); return request(`/api/v1/admin/users/${encodeURIComponent(id)}/extra-roles`, { method: 'PUT', body: JSON.stringify({ role, roles }) }); }
  function url() { return base(); }
  return { enabled, login, ensureSession, logout, ready, push, pull, listUsers, updateUserRole, updateUserExtraRoles, url, setEnabled: v => localStorage.setItem('tfsp_api_enabled', String(v)), setUrl: v => localStorage.setItem('tfsp_api_url', v) };
})();
