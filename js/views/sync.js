/**
 * sync.js — Offline action queue viewer + manual sync trigger
 * The action queue stores mutations made offline; sync pushes them to the server.
 * Offline mode remains local; connected mode pushes the outbox to the FastAPI service.
 */

const ViewSync = (() => {

  const STATUS_COLOR = { PENDING: 'badge-warning', DONE: 'badge-success', FAILED: 'badge-danger', PROCESSING: 'badge-info' };

  let _syncing = false;

  const SERVER_TYPES = {
    projects: 'project', transformers: 'transformer', workOrders: 'workOrders',
    commissioningRecords: 'commissioning', testRecords: 'test', dgaReadings: 'dga',
    oilQualityTests: 'oil_quality', permitToWorks: 'permit_to_work',
    lotoRecords: 'loto', incidents: 'incident', defects: 'defect',
    postCommissioningRecords: 'post_commissioning',
    protectionSettings: 'protectionSettings', chargingClearances: 'chargingClearances',
    postChargingChecks: 'postChargingChecks', vacuumLogs: 'vacuumLogs',
    preCommTests: 'preCommTests', commissioningChecklists: 'commissioningChecklists',
    postCommLogs: 'postCommLogs', dielectricTests: 'dielectricTests',
    hotWorkPermits: 'hotWorkPermits', riskAssessments: 'riskAssessments', documents: 'documents',
  };
  const LOCAL_TYPES = Object.fromEntries(Object.entries(SERVER_TYPES).map(([local, remote]) => [remote, local]));

  function onSyncPage() { return /^#\/?sync\/?$/.test(location.hash); }

  const MAX_QUEUE = 500;
  let _lastSyncMem = null;

  function getLastSync() {
    try { return localStorage.getItem('tfsp_last_sync') || _lastSyncMem; } catch(e) { return _lastSyncMem; }
  }
  function setLastSync(v) {
    _lastSyncMem = v;
    try { localStorage.setItem('tfsp_last_sync', v); } catch(e) {}
  }

  function slimPayload(v, depth) {
    if (typeof v === 'string') return v.startsWith('data:') ? '[omitted]' : v;
    if (!v || typeof v !== 'object' || (depth || 0) > 4) return v;
    if (Array.isArray(v)) return v.map(x => slimPayload(x, (depth || 0) + 1));
    const out = {};
    Object.keys(v).forEach(k => { if (k !== 'passwordHash') out[k] = slimPayload(v[k], (depth || 0) + 1); });
    return out;
  }

  function hasEmbeddedFile(v) {
    if (typeof v === 'string') return v.startsWith('data:');
    if (!v || typeof v !== 'object') return false;
    return Object.values(v).some(hasEmbeddedFile);
  }

  function pruneQueue() {
    const all = DB.all('actionQueue');
    if (all.length <= MAX_QUEUE) return;
    all.filter(a => a.status === 'DONE')
      .sort((a, b) => String(a.clientTimestamp || '').localeCompare(String(b.clientTimestamp || '')))
      .slice(0, all.length - MAX_QUEUE)
      .forEach(a => DB.delete('actionQueue', a.id));
  }

  /* ── Enqueue a mutation ──────────────────────────────────────────── */
  function enqueue(entityType, operation, payload) {
    const fullRecord = operation === 'DELETE' ? payload : DB.find(entityType, payload?.id);
    const source = fullRecord || payload;
    return DB.insert('actionQueue', {
      type:            entityType,
      operation,
      payload: slimPayload(source),
      status:          hasEmbeddedFile(source) ? 'FAILED' : 'PENDING',
      retryCount:      0,
      clientTimestamp: new Date().toISOString(),
      errorMessage:    hasEmbeddedFile(source) ? 'FILE_UPLOAD_REQUIRED' : null,
    });
  }

  async function pullFromServer() {
    if (typeof TFSPApi === 'undefined' || !TFSPApi.enabled()) return 0;
    let cursor = 0, count = 0, hasMore;
    do {
      const page = await TFSPApi.pull(cursor);
      for (const item of page.items || []) {
        const table = LOCAL_TYPES[item.entity_type];
        const row = item.data || {};
        if (!table || item.kind === 'delete' || !row.payload || typeof row.payload !== 'object') continue;
        if (DB.filter('actionQueue', a => a.type === table && a.payload?.id === item.entity_id && a.status !== 'DONE').length) continue;
        const record = { ...row.payload, id: item.entity_id };
        if (DB._applyServerRecord(table, record, item.version)) count++;
      }
      if (!page.items?.length || page.next_cursor <= cursor) break;
      cursor = page.next_cursor;
      hasMore = page.has_more;
    } while (hasMore);
    return count;
  }

  /* ── Sync pass: real server when enabled, deterministic local fallback otherwise ── */
  async function syncNow(onProgress) {
    const pending = DB.filter('actionQueue', a => a.status === 'PENDING');
    if (pending.length === 0) return { processed: 0, failed: 0 };

    if (typeof TFSPApi !== 'undefined' && TFSPApi.enabled()) {
      pending.forEach(a => DB.update('actionQueue', a.id, { status: 'PROCESSING' }));
      try {
        const sendable = pending.filter(a => SERVER_TYPES[a.type]);
        const unsupported = pending.filter(a => !SERVER_TYPES[a.type]);
        unsupported.forEach(a => DB.update('actionQueue', a.id, { status: 'FAILED', errorMessage: 'SERVER_TYPE_UNSUPPORTED' }));
        if (!sendable.length) return { processed: 0, failed: unsupported.length };
        const result = await TFSPApi.push(sendable.map(a => ({
          operation_id: a.id, device_id: localStorage.getItem('tfsp_device_id') || 'browser',
          entity_type: SERVER_TYPES[a.type], entity_id: a.payload?.id || a.payload?.entityId || a.id,
          kind: a.operation === 'delete' ? 'delete' : a.operation === 'create' ? 'create' : 'update',
          base_version: a.payload?.version ?? null, data: a.payload || {},
        })));
        let processed = 0, failed = unsupported.length;
        const responses = new Map((result.results || []).map(r => [r.operation_id, r]));
        sendable.forEach(a => {
          const r = responses.get(a.id);
          if (r?.status === 'accepted') { DB.update('actionQueue', a.id, { status: 'DONE', errorMessage: null }); processed++; }
          else { DB.update('actionQueue', a.id, { status: 'FAILED', retryCount: (a.retryCount || 0) + 1, errorMessage: r?.error?.code || r?.status || 'NO_SERVER_ACK' }); failed++; }
          onProgress?.({ action: a, processed, total: pending.length });
        });
        if (processed) {
          setLastSync(new Date().toISOString());
          try { await pullFromServer(); } catch (error) { console.warn('Server pull failed after accepted push', error); }
        }
        pruneQueue();
        return { processed, failed };
      } catch (e) {
        pending.forEach(a => DB.update('actionQueue', a.id, { status: 'FAILED', retryCount: (a.retryCount || 0) + 1, errorMessage: e.message }));
        return { processed: 0, failed: pending.length };
      }
    }

    pending.forEach(a => DB.update('actionQueue', a.id, { status: 'FAILED', errorMessage: 'Server sync unavailable' }));
    return { processed: 0, failed: pending.length };
  }

  /* ── Retry failed actions ────────────────────────────────────────── */
  function retryFailed() {
    const failed = DB.filter('actionQueue', a => a.status === 'FAILED' && a.errorMessage !== 'FILE_UPLOAD_REQUIRED');
    failed.forEach(a => DB.update('actionQueue', a.id, { status: 'PENDING', errorMessage: null }));
    return failed.length;
  }

  /* ── Clear completed actions ─────────────────────────────────────── */
  function clearDone() {
    const done = DB.filter('actionQueue', a => a.status === 'DONE');
    done.forEach(a => DB.delete('actionQueue', a.id));
    return done.length;
  }

  /* ── Summary stats ───────────────────────────────────────────────── */
  function stats() {
    const all = DB.all('actionQueue');
    return {
      total:      all.length,
      pending:    all.filter(a => a.status === 'PENDING').length,
      done:       all.filter(a => a.status === 'DONE').length,
      failed:     all.filter(a => a.status === 'FAILED').length,
      processing: all.filter(a => a.status === 'PROCESSING').length,
    };
  }

  /* ── Render ──────────────────────────────────────────────────────── */
  function render() {
    setBreadcrumb([{ label: 'Sync Queue' }]);
    if (!_syncing) {
      DB.filter('actionQueue', a => a.status === 'PROCESSING')
        .forEach(a => DB.update('actionQueue', a.id, { status: 'PENDING' }));
    }
    drawPage();
  }

  function queueRowsHtml() {
    const queue  = DB.all('actionQueue').slice().sort((a,b) => String(b.clientTimestamp || '').localeCompare(String(a.clientTimestamp || '')));

    return queue.length === 0
      ? `<tr><td colspan="5" class="text-center text-muted" style="padding:2rem">No queued actions</td></tr>`
      : queue.map(a => `
          <tr>
            <td><span class="badge badge-outline">${esc(a.type)}</span></td>
            <td>${esc(a.operation)}</td>
            <td><span class="badge ${STATUS_COLOR[a.status] || 'badge-outline'}">${a.status}</span></td>
            <td class="text-muted" style="font-size:.75rem">${a.retryCount > 0 ? `Retried ${a.retryCount}×` : '—'}</td>
            <td class="text-muted" style="font-size:.75rem">${new Date(a.clientTimestamp).toLocaleString('en-IN', {dateStyle:'short',timeStyle:'short'})}</td>
          </tr>
          ${a.errorMessage ? `<tr><td colspan="5" style="padding:.25rem 1rem .5rem; font-size:.75rem; color:var(--color-danger)">${esc(a.errorMessage)}</td></tr>` : ''}
        `).join('');
  }

  function drawPage() {
    const s      = stats();
    const lastSync = getLastSync();
    const rows   = queueRowsHtml();

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Offline Sync Queue</h2>
          <p class="page-sub">${lastSync ? `Last sync: ${new Date(lastSync).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}` : 'Never synced'}</p>
        </div>
        <div style="display:flex; gap:.5rem">
          ${s.failed > 0 ? `<button class="btn btn-outline" onclick="ViewSync.retryFailed()">🔄 Retry Failed (${s.failed})</button>` : ''}
          ${s.done > 0   ? `<button class="btn btn-outline" onclick="ViewSync.clearDone()">🗑 Clear Done (${s.done})</button>` : ''}
          <button class="btn btn-primary" id="sync-btn" onclick="ViewSync.triggerSync()" ${(_syncing || s.pending === 0) ? 'disabled' : ''}>
            ↑ Sync Now ${s.pending > 0 ? `(${s.pending})` : ''}
          </button>
        </div>
      </div>

      <div class="card" style="margin-bottom:1rem">
        <h3 style="margin-top:0">Server synchronization</h3>
        <p class="text-muted">Connect this browser to the FastAPI backend before pushing queued changes to PostgreSQL.</p>
        <form id="sync-api-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:.75rem;align-items:end">
          <div class="form-group"><label for="sync-api-url">API URL</label><input id="sync-api-url" type="url" placeholder="http://127.0.0.1:8001"></div>
          <div class="form-group"><label for="sync-api-email">API email</label><input id="sync-api-email" type="email" autocomplete="username" required></div>
          <div class="form-group"><label for="sync-api-password">API password</label><input id="sync-api-password" type="password" autocomplete="current-password" required></div>
          <button class="btn btn-primary" type="submit">Connect API</button>
          <button class="btn btn-outline" type="button" id="sync-api-disconnect">Disconnect</button>
        </form>
        <div id="sync-api-status" class="text-muted" role="status" style="margin-top:.5rem"></div>
      </div>

      <div class="stats-row" style="margin-bottom:1rem">
        <div class="stat-card"><div class="stat-value">${s.total}</div><div class="stat-label">Total</div></div>
        <div class="stat-card"><div class="stat-value text-warning">${s.pending}</div><div class="stat-label">Pending</div></div>
        <div class="stat-card"><div class="stat-value">${s.processing}</div><div class="stat-label">Processing</div></div>
        <div class="stat-card"><div class="stat-value text-success">${s.done}</div><div class="stat-label">Synced</div></div>
        <div class="stat-card"><div class="stat-value text-danger">${s.failed}</div><div class="stat-label">Failed</div></div>
      </div>

      <div class="card" style="padding:0; overflow-x:auto">
        <table class="data-table">
          <thead>
            <tr>
              <th>Entity</th><th>Operation</th><th>Status</th><th>Retries</th><th>Timestamp</th>
            </tr>
          </thead>
          <tbody id="sync-queue-body">${rows}</tbody>
        </table>
      </div>

      <div id="sync-progress" class="hidden" style="margin-top:1rem">
        <div class="progress-bar-wrap">
          <div id="sync-progress-bar" class="progress-bar" style="width:0%"></div>
        </div>
        <div id="sync-progress-text" class="text-muted" style="font-size:.8125rem; margin-top:.25rem; text-align:center"></div>
      </div>
    `);
    const urlInput = document.getElementById('sync-api-url');
    if (urlInput) urlInput.value = TFSPApi.url();
    const status = document.getElementById('sync-api-status');
    if (status) status.textContent = TFSPApi.enabled() ? `Connected mode enabled: ${TFSPApi.url()}` : 'Offline mode: queued changes stay in this browser.';
    document.getElementById('sync-api-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const url = document.getElementById('sync-api-url').value.trim().replace(/\/$/, '');
      const email = document.getElementById('sync-api-email').value.trim();
      const password = document.getElementById('sync-api-password').value;
      TFSPApi.setUrl(url);
      try {
        await TFSPApi.ready();
        await TFSPApi.login(email, password);
        TFSPApi.setEnabled(true);
        toast('API connected. Sync Now will push to PostgreSQL.', 'success');
        drawPage();
      } catch (err) { TFSPApi.setEnabled(false); toast(`API connection failed: ${err.message}`, 'danger', 7000); }
    });
    document.getElementById('sync-api-disconnect')?.addEventListener('click', async () => {
      try { if (TFSPApi.enabled()) await TFSPApi.logout(); } catch (_) {}
      TFSPApi.setEnabled(false); toast('API disconnected; offline mode restored.', 'info'); drawPage();
    });
  }

  async function triggerSync() {
    if (_syncing) return;
    _syncing = true;
    const btn = document.getElementById('sync-btn');
    if (btn) btn.disabled = true;

    const prog = document.getElementById('sync-progress');
    if (prog) prog.classList.remove('hidden');

    const total = stats().pending;
    let done = 0;

    let result;
    try {
      result = await syncNow(({ action }) => {
        done++;
        if (!onSyncPage()) return;
        const pct = Math.round((done / total) * 100);
        const bar  = document.getElementById('sync-progress-bar');
        const txt  = document.getElementById('sync-progress-text');
        const body = document.getElementById('sync-queue-body');
        if (bar) bar.style.width = `${pct}%`;
        if (txt) txt.textContent = `Processing ${action.type} ${action.operation}… (${done}/${total})`;
        if (body) body.innerHTML = queueRowsHtml();
      });
    } finally {
      _syncing = false;
    }

    toast(`Sync complete: ${result.processed} processed, ${result.failed} failed`, result.failed ? 'warning' : 'success');
    if (onSyncPage()) drawPage();
  }

  function retryFailedAction() {
    const n = retryFailed();
    toast(`${n} action(s) re-queued`, 'info');
    drawPage();
  }

  function clearDoneAction() {
    const n = clearDone();
    toast(`${n} completed action(s) cleared`, 'success');
    drawPage();
  }

  return { render, triggerSync, retryFailed: retryFailedAction, clearDone: clearDoneAction, enqueue, pullFromServer };
})();
