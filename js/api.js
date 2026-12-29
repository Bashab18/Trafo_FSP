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
  async function request(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const res = await fetch(base() + path, { credentials: 'include', ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail?.message || data.detail || `API ${res.status}`);
    return data;
  }
  async function login(email, password) { const data = await request('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }); csrf = data.csrf_token; return data; }
  async function ensureSession() { if (!csrf) { const data = await request('/api/v1/auth/me'); csrf = data.csrf_token; if (data.id && data.tenant) DB._setServerAccount(data); return data; } return null; }
  async function logout() { await ensureSession(); const data = await request('/api/v1/auth/logout', { method: 'POST' }); csrf = null; return data; }
  async function ready() { const res = await fetch(base() + '/health/ready', { credentials: 'include' }); return res.json(); }
  // Sync only while the server session and the local store are the same account's.
  async function forAccount(work) { const token = DB.accountToken(); DB.assertAccount(token); const data = await work(() => DB.assertAccount(token)); DB.assertAccount(token); return data; }
  async function push(operations) { return forAccount(async check => { await ensureSession(); check(); return request('/api/v1/sync/push', { method: 'POST', body: JSON.stringify({ operations }) }); }); }
  async function pull(cursor = 0) { return forAccount(() => request(`/api/v1/sync/pull?cursor=${encodeURIComponent(cursor)}`, { method: 'GET' })); }
  async function listUsers() { return request('/api/v1/admin/users'); }
  async function updateUserRole(id, role) { await ensureSession(); return request(`/api/v1/admin/users/${encodeURIComponent(id)}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }); }
  async function updateUserExtraRoles(id, role, roles) { await ensureSession(); return request(`/api/v1/admin/users/${encodeURIComponent(id)}/extra-roles`, { method: 'PUT', body: JSON.stringify({ role, roles }) }); }
  function url() { return base(); }
  return { enabled, login, ensureSession, logout, ready, push, pull, listUsers, updateUserRole, updateUserExtraRoles, url, setEnabled: v => localStorage.setItem('tfsp_api_enabled', String(v)), setUrl: v => localStorage.setItem('tfsp_api_url', v) };
})();
