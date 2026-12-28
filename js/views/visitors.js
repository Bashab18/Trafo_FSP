/**
 * views/visitors.js — Site Visitor Register
 *
 * Log all site visitors with induction tracking, PPE issuance,
 * check-in / check-out timestamps, and a currently-on-site card.
 *
 * Table: visitors
 * Fields: id, visitCode, projectId, visitorName, organisation, designation,
 *         purposeOfVisit, vehicleNumber, hostUserId, inductionDone, inductionById,
 *         ppeIssued, ppeDetails, accessAreasAllowed, checkInAt, checkOutAt,
 *         securityBadgeNumber, idProofType, idProofRef, notes, createdAt, updatedAt
 */

const ViewVisitors = (() => {

  const PURPOSE_ICONS = {
    AUDIT:        '🔍',
    INSPECTION:   '📋',
    CLIENT_VISIT: '🏢',
    REGULATORY:   '⚖️',
    VENDOR:       '🛒',
    MEDIA:        '📷',
    TRAINING:     '🎓',
    OTHER:        '👤',
  };

  const PURPOSES = Object.keys(PURPOSE_ICONS);

  const ID_PROOF_TYPES = [
    'AADHAAR', 'PAN', 'PASSPORT', 'DRIVING_LICENSE', 'EMPLOYEE_ID', 'OTHER',
  ];

  /* ── Helpers ──────────────────────────────────────────────────────────── */

  function nowIso() { return new Date().toISOString(); }

  function nowLocalDT() {
    const d = new Date();
    return d.getFullYear() + '-'
      + String(d.getMonth() + 1).padStart(2, '0') + '-'
      + String(d.getDate()).padStart(2, '0') + 'T'
      + String(d.getHours()).padStart(2, '0') + ':'
      + String(d.getMinutes()).padStart(2, '0');
  }

  function fmtDT(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  }

  function fmtTime(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleTimeString('en-IN', { timeStyle: 'short' });
  }

  function userName(userId) {
    if (!userId) return '—';
    const u = DB.find('users', userId);
    return u ? u.fullName : '—';
  }

  function purposeLabel(p) {
    return (PURPOSE_ICONS[p] || '') + ' ' + (p || '').replace(/_/g, ' ');
  }

  function normVisitor(v) {
    return {
      ...v,
      visitCode:      v.visitCode      ?? v.badgeNo,
      checkInAt:      v.checkInAt      ?? v.entryTime,
      purposeOfVisit: v.purposeOfVisit ?? v.purpose,
      hostUserId:     v.hostUserId     ?? v.escortedById,
      inductionDone:  v.inductionDone  ?? v.inductionCompleted,
    };
  }

  function visitorsForProject(projectId) {
    return DB.filter('visitors', v => v.projectId === projectId)
      .map(normVisitor)
      .sort((a, b) => String(b.checkInAt || '').localeCompare(String(a.checkInAt || '')));
  }

  function onSiteVisitors(projectId) {
    return visitorsForProject(projectId).filter(v => !v.checkOutAt);
  }

  function nextVisitCode() {
    const all  = DB.all('visitors');
    const nums = all
      .map(v => parseInt((v.visitCode || '').replace('VIS-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'VIS-' + String(next).padStart(3, '0');
  }

  function activeUsers() {
    return DB.all('users').filter(u => u.isActive !== false);
  }

  /* ── On-site pulsing badge ────────────────────────────────────────────── */

  function onSiteBadge() {
    return `<span style="
      display:inline-flex; align-items:center; gap:.35rem;
      background:#dcfce7; color:#16a34a; font-size:.72rem; font-weight:700;
      padding:.15rem .55rem; border-radius:99px; border:1px solid #86efac;
      animation: vis-pulse 1.8s ease-in-out infinite;">
      <span style="width:6px;height:6px;background:#16a34a;border-radius:50%;display:inline-block;"></span>ON SITE
    </span>
    <style>
      @keyframes vis-pulse {
        0%,100% { opacity:1; }
        50% { opacity:.55; }
      }
    </style>`;
  }

  /* ── Currently on-site card ───────────────────────────────────────────── */

  function renderOnSiteCard(projectId) {
    const onSite = onSiteVisitors(projectId);
    if (onSite.length === 0) {
      return `<div style="border:2px solid var(--color-border); border-radius:8px; background:var(--color-bg-alt); padding:1rem; margin-bottom:1.5rem; color:var(--color-text-muted); font-size:.9rem;">
        🟢 Currently On Site — <strong>0</strong> visitor(s)
        <span style="margin-left:.5rem; font-size:.82rem;">All visitors have checked out.</span>
      </div>`;
    }
    const rows = onSite.map(v => `
      <div style="display:flex; align-items:center; justify-content:space-between; padding:.45rem 0; border-bottom:1px solid #bbf7d0; flex-wrap:wrap; gap:.5rem;">
        <div>
          <span style="font-weight:600">${escHtml(v.visitorName)}</span>
          <span style="color:#166534; margin-left:.4rem; font-size:.85rem;">${escHtml(v.organisation || '—')}</span>
          <span style="margin-left:.5rem; font-size:.82rem;">${purposeLabel(v.purposeOfVisit)}</span>
          <span style="margin-left:.5rem; font-size:.78rem; color:#166534;">In: ${fmtTime(v.checkInAt)}</span>
          <span style="margin-left:.4rem; font-size:.78rem; color:#166534;">Host: ${userName(v.hostUserId)}</span>
        </div>
        <button class="btn btn-sm btn-outline" style="border-color:#16a34a; color:#16a34a;" data-csp-onclick="ViewVisitors.checkOut('${v.id}')">Check Out</button>
      </div>`).join('');
    return `<div style="border:2px solid var(--color-success); border-radius:8px; background:#f0fdf4; padding:1rem; margin-bottom:1.5rem;">
      <div style="font-weight:700; color:var(--color-success); margin-bottom:.5rem;">
        🟢 Currently On Site — ${onSite.length} visitor(s)
      </div>
      ${rows}
    </div>`;
  }

  /* ── Visitor table rows ───────────────────────────────────────────────── */

  function renderVisitorRows(list) {
    if (list.length === 0) {
      return `<tr><td colspan="9"><div class="empty-state"><p>No visitors logged for this project.</p></div></td></tr>`;
    }
    const canDelete = Auth.can(['ADMIN']);
    return list.map(v => `
      <tr>
        <td><span class="font-mono" style="font-size:.82rem">${escHtml(v.visitCode || '—')}</span></td>
        <td style="font-weight:500">${escHtml(v.visitorName)}</td>
        <td style="font-size:.85rem">${escHtml(v.organisation || '—')}</td>
        <td style="font-size:.82rem">${purposeLabel(v.purposeOfVisit)}</td>
        <td style="font-size:.82rem">${fmtDT(v.checkInAt)}</td>
        <td style="font-size:.82rem">${v.checkOutAt ? fmtDT(v.checkOutAt) : onSiteBadge()}</td>
        <td style="font-size:.82rem">${escHtml(userName(v.hostUserId))}</td>
        <td>
          <div style="display:flex; gap:.25rem; flex-wrap:wrap; font-size:.75rem">
            ${v.inductionDone ? '<span class="badge badge-success">Inducted</span>' : '<span class="badge badge-warning">No Induction</span>'}
            ${v.ppeIssued ? '<span class="badge badge-info">PPE Issued</span>' : ''}
          </div>
        </td>
        <td>
          <div style="display:flex; gap:.35rem; flex-wrap:wrap">
            ${!v.checkOutAt ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewVisitors.checkOut('${v.id}')">Check Out</button>` : ''}
            ${canDelete ? `<button class="btn btn-sm btn-danger" data-csp-onclick="ViewVisitors.deleteVisitor('${v.id}')">Delete</button>` : ''}
          </div>
        </td>
      </tr>`).join('');
  }

  /* ── Project picker ───────────────────────────────────────────────────── */

  function renderPicker() {
    setBreadcrumb([{ label: 'Visitor Register' }]);
    const projects  = Projects.all();
    const allVis    = DB.all('visitors');

    if (projects.length === 0) {
      renderMain(`
        <div class="page-header">
          <div>
            <div class="page-title">Site Visitor Register</div>
            <div class="page-sub">Log and track all site visitors with induction status</div>
          </div>
        </div>
        <div class="empty-state"><p>No projects found. Create a project first.</p></div>
      `);
      return;
    }

    const rows = projects.map(p => {
      const projVis = allVis.filter(v => v.projectId === p.id);
      const onSite  = projVis.filter(v => !v.checkOutAt).length;
      return `<tr style="cursor:pointer" data-csp-onclick="ViewVisitors.render('${p.id}')">
        <td><span class="font-mono" style="font-size:.82rem">${escHtml(p.projectCode || '—')}</span></td>
        <td style="font-weight:500">${escHtml(p.title)}</td>
        <td style="font-size:.85rem">${escHtml(p.clientName || '—')}</td>
        <td style="font-size:.85rem">${escHtml(p.substationName || '—')}</td>
        <td style="text-align:center"><span class="badge badge-outline">${projVis.length}</span></td>
        <td style="text-align:center">
          ${onSite > 0
            ? `<span class="badge badge-success" style="animation:vis-pulse 1.8s ease-in-out infinite">${onSite} On Site</span>`
            : `<span class="badge badge-outline" style="color:var(--color-text-muted)">0</span>`}
        </td>
        <td><button class="btn btn-sm btn-primary">View Register</button></td>
      </tr>`;
    }).join('');

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Site Visitor Register</div>
          <div class="page-sub">Log and track all site visitors — select a project</div>
        </div>
      </div>
      <style>@keyframes vis-pulse { 0%,100%{opacity:1}50%{opacity:.55} }</style>
      <div class="card" style="padding:0; overflow-x:auto">
        <table class="data-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Project</th>
              <th>Client</th>
              <th>Substation</th>
              <th style="text-align:center">Total Visitors</th>
              <th style="text-align:center">Currently On Site</th>
              <th></th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `);
  }

  /* ── Project visitor log ──────────────────────────────────────────────── */

  function renderForProject(projectId) {
    const project = Projects.find(projectId);
    if (!project) { toast('Project not found', 'error'); renderPicker(); return; }

    setBreadcrumb([
      { label: 'Visitor Register', href: '#visitors' },
      { label: project.projectCode || project.title },
    ]);

    const list = visitorsForProject(projectId);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Visitor Register — ${escHtml(project.projectCode || project.title)}</div>
          <div class="page-sub">${escHtml(project.clientName || '')}${project.substationName ? ' · ' + escHtml(project.substationName) : ''}</div>
        </div>
        <div style="display:flex; gap:.5rem; flex-wrap:wrap">
          <button class="btn btn-outline" data-csp-onclick="ViewVisitors.printVisitorLog('${projectId}')">🖨 Print Log</button>
          <button class="btn btn-outline btn-danger-soft" data-csp-onclick="ViewVisitors.checkOutAll('${projectId}')">Check Out All</button>
          <button class="btn btn-primary" data-csp-onclick="ViewVisitors.openAddModal('${projectId}')">+ Register Visitor</button>
        </div>
      </div>

      ${renderOnSiteCard(projectId)}

      <div class="card" style="padding:0; overflow-x:auto">
        <table class="data-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Visitor</th>
              <th>Organisation</th>
              <th>Purpose</th>
              <th>Check In</th>
              <th>Check Out</th>
              <th>Host</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>${renderVisitorRows(list)}</tbody>
        </table>
      </div>
    `);
  }

  /* ── Main render (public) ─────────────────────────────────────────────── */

  function render(projectId) {
    if (projectId) { renderForProject(projectId); return; }
    renderPicker();
  }

  /* ── Add modal ────────────────────────────────────────────────────────── */

  function openAddModal(projectId) {
    const project = Projects.find(projectId);
    if (!project) { toast('Project not found', 'error'); return; }
    const users = activeUsers();

    const userOptions = users.map(u =>
      `<option value="${u.id}">${escHtml(u.fullName)}</option>`
    ).join('');

    Modal.open(`Register Visitor — ${escHtml(project.projectCode || project.title)}`, `
      <form id="vis-add-form">
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="vis-name" class="form-label">Visitor Name *</label>
            <input id="vis-name" class="form-control" type="text" placeholder="Full name" required>
          </div>
          <div class="form-group">
            <label for="vis-org" class="form-label">Organisation *</label>
            <input id="vis-org" class="form-control" type="text" placeholder="Company or organisation" required>
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="vis-desig" class="form-label">Designation</label>
            <input id="vis-desig" class="form-control" type="text" placeholder="Job title / designation">
          </div>
          <div class="form-group">
            <label for="vis-purpose" class="form-label">Purpose of Visit *</label>
            <select id="vis-purpose" class="form-control" required>
              <option value="">Select purpose</option>
              ${PURPOSES.map(p => `<option value="${p}">${purposeLabel(p)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="vis-vehicle" class="form-label">Vehicle Number</label>
            <input id="vis-vehicle" class="form-control" type="text" placeholder="e.g. MH12AB1234">
          </div>
          <div class="form-group">
            <label for="vis-host" class="form-label">Host / Responsible Person *</label>
            <select id="vis-host" class="form-control" required>
              <option value="">Select host</option>
              ${userOptions}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="vis-checkin" class="form-label">Check-In Date &amp; Time *</label>
          <input id="vis-checkin" class="form-control" type="datetime-local" value="${nowLocalDT()}" required>
        </div>

        <div style="border:1px solid var(--color-border-light); border-radius:6px; padding:.75rem; margin-bottom:1rem">
          <div class="form-group" style="margin-bottom:.5rem">
            <label style="display:flex; align-items:center; gap:.5rem; cursor:pointer; font-weight:500;">
              <input type="checkbox" id="vis-induction" data-csp-onchange="ViewVisitors._toggleInduction()">
              Induction Completed
            </label>
          </div>
          <div id="vis-induction-group" style="display:none" class="form-group" style="margin-bottom:0">
            <label for="vis-induction-by" class="form-label">Induction Conducted By</label>
            <select id="vis-induction-by" class="form-control">
              <option value="">Select person</option>
              ${userOptions}
            </select>
          </div>
        </div>

        <div style="border:1px solid var(--color-border-light); border-radius:6px; padding:.75rem; margin-bottom:1rem">
          <div class="form-group" style="margin-bottom:.5rem">
            <label style="display:flex; align-items:center; gap:.5rem; cursor:pointer; font-weight:500;">
              <input type="checkbox" id="vis-ppe" data-csp-onchange="ViewVisitors._togglePPE()">
              PPE Issued
            </label>
          </div>
          <div id="vis-ppe-group" style="display:none" class="form-group" style="margin-bottom:0">
            <label for="vis-ppe-details" class="form-label">PPE Details</label>
            <input id="vis-ppe-details" class="form-control" type="text" placeholder="e.g. Hard hat, safety boots, vest">
          </div>
        </div>

        <div class="form-group">
          <label for="vis-access" class="form-label">Access Areas Allowed</label>
          <input id="vis-access" class="form-control" type="text" placeholder="e.g. Control room, switchyard — no transformer bay">
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="vis-id-type" class="form-label">ID Proof Type</label>
            <select id="vis-id-type" class="form-control">
              <option value="">— Not captured —</option>
              ${ID_PROOF_TYPES.map(t => `<option value="${t}">${t.replace(/_/g, ' ')}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="vis-id-ref" class="form-label">ID Proof Reference</label>
            <input id="vis-id-ref" class="form-control" type="text" placeholder="ID number or reference">
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="vis-badge" class="form-label">Security Badge Number</label>
            <input id="vis-badge" class="form-control" type="text" placeholder="Issued badge number">
          </div>
        </div>
        <div class="form-group">
          <label for="vis-notes" class="form-label">Notes</label>
          <textarea id="vis-notes" class="form-control" rows="2" placeholder="Any additional notes…"></textarea>
        </div>
        <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Check In Visitor</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('vis-add-form').addEventListener('submit', e => {
      e.preventDefault();
      createVisitor(projectId);
    });
  }

  function _toggleInduction() {
    const checked = document.getElementById('vis-induction')?.checked;
    const grp     = document.getElementById('vis-induction-group');
    if (grp) grp.style.display = checked ? '' : 'none';
  }

  function _togglePPE() {
    const checked = document.getElementById('vis-ppe')?.checked;
    const grp     = document.getElementById('vis-ppe-group');
    if (grp) grp.style.display = checked ? '' : 'none';
  }

  /* ── Create visitor ───────────────────────────────────────────────────── */

  function createVisitor(projectId) {
    const visitorName  = document.getElementById('vis-name')?.value?.trim();
    const organisation = document.getElementById('vis-org')?.value?.trim();
    const designation  = document.getElementById('vis-desig')?.value?.trim() || null;
    const purpose      = document.getElementById('vis-purpose')?.value;
    const vehicle      = document.getElementById('vis-vehicle')?.value?.trim() || null;
    const hostUserId   = document.getElementById('vis-host')?.value || null;
    const checkInRaw   = document.getElementById('vis-checkin')?.value;
    const inductionDone = document.getElementById('vis-induction')?.checked || false;
    const inductionById = inductionDone ? (document.getElementById('vis-induction-by')?.value || null) : null;
    const ppeIssued    = document.getElementById('vis-ppe')?.checked || false;
    const ppeDetails   = ppeIssued ? (document.getElementById('vis-ppe-details')?.value?.trim() || null) : null;
    const access       = document.getElementById('vis-access')?.value?.trim() || null;
    const idProofType  = document.getElementById('vis-id-type')?.value || null;
    const idProofRef   = document.getElementById('vis-id-ref')?.value?.trim() || null;
    const badgeNum     = document.getElementById('vis-badge')?.value?.trim() || null;
    const notes        = document.getElementById('vis-notes')?.value?.trim() || null;

    if (!visitorName || !organisation || !purpose || !hostUserId || !checkInRaw) {
      toast('Fill all required fields', 'error');
      return;
    }

    const u   = Auth.currentUser();
    const now = nowIso();
    const data = {
      visitCode:          nextVisitCode(),
      projectId,
      visitorName,
      organisation,
      designation,
      purposeOfVisit:     purpose,
      vehicleNumber:      vehicle,
      hostUserId,
      inductionDone,
      inductionById,
      ppeIssued,
      ppeDetails,
      accessAreasAllowed: access,
      checkInAt:          new Date(checkInRaw).toISOString(),
      checkOutAt:         null,
      securityBadgeNumber: badgeNum,
      idProofType:        idProofType || null,
      idProofRef,
      notes,
      createdAt:          now,
      updatedAt:          now,
    };

    const inserted = DB.insert('visitors', data);
    DB.audit(u.id, 'Visitor', inserted.id, 'CHECK_IN', null, data);
    toast('Visitor checked in ✓', 'success');
    Modal.close();
    renderForProject(projectId);
  }

  /* ── Check out ────────────────────────────────────────────────────────── */

  function checkOut(visitorId) {
    const v = DB.find('visitors', visitorId);
    if (!v) { toast('Visitor record not found', 'error'); return; }
    if (v.checkOutAt) { toast('Visitor already checked out', 'info'); return; }

    const u   = Auth.currentUser();
    const now = nowIso();
    const prev  = { checkOutAt: null };
    const patch = { checkOutAt: now, updatedAt: now };
    DB.update('visitors', visitorId, patch);
    DB.audit(u.id, 'Visitor', visitorId, 'CHECK_OUT', prev, patch);
    toast('Visitor checked out', 'success');
    renderForProject(v.projectId);
  }

  /* ── Check out all ────────────────────────────────────────────────────── */

  function checkOutAll(projectId) {
    const onSite = onSiteVisitors(projectId);
    if (onSite.length === 0) {
      toast('No visitors currently on site', 'info');
      return;
    }
    Modal.confirmDanger('Check out all visitors?', `Check out all ${onSite.length} visitor(s) currently on site?`, () => {
      onSite.forEach(v => {
        const u   = Auth.currentUser();
        const now = nowIso();
        DB.update('visitors', v.id, { checkOutAt: now, updatedAt: now });
        DB.audit(u.id, 'Visitor', v.id, 'CHECK_OUT', { checkOutAt: null }, { checkOutAt: now });
      });
      toast(`${onSite.length} visitor(s) checked out`, 'success');
      renderForProject(projectId);
    }, 'Check Out All');
  }

  /* ── Delete ───────────────────────────────────────────────────────────── */

  function deleteVisitor(id) {
    if (!Auth.can(['ADMIN'])) {
      toast('Only Admin can delete visitor records', 'error');
      return;
    }
    const v = DB.find('visitors', id);
    if (!v) return;
    Modal.open('Delete Visitor Record', `
      <div class="alert alert-warning" style="margin-bottom:1rem">
        <strong>Warning:</strong> This action cannot be undone.
      </div>
      <p>Delete visitor record <strong>${escHtml(v.visitCode || v.badgeNo || '—')} — ${escHtml(v.visitorName)}</strong>?</p>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1.25rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger" data-csp-onclick="ViewVisitors._confirmDelete('${id}')">Delete</button>
      </div>
    `, 'sm');
  }

  function _confirmDelete(id) {
    const v = DB.find('visitors', id);
    if (!v) return;
    const projectId = v.projectId;
    const u = Auth.currentUser();
    DB.delete('visitors', id);
    DB.audit(u.id, 'Visitor', id, 'DELETE', v, null);
    toast('Visitor record deleted', 'success');
    Modal.close();
    renderForProject(projectId);
  }

  /* ── Print visitor log ────────────────────────────────────────────────── */

  function printVisitorLog(projectId) {
    const project = Projects.find(projectId);
    if (!project) { toast('Project not found', 'error'); return; }

    const today    = new Date().toLocaleDateString('en-IN', { dateStyle: 'long' });
    const list     = visitorsForProject(projectId);
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayList = list.filter(v => v.checkInAt && v.checkInAt.slice(0, 10) === todayStr);
    const printList = todayList.length > 0 ? todayList : list;

    const tableRows = printList.map((v, i) => `
      <tr>
        <td style="text-align:center">${i + 1}</td>
        <td>${escHtml(v.visitCode)}</td>
        <td>${escHtml(v.visitorName)}</td>
        <td>${escHtml(v.organisation || '—')}</td>
        <td>${escHtml(v.designation || '—')}</td>
        <td>${(v.purposeOfVisit || '').replace(/_/g, ' ')}</td>
        <td>${escHtml(userName(v.hostUserId))}</td>
        <td>${v.inductionDone ? 'Yes' : 'No'}</td>
        <td>${v.ppeIssued ? 'Yes' : 'No'}</td>
        <td>${escHtml(v.idProofType || '—')}</td>
        <td>${escHtml(v.idProofRef || '—')}</td>
        <td>${escHtml(v.securityBadgeNumber || '—')}</td>
        <td>${fmtDT(v.checkInAt)}</td>
        <td>${v.checkOutAt ? fmtDT(v.checkOutAt) : 'ON SITE'}</td>
        <td style="width:80px">&nbsp;</td>
      </tr>`).join('');

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Visitor Register — ${escHtml(project.projectCode || project.title)}</title>
  <style>
    body { font-family: Arial, sans-serif; font-size: 9pt; margin: 15mm; color: #111; }
    h1 { font-size: 14pt; margin: 0 0 2px; }
    h2 { font-size: 11pt; margin: 0 0 8px; color: #555; }
    .meta { display: flex; gap: 2rem; font-size: 8pt; color: #555; margin-bottom: 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 7.5pt; }
    th { background: #1e3a5f; color: #fff; padding: 4px 5px; text-align: left; font-size: 7.5pt; }
    td { padding: 4px 5px; border-bottom: 1px solid #ddd; vertical-align: top; }
    tr:nth-child(even) td { background: #f7f9fc; }
    .footer { margin-top: 12px; font-size: 7.5pt; color: #888; display: flex; justify-content: space-between; }
    @media print { @page { size: A3 landscape; margin: 10mm; } }
  </style>
</head>
<body>
  <h1>Site Visitor Register</h1>
  <h2>${escHtml(project.title)}${project.substationName ? ' — ' + escHtml(project.substationName) : ''}</h2>
  <div class="meta">
    <span>Project: <strong>${escHtml(project.projectCode || '—')}</strong></span>
    <span>Client: <strong>${escHtml(project.clientName || '—')}</strong></span>
    <span>Date: <strong>${today}</strong></span>
    <span>Total visitors shown: <strong>${printList.length}</strong></span>
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Code</th>
        <th>Visitor Name</th>
        <th>Organisation</th>
        <th>Designation</th>
        <th>Purpose</th>
        <th>Host</th>
        <th>Induction</th>
        <th>PPE</th>
        <th>ID Type</th>
        <th>ID Ref</th>
        <th>Badge No.</th>
        <th>Check In</th>
        <th>Check Out</th>
        <th>Signature</th>
      </tr>
    </thead>
    <tbody>${tableRows || '<tr><td colspan="15" style="text-align:center;padding:12px;color:#888">No visitors recorded.</td></tr>'}</tbody>
  </table>
  <div class="footer">
    <span>Printed: ${new Date().toLocaleString('en-IN')}</span>
    <span>${escHtml(project.projectCode || '')} — Visitor Register</span>
  </div>
</body>
</html>`;

    const win = window.open('', '_blank');
    if (!win) { toast('Popup blocked — please allow popups for this site', 'error'); return; }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 400);
  }

  /* ── Escape HTML utility ──────────────────────────────────────────────── */

  function escHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ── Public API ───────────────────────────────────────────────────────── */

  return {
    render,
    openAddModal,
    createVisitor,
    checkOut,
    checkOutAll,
    deleteVisitor,
    printVisitorLog,
    _toggleInduction,
    _togglePPE,
    _confirmDelete,
  };

})();
