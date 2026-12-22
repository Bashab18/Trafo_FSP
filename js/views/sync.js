/**
 * sync.js — Offline action queue viewer + manual sync trigger
 * The action queue stores mutations made offline; sync pushes them to the server.
 * In this HTML-only version, sync is simulated (marks PENDING → DONE).
 */

const ViewSync = (() => {

  const STATUS_COLOR = { PENDING: 'badge-warning', DONE: 'badge-success', FAILED: 'badge-danger', PROCESSING: 'badge-info' };

  let _syncing = false;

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
    if (typeof v === 'string') return v.startsWith('data:') || v.length > 2000 ? '[omitted]' : v;
    if (!v || typeof v !== 'object' || (depth || 0) > 4) return v;
    if (Array.isArray(v)) return v.map(x => slimPayload(x, (depth || 0) + 1));
    const out = {};
    Object.keys(v).forEach(k => { if (k !== 'passwordHash') out[k] = slimPayload(v[k], (depth || 0) + 1); });
    return out;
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
    return DB.insert('actionQueue', {
      type:            entityType,
      operation,
      payload: slimPayload(payload),
      status:          'PENDING',
      retryCount:      0,
      clientTimestamp: new Date().toISOString(),
      errorMessage:    null,
    });
  }

  /* ── Sync pass: real server when enabled, deterministic local fallback otherwise ── */
  async function syncNow(onProgress) {
    const pending = DB.filter('actionQueue', a => a.status === 'PENDING');
    if (pending.length === 0) return { processed: 0, failed: 0 };

    if (typeof TFSPApi !== 'undefined' && TFSPApi.enabled()) {
      pending.forEach(a => DB.update('actionQueue', a.id, { status: 'PROCESSING' }));
      try {
        const result = await TFSPApi.push(pending.map(a => ({
          operation_id: a.id, device_id: localStorage.getItem('tfsp_device_id') || 'browser',
          entity_type: a.type, entity_id: a.payload?.id || a.payload?.entityId || a.id,
          kind: a.operation === 'delete' ? 'delete' : a.operation === 'create' ? 'create' : 'update',
          base_version: a.payload?.version ?? null, data: a.payload || {},
        })));
        let processed = 0, failed = 0;
        (result.results || []).forEach((r, i) => {
          const a = pending[i];
          if (r.status === 'accepted') { DB.update('actionQueue', a.id, { status: 'DONE', errorMessage: null }); processed++; }
          else { DB.update('actionQueue', a.id, { status: r.status === 'conflict' ? 'FAILED' : 'FAILED', retryCount: (a.retryCount || 0) + 1, errorMessage: r.error?.code || r.status }); failed++; }
          onProgress?.({ action: a, processed, total: pending.length });
        });
        setLastSync(new Date().toISOString()); pruneQueue();
        return { processed, failed };
      } catch (e) {
        pending.forEach(a => DB.update('actionQueue', a.id, { status: 'FAILED', retryCount: (a.retryCount || 0) + 1, errorMessage: e.message }));
        return { processed: 0, failed: pending.length };
      }
    }

    let processed = 0, failed = 0;

    for (const action of pending) {
      DB.update('actionQueue', action.id, { status: 'PROCESSING' });
      onProgress?.({ action, processed, total: pending.length });

      // Simulate network latency + 90% success rate
      await new Promise(r => setTimeout(r, 150 + Math.random() * 200));

      if (Math.random() > 0.1) {
        DB.update('actionQueue', action.id, { status: 'DONE' });
        processed++;
      } else {
        DB.update('actionQueue', action.id, {
          status: 'FAILED',
          retryCount: (action.retryCount || 0) + 1,
          errorMessage: 'Simulated network timeout',
        });
        failed++;
      }
    }

    setLastSync(new Date().toISOString());
    pruneQueue();
    return { processed, failed };
  }

  /* ── Retry failed actions ────────────────────────────────────────── */
  function retryFailed() {
    const failed = DB.filter('actionQueue', a => a.status === 'FAILED');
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
            <td><span class="badge badge-outline">${a.type}</span></td>
            <td>${a.operation}</td>
            <td><span class="badge ${STATUS_COLOR[a.status] || 'badge-outline'}">${a.status}</span></td>
            <td class="text-muted" style="font-size:.75rem">${a.retryCount > 0 ? `Retried ${a.retryCount}×` : '—'}</td>
            <td class="text-muted" style="font-size:.75rem">${new Date(a.clientTimestamp).toLocaleString('en-IN', {dateStyle:'short',timeStyle:'short'})}</td>
          </tr>
          ${a.errorMessage ? `<tr><td colspan="5" style="padding:.25rem 1rem .5rem; font-size:.75rem; color:var(--color-danger)">${a.errorMessage}</td></tr>` : ''}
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

  return { render, triggerSync, retryFailed: retryFailedAction, clearDone: clearDoneAction, enqueue };
})();
