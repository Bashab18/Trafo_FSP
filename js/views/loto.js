/**
 * loto.js — Lockout-Tagout (LOTO) record management
 * LOTO records track equipment isolation points for safe working.
 */

const ViewLOTO = (() => {

  const LOCKOUT_TYPES = ['ELECTRICAL', 'MECHANICAL', 'PNEUMATIC', 'HYDRAULIC', 'THERMAL', 'GRAVITY'];

  /* ── Domain helpers ───────────────────────────────────────────────── */
  function allRecords()  { return DB.all('lotoRecords').sort((a,b) => b.createdAt.localeCompare(a.createdAt)); }
  function byPermit(pid) { return DB.filter('lotoRecords', r => r.permitId === pid); }

  /* ── Main render ──────────────────────────────────────────────────── */
  function render(permitId) {
    if (permitId) { renderForPermit(permitId); return; }

    setBreadcrumb([{ label: 'Safety', href: '/ptw' }, { label: 'LOTO Records' }]);

    const records  = allRecords();
    const permits  = PermitsToWork.all();
    const active   = records.filter(r => !r.removedAt);
    const removed  = records.filter(r => r.removedAt);

    const rows = records.length === 0
      ? `<tr><td colspan="6" class="text-center text-muted" style="padding:2rem">No LOTO records. Records are created from Permit to Work pages.</td></tr>`
      : records.map(r => {
          const permit = PermitsToWork.find(r.permitId);
          const tagger = Users.find(r.taggedById);
          const remover= r.removedById ? Users.find(r.removedById) : null;
          return `<tr>
            <td>
              <div class="font-medium font-mono">${r.equipmentTag}</div>
              <div class="text-muted" style="font-size:.75rem">${permit?.ptwNumber ?? '—'}</div>
            </td>
            <td><span class="badge badge-gray">${r.lockoutType}</span></td>
            <td>${tagger?.fullName ?? '—'}</td>
            <td>${fmtDateTime(r.taggedAt)}</td>
            <td>${r.removedAt
              ? `<span class="badge badge-green">Removed ${fmtDate(r.removedAt)}</span>`
              : `<span class="badge badge-orange">Active</span>`}</td>
            <td>${!r.removedAt ? `<button class="btn btn-sm btn-outline" onclick="ViewLOTO.confirmRemove('${r.id}')">Remove Tag</button>` : '—'}</td>
          </tr>`;
        }).join('');

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">LOTO Records</h2>
          <p class="page-sub">Lockout-Tagout equipment isolation records</p>
        </div>
        <button class="btn btn-primary" onclick="ViewLOTO.openAddModal()">+ Add LOTO Record</button>
      </div>

      <div class="stats-row" style="margin-bottom:1rem">
        <div class="stat-card"><div class="stat-value">${records.length}</div><div class="stat-label">Total Records</div></div>
        <div class="stat-card"><div class="stat-value text-danger">${active.length}</div><div class="stat-label">Active Tags</div></div>
        <div class="stat-card"><div class="stat-value text-success">${removed.length}</div><div class="stat-label">Removed</div></div>
      </div>

      <div class="card" style="padding:0; overflow:hidden">
        <table class="data-table">
          <thead><tr><th>Equipment Tag</th><th>Lockout Type</th><th>Tagged By</th><th>Tagged At</th><th>Status</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `);
  }

  function renderForPermit(permitId) {
    const permit  = PermitsToWork.find(permitId);
    if (!permit) { render(); return; }

    setBreadcrumb([
      { label: 'PTW', href: '/ptw' },
      { label: permit.ptwNumber, href: `/ptw/${permit.workOrderId}` },
      { label: 'LOTO' },
    ]);

    const records = byPermit(permitId);
    const u = Auth.currentUser();

    const rows = records.length === 0
      ? `<tr><td colspan="5" class="text-center text-muted" style="padding:1.5rem">No LOTO records for this permit</td></tr>`
      : records.map(r => {
          const tagger = Users.find(r.taggedById);
          return `<tr>
            <td class="font-mono font-medium">${r.equipmentTag}</td>
            <td><span class="badge badge-gray">${r.lockoutType}</span></td>
            <td>${tagger?.fullName ?? '—'}</td>
            <td>${fmtDateTime(r.taggedAt)}</td>
            <td>${r.removedAt
              ? `<span class="badge badge-green">Removed</span>`
              : `<button class="btn btn-sm btn-outline text-danger" onclick="ViewLOTO.confirmRemove('${r.id}')">Remove Tag</button>`}</td>
          </tr>`;
        }).join('');

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">LOTO — ${permit.ptwNumber}</h2>
          <p class="page-sub">${records.length} isolation point(s)</p>
        </div>
        <button class="btn btn-primary" onclick="ViewLOTO.openAddModal('${permitId}')">+ Add Isolation Point</button>
      </div>
      <div class="card" style="padding:0; overflow:hidden">
        <table class="data-table">
          <thead><tr><th>Equipment Tag</th><th>Type</th><th>Tagged By</th><th>Tagged At</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `);
  }

  /* ── Add modal ────────────────────────────────────────────────────── */
  function openAddModal(permitId) {
    const permits = PermitsToWork.all().filter(p => p.status === 'ACTIVE' || p.status === 'ISSUED');
    const permitOptions = permits.map(p =>
      `<option value="${p.id}" ${p.id === permitId ? 'selected' : ''}>${p.ptwNumber} — ${p.description}</option>`
    ).join('');
    const typeOptions = LOCKOUT_TYPES.map(t => `<option value="${t}">${t}</option>`).join('');

    Modal.open('Add LOTO Record', `
      <div class="form-group">
        <label class="form-label">Permit to Work</label>
        <select id="loto-permit" class="form-control">${permitOptions || '<option disabled>No active permits</option>'}</select>
      </div>
      <div class="form-group">
        <label class="form-label">Equipment Tag</label>
        <input type="text" id="loto-tag" class="form-control" placeholder="e.g. CB-132-T1, DISC-11kV-BUS" />
      </div>
      <div class="form-group">
        <label class="form-label">Lockout Type</label>
        <select id="loto-type" class="form-control">${typeOptions}</select>
      </div>
      <div class="form-group">
        <label class="form-label">Notes</label>
        <textarea id="loto-notes" class="form-control" rows="2" placeholder="Isolation procedure details..."></textarea>
      </div>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem">
        <button class="btn btn-outline" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" onclick="ViewLOTO.createRecord()">Tag Equipment</button>
      </div>
    `, 'sm');
  }

  function createRecord() {
    const permitId   = document.getElementById('loto-permit')?.value;
    const tag        = document.getElementById('loto-tag')?.value?.trim();
    const type       = document.getElementById('loto-type')?.value;
    const notes      = document.getElementById('loto-notes')?.value?.trim();
    const u          = Auth.currentUser();

    if (!permitId || !tag || !type) { toast('Fill all required fields', 'error'); return; }

    DB.insert('lotoRecords', {
      permitId, equipmentTag: tag, lockoutType: type, notes: notes || null,
      taggedById: u.id, taggedAt: new Date().toISOString(),
      removedById: null, removedAt: null,
    });
    DB.audit(u.id, 'LOTORecord', permitId, 'CREATE', null, { equipmentTag: tag, lockoutType: type });

    toast(`LOTO tag applied: ${tag}`, 'success');
    Modal.close();
    render();
  }

  /* ── Remove tag ───────────────────────────────────────────────────── */
  function confirmRemove(recordId) {
    const r = DB.find('lotoRecords', recordId);
    if (!r) return;
    Modal.open('Remove LOTO Tag', `
      <div class="alert alert-warning" style="margin-bottom:1rem">
        <strong>⚠ Warning:</strong> Only remove this tag after verifying the equipment is safe to energize.
      </div>
      <p>Equipment: <strong class="font-mono">${r.equipmentTag}</strong></p>
      <p style="margin-top:.5rem">Type: <strong>${r.lockoutType}</strong></p>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1.25rem">
        <button class="btn btn-outline" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger" onclick="ViewLOTO.doRemove('${recordId}')">Confirm Remove</button>
      </div>
    `, 'sm');
  }

  function doRemove(recordId) {
    const u = Auth.currentUser();
    DB.update('lotoRecords', recordId, { removedById: u.id, removedAt: new Date().toISOString() });
    DB.audit(u.id, 'LOTORecord', recordId, 'UPDATE', { removedAt: null }, { removedAt: new Date().toISOString() });
    toast('LOTO tag removed', 'success');
    Modal.close();
    render();
  }

  return { render, renderForPermit, openAddModal, createRecord, confirmRemove, doRemove };
})();
