/**
 * views/defects.js — Non-Conformance / Defect Tracker
 *
 * Allows engineers and QA to log defects found during commissioning,
 * track their severity and status, and record resolution details.
 *
 * Table: defects
 * Fields: id, workOrderId, stepId, defectCode, title, description,
 *         severity (CRITICAL/MAJOR/MINOR/OBSERVATION),
 *         status (OPEN/IN_PROGRESS/RESOLVED/CLOSED),
 *         foundById, foundAt, assignedToId, resolvedAt, resolutionNote,
 *         rootCause, createdAt, updatedAt
 */

const ViewDefects = (() => {

  const SEVERITIES = ['CRITICAL', 'MAJOR', 'MINOR', 'OBSERVATION'];
  const STATUSES   = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

  /* ── Badge helpers (not in global STATUS_META, so inline) ───────────── */
  function severityBadge(sev) {
    const map = {
      CRITICAL:    'badge-red',
      MAJOR:       'badge-yellow',
      MINOR:       'badge-cyan',
      OBSERVATION: 'badge-gray',
    };
    return `<span class="badge ${map[sev] || 'badge-gray'}">${sev}</span>`;
  }

  function statusBadge(st) {
    const map = {
      OPEN:        'badge-red',
      IN_PROGRESS: 'badge-yellow',
      RESOLVED:    'badge-green',
      CLOSED:      'badge-gray',
    };
    return `<span class="badge ${map[st] || 'badge-gray'}">${st.replace('_', ' ')}</span>`;
  }

  /* ── Data helpers ────────────────────────────────────────────────────── */
  function allDefects()      { return DB.all('defects').sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))); }
  function byWorkOrder(woId) { return DB.filter('defects', d => d.workOrderId === woId).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))); }

  function nextDefectCode() {
    const max = DB.all('defects').reduce((mx, d) => {
      const m = /^D-(\d+)$/.exec(d.defectCode || '');
      return m ? Math.max(mx, parseInt(m[1], 10)) : mx;
    }, 0);
    return `D-${String(max + 1).padStart(3, '0')}`;
  }

  /* ── Render entry point ──────────────────────────────────────────────── */
  function render(woId) {
    if (woId) { renderForWorkOrder(woId); return; }
    renderPicker();
  }

  /* ── Picker: all work orders + defect counts ─────────────────────────── */
  function renderPicker() {
    setBreadcrumb([
      { label: 'Work Orders', href: '/workorders' },
      { label: 'Defects' },
    ]);

    const workOrders = WorkOrders.all();
    const canCreate  = Auth.canDo('updateStep');

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Defect Tracker</div>
          <div class="page-sub">Non-conformance records across all work orders</div>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>Work Order</th><th>Transformer</th><th>Type</th><th>Status</th>
            <th style="text-align:center">Total Defects</th>
            <th style="text-align:center">Open</th>
            <th style="text-align:center">Critical</th>
            <th>Actions</th>
          </tr></thead>
          <tbody>
            ${workOrders.length === 0
              ? `<tr><td colspan="8"><div class="empty-state"><p>No work orders found</p></div></td></tr>`
              : workOrders.map(wo => {
                  const t        = Transformers.find(wo.transformerId);
                  const defects  = byWorkOrder(wo.id);
                  const open     = defects.filter(d => d.status === 'OPEN').length;
                  const critical = defects.filter(d => d.severity === 'CRITICAL').length;
                  return `<tr>
                    <td class="font-medium" style="cursor:pointer;color:var(--color-primary)"
                        onclick="ViewDefects.render('${wo.id}')">${wo.workOrderCode}</td>
                    <td class="text-sm">${t ? t.tagNumber : '—'}</td>
                    <td><span class="badge badge-purple">${wo.type.replace(/_/g, ' ')}</span></td>
                    <td>${badge(wo.status)}</td>
                    <td style="text-align:center">
                      ${defects.length > 0
                        ? `<span class="font-medium">${defects.length}</span>`
                        : `<span style="color:var(--color-text-muted)">0</span>`}
                    </td>
                    <td style="text-align:center">
                      ${open > 0
                        ? `<span class="badge badge-red">${open}</span>`
                        : `<span style="color:var(--color-text-muted)">0</span>`}
                    </td>
                    <td style="text-align:center">
                      ${critical > 0
                        ? `<span class="badge badge-red">${critical}</span>`
                        : `<span style="color:var(--color-text-muted)">0</span>`}
                    </td>
                    <td>
                      <div class="table-action-cell">
                        <button class="btn btn-secondary btn-sm" onclick="ViewDefects.render('${wo.id}')">${iconEye()} View</button>
                        ${canCreate ? `<button class="btn btn-primary btn-sm" onclick="ViewDefects.openAddModal('${wo.id}')">${iconPlus()} Add</button>` : ''}
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  /* ── Defect list for a single work order ─────────────────────────────── */
  function renderForWorkOrder(woId) {
    const wo = WorkOrders.find(woId);
    if (!wo) { toast('Work order not found', 'danger'); Router.navigate('/workorders'); return; }

    const t        = Transformers.find(wo.transformerId);
    const defects  = byWorkOrder(woId);
    const total    = defects.length;
    const open     = defects.filter(d => d.status === 'OPEN').length;
    const inProg   = defects.filter(d => d.status === 'IN_PROGRESS').length;
    const critical = defects.filter(d => d.severity === 'CRITICAL').length;
    const resolved = defects.filter(d => ['RESOLVED', 'CLOSED'].includes(d.status)).length;
    const canCreate = Auth.canDo('updateStep');
    const isAdmin   = Auth.can(['ADMIN']);

    setBreadcrumb([
      { label: 'Work Orders', href: '/workorders' },
      { label: wo.workOrderCode, href: `/workorders/${woId}` },
      { label: 'Defects' },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Defects — ${wo.workOrderCode}</div>
          <div class="page-sub">${t ? t.tagNumber : '—'} · Non-Conformance Tracker</div>
        </div>
        <div class="page-actions">
          ${canCreate ? `<button class="btn btn-primary" onclick="ViewDefects.openAddModal('${woId}')">${iconPlus()} New Defect</button>` : ''}
        </div>
      </div>

      <!-- Summary KPI bar -->
      <div class="stats-row" style="margin-bottom:1.25rem">
        <div class="stat-card">
          <div class="stat-value">${total}</div>
          <div class="stat-label">Total Defects</div>
        </div>
        <div class="stat-card stat-red">
          <div class="stat-value" style="color:var(--color-danger)">${open}</div>
          <div class="stat-label">Open</div>
        </div>
        <div class="stat-card stat-yellow">
          <div class="stat-value" style="color:var(--color-warning)">${inProg}</div>
          <div class="stat-label">In Progress</div>
        </div>
        <div class="stat-card stat-red">
          <div class="stat-value" style="color:var(--color-danger)">${critical}</div>
          <div class="stat-label">Critical</div>
        </div>
        <div class="stat-card stat-green">
          <div class="stat-value" style="color:var(--color-success)">${resolved}</div>
          <div class="stat-label">Resolved / Closed</div>
        </div>
      </div>

      ${defects.length === 0
        ? `<div class="empty-state empty-state-lg">
             <p>No defects logged for this work order</p>
             ${canCreate ? `<button class="btn btn-primary mt-3" onclick="ViewDefects.openAddModal('${woId}')">${iconPlus()} Log First Defect</button>` : ''}
           </div>`
        : `<div class="table-wrap">
             <table>
               <thead><tr>
                 <th>Code</th><th>Title</th><th>Severity</th><th>Status</th>
                 <th>Step</th><th>Found By</th><th>Found At</th>
                 <th>Assigned To</th><th>Resolved At</th><th>Actions</th>
               </tr></thead>
               <tbody>
                 ${defects.map(d => {
                   const foundBy   = d.foundById   ? Users.find(d.foundById)   : null;
                   const assignee  = d.assignedToId ? Users.find(d.assignedToId) : null;
                   const step      = d.stepId       ? CommissioningSteps.find(d.stepId) : null;
                   return `<tr>
                     <td class="font-medium font-mono" style="white-space:nowrap">${d.defectCode}</td>
                     <td>
                       <div class="font-medium">${d.title}</div>
                       ${d.description ? `<div class="text-sm" style="color:var(--color-text-muted);margin-top:.2rem">${d.description.slice(0, 80)}${d.description.length > 80 ? '…' : ''}</div>` : ''}
                     </td>
                     <td>${severityBadge(d.severity)}</td>
                     <td>${statusBadge(d.status)}</td>
                     <td class="text-sm">${step ? `${step.stepCode}` : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     <td class="text-sm">${foundBy ? foundBy.fullName : '—'}</td>
                     <td class="text-sm">${fmtDate(d.foundAt)}</td>
                     <td class="text-sm">${assignee ? assignee.fullName : '<span style="color:var(--color-text-muted)">Unassigned</span>'}</td>
                     <td class="text-sm">${d.resolvedAt ? fmtDate(d.resolvedAt) : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     <td>
                       <div class="table-action-cell">
                         ${canCreate ? `<button class="btn btn-secondary btn-sm" onclick="ViewDefects.openUpdateModal('${d.id}')">${iconEdit()} Update</button>` : ''}
                         ${isAdmin && d.status === 'OPEN' ? `<button class="btn btn-danger btn-sm" onclick="ViewDefects.deleteDefect('${d.id}','${woId}')">${iconTrash()}</button>` : ''}
                       </div>
                     </td>
                   </tr>`;
                 }).join('')}
               </tbody>
             </table>
           </div>`}
    `);
  }

  /* ── Add modal ────────────────────────────────────────────────────────── */
  function openAddModal(woId) {
    const wo    = WorkOrders.find(woId);
    if (!wo) { toast('Work order not found', 'danger'); return; }
    const steps = CommissioningSteps.byWorkOrder(woId);
    const users = Users.all();
    const nextCode = nextDefectCode();

    Modal.open('Log New Defect', `
      <form id="defect-add-form">
        <div class="form-row">
          <div class="form-group">
            <label>Defect Code</label>
            <input value="${nextCode}" disabled style="color:var(--color-text-muted);background:var(--color-bg-alt)" aria-label="Defect Code">
          </div>
          <div class="form-group">
            <label for="defects-severity-1">Severity *</label>
            <select name="severity" required id="defects-severity-1">
              ${SEVERITIES.map(s => `<option value="${s}">${s}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="defects-category-2">Category</label>
            <select name="category" id="defects-category-2">
              <option value="">— Select —</option>
              <option>DESIGN</option><option>MANUFACTURING</option><option>INSTALLATION</option>
              <option>MATERIAL</option><option>WORKMANSHIP</option><option>ELECTRICAL</option>
              <option>MECHANICAL</option><option>OTHER</option>
            </select>
          </div>
          <div class="form-group">
            <label for="defects-defectSource-3">Source</label>
            <select name="defectSource" id="defects-defectSource-3">
              <option value="">— Select —</option>
              <option>INSPECTION</option><option>TEST</option><option>COMMISSIONING</option>
              <option>OPERATION</option><option>CUSTOMER_REPORT</option><option>AUDIT</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="defects-title-4">Title *</label>
          <input name="title" required placeholder="Brief description of the defect" id="defects-title-4">
        </div>
        <div class="form-group">
          <label for="defects-location-5">Location / Component</label>
          <input name="location" placeholder="e.g. HV Bushing, Tank Weld, OLTC, CT Secondary Terminal" id="defects-location-5">
        </div>
        <div class="form-group">
          <label for="defects-description-6">Description</label>
          <textarea name="description" rows="3" placeholder="Detailed description, observations, measurements…" id="defects-description-6"></textarea>
        </div>
        <div class="form-group">
          <label for="defects-rootCause-7">Root Cause Analysis</label>
          <textarea name="rootCause" rows="2" placeholder="Identified or suspected root cause…" id="defects-rootCause-7"></textarea>
        </div>
        <div class="form-group">
          <label for="defects-correctiveAction-8">Corrective Action</label>
          <textarea name="correctiveAction" rows="2" placeholder="Proposed or completed corrective action…" id="defects-correctiveAction-8"></textarea>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="defects-stepId-9">Related Step (optional)</label>
            <select name="stepId" id="defects-stepId-9">
              <option value="">— None —</option>
              ${steps.map(s => `<option value="${s.id}">${s.stepCode} — ${s.title}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="defects-assignedToId-10">Assign To (optional)</label>
            <select name="assignedToId" id="defects-assignedToId-10">
              <option value="">— Unassigned —</option>
              ${users.map(u => `<option value="${u.id}">${u.fullName} (${roleLabel(u.role)})</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="defects-dueDate-11">Due Date</label>
            <input name="dueDate" type="date" id="defects-dueDate-11">
          </div>
          <div class="form-group">
            <label for="defects-costEstimate-12">Cost Estimate (₹)</label>
            <input name="costEstimate" type="number" min="0" step="any" placeholder="e.g. 25000" id="defects-costEstimate-12">
          </div>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Log Defect</button>
        </div>
      </form>
    `);

    document.getElementById('defect-add-form').addEventListener('submit', e => {
      e.preventDefault();
      createDefect(woId, new FormData(e.target));
    });
  }

  /* ── Create defect ────────────────────────────────────────────────────── */
  function createDefect(woId, fd) {
    const u = Auth.currentUser();
    const rec = DB.insert('defects', {
      workOrderId:    woId,
      stepId:         fd.get('stepId')       || null,
      defectCode:     nextDefectCode(),
      title:          fd.get('title'),
      description:    fd.get('description')  || null,
      severity:       fd.get('severity'),
      status:         'OPEN',
      foundById:      u.id,
      foundAt:        now(),
      assignedToId:   fd.get('assignedToId') || null,
      resolvedAt:     null,
      resolutionNote: null,
      rootCause:      fd.get('rootCause')      || null,
      category:       fd.get('category')       || null,
      defectSource:   fd.get('defectSource')   || null,
      location:       fd.get('location')       || null,
      correctiveAction: fd.get('correctiveAction') || null,
      dueDate:        fd.get('dueDate') ? new Date(fd.get('dueDate')).toISOString() : null,
      costEstimate:   parseFloat(fd.get('costEstimate')) || null,
    });
    DB.audit(u.id, 'Defect', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast('Defect logged ✓', 'success');
    renderForWorkOrder(woId);
  }

  /* ── Update modal ────────────────────────────────────────────────────── */
  function openUpdateModal(defectId) {
    const d = DB.find('defects', defectId);
    if (!d) { toast('Defect not found', 'danger'); return; }
    const users = Users.all();

    Modal.open('Update Defect', `
      <div style="margin-bottom:1rem;padding:.6rem .85rem;border-radius:6px;background:var(--color-bg-alt);border:1px solid var(--color-border-light)">
        <div style="font-size:.8rem;color:var(--color-text-muted);margin-bottom:.2rem">${d.defectCode} · Current status</div>
        <div style="display:flex;align-items:center;gap:.5rem">
          ${statusBadge(d.status)}
          ${severityBadge(d.severity)}
          <span class="font-medium">${d.title}</span>
        </div>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label for="defect-upd-status">New Status *</label>
          <select id="defect-upd-status">
            ${STATUSES.map(s => `<option value="${s}" ${d.status === s ? 'selected' : ''}>${s.replace('_', ' ')}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="defect-upd-assignee">Assign To</label>
          <select id="defect-upd-assignee">
            <option value="">— Unassigned —</option>
            ${users.map(u => `<option value="${u.id}" ${d.assignedToId === u.id ? 'selected' : ''}>${u.fullName} (${roleLabel(u.role)})</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-group">
        <label for="defect-upd-rootcause">Root Cause</label>
        <input id="defect-upd-rootcause" value="${d.rootCause || ''}" placeholder="Identified root cause of the defect">
      </div>
      <div class="form-group">
        <label for="defect-upd-resolution">Resolution Note (required to resolve or close)</label>
        <textarea id="defect-upd-resolution" placeholder="Describe how the defect was resolved…">${d.resolutionNote || ''}</textarea>
      </div>
      <div class="form-actions">
        <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" onclick="ViewDefects.updateDefect('${defectId}')">Save Changes</button>
      </div>
    `);
  }

  /* ── Update defect ────────────────────────────────────────────────────── */
  function updateDefect(defectId) {
    const d      = DB.find('defects', defectId);
    if (!d) { toast('Defect not found', 'danger'); return; }
    const u      = Auth.currentUser();
    const status = document.getElementById('defect-upd-status').value;
    const assignedToId = document.getElementById('defect-upd-assignee').value || null;
    const rootCause    = document.getElementById('defect-upd-rootcause').value  || null;
    const resolutionNote = document.getElementById('defect-upd-resolution').value.trim() || null;

    if (['RESOLVED', 'CLOSED'].includes(status) && !resolutionNote) {
      toast('Resolution note is required when resolving or closing a defect', 'danger');
      return;
    }

    const patch = { status, assignedToId, rootCause, resolutionNote };
    if (['RESOLVED', 'CLOSED'].includes(status) && !d.resolvedAt) {
      patch.resolvedAt = now();
    }
    if (!['RESOLVED', 'CLOSED'].includes(status)) {
      patch.resolvedAt = null;
    }

    const prev = { ...d };
    DB.update('defects', defectId, patch);
    DB.audit(u.id, 'Defect', defectId, 'UPDATE', prev, { ...d, ...patch });
    Modal.close();
    toast(`Defect → ${status.replace('_', ' ')}`, 'success');
    renderForWorkOrder(d.workOrderId);
  }

  /* ── Delete defect ────────────────────────────────────────────────────── */
  function deleteDefect(defectId, woId) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete defects', 'danger'); return; }
    const d = DB.find('defects', defectId);
    if (!d) { toast('Defect not found', 'danger'); return; }
    if (d.status !== 'OPEN') { toast('Only OPEN defects can be deleted', 'danger'); return; }

    Modal.confirmDanger('Delete Defect', `Delete defect ${d.defectCode} — "${d.title}"? This cannot be undone.`, () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'Defect', defectId, 'DELETE', d, null);
      DB.delete('defects', defectId);
      toast('Defect deleted', 'success');
      renderForWorkOrder(woId || d.workOrderId);
    });
  }

  return {
    render,
    openAddModal,
    createDefect,
    openUpdateModal,
    updateDefect,
    deleteDefect,
  };
})();
