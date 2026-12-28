/**
 * views/calibration.js — Test Instrument Calibration Register
 * Tracks calibration validity for site instruments.
 */

const ViewCalibration = (() => {

  const INSTRUMENT_TYPES = [
    'MULTIMETER', 'MEGGER', 'TTR_METER', 'BDV_TESTER',
    'POWER_ANALYSER', 'THERMOMETER', 'CLAMP_METER', 'OSCILLOSCOPE', 'OTHER',
  ];

  /* ── Status helper ─────────────────────────────────────────────────── */
  function checkStatus(instrument) {
    if (instrument.status === 'OUT_OF_SERVICE') return 'OUT_OF_SERVICE';
    const today    = new Date();
    today.setHours(0, 0, 0, 0);
    const due      = new Date(instrument.calibrationDueDate);
    due.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((due - today) / (1000 * 60 * 60 * 24));
    if (diffDays < 0)  return 'OVERDUE';
    if (diffDays <= 30) return 'DUE_SOON';
    return 'VALID';
  }

  function statusBadge(instrument) {
    const s = checkStatus(instrument);
    const map = {
      VALID:           '<span class="badge badge-success">VALID</span>',
      DUE_SOON:        '<span class="badge badge-warning">DUE SOON</span>',
      OVERDUE:         '<span class="badge badge-danger">OVERDUE</span>',
      OUT_OF_SERVICE:  '<span class="badge badge-outline">OUT OF SERVICE</span>',
    };
    return map[s] || '<span class="badge badge-outline">' + s + '</span>';
  }

  function rowStyle(instrument) {
    const s = checkStatus(instrument);
    if (s === 'OVERDUE')  return 'style="background: rgba(239,68,68,0.05)"';
    if (s === 'DUE_SOON') return 'style="background: rgba(245,158,11,0.05)"';
    return '';
  }

  /* ── Data helpers ───────────────────────────────────────────────────── */
  function allInstruments() {
    return DB.all('instruments').sort((a, b) => (a.instrumentCode || '').localeCompare(b.instrumentCode || ''));
  }

  function nextCode() {
    const existing = DB.all('instruments');
    const nums = existing
      .map(i => parseInt((i.instrumentCode || '').replace('INST-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'INST-' + String(next).padStart(3, '0');
  }

  function fmtD(dateStr) {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  /* ── KPI summary bar ────────────────────────────────────────────────── */
  function renderKPIs(instruments) {
    const total    = instruments.length;
    const valid    = instruments.filter(i => checkStatus(i) === 'VALID').length;
    const dueSoon  = instruments.filter(i => checkStatus(i) === 'DUE_SOON').length;
    const overdue  = instruments.filter(i => checkStatus(i) === 'OVERDUE').length;
    const oos      = instruments.filter(i => checkStatus(i) === 'OUT_OF_SERVICE').length;

    return `
      <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:1rem; margin-bottom:1.5rem">
        <div class="card" style="padding:1rem; text-align:center">
          <div style="font-size:1.75rem; font-weight:700; color:var(--color-primary)">${total}</div>
          <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.2rem">Total Instruments</div>
        </div>
        <div class="card" style="padding:1rem; text-align:center">
          <div style="font-size:1.75rem; font-weight:700; color:var(--color-success)">${valid}</div>
          <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.2rem">Valid</div>
        </div>
        <div class="card" style="padding:1rem; text-align:center">
          <div style="font-size:1.75rem; font-weight:700; color:#f59e0b">${dueSoon}</div>
          <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.2rem">Due Soon</div>
        </div>
        <div class="card" style="padding:1rem; text-align:center">
          <div style="font-size:1.75rem; font-weight:700; color:var(--color-danger)">${overdue}</div>
          <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.2rem">Overdue</div>
        </div>
        <div class="card" style="padding:1rem; text-align:center">
          <div style="font-size:1.75rem; font-weight:700; color:var(--color-text-muted)">${oos}</div>
          <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.2rem">Out of Service</div>
        </div>
      </div>`;
  }

  /* ── Table rows ─────────────────────────────────────────────────────── */
  function renderRows(instruments) {
    if (instruments.length === 0) {
      return `<tr><td colspan="8"><div class="empty-state"><p>No instruments found. Add your first instrument to get started.</p></div></td></tr>`;
    }
    return instruments.map(inst => {
      const canDelete = Auth.can(['ADMIN', 'SERVICE_MANAGER']);
      return `
        <tr ${rowStyle(inst)}>
          <td><span class="font-mono" style="font-size:.82rem">${inst.instrumentCode}</span></td>
          <td style="font-weight:500">${inst.name}</td>
          <td><span class="badge badge-outline" style="font-size:.75rem">${(inst.instrumentType || '').replace(/_/g, ' ')}</span></td>
          <td style="font-size:.85rem; color:var(--color-text-muted)">${inst.serialNumber || '—'}</td>
          <td style="font-size:.85rem">${fmtD(inst.lastCalibratedAt)}</td>
          <td style="font-size:.85rem">${fmtD(inst.calibrationDueDate)}</td>
          <td>${statusBadge(inst)}</td>
          <td>
            <div style="display:flex; gap:.4rem; flex-wrap:wrap">
              <button class="btn btn-sm btn-outline" data-csp-onclick="ViewCalibration.openEditModal('${inst.id}')">Edit</button>
              ${canDelete ? `<button class="btn btn-sm btn-danger" data-csp-onclick="ViewCalibration.deleteInstrument('${inst.id}')">Delete</button>` : ''}
            </div>
          </td>
        </tr>`;
    }).join('');
  }

  /* ── Main render ────────────────────────────────────────────────────── */
  function render() {
    setBreadcrumb([{ label: 'Calibration Register' }]);
    const instruments = allInstruments();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Calibration Register</div>
          <div class="page-sub">Test instrument calibration validity tracking</div>
        </div>
        <div>
          <button class="btn btn-primary" data-csp-onclick="ViewCalibration.openAddModal()">+ Add Instrument</button>
        </div>
      </div>

      ${renderKPIs(instruments)}

      <div class="card" style="padding:0; overflow-x:auto">
        <table class="data-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Type</th>
              <th>Serial</th>
              <th>Last Cal.</th>
              <th>Due Date</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>${renderRows(instruments)}</tbody>
        </table>
      </div>
    `);
  }

  /* ── Shared form HTML ───────────────────────────────────────────────── */
  function buildForm(inst) {
    const isEdit = !!inst;
    const v = k => (isEdit && inst[k] != null) ? inst[k] : '';
    const typeOptions = INSTRUMENT_TYPES.map(t =>
      `<option value="${t}" ${v('instrumentType') === t ? 'selected' : ''}>${t.replace(/_/g, ' ')}</option>`
    ).join('');
    const isOOS = isEdit && inst.status === 'OUT_OF_SERVICE';

    return `
      <form id="cal-form">
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="cal-name" class="form-label">Name *</label>
            <input id="cal-name" class="form-control" type="text" placeholder="e.g. Digital Multimeter #1" value="${v('name')}" required>
          </div>
          <div class="form-group">
            <label for="cal-make" class="form-label">Make / Brand</label>
            <input id="cal-make" class="form-control" type="text" placeholder="e.g. Fluke" value="${v('make')}">
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="cal-model" class="form-label">Model</label>
            <input id="cal-model" class="form-control" type="text" placeholder="e.g. 87V" value="${v('model')}">
          </div>
          <div class="form-group">
            <label for="cal-serial" class="form-label">Serial Number</label>
            <input id="cal-serial" class="form-control" type="text" placeholder="Manufacturer serial no." value="${v('serialNumber')}">
          </div>
        </div>
        <div class="form-group">
          <label for="cal-type" class="form-label">Instrument Type *</label>
          <select id="cal-type" class="form-control" required>
            <option value="">Select type</option>
            ${typeOptions}
          </select>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="cal-last" class="form-label">Last Calibrated</label>
            <input id="cal-last" class="form-control" type="date" value="${v('lastCalibratedAt') ? v('lastCalibratedAt').slice(0, 10) : ''}">
          </div>
          <div class="form-group">
            <label for="cal-due" class="form-label">Calibration Due Date *</label>
            <input id="cal-due" class="form-control" type="date" value="${v('calibrationDueDate') ? v('calibrationDueDate').slice(0, 10) : ''}" required>
          </div>
        </div>
        <div class="form-group">
          <label for="cal-cert" class="form-label">Certificate Reference</label>
          <input id="cal-cert" class="form-control" type="text" placeholder="e.g. CAL-2024-00231" value="${v('calibrationCertRef')}">
        </div>
        <div class="form-group">
          <label class="form-label">
            <input type="checkbox" id="cal-oos" ${isOOS ? 'checked' : ''} style="margin-right:.4rem">
            Mark as Out of Service
          </label>
        </div>
        <div class="form-group">
          <label for="cal-notes" class="form-label">Notes</label>
          <textarea id="cal-notes" class="form-control" rows="3" placeholder="Additional notes…">${v('notes')}</textarea>
        </div>
        <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Add Instrument'}</button>
        </div>
      </form>`;
  }

  /* ── Add modal ──────────────────────────────────────────────────────── */
  function openAddModal() {
    Modal.open('Add Instrument', buildForm(null), 'lg');
    document.getElementById('cal-form').addEventListener('submit', e => {
      e.preventDefault();
      createInstrument();
    });
  }

  function createInstrument() {
    const name     = document.getElementById('cal-name')?.value?.trim();
    const make     = document.getElementById('cal-make')?.value?.trim();
    const model    = document.getElementById('cal-model')?.value?.trim();
    const serial   = document.getElementById('cal-serial')?.value?.trim();
    const type     = document.getElementById('cal-type')?.value;
    const lastCal  = document.getElementById('cal-last')?.value;
    const dueDate  = document.getElementById('cal-due')?.value;
    const certRef  = document.getElementById('cal-cert')?.value?.trim();
    const oos      = document.getElementById('cal-oos')?.checked;
    const notes    = document.getElementById('cal-notes')?.value?.trim();

    if (!name || !type || !dueDate) { toast('Fill all required fields', 'error'); return; }
    if (lastCal && dueDate < lastCal) { toast('Due date cannot be before last calibrated date', 'error'); return; }

    const u    = Auth.currentUser();
    const now  = new Date().toISOString();
    const data = {
      instrumentCode:     nextCode(),
      name,
      make:               make || null,
      model:              model || null,
      serialNumber:       serial || null,
      instrumentType:     type,
      lastCalibratedAt:   lastCal  ? new Date(lastCal).toISOString()  : null,
      calibrationDueDate: new Date(dueDate).toISOString(),
      calibrationCertRef: certRef || null,
      calibratedById:     u.id,
      status:             oos ? 'OUT_OF_SERVICE' : 'VALID',
      assignedToWorkOrderId: null,
      notes:              notes || null,
      createdAt:          now,
      updatedAt:          now,
    };

    const inserted = DB.insert('instruments', data);
    DB.audit(u.id, 'Instrument', inserted.id, 'CREATE', null, data);
    toast('Instrument added', 'success');
    Modal.close();
    render();
  }

  /* ── Edit modal ─────────────────────────────────────────────────────── */
  function openEditModal(id) {
    const inst = DB.find('instruments', id);
    if (!inst) { toast('Instrument not found', 'error'); return; }
    Modal.open('Edit Instrument', buildForm(inst), 'lg');
    document.getElementById('cal-form').addEventListener('submit', e => {
      e.preventDefault();
      updateInstrument(id);
    });
  }

  function updateInstrument(id) {
    const inst    = DB.find('instruments', id);
    if (!inst) { toast('Instrument not found', 'error'); return; }

    const name     = document.getElementById('cal-name')?.value?.trim();
    const make     = document.getElementById('cal-make')?.value?.trim();
    const model    = document.getElementById('cal-model')?.value?.trim();
    const serial   = document.getElementById('cal-serial')?.value?.trim();
    const type     = document.getElementById('cal-type')?.value;
    const lastCal  = document.getElementById('cal-last')?.value;
    const dueDate  = document.getElementById('cal-due')?.value;
    const certRef  = document.getElementById('cal-cert')?.value?.trim();
    const oos      = document.getElementById('cal-oos')?.checked;
    const notes    = document.getElementById('cal-notes')?.value?.trim();

    if (!name || !type || !dueDate) { toast('Fill all required fields', 'error'); return; }
    if (lastCal && dueDate < lastCal) { toast('Due date cannot be before last calibrated date', 'error'); return; }

    const patch = {
      name,
      make:               make || null,
      model:              model || null,
      serialNumber:       serial || null,
      instrumentType:     type,
      lastCalibratedAt:   lastCal  ? new Date(lastCal).toISOString()  : null,
      calibrationDueDate: new Date(dueDate).toISOString(),
      calibrationCertRef: certRef || null,
      status:             oos ? 'OUT_OF_SERVICE' : 'VALID',
      notes:              notes || null,
      updatedAt:          new Date().toISOString(),
    };

    const u = Auth.currentUser();
    DB.update('instruments', id, patch);
    DB.audit(u.id, 'Instrument', id, 'UPDATE', inst, patch);
    toast('Instrument updated', 'success');
    Modal.close();
    render();
  }

  /* ── Delete ─────────────────────────────────────────────────────────── */
  function deleteInstrument(id) {
    if (!Auth.can(['ADMIN', 'SERVICE_MANAGER'])) {
      toast('Only Admin or HQ Manager can delete instruments', 'error');
      return;
    }
    const inst = DB.find('instruments', id);
    if (!inst) return;
    Modal.open('Delete Instrument', `
      <div class="alert alert-danger" style="margin-bottom:1rem">
        <strong>Warning:</strong> This action cannot be undone.
      </div>
      <p>Delete instrument <strong>${inst.instrumentCode} — ${inst.name}</strong>?</p>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1.25rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger" data-csp-onclick="ViewCalibration._confirmDelete('${id}')">Delete</button>
      </div>
    `, 'sm');
  }

  function _confirmDelete(id) {
    const inst = DB.find('instruments', id);
    if (!inst) return;
    const u = Auth.currentUser();
    DB.delete('instruments', id);
    DB.audit(u.id, 'Instrument', id, 'DELETE', inst, null);
    toast('Instrument deleted', 'success');
    Modal.close();
    render();
  }

  return { render, openAddModal, createInstrument, openEditModal, updateInstrument, deleteInstrument, _confirmDelete, checkStatus };
})();
