/**
 * datatools.js — Data & Backup module (v3)
 *
 * Admin tooling for the local datastore:
 *  - Storage overview (per-table record counts and sizes)
 *  - IndexedDB snapshots: create / restore / download / delete (10 retained, 1 auto/day)
 *  - Recycle bin: restore or permanently purge deleted records
 *  - Session undo history (Ctrl+Z also works globally)
 *  - Full JSON export / import and per-table CSV export
 */
const ViewDataTools = (() => {

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c =>
      ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  }

  function fmtBytes(n) {
    if (n > 1024 * 1024) return (n / 1024 / 1024).toFixed(2) + ' MB';
    if (n > 1024) return (n / 1024).toFixed(1) + ' KB';
    return n + ' B';
  }

  /* A human label for a record in the recycle bin. */
  function recordLabel(rec) {
    if (!rec) return '—';
    return rec.title || rec.name || rec.serialNumber || rec.tagNumber || rec.code
        || rec.docCode || rec.email || rec.description || rec.id || '—';
  }

  /* ── Main render ────────────────────────────────────────────────────── */
  function render() {
    setBreadcrumb([{ label: 'Administration' }, { label: 'Data & Backup' }]);
    const stats = DB.stats();
    const bin = DB.binAll();
    const topTables = stats.tables.filter(t => t.count > 0).slice(0, 8);
    const maxBytes = Math.max(1, ...topTables.map(t => t.bytes));

    renderMain(`
      <div class="page-header">
        <div>
          <h2>Data &amp; Backup</h2>
          <p class="page-sub">Local datastore health, snapshots, recovery and export tools</p>
        </div>
        <div style="display:flex;gap:.5rem">
          <button class="btn btn-secondary" data-csp-onclick="ViewDataTools.exportJSON()">Export JSON</button>
          <button class="btn btn-primary" data-csp-onclick="ViewDataTools.createSnapshot()">Create Snapshot</button>
        </div>
      </div>

      <div class="grid-2" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:1rem;align-items:start">

        <!-- Storage overview -->
        <div class="card" style="padding:1rem">
          <h3 style="margin:0 0 .25rem">Storage Overview</h3>
          <p class="page-sub" style="margin:0 0 .75rem">
            ${stats.totalRecords.toLocaleString()} records ·
            ${fmtBytes(stats.totalBytes)} in localStorage ·
            ${stats.tables.length} tables
          </p>
          ${topTables.map(t => `
            <div style="display:flex;align-items:center;gap:.5rem;margin:.3rem 0">
              <span style="flex:0 0 150px;font-size:.78rem;color:var(--gray-600);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.table)}</span>
              <div style="flex:1;background:var(--gray-100);border-radius:4px;height:8px;overflow:hidden">
                <div style="width:${Math.max(2, Math.round(t.bytes / maxBytes * 100))}%;height:100%;background:var(--brand-600,#4f46e5)"></div>
              </div>
              <span style="flex:0 0 110px;text-align:right;font-size:.72rem;color:var(--gray-500)">${t.count} · ${fmtBytes(t.bytes)}</span>
            </div>`).join('')}
          <div style="margin-top:.75rem;display:flex;gap:.5rem;flex-wrap:wrap">
            <select id="dt-csv-table" class="form-select" style="max-width:220px">
              ${stats.tables.filter(t => t.count > 0).map(t => `<option value="${esc(t.table)}">${esc(t.table)} (${t.count})</option>`).join('')}
            </select>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="ViewDataTools.exportCSV()">Export table as CSV</button>
          </div>
        </div>

        <!-- Undo -->
        <div class="card" style="padding:1rem">
          <h3 style="margin:0 0 .25rem">Session Undo</h3>
          <p class="page-sub" style="margin:0 0 .75rem">
            ${DB.undoCount()} reversible change${DB.undoCount() === 1 ? '' : 's'} recorded this session.
            Press <kbd>Ctrl</kbd>+<kbd>Z</kbd> anywhere to undo the most recent one.
          </p>
          <button class="btn btn-secondary" ${DB.undoCount() ? '' : 'disabled'} data-csp-onclick="ViewDataTools.undoLast()">Undo last change</button>
        </div>

        <!-- Snapshots -->
        <div class="card" style="padding:1rem;grid-column:1/-1">
          <h3 style="margin:0 0 .25rem">Snapshots</h3>
          <p class="page-sub" style="margin:0 0 .75rem">
            Point-in-time copies of the entire database, stored in IndexedDB.
            One automatic snapshot per day; the newest ${Backup.MAX_SNAPSHOTS} are retained.
          </p>
          <div id="dt-snapshots"><em style="color:var(--gray-500)">Loading snapshots…</em></div>
        </div>

        <!-- Recycle bin -->
        <div class="card" style="padding:1rem;grid-column:1/-1">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <h3 style="margin:0">Recycle Bin <span style="font-weight:400;color:var(--gray-500);font-size:.85rem">(${bin.length})</span></h3>
            ${bin.length ? `<button class="btn btn-danger btn-sm" data-csp-onclick="ViewDataTools.emptyBin()">Empty bin</button>` : ''}
          </div>
          <p class="page-sub" style="margin:.25rem 0 .75rem">Deleted records are kept here (most recent 300) and can be restored.</p>
          ${bin.length ? `
          <div class="table-wrap"><table>
            <thead><tr><th>Record</th><th>Table</th><th>Deleted</th><th style="width:160px"></th></tr></thead>
            <tbody>
              ${bin.slice(0, 50).map(b => `
                <tr>
                  <td>${esc(recordLabel(b.record))}</td>
                  <td><code>${esc(b.table)}</code></td>
                  <td>${Fmt.relative(b.deletedAt)}</td>
                  <td style="text-align:right">
                    <button class="btn btn-secondary btn-sm" data-csp-onclick="ViewDataTools.restoreBin('${b.id}')">Restore</button>
                    <button class="btn btn-danger btn-sm" data-csp-onclick="ViewDataTools.purgeBin('${b.id}')">Purge</button>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table></div>
          ${bin.length > 50 ? `<p class="page-sub" style="margin-top:.5rem">Showing newest 50 of ${bin.length}.</p>` : ''}`
          : `<em style="color:var(--gray-500)">Bin is empty.</em>`}
        </div>

        <!-- Import -->
        <div class="card" style="padding:1rem;grid-column:1/-1">
          <h3 style="margin:0 0 .25rem">Import Database</h3>
          <p class="page-sub" style="margin:0 0 .75rem">
            Replace the entire local database with a previously exported JSON file.
            A safety snapshot is taken automatically before the import is applied.
          </p>
          <input type="file" id="dt-import-file" accept=".json,application/json" style="font-size:.8rem" />
          <button class="btn btn-danger" style="margin-left:.5rem" data-csp-onclick="ViewDataTools.importJSON()">Import &amp; replace</button>
        </div>
      </div>
    `);

    loadSnapshots();
  }

  /* ── Snapshots ──────────────────────────────────────────────────────── */
  async function loadSnapshots() {
    const el = document.getElementById('dt-snapshots');
    if (!el) return;
    try {
      const list = await Backup.list();
      if (!list.length) { el.innerHTML = '<em style="color:var(--gray-500)">No snapshots yet.</em>'; return; }
      el.innerHTML = `
        <div class="table-wrap"><table>
          <thead><tr><th>Label</th><th>Taken</th><th>Records</th><th>Size</th><th style="width:230px"></th></tr></thead>
          <tbody>
            ${list.map(s => `
              <tr>
                <td>${esc(s.label)} ${s.auto ? '<span class="badge" style="font-size:.65rem">auto</span>' : ''}</td>
                <td title="${esc(s.at)}">${Fmt.relative(s.at)}</td>
                <td>${(s.records || 0).toLocaleString()}</td>
                <td>${fmtBytes(s.bytes || 0)}</td>
                <td style="text-align:right">
                  <button class="btn btn-secondary btn-sm" data-csp-onclick="ViewDataTools.downloadSnapshot('${s.id}')">Download</button>
                  <button class="btn btn-secondary btn-sm" data-csp-onclick="ViewDataTools.restoreSnapshot('${s.id}')">Restore</button>
                  <button class="btn btn-danger btn-sm" data-csp-onclick="ViewDataTools.deleteSnapshot('${s.id}')">Delete</button>
                </td>
              </tr>`).join('')}
          </tbody>
        </table></div>`;
    } catch (e) {
      el.innerHTML = '<em style="color:var(--gray-500)">Snapshots unavailable (IndexedDB blocked in this browser).</em>';
    }
  }

  async function createSnapshot() {
    try {
      const s = await Backup.snapshot('Manual snapshot');
      toast(`Snapshot created (${fmtBytes(s.bytes)})`, 'success');
      loadSnapshots();
    } catch (e) { toast('Snapshot failed: ' + e.message, 'danger'); }
  }

  function restoreSnapshot(id) {
    Modal.confirmDanger(
      'Restore snapshot?',
      'The current database will be replaced by this snapshot and the app will reload. Changes made after the snapshot was taken will be lost.',
      async () => {
        try { await Backup.restore(id); }
        catch (e) { toast('Restore failed: ' + e.message, 'danger'); }
      });
  }

  function deleteSnapshot(id) {
    Modal.confirmDanger('Delete this backup?',
      'The snapshot is removed permanently. If it is the only copy of a working dataset, it cannot be recovered.',
      async () => {
        await Backup.remove(id);
        toast('Snapshot deleted', 'success');
        loadSnapshots();
      });
  }

  async function downloadSnapshot(id) {
    const rec = await Backup.get(id);
    if (!rec) { toast('Snapshot not found', 'danger'); return; }
    ExportUtils.json(JSON.parse(rec.data), `tfsp-snapshot-${rec.at.slice(0, 10)}.json`);
  }

  /* ── Undo ───────────────────────────────────────────────────────────── */
  function undoLast() {
    const msg = DB.undoLast();
    if (msg) { toast(msg, 'success'); Router.dispatch(); }
    else toast('Nothing to undo', 'warning');
  }

  /* ── Recycle bin ────────────────────────────────────────────────────── */
  function restoreBin(id) {
    if (DB.binRestore(id)) { toast('Record restored', 'success'); render(); }
    else toast('Restore failed', 'danger');
  }

  function purgeBin(id) {
    // Purge sits directly beside Restore in the same cell; a one-pixel miss
    // used to destroy a recovered record with no confirmation at all.
    Modal.confirmDanger('Permanently delete this record?',
      'This removes the record from the recycle bin for good. It cannot be restored afterwards.',
      () => {
        DB.binPurge(id);
        toast('Record permanently deleted', 'success');
        render();
      });
  }

  function emptyBin() {
    Modal.confirmDanger('Empty recycle bin?',
      'All records in the bin will be permanently deleted. This cannot be undone.',
      () => { DB.binPurge(); toast('Recycle bin emptied', 'success'); render(); });
  }

  /* ── Export / import ────────────────────────────────────────────────── */
  function exportJSON() {
    ExportUtils.json(DB._getRaw(), `tfsp-export-${new Date().toISOString().slice(0, 10)}.json`);
    toast('Database exported', 'success');
  }

  function exportCSV() {
    const table = document.getElementById('dt-csv-table')?.value;
    if (!table) return;
    const rows = DB.all(table);
    if (!rows.length) { toast('Table is empty', 'warning'); return; }
    const headers = [...new Set(rows.flatMap(r => Object.keys(r)))];
    const flat = rows.map(r => Object.fromEntries(headers.map(h => {
      const v = r[h];
      return [h, (v !== null && typeof v === 'object') ? JSON.stringify(v) : v];
    })));
    ExportUtils.csv(flat, headers, `tfsp-${table}-${new Date().toISOString().slice(0, 10)}.csv`);
  }

  function importJSON() {
    const file = document.getElementById('dt-import-file')?.files?.[0];
    if (!file) { toast('Choose a JSON file first', 'warning'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      let data;
      try { data = JSON.parse(reader.result); } catch (e) { toast('Invalid JSON file', 'danger'); return; }
      if (!data || typeof data !== 'object' || !Array.isArray(data.users)) {
        toast('File does not look like a Transformer FSP export (missing users table)', 'danger');
        return;
      }
      Modal.confirmDanger('Replace entire database?',
        'The current database will be replaced by the imported file and the app will reload. A safety snapshot of the current data is taken first.',
        async () => {
          try { await Backup.snapshot('Pre-import safety snapshot'); } catch (e) {}
          try {
            await DB._setRaw(data);   // v4: wait for backend commit before reload
            location.reload();
          } catch (err) {
            toast('Import failed: ' + err.message, 'danger');
          }
        });
    };
    reader.readAsText(file);
  }

  /* ── Global Ctrl+Z undo hotkey ──────────────────────────────────────── */
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (typeof Auth === 'undefined' || !Auth.isAuthenticated()) return;
    if (!DB.undoCount()) return;
    e.preventDefault();
    undoLast();
  });

  return {
    render,
    createSnapshot, restoreSnapshot, deleteSnapshot, downloadSnapshot,
    undoLast, restoreBin, purgeBin, emptyBin,
    exportJSON, exportCSV, importJSON,
  };
})();
