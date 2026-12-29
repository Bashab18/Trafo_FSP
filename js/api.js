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
  async function ensureSession() { if (!csrf) { const data = await request('/api/v1/auth/me'); csrf = data.csrf_token; return data; } return null; }
  async function logout() { await ensureSession(); const data = await request('/api/v1/auth/logout', { method: 'POST' }); csrf = null; return data; }
  async function ready() { const res = await fetch(base() + '/health/ready', { credentials: 'include' }); return res.json(); }
  async function push(operations) { await ensureSession(); return request('/api/v1/sync/push', { method: 'POST', body: JSON.stringify({ operations }) }); }
  async function pull(cursor = 0) { return request(`/api/v1/sync/pull?cursor=${encodeURIComponent(cursor)}`, { method: 'GET' }); }
  /* Files: multipart in, binary out, so these cannot use request(). Errors carry a .code. */
  async function fileRequest(path, options = {}) {
    let res;
    try { res = await fetch(base() + path, { credentials: 'include', ...options, headers: csrf ? { 'X-CSRF-Token': csrf } : {} }); }
    catch (cause) { throw Object.assign(new Error('The server could not be reached'), { code: 'NETWORK', cause }); }
    if (res.ok) return res;
    const { detail } = await res.json().catch(() => ({}));
    throw Object.assign(new Error(detail?.message || `API ${res.status}`), { status: res.status,
      code: detail?.code || ([502, 503, 504].includes(res.status) ? 'NETWORK' : `HTTP_${res.status}`) });
  }
  async function initAttachment(params) { await ensureSession(); return (await fileRequest(`/api/v1/attachments/init?${new URLSearchParams(params)}`, { method: 'POST' })).json(); }
  async function uploadAttachment(id, blob, filename) { await ensureSession(); const body = new FormData(); body.append('file', blob, filename); return (await fileRequest(`/api/v1/attachments/${encodeURIComponent(id)}/upload`, { method: 'POST', body })).json(); }
  async function listAttachments(ownerType, ownerId) { return (await (await fileRequest(`/api/v1/attachments?${new URLSearchParams({ owner_type: ownerType, owner_id: ownerId })}`)).json()).items || []; }
  async function downloadAttachment(id) { return new Uint8Array(await (await fileRequest(`/api/v1/attachments/${encodeURIComponent(id)}/download`)).arrayBuffer()); }
  async function listUsers() { return request('/api/v1/admin/users'); }
  async function updateUserRole(id, role) { await ensureSession(); return request(`/api/v1/admin/users/${encodeURIComponent(id)}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }); }
  async function updateUserExtraRoles(id, role, roles) { await ensureSession(); return request(`/api/v1/admin/users/${encodeURIComponent(id)}/extra-roles`, { method: 'PUT', body: JSON.stringify({ role, roles }) }); }
  async function updateUserAssignedTransformer(id, transformerId) { await ensureSession(); return request(`/api/v1/admin/users/${encodeURIComponent(id)}/assigned-transformer`, { method: 'PUT', body: JSON.stringify({ transformer_id: transformerId || null }) }); }
  function url() { return base(); }
  return { enabled, login, ensureSession, logout, ready, push, pull, initAttachment, uploadAttachment, listAttachments, downloadAttachment, listUsers, updateUserRole, updateUserExtraRoles, updateUserAssignedTransformer, url, setEnabled: v => localStorage.setItem('tfsp_api_enabled', String(v)), setUrl: v => localStorage.setItem('tfsp_api_url', v) };
})();
