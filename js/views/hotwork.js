/**
 * views/hotwork.js — Hot Work Permit Management
 * Dedicated permits for fire-risk activities: welding, grinding, cutting, open flame.
 * Table: hotWorkPermits
 */

const ViewHotWork = (() => {

  const WORK_TYPES = ['WELDING','GRINDING','CUTTING','BRAZING','SOLDERING','OPEN_FLAME','OTHER'];

  const WORK_TYPE_ICONS = {
    WELDING:    '🔥',
    GRINDING:   '⚙️',
    CUTTING:    '✂️',
    BRAZING:    '🔆',
    SOLDERING:  '🪛',
    OPEN_FLAME: '🕯',
    OTHER:      '⚡',
  };

  const STATUSES = ['DRAFT','ISSUED','ACTIVE','SUSPENDED','CLOSED','CANCELLED'];

  const DEFAULT_PRECAUTIONS = [
    'Area cleared of flammable/combustible materials within 10m radius',
    'Fire extinguisher (CO2/DCP) positioned within 5m, fully charged',
    'Fire watch person assigned and briefed',
    'Hot work area marked with safety tape',
    'Adjacent transformers/oil equipment covered with fire blanket',
    'Emergency fire response contact notified',
    'Welding cables/hoses inspected for damage',
    'All personnel in area wearing appropriate PPE (face shield, leather gloves, apron)',
    'Post-work fire watch for minimum 60 minutes',
    'First aid kit accessible',
  ];

  /* ── helpers ─────────────────────────────────────────────────────────── */
  function allPermits() {
    return DB.all('hotWorkPermits').sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  function byProject(projectId) {
    return DB.filter('hotWorkPermits', p => p.projectId === projectId)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  function nextCode() {
    const existing = DB.all('hotWorkPermits');
    const nums = existing.map(p => {
      const match = (p.hwpCode || '').match(/^HWP-(\d+)$/);
      return match ? parseInt(match[1], 10) : 0;
    });
    const next = nums.length ? Math.max(...nums) + 1 : 1;
    return 'HWP-' + String(next).padStart(3, '0');
  }

  function fmtDateTime(dt) {
    if (!dt) return '—';
    const d = new Date(dt);
    if (isNaN(d)) return dt;
    return d.toLocaleString('en-ZA', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
  }

  function fmtDate(d) {
    if (!d) return '—';
    const dt = new Date(d);
    if (isNaN(dt)) return d;
    return dt.toLocaleDateString('en-ZA', { day:'2-digit', month:'short', year:'numeric' });
  }

  function statusBadge(status) {
    const map = {
      DRAFT:      '<span class="badge badge-outline">DRAFT</span>',
      ISSUED:     '<span class="badge badge-info">ISSUED</span>',
      ACTIVE:     '<span class="badge badge-danger">ACTIVE</span>',
      SUSPENDED:  '<span class="badge badge-warning">SUSPENDED</span>',
      CLOSED:     '<span class="badge badge-success">CLOSED</span>',
      CANCELLED:  '<span class="badge badge-outline" style="color:var(--color-text-muted);">CANCELLED</span>',
    };
    return map[status] || `<span class="badge badge-outline">${status}</span>`;
  }

  function userName(userId) {
    if (!userId) return '—';
    const u = DB.find('users', userId);
    return u ? u.fullName : '—';
  }

  /* ── action buttons per status ──────────────────────────────────────── */
  function actionButtons(p) {
    const u    = Auth.currentUser();
    const btns = [];

    if (p.status === 'DRAFT' && Auth.can(['ADMIN','SAFETY_OFFICER'])) {
      btns.push(`<button class="btn btn-sm btn-outline" data-csp-onclick="ViewHotWork.issueHWP('${p.id}')">Issue</button>`);
    }
    if (p.status === 'ISSUED') {
      btns.push(`<button class="btn btn-sm btn-primary" data-csp-onclick="ViewHotWork.activateHWP('${p.id}')">Activate</button>`);
    }
    if (p.status === 'ACTIVE') {
      btns.push(`<button class="btn btn-sm btn-outline" data-csp-onclick="ViewHotWork.suspendHWP('${p.id}')">Suspend</button>`);
    }
    if (p.status === 'SUSPENDED') {
      btns.push(`<button class="btn btn-sm btn-primary" data-csp-onclick="ViewHotWork.activateHWP('${p.id}')">Resume</button>`);
    }
    if (p.status === 'ACTIVE' || p.status === 'SUSPENDED' || p.status === 'ISSUED') {
      btns.push(`<button class="btn btn-sm btn-outline" style="color:#22c55e;" data-csp-onclick="ViewHotWork.closeHWP('${p.id}')">Close</button>`);
    }
    if (p.status !== 'CLOSED' && p.status !== 'CANCELLED') {
      btns.push(`<button class="btn btn-sm btn-outline" style="color:#ef4444;" data-csp-onclick="ViewHotWork.cancelHWP('${p.id}')">Cancel</button>`);
    }
    btns.push(`<button class="btn btn-sm btn-outline" data-csp-onclick="ViewHotWork.printHWP('${p.id}')">Print</button>`);
    return btns.join(' ');
  }

  /* ── main render ─────────────────────────────────────────────────────── */
  function render(projectId) {
    if (!projectId) { renderPicker(); return; }

    const project = Projects.find(projectId);
    if (!project) { toast('Project not found', 'error'); renderPicker(); return; }

    setBreadcrumb([
      { label: 'Hot Work Permits', href: '/hotwork' },
      { label: project.projectCode },
    ]);

    const permits = byProject(projectId);
    const active  = permits.filter(p => p.status === 'ACTIVE');

    const activeCard = active.length > 0 ? `
      <div style="border:2px solid #ef4444; border-radius:8px; background:#fef2f2; padding:1rem; margin-bottom:1rem;">
        <div style="font-weight:700; color:#ef4444; margin-bottom:.5rem;">🔥 ACTIVE HOT WORK IN PROGRESS</div>
        ${active.map(p => `
          <div style="display:flex; align-items:center; gap:.75rem; padding:.35rem 0;
            border-bottom:1px solid #fecaca; font-size:.875rem;">
            <span style="font-weight:600; font-family:monospace;">${p.hwpCode}</span>
            <span>${WORK_TYPE_ICONS[p.workType] || ''} ${p.workType}</span>
            <span style="color:#7f1d1d;">📍 ${p.location}</span>
            <span style="color:#7f1d1d;">👁 Fire Watch: ${userName(p.fireWatcherId)}</span>
            <span style="margin-left:auto; font-size:.75rem; color:#7f1d1d;">
              Until: ${fmtDateTime(p.validTo)}
            </span>
          </div>`).join('')}
      </div>` : '';

    const rows = permits.length === 0
      ? `<tr><td colspan="8" style="text-align:center; padding:2rem; color:var(--color-text-muted);">
           No hot work permits for this project.
         </td></tr>`
      : permits.map(p => `
          <tr>
            <td><span class="font-mono" style="font-size:.8125rem; font-weight:600;">${p.hwpCode}</span></td>
            <td>${WORK_TYPE_ICONS[p.workType] || ''} ${p.workType}</td>
            <td>${p.location}</td>
            <td>${userName(p.fireWatcherId)}</td>
            <td style="font-size:.8125rem;">${fmtDateTime(p.validFrom)}</td>
            <td style="font-size:.8125rem;">${fmtDateTime(p.validTo)}</td>
            <td>${statusBadge(p.status)}</td>
            <td style="white-space:nowrap;">${actionButtons(p)}</td>
          </tr>`).join('');

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Hot Work Permits — ${project.projectCode}</div>
          <div class="page-sub">${project.title} · ${project.clientName}</div>
        </div>
        <button class="btn btn-primary" data-csp-onclick="ViewHotWork.openAddModal('${projectId}')">+ New Hot Work Permit</button>
      </div>

      ${activeCard}

      <div class="card" style="padding:0; overflow-x:auto;">
        <table class="data-table">
          <thead><tr>
            <th>HWP Code</th><th>Work Type</th><th>Location</th><th>Fire Watcher</th>
            <th>Valid From</th><th>Valid To</th><th>Status</th><th></th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `);
  }

  /* ── project picker ──────────────────────────────────────────────────── */
  function renderPicker() {
    setBreadcrumb([{ label: 'Hot Work Permits' }]);
    const projects = Projects.all();
    const allHWPs  = DB.all('hotWorkPermits');

    if (projects.length === 0) {
      renderMain(`
        <div class="page-header"><div class="page-title">Hot Work Permits</div></div>
        <div class="empty-state"><p>No projects found. Create a project first.</p></div>
      `);
      return;
    }

    const rows = projects.map(p => {
      const pHWPs      = allHWPs.filter(h => h.projectId === p.id);
      const total      = pHWPs.length;
      const activeCount= pHWPs.filter(h => h.status === 'ACTIVE').length;
      const latest     = pHWPs.length
        ? pHWPs.sort((a,b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0]
        : null;
      return `
        <tr style="cursor:pointer;" data-csp-onclick="ViewHotWork.render('${p.id}')">
          <td>
            <div class="font-mono" style="font-size:.8125rem; color:var(--color-text-muted);">${p.projectCode}</div>
            <div style="font-weight:600;">${p.title}</div>
          </td>
          <td>${p.clientName}</td>
          <td>${p.substationName || '—'}</td>
          <td style="text-align:center;">${total}</td>
          <td style="text-align:center;">
            ${activeCount > 0
              ? `<span class="badge badge-danger" style="font-size:.875rem;">🔥 ${activeCount} ACTIVE</span>`
              : `<span class="badge badge-outline">—</span>`}
          </td>
          <td style="font-size:.8125rem;">${latest ? fmtDate(latest.createdAt) : '—'}</td>
          <td><button class="btn btn-sm btn-outline">View</button></td>
        </tr>`;
    }).join('');

    renderMain(`
      <div class="page-header">
        <div class="page-title">Hot Work Permits</div>
        <div class="page-sub">Select a project to manage hot work permits</div>
      </div>
      <div class="card" style="padding:0; overflow-x:auto;">
        <table class="data-table">
          <thead><tr>
            <th>Project</th><th>Client</th><th>Substation</th>
            <th style="text-align:center;">Total HWPs</th>
            <th style="text-align:center;">Active</th>
            <th>Latest</th><th></th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `);
  }

  /* ── add modal ───────────────────────────────────────────────────────── */
  function openAddModal(projectId) {
    const users      = DB.all('users').filter(u => u.isActive !== false);
    const workOrders = DB.filter('workOrders', wo => wo.projectId === projectId);

    const userOptions = users.map(u =>
      `<option value="${u.id}">${u.fullName} (${u.role})</option>`
    ).join('');
    const woOptions = workOrders.map(wo =>
      `<option value="${wo.id}">${wo.workOrderCode}</option>`
    ).join('');
    const typeOptions = WORK_TYPES.map(t =>
      `<option value="${t}">${WORK_TYPE_ICONS[t] || ''} ${t}</option>`
    ).join('');

    const precautionCheckboxes = DEFAULT_PRECAUTIONS.map((text, i) => `
      <label style="display:flex; gap:.5rem; align-items:flex-start; margin-bottom:.4rem; font-size:.875rem; cursor:pointer;">
        <input type="checkbox" id="hwp-prec-${i}" style="margin-top:.15rem; flex-shrink:0;" />
        <span>${text}</span>
      </label>`).join('');

    // Default validFrom = now, validTo = now + 4 hours
    const now  = new Date();
    const to   = new Date(now.getTime() + 4 * 60 * 60 * 1000);
    const toLocalInput = d => {
      const pad = n => String(n).padStart(2,'0');
      return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };

    Modal.open('New Hot Work Permit', `
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:.75rem;">
        <div class="form-group">
          <label for="hwp-type" class="form-label">Work Type <span style="color:#ef4444">*</span></label>
          <select id="hwp-type" class="form-control">${typeOptions}</select>
        </div>
        <div class="form-group">
          <label for="hwp-wo" class="form-label">Linked Work Order (optional)</label>
          <select id="hwp-wo" class="form-control">
            <option value="">— None —</option>
            ${woOptions}
          </select>
        </div>
      </div>
      <div class="form-group">
        <label for="hwp-location" class="form-label">Location <span style="color:#ef4444">*</span></label>
        <input type="text" id="hwp-location" class="form-control"
          placeholder="e.g. Transformer bay 2, grid ref..." />
      </div>
      <div class="form-group">
        <label for="hwp-desc" class="form-label">Description of work <span style="color:#ef4444">*</span></label>
        <textarea id="hwp-desc" class="form-control" rows="2"
          placeholder="Describe the hot work activity..."></textarea>
      </div>
      <div class="form-group">
        <label for="hwp-equip" class="form-label">Equipment / Tools Used</label>
        <input type="text" id="hwp-equip" class="form-control"
          placeholder="e.g. Oxy-acetylene torch, angle grinder model..." />
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:.75rem;">
        <div class="form-group">
          <label for="hwp-from" class="form-label">Valid From <span style="color:#ef4444">*</span></label>
          <input type="datetime-local" id="hwp-from" class="form-control" value="${toLocalInput(now)}" />
        </div>
        <div class="form-group">
          <label for="hwp-to" class="form-label">Valid To <span style="color:#ef4444">*</span></label>
          <input type="datetime-local" id="hwp-to" class="form-control" value="${toLocalInput(to)}" />
        </div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:.75rem;">
        <div class="form-group">
          <label for="hwp-firewatch" class="form-label">Fire Watch Person <span style="color:#ef4444">*</span></label>
          <select id="hwp-firewatch" class="form-control">
            <option value="">— Select fire watcher —</option>
            ${userOptions}
          </select>
        </div>
        <div class="form-group">
          <label for="hwp-radius" class="form-label">Hot Work Clear Radius (metres)</label>
          <input type="number" id="hwp-radius" class="form-control" value="10" min="0" step="1" />
        </div>
      </div>
      <div class="form-group">
        <label class="form-label" style="margin-bottom:.5rem;">
          <input type="checkbox" id="hwp-extinguisher" style="margin-right:.4rem;" />
          Fire extinguisher verified present and charged
        </label>
      </div>
      <div class="form-group">
        <label class="form-label" style="font-weight:600; margin-bottom:.5rem;">Safety Precautions Checklist</label>
        <div style="background:var(--color-bg-alt); border:1px solid var(--color-border-light);
          border-radius:6px; padding:.75rem;">
          ${precautionCheckboxes}
        </div>
      </div>
      <div class="form-group">
        <label for="hwp-notes" class="form-label">Notes</label>
        <textarea id="hwp-notes" class="form-control" rows="2" placeholder="Additional notes..."></textarea>
      </div>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem;">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewHotWork.createHWP('${projectId}')">Create Hot Work Permit</button>
      </div>
    `, 'lg');
  }

  /* ── createHWP ───────────────────────────────────────────────────────── */
  function createHWP(projectId) {
    const workType    = document.getElementById('hwp-type')?.value;
    const location    = document.getElementById('hwp-location')?.value?.trim();
    const description = document.getElementById('hwp-desc')?.value?.trim();
    const equipment   = document.getElementById('hwp-equip')?.value?.trim();
    const validFrom   = document.getElementById('hwp-from')?.value;
    const validTo     = document.getElementById('hwp-to')?.value;
    const fireWatcher = document.getElementById('hwp-firewatch')?.value || null;
    const radius      = parseFloat(document.getElementById('hwp-radius')?.value) || 10;
    const extVerified = document.getElementById('hwp-extinguisher')?.checked || false;
    const woId        = document.getElementById('hwp-wo')?.value || null;
    const notes       = document.getElementById('hwp-notes')?.value?.trim();
    const u           = Auth.currentUser();

    if (!location)    { toast('Location is required', 'error'); return; }
    if (!description) { toast('Description is required', 'error'); return; }
    if (!fireWatcher) { toast('Fire watch person is required', 'error'); return; }
    if (!validFrom || !validTo) { toast('Valid From and Valid To are required', 'error'); return; }
    if (new Date(validTo) <= new Date(validFrom)) {
      toast('Valid To must be after Valid From', 'error'); return;
    }

    // Collect checked precautions
    const checkedPrecautions = DEFAULT_PRECAUTIONS.filter((_, i) =>
      document.getElementById(`hwp-prec-${i}`)?.checked
    );

    const code = nextCode();
    const now  = new Date().toISOString();

    const rec = DB.insert('hotWorkPermits', {
      hwpCode:                  code,
      projectId,
      workOrderId:              woId,
      workType,
      location,
      description,
      equipmentUsed:            equipment || null,
      requestedById:            u.id,
      issuedById:               null,
      fireWatcherId:            fireWatcher,
      validFrom:                new Date(validFrom).toISOString(),
      validTo:                  new Date(validTo).toISOString(),
      status:                   'DRAFT',
      precautions:              checkedPrecautions,
      fireExtinguisherVerified: extVerified,
      hotWorkAreaClearRadius:   radius,
      postWorkInspectionDone:   false,
      postWorkInspectionById:   null,
      postWorkInspectionAt:     null,
      closedAt:                 null,
      closedById:               null,
      notes:                    notes || null,
      createdAt:                now,
      updatedAt:                now,
    });
    DB.audit(u.id, 'HotWorkPermit', rec.id, 'CREATE', null, { hwpCode: code, workType, location, validFrom, validTo });

    toast('Hot Work Permit created ✓', 'success');
    Modal.close();
    render(projectId);
  }

  /* ── issueHWP ────────────────────────────────────────────────────────── */
  function issueHWP(id) {
    if (!Auth.can(['ADMIN','SAFETY_OFFICER'])) {
      toast('Only Admin or Safety Officer can issue permits', 'error'); return;
    }
    const p = DB.find('hotWorkPermits', id);
    if (!p || p.status !== 'DRAFT') { toast('Permit must be in DRAFT to issue', 'error'); return; }
    const u   = Auth.currentUser();
    const now = new Date().toISOString();
    DB.update('hotWorkPermits', id, { status: 'ISSUED', issuedById: u.id, updatedAt: now });
    DB.audit(u.id, 'HotWorkPermit', id, 'UPDATE', { status: 'DRAFT' }, { status: 'ISSUED', issuedById: u.id });
    toast('Permit issued', 'success');
    render(p.projectId);
  }

  /* ── activateHWP ─────────────────────────────────────────────────────── */
  function activateHWP(id) {
    if (!Auth.canDo('manageSafety')) { toast('Permission denied', 'error'); return; }
    const p = DB.find('hotWorkPermits', id);
    if (!p) return;
    if (p.status !== 'ISSUED' && p.status !== 'SUSPENDED') {
      toast('Permit must be ISSUED or SUSPENDED to activate', 'error'); return;
    }
    if (!p.fireWatcherId) { toast('Assign a fire watcher before activating', 'error'); return; }
    const nowMs = Date.now();
    if (p.validFrom && nowMs < new Date(p.validFrom).getTime()) {
      toast('Permit is not valid yet (starts ' + fmtDateTime(p.validFrom) + ')', 'error'); return;
    }
    if (p.validTo && nowMs > new Date(p.validTo).getTime()) {
      toast('Permit validity window has expired; cancel it and raise a new permit', 'error'); return;
    }
    const u   = Auth.currentUser();
    const now = new Date().toISOString();
    const prev = p.status;
    DB.update('hotWorkPermits', id, { status: 'ACTIVE', updatedAt: now });
    DB.audit(u.id, 'HotWorkPermit', id, 'UPDATE', { status: prev }, { status: 'ACTIVE' });
    toast('Hot work permit ACTIVE 🔥', 'success');
    render(p.projectId);
  }

  /* ── suspendHWP ──────────────────────────────────────────────────────── */
  function suspendHWP(id) {
    if (!Auth.canDo('manageSafety')) { toast('Permission denied', 'error'); return; }
    const p = DB.find('hotWorkPermits', id);
    if (!p || p.status !== 'ACTIVE') { toast('Permit must be ACTIVE to suspend', 'error'); return; }
    const u   = Auth.currentUser();
    const now = new Date().toISOString();
    DB.update('hotWorkPermits', id, { status: 'SUSPENDED', updatedAt: now });
    DB.audit(u.id, 'HotWorkPermit', id, 'UPDATE', { status: 'ACTIVE' }, { status: 'SUSPENDED' });
    toast('Permit suspended', 'success');
    render(p.projectId);
  }

  /* ── closeHWP ────────────────────────────────────────────────────────── */
  function closeHWP(id) {
    if (!Auth.canDo('manageSafety')) { toast('Permission denied', 'error'); return; }
    const p = DB.find('hotWorkPermits', id);
    if (!p) return;
    if (!['ACTIVE','SUSPENDED','ISSUED'].includes(p.status)) {
      toast('Permit cannot be closed in its current state', 'error'); return;
    }

    Modal.open('Close Hot Work Permit', `
      <p style="font-size:.875rem; color:var(--color-text-muted); margin-bottom:1rem;">
        Closing permit <strong class="font-mono">${p.hwpCode}</strong>.
        Confirm post-work inspection before closing.
      </p>
      <div class="form-group">
        <label style="display:flex; gap:.5rem; align-items:center; cursor:pointer; font-size:.875rem;">
          <input type="checkbox" id="hwp-close-inspection" />
          Post-work fire watch / inspection completed (minimum 60 min)
        </label>
      </div>
      <div class="form-group">
        <label for="hwp-close-notes" class="form-label">Closing Notes</label>
        <textarea id="hwp-close-notes" class="form-control" rows="2"
          placeholder="Any observations or actions taken..."></textarea>
      </div>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem;">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewHotWork._doClose('${id}')">Close Permit</button>
      </div>
    `, 'sm');
  }

  function _doClose(id) {
    if (!Auth.canDo('manageSafety')) { toast('Permission denied', 'error'); return; }
    const p            = DB.find('hotWorkPermits', id);
    if (!p) return;
    const u            = Auth.currentUser();
    const now          = new Date().toISOString();
    const inspDone     = document.getElementById('hwp-close-inspection')?.checked || false;
    const closingNotes = document.getElementById('hwp-close-notes')?.value?.trim() || null;

    if (!inspDone && (p.status === 'ACTIVE' || p.status === 'SUSPENDED')) {
      toast('Confirm the post-work fire watch/inspection before closing', 'error'); return;
    }

    DB.update('hotWorkPermits', id, {
      status:                 'CLOSED',
      closedAt:               now,
      closedById:             u.id,
      postWorkInspectionDone: inspDone,
      postWorkInspectionById: inspDone ? u.id : null,
      postWorkInspectionAt:   inspDone ? now : null,
      notes:                  closingNotes || p.notes,
      updatedAt:              now,
    });
    DB.audit(u.id, 'HotWorkPermit', id, 'UPDATE',
      { status: p.status }, { status: 'CLOSED', closedAt: now, postWorkInspectionDone: inspDone });

    toast('Hot Work Permit closed ✓', 'success');
    Modal.close();
    render(p.projectId);
  }

  /* ── cancelHWP ───────────────────────────────────────────────────────── */
  function cancelHWP(id) {
    if (!Auth.canDo('manageSafety')) { toast('Permission denied', 'error'); return; }
    const p = DB.find('hotWorkPermits', id);
    if (!p) return;
    if (p.status === 'CLOSED') { toast('Cannot cancel a closed permit', 'error'); return; }

    Modal.open('Cancel Permit', `
      <p>Cancel hot work permit <strong class="font-mono">${p.hwpCode}</strong>?</p>
      <p style="font-size:.875rem; color:var(--color-text-muted); margin-top:.5rem;">
        This will mark the permit as cancelled. This cannot be undone.
      </p>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem;">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Keep Permit</button>
        <button class="btn btn-danger" data-csp-onclick="ViewHotWork._doCancel('${id}')">Cancel Permit</button>
      </div>
    `, 'sm');
  }

  function _doCancel(id) {
    if (!Auth.canDo('manageSafety')) { toast('Permission denied', 'error'); return; }
    const p   = DB.find('hotWorkPermits', id);
    if (!p) return;
    const u   = Auth.currentUser();
    const now = new Date().toISOString();
    DB.update('hotWorkPermits', id, { status: 'CANCELLED', updatedAt: now });
    DB.audit(u.id, 'HotWorkPermit', id, 'UPDATE', { status: p.status }, { status: 'CANCELLED' });
    toast('Permit cancelled', 'success');
    Modal.close();
    render(p.projectId);
  }

  /* ── printHWP ────────────────────────────────────────────────────────── */
  function printHWP(id) {
    const p = DB.find('hotWorkPermits', id);
    if (!p) { toast('Permit not found', 'error'); return; }

    const project   = Projects.find(p.projectId);
    const requester = DB.find('users', p.requestedById);
    const issuer    = p.issuedById    ? DB.find('users', p.issuedById)               : null;
    const fireWatch = p.fireWatcherId ? DB.find('users', p.fireWatcherId)             : null;
    const inspector = p.postWorkInspectionById ? DB.find('users', p.postWorkInspectionById) : null;
    const wo        = p.workOrderId   ? WorkOrders.find(p.workOrderId)                : null;

    const precautions = Array.isArray(p.precautions) ? p.precautions : [];
    const precRows = DEFAULT_PRECAUTIONS.map((text, i) => {
      const checked = precautions.includes(text);
      return `<tr>
        <td style="width:30px; text-align:center;">${checked ? '☑' : '☐'}</td>
        <td>${i + 1}. ${text}</td>
      </tr>`;
    }).join('');

    const html = `<!DOCTYPE html>
<html><head>
<meta charset="utf-8"/>
<title>Hot Work Permit — ${p.hwpCode}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Arial, sans-serif; padding: 2rem; color: #1e293b; max-width: 800px; margin: 0 auto; }
  .header { border-bottom: 3px solid #ef4444; padding-bottom: 1rem; margin-bottom: 1.5rem; display:flex; justify-content:space-between; align-items:flex-start; }
  .header h1 { font-size: 1.25rem; color: #ef4444; margin:0; }
  .header .code { font-size: 1.5rem; font-weight:800; font-family:monospace; }
  .section { margin-bottom: 1.25rem; }
  .section-title { font-weight:700; font-size:.875rem; text-transform:uppercase; letter-spacing:.05em; color:#64748b; border-bottom:1px solid #e2e8f0; padding-bottom:.25rem; margin-bottom:.75rem; }
  .grid2 { display:grid; grid-template-columns:1fr 1fr; gap:1rem; }
  .field { margin-bottom:.5rem; }
  .field label { font-size:.75rem; color:#64748b; display:block; text-transform:uppercase; letter-spacing:.04em; }
  .field value, .field span { font-size:.9375rem; font-weight:600; display:block; }
  table { width:100%; border-collapse:collapse; font-size:.875rem; }
  td, th { padding:.4rem .6rem; border:1px solid #e2e8f0; vertical-align:top; }
  th { background:#f8fafc; font-size:.75rem; text-transform:uppercase; }
  .status-badge { display:inline-block; padding:.25rem .75rem; border-radius:999px; font-size:.875rem; font-weight:700; border:2px solid #ef4444; color:#ef4444; }
  .sig-row { display:grid; grid-template-columns:1fr 1fr 1fr; gap:2rem; margin-top:3rem; }
  .sig-box { border-top:2px solid #1e293b; padding-top:.5rem; font-size:.8125rem; color:#64748b; text-align:center; min-height:4rem; }
  .warning-header { background:#fef2f2; border:2px solid #ef4444; border-radius:6px; padding:.75rem 1rem; margin-bottom:1.5rem; font-weight:700; color:#ef4444; text-align:center; font-size:1.1rem; }
  @media print { body { padding:1rem; } }
</style>
</head><body>

<div class="warning-header">🔥 HOT WORK PERMIT — ${p.hwpCode}</div>

<div class="header">
  <div>
    <h1>Hot Work Permit</h1>
    <div style="font-size:.875rem; color:#64748b; margin-top:.25rem;">
      ${project ? `${project.projectCode} — ${project.title}` : ''}
      ${wo ? ` | Work Order: ${wo.workOrderCode}` : ''}
    </div>
  </div>
  <div style="text-align:right;">
    <div class="code">${p.hwpCode}</div>
    <span class="status-badge">${p.status}</span>
  </div>
</div>

<div class="section">
  <div class="section-title">Work Details</div>
  <div class="grid2">
    <div class="field"><label>Work Type</label><span>${WORK_TYPE_ICONS[p.workType] || ''} ${p.workType}</span></div>
    <div class="field"><label>Location</label><span>${p.location}</span></div>
    <div class="field"><label>Valid From</label><span>${fmtDateTime(p.validFrom)}</span></div>
    <div class="field"><label>Valid To</label><span>${fmtDateTime(p.validTo)}</span></div>
    <div class="field"><label>Clear Radius</label><span>${p.hotWorkAreaClearRadius || 10} metres</span></div>
    <div class="field"><label>Fire Extinguisher Verified</label><span>${p.fireExtinguisherVerified ? '☑ Yes' : '☐ No'}</span></div>
  </div>
  <div class="field" style="margin-top:.5rem;"><label>Description</label><span style="font-weight:400;">${p.description || '—'}</span></div>
  ${p.equipmentUsed ? `<div class="field"><label>Equipment / Tools</label><span style="font-weight:400;">${p.equipmentUsed}</span></div>` : ''}
</div>

<div class="section">
  <div class="section-title">Personnel</div>
  <div class="grid2">
    <div class="field"><label>Requested By</label><span>${requester?.fullName || '—'}</span></div>
    <div class="field"><label>Issued By</label><span>${issuer?.fullName || 'Not yet issued'}</span></div>
    <div class="field"><label>Fire Watch Person</label><span>${fireWatch?.fullName || 'Not assigned'}</span></div>
    ${inspector ? `<div class="field"><label>Post-Work Inspector</label><span>${inspector.fullName}</span></div>` : ''}
  </div>
</div>

<div class="section">
  <div class="section-title">Safety Precautions Checklist</div>
  <table>
    <tbody>${precRows}</tbody>
  </table>
</div>

${p.notes ? `<div class="section"><div class="section-title">Notes</div><p style="font-size:.875rem;">${p.notes}</p></div>` : ''}

${p.status === 'CLOSED' ? `
<div class="section">
  <div class="section-title">Closure</div>
  <div class="grid2">
    <div class="field"><label>Closed At</label><span>${fmtDateTime(p.closedAt)}</span></div>
    <div class="field"><label>Closed By</label><span>${DB.find('users', p.closedById)?.fullName || '—'}</span></div>
    <div class="field"><label>Post-Work Inspection Done</label><span>${p.postWorkInspectionDone ? '☑ Yes' : '☐ No'}</span></div>
  </div>
</div>` : ''}

<div class="sig-row">
  <div class="sig-box">
    <div style="margin-bottom:2rem;">Requestor Signature</div>
    <div>${requester?.fullName || ''}</div>
  </div>
  <div class="sig-box">
    <div style="margin-bottom:2rem;">Issuer Signature</div>
    <div>${issuer?.fullName || ''}</div>
  </div>
  <div class="sig-box">
    <div style="margin-bottom:2rem;">Fire Watcher Signature</div>
    <div>${fireWatch?.fullName || ''}</div>
  </div>
</div>

<div style="text-align:center; font-size:.75rem; color:#94a3b8; margin-top:2rem; border-top:1px solid #e2e8f0; padding-top:.75rem;">
  Printed: ${new Date().toLocaleString('en-ZA')}
  ${project ? ` | Project: ${project.projectCode}` : ''}
</div>

</body></html>`;

    const win = window.open('', '_blank');
    // A blocked pop-up returned null and the next line threw, so the button
    // appeared to do nothing at all. Tell the user what happened.
    if (!win) { toast('Pop-up blocked — please allow pop-ups for this site and try again', 'warning'); return; }
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
  }

  /* ── public API ──────────────────────────────────────────────────────── */
  return {
    render,
    openAddModal,
    createHWP,
    issueHWP,
    activateHWP,
    suspendHWP,
    closeHWP,
    cancelHWP,
    printHWP,
    _doClose,
    _doCancel,
  };
})();
