/**
 * views/projects.js — Project list & detail
 */

const ViewProjects = (() => {

  /* ── Constants ──────────────────────────────────────────────────────── */
  const STATUSES = ['DRAFT', 'PLANNING', 'ACTIVE', 'SUSPENDED', 'COMPLETED', 'CLOSED'];
  const isFinished = s => ['CLOSED', 'COMPLETED'].includes(s);

  /* ── State ──────────────────────────────────────────────────────────── */
  let _viewMode = 'grid'; // 'grid' | 'table'

  /* ── Inline SVG icons ───────────────────────────────────────────────── */
  function iconGrid() {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
      <rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>
    </svg>`;
  }

  function iconList() {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/>
      <line x1="8" y1="18" x2="21" y2="18"/>
      <line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/>
      <line x1="3" y1="18" x2="3.01" y2="18"/>
    </svg>`;
  }

  function iconArrow() {
    return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <line x1="5" y1="12" x2="19" y2="12"/>
      <polyline points="12 5 19 12 12 19"/>
    </svg>`;
  }

  function iconCalendar() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
      <line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/>
      <line x1="3" y1="10" x2="21" y2="10"/>
    </svg>`;
  }

  function iconUser() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/>
      <circle cx="12" cy="7" r="4"/>
    </svg>`;
  }

  function iconZap() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
    </svg>`;
  }

  function iconClipboard() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/>
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>
    </svg>`;
  }

  function iconMapPin() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/>
      <circle cx="12" cy="10" r="3"/>
    </svg>`;
  }

  function iconAlertTriangle() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
      <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
    </svg>`;
  }

  /* ── Helpers ─────────────────────────────────────────────────────────── */

  function wosByProject(pid) {
    return WorkOrders.all().filter(w => w.projectId === pid);
  }

  function projectProgress(pid) {
    const wos = wosByProject(pid);
    if (!wos.length) return { passed: 0, total: 0, pct: 0 };
    let passed = 0, total = 0;
    wos.forEach(wo => {
      const steps = CommissioningSteps.byWorkOrder(wo.id);
      total  += steps.length;
      passed += steps.filter(s => s.status === 'PASSED').length;
    });
    return { passed, total, pct: total ? Math.round((passed / total) * 100) : 0 };
  }

  function isOverdue(iso) {
    if (!iso) return false;
    return new Date(iso) < new Date();
  }

  function statusAccentColor(status) {
    const map = {
      ACTIVE:    'var(--brand-500)',
      PLANNING:  'var(--blue-500, #3b82f6)',
      SUSPENDED: 'var(--yellow-500, #eab308)',
      CLOSED:    'var(--gray-400)',
      COMPLETED: 'var(--gray-400)',
    };
    return map[status] || 'var(--gray-300)';
  }

  /* ── List ────────────────────────────────────────────────────────────── */
  function render() {
    setBreadcrumb([{ label: 'Projects' }]);
    const canManage = Auth.canDo('manageProjects');
    const all       = Projects.all();
    const total     = all.length;
    const active    = all.filter(p => p.status === 'ACTIVE').length;
    const planning  = all.filter(p => p.status === 'PLANNING').length;
    const closed    = all.filter(p => isFinished(p.status)).length;

    renderMain(`
      <!-- Page header -->
      <div class="page-header">
        <div>
          <div class="page-title">Projects
            <span style="font-size:.875rem;font-weight:500;color:var(--gray-500);margin-left:.5rem">${total}</span>
          </div>
          <div class="page-sub">Field service projects across all sites</div>
        </div>
        <div class="page-actions">
          ${canManage ? `
            <button class="btn btn-primary" data-csp-onclick="ViewProjects.openCreate()">
              ${iconPlus()} New Project
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Stat row -->
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin-bottom:1.5rem">
        ${statCard('Total', total, 'var(--gray-500)', '📁')}
        ${statCard('Active', active, 'var(--brand-500)', '▶')}
        ${statCard('Planning', planning, '#3b82f6', '◎')}
        ${statCard('Closed', closed, 'var(--gray-400)', '✓')}
      </div>

      <!-- Filter bar + view toggle -->
      <div style="display:flex;align-items:center;gap:.75rem;margin-bottom:1.25rem;flex-wrap:wrap">
        <div class="filter-bar" style="flex:1;min-width:240px;margin:0">
          <input type="search" id="proj-search" placeholder="Search code, title, client…"
            data-csp-oninput="ViewProjects.applyFilter()" style="flex:1">
          <select id="proj-status" data-csp-onchange="ViewProjects.applyFilter()">
            <option value="">All Statuses</option>
            ${STATUSES.map(s => `<option>${s}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex;gap:.25rem;flex-shrink:0">
          <button id="btn-view-grid" class="btn btn-sm ${_viewMode === 'grid' ? 'btn-primary' : 'btn-secondary'}"
            data-csp-onclick="ViewProjects.setView('grid')" title="Grid view">${iconGrid()}</button>
          <button id="btn-view-table" class="btn btn-sm ${_viewMode === 'table' ? 'btn-primary' : 'btn-secondary'}"
            data-csp-onclick="ViewProjects.setView('table')" title="Table view">${iconList()}</button>
        </div>
      </div>

      <!-- Content area -->
      <div id="proj-content"></div>
    `);
    applyFilter();
  }

  function statCard(label, value, color, icon) {
    return `
      <div class="card" style="padding:1rem 1.25rem">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.375rem">
          <span style="font-size:.75rem;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:var(--gray-500)">${label}</span>
          <span style="font-size:1rem;opacity:.6">${icon}</span>
        </div>
        <div style="font-size:1.875rem;font-weight:700;color:${color};line-height:1">${value}</div>
      </div>`;
  }

  function applyFilter() {
    const q  = (document.getElementById('proj-search')?.value || '').toLowerCase();
    const st = document.getElementById('proj-status')?.value || '';
    let list = Projects.all();
    if (q)  list = list.filter(p => (p.projectCode + p.title + p.clientName).toLowerCase().includes(q));
    if (st) list = list.filter(p => p.status === st);
    if (_viewMode === 'grid') renderGrid(list);
    else renderTable(list);
  }

  function setView(mode) {
    _viewMode = mode;
    document.getElementById('btn-view-grid')?.classList.toggle('btn-primary',  mode === 'grid');
    document.getElementById('btn-view-grid')?.classList.toggle('btn-secondary', mode !== 'grid');
    document.getElementById('btn-view-table')?.classList.toggle('btn-primary',  mode === 'table');
    document.getElementById('btn-view-table')?.classList.toggle('btn-secondary', mode !== 'table');
    applyFilter();
  }

  /* ── Grid view ──────────────────────────────────────────────────────── */
  function renderGrid(list) {
    const el = document.getElementById('proj-content');
    if (!el) return;
    if (list.length === 0) {
      el.innerHTML = emptyState('No projects match your filters', 'Try adjusting your search or status filter.');
      return;
    }
    el.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:1.25rem">
        ${list.map(p => projectCard(p)).join('')}
      </div>`;
  }

  function projectCard(p) {
    const mgr    = Users.find(p.managerId);
    const tCount = Transformers.byProject(p.id).length;
    const wos    = wosByProject(p.id);
    const prog   = projectProgress(p.id);
    const over   = isOverdue(p.targetDate) && !isFinished(p.status);
    const accent = statusAccentColor(p.status);

    const _cardAccent = p.status === 'ACTIVE' ? 'card-accent-green'
      : p.status === 'PLANNING' ? 'card-accent-brand'
      : p.status === 'SUSPENDED' ? 'card-accent-yellow'
      : p.status === 'CLOSED' ? 'card-accent-red'
      : '';
    return `
      <div class="card card-interactive ${_cardAccent}" style="cursor:pointer;overflow:hidden"
        data-csp-onclick="Router.navigate('/projects/${p.id}')">

        <!-- Accent bar -->
        <div style="height:3px;background:${accent};margin:-0px"></div>

        <div style="padding:1rem 1.125rem .875rem">
          <!-- Top row: code + status badge -->
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:.5rem;margin-bottom:.625rem">
            <span style="font-family:monospace;font-size:.75rem;font-weight:700;color:var(--gray-500);
              background:var(--gray-50);border:1px solid var(--gray-200);border-radius:4px;
              padding:.1rem .45rem;letter-spacing:.03em">${esc(p.projectCode)}</span>
            ${badge(p.status)}
          </div>

          <!-- Title -->
          <div style="font-size:.9375rem;font-weight:600;color:var(--gray-900);line-height:1.35;
            margin-bottom:.5rem;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">
            ${esc(p.title)}
          </div>

          <!-- Client / substation / state -->
          <div style="display:flex;flex-direction:column;gap:.2rem;margin-bottom:.875rem">
            <div style="display:flex;align-items:center;gap:.375rem;font-size:.8125rem;color:var(--gray-600)">
              ${iconUser()} <span style="font-weight:500">${esc(p.clientName)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:.375rem;font-size:.8125rem;color:var(--gray-500)">
              ${iconMapPin()} <span>${esc(p.substationName || '—')}${p.stateCode ? ` · <strong>${esc(p.stateCode)}</strong>` : ''}</span>
            </div>
          </div>

          <!-- Inline stats row -->
          <div style="display:flex;gap:1rem;margin-bottom:.875rem">
            <div style="display:flex;align-items:center;gap:.35rem;font-size:.8125rem;color:var(--gray-600)">
              ${iconZap()}
              <span><strong style="color:var(--gray-800)">${tCount}</strong> transformer${tCount !== 1 ? 's' : ''}</span>
            </div>
            <div style="display:flex;align-items:center;gap:.35rem;font-size:.8125rem;color:var(--gray-600)">
              ${iconClipboard()}
              <span><strong style="color:var(--gray-800)">${wos.length}</strong> WO${wos.length !== 1 ? 's' : ''}</span>
            </div>
          </div>

          <!-- Progress bar -->
          <div style="margin-bottom:.875rem">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.3rem">
              <span style="font-size:.75rem;color:var(--gray-500)">Steps passed</span>
              <span style="font-size:.75rem;font-weight:600;color:${prog.pct === 100 ? 'var(--green-600,#16a34a)' : 'var(--gray-700)'}">
                ${prog.passed}/${prog.total} &nbsp;(${prog.pct}%)
              </span>
            </div>
            <div class="progress-bar-wrap" style="height:5px">
              <div class="progress-bar" style="width:${prog.pct}%;background:${prog.pct === 100 ? 'var(--green-500,#22c55e)' : accent}"></div>
            </div>
          </div>

          <!-- Footer: target date + manager -->
          <div style="display:flex;align-items:center;justify-content:space-between;
            padding-top:.75rem;border-top:1px solid var(--gray-100)">
            <div style="display:flex;align-items:center;gap:.35rem;font-size:.8125rem;
              color:${over ? 'var(--red-600,#dc2626)' : 'var(--gray-500)'}">
              ${over ? iconAlertTriangle() : iconCalendar()}
              <span>${over ? '<strong>Overdue</strong> · ' : ''}${fmtDate(p.targetDate)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:.375rem;font-size:.8125rem;color:var(--gray-500)">
              <div class="avatar avatar-sm">
                ${mgr ? mgr.fullName.split(' ').map(n => n[0]).slice(0,2).join('').toUpperCase() : '?'}
              </div>
              <span>${mgr ? mgr.fullName.split(' ')[0] : '—'}</span>
            </div>
          </div>
        </div>
      </div>`;
  }

  /* ── Table view ──────────────────────────────────────────────────────── */
  function renderTable(list) {
    const el = document.getElementById('proj-content');
    if (!el) return;
    const canManage = Auth.canDo('manageProjects');
    if (list.length === 0) {
      el.innerHTML = emptyState('No projects match your filters', 'Try adjusting your search or status filter.');
      return;
    }
    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>Code</th>
            <th>Title</th>
            <th>Client</th>
            <th>Status</th>
            <th style="text-align:center">Transformers</th>
            <th style="text-align:center">WOs</th>
            <th>Target Date</th>
            <th>Manager</th>
            <th>Actions</th>
          </tr></thead>
          <tbody>
            ${list.map(p => {
              const mgr    = Users.find(p.managerId);
              const tCount = Transformers.byProject(p.id).length;
              const wCount = wosByProject(p.id).length;
              const over   = isOverdue(p.targetDate) && !isFinished(p.status);
              return `
              <tr>
                <td>
                  <span style="font-family:monospace;font-size:.8125rem;font-weight:700;cursor:pointer;
                    color:var(--brand-600)"
                data-csp-onclick="Router.navigate('/projects/${p.id}')">${esc(p.projectCode)}</span>
                </td>
                <td>
                  <span style="font-weight:500;cursor:pointer"
                    data-csp-onclick="Router.navigate('/projects/${p.id}')">${esc(p.title)}</span>
                  <div style="font-size:.75rem;color:var(--gray-500)">${esc(p.substationName || '')}${p.stateCode ? ' · ' + esc(p.stateCode) : ''}</div>
                </td>
                <td style="font-size:.875rem">${esc(p.clientName)}</td>
                <td>${badge(p.status)}</td>
                <td style="text-align:center;font-size:.875rem;font-weight:600">${tCount}</td>
                <td style="text-align:center;font-size:.875rem;font-weight:600">${wCount}</td>
                <td>
                  <span style="font-size:.875rem;display:flex;align-items:center;gap:.3rem;
                    color:${over ? 'var(--red-600,#dc2626)' : 'var(--gray-700)'}">
                    ${over ? iconAlertTriangle() : ''}
                    ${fmtDate(p.targetDate)}
                  </span>
                </td>
                <td style="font-size:.875rem">${mgr ? esc(mgr.fullName) : '—'}</td>
                <td>
                  <div class="table-action-cell">
                    <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/projects/${p.id}')">
                      ${iconEye()} View
                    </button>
                    ${canManage ? `
                      <button class="btn btn-secondary btn-sm btn-icon" title="Edit"
                        data-csp-onclick="ViewProjects.openEdit('${p.id}')">${iconEdit()}</button>
                      <button class="btn btn-danger btn-sm btn-icon" title="Delete"
                        data-csp-onclick="ViewProjects.confirmDelete('${p.id}')">${iconTrash()}</button>
                    ` : ''}
                  </div>
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
  }

  /* ── Detail ──────────────────────────────────────────────────────────── */
  function renderDetail(pid) {
    const p = Projects.find(pid);
    if (!p) { toast('Project not found', 'danger'); Router.navigate('/projects'); return; }

    const mgr        = Users.find(p.managerId);
    const transformers = Transformers.byProject(pid);
    const wos        = wosByProject(pid);
    const prog       = projectProgress(pid);
    const canManage  = Auth.canDo('manageProjects');
    const u          = Auth.currentUser();
    const canEdit    = canManage || (u && u.id === p.managerId);

    // Open PTWs (permits to work)
    const woIds      = new Set(wos.map(w => w.id));
    const ptws       = PermitsToWork.all().filter(pt => woIds.has(pt.workOrderId) && ['ISSUED', 'ACTIVE', 'SUSPENDED'].includes(pt.status));

    setBreadcrumb([
      { label: 'Projects', href: '/projects' },
      { label: p.projectCode },
    ]);

    const over = isOverdue(p.targetDate) && !isFinished(p.status);
    const accent = statusAccentColor(p.status);

    renderMain(`
      <!-- Page header -->
      <div class="page-header">
        <div>
          <div style="display:flex;align-items:center;gap:.625rem;margin-bottom:.25rem">
            <span style="font-family:monospace;font-size:.875rem;font-weight:700;color:var(--gray-500);
              background:var(--gray-100);border:1px solid var(--gray-200);border-radius:5px;
              padding:.175rem .55rem">${esc(p.projectCode)}</span>
            ${badge(p.status)}
            ${over ? `<span style="display:inline-flex;align-items:center;gap:.3rem;font-size:.75rem;
              font-weight:600;color:var(--red-600,#dc2626);background:#fef2f2;border:1px solid #fecaca;
              border-radius:4px;padding:.175rem .55rem">${iconAlertTriangle()} Overdue</span>` : ''}
          </div>
          <div class="page-title" style="margin-bottom:.25rem">${esc(p.title)}</div>
          <div class="page-sub" style="display:flex;align-items:center;gap:.5rem">
            ${iconUser()} ${esc(p.clientName)}
            &nbsp;·&nbsp;
            ${iconMapPin()} ${esc(p.substationName || '—')}${p.stateCode ? `, ${esc(p.stateCode)}` : ''}
          </div>
        </div>
        <div class="page-actions">
          ${canEdit ? `
            <button class="btn btn-secondary" data-csp-onclick="ViewProjects.openEdit('${p.id}')">
              ${iconEdit()} Edit Project
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Stats row -->
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin-bottom:1.5rem">
        ${detailStatCard('Transformers', transformers.length, '#3b82f6', iconZap(), 'stat-brand')}
        ${detailStatCard('Work Orders', wos.length, 'var(--brand-500)', iconClipboard(), 'stat-brand')}
        ${detailStatCard('Steps Passed', prog.passed + ' / ' + prog.total, '#16a34a', '✓', 'stat-green')}
        ${detailStatCard('Open PTWs', ptws.length, ptws.length > 0 ? '#dc2626' : 'var(--gray-400)', iconAlertTriangle(), ptws.length > 0 ? 'stat-red' : '')}
      </div>

      <!-- Header info card -->
      <div class="card" style="margin-bottom:1.25rem;overflow:hidden">
        <div style="height:3px;background:${accent}"></div>
        <div class="card-body">
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:1rem">
            ${infoItem('Client', esc(p.clientName))}
            ${infoItem('Substation', esc(p.substationName || '—'))}
            ${infoItem('State', esc(p.stateCode || '—'))}
            ${infoItem('Manager', mgr ? esc(mgr.fullName) : '—')}
            ${infoItem('Contracted', fmtDate(p.contractedDate))}
            ${infoItem('Target Date', fmtDate(p.targetDate), over ? '#dc2626' : null)}
            ${infoItem('Created', fmtDate(p.createdAt))}
            ${(p.latitude ?? p.lat) != null && (p.longitude ?? p.lng) != null ? infoItem('Coordinates', `${Number(p.latitude ?? p.lat).toFixed(4)}, ${Number(p.longitude ?? p.lng).toFixed(4)}`) : ''}
          </div>
        </div>
      </div>

      <!-- Tab navigation -->
      <div style="display:flex;gap:0;border-bottom:2px solid var(--gray-200);margin-bottom:1.25rem">
        ${tabBtn('tab-transformers', 'Transformers', transformers.length, true)}
        ${tabBtn('tab-workorders',   'Work Orders',  wos.length,          false)}
        ${tabBtn('tab-timeline',     'Timeline',     null,                false)}
      </div>

      <!-- Tab panels -->
      <div id="tab-transformers" class="tab-panel">
        ${renderTransformersTab(p, transformers, canManage)}
      </div>
      <div id="tab-workorders" class="tab-panel" style="display:none">
        ${renderWorkOrdersTab(p, wos)}
      </div>
      <div id="tab-timeline" class="tab-panel" style="display:none">
        ${renderTimelineTab(p, wos, prog)}
      </div>
    `);
  }

  function detailStatCard(label, value, color, icon, statCls) {
    return `
      <div class="stat-card ${statCls || ''}" style="padding:1rem 1.25rem">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.375rem">
          <span style="font-size:.75rem;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:var(--gray-500)">${label}</span>
          <span style="color:${color};opacity:.7;font-size:1rem">${icon}</span>
        </div>
        <div style="font-size:1.625rem;font-weight:700;color:${color};line-height:1">${value}</div>
      </div>`;
  }

  function infoItem(label, value, color) {
    return `
      <div>
        <div style="font-size:.6875rem;font-weight:600;text-transform:uppercase;letter-spacing:.06em;
          color:var(--gray-500);margin-bottom:.25rem">${label}</div>
        <div style="font-size:.875rem;font-weight:500;color:${color || 'var(--gray-800)'};">${value}</div>
      </div>`;
  }

  function tabBtn(id, label, count, active) {
    const countHtml = count !== null
      ? `<span class="tab-count">${count}</span>`
      : '';
    return `
      <button id="tbtn-${id}" data-csp-onclick="ViewProjects._switchTab('${id}')"
        style="padding:.625rem 1rem;font-size:.875rem;font-weight:600;border:none;background:transparent;cursor:pointer;
          border-bottom:2px solid ${active ? 'var(--brand-500)' : 'transparent'};
          color:${active ? 'var(--brand-600)' : 'var(--gray-500)'};
          margin-bottom:-2px;transition:color .15s,border-color .15s">
        ${label}${countHtml}
      </button>`;
  }

  function _switchTab(activeId) {
    const tabs = ['tab-transformers', 'tab-workorders', 'tab-timeline'];
    tabs.forEach(id => {
      const panel = document.getElementById(id);
      const btn   = document.getElementById('tbtn-' + id);
      const isActive = id === activeId;
      if (panel) panel.style.display = isActive ? '' : 'none';
      if (btn) {
        btn.style.borderBottomColor = isActive ? 'var(--brand-500)' : 'transparent';
        btn.style.color = isActive ? 'var(--brand-600)' : 'var(--gray-500)';
      }
    });
  }

  /* ── Transformers tab ───────────────────────────────────────────────── */
  function renderTransformersTab(p, transformers, canManage) {
    if (!transformers.length) {
      return emptyState('No transformers in this project', 'Add a transformer to get started.');
    }
    return `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:1rem">
        ${transformers.map(t => transformerCard(t, p)).join('')}
      </div>`;
  }

  function transformerCard(t, p) {
    const woCount = WorkOrders.byTransformer(t.id).length;
    return `
      <div class="card" style="overflow:hidden">
        <div style="height:2px;background:${statusAccentColor(t.status || 'PLANNING')}"></div>
        <div style="padding:.875rem 1rem">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:.5rem">
            <div>
              <div style="font-family:monospace;font-size:.8125rem;font-weight:700;color:var(--gray-700)">${esc(t.serialNumber || '—')}</div>
              <div style="font-size:.75rem;color:var(--gray-500);margin-top:.1rem">${t.tagNumber ? 'Tag: ' + esc(t.tagNumber) : ''}</div>
            </div>
            ${badge(t.status)}
          </div>
          <div style="display:flex;gap:1.25rem;margin-bottom:.75rem">
            ${t.mvaRating ? `<div style="font-size:.8125rem;color:var(--gray-600)"><strong style="color:var(--gray-800)">${t.mvaRating}</strong> MVA</div>` : ''}
            ${t.kvPrimary ? `<div style="font-size:.8125rem;color:var(--gray-600)"><strong style="color:var(--gray-800)">${t.kvPrimary}/${t.kvSecondary || '?'}</strong> kV</div>` : ''}
            <div style="font-size:.8125rem;color:var(--gray-600)"><strong style="color:var(--gray-800)">${woCount}</strong> WO${woCount !== 1 ? 's' : ''}</div>
          </div>
          <button class="btn btn-secondary btn-sm" style="width:100%;display:flex;align-items:center;justify-content:center;gap:.35rem"
            data-csp-onclick="Router.navigate('/projects/${p.id}/transformers/${t.id}')">
            View Details ${iconArrow()}
          </button>
        </div>
      </div>`;
  }

  /* ── Work Orders tab ────────────────────────────────────────────────── */
  function renderWorkOrdersTab(p, wos) {
    if (!wos.length) {
      return emptyState('No work orders in this project', 'Work orders will appear here once created.');
    }
    return `
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>Code</th><th>Type</th><th>Transformer</th>
            <th>Status</th><th>Progress</th><th>Assignee</th><th>Scheduled</th>
          </tr></thead>
          <tbody>
            ${wos.map(wo => {
              const t    = Transformers.find(wo.transformerId);
              const asgn = Users.find(wo.assignedToId);
              const steps = CommissioningSteps.byWorkOrder(wo.id);
              const done  = steps.filter(s => s.status === 'PASSED').length;
              const pct   = steps.length ? Math.round((done / steps.length) * 100) : 0;
              return `
              <tr style="cursor:pointer" data-csp-onclick="Router.navigate('/workorders/${wo.id}')">
                <td><span style="font-family:monospace;font-size:.8125rem;font-weight:700;
                  color:var(--brand-600)">${wo.workOrderCode || wo.id.slice(0,8)}</span></td>
                <td><span style="font-size:.8125rem">${wo.type || '—'}</span></td>
                <td style="font-size:.875rem">${t ? t.serialNumber : '—'}</td>
                <td>${badge(wo.status)}</td>
                <td style="min-width:100px">
                  <div style="display:flex;align-items:center;gap:.5rem">
                    <div class="progress-bar-wrap" style="flex:1;height:5px">
                      <div class="progress-bar" style="width:${pct}%"></div>
                    </div>
                    <span style="font-size:.75rem;font-weight:600;color:var(--gray-600);white-space:nowrap">${done}/${steps.length}</span>
                  </div>
                </td>
                <td style="font-size:.875rem">${asgn ? asgn.fullName : '—'}</td>
                <td style="font-size:.875rem">${wo.scheduledDate ? fmtDate(wo.scheduledDate) : '—'}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
  }

  /* ── Timeline tab ───────────────────────────────────────────────────── */
  function renderTimelineTab(p, wos, prog) {
    const startIso = p.contractedDate || p.createdAt;
    const endIso   = p.targetDate;
    const start    = startIso ? new Date(startIso) : null;
    const end      = endIso   ? new Date(endIso)   : null;
    const today    = new Date();

    if (!start || !end) {
      return emptyState('Timeline unavailable', 'Set contracted and target dates to view the timeline.');
    }

    const totalMs   = end - start;
    const elapsed   = today - start;
    const timePct   = Math.max(0, Math.min(100, Math.round((elapsed / totalMs) * 100)));
    const isOver    = today > end && !isFinished(p.status);

    const projTransformers = Transformers.byProject(p.id);
    const energized = projTransformers.some(t => t.status === 'ENERGIZED' || t.energizationDate)
      || wos.some(w => w.type === 'COMMISSIONING' && ['APPROVED','CLOSED'].includes(w.status));
    const handedOver = isFinished(p.status) || !!p.handoverDate || projTransformers.some(t => t.handoverDate);

    // Milestones from WO statuses
    const milestones = [
      { label: 'Contract Signed', date: start,         done: true },
      { label: 'Installation',    date: null,          done: wos.some(w => w.type === 'ERECTION' && ['APPROVED','CLOSED'].includes(w.status)) },
      { label: 'Pre-Comm.',       date: null,          done: wos.some(w => w.type === 'PRE_COMMISSIONING' && ['APPROVED','CLOSED'].includes(w.status)) },
      { label: 'Commissioning',   date: null,          done: wos.some(w => w.type === 'COMMISSIONING' && ['APPROVED','CLOSED'].includes(w.status)) },
      { label: 'Energization',    date: null,          done: energized },
      { label: 'Handover',        date: null,          done: handedOver },
      { label: 'Target Date',     date: end,           done: isFinished(p.status) },
    ];

    const svgW = 680, svgH = 120;
    const barY = 56, barH = 8, padX = 40;
    const barW = svgW - padX * 2;

    // Build milestone SVG dots
    const mCount = milestones.length;
    const dotsHtml = milestones.map((m, i) => {
      const x = padX + (i / (mCount - 1)) * barW;
      const color = m.done ? '#16a34a' : '#d1d5db';
      const labelY = i % 2 === 0 ? barY - 22 : barY + 30;
      const lineY1 = i % 2 === 0 ? barY - 10 : barY + 16;
      const lineY2 = i % 2 === 0 ? barY      : barY + 8;
      return `
        <line x1="${x}" y1="${lineY1}" x2="${x}" y2="${lineY2}" stroke="${color}" stroke-width="1.5" stroke-dasharray="3,2"/>
        <circle cx="${x}" cy="${barY + barH / 2}" r="6" fill="white" stroke="${color}" stroke-width="2.5"/>
        ${m.done ? `<circle cx="${x}" cy="${barY + barH / 2}" r="3" fill="#16a34a"/>` : ''}
        <text x="${x}" y="${labelY}" text-anchor="middle" font-size="10" fill="#6b7280" font-family="system-ui,sans-serif">
          ${m.label}
        </text>
        ${m.date ? `<text x="${x}" y="${labelY + 12}" text-anchor="middle" font-size="9" fill="#9ca3af" font-family="system-ui,sans-serif">
          ${fmtDate(m.date.toISOString())}
        </text>` : ''}
      `;
    }).join('');

    // Current progress marker
    const nowX = padX + (timePct / 100) * barW;
    const nowColor = isOver ? '#dc2626' : '#2563eb';

    return `
      <div class="card">
        <div class="card-header">
          <h3>Project Timeline</h3>
          <div style="display:flex;align-items:center;gap:.75rem">
            <span style="font-size:.8125rem;color:var(--gray-500)">
              ${fmtDate(startIso)} — ${fmtDate(endIso)}
            </span>
            <span style="font-size:.8125rem;font-weight:600;
              color:${isOver ? '#dc2626' : 'var(--gray-700)'}">
              ${timePct}% elapsed${isOver ? ' (overdue)' : ''}
            </span>
          </div>
        </div>
        <div class="card-body">
          <svg width="100%" viewBox="0 0 ${svgW} ${svgH}"
            style="max-width:${svgW}px;display:block;margin:0 auto;overflow:visible">

            <!-- Track background -->
            <rect x="${padX}" y="${barY}" width="${barW}" height="${barH}"
              rx="4" fill="#f3f4f6"/>

            <!-- Progress fill -->
            <rect x="${padX}" y="${barY}" width="${Math.min(timePct, 100) / 100 * barW}" height="${barH}"
              rx="4" fill="${isOver ? '#fca5a5' : '#bfdbfe'}"/>

            <!-- Completion fill (steps passed) -->
            <rect x="${padX}" y="${barY}" width="${prog.pct / 100 * barW}" height="${barH}"
              rx="4" fill="${prog.pct === 100 ? '#4ade80' : '#3b82f6'}"/>

            <!-- Milestone dots + labels -->
            ${dotsHtml}

            <!-- Today marker -->
            <line x1="${nowX}" y1="${barY - 6}" x2="${nowX}" y2="${barY + barH + 6}"
              stroke="${nowColor}" stroke-width="2" stroke-dasharray="4,3"/>
            <polygon points="${nowX},${barY - 14} ${nowX - 5},${barY - 6} ${nowX + 5},${barY - 6}"
              fill="${nowColor}"/>
            <text x="${nowX}" y="${barY - 18}" text-anchor="middle"
              font-size="9" font-weight="700" fill="${nowColor}" font-family="system-ui,sans-serif">TODAY</text>

          </svg>

          <!-- Legend -->
          <div style="display:flex;flex-wrap:wrap;gap:1rem;margin-top:.75rem;padding-top:.75rem;
            border-top:1px solid var(--gray-100);font-size:.8125rem;color:var(--gray-600)">
            <div style="display:flex;align-items:center;gap:.375rem">
              <div style="width:14px;height:6px;border-radius:2px;background:#3b82f6"></div> Steps progress
            </div>
            <div style="display:flex;align-items:center;gap:.375rem">
              <div style="width:14px;height:6px;border-radius:2px;background:#bfdbfe"></div> Time elapsed
            </div>
            <div style="display:flex;align-items:center;gap:.375rem">
              <div style="width:2px;height:14px;background:#2563eb;border-radius:1px"></div> Today
            </div>
            <div style="display:flex;align-items:center;gap:.375rem">
              <div style="width:10px;height:10px;border-radius:50%;background:white;border:2px solid #16a34a;position:relative">
                <div style="width:5px;height:5px;background:#16a34a;border-radius:50%;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%)"></div>
              </div> Milestone complete
            </div>
          </div>
        </div>
      </div>

      <!-- Progress detail -->
      <div class="card" style="margin-top:1rem">
        <div class="card-header"><h3>Completion Summary</h3></div>
        <div class="card-body">
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:1rem">
            ${detailStatCard('Steps Passed', prog.passed, '#16a34a', '✓')}
            ${detailStatCard('Steps Total', prog.total, 'var(--gray-500)', '#')}
            ${detailStatCard('Overall Progress', prog.pct + '%', prog.pct >= 75 ? '#16a34a' : prog.pct >= 40 ? 'var(--brand-500)' : '#dc2626', '◎')}
          </div>
        </div>
      </div>`;
  }

  /* ── Empty state ────────────────────────────────────────────────────── */
  function emptyState(title, sub) {
    return `
      <div class="empty-state">
        <div style="font-size:2.5rem;margin-bottom:.75rem;opacity:.25">📁</div>
        <p style="font-weight:600;color:var(--gray-600);margin:0 0 .25rem">${title}</p>
        <p style="font-size:.875rem;color:var(--gray-500);margin:0">${sub}</p>
      </div>`;
  }

  /* ── Create / Edit modal ─────────────────────────────────────────────── */
  function validateProject(data, id) {
    if (data.targetDate && data.contractedDate && data.targetDate < data.contractedDate) return 'Target date cannot be before the contracted date';
    if (data.completionDate && data.mobilisationDate && data.completionDate < data.mobilisationDate) return 'Completion date cannot be before the mobilisation date';
    if (Projects.all().some(x => x.projectCode === data.projectCode && x.id !== id)) return `Project code ${data.projectCode} is already in use`;
    return null;
  }

  function openCreate() {
    const managers = Users.all().filter(u => ['SERVICE_MANAGER', 'ADMIN'].includes(u.role));
    const safetyOfficers = Users.all().filter(u => ['SAFETY_OFFICER', 'ADMIN'].includes(u.role));
    Modal.open('New Project', formHtml(null, managers, safetyOfficers), 'lg');
    document.getElementById('proj-form').addEventListener('submit', e => {
      e.preventDefault();
      const data = collectForm();
      const err = validateProject(data, null);
      if (err) { toast(err, 'danger'); return; }
      const u = Auth.currentUser();
      Projects.create(data, u.id);
      Modal.close();
      toast('Project created successfully', 'success');
      render();
    });
  }

  function openEdit(id) {
    const p = Projects.find(id);
    if (!p) return toast('Project not found', 'danger');
    const managers = Users.all().filter(u => ['SERVICE_MANAGER', 'ADMIN'].includes(u.role));
    const safetyOfficers = Users.all().filter(u => ['SAFETY_OFFICER', 'ADMIN'].includes(u.role));
    if (p.managerId && !managers.some(u => u.id === p.managerId)) {
      const assignedMgr = Users.find(p.managerId);
      if (assignedMgr) managers.push(assignedMgr);
    }
    if (p.safetyOfficerId && !safetyOfficers.some(u => u.id === p.safetyOfficerId)) {
      const assigned = Users.find(p.safetyOfficerId);
      if (assigned) safetyOfficers.push(assigned);
    }
    Modal.open('Edit Project', formHtml(p, managers, safetyOfficers), 'lg');
    document.getElementById('proj-form').addEventListener('submit', e => {
      e.preventDefault();
      const prev = Projects.find(id);
      const data = collectForm();
      const err = validateProject(data, id);
      if (err) { toast(err, 'danger'); return; }
      const u = Auth.currentUser();
      Projects.update(id, data, u.id);
      Modal.close();
      toast('Project updated', 'success');
      if (location.hash.includes(id)) renderDetail(id);
      else render();
    });
  }

  function confirmDelete(id) {
    const p = Projects.find(id);
    if (!p) return;
    const tCount = Transformers.byProject(id).length;
    const woCount = wosByProject(id).length;
    if (tCount || woCount) {
      toast(`Reassign or delete ${tCount} transformer(s) / ${woCount} work order(s) first`, 'danger');
      return;
    }
    Modal.confirmDanger('Delete Project', `Delete project "${p.title}" (${p.projectCode})?\n\nThis cannot be undone.`, () => {
      Projects.delete(id, Auth.currentUser().id);
      toast('Project deleted', 'danger');
      render();
    });
  }

  function formHtml(p, managers, safetyOfficers) {
    const v = p || {};
    const CONTRACT_TYPES = ['SUPPLY_ONLY','SUPPLY_AND_INSTALL','EPC','TURNKEY','MAINTENANCE','EMERGENCY_REPAIR','RETROFIT'];
    const VOLTAGE_CLASSES = ['','11kV','33kV','66kV','110kV','132kV','220kV','400kV','500kV','765kV'];
    const REGIONS = ['','North','South','East','West','Central','Northeast','Northwest','Southeast','Southwest'];
    return `
      <form id="proj-form">
        <div class="form-section-title">Project Identity</div>
        <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
          <div class="form-group">
            <label for="projects-projectCode-1">Project Code <span style="color:var(--red-500,#ef4444)">*</span></label>
            <input name="projectCode" required value="${v.projectCode || ''}"
              placeholder="PRJ-2025-001" style="font-family:monospace" id="projects-projectCode-1">
          </div>
          <div class="form-group">
            <label for="projects-status-2">Status</label>
            <select name="status" id="projects-status-2">
              ${STATUSES.map(s => `<option ${v.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="projects-contractType-3">Contract Type</label>
            <select name="contractType" id="projects-contractType-3">
              ${CONTRACT_TYPES.map(c => `<option value="${c}" ${v.contractType === c ? 'selected' : ''}>${c.replace(/_/g,' ')}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="projects-title-4">Project Title <span style="color:var(--red-500,#ef4444)">*</span></label>
          <input name="title" required value="${v.title || ''}"
            placeholder="e.g. Nashik 220kV Substation Transformer Commissioning" id="projects-title-4">
        </div>
        <div class="form-group">
          <label for="projects-description-5">Description</label>
          <textarea name="description" rows="2" placeholder="Project scope and objectives…" id="projects-description-5">${v.description || ''}</textarea>
        </div>

        <div class="form-section-title">Client &amp; Site</div>
        <div class="form-row">
          <div class="form-group">
            <label for="projects-clientName-6">Client Name <span style="color:var(--red-500,#ef4444)">*</span></label>
            <input name="clientName" required value="${v.clientName || ''}" id="projects-clientName-6">
          </div>
          <div class="form-group">
            <label for="projects-clientContactPerson-7">Client Contact Person</label>
            <input name="clientContactPerson" value="${v.clientContactPerson || ''}" placeholder="Name &amp; designation" id="projects-clientContactPerson-7">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="projects-substationName-8">Substation Name <span style="color:var(--red-500,#ef4444)">*</span></label>
            <input name="substationName" required value="${v.substationName || ''}" id="projects-substationName-8">
          </div>
          <div class="form-group">
            <label for="projects-voltageClass-9">Voltage Class</label>
            <select name="voltageClass" id="projects-voltageClass-9">
              ${VOLTAGE_CLASSES.map(c => `<option value="${c}" ${v.voltageClass === c ? 'selected' : ''}>${c || '— Select —'}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row" style="grid-template-columns:120px 1fr 1fr">
          <div class="form-group">
            <label for="projects-stateCode-10">State Code</label>
            <input name="stateCode" maxlength="3" value="${v.stateCode || ''}" placeholder="MH"
              style="text-transform:uppercase" id="projects-stateCode-10">
          </div>
          <div class="form-group">
            <label for="projects-region-11">Region</label>
            <select name="region" id="projects-region-11">
              ${REGIONS.map(r => `<option value="${r}" ${v.region === r ? 'selected' : ''}>${r || '— Select —'}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="projects-siteAddress-12">Site Address</label>
            <input name="siteAddress" value="${v.siteAddress || ''}" placeholder="Village, Taluka, District" id="projects-siteAddress-12">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="projects-lat-13">Latitude</label>
            <input name="latitude" type="number" step="any" value="${v.latitude ?? v.lat ?? ''}" placeholder="18.5204" id="projects-lat-13">
          </div>
          <div class="form-group">
            <label for="projects-lng-14">Longitude</label>
            <input name="longitude" type="number" step="any" value="${v.longitude ?? v.lng ?? ''}" placeholder="73.8567" id="projects-lng-14">
          </div>
        </div>

        <div class="form-section-title">Schedule &amp; Finance</div>
        <div class="form-row" style="grid-template-columns:1fr 1fr 1fr 1fr">
          <div class="form-group">
            <label for="projects-contractedDate-15">Contracted Date <span style="color:var(--red-500,#ef4444)">*</span></label>
            <input name="contractedDate" type="date" required
              value="${(v.contractedDate || '').slice(0, 10)}" id="projects-contractedDate-15">
          </div>
          <div class="form-group">
            <label for="projects-mobilisationDate-16">Mobilisation Date</label>
            <input name="mobilisationDate" type="date"
              value="${(v.mobilisationDate || '').slice(0, 10)}" id="projects-mobilisationDate-16">
          </div>
          <div class="form-group">
            <label for="projects-targetDate-17">Target Date <span style="color:var(--red-500,#ef4444)">*</span></label>
            <input name="targetDate" type="date" required
              value="${(v.targetDate || '').slice(0, 10)}" id="projects-targetDate-17">
          </div>
          <div class="form-group">
            <label for="projects-completionDate-18">Completion Date</label>
            <input name="completionDate" type="date"
              value="${(v.completionDate || '').slice(0, 10)}" id="projects-completionDate-18">
          </div>
        </div>
        <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
          <div class="form-group">
            <label for="projects-contractNumber-19">Contract Number</label>
            <input name="contractNumber" value="${v.contractNumber || ''}" placeholder="CNT-2025-001" style="font-family:monospace" id="projects-contractNumber-19">
          </div>
          <div class="form-group">
            <label for="projects-sapProjectId-20">SAP Project ID</label>
            <input name="sapProjectId" value="${v.sapProjectId || ''}" placeholder="SAP-PROJ-001" style="font-family:monospace" id="projects-sapProjectId-20">
          </div>
          <div class="form-group">
            <label for="projects-budget-21">Budget (₹ Lakhs)</label>
            <input name="budget" type="number" step="any" min="0" value="${v.budget || ''}" placeholder="e.g. 250.5" id="projects-budget-21">
          </div>
        </div>

        <div class="form-section-title">Team</div>
        <div class="form-row">
          <div class="form-group">
            <label for="projects-managerId-22">Project Manager <span style="color:var(--red-500,#ef4444)">*</span></label>
            <select name="managerId" required id="projects-managerId-22">
              <option value="">— Select manager —</option>
              ${managers.map(m => `
                <option value="${m.id}" ${v.managerId === m.id ? 'selected' : ''}>
                  ${m.fullName} · ${roleLabel(m.role)}
                </option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="projects-safetyOfficerId-23">Safety Officer</label>
            <select name="safetyOfficerId" id="projects-safetyOfficerId-23">
              <option value="">— None assigned —</option>
              ${safetyOfficers.map(m => `
                <option value="${m.id}" ${v.safetyOfficerId === m.id ? 'selected' : ''}>
                  ${m.fullName} · ${roleLabel(m.role)}
                </option>`).join('')}
            </select>
          </div>
        </div>

        <div class="form-section-title">Additional Details</div>
        <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
          <div class="form-group">
            <label for="projects-scopeTransformerCount-24">Scope: No. of Transformers</label>
            <input name="scopeTransformerCount" type="number" min="1" value="${v.scopeTransformerCount || ''}" placeholder="e.g. 4" id="projects-scopeTransformerCount-24">
          </div>
          <div class="form-group">
            <label for="projects-warrantyMonths-25">Warranty (months)</label>
            <input name="warrantyMonths" type="number" min="0" max="66" value="${v.warrantyMonths || ''}" placeholder="default 24, max 66" id="projects-warrantyMonths-25">
          </div>
          <div class="form-group">
            <label for="projects-dlpMonths-26">DLP (months)</label>
            <input name="dlpMonths" type="number" min="0" value="${v.dlpMonths || ''}" placeholder="e.g. 12" id="projects-dlpMonths-26">
          </div>
        </div>
        <div class="form-group">
          <label for="projects-notes-27">Notes</label>
          <textarea name="notes" rows="2" placeholder="Internal notes, special conditions…" id="projects-notes-27">${v.notes || ''}</textarea>
        </div>

        <div class="form-actions">
          <button type="button" class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">
            ${p ? `${iconEdit()} Save Changes` : `${iconPlus()} Create Project`}
          </button>
        </div>
      </form>`;
  }

  function collectForm() {
    const f  = document.getElementById('proj-form');
    const fd = new FormData(f);
    const coord = s => { const x = parseFloat(s); return Number.isFinite(x) ? x : null; };
    return {
      projectCode:          fd.get('projectCode').trim().toUpperCase(),
      title:                fd.get('title').trim(),
      status:               fd.get('status'),
      contractType:         fd.get('contractType') || null,
      description:          fd.get('description').trim() || null,
      clientName:           fd.get('clientName').trim(),
      clientContactPerson:  fd.get('clientContactPerson').trim() || null,
      substationName:       fd.get('substationName').trim(),
      voltageClass:         fd.get('voltageClass') || null,
      stateCode:            (fd.get('stateCode') || '').trim().toUpperCase() || null,
      region:               fd.get('region') || null,
      siteAddress:          fd.get('siteAddress').trim() || null,
      latitude:             coord(fd.get('latitude')),
      longitude:            coord(fd.get('longitude')),
      contractedDate:       fd.get('contractedDate')    ? new Date(fd.get('contractedDate')).toISOString()    : null,
      mobilisationDate:     fd.get('mobilisationDate')  ? new Date(fd.get('mobilisationDate')).toISOString()  : null,
      targetDate:           fd.get('targetDate')        ? new Date(fd.get('targetDate')).toISOString()        : null,
      completionDate:       fd.get('completionDate')    ? new Date(fd.get('completionDate')).toISOString()    : null,
      contractNumber:       fd.get('contractNumber').trim() || null,
      sapProjectId:         fd.get('sapProjectId').trim() || null,
      budget:               parseFloat(fd.get('budget')) || null,
      managerId:            fd.get('managerId') || null,
      safetyOfficerId:      fd.get('safetyOfficerId') || null,
      scopeTransformerCount: parseInt(fd.get('scopeTransformerCount')) || null,
      warrantyMonths:       parseInt(fd.get('warrantyMonths')) || null,
      dlpMonths:            parseInt(fd.get('dlpMonths')) || null,
      notes:                fd.get('notes').trim() || null,
    };
  }

  /* ── Public API ──────────────────────────────────────────────────────── */
  return {
    render,
    renderDetail,
    applyFilter,
    setView,
    openCreate,
    openEdit,
    confirmDelete,
    _switchTab,
  };
})();
