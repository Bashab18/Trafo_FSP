/**
 * views/milestones.js — Project Milestone Tracker
 * Key deliverables with RAG status and timeline/table views.
 * Table: milestones
 */

const ViewMilestones = (() => {

  const CATEGORIES = [
    'DESIGN','PROCUREMENT','DELIVERY','ERECTION','TESTING',
    'COMMISSIONING','ENERGIZATION','HANDOVER','REGULATORY','PAYMENT',
  ];

  const CATEGORY_ICONS = {
    DESIGN:        '📐',
    PROCUREMENT:   '🛒',
    DELIVERY:      '🚛',
    ERECTION:      '🏗',
    TESTING:       '🔬',
    COMMISSIONING: '⚡',
    ENERGIZATION:  '🔆',
    HANDOVER:      '🤝',
    REGULATORY:    '⚖️',
    PAYMENT:       '💰',
  };

  const RAG_COLORS = {
    RED:         '#ef4444',
    AMBER:       '#f59e0b',
    GREEN:       '#22c55e',
    COMPLETED:   '#22c55e',
    NOT_STARTED: '#94a3b8',
  };

  const RAG_STATUSES = ['NOT_STARTED','GREEN','AMBER','RED','COMPLETED'];

  /* ── state ─────────────────────────────────────────────────────────── */
  let _currentView = 'timeline'; // 'timeline' | 'table'

  /* ── helpers ────────────────────────────────────────────────────────── */
  function allMilestones() {
    return DB.all('milestones').sort((a, b) => (a.plannedDate || '').localeCompare(b.plannedDate || ''));
  }

  function byProject(projectId) {
    return DB.filter('milestones', m => m.projectId === projectId)
      .sort((a, b) => (a.plannedDate || '').localeCompare(b.plannedDate || ''));
  }

  function nextCode() {
    const existing = DB.all('milestones');
    const nums = existing.map(m => {
      const match = (m.milestoneCode || '').match(/^MS-(\d+)$/);
      return match ? parseInt(match[1], 10) : 0;
    });
    const next = nums.length ? Math.max(...nums) + 1 : 1;
    return 'MS-' + String(next).padStart(3, '0');
  }

  function computeRag(m) {
    if (m.actualDate || m.ragStatus === 'COMPLETED') return 'COMPLETED';
    if (!m.plannedDate) return 'NOT_STARTED';
    const today    = new Date(); today.setHours(0,0,0,0);
    const planned  = new Date(m.plannedDate);
    const warnDate = new Date(planned); warnDate.setDate(warnDate.getDate() - 7);
    if (today > planned)   return 'RED';
    if (today >= warnDate) return 'AMBER';
    return m.ragStatus === 'NOT_STARTED' ? 'NOT_STARTED' : 'GREEN';
  }

  function fmtDate(d) {
    if (!d) return '—';
    const dt = new Date(d);
    if (isNaN(dt)) return d;
    return dt.toLocaleDateString('en-ZA', { day:'2-digit', month:'short', year:'numeric' });
  }

  function ragBadge(rag) {
    const map = {
      RED:         '<span class="badge badge-danger">RED</span>',
      AMBER:       '<span class="badge badge-warning">AMBER</span>',
      GREEN:       '<span class="badge badge-success">GREEN</span>',
      COMPLETED:   '<span class="badge badge-success">✅ COMPLETED</span>',
      NOT_STARTED: '<span class="badge badge-outline">NOT STARTED</span>',
    };
    return map[rag] || `<span class="badge badge-outline">${rag}</span>`;
  }

  function kpiBar(milestones) {
    const total     = milestones.length;
    const completed = milestones.filter(m => computeRag(m) === 'COMPLETED').length;
    const green     = milestones.filter(m => computeRag(m) === 'GREEN').length;
    const amber     = milestones.filter(m => computeRag(m) === 'AMBER').length;
    const red       = milestones.filter(m => computeRag(m) === 'RED').length;
    return `
      <div style="display:flex; gap:1rem; flex-wrap:wrap; margin-bottom:1rem;">
        <div class="card" style="flex:1; min-width:100px; padding:.75rem 1rem; text-align:center;">
          <div style="font-size:1.5rem; font-weight:700;">${total}</div>
          <div style="font-size:.8125rem; color:var(--color-text-muted);">Total</div>
        </div>
        <div class="card" style="flex:1; min-width:100px; padding:.75rem 1rem; text-align:center;">
          <div style="font-size:1.5rem; font-weight:700; color:#22c55e;">${completed}</div>
          <div style="font-size:.8125rem; color:var(--color-text-muted);">Completed</div>
        </div>
        <div class="card" style="flex:1; min-width:100px; padding:.75rem 1rem; text-align:center;">
          <div style="font-size:1.5rem; font-weight:700; color:#22c55e;">${green}</div>
          <div style="font-size:.8125rem; color:var(--color-text-muted);">On Track</div>
        </div>
        <div class="card" style="flex:1; min-width:100px; padding:.75rem 1rem; text-align:center;">
          <div style="font-size:1.5rem; font-weight:700; color:#f59e0b;">${amber}</div>
          <div style="font-size:.8125rem; color:var(--color-text-muted);">At Risk</div>
        </div>
        <div class="card" style="flex:1; min-width:100px; padding:.75rem 1rem; text-align:center;">
          <div style="font-size:1.5rem; font-weight:700; color:#ef4444;">${red}</div>
          <div style="font-size:.8125rem; color:var(--color-text-muted);">Overdue</div>
        </div>
      </div>`;
  }

  /* ── main render ────────────────────────────────────────────────────── */
  function render(projectId) {
    if (!projectId) { renderPicker(); return; }

    const project = Projects.find(projectId);
    if (!project) { toast('Project not found', 'error'); renderPicker(); return; }

    setBreadcrumb([
      { label: 'Milestones', href: '/milestones' },
      { label: project.projectCode },
    ]);

    const milestones = byProject(projectId);
    const canEdit = Auth.canDo('manageProjects');

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Milestones — ${project.projectCode}</div>
          <div class="page-sub">${project.title} · ${project.clientName}</div>
        </div>
        <div style="display:flex; gap:.5rem; align-items:center; flex-wrap:wrap;">
          <button class="btn btn-outline btn-sm" data-csp-onclick="ViewMilestones.exportMilestones('${projectId}')">Export</button>
          ${canEdit ? `<button class="btn btn-primary" data-csp-onclick="ViewMilestones.openAddModal('${projectId}')">+ Add Milestone</button>` : ''}
        </div>
      </div>

      ${kpiBar(milestones)}

      <div style="display:flex; align-items:center; gap:.5rem; margin-bottom:1rem;">
        <button id="ms-btn-timeline" class="btn btn-sm ${_currentView === 'timeline' ? 'btn-primary' : 'btn-outline'}"
          data-csp-onclick="ViewMilestones.switchView('timeline')">Timeline</button>
        <button id="ms-btn-table" class="btn btn-sm ${_currentView === 'table' ? 'btn-primary' : 'btn-outline'}"
          data-csp-onclick="ViewMilestones.switchView('table')">Table</button>
      </div>

      <div id="ms-content" data-project="${projectId}">
        ${_currentView === 'timeline' ? renderTimeline(milestones, projectId) : renderTable(milestones, projectId)}
      </div>
    `);
  }

  function renderPicker() {
    setBreadcrumb([{ label: 'Milestones' }]);
    const projects   = Projects.all();
    const allMs      = DB.all('milestones');

    if (projects.length === 0) {
      renderMain(`
        <div class="page-header"><div class="page-title">Milestones</div></div>
        <div class="empty-state"><p>No projects found. Create a project first.</p></div>
      `);
      return;
    }

    const cards = projects.map(p => {
      const pMs       = allMs.filter(m => m.projectId === p.id);
      const total     = pMs.length;
      const completed = pMs.filter(m => computeRag(m) === 'COMPLETED').length;
      const redCount  = pMs.filter(m => computeRag(m) === 'RED').length;
      const pct       = total ? Math.round((completed / total) * 100) : 0;
      return `
        <div class="card" style="cursor:pointer; padding:1.25rem;"
          data-csp-onclick="ViewMilestones.render('${p.id}')">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:.5rem;">
            <div>
              <div class="font-mono" style="font-size:.8125rem; color:var(--color-text-muted);">${p.projectCode}</div>
              <div style="font-weight:600; margin-top:.1rem;">${p.title}</div>
              <div style="font-size:.8125rem; color:var(--color-text-muted);">${p.clientName}</div>
            </div>
            <span class="badge badge-outline">${p.status}</span>
          </div>
          <div style="display:flex; gap:.75rem; margin-top:.75rem; font-size:.8125rem; flex-wrap:wrap;">
            <span>${total} milestone${total !== 1 ? 's' : ''}</span>
            <span style="color:#22c55e;">${pct}% complete</span>
            ${redCount > 0 ? `<span style="color:#ef4444; font-weight:600;">⚠ ${redCount} overdue</span>` : ''}
          </div>
          <div style="margin-top:.75rem; background:var(--color-border-light); border-radius:4px; height:6px; overflow:hidden;">
            <div style="width:${pct}%; background:#22c55e; height:100%; border-radius:4px;"></div>
          </div>
        </div>`;
    }).join('');

    renderMain(`
      <div class="page-header">
        <div class="page-title">Milestones</div>
        <div class="page-sub">Select a project to view its milestone tracker</div>
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(280px, 1fr)); gap:1rem;">
        ${cards}
      </div>
    `);
  }

  /* ── timeline view ──────────────────────────────────────────────────── */
  function renderTimeline(milestones, projectId) {
    const canEdit = Auth.canDo('manageProjects');
    if (milestones.length === 0) {
      return `<div class="empty-state">
        <p>No milestones yet.</p>
        ${canEdit ? `<button class="btn btn-primary" data-csp-onclick="ViewMilestones.openAddModal('${projectId}')">+ Add First Milestone</button>` : ''}
      </div>`;
    }

    const nodes = milestones.map(m => {
      const rag      = computeRag(m);
      const ragColor = RAG_COLORS[rag] || '#94a3b8';
      const icon     = CATEGORY_ICONS[m.category] || '';
      const isOverdue = rag === 'RED';
      const wo = m.linkedWorkOrderId ? WorkOrders.find(m.linkedWorkOrderId) : null;

      return `
        <div style="display:flex; gap:1rem; padding:.75rem 0;
          border-bottom:1px solid var(--color-border-light);
          ${isOverdue ? 'border-left:3px solid #ef4444; padding-left:.75rem;' : ''}">
          <div style="display:flex; flex-direction:column; align-items:center; width:2rem; flex-shrink:0;">
            <div style="width:14px; height:14px; border-radius:50%; background:${ragColor};
              margin-top:.25rem; flex-shrink:0;"></div>
            <div style="width:2px; flex:1; background:var(--color-border-light); margin-top:.25rem;"></div>
          </div>
          <div style="flex:1; min-width:0;">
            <div style="font-weight:600;">${icon} ${m.title}</div>
            <div style="font-size:.8125rem; color:var(--color-text-muted); margin-top:.2rem;">
              Planned: ${fmtDate(m.plannedDate)}
              ${m.forecastDate ? ` · Forecast: ${fmtDate(m.forecastDate)}` : ''}
              ${m.actualDate   ? ` · Actual: ${fmtDate(m.actualDate)}`     : ''}
              ${m.owner        ? ` · Owner: ${m.owner}`                    : ''}
            </div>
            <div style="display:flex; gap:.4rem; flex-wrap:wrap; margin-top:.35rem;">
              ${ragBadge(rag)}
              <span class="badge badge-outline">${icon} ${m.category}</span>
              ${m.milestoneCode ? `<span class="badge badge-outline font-mono">${m.milestoneCode}</span>` : ''}
              ${wo ? `<span class="badge badge-info">${wo.workOrderCode}</span>` : ''}
            </div>
            ${m.notes ? `<div style="font-size:.8125rem; color:var(--color-text-muted); margin-top:.35rem;">${m.notes}</div>` : ''}
          </div>
          <div style="flex-shrink:0; display:flex; gap:.25rem; align-items:flex-start;">
            ${canEdit && rag !== 'COMPLETED' ? `<button class="btn btn-sm btn-outline" style="color:#22c55e;"
              data-csp-onclick="ViewMilestones.completeMilestone('${m.id}')">✓</button>` : ''}
            ${canEdit ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewMilestones.openEditModal('${m.id}')">Edit</button>` : ''}
            ${Auth.can(['ADMIN']) ? `<button class="btn btn-sm btn-danger" data-csp-onclick="ViewMilestones.deleteMilestone('${m.id}')">✕</button>` : ''}
          </div>
        </div>`;
    }).join('');

    return `<div class="card" style="padding:1rem;">${nodes}</div>`;
  }

  /* ── table view ─────────────────────────────────────────────────────── */
  function renderTable(milestones, projectId) {
    const canEdit = Auth.canDo('manageProjects');
    if (milestones.length === 0) {
      return `<div class="empty-state">
        <p>No milestones yet.</p>
        ${canEdit ? `<button class="btn btn-primary" data-csp-onclick="ViewMilestones.openAddModal('${projectId}')">+ Add First Milestone</button>` : ''}
      </div>`;
    }

    const rows = milestones.map(m => {
      const rag  = computeRag(m);
      const icon = CATEGORY_ICONS[m.category] || '';
      const wo   = m.linkedWorkOrderId ? WorkOrders.find(m.linkedWorkOrderId) : null;
      return `
        <tr>
          <td><span class="font-mono" style="font-size:.8125rem;">${m.milestoneCode || '—'}</span></td>
          <td><span style="font-weight:600;">${icon} ${m.title}</span></td>
          <td><span class="badge badge-outline">${m.category}</span></td>
          <td>${fmtDate(m.plannedDate)}</td>
          <td>${fmtDate(m.forecastDate)}</td>
          <td>${fmtDate(m.actualDate)}</td>
          <td>${m.owner || '—'}</td>
          <td>${wo ? `<span class="badge badge-info font-mono" style="font-size:.75rem;">${wo.workOrderCode}</span>` : '—'}</td>
          <td>${ragBadge(rag)}</td>
          <td style="white-space:nowrap;">
            ${canEdit && rag !== 'COMPLETED' ? `<button class="btn btn-sm btn-outline" style="color:#22c55e;"
              data-csp-onclick="ViewMilestones.completeMilestone('${m.id}')">✓</button> ` : ''}
            ${canEdit ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewMilestones.openEditModal('${m.id}')">Edit</button>` : ''}
            ${Auth.can(['ADMIN']) ? ` <button class="btn btn-sm btn-danger" data-csp-onclick="ViewMilestones.deleteMilestone('${m.id}')">✕</button>` : ''}
          </td>
        </tr>`;
    }).join('');

    return `
      <div class="card" style="padding:0; overflow-x:auto;">
        <table class="data-table">
          <thead><tr>
            <th>Code</th><th>Title</th><th>Category</th><th>Planned</th><th>Forecast</th>
            <th>Actual</th><th>Owner</th><th>Work Order</th><th>Status</th><th></th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  /* ── switchView ─────────────────────────────────────────────────────── */
  function switchView(view) {
    _currentView = view;

    // Update toggle buttons
    const btnTimeline = document.getElementById('ms-btn-timeline');
    const btnTable    = document.getElementById('ms-btn-table');
    if (btnTimeline) {
      btnTimeline.className = `btn btn-sm ${view === 'timeline' ? 'btn-primary' : 'btn-outline'}`;
    }
    if (btnTable) {
      btnTable.className = `btn btn-sm ${view === 'table' ? 'btn-primary' : 'btn-outline'}`;
    }

    // Determine current projectId from breadcrumb or re-render
    const content = document.getElementById('ms-content');
    if (!content) return;

    const projectId  = content.dataset.project;
    if (!projectId) return;
    const milestones = byProject(projectId);
    content.innerHTML = view === 'timeline'
      ? renderTimeline(milestones, projectId)
      : renderTable(milestones, projectId);
  }

  /* ── add modal ──────────────────────────────────────────────────────── */
  function openAddModal(projectId) {
    if (!Auth.canDo('manageProjects')) { toast('Not permitted', 'error'); return; }
    const workOrders = DB.filter('workOrders', wo => wo.projectId === projectId);
    const woOptions  = workOrders.map(wo =>
      `<option value="${wo.id}">${wo.workOrderCode}</option>`
    ).join('');
    const catOptions = CATEGORIES.map(c =>
      `<option value="${c}">${CATEGORY_ICONS[c] || ''} ${c}</option>`
    ).join('');
    const ragOptions = RAG_STATUSES.map(r =>
      `<option value="${r}" ${r === 'NOT_STARTED' ? 'selected' : ''}>${r}</option>`
    ).join('');

    Modal.open('Add Milestone', `
      <div class="form-group">
        <label for="ms-title" class="form-label">Title <span style="color:#ef4444">*</span></label>
        <input type="text" id="ms-title" class="form-control" placeholder="e.g. Equipment delivery to site" />
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:.75rem;">
        <div class="form-group">
          <label for="ms-category" class="form-label">Category <span style="color:#ef4444">*</span></label>
          <select id="ms-category" class="form-control">${catOptions}</select>
        </div>
        <div class="form-group">
          <label for="ms-rag" class="form-label">RAG Status</label>
          <select id="ms-rag" class="form-control">${ragOptions}</select>
        </div>
      </div>
      <div class="form-group">
        <label for="ms-description" class="form-label">Description</label>
        <textarea id="ms-description" class="form-control" rows="2" placeholder="Details..."></textarea>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:.75rem;">
        <div class="form-group">
          <label for="ms-planned" class="form-label">Planned Date <span style="color:#ef4444">*</span></label>
          <input type="date" id="ms-planned" class="form-control" />
        </div>
        <div class="form-group">
          <label for="ms-forecast" class="form-label">Forecast Date</label>
          <input type="date" id="ms-forecast" class="form-control" />
        </div>
      </div>
      <div class="form-group">
        <label for="ms-owner" class="form-label">Owner (responsible person)</label>
        <input type="text" id="ms-owner" class="form-control" placeholder="e.g. Site Engineer" />
      </div>
      <div class="form-group">
        <label for="ms-wo" class="form-label">Linked Work Order (optional)</label>
        <select id="ms-wo" class="form-control">
          <option value="">— None —</option>
          ${woOptions}
        </select>
      </div>
      <div class="form-group">
        <label for="ms-deps" class="form-label">Dependencies (comma-separated codes, e.g. MS-001, MS-002)</label>
        <input type="text" id="ms-deps" class="form-control" placeholder="MS-001, MS-002" />
      </div>
      <div class="form-group">
        <label for="ms-notes" class="form-label">Notes</label>
        <textarea id="ms-notes" class="form-control" rows="2" placeholder="Any additional notes..."></textarea>
      </div>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem;">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewMilestones.createMilestone('${projectId}')">Create Milestone</button>
      </div>
    `, 'md');
  }

  /* ── createMilestone ────────────────────────────────────────────────── */
  function createMilestone(projectId) {
    if (!Auth.canDo('manageProjects')) { toast('Not permitted', 'error'); return; }
    const title       = document.getElementById('ms-title')?.value?.trim();
    const category    = document.getElementById('ms-category')?.value;
    const description = document.getElementById('ms-description')?.value?.trim();
    const plannedDate = document.getElementById('ms-planned')?.value;
    const forecastDate= document.getElementById('ms-forecast')?.value || null;
    const owner       = document.getElementById('ms-owner')?.value?.trim();
    const ragStatus   = document.getElementById('ms-rag')?.value;
    const linkedWO    = document.getElementById('ms-wo')?.value || null;
    const dependencies= document.getElementById('ms-deps')?.value?.trim() || null;
    const notes       = document.getElementById('ms-notes')?.value?.trim();
    const u           = Auth.currentUser();

    if (!title)       { toast('Title is required', 'error'); return; }
    if (!plannedDate) { toast('Planned date is required', 'error'); return; }

    const code = nextCode();
    const now  = new Date().toISOString();

    DB.insert('milestones', {
      milestoneCode: code,
      projectId,
      title,
      description:       description || null,
      category,
      plannedDate,
      forecastDate,
      actualDate:        null,
      ragStatus,
      owner:             owner || null,
      linkedWorkOrderId: linkedWO,
      dependencies,
      notes:             notes || null,
      createdAt: now,
      updatedAt: now,
    });
    DB.audit(u.id, 'Milestone', code, 'CREATE', null, { title, category, plannedDate });

    toast(`Milestone ${code} created`, 'success');
    Modal.close();
    render(projectId);
  }

  /* ── edit modal ─────────────────────────────────────────────────────── */
  function openEditModal(id) {
    if (!Auth.canDo('manageProjects')) { toast('Not permitted', 'error'); return; }
    const m = DB.find('milestones', id);
    if (!m) { toast('Milestone not found', 'error'); return; }

    const workOrders = DB.filter('workOrders', wo => wo.projectId === m.projectId);
    const woOptions  = workOrders.map(wo =>
      `<option value="${wo.id}" ${wo.id === m.linkedWorkOrderId ? 'selected' : ''}>${wo.workOrderCode}</option>`
    ).join('');
    const catOptions = CATEGORIES.map(c =>
      `<option value="${c}" ${c === m.category ? 'selected' : ''}>${CATEGORY_ICONS[c] || ''} ${c}</option>`
    ).join('');
    const ragOptions = RAG_STATUSES.map(r =>
      `<option value="${r}" ${r === m.ragStatus ? 'selected' : ''}>${r}</option>`
    ).join('');

    Modal.open(`Edit Milestone — ${m.milestoneCode}`, `
      <div class="form-group">
        <label for="ms-title" class="form-label">Title <span style="color:#ef4444">*</span></label>
        <input type="text" id="ms-title" class="form-control" value="${m.title}" />
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:.75rem;">
        <div class="form-group">
          <label for="ms-category" class="form-label">Category</label>
          <select id="ms-category" class="form-control">${catOptions}</select>
        </div>
        <div class="form-group">
          <label for="ms-rag" class="form-label">RAG Status</label>
          <select id="ms-rag" class="form-control">${ragOptions}</select>
        </div>
      </div>
      <div class="form-group">
        <label for="ms-description" class="form-label">Description</label>
        <textarea id="ms-description" class="form-control" rows="2">${m.description || ''}</textarea>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:.75rem;">
        <div class="form-group">
          <label for="ms-planned" class="form-label">Planned Date <span style="color:#ef4444">*</span></label>
          <input type="date" id="ms-planned" class="form-control" value="${m.plannedDate || ''}" />
        </div>
        <div class="form-group">
          <label for="ms-forecast" class="form-label">Forecast Date</label>
          <input type="date" id="ms-forecast" class="form-control" value="${m.forecastDate || ''}" />
        </div>
        <div class="form-group">
          <label for="ms-actual" class="form-label">Actual Date</label>
          <input type="date" id="ms-actual" class="form-control" value="${m.actualDate || ''}" />
        </div>
      </div>
      <div class="form-group">
        <label for="ms-owner" class="form-label">Owner</label>
        <input type="text" id="ms-owner" class="form-control" value="${m.owner || ''}" />
      </div>
      <div class="form-group">
        <label for="ms-wo" class="form-label">Linked Work Order (optional)</label>
        <select id="ms-wo" class="form-control">
          <option value="">— None —</option>
          ${woOptions}
        </select>
      </div>
      <div class="form-group">
        <label for="ms-deps" class="form-label">Dependencies</label>
        <input type="text" id="ms-deps" class="form-control" value="${m.dependencies || ''}" />
      </div>
      <div class="form-group">
        <label for="ms-notes" class="form-label">Notes</label>
        <textarea id="ms-notes" class="form-control" rows="2">${m.notes || ''}</textarea>
      </div>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem;">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewMilestones.updateMilestone('${id}')">Save Changes</button>
      </div>
    `, 'md');
  }

  /* ── updateMilestone ────────────────────────────────────────────────── */
  function updateMilestone(id) {
    if (!Auth.canDo('manageProjects')) { toast('Not permitted', 'error'); return; }
    const m     = DB.find('milestones', id);
    if (!m) return;
    const u     = Auth.currentUser();
    const title = document.getElementById('ms-title')?.value?.trim();
    if (!title) { toast('Title is required', 'error'); return; }
    const plannedDate = document.getElementById('ms-planned')?.value;
    if (!plannedDate) { toast('Planned date is required', 'error'); return; }

    const patch = {
      title,
      category:          document.getElementById('ms-category')?.value,
      description:       document.getElementById('ms-description')?.value?.trim() || null,
      plannedDate,
      forecastDate:      document.getElementById('ms-forecast')?.value || null,
      actualDate:        document.getElementById('ms-actual')?.value   || null,
      owner:             document.getElementById('ms-owner')?.value?.trim() || null,
      ragStatus:         document.getElementById('ms-rag')?.value,
      linkedWorkOrderId: document.getElementById('ms-wo')?.value || null,
      dependencies:      document.getElementById('ms-deps')?.value?.trim() || null,
      notes:             document.getElementById('ms-notes')?.value?.trim() || null,
      updatedAt:         new Date().toISOString(),
    };

    // Auto-set COMPLETED if actualDate provided
    if (patch.actualDate && patch.ragStatus !== 'COMPLETED') {
      patch.ragStatus = 'COMPLETED';
    } else if (!patch.actualDate && m.actualDate && patch.ragStatus === 'COMPLETED') {
      patch.ragStatus = 'NOT_STARTED';
    }

    DB.update('milestones', id, patch);
    DB.audit(u.id, 'Milestone', id, 'UPDATE', m, patch);

    toast('Milestone updated', 'success');
    Modal.close();
    render(m.projectId);
  }

  /* ── completeMilestone ──────────────────────────────────────────────── */
  function completeMilestone(id) {
    if (!Auth.canDo('manageProjects')) { toast('Not permitted', 'error'); return; }
    const m = DB.find('milestones', id);
    if (!m) return;
    const u   = Auth.currentUser();
    const now = new Date().toISOString();
    const patch = {
      actualDate: now.split('T')[0],
      ragStatus:  'COMPLETED',
      updatedAt:  now,
    };
    DB.update('milestones', id, patch);
    DB.audit(u.id, 'Milestone', id, 'UPDATE', { ragStatus: m.ragStatus, actualDate: m.actualDate }, patch);
    toast('Milestone completed ✓', 'success');
    render(m.projectId);
  }

  /* ── deleteMilestone ────────────────────────────────────────────────── */
  function deleteMilestone(id) {
    if (!Auth.can(['ADMIN'])) { toast('Admin only', 'error'); return; }
    const m = DB.find('milestones', id);
    if (!m) return;

    Modal.open('Delete Milestone', `
      <p>Delete <strong>${m.milestoneCode} — ${m.title}</strong>?</p>
      <p style="color:var(--color-text-muted); font-size:.875rem; margin-top:.5rem;">This action cannot be undone.</p>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem;">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger" data-csp-onclick="ViewMilestones._confirmDelete('${id}')">Delete</button>
      </div>
    `, 'sm');
  }

  function _confirmDelete(id) {
    const m = DB.find('milestones', id);
    if (!m) return;
    const u = Auth.currentUser();
    DB.delete('milestones', id);
    DB.audit(u.id, 'Milestone', id, 'DELETE', m, null);
    toast('Milestone deleted', 'success');
    Modal.close();
    render(m.projectId);
  }

  /* ── exportMilestones ───────────────────────────────────────────────── */
  function exportMilestones(projectId) {
    const project    = Projects.find(projectId);
    if (!project) return;
    const milestones = byProject(projectId);

    const rows = milestones.map(m => {
      const rag      = computeRag(m);
      const ragColor = RAG_COLORS[rag] || '#94a3b8';
      const icon     = CATEGORY_ICONS[m.category] || '';
      return `<tr>
        <td>${m.milestoneCode || '—'}</td>
        <td>${icon} ${m.title}</td>
        <td>${m.category}</td>
        <td>${fmtDate(m.plannedDate)}</td>
        <td>${fmtDate(m.forecastDate)}</td>
        <td>${fmtDate(m.actualDate)}</td>
        <td>${m.owner || '—'}</td>
        <td style="text-align:center;">
          <span style="display:inline-block; padding:.2rem .6rem; border-radius:4px;
            background:${ragColor}22; color:${ragColor}; font-weight:700; font-size:.75rem; border:1px solid ${ragColor};">
            ${rag}
          </span>
        </td>
        <td>${m.notes || '—'}</td>
      </tr>`;
    }).join('');

    const html = `<!DOCTYPE html>
<html><head>
<meta charset="utf-8"/>
<title>Milestones — ${project.projectCode}</title>
<style>
  body { font-family: Arial, sans-serif; padding: 2rem; color: #1e293b; }
  h1 { font-size: 1.25rem; margin-bottom: .25rem; }
  p  { font-size: .875rem; color: #64748b; margin-bottom: 1.5rem; }
  table { width: 100%; border-collapse: collapse; font-size: .875rem; }
  th { background: #f1f5f9; text-align: left; padding: .5rem .75rem; border: 1px solid #e2e8f0; font-size: .75rem; text-transform: uppercase; letter-spacing: .05em; }
  td { padding: .5rem .75rem; border: 1px solid #e2e8f0; vertical-align: top; }
  tr:nth-child(even) td { background: #f8fafc; }
  @media print { body { padding: 0; } }
</style>
</head><body>
<h1>Milestone Tracker — ${project.projectCode}</h1>
<p>${project.title} · ${project.clientName} · Printed: ${new Date().toLocaleDateString('en-ZA')}</p>
<table>
  <thead><tr>
    <th>Code</th><th>Title</th><th>Category</th><th>Planned</th><th>Forecast</th>
    <th>Actual</th><th>Owner</th><th>Status</th><th>Notes</th>
  </tr></thead>
  <tbody>${rows}</tbody>
</table>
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

  /* ── public API ─────────────────────────────────────────────────────── */
  return {
    render,
    switchView,
    openAddModal,
    createMilestone,
    openEditModal,
    updateMilestone,
    completeMilestone,
    deleteMilestone,
    exportMilestones,
    _confirmDelete,
  };
})();
