/**
 * views/equipment.js — Site Equipment Registry
 * Tracks test instruments, tools, vehicles, and safety gear.
 * Two tables: `siteEquipment` (equipment master) and `equipmentLog` (activity log).
 */

const ViewEquipment = (() => {

  const CATEGORIES = [
    'TEST_INSTRUMENT', 'POWER_TOOL', 'HAND_TOOL',
    'SAFETY_GEAR', 'VEHICLE', 'LIFTING_GEAR', 'MEASURING_INSTRUMENT',
  ];

  const CATEGORY_LABELS = {
    TEST_INSTRUMENT:      'Test Instrument',
    POWER_TOOL:           'Power Tool',
    HAND_TOOL:            'Hand Tool',
    SAFETY_GEAR:          'Safety Gear',
    VEHICLE:              'Vehicle',
    LIFTING_GEAR:         'Lifting Gear',
    MEASURING_INSTRUMENT: 'Measuring Instrument',
  };

  const STATUSES = ['AVAILABLE', 'IN_USE', 'UNDER_MAINTENANCE', 'RETIRED', 'LOST'];

  const STATUS_BADGE = {
    AVAILABLE:         'badge-success',
    IN_USE:            'badge-primary',
    UNDER_MAINTENANCE: 'badge-warning',
    RETIRED:           'badge-secondary',
    LOST:              'badge-danger',
  };

  const LOG_ACTIONS = ['CHECKOUT', 'CHECKIN', 'MAINTENANCE', 'RETURN_TO_SERVICE', 'RETIRE'];

  /* ── State ────────────────────────────────────────────────────────────── */
  let _activeTab = 'list';

  /* ── Helpers ──────────────────────────────────────────────────────────── */
  function nowIso()   { return new Date().toISOString(); }
  function todayStr() { return new Date().toISOString().slice(0, 10); }

  function localFmtDate(str) {
    if (!str) return '—';
    return new Date(str).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  function nextEquipmentCode() {
    const all = DB.all('siteEquipment');
    const max = Math.max(0, ...all.map(e => parseInt(String(e.equipCode || '').replace(/\D/g, ''), 10) || 0));
    return `EQP-${String(max + 1).padStart(3, '0')}`;
  }

  function allEquipment() {
    // Sort defensively: one record missing the code must not take the view down.
    return DB.all('siteEquipment').sort((a, b) =>
      String(a.equipCode || '').localeCompare(String(b.equipCode || ''))
    );
  }

  function allLogs() {
    return DB.all('equipmentLog').sort((a, b) =>
      String(b.timestamp || '').localeCompare(String(a.timestamp || ''))
    );
  }

  function calibrationClass(dateStr) {
    if (!dateStr) return '';
    const due  = new Date(dateStr);
    const now  = new Date();
    const diff = (due - now) / (1000 * 60 * 60 * 24);
    if (diff < 0)  return 'overdue';
    if (diff <= 30) return 'due-soon';
    return '';
  }

  function userName(userId) {
    if (!userId) return '—';
    const u = DB.find('users', userId);
    return u ? (u.fullName || u.email) : userId;
  }

  function projectName(projectId) {
    if (!projectId) return '—';
    const p = Projects.all().find(x => x.id === projectId);
    return p ? (p.title || p.projectCode || projectId) : projectId;
  }

  /* ── Main render ──────────────────────────────────────────────────────── */
  function render() {
    _activeTab = _activeTab || 'list';
    setBreadcrumb([{ label: 'Equipment Registry' }]);

    const equipment = allEquipment();
    const canManage = Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER']);

    const total       = equipment.length;
    const available   = equipment.filter(e => e.status === 'AVAILABLE').length;
    const inUse       = equipment.filter(e => e.status === 'IN_USE').length;
    const maintenance = equipment.filter(e => e.status === 'UNDER_MAINTENANCE').length;

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Site Equipment Registry</div>
          <div class="page-sub">Test instruments, tools, vehicles and safety gear</div>
        </div>
        <div style="display:flex;gap:.5rem">
          ${_activeTab === 'list' && canManage
            ? `<button class="btn btn-primary" data-csp-onclick="ViewEquipment.openAddModal()">+ Add Equipment</button>`
            : ''}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:1rem;margin-bottom:1.25rem">
        <div class="card" style="padding:.75rem 1rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Total</div>
          <div style="font-size:1.5rem;font-weight:700">${total}</div>
        </div>
        <div class="card" style="padding:.75rem 1rem;${available > 0 ? 'border-color:#10b981' : ''}">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Available</div>
          <div style="font-size:1.5rem;font-weight:700;color:#10b981">${available}</div>
        </div>
        <div class="card" style="padding:.75rem 1rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">In Use</div>
          <div style="font-size:1.5rem;font-weight:700;color:var(--color-primary)">${inUse}</div>
        </div>
        <div class="card" style="padding:.75rem 1rem;${maintenance > 0 ? 'border-color:#f59e0b' : ''}">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Maintenance</div>
          <div style="font-size:1.5rem;font-weight:700;color:#f59e0b">${maintenance}</div>
        </div>
      </div>

      <div style="display:flex;gap:0;border-bottom:2px solid var(--color-border);margin-bottom:1.25rem">
        <button data-csp-onclick="ViewEquipment.switchTab('list')"
          style="padding:.5rem 1.25rem;border:none;background:none;cursor:pointer;font-weight:600;font-size:.9rem;
                 border-bottom:${_activeTab === 'list' ? '2px solid var(--color-primary);color:var(--color-primary);margin-bottom:-2px' : '2px solid transparent;color:var(--color-text-muted)'}">
          Equipment List
        </button>
        <button data-csp-onclick="ViewEquipment.switchTab('log')"
          style="padding:.5rem 1.25rem;border:none;background:none;cursor:pointer;font-weight:600;font-size:.9rem;
                 border-bottom:${_activeTab === 'log' ? '2px solid var(--color-primary);color:var(--color-primary);margin-bottom:-2px' : '2px solid transparent;color:var(--color-text-muted)'}">
          Equipment Log
        </button>
      </div>

      <div id="equipment-content">
        ${_activeTab === 'list' ? renderListContent(equipment, canManage) : renderLogContent(allLogs())}
      </div>
    `);
  }

  /* ── Tab switch ───────────────────────────────────────────────────────── */
  function switchTab(tab) {
    _activeTab = tab;
    const el = document.getElementById('equipment-content');
    if (!el) { render(); return; }

    const tabs = document.querySelectorAll('[onclick^="ViewEquipment.switchTab"]');
    tabs.forEach(btn => {
      const t = btn.getAttribute('onclick').includes("'list'") ? 'list' : 'log';
      btn.style.borderBottom = t === tab ? '2px solid var(--color-primary)' : '2px solid transparent';
      btn.style.color        = t === tab ? 'var(--color-primary)' : 'var(--color-text-muted)';
      btn.style.marginBottom = t === tab ? '-2px' : '0';
    });

    const canManage = Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER']);
    el.innerHTML = tab === 'list'
      ? renderListContent(allEquipment(), canManage)
      : renderLogContent(allLogs());
  }

  /* ── Equipment list content ───────────────────────────────────────────── */
  function renderListContent(equipment, canManage) {
    const rows = equipment.length === 0
      ? `<tr><td colspan="10"><div class="empty-state"><p>No equipment registered.</p>
           ${canManage ? `<button class="btn btn-primary" style="margin-top:.75rem" data-csp-onclick="ViewEquipment.openAddModal()">+ Add First Equipment</button>` : ''}
         </div></td></tr>`
      : equipment.map(eq => {
          const calClass = calibrationClass(eq.calibrationDue);
          const calStyle = calClass === 'overdue' ? 'color:#ef4444;font-weight:600'
                         : calClass === 'due-soon' ? 'color:#f59e0b;font-weight:600'
                         : '';
          const calIcon  = calClass === 'overdue' ? ' <span title="Calibration overdue" style="color:#ef4444">&#9888;</span>'
                         : calClass === 'due-soon' ? ' <span title="Calibration due soon" style="color:#f59e0b">&#9888;</span>'
                         : '';
          return `<tr>
            <td class="font-mono" style="font-size:.8rem">${eq.equipCode}</td>
            <td>
              <strong>${eq.name}</strong>
              ${eq.make || eq.model ? `<div style="font-size:.75rem;color:var(--color-text-muted)">${[eq.make, eq.model].filter(Boolean).join(' / ')}</div>` : ''}
            </td>
            <td style="font-size:.8rem">${CATEGORY_LABELS[eq.category] || eq.category}</td>
            <td style="font-size:.8rem;color:var(--color-text-muted)">${eq.serialNo || '—'}</td>
            <td>
              <span class="badge ${STATUS_BADGE[eq.status] || 'badge-secondary'}" style="font-size:.7rem">
                ${eq.status.replace(/_/g, ' ')}
              </span>
            </td>
            <td style="font-size:.8rem;${calStyle}">
              ${localFmtDate(eq.calibrationDue)}${calIcon}
            </td>
            <td style="font-size:.8rem">${eq.operatorId ? userName(eq.operatorId) : '—'}</td>
            <td style="font-size:.8rem">${eq.projectId ? projectName(eq.projectId) : '—'}</td>
            <td>
              <div style="display:flex;gap:.3rem;flex-wrap:wrap">
                ${canManage && eq.status === 'AVAILABLE'
                  ? `<button class="btn btn-sm btn-primary" data-csp-onclick="ViewEquipment.openCheckoutModal('${eq.id}')">Check Out</button>`
                  : ''}
                ${canManage && eq.status === 'IN_USE'
                  ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewEquipment.checkin('${eq.id}')">Check In</button>`
                  : ''}
                ${canManage && !['RETIRED', 'LOST'].includes(eq.status)
                  ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewEquipment.openMaintenanceModal('${eq.id}')" title="Log maintenance">Maint.</button>`
                  : ''}
                ${canManage && eq.status === 'UNDER_MAINTENANCE'
                  ? `<button class="btn btn-sm btn-primary" data-csp-onclick="ViewEquipment.returnToService('${eq.id}')">Return to Service</button>`
                  : ''}
                ${canManage && !['RETIRED', 'LOST'].includes(eq.status)
                  ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewEquipment.retireEquipment('${eq.id}', 'RETIRED')">Retire</button>
                     <button class="btn btn-sm btn-outline" data-csp-onclick="ViewEquipment.retireEquipment('${eq.id}', 'LOST')">Mark Lost</button>`
                  : ''}
              </div>
            </td>
            <td>
              ${Auth.can(['ADMIN'])
                ? `<button class="btn btn-sm btn-danger" data-csp-onclick="ViewEquipment.deleteEquipment('${eq.id}')" title="Delete">&#x2715;</button>`
                : ''}
            </td>
          </tr>`;
        }).join('');

    return `
      <div class="card" style="padding:0;overflow-x:auto">
        <div style="overflow-x:auto">
          <table class="data-table">
            <thead><tr>
              <th>Code</th><th>Equipment</th><th>Category</th><th>Serial No.</th>
              <th>Status</th><th>Calibration Due</th><th>Assigned To</th><th>Project</th>
              <th>Actions</th><th></th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ── Equipment log content ────────────────────────────────────────────── */
  function renderLogContent(logs) {
    const rows = logs.length === 0
      ? `<tr><td colspan="6"><div class="empty-state"><p>No log entries yet.</p></div></td></tr>`
      : logs.map(entry => {
          const eq = DB.find('siteEquipment', entry.equipmentId);
          const actionBadge = {
            CHECKOUT:    'badge-primary',
            CHECKIN:     'badge-success',
            MAINTENANCE: 'badge-warning',
            RETURN_TO_SERVICE: 'badge-success',
            RETIRE:      'badge-secondary',
          }[entry.action] || 'badge-secondary';
          return `<tr>
            <td style="font-size:.8rem;color:var(--color-text-muted)">${entry.timestamp ? entry.timestamp.slice(0, 16).replace('T', ' ') : '—'}</td>
            <td>
              ${eq
                ? `<span class="font-mono" style="font-size:.8rem">${eq.equipCode}</span>
                   <span style="margin-left:.4rem">${eq.name}</span>`
                : `<span style="color:var(--color-text-muted)">—</span>`}
            </td>
            <td><span class="badge ${actionBadge}" style="font-size:.7rem">${entry.action}</span></td>
            <td style="font-size:.8rem">${userName(entry.byId)}</td>
            <td style="font-size:.8rem">${entry.projectId ? projectName(entry.projectId) : '—'}</td>
            <td style="font-size:.8rem;color:var(--color-text-muted);max-width:200px">${entry.notes || '—'}</td>
          </tr>`;
        }).join('');

    return `
      <div class="card" style="padding:0;overflow-x:auto">
        <div style="overflow-x:auto">
          <table class="data-table">
            <thead><tr>
              <th>Timestamp</th><th>Equipment</th><th>Action</th>
              <th>By</th><th>Project</th><th>Notes</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ── Add equipment modal ──────────────────────────────────────────────── */
  function openAddModal() {
    const catOptions = CATEGORIES.map(c =>
      `<option value="${c}">${CATEGORY_LABELS[c] || c}</option>`
    ).join('');

    Modal.open('Add Equipment', `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
        <div class="form-group" style="grid-column:1/-1">
          <label for="eq-name" class="form-label">Equipment Name *</label>
          <input id="eq-name" class="form-control" placeholder="e.g. Megger DLRO 10X Micro-ohmmeter">
        </div>
        <div class="form-group">
          <label for="eq-category" class="form-label">Category *</label>
          <select id="eq-category" class="form-control">${catOptions}</select>
        </div>
        <div class="form-group">
          <label for="eq-make" class="form-label">Make</label>
          <input id="eq-make" class="form-control" placeholder="e.g. Megger">
        </div>
        <div class="form-group">
          <label for="eq-model" class="form-label">Model</label>
          <input id="eq-model" class="form-control" placeholder="e.g. DLRO 10X">
        </div>
        <div class="form-group">
          <label for="eq-serial" class="form-label">Serial Number</label>
          <input id="eq-serial" class="form-control" placeholder="e.g. SN-123456">
        </div>
        <div class="form-group">
          <label for="eq-cal-due" class="form-label">Calibration Due Date</label>
          <input id="eq-cal-due" type="date" class="form-control">
        </div>
        <div class="form-group">
          <label for="eq-purchase" class="form-label">Purchase Date</label>
          <input id="eq-purchase" type="date" class="form-control">
        </div>
        <div class="form-group" style="grid-column:1/-1">
          <label for="eq-notes" class="form-label">Notes</label>
          <textarea id="eq-notes" class="form-control" rows="2" placeholder="Any additional details..."></textarea>
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewEquipment.saveEquipment()">Save Equipment</button>
      </div>
    `, 'md');
  }

  function saveEquipment() {
    const name = document.getElementById('eq-name')?.value.trim();
    if (!name) { toast('Equipment name is required', 'error'); return; }

    const user = Auth.currentUser();
    const code = nextEquipmentCode();

    const record = {
      equipCode:     code,
      name,
      category:          document.getElementById('eq-category')?.value || 'HAND_TOOL',
      make:              document.getElementById('eq-make')?.value.trim() || '',
      model:             document.getElementById('eq-model')?.value.trim() || '',
      serialNo:          document.getElementById('eq-serial')?.value.trim() || '',
      calibrationDue:    document.getElementById('eq-cal-due')?.value || '',
      purchaseDate:      document.getElementById('eq-purchase')?.value || '',
      notes:             document.getElementById('eq-notes')?.value.trim() || '',
      status:            'AVAILABLE',
      operatorId:      null,
      projectId: null,
    };

    DB.insert('siteEquipment', record);
    DB.audit(user?.id, 'siteEquipment', code, 'CREATE', null, record);
    Modal.close();
    toast(`${code} added`, 'success');
    render();
  }

  /* ── Check-out modal ──────────────────────────────────────────────────── */
  function openCheckoutModal(equipmentId) {
    const eq = DB.find('siteEquipment', equipmentId);
    if (!eq) return;

    const projects = Projects.all();
    const projOptions = projects.map(p =>
      `<option value="${p.id}">${esc(p.title || p.projectCode || "Project")}</option>`
    ).join('');

    Modal.open(`Check Out — ${eq.equipCode}`, `
      <p style="margin:0 0 1rem;font-size:.9rem;color:var(--color-text-muted)">
        <strong>${eq.name}</strong> (${CATEGORY_LABELS[eq.category] || eq.category})
      </p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
        <div class="form-group" style="grid-column:1/-1">
          <label for="co-project" class="form-label">Project *</label>
          <select id="co-project" class="form-control">
            <option value="">— Select Project —</option>
            ${projOptions}
          </select>
        </div>
        <div class="form-group" style="grid-column:1/-1">
          <label for="co-notes" class="form-label">Notes</label>
          <textarea id="co-notes" class="form-control" rows="2" placeholder="Reason / purpose..."></textarea>
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewEquipment.confirmCheckout('${eq.id}')">Confirm Check Out</button>
      </div>
    `, 'sm');
  }

  function confirmCheckout(equipmentId) {
    const eq        = DB.find('siteEquipment', equipmentId);
    const projectId = document.getElementById('co-project')?.value;
    const notes     = document.getElementById('co-notes')?.value.trim() || '';
    const user      = Auth.currentUser();

    if (!projectId) { toast('Please select a project', 'error'); return; }

    const prev = { ...eq };
    DB.update('siteEquipment', equipmentId, {
      status:            'IN_USE',
      operatorId:      user?.id || null,
      projectId: projectId,
    });

    DB.insert('equipmentLog', {
      equipmentId,
      action:    'CHECKOUT',
      byId:      user?.id || null,
      projectId,
      notes,
      timestamp: nowIso(),
    });
    DB.audit(user?.id, 'siteEquipment', equipmentId, 'CHECKOUT', prev, { status: 'IN_USE' });

    Modal.close();
    toast(`${eq.equipCode} checked out`, 'success');
    render();
  }

  /* ── Check-in ─────────────────────────────────────────────────────────── */
  function checkin(equipmentId) {
    const eq   = DB.find('siteEquipment', equipmentId);
    const user = Auth.currentUser();
    if (!eq) return;

    const prev = { ...eq };
    DB.update('siteEquipment', equipmentId, {
      status:            'AVAILABLE',
      operatorId:      null,
      projectId: null,
    });

    DB.insert('equipmentLog', {
      equipmentId,
      action:    'CHECKIN',
      byId:      user?.id || null,
      projectId: eq.projectId || null,
      notes:     '',
      timestamp: nowIso(),
    });
    DB.audit(user?.id, 'siteEquipment', equipmentId, 'CHECKIN', prev, { status: 'AVAILABLE' });

    toast(`${eq.equipCode} checked in`, 'success');
    render();
  }

  /* ── Maintenance modal ────────────────────────────────────────────────── */
  function openMaintenanceModal(equipmentId) {
    const eq = DB.find('siteEquipment', equipmentId);
    if (!eq) return;

    Modal.open(`Log Maintenance — ${eq.equipCode}`, `
      <p style="margin:0 0 1rem;font-size:.9rem;color:var(--color-text-muted)">
        <strong>${eq.name}</strong>
      </p>
      <div class="form-group">
        <label for="maint-cal" class="form-label">New Calibration Due Date</label>
        <input id="maint-cal" type="date" class="form-control" value="${eq.calibrationDue || ''}">
      </div>
      <div class="form-group">
        <label for="maint-notes" class="form-label">Notes *</label>
        <textarea id="maint-notes" class="form-control" rows="3" placeholder="Describe maintenance performed..."></textarea>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-warning" data-csp-onclick="ViewEquipment.saveMaintenance('${eq.id}')">Log Maintenance</button>
      </div>
    `, 'sm');
  }

  function saveMaintenance(equipmentId) {
    const eq    = DB.find('siteEquipment', equipmentId);
    const notes = document.getElementById('maint-notes')?.value.trim();
    const cal   = document.getElementById('maint-cal')?.value || '';
    const user  = Auth.currentUser();

    if (!notes) { toast('Notes are required', 'error'); return; }

    const prev = { ...eq };
    const patch = { status: 'UNDER_MAINTENANCE' };
    if (cal) patch.calibrationDue = cal;
    DB.update('siteEquipment', equipmentId, patch);

    DB.insert('equipmentLog', {
      equipmentId,
      action:    'MAINTENANCE',
      byId:      user?.id || null,
      projectId: eq.projectId || null,
      notes,
      timestamp: nowIso(),
    });
    DB.audit(user?.id, 'siteEquipment', equipmentId, 'MAINTENANCE', prev, patch);

    Modal.close();
    toast(`${eq.equipCode} marked for maintenance`, 'success');
    render();
  }

  /* ── Return to service / retire ───────────────────────────────────────── */
  function returnToService(equipmentId) {
    const eq   = DB.find('siteEquipment', equipmentId);
    const user = Auth.currentUser();
    if (!eq || eq.status !== 'UNDER_MAINTENANCE') return;

    const prev  = { ...eq };
    const patch = { status: 'AVAILABLE', operatorId: null, projectId: null };
    DB.update('siteEquipment', equipmentId, patch);

    DB.insert('equipmentLog', {
      equipmentId,
      action:    'RETURN_TO_SERVICE',
      byId:      user?.id || null,
      projectId: eq.projectId || null,
      notes:     '',
      timestamp: nowIso(),
    });
    DB.audit(user?.id, 'siteEquipment', equipmentId, 'RETURN_TO_SERVICE', prev, patch);

    toast(`${eq.equipCode} returned to service`, 'success');
    render();
  }

  function retireEquipment(equipmentId, newStatus) {
    const eq = DB.find('siteEquipment', equipmentId);
    if (!eq || !['RETIRED', 'LOST'].includes(newStatus) || ['RETIRED', 'LOST'].includes(eq.status)) return;
    const label = newStatus === 'LOST' ? 'Mark Lost' : 'Retire';
    Modal.confirmDanger(`${label} Equipment`, `${label}: ${eq.equipCode} — ${eq.name}?`, () => {
      const user  = Auth.currentUser();
      const prev  = { ...eq };
      const patch = { status: newStatus, operatorId: null, projectId: null };
      DB.update('siteEquipment', equipmentId, patch);

      DB.insert('equipmentLog', {
        equipmentId,
        action:    'RETIRE',
        byId:      user?.id || null,
        projectId: eq.projectId || null,
        notes:     newStatus === 'LOST' ? 'Marked as lost' : 'Retired from service',
        timestamp: nowIso(),
      });
      DB.audit(user?.id, 'siteEquipment', equipmentId, 'RETIRE', prev, patch);

      toast(`${eq.equipCode} ${newStatus === 'LOST' ? 'marked as lost' : 'retired'}`, 'success');
      render();
    });
  }

  /* ── Delete ───────────────────────────────────────────────────────────── */
  function deleteEquipment(equipmentId) {
    const eq = DB.find('siteEquipment', equipmentId);
    if (!eq) return;
    Modal.confirmDanger('Delete Equipment', `Delete ${eq.equipCode} — ${eq.name}? This cannot be undone.`, () => {
      const user = Auth.currentUser();
      DB.delete('siteEquipment', equipmentId);
      DB.audit(user?.id, 'siteEquipment', equipmentId, 'DELETE', eq, null);
      toast(`${eq.equipCode} deleted`, 'success');
      render();
    });
  }

  return {
    render,
    switchTab,
    openAddModal,
    saveEquipment,
    openCheckoutModal,
    confirmCheckout,
    checkin,
    openMaintenanceModal,
    saveMaintenance,
    returnToService,
    retireEquipment,
    deleteEquipment,
  };

})();
