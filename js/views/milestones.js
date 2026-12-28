/**
 * views/milestones.js — Project Milestone Tracker
 * Key deliverables with RAG status and timeline/table views.
 * Table: milestones
 */

const ViewMilestones = globalThis.ViewMilestones = (() => {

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
      <div class="csp-style-4b9495f53e">
        <div class="card csp-style-96cb93597f">
          <div class="csp-style-077bc2980d">${total}</div>
          <div class="csp-style-728711384f">Total</div>
        </div>
        <div class="card csp-style-96cb93597f">
          <div class="csp-style-c8e14f3c3f">${completed}</div>
          <div class="csp-style-728711384f">Completed</div>
        </div>
        <div class="card csp-style-96cb93597f">
          <div class="csp-style-c8e14f3c3f">${green}</div>
          <div class="csp-style-728711384f">On Track</div>
        </div>
        <div class="card csp-style-96cb93597f">
          <div class="csp-style-c75eca7093">${amber}</div>
          <div class="csp-style-728711384f">At Risk</div>
        </div>
        <div class="card csp-style-96cb93597f">
          <div class="csp-style-711bd1289d">${red}</div>
          <div class="csp-style-728711384f">Overdue</div>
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
          <div class="page-sub">${esc(project.title)} · ${esc(project.clientName)}</div>
        </div>
        <div class="csp-style-01d87f70c7">
          <button class="btn btn-outline btn-sm" data-csp-onclick="${sealDelegatedAction`ViewMilestones.exportMilestones('${projectId}')`}">Export</button>
          ${canEdit ? `<button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewMilestones.openAddModal('${projectId}')`}">+ Add Milestone</button>` : ''}
        </div>
      </div>

      ${kpiBar(milestones)}

      <div class="csp-style-281c4ddea4">
        <button id="ms-btn-timeline" class="btn btn-sm ${_currentView === 'timeline' ? 'btn-primary' : 'btn-outline'}"
          data-csp-onclick="${sealDelegatedAction`ViewMilestones.switchView('timeline')`}">Timeline</button>
        <button id="ms-btn-table" class="btn btn-sm ${_currentView === 'table' ? 'btn-primary' : 'btn-outline'}"
          data-csp-onclick="${sealDelegatedAction`ViewMilestones.switchView('table')`}">Table</button>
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
        <div class="card csp-style-49f1baa76b"
          data-csp-onclick="${sealDelegatedAction`ViewMilestones.render('${p.id}')`}">
          <div class="csp-style-5c71efb0ec">
            <div>
              <div class="font-mono csp-style-728711384f">${p.projectCode}</div>
              <div class="csp-style-51d4813cca">${esc(p.title)}</div>
              <div class="csp-style-728711384f">${esc(p.clientName)}</div>
            </div>
            <span class="badge badge-outline">${p.status}</span>
          </div>
          <div class="csp-style-fafac75e7e">
            <span>${total} milestone${total !== 1 ? 's' : ''}</span>
            <span class="csp-style-6fe47583b2">${pct}% complete</span>
            ${redCount > 0 ? `<span class="csp-style-3927dac3b1">⚠ ${redCount} overdue</span>` : ''}
          </div>
          <div class="csp-style-9fa00c7ecc">
            <div data-csp-style="width:${pct}%; background:#22c55e; height:100%; border-radius:4px;"></div>
          </div>
        </div>`;
    }).join('');

    renderMain(`
      <div class="page-header">
        <div class="page-title">Milestones</div>
        <div class="page-sub">Select a project to view its milestone tracker</div>
      </div>
      <div class="csp-style-fe8e56bf4e">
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
        ${canEdit ? `<button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewMilestones.openAddModal('${projectId}')`}">+ Add First Milestone</button>` : ''}
      </div>`;
    }

    const nodes = milestones.map(m => {
      const rag      = computeRag(m);
      const ragColor = RAG_COLORS[rag] || '#94a3b8';
      const icon     = CATEGORY_ICONS[m.category] || '';
      const isOverdue = rag === 'RED';
      const wo = m.linkedWorkOrderId ? WorkOrders.find(m.linkedWorkOrderId) : null;

      return `
        <div data-csp-style="display:flex; gap:1rem; padding:.75rem 0;
          border-bottom:1px solid var(--color-border-light);
          ${isOverdue ? 'border-left:3px solid #ef4444; padding-left:.75rem;' : ''}">
          <div class="csp-style-3dde6e3a5d">
            <div data-csp-style="width:14px; height:14px; border-radius:50%; background:${ragColor};
              margin-top:.25rem; flex-shrink:0;"></div>
            <div class="csp-style-4e4713a4c6"></div>
          </div>
          <div class="csp-style-725297c13d">
            <div class="csp-style-0b87e9e0af">${icon} ${esc(m.title)}</div>
            <div class="csp-style-4eaa77e09c">
              Planned: ${fmtDate(m.plannedDate)}
              ${m.forecastDate ? ` · Forecast: ${fmtDate(m.forecastDate)}` : ''}
              ${m.actualDate   ? ` · Actual: ${fmtDate(m.actualDate)}`     : ''}
              ${m.owner        ? ` · Owner: ${m.owner}`                    : ''}
            </div>
            <div class="csp-style-a56daa5606">
              ${ragBadge(rag)}
              <span class="badge badge-outline">${icon} ${m.category}</span>
              ${m.milestoneCode ? `<span class="badge badge-outline font-mono">${m.milestoneCode}</span>` : ''}
              ${wo ? `<span class="badge badge-info">${wo.workOrderCode}</span>` : ''}
            </div>
            ${m.notes ? `<div class="csp-style-1a3fd15b9e">${esc(m.notes)}</div>` : ''}
          </div>
          <div class="csp-style-4dcb09964b">
            ${canEdit && rag !== 'COMPLETED' ? `<button class="btn btn-sm btn-outline csp-style-6fe47583b2"
              data-csp-onclick="${sealDelegatedAction`ViewMilestones.completeMilestone('${m.id}')`}">✓</button>` : ''}
            ${canEdit ? `<button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewMilestones.openEditModal('${m.id}')`}">Edit</button>` : ''}
            ${Auth.can(['ADMIN']) ? `<button class="btn btn-sm btn-danger" data-csp-onclick="${sealDelegatedAction`ViewMilestones.deleteMilestone('${m.id}')`}">✕</button>` : ''}
          </div>
        </div>`;
    }).join('');

    return `<div class="card csp-style-c951e35a79">${nodes}</div>`;
  }

  /* ── table view ─────────────────────────────────────────────────────── */
  function renderTable(milestones, projectId) {
    const canEdit = Auth.canDo('manageProjects');
    if (milestones.length === 0) {
      return `<div class="empty-state">
        <p>No milestones yet.</p>
        ${canEdit ? `<button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewMilestones.openAddModal('${projectId}')`}">+ Add First Milestone</button>` : ''}
      </div>`;
    }

    const rows = milestones.map(m => {
      const rag  = computeRag(m);
      const icon = CATEGORY_ICONS[m.category] || '';
      const wo   = m.linkedWorkOrderId ? WorkOrders.find(m.linkedWorkOrderId) : null;
      return `
        <tr>
          <td><span class="font-mono csp-style-7962ce13f7">${m.milestoneCode || '—'}</span></td>
          <td><span class="csp-style-0b87e9e0af">${icon} ${esc(m.title)}</span></td>
          <td><span class="badge badge-outline">${m.category}</span></td>
          <td>${fmtDate(m.plannedDate)}</td>
          <td>${fmtDate(m.forecastDate)}</td>
          <td>${fmtDate(m.actualDate)}</td>
          <td>${m.owner || '—'}</td>
          <td>${wo ? `<span class="badge badge-info font-mono csp-style-a5982facce">${wo.workOrderCode}</span>` : '—'}</td>
          <td>${ragBadge(rag)}</td>
          <td class="csp-style-a9efa5449f">
            ${canEdit && rag !== 'COMPLETED' ? `<button class="btn btn-sm btn-outline csp-style-6fe47583b2"
              data-csp-onclick="${sealDelegatedAction`ViewMilestones.completeMilestone('${m.id}')`}">✓</button> ` : ''}
            ${canEdit ? `<button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewMilestones.openEditModal('${m.id}')`}">Edit</button>` : ''}
            ${Auth.can(['ADMIN']) ? ` <button class="btn btn-sm btn-danger" data-csp-onclick="${sealDelegatedAction`ViewMilestones.deleteMilestone('${m.id}')`}">✕</button>` : ''}
          </td>
        </tr>`;
    }).join('');

    return `
      <div class="card csp-style-2163497481">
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
        <label for="ms-title" class="form-label">Title <span class="csp-style-b0eb59c131">*</span></label>
        <input type="text" id="ms-title" class="form-control" placeholder="e.g. Equipment delivery to site" />
      </div>
      <div class="csp-style-4f96fd12b6">
        <div class="form-group">
          <label for="ms-category" class="form-label">Category <span class="csp-style-b0eb59c131">*</span></label>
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
      <div class="csp-style-4f96fd12b6">
        <div class="form-group">
          <label for="ms-planned" class="form-label">Planned Date <span class="csp-style-b0eb59c131">*</span></label>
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
      <div class="csp-style-a515b617fa">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewMilestones.createMilestone('${projectId}')`}">Create Milestone</button>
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
        <label for="ms-title" class="form-label">Title <span class="csp-style-b0eb59c131">*</span></label>
        <input type="text" id="ms-title" class="form-control" value="${esc(m.title)}" />
      </div>
      <div class="csp-style-4f96fd12b6">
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
        <textarea id="ms-description" class="form-control" rows="2">${esc(m.description || '')}</textarea>
      </div>
      <div class="csp-style-5c353624f1">
        <div class="form-group">
          <label for="ms-planned" class="form-label">Planned Date <span class="csp-style-b0eb59c131">*</span></label>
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
        <textarea id="ms-notes" class="form-control" rows="2">${esc(m.notes || '')}</textarea>
      </div>
      <div class="csp-style-a515b617fa">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewMilestones.updateMilestone('${id}')`}">Save Changes</button>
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
      <p>Delete <strong>${m.milestoneCode} — ${esc(m.title)}</strong>?</p>
      <p class="csp-style-fc2e96b6b7">This action cannot be undone.</p>
      <div class="csp-style-a515b617fa">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-danger" data-csp-onclick="${sealDelegatedAction`ViewMilestones._confirmDelete('${id}')`}">Delete</button>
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
        <td>${icon} ${esc(m.title)}</td>
        <td>${m.category}</td>
        <td>${fmtDate(m.plannedDate)}</td>
        <td>${fmtDate(m.forecastDate)}</td>
        <td>${fmtDate(m.actualDate)}</td>
        <td>${m.owner || '—'}</td>
        <td class="csp-style-dac4fe6c9b">
          <span data-csp-style="display:inline-block; padding:.2rem .6rem; border-radius:4px;
            background:${ragColor}22; color:${ragColor}; font-weight:700; font-size:.75rem; border:1px solid ${ragColor};">
            ${rag}
          </span>
        </td>
        <td>${esc(m.notes || '—')}</td>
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
<p>${esc(project.title)} · ${esc(project.clientName)} · Printed: ${new Date().toLocaleDateString('en-ZA')}</p>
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
