/**
 * sync.js — Offline action queue viewer + manual sync trigger
 * The action queue stores mutations made offline; sync pushes them to the server.
 * Offline mode remains local; connected mode pushes the outbox to the FastAPI service.
 */

const ViewSync = globalThis.ViewSync = (() => {
  function refreshSyncBadge() {
    if (typeof _updateSyncBadge === 'function') _updateSyncBadge();
  }

  const STATUS_COLOR = { PENDING: 'badge-warning', DONE: 'badge-success', FAILED: 'badge-danger', PROCESSING: 'badge-info' };

  let _syncing = false;

  function onSyncPage() { return /^#\/?sync\/?$/.test(location.hash); }

  const MAX_QUEUE = 500;
  function operationKind(operation) {
    return ({ INSERT: 'create', CREATE: 'create', UPDATE: 'update', DELETE: 'delete' })[String(operation).toUpperCase()] || null;
  }

  function operationData(action) {
    const data = { ...(action.payload || {}) };
    delete data.serverVersion;
    if (action.type === 'projects' && data.title != null && data.name == null) data.name = data.title;
    if (action.type === 'transformers' && data.tagNumber != null && data.tag == null) data.tag = data.tagNumber;
    return data;
  }
  function baseVersion(action) {
    const payload = action.payload || {};
    if (Number.isInteger(payload.serverVersion) && payload.serverVersion > 0) return payload.serverVersion;
    if (action.type !== 'documents' && Number.isInteger(payload.version) && payload.version > 0) return payload.version;
    return null;
  }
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
    const queued = DB.insert('actionQueue', {
      type:            entityType,
      operation,
      payload: slimPayload(source),
      status:          hasEmbeddedFile(source) ? 'FAILED' : 'PENDING',
      retryCount:      0,
      clientTimestamp: new Date().toISOString(),
      errorMessage:    hasEmbeddedFile(source) ? 'FILE_UPLOAD_REQUIRED' : null,
    });
    refreshSyncBadge();
    return queued;
  }

  async function pullFromServer() {
    if (typeof TFSPApi === 'undefined' || !TFSPApi.enabled()) return 0;
    let cursor = 0, count = 0, hasMore;
    do {
      const page = await TFSPApi.pull(cursor);
      for (const item of page.items || []) {
        const table = RecordRegistryReverse[item.entity_type];
        const row = item.data || {};
        if (!table) throw new Error(`Unsupported server entity type: ${item.entity_type}`);
        if (item.kind === 'delete') {
          const localActions = DB.filter('actionQueue', a => a.type === table
            && (a.payload?.id === item.entity_id || a.payload?.entityId === item.entity_id)
            && a.status !== 'DONE');
          if (localActions.length) {
            localActions.forEach(a => DB.update('actionQueue', a.id, {
              status: 'FAILED', errorMessage: 'SERVER_DELETED_CONFLICT', serverRejected: true,
            }));
            refreshSyncBadge();
            continue;
          }
          DB._applyServerDelete(table, item.entity_id, item.version);
          count++;
          continue;
        }
        if (DB.filter('actionQueue', a => a.type === table && a.payload?.id === item.entity_id && a.status !== 'DONE').length) continue;
        const record = table === 'projects'
          ? { ...row.payload, id: item.entity_id, name: row.name, status: row.status }
          : table === 'transformers'
            ? { ...row.payload, id: item.entity_id, tagNumber: row.tag, projectId: row.project_id, status: row.status }
            : { ...(row.payload || {}), id: item.entity_id, status: row.status, projectId: row.project_id, transformerId: row.transformer_id };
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
      refreshSyncBadge();
      try {
        const sendable = pending.filter(a => RecordRegistry[a.type] && operationKind(a.operation));
        const unsupported = pending.filter(a => !RecordRegistry[a.type] || !operationKind(a.operation));
        unsupported.forEach(a => DB.update('actionQueue', a.id, { status: 'FAILED', errorMessage: RecordRegistry[a.type] ? 'UNKNOWN_OPERATION' : 'SERVER_TYPE_UNSUPPORTED' }));
        refreshSyncBadge();
        if (!sendable.length) return { processed: 0, failed: unsupported.length };
        const result = await TFSPApi.push(sendable.map(a => ({
          operation_id: a.operationId || a.id, device_id: localStorage.getItem('tfsp_device_id') || 'browser',
          entity_type: RecordRegistry[a.type], entity_id: a.payload?.id || a.payload?.entityId || a.id,
          kind: operationKind(a.operation),
          base_version: baseVersion(a), data: operationData(a),
        })));
        let processed = 0, failed = unsupported.length;
        const responses = new Map((result.results || []).map(r => [r.operation_id, r]));
        sendable.forEach(a => {
          const r = responses.get(a.operationId || a.id);
          if (r?.status === 'accepted') { DB.update('actionQueue', a.id, { status: 'DONE', errorMessage: null }); processed++; }
          else { DB.update('actionQueue', a.id, { status: 'FAILED', retryCount: (a.retryCount || 0) + 1,
            errorMessage: r?.error?.code || r?.status || 'NO_SERVER_ACK',
            serverRejected: r?.status === 'rejected' || r?.status === 'conflict' }); failed++; }
          refreshSyncBadge();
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
        refreshSyncBadge();
        return { processed: 0, failed: pending.length };
      }
    }

    pending.forEach(a => DB.update('actionQueue', a.id, { status: 'FAILED', errorMessage: 'Server sync unavailable' }));
    refreshSyncBadge();
    return { processed: 0, failed: pending.length };
  }

  /* ── Retry failed actions ────────────────────────────────────────── */
  function retryFailed() {
    const failed = DB.filter('actionQueue', a => a.status === 'FAILED'
      && !['FILE_UPLOAD_REQUIRED', 'SERVER_DELETED_CONFLICT'].includes(a.errorMessage));
    failed.forEach(a => {
      // A definite rejection is cached by the server. A new attempt needs a
      // fresh id, while an ambiguous network failure must retain its id.
      const legacyRejection = a.serverRejected === undefined &&
        ['UNKNOWN_ENTITY', 'FORBIDDEN', 'OUT_OF_SCOPE', 'ALREADY_EXISTS', 'conflict'].includes(a.errorMessage);
      DB.update('actionQueue', a.id, { status: 'PENDING', errorMessage: null, serverRejected: false,
        ...((a.serverRejected || legacyRejection) ? { operationId: uid() } : {}) });
    });
    refreshSyncBadge();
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
      ? `<tr><td colspan="5" class="text-center text-muted csp-style-42aa6d9c6f">No queued actions</td></tr>`
      : queue.map(a => `
          <tr>
            <td><span class="badge badge-outline">${esc(a.type)}</span></td>
            <td>${esc(a.operation)}</td>
            <td><span class="badge ${STATUS_COLOR[a.status] || 'badge-outline'}">${a.status}</span></td>
            <td class="text-muted csp-style-0da13144de">${a.retryCount > 0 ? `Retried ${a.retryCount}×` : '—'}</td>
            <td class="text-muted csp-style-0da13144de">${new Date(a.clientTimestamp).toLocaleString('en-IN', {dateStyle:'short',timeStyle:'short'})}</td>
          </tr>
          ${a.errorMessage ? `<tr><td class="csp-style-b39f22065a" colspan="5">${esc(a.errorMessage)}</td></tr>` : ''}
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
        <div class="csp-style-dd5596e165">
          ${s.failed > 0 ? `<button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`ViewSync.retryFailed()`}">🔄 Retry Failed (${s.failed})</button>` : ''}
          ${s.done > 0   ? `<button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`ViewSync.clearDone()`}">🗑 Clear Done (${s.done})</button>` : ''}
          <button class="btn btn-primary" id="sync-btn" data-csp-onclick="${sealDelegatedAction`ViewSync.triggerSync()`}" ${(_syncing || s.pending === 0) ? 'disabled' : ''}>
            ↑ Sync Now ${s.pending > 0 ? `(${s.pending})` : ''}
          </button>
        </div>
      </div>

      <div class="card csp-style-363cdaa22c">
        <h3 class="csp-style-d462248a40">Server synchronization</h3>
        <p class="text-muted">Synchronization uses your current FSP sign-in. Sign out and sign in again if your session has expired.</p>
        <div id="sync-api-status" class="text-muted csp-style-b310ca1dcf" role="status"></div>
      </div>

      <div class="stats-row csp-style-363cdaa22c">
        <div class="stat-card"><div class="stat-value">${s.total}</div><div class="stat-label">Total</div></div>
        <div class="stat-card"><div class="stat-value text-warning">${s.pending}</div><div class="stat-label">Pending</div></div>
        <div class="stat-card"><div class="stat-value">${s.processing}</div><div class="stat-label">Processing</div></div>
        <div class="stat-card"><div class="stat-value text-success">${s.done}</div><div class="stat-label">Synced</div></div>
        <div class="stat-card"><div class="stat-value text-danger">${s.failed}</div><div class="stat-label">Failed</div></div>
      </div>

      <div class="card csp-style-811b697b85">
        <table class="data-table">
          <thead>
            <tr>
              <th>Entity</th><th>Operation</th><th>Status</th><th>Retries</th><th>Timestamp</th>
            </tr>
          </thead>
          <tbody id="sync-queue-body">${rows}</tbody>
        </table>
      </div>

      <div id="sync-progress" class="hidden csp-style-2239d6d55d">
        <div class="progress-bar-wrap">
          <div id="sync-progress-bar" class="progress-bar csp-style-d2fba0f353"></div>
        </div>
        <div id="sync-progress-text" class="text-muted csp-style-d665b6a0c6"></div>
      </div>
    `);
    const status = document.getElementById('sync-api-status');
    if (status) status.textContent = TFSPApi.enabled() ? `Connected mode enabled: ${TFSPApi.url()}` : 'Offline mode: queued changes stay in this browser.';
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

  async function retryFailedAction() {
    const n = retryFailed();
    toast(`${n} action(s) re-queued`, 'info');
    drawPage();
    if (n) await triggerSync();
  }

  function clearDoneAction() {
    const n = clearDone();
    toast(`${n} completed action(s) cleared`, 'success');
    drawPage();
  }

  return { render, triggerSync, retryFailed: retryFailedAction, clearDone: clearDoneAction, enqueue, pullFromServer, syncNow };
})();
