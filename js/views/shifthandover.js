/**
 * views/shifthandover.js — End-of-Shift Handover Log
 *
 * Tracks what happened each shift and what is outstanding for the incoming team.
 * Supports DRAFT → HANDED_OVER → ACKNOWLEDGED workflow with full audit trail.
 *
 * Table: shiftHandovers
 * Fields: id, handoverCode, projectId, workOrderId, shiftType, shiftDate,
 *         handingOverById, takingOverById, weatherSummary, workCompleted,
 *         workInProgress, outstandingWork, safetyStatus, isolationsInPlace,
 *         equipmentStatus, incidentsOccurred, incidentDetails, materialsUsed,
 *         manpowerCount, notes, status, acknowledgedAt, createdAt, updatedAt
 */

const ViewShiftHandover = (() => {

  const SHIFT_TYPES = ['DAY', 'NIGHT', 'GENERAL'];

  const SHIFT_ICONS = {
    DAY:     '☀️',
    NIGHT:   '🌙',
    GENERAL: '🔄',
  };

  const SAFETY_STATUSES = ['CLEAR', 'CAUTION', 'HAZARD_PRESENT'];

  const HANDOVER_STATUSES = ['DRAFT', 'HANDED_OVER', 'ACKNOWLEDGED'];

  /* ── Helpers ─────────────────────────────────────────────────────────── */

  function nowIso() { return new Date().toISOString(); }

  function todayStr() { return new Date().toISOString().slice(0, 10); }

  function fmtDate(str) {
    if (!str) return '—';
    return new Date(str).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  function fmtDateTime(str) {
    if (!str) return '—';
    return new Date(str).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  }

  function userName(userId) {
    if (!userId) return '—';
    const u = DB.find('users', userId);
    return u ? u.fullName : '—';
  }

  function nextHandoverCode() {
    const all = DB.all('shiftHandovers');
    const nums = all
      .map(h => parseInt((h.handoverCode || '').replace('SHO-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'SHO-' + String(next).padStart(3, '0');
  }

  function safetyBadge(status) {
    const map = {
      CLEAR:           '<span class="badge badge-success">CLEAR</span>',
      CAUTION:         '<span class="badge badge-warning">CAUTION</span>',
      HAZARD_PRESENT:  '<span class="badge badge-danger">HAZARD PRESENT</span>',
    };
    return map[status] || `<span class="badge badge-outline">${status || '—'}</span>`;
  }

  function statusBadge(status) {
    const map = {
      DRAFT:       '<span class="badge badge-outline">DRAFT</span>',
      HANDED_OVER: '<span class="badge badge-warning">HANDED OVER</span>',
      ACKNOWLEDGED:'<span class="badge badge-success">ACKNOWLEDGED</span>',
    };
    return map[status] || `<span class="badge badge-outline">${status || '—'}</span>`;
  }

  function handoversForProject(projectId) {
    return DB.filter('shiftHandovers', h => h.projectId === projectId)
      .sort((a, b) => String(b.shiftDate || '').localeCompare(String(a.shiftDate || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  function woOptions(projectId, selectedId) {
    const wos = DB.filter('workOrders', w => w.projectId === projectId);
    return `<option value="">— None —</option>` +
      wos.map(w => `<option value="${w.id}" ${selectedId === w.id ? 'selected' : ''}>${w.workOrderCode}</option>`).join('');
  }

  function userOptions(selectedId) {
    const users = DB.all('users').filter(u => u.isActive);
    return `<option value="">— None —</option>` +
      users.map(u => `<option value="${u.id}" ${u.id === selectedId ? 'selected' : ''}>${u.fullName}</option>`).join('');
  }

  function section(label, value) {
    if (!value) return '';
    return `<div style="margin-bottom:1rem">
      <div style="font-size:.75rem; font-weight:600; text-transform:uppercase; letter-spacing:.04em; color:var(--color-text-muted); margin-bottom:.3rem">${label}</div>
      <div style="white-space:pre-wrap; font-size:.9rem; line-height:1.6; background:var(--color-bg-alt); border-radius:6px; padding:.65rem .85rem; border:1px solid var(--color-border-light)">${value}</div>
    </div>`;
  }

  /* ── Public: render ──────────────────────────────────────────────────── */

  function render(projectId) {
    if (projectId) { renderForProject(projectId); return; }
    renderPicker();
  }

  /* ── Project picker ──────────────────────────────────────────────────── */

  function renderPicker() {
    setBreadcrumb([{ label: 'Shift Handovers' }]);
    const projects = Projects.all();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Shift Handover Log</div>
          <div class="page-sub">End-of-shift handover records — select a project to view or add handovers</div>
        </div>
      </div>

      ${projects.length === 0
        ? `<div class="empty-state"><p>No projects found. Create a project first.</p></div>`
        : `<div class="card" style="padding:0; overflow-x:auto">
            <table class="data-table">
              <thead><tr>
                <th>Project</th>
                <th>Client</th>
                <th>Status</th>
                <th style="text-align:center">Handovers</th>
                <th style="text-align:center">Pending ACK</th>
                <th>Latest Handover</th>
                <th>Actions</th>
              </tr></thead>
              <tbody>
                ${projects.map(p => {
                  const hlist   = handoversForProject(p.id);
                  const pending = hlist.filter(h => h.status === 'HANDED_OVER').length;
                  const latest  = hlist.length > 0 ? fmtDate(hlist[0].shiftDate) : '—';
                  return `<tr>
                    <td>
                      <div style="font-weight:600; cursor:pointer; color:var(--color-primary)"
                           data-csp-onclick="ViewShiftHandover.render('${p.id}')">${p.projectCode}</div>
                      <div style="font-size:.8rem; color:var(--color-text-muted)">${p.title}</div>
                    </td>
                    <td style="font-size:.85rem">${p.clientName || '—'}</td>
                    <td>${statusBadge(p.status)}</td>
                    <td style="text-align:center; font-weight:600">${hlist.length}</td>
                    <td style="text-align:center">
                      ${pending > 0
                        ? `<span class="badge badge-warning">${pending}</span>`
                        : `<span style="color:var(--color-text-muted)">0</span>`}
                    </td>
                    <td style="font-size:.85rem">${latest}</td>
                    <td>
                      <div style="display:flex; gap:.4rem">
                        <button class="btn btn-sm btn-outline" data-csp-onclick="ViewShiftHandover.render('${p.id}')">Open →</button>
                        <button class="btn btn-sm btn-primary" data-csp-onclick="ViewShiftHandover.openAddModal('${p.id}')">+ Handover</button>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`}
    `);
  }

  /* ── Timeline for a project ──────────────────────────────────────────── */

  function renderForProject(projectId) {
    const project = Projects.find(projectId);
    if (!project) { toast('Project not found', 'danger'); render(); return; }

    const handovers = handoversForProject(projectId);
    const u = Auth.currentUser();

    setBreadcrumb([
      { label: 'Shift Handovers', href: '/shifthandover' },
      { label: project.projectCode },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Shift Handovers — ${project.projectCode}</div>
          <div class="page-sub">${project.title}${project.clientName ? ' · ' + project.clientName : ''}${project.substationName ? ' · ' + project.substationName : ''}</div>
        </div>
        <div style="display:flex; gap:.5rem">
          <button class="btn btn-outline" data-csp-onclick="ViewShiftHandover.render()">← All Projects</button>
          <button class="btn btn-primary" data-csp-onclick="ViewShiftHandover.openAddModal('${projectId}')">+ New Handover</button>
        </div>
      </div>

      ${handovers.length === 0
        ? `<div class="empty-state">
             <p>No shift handovers recorded for this project yet.</p>
             <button class="btn btn-primary" style="margin-top:.75rem" data-csp-onclick="ViewShiftHandover.openAddModal('${projectId}')">+ Create First Handover</button>
           </div>`
        : `<div style="display:flex; flex-direction:column; gap:1rem">
             ${handovers.map(h => {
               const isDraft      = h.status === 'DRAFT';
               const isHandedOver = h.status === 'HANDED_OVER';
               const shiftIcon    = SHIFT_ICONS[h.shiftType] || '';
               return `<div class="card" style="padding:1.25rem; border-left:4px solid ${h.safetyStatus === 'HAZARD_PRESENT' ? 'var(--color-danger)' : h.safetyStatus === 'CAUTION' ? 'var(--color-warning)' : 'var(--color-success)'}">
                 <div style="display:flex; flex-wrap:wrap; align-items:flex-start; gap:1rem; justify-content:space-between">
                   <div style="flex:1; min-width:200px">
                     <div style="display:flex; align-items:center; gap:.6rem; flex-wrap:wrap; margin-bottom:.4rem">
                       <span style="font-size:1.25rem">${shiftIcon}</span>
                       <span class="font-mono" style="font-size:.82rem; color:var(--color-text-muted)">${h.handoverCode || '—'}</span>
                       <span style="font-weight:700; font-size:1rem">${fmtDate(h.shiftDate)}</span>
                       <span class="badge badge-outline">${h.shiftType}</span>
                       ${safetyBadge(h.safetyStatus)}
                       ${statusBadge(h.status)}
                     </div>
                     <div style="display:flex; gap:1.25rem; flex-wrap:wrap; font-size:.85rem; color:var(--color-text-muted)">
                       <span>Handing Over: <strong style="color:inherit">${userName(h.handingOverById)}</strong></span>
                       ${h.takingOverById ? `<span>Taking Over: <strong style="color:inherit">${userName(h.takingOverById)}</strong></span>` : ''}
                       ${h.manpowerCount != null ? `<span>👷 ${h.manpowerCount} workers</span>` : ''}
                       ${h.incidentsOccurred ? `<span class="badge badge-danger" style="font-size:.75rem">⚠ Incident Recorded</span>` : ''}
                     </div>
                   </div>
                   <div style="display:flex; gap:.4rem; flex-wrap:wrap; align-items:flex-start">
                     <button class="btn btn-sm btn-outline" data-csp-onclick="ViewShiftHandover.renderDetail('${h.id}')">View</button>
                     ${isDraft ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewShiftHandover.openEditModal('${h.id}')">Edit</button>` : ''}
                     ${isDraft ? `<button class="btn btn-sm btn-primary" data-csp-onclick="ViewShiftHandover.handOver('${h.id}')">Hand Over</button>` : ''}
                     ${isHandedOver ? `<button class="btn btn-sm btn-primary" data-csp-onclick="ViewShiftHandover.acknowledge('${h.id}')">Acknowledge</button>` : ''}
                     <button class="btn btn-sm btn-outline" data-csp-onclick="ViewShiftHandover.printHandover('${h.id}')">🖨 Print</button>
                   </div>
                 </div>
               </div>`;
             }).join('')}
           </div>`}
    `);
  }

  /* ── Detail view ─────────────────────────────────────────────────────── */

  function renderDetail(handoverId) {
    const h = DB.find('shiftHandovers', handoverId);
    if (!h) { toast('Handover record not found', 'danger'); render(); return; }

    const project = Projects.find(h.projectId);
    const wo      = h.workOrderId ? WorkOrders.find(h.workOrderId) : null;
    const u       = Auth.currentUser();

    setBreadcrumb([
      { label: 'Shift Handovers', href: '/shifthandover' },
      { label: project ? project.projectCode : h.projectId, href: `/shifthandover/${h.projectId}` },
      { label: h.handoverCode || '—' },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">${SHIFT_ICONS[h.shiftType] || ''} ${h.handoverCode || '—'} —${fmtDate(h.shiftDate)}</div>
          <div class="page-sub">${project ? project.projectCode + ' · ' + project.title : h.projectId}${wo ? ' · WO: ' + wo.workOrderCode : ''}</div>
        </div>
        <div style="display:flex; gap:.5rem; flex-wrap:wrap">
          <button class="btn btn-outline" data-csp-onclick="ViewShiftHandover.render('${h.projectId}')">← Back</button>
          <button class="btn btn-outline" data-csp-onclick="ViewShiftHandover.printHandover('${h.id}')">🖨 Print</button>
          ${h.status === 'DRAFT' ? `<button class="btn btn-outline" data-csp-onclick="ViewShiftHandover.openEditModal('${h.id}')">Edit</button>` : ''}
          ${h.status === 'DRAFT' ? `<button class="btn btn-primary" data-csp-onclick="ViewShiftHandover.handOver('${h.id}')">Hand Over</button>` : ''}
          ${h.status === 'HANDED_OVER' ? `<button class="btn btn-primary" data-csp-onclick="ViewShiftHandover.acknowledge('${h.id}')">Acknowledge Handover</button>` : ''}
        </div>
      </div>

      <div style="display:flex; gap:.5rem; align-items:center; flex-wrap:wrap; margin-bottom:1.25rem">
        ${statusBadge(h.status)}
        ${safetyBadge(h.safetyStatus)}
        <span class="badge badge-outline">${SHIFT_ICONS[h.shiftType] || ''} ${h.shiftType}</span>
        ${h.acknowledgedAt ? `<span style="font-size:.82rem; color:var(--color-text-muted)">Acknowledged ${fmtDateTime(h.acknowledgedAt)}</span>` : ''}
        ${h.incidentsOccurred ? `<span class="badge badge-danger">⚠ Incident Recorded</span>` : ''}
      </div>

      <div style="display:grid; grid-template-columns:1fr 1.6fr; gap:1.25rem; align-items:start">

        <!-- Left: KPI cards -->
        <div style="display:flex; flex-direction:column; gap:1rem">

          <div class="card" style="padding:1.25rem">
            <div style="font-size:.75rem; font-weight:600; text-transform:uppercase; letter-spacing:.04em; color:var(--color-text-muted); margin-bottom:.75rem">Shift Information</div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:.75rem; font-size:.9rem">
              <div>
                <div style="color:var(--color-text-muted); font-size:.78rem; margin-bottom:.2rem">Shift Type</div>
                <div style="font-weight:600">${SHIFT_ICONS[h.shiftType] || ''} ${h.shiftType}</div>
              </div>
              <div>
                <div style="color:var(--color-text-muted); font-size:.78rem; margin-bottom:.2rem">Shift Date</div>
                <div style="font-weight:600">${fmtDate(h.shiftDate)}</div>
              </div>
              <div>
                <div style="color:var(--color-text-muted); font-size:.78rem; margin-bottom:.2rem">Handing Over</div>
                <div style="font-weight:600">${userName(h.handingOverById)}</div>
              </div>
              <div>
                <div style="color:var(--color-text-muted); font-size:.78rem; margin-bottom:.2rem">Taking Over</div>
                <div style="font-weight:600">${h.takingOverById ? userName(h.takingOverById) : `<span style="color:var(--color-text-muted)">Not yet assigned</span>`}</div>
              </div>
            </div>
          </div>

          <div class="card" style="padding:1.25rem">
            <div style="font-size:.75rem; font-weight:600; text-transform:uppercase; letter-spacing:.04em; color:var(--color-text-muted); margin-bottom:.75rem">Site Status</div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:.75rem; font-size:.9rem">
              <div>
                <div style="color:var(--color-text-muted); font-size:.78rem; margin-bottom:.2rem">Manpower</div>
                <div style="font-weight:600">${h.manpowerCount != null ? h.manpowerCount + ' workers' : '—'}</div>
              </div>
              <div>
                <div style="color:var(--color-text-muted); font-size:.78rem; margin-bottom:.2rem">Safety Status</div>
                <div>${safetyBadge(h.safetyStatus)}</div>
              </div>
              <div style="grid-column:span 2">
                <div style="color:var(--color-text-muted); font-size:.78rem; margin-bottom:.2rem">Incident Occurred</div>
                <div style="font-weight:600; color:${h.incidentsOccurred ? 'var(--color-danger)' : 'var(--color-success)'}">${h.incidentsOccurred ? '⚠ Yes — see details below' : 'No incidents'}</div>
              </div>
            </div>
          </div>

          ${h.weatherSummary ? `<div class="card" style="padding:1.25rem">
            <div style="font-size:.75rem; font-weight:600; text-transform:uppercase; letter-spacing:.04em; color:var(--color-text-muted); margin-bottom:.5rem">Weather Summary</div>
            <div style="font-size:.9rem; line-height:1.6">${h.weatherSummary}</div>
          </div>` : ''}

        </div>

        <!-- Right: narrative sections -->
        <div class="card" style="padding:1.25rem">
          ${section('Work Completed This Shift', h.workCompleted)}
          ${section('Work In Progress', h.workInProgress)}
          ${section('Outstanding Work for Next Shift', h.outstandingWork)}
          ${section('Isolations / LOTO In Place', h.isolationsInPlace)}
          ${section('Equipment Status', h.equipmentStatus)}
          ${section('Materials Used', h.materialsUsed)}
          ${h.incidentsOccurred && h.incidentDetails ? `
            <div style="margin-bottom:1rem; padding:.75rem; border-radius:6px; background:rgba(239,68,68,0.07); border:1px solid var(--color-danger)">
              <div style="font-size:.75rem; font-weight:600; text-transform:uppercase; letter-spacing:.04em; color:var(--color-danger); margin-bottom:.4rem">⚠ Incident Details</div>
              <div style="white-space:pre-wrap; font-size:.9rem; line-height:1.6">${h.incidentDetails}</div>
            </div>` : ''}
          ${section('Additional Notes', h.notes)}
          ${!h.workCompleted && !h.workInProgress && !h.outstandingWork && !h.isolationsInPlace && !h.equipmentStatus && !h.materialsUsed && !h.notes
            ? `<div style="color:var(--color-text-muted); font-size:.9rem; text-align:center; padding:1rem 0">No narrative fields recorded.</div>`
            : ''}
        </div>

      </div>
    `);
  }

  /* ── Add modal ───────────────────────────────────────────────────────── */

  function openAddModal(projectId) {
    const project = Projects.find(projectId);
    if (!project) { toast('Project not found', 'danger'); return; }
    const u = Auth.currentUser();

    const shiftTypeOptions = SHIFT_TYPES.map(t =>
      `<option value="${t}">${SHIFT_ICONS[t]} ${t}</option>`
    ).join('');

    const safetyOptions = '<option value="">Select safety status</option>' + SAFETY_STATUSES.map(s =>
      `<option value="${s}">${s.replace(/_/g, ' ')}</option>`
    ).join('');

    Modal.open(`New Shift Handover — ${project.projectCode}`, `
      <form id="sho-add-form" data-csp-onsubmit="event.preventDefault(); ViewShiftHandover.createHandover('${projectId}')">

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="sho-shift-type" class="form-label">Shift Type *</label>
            <select id="sho-shift-type" class="form-control" required>${shiftTypeOptions}</select>
          </div>
          <div class="form-group">
            <label for="sho-shift-date" class="form-label">Shift Date *</label>
            <input id="sho-shift-date" type="date" class="form-control" value="${todayStr()}" required>
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="sho-handing-over" class="form-label">Handing Over By *</label>
            <select id="sho-handing-over" class="form-control" required>
              ${DB.all('users').filter(x => x.isActive).map(x =>
                `<option value="${x.id}" ${x.id === u.id ? 'selected' : ''}>${x.fullName}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="sho-taking-over" class="form-label">Taking Over By (optional)</label>
            <select id="sho-taking-over" class="form-control">
              ${userOptions(null)}
            </select>
          </div>
        </div>

        <div class="form-group">
          <label for="sho-wo" class="form-label">Work Order (optional)</label>
          <select id="sho-wo" class="form-control">${woOptions(projectId, null)}</select>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="sho-safety" class="form-label">Safety Status *</label>
            <select id="sho-safety" class="form-control" required>${safetyOptions}</select>
          </div>
          <div class="form-group">
            <label for="sho-manpower" class="form-label">Manpower Count</label>
            <input id="sho-manpower" type="number" min="0" class="form-control" placeholder="e.g. 8">
          </div>
        </div>

        <div class="form-group">
          <label for="sho-weather" class="form-label">Weather Summary</label>
          <input id="sho-weather" type="text" class="form-control" placeholder="e.g. Hot and dry, 38°C, no wind">
        </div>

        <div class="form-group">
          <label for="sho-completed" class="form-label">Work Completed This Shift</label>
          <textarea id="sho-completed" class="form-control" rows="3" placeholder="Summarise what was achieved during this shift…"></textarea>
        </div>

        <div class="form-group">
          <label for="sho-wip" class="form-label">Work In Progress</label>
          <textarea id="sho-wip" class="form-control" rows="2" placeholder="Tasks currently underway and their state…"></textarea>
        </div>

        <div class="form-group">
          <label for="sho-outstanding" class="form-label">Outstanding Work for Next Shift</label>
          <textarea id="sho-outstanding" class="form-control" rows="2" placeholder="What must be picked up by the incoming team…"></textarea>
        </div>

        <div class="form-group">
          <label for="sho-isolations" class="form-label">Isolations / LOTO In Place</label>
          <textarea id="sho-isolations" class="form-control" rows="2" placeholder="List all active lockouts, tags, or isolations…"></textarea>
        </div>

        <div class="form-group">
          <label for="sho-equipment" class="form-label">Equipment Status</label>
          <textarea id="sho-equipment" class="form-control" rows="2" placeholder="Current condition of transformer and associated equipment…"></textarea>
        </div>

        <div class="form-group">
          <label for="sho-materials" class="form-label">Materials Used</label>
          <textarea id="sho-materials" class="form-control" rows="2" placeholder="Materials and consumables consumed this shift…"></textarea>
        </div>

        <div class="form-group">
          <label class="form-label" style="display:flex; align-items:center; gap:.5rem; cursor:pointer">
            <input id="sho-incidents" type="checkbox" data-csp-onchange="document.getElementById('sho-incident-details-wrap').style.display=this.checked?'block':'none'">
            Incidents occurred this shift
          </label>
        </div>

        <div id="sho-incident-details-wrap" style="display:none">
          <div class="alert alert-danger" style="margin-bottom:.75rem; padding:.6rem .9rem; font-size:.85rem">
            <strong>⚠ Incident recorded.</strong> Provide full details below. A separate incident report should also be raised.
          </div>
          <div class="form-group">
            <label for="sho-incident-details" class="form-label">Incident Details *</label>
            <textarea id="sho-incident-details" class="form-control" rows="3" placeholder="Describe what happened, who was involved, and immediate actions taken…"></textarea>
          </div>
        </div>

        <div class="form-group">
          <label for="sho-notes" class="form-label">Additional Notes</label>
          <textarea id="sho-notes" class="form-control" rows="2" placeholder="Any other information for the incoming team…"></textarea>
        </div>

        <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Handover</button>
        </div>
      </form>
    `, 'lg');
  }

  /* ── Create handover ─────────────────────────────────────────────────── */

  function createHandover(projectId) {
    const shiftType   = document.getElementById('sho-shift-type')?.value;
    const shiftDate   = document.getElementById('sho-shift-date')?.value;
    const handingById = document.getElementById('sho-handing-over')?.value;
    const takingById  = document.getElementById('sho-taking-over')?.value || null;
    const woId        = document.getElementById('sho-wo')?.value || null;
    const safety      = document.getElementById('sho-safety')?.value;
    const manpower    = parseInt(document.getElementById('sho-manpower')?.value, 10);
    const weather     = document.getElementById('sho-weather')?.value?.trim() || null;
    const completed   = document.getElementById('sho-completed')?.value?.trim() || null;
    const wip         = document.getElementById('sho-wip')?.value?.trim() || null;
    const outstanding = document.getElementById('sho-outstanding')?.value?.trim() || null;
    const isolations  = document.getElementById('sho-isolations')?.value?.trim() || null;
    const equipment   = document.getElementById('sho-equipment')?.value?.trim() || null;
    const materials   = document.getElementById('sho-materials')?.value?.trim() || null;
    const incidents   = document.getElementById('sho-incidents')?.checked || false;
    const incidentDet = document.getElementById('sho-incident-details')?.value?.trim() || null;
    const notes       = document.getElementById('sho-notes')?.value?.trim() || null;

    if (!shiftType || !shiftDate || !handingById || !safety) {
      toast('Please fill in all required fields', 'error');
      return;
    }
    if (incidents && !incidentDet) {
      toast('Please provide incident details', 'error');
      return;
    }

    const u = Auth.currentUser();
    const now = nowIso();
    const newRecord = {
      handoverCode:      nextHandoverCode(),
      projectId,
      workOrderId:       woId,
      shiftType,
      shiftDate,
      handingOverById:   handingById,
      takingOverById:    takingById,
      weatherSummary:    weather,
      workCompleted:     completed,
      workInProgress:    wip,
      outstandingWork:   outstanding,
      safetyStatus:      safety,
      isolationsInPlace: isolations,
      equipmentStatus:   equipment,
      incidentsOccurred: incidents,
      incidentDetails:   incidents ? incidentDet : null,
      materialsUsed:     materials,
      manpowerCount:     isNaN(manpower) ? null : manpower,
      notes,
      status:            'DRAFT',
      acknowledgedAt:    null,
      createdAt:         now,
      updatedAt:         now,
    };

    DB.insert('shiftHandovers', newRecord);
    DB.audit(u.id, 'ShiftHandover', projectId, 'CREATE', null, newRecord);
    toast('Handover logged ✓', 'success');
    Modal.close();
    renderForProject(projectId);
  }

  /* ── Edit modal ──────────────────────────────────────────────────────── */

  function openEditModal(handoverId) {
    const h = DB.find('shiftHandovers', handoverId);
    if (!h) { toast('Handover not found', 'danger'); return; }
    if (h.status !== 'DRAFT') { toast('Only DRAFT handovers can be edited', 'danger'); return; }

    const project = Projects.find(h.projectId);

    const shiftTypeOptions = SHIFT_TYPES.map(t =>
      `<option value="${t}" ${t === h.shiftType ? 'selected' : ''}>${SHIFT_ICONS[t]} ${t}</option>`
    ).join('');

    const safetyOptions = SAFETY_STATUSES.map(s =>
      `<option value="${s}" ${s === h.safetyStatus ? 'selected' : ''}>${s.replace(/_/g, ' ')}</option>`
    ).join('');

    Modal.open(`Edit Handover — ${h.handoverCode}`, `
      <form id="sho-edit-form" data-csp-onsubmit="event.preventDefault(); ViewShiftHandover.updateHandover('${handoverId}')">

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="sho-e-shift-type" class="form-label">Shift Type *</label>
            <select id="sho-e-shift-type" class="form-control" required>${shiftTypeOptions}</select>
          </div>
          <div class="form-group">
            <label for="sho-e-shift-date" class="form-label">Shift Date *</label>
            <input id="sho-e-shift-date" type="date" class="form-control" value="${h.shiftDate}" required>
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="sho-e-handing-over" class="form-label">Handing Over By *</label>
            <select id="sho-e-handing-over" class="form-control" required>
              ${DB.all('users').filter(x => x.isActive).map(x =>
                `<option value="${x.id}" ${x.id === h.handingOverById ? 'selected' : ''}>${x.fullName}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="sho-e-taking-over" class="form-label">Taking Over By (optional)</label>
            <select id="sho-e-taking-over" class="form-control">
              ${userOptions(h.takingOverById)}
            </select>
          </div>
        </div>

        <div class="form-group">
          <label for="sho-e-wo" class="form-label">Work Order (optional)</label>
          <select id="sho-e-wo" class="form-control">${woOptions(h.projectId, h.workOrderId)}</select>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="sho-e-safety" class="form-label">Safety Status *</label>
            <select id="sho-e-safety" class="form-control" required>${safetyOptions}</select>
          </div>
          <div class="form-group">
            <label for="sho-e-manpower" class="form-label">Manpower Count</label>
            <input id="sho-e-manpower" type="number" min="0" class="form-control" value="${h.manpowerCount != null ? h.manpowerCount : ''}">
          </div>
        </div>

        <div class="form-group">
          <label for="sho-e-weather" class="form-label">Weather Summary</label>
          <input id="sho-e-weather" type="text" class="form-control" value="${h.weatherSummary || ''}">
        </div>

        <div class="form-group">
          <label for="sho-e-completed" class="form-label">Work Completed This Shift</label>
          <textarea id="sho-e-completed" class="form-control" rows="3">${h.workCompleted || ''}</textarea>
        </div>
        <div class="form-group">
          <label for="sho-e-wip" class="form-label">Work In Progress</label>
          <textarea id="sho-e-wip" class="form-control" rows="2">${h.workInProgress || ''}</textarea>
        </div>
        <div class="form-group">
          <label for="sho-e-outstanding" class="form-label">Outstanding Work for Next Shift</label>
          <textarea id="sho-e-outstanding" class="form-control" rows="2">${h.outstandingWork || ''}</textarea>
        </div>
        <div class="form-group">
          <label for="sho-e-isolations" class="form-label">Isolations / LOTO In Place</label>
          <textarea id="sho-e-isolations" class="form-control" rows="2">${h.isolationsInPlace || ''}</textarea>
        </div>
        <div class="form-group">
          <label for="sho-e-equipment" class="form-label">Equipment Status</label>
          <textarea id="sho-e-equipment" class="form-control" rows="2">${h.equipmentStatus || ''}</textarea>
        </div>
        <div class="form-group">
          <label for="sho-e-materials" class="form-label">Materials Used</label>
          <textarea id="sho-e-materials" class="form-control" rows="2">${h.materialsUsed || ''}</textarea>
        </div>

        <div class="form-group">
          <label class="form-label" style="display:flex; align-items:center; gap:.5rem; cursor:pointer">
            <input id="sho-e-incidents" type="checkbox" ${h.incidentsOccurred ? 'checked' : ''}
              data-csp-onchange="document.getElementById('sho-e-incident-wrap').style.display=this.checked?'block':'none'">
            Incidents occurred this shift
          </label>
        </div>

        <div id="sho-e-incident-wrap" style="display:${h.incidentsOccurred ? 'block' : 'none'}">
          <div class="alert alert-danger" style="margin-bottom:.75rem; padding:.6rem .9rem; font-size:.85rem">
            <strong>⚠ Incident recorded.</strong> Provide full details below.
          </div>
          <div class="form-group">
            <label for="sho-e-incident-details" class="form-label">Incident Details *</label>
            <textarea id="sho-e-incident-details" class="form-control" rows="3">${h.incidentDetails || ''}</textarea>
          </div>
        </div>

        <div class="form-group">
          <label for="sho-e-notes" class="form-label">Additional Notes</label>
          <textarea id="sho-e-notes" class="form-control" rows="2">${h.notes || ''}</textarea>
        </div>

        <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    `, 'lg');
  }

  /* ── Update handover ─────────────────────────────────────────────────── */

  function updateHandover(handoverId) {
    const h = DB.find('shiftHandovers', handoverId);
    if (!h) { toast('Handover not found', 'danger'); return; }
    if (h.status !== 'DRAFT') { toast('Only DRAFT handovers can be edited', 'danger'); return; }

    const incidents = document.getElementById('sho-e-incidents')?.checked || false;
    const incidentDet = document.getElementById('sho-e-incident-details')?.value?.trim() || null;

    if (incidents && !incidentDet) {
      toast('Please provide incident details', 'error');
      return;
    }

    const manpower = parseInt(document.getElementById('sho-e-manpower')?.value, 10);
    const u = Auth.currentUser();
    const prev = { ...h };
    const patch = {
      shiftType:         document.getElementById('sho-e-shift-type')?.value,
      shiftDate:         document.getElementById('sho-e-shift-date')?.value,
      handingOverById:   document.getElementById('sho-e-handing-over')?.value,
      takingOverById:    document.getElementById('sho-e-taking-over')?.value || null,
      workOrderId:       document.getElementById('sho-e-wo')?.value || null,
      safetyStatus:      document.getElementById('sho-e-safety')?.value,
      manpowerCount:     isNaN(manpower) ? null : manpower,
      weatherSummary:    document.getElementById('sho-e-weather')?.value?.trim() || null,
      workCompleted:     document.getElementById('sho-e-completed')?.value?.trim() || null,
      workInProgress:    document.getElementById('sho-e-wip')?.value?.trim() || null,
      outstandingWork:   document.getElementById('sho-e-outstanding')?.value?.trim() || null,
      isolationsInPlace: document.getElementById('sho-e-isolations')?.value?.trim() || null,
      equipmentStatus:   document.getElementById('sho-e-equipment')?.value?.trim() || null,
      materialsUsed:     document.getElementById('sho-e-materials')?.value?.trim() || null,
      incidentsOccurred: incidents,
      incidentDetails:   incidents ? incidentDet : null,
      notes:             document.getElementById('sho-e-notes')?.value?.trim() || null,
      updatedAt:         nowIso(),
    };

    DB.update('shiftHandovers', handoverId, patch);
    DB.audit(u.id, 'ShiftHandover', handoverId, 'UPDATE', prev, { ...h, ...patch });
    Modal.close();
    toast('Handover updated ✓', 'success');
    renderForProject(h.projectId);
  }

  /* ── Hand over ───────────────────────────────────────────────────────── */

  function handOver(handoverId) {
    const h = DB.find('shiftHandovers', handoverId);
    if (!h) { toast('Handover not found', 'danger'); return; }
    if (h.status !== 'DRAFT') { toast('Only DRAFT handovers can be handed over', 'danger'); return; }

    const u = Auth.currentUser();
    const prev = { ...h };
    const patch = { status: 'HANDED_OVER', updatedAt: nowIso() };
    DB.update('shiftHandovers', handoverId, patch);
    DB.audit(u.id, 'ShiftHandover', handoverId, 'HANDOVER', prev, { ...h, ...patch });
    toast('Handover submitted ✓', 'success');
    renderForProject(h.projectId);
  }

  /* ── Acknowledge ─────────────────────────────────────────────────────── */

  function acknowledge(handoverId) {
    const h = DB.find('shiftHandovers', handoverId);
    if (!h) { toast('Handover not found', 'danger'); return; }
    if (h.status !== 'HANDED_OVER') { toast('Only HANDED_OVER handovers can be acknowledged', 'danger'); return; }

    const u = Auth.currentUser();
    if (u.id === h.handingOverById) { toast('You cannot acknowledge your own handover', 'danger'); return; }
    if (h.takingOverById && u.id !== h.takingOverById && u.role !== 'ADMIN') { toast('Only the designated taking-over user can acknowledge this handover', 'danger'); return; }
    const now = nowIso();
    const prev = { ...h };
    const patch = {
      status:         'ACKNOWLEDGED',
      takingOverById: h.takingOverById || u.id,
      acknowledgedAt: now,
      updatedAt:      now,
    };
    DB.update('shiftHandovers', handoverId, patch);
    DB.audit(u.id, 'ShiftHandover', handoverId, 'ACKNOWLEDGE', prev, { ...h, ...patch });
    toast('Shift acknowledged ✓', 'success');
    renderForProject(h.projectId);
  }

  /* ── Print handover ──────────────────────────────────────────────────── */

  function printHandover(handoverId) {
    const h = DB.find('shiftHandovers', handoverId);
    if (!h) { toast('Handover not found', 'danger'); return; }

    const project = Projects.find(h.projectId);
    const wo      = h.workOrderId ? WorkOrders.find(h.workOrderId) : null;

    function printSection(label, value) {
      if (!value) return '';
      return `<div class="section">
        <div class="section-header">${label}</div>
        <p>${value}</p>
      </div>`;
    }

    const safetyColor = h.safetyStatus === 'CLEAR' ? '#166534' : h.safetyStatus === 'CAUTION' ? '#92400e' : '#991b1b';
    const safetyBg    = h.safetyStatus === 'CLEAR' ? '#dcfce7' : h.safetyStatus === 'CAUTION' ? '#fef3c7' : '#fee2e2';

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Shift Handover Certificate — ${h.handoverCode || '—'}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 13px; color: #1a1a1a; padding: 32px; }
    h1 { font-size: 20px; margin-bottom: 2px; }
    .sub { font-size: 12px; color: #555; margin-bottom: 20px; }
    .header-bar { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1a1a1a; padding-bottom: 12px; margin-bottom: 20px; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 99px; font-size: 11px; font-weight: 600; border: 1px solid transparent; }
    .badge-draft       { background: #f3f4f6; color: #374151; border-color: #d1d5db; }
    .badge-handed-over { background: #fef3c7; color: #92400e; }
    .badge-acknowledged{ background: #dcfce7; color: #166534; }
    .safety-badge { background: ${safetyBg}; color: ${safetyColor}; padding: 4px 12px; border-radius: 6px; font-weight: 700; font-size: 12px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 20px; }
    .grid4 { display: grid; grid-template-columns: 1fr 1fr 1fr 1fr; gap: 12px; margin-bottom: 20px; }
    .kpi-card { border: 1px solid #ddd; border-radius: 6px; padding: 10px; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #888; margin-bottom: 3px; letter-spacing: .04em; }
    .kpi-value { font-size: 14px; font-weight: 700; }
    .section-header { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #444; border-bottom: 1px solid #ccc; padding-bottom: 4px; margin-bottom: 6px; }
    .section { margin-bottom: 16px; }
    .section p { font-size: 13px; line-height: 1.6; white-space: pre-wrap; color: #333; }
    .incident-box { background: #fee2e2; border: 1px solid #fca5a5; border-radius: 6px; padding: 10px; margin-bottom: 16px; }
    .incident-box .section-header { color: #991b1b; border-bottom-color: #fca5a5; }
    .sig-row { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 32px; }
    .sig-box { border-top: 1px solid #999; padding-top: 8px; font-size: 11px; color: #555; }
    .footer { margin-top: 20px; border-top: 1px solid #ccc; padding-top: 10px; font-size: 11px; color: #888; display: flex; justify-content: space-between; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="header-bar">
    <div>
      <h1>Shift Handover Certificate</h1>
      <div class="sub">${project ? project.projectCode + ' — ' + project.title : h.projectId}${project && project.substationName ? ' · ' + project.substationName : ''}</div>
      <div style="display:flex; gap:8px; align-items:center">
        <span class="badge badge-${h.status.toLowerCase().replace('_','-')}">${h.status.replace('_',' ')}</span>
        <strong style="font-size:13px">${h.handoverCode || '—'}</strong>
        ${wo ? `<span style="font-size:12px; color:#555">WO: ${wo.workOrderCode}</span>` : ''}
      </div>
    </div>
    <div style="text-align:right">
      <div class="safety-badge">${String(h.safetyStatus || '—').replace('_',' ')}</div>
      <div style="font-size:11px; color:#555; margin-top:6px">Safety Status</div>
    </div>
  </div>

  <div class="grid4">
    <div class="kpi-card">
      <div class="kpi-label">Shift Type</div>
      <div class="kpi-value">${SHIFT_ICONS[h.shiftType] || ''} ${h.shiftType}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Shift Date</div>
      <div class="kpi-value">${fmtDate(h.shiftDate)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Manpower</div>
      <div class="kpi-value">${h.manpowerCount != null ? h.manpowerCount + ' workers' : '—'}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Incidents</div>
      <div class="kpi-value" style="color:${h.incidentsOccurred ? '#991b1b' : '#166534'}">${h.incidentsOccurred ? 'YES' : 'None'}</div>
    </div>
  </div>

  <div class="grid2">
    <div class="kpi-card">
      <div class="kpi-label">Handing Over</div>
      <div class="kpi-value">${userName(h.handingOverById)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Taking Over</div>
      <div class="kpi-value">${h.takingOverById ? userName(h.takingOverById) : '— Not yet assigned —'}</div>
    </div>
  </div>

  ${h.weatherSummary ? printSection('Weather Summary', h.weatherSummary) : ''}
  ${printSection('Work Completed This Shift', h.workCompleted)}
  ${printSection('Work In Progress', h.workInProgress)}
  ${printSection('Outstanding Work for Next Shift', h.outstandingWork)}
  ${printSection('Isolations / LOTO In Place', h.isolationsInPlace)}
  ${printSection('Equipment Status', h.equipmentStatus)}
  ${printSection('Materials Used', h.materialsUsed)}

  ${h.incidentsOccurred && h.incidentDetails ? `
  <div class="incident-box">
    <div class="section-header">⚠ Incident Details</div>
    <p>${h.incidentDetails}</p>
  </div>` : ''}

  ${printSection('Additional Notes', h.notes)}

  <div class="sig-row">
    <div class="sig-box">
      <strong>${userName(h.handingOverById)}</strong><br>
      Handing Over — ${fmtDate(h.shiftDate)}
    </div>
    <div class="sig-box">
      ${h.takingOverById ? `<strong>${userName(h.takingOverById)}</strong><br>Taking Over — ${h.acknowledgedAt ? fmtDateTime(h.acknowledgedAt) : 'Not yet acknowledged'}` : '<em style="color:#888">Pending acknowledgement</em>'}
    </div>
  </div>

  <div class="footer">
    <span>${project ? project.projectCode + ' · ' + (project.clientName || '') : ''}</span>
    <span>Printed: ${new Date().toLocaleString('en-IN')}</span>
  </div>
</body>
</html>`;

    const win = window.open('', '_blank');
    if (!win) { toast('Popup blocked — please allow popups for this site', 'danger'); return; }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 400);
  }

  /* ── Public API ──────────────────────────────────────────────────────── */

  return {
    render,
    renderDetail,
    openAddModal,
    createHandover,
    openEditModal,
    updateHandover,
    handOver,
    acknowledge,
    printHandover,
  };
})();
