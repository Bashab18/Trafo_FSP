/**
 * views/transformers.js — Transformer Fleet overview & detail
 * Modern card-grid layout, lifecycle pipeline, 4-tab detail view
 */

const ViewTransformers = (() => {

  /* ── Constants ─────────────────────────────────────────────────────── */
  /* Stage sequence: Transit → Receipt → Pre-erection → Installation →
   *                 Pre-commissioning → Commissioning → Energisation → Handover */
  const STATUS_ORDER = [
    'IN_TRANSIT', 'RECEIVED', 'PRE_ERECTION', 'ERECTION',
    'PRE_COMMISSIONING', 'COMMISSIONING', 'ENERGIZED', 'HANDED_OVER',
    'IN_SERVICE', 'DECOMMISSIONED',   // R1 review: post-handover service states
  ];

  const STATUS_COLORS = {
    IN_TRANSIT:        { bg: 'var(--color-gray-100)',  fg: 'var(--color-gray-600)',  hex: '#6b7280' },
    RECEIVED:          { bg: 'var(--color-blue-50)',   fg: 'var(--color-blue-600)',  hex: '#2563eb' },
    PRE_ERECTION:      { bg: '#fffbeb',                fg: '#b45309',                hex: '#d97706' },
    ERECTION:          { bg: 'var(--color-orange-50)', fg: 'var(--color-orange-600)',hex: '#ea580c' },
    PRE_COMMISSIONING: { bg: 'var(--color-yellow-50)', fg: 'var(--color-yellow-700)',hex: '#ca8a04' },
    COMMISSIONING:     { bg: 'var(--color-purple-50)', fg: 'var(--color-purple-600)',hex: '#9333ea' },
    ENERGIZED:         { bg: 'var(--color-green-50)',  fg: 'var(--color-green-600)', hex: '#16a34a' },
    HANDED_OVER:       { bg: 'var(--color-teal-50)',   fg: 'var(--color-teal-600)',  hex: '#0d9488' },
    IN_SERVICE:        { bg: '#ecfdf5',                fg: '#047857',                hex: '#059669' },
    DECOMMISSIONED:    { bg: '#f5f5f4',                fg: '#57534e',                hex: '#78716c' },
  };

  const STAGE_LABELS = {
    IN_TRANSIT:        'In Transit',
    RECEIVED:          'Received',
    PRE_ERECTION:      'Pre-erection',
    ERECTION:          'Installation',
    PRE_COMMISSIONING: 'Pre-Comm',
    COMMISSIONING:     'Commissioning',
    ENERGIZED:         'Energized',
    HANDED_OVER:       'Handed Over',
    IN_SERVICE:        'In Service',
    DECOMMISSIONED:    'Decommissioned',
  };

  const VECTOR_GROUPS  = ['YNd11','YNyn0','Dyn11','Yd1','YNa0','Zyn11','Other'];
  const COOLING_TYPES  = ['ONAN','ONAF','OFAF','OFWF','ODAF'];

  /* R1 review (Section 01): equipment application classification */
  const APPLICATION_TYPES = [
    ['',              '— Select —'],
    ['AUTO',          'Auto Transformer'],
    ['GT',            'Generator Transformer (GT)'],
    ['TWO_WINDING',   'Two Winding'],
    ['FURNACE',       'Furnace'],
    ['CONVERTER',     'Converter'],
    ['REACTOR',       'Reactor'],
    ['RECTIFIER',     'Rectifier'],
    ['INVERTER_DUTY', 'Inverter Duty Transformer'],
  ];

  /* ── Small helpers ──────────────────────────────────────────────────── */
  function stageColor(status) {
    return STATUS_COLORS[status] || { bg: '#f3f4f6', fg: '#374151', hex: '#374151' };
  }

  function stageIndex(status) {
    return STATUS_ORDER.indexOf(status);
  }

  /* Compute commissioning progress (0-100) for a transformer via its work orders */
  function commProgress(transformerId) {
    const wos   = WorkOrders.byTransformer(transformerId);
    if (!wos.length) return { done: 0, total: 0, pct: 0 };
    let done = 0, total = 0;
    wos.forEach(wo => {
      const steps = CommissioningSteps.byWorkOrder(wo.id);
      total += steps.length;
      done  += steps.filter(s => s.status === 'PASSED').length;
    });
    return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
  }

  /* Last test date across all work orders for a transformer */
  function lastTestDate(transformerId) {
    const allSteps  = WorkOrders.byTransformer(transformerId)
      .flatMap(wo => CommissioningSteps.byWorkOrder(wo.id));
    const testRecs  = DB.all('testRecords');
    const dates = allSteps
      .flatMap(s => testRecs.filter(r => r.stepId === s.id))
      .map(r => r.conductedAt || r.createdAt)
      .filter(Boolean)
      .sort()
      .reverse();
    return dates[0] || null;
  }

  /* TDCG severity label */
  function tdcgLabel(tdcg) {
    const v = Number(tdcg);
    if (v < 720)  return { text: 'Normal',   cls: 'badge-success' };
    if (v < 1920) return { text: 'Level 1',  cls: 'badge-warning' };
    if (v < 4630) return { text: 'Level 2',  cls: 'badge-danger'  };
    return              { text: 'Level 3',  cls: 'badge-danger'  };
  }

  /* ══════════════════════════════════════════════════════════════════════
     renderAll — Fleet Overview
  ══════════════════════════════════════════════════════════════════════ */
  function renderAll() {
    setBreadcrumb([{ label: 'Transformer Fleet' }]);
    const canManage = Auth.canDo('manageTransformers');
    const all       = Transformers.all();
    const projects  = Projects.all();

    /* Pipeline counts */
    const counts = {};
    STATUS_ORDER.forEach(s => counts[s] = 0);
    all.forEach(t => { if (counts[t.status] !== undefined) counts[t.status]++; });

    /* Project options for filter */
    const projOpts = projects.map(p =>
      `<option value="${p.id}">${p.projectCode} — ${p.substationName || p.title}</option>`
    ).join('');

    renderMain(`
      <!-- Page Header -->
      <div class="page-header">
        <div>
          <div class="page-title">Transformer Fleet</div>
          <div class="page-sub">${all.length} transformer${all.length !== 1 ? 's' : ''} across ${projects.length} project${projects.length !== 1 ? 's' : ''}</div>
        </div>
        <div class="page-actions">
          ${canManage ? `<button type="button" id="add-transformer-btn" class="btn btn-primary">${iconPlus()} Add Transformer</button>` : ''}
          <div class="view-toggle" style="display:flex;gap:4px;margin-left:8px;">
            <button id="btn-card-view" class="btn btn-secondary btn-sm btn-icon active" title="Card view" data-csp-onclick="ViewTransformers._setView('cards')" style="padding:6px 10px;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
            </button>
            <button id="btn-table-view" class="btn btn-ghost btn-sm btn-icon" title="Table view" data-csp-onclick="ViewTransformers._setView('table')" style="padding:6px 10px;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
            </button>
          </div>
        </div>
      </div>

      <!-- Lifecycle Pipeline Bar -->
      <div class="card mb-4" style="overflow:hidden;">
        <div class="card-body" style="padding:12px 16px;">
          <div style="display:flex;gap:3px;height:44px;border-radius:8px;overflow:hidden;">
            ${STATUS_ORDER.map(s => {
              const c   = stageColor(s);
              const cnt = counts[s];
              const pct = all.length ? Math.max(cnt / all.length * 100, cnt > 0 ? 6 : 0) : (100 / STATUS_ORDER.length);
              return `
                <div title="${STAGE_LABELS[s]}: ${cnt}" data-csp-onclick="document.getElementById('tf-status').value='${s}';ViewTransformers.applyFilter()"
                  style="flex:${pct} 0 0;background:${c.hex};display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:pointer;transition:opacity .15s;min-width:${cnt>0?'36px':'12px'};opacity:${cnt>0?1:.35};"
                  data-csp-onmouseenter="this.style.opacity='.8'" data-csp-onmouseleave="this.style.opacity='${cnt>0?1:.35}'">
                  ${cnt > 0 ? `<span style="color:#fff;font-size:11px;font-weight:700;line-height:1.1;">${cnt}</span>
                  <span style="color:#fff;font-size:9px;opacity:.85;white-space:nowrap;overflow:hidden;max-width:100%;padding:0 2px;">${STAGE_LABELS[s]}</span>` : ''}
                </div>`;
            }).join('')}
          </div>
          <div style="display:flex;justify-content:flex-end;margin-top:6px;">
            <button class="btn btn-ghost btn-sm" data-csp-onclick="document.getElementById('tf-status').value='';ViewTransformers.applyFilter()" style="font-size:11px;padding:2px 8px;">
              Clear filter
            </button>
          </div>
        </div>
      </div>

      <!-- Filter Bar -->
      <div class="filter-bar">
        <input type="search" id="tf-search" placeholder="Search serial / tag number…" data-csp-oninput="ViewTransformers.applyFilter()" style="flex:2;min-width:180px;">
        <select id="tf-status" data-csp-onchange="ViewTransformers.applyFilter()" style="min-width:170px;">
          <option value="">All Statuses</option>
          ${STATUS_ORDER.map(s => `<option value="${s}">${STAGE_LABELS[s]}</option>`).join('')}
        </select>
        <select id="tf-project" data-csp-onchange="ViewTransformers.applyFilter()" style="min-width:200px;">
          <option value="">All Projects</option>
          ${projOpts}
        </select>
      </div>

      <!-- Card Grid (default) -->
      <div id="tf-card-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:16px;"></div>

      <!-- Table View (hidden by default) -->
      <div id="tf-table-view" style="display:none;">
        <div class="table-wrap">
          <table>
            <thead><tr>
              <th>Tag / Serial</th>
              <th>Rating</th>
              <th>kV</th>
              <th>Vector / Cooling</th>
              <th>Project</th>
              <th>Status</th>
              <th>Progress</th>
              <th>Actions</th>
            </tr></thead>
            <tbody id="tf-tbody"></tbody>
          </table>
        </div>
      </div>
    `);

    // Bind this action directly after rendering. Inline handlers are fragile
    // here because this view is lazy-loaded and the app uses top-level const
    // modules; a direct listener remains valid after route refreshes/cache
    // updates.
    document.getElementById('add-transformer-btn')?.addEventListener('click', () => openCreate(null));
    applyFilter();
  }

  /* Current view mode — persisted during session */
  let _viewMode = 'cards';

  function _setView(mode) {
    _viewMode = mode;
    const cardGrid  = document.getElementById('tf-card-grid');
    const tableView = document.getElementById('tf-table-view');
    const btnCard   = document.getElementById('btn-card-view');
    const btnTable  = document.getElementById('btn-table-view');
    if (!cardGrid) return;
    if (mode === 'cards') {
      cardGrid.style.display  = 'grid';
      tableView.style.display = 'none';
      btnCard.classList.add('active');    btnCard.classList.remove('btn-ghost');  btnCard.classList.add('btn-secondary');
      btnTable.classList.remove('active'); btnTable.classList.add('btn-ghost');    btnTable.classList.remove('btn-secondary');
    } else {
      cardGrid.style.display  = 'none';
      tableView.style.display = 'block';
      btnTable.classList.add('active');   btnTable.classList.remove('btn-ghost'); btnTable.classList.add('btn-secondary');
      btnCard.classList.remove('active'); btnCard.classList.add('btn-ghost');     btnCard.classList.remove('btn-secondary');
    }
  }

  function applyFilter() {
    const q   = (document.getElementById('tf-search')?.value || '').toLowerCase();
    const st  = document.getElementById('tf-status')?.value  || '';
    const pid = document.getElementById('tf-project')?.value || '';
    let list  = Transformers.all();
    if (q)   list = list.filter(t => (t.serialNumber + t.tagNumber).toLowerCase().includes(q));
    if (st)  list = list.filter(t => t.status === st);
    if (pid) list = list.filter(t => t.projectId === pid);
    _renderCards(list);
    _renderTable(list);
  }

  function _renderCards(list) {
    const grid = document.getElementById('tf-card-grid');
    if (!grid) return;

    if (list.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2"/></svg>
          <p>No transformers match your filters</p>
          <button class="btn btn-secondary btn-sm" data-csp-onclick="document.getElementById('tf-search').value='';document.getElementById('tf-status').value='';document.getElementById('tf-project').value='';ViewTransformers.applyFilter()">Clear filters</button>
        </div>`;
      return;
    }

    grid.innerHTML = list.map(t => {
      const proj   = Projects.find(t.projectId);
      const prog   = commProgress(t.id);
      const lastDt = lastTestDate(t.id);
      const c      = stageColor(t.status);

      const _accentCls = t.status === 'ENERGIZED' ? 'card-accent-green'
        : t.status === 'FAILED' ? 'card-accent-red'
        : t.status === 'COMMISSIONING' ? 'card-accent-brand'
        : t.status === 'IN_TRANSIT' ? 'card-accent-yellow'
        : '';
      return `
        <div class="card tf-card card-interactive ${_accentCls}" data-csp-onclick="Router.navigate('/projects/${t.projectId}/transformers/${t.id}')"
          style="cursor:pointer;border-top:3px solid ${c.hex};">

          <div class="card-body" style="padding:16px;">

            <!-- Tag + serial -->
            <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px;">
              <div>
                <div style="font-family:monospace;font-size:17px;font-weight:700;letter-spacing:.5px;color:var(--color-gray-900)">${esc(t.tagNumber)}</div>
                <div style="font-size:11px;color:var(--color-gray-500);margin-top:2px;">${esc(t.serialNumber)}</div>
              </div>
              ${badge(t.status)}
            </div>

            <!-- MVA + kV specs -->
            <div style="display:flex;gap:8px;margin-bottom:10px;">
              <div style="flex:1;background:var(--color-gray-50);border-radius:6px;padding:6px 10px;text-align:center;">
                <div style="font-size:15px;font-weight:700;color:var(--color-gray-900)">${t.mvaRating}</div>
                <div style="font-size:10px;color:var(--color-gray-500);text-transform:uppercase;letter-spacing:.5px;">MVA</div>
              </div>
              <div style="flex:1;background:var(--color-gray-50);border-radius:6px;padding:6px 10px;text-align:center;">
                <div style="font-size:13px;font-weight:700;color:var(--color-gray-900)">${t.kvPrimary}</div>
                <div style="font-size:10px;color:var(--color-gray-500);">kV HV</div>
              </div>
              <div style="flex:1;background:var(--color-gray-50);border-radius:6px;padding:6px 10px;text-align:center;">
                <div style="font-size:13px;font-weight:700;color:var(--color-gray-900)">${t.kvSecondary}</div>
                <div style="font-size:10px;color:var(--color-gray-500);">kV LV</div>
              </div>
            </div>

            <!-- Project + substation -->
            ${proj ? `
              <div style="display:flex;align-items:center;gap:6px;margin-bottom:8px;">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0;color:var(--color-gray-500)"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                <span style="font-size:12px;color:var(--color-gray-600);font-weight:500;">${esc(proj.projectCode)}</span>
                ${proj.substationName ? `<span style="font-size:11px;color:var(--color-gray-500);">· ${esc(proj.substationName)}</span>` : ''}
              </div>` : ''}

            <!-- Vector group + cooling chips -->
            <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:10px;">
              ${t.vectorGroup ? `<span style="font-size:10px;padding:2px 7px;border-radius:20px;background:var(--color-gray-100);color:var(--color-gray-600);font-family:monospace;font-weight:600;">${esc(t.vectorGroup)}</span>` : ''}
              ${t.coolingType ? `<span style="font-size:10px;padding:2px 7px;border-radius:20px;background:var(--color-blue-50);color:var(--color-blue-600);font-weight:600;">${esc(t.coolingType)}</span>` : ''}
              ${t.oilVolumeLitres ? `<span style="font-size:10px;padding:2px 7px;border-radius:20px;background:var(--color-gray-100);color:var(--color-gray-500);">${Number(t.oilVolumeLitres).toLocaleString()} L</span>` : ''}
            </div>

            <!-- Commissioning progress -->
            ${prog.total > 0 ? `
              <div style="margin-bottom:8px;">
                <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--color-gray-500);margin-bottom:3px;">
                  <span>Commissioning progress</span>
                  <span style="font-weight:600;">${prog.done}/${prog.total} steps</span>
                </div>
                <div class="progress-bar-wrap" style="height:5px;border-radius:3px;">
                  <div class="progress-bar" style="width:${prog.pct}%;background:${prog.pct === 100 ? '#16a34a' : c.hex};border-radius:3px;height:100%;transition:width .4s;"></div>
                </div>
              </div>` : `
              <div style="margin-bottom:8px;font-size:11px;color:var(--color-gray-500);font-style:italic;">No work orders yet</div>`}

            <!-- Last test date footer -->
            <div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px solid var(--color-gray-100);">
              <span style="font-size:11px;color:var(--color-gray-500);">
                ${lastDt ? `Last test: ${fmtDate(lastDt)}` : 'No tests recorded'}
              </span>
              <span style="font-size:11px;color:${c.hex};font-weight:600;">${esc(STAGE_LABELS[t.status])}</span>
            </div>

          </div>
        </div>`;
    }).join('');
  }

  function _renderTable(list) {
    const tbody = document.getElementById('tf-tbody');
    if (!tbody) return;
    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state"><p>No transformers match your filters</p></div></td></tr>`;
      return;
    }
    tbody.innerHTML = list.map(t => {
      const proj  = Projects.find(t.projectId);
      const prog  = commProgress(t.id);
      const c     = stageColor(t.status);
      return `<tr style="cursor:pointer;" data-csp-onclick="Router.navigate('/projects/${t.projectId}/transformers/${t.id}')">
        <td>
          <div style="font-family:monospace;font-weight:700;font-size:13px;">${esc(t.tagNumber)}</div>
          <div style="font-size:11px;color:var(--color-gray-500);">${esc(t.serialNumber)}</div>
        </td>
        <td><span style="font-weight:600;">${t.mvaRating}</span> MVA</td>
        <td style="font-size:12px;white-space:nowrap;">${t.kvPrimary} / ${t.kvSecondary} kV</td>
        <td style="font-size:12px;">
          ${t.vectorGroup ? `<span style="font-family:monospace;">${esc(t.vectorGroup)}</span>` : '—'}
          ${t.coolingType ? ` · ${esc(t.coolingType)}` : ''}
        </td>
        <td style="font-size:12px;">${proj ? esc(proj.projectCode) : '—'}</td>
        <td>${badge(t.status)}</td>
        <td style="min-width:100px;">
          ${prog.total > 0 ? `
            <div style="display:flex;align-items:center;gap:6px;">
              <div class="progress-bar-wrap" style="flex:1;height:5px;border-radius:3px;">
                <div class="progress-bar" style="width:${prog.pct}%;background:${c.hex};height:100%;border-radius:3px;"></div>
              </div>
              <span style="font-size:11px;color:var(--color-gray-500);white-space:nowrap;">${prog.pct}%</span>
            </div>` : '<span style="font-size:11px;color:var(--color-gray-500);">—</span>'}
        </td>
        <td data-csp-onclick="event.stopPropagation()">
          <div class="table-action-cell">
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/projects/${t.projectId}/transformers/${t.id}')">${iconEye()} View</button>
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  /* ══════════════════════════════════════════════════════════════════════
     renderDetail — Single transformer detail with tabs
  ══════════════════════════════════════════════════════════════════════ */
  function renderDetail(id, projectId) {
    const t = Transformers.find(id);
    if (!t) { toast('Transformer not found', 'danger'); Router.navigate('/transformers'); return; }
    const proj      = Projects.find(t.projectId || projectId);
    const mfr       = Users.find(t.manufacturerId);
    const workOrders= WorkOrders.byTransformer(id);
    const canManage = Auth.canDo('manageTransformers');
    const canCreateWO = Auth.canDo('createWorkOrder');
    const prog      = commProgress(id);
    const sIdx      = stageIndex(t.status);
    const c         = stageColor(t.status);

    setBreadcrumb([
      { label: 'Transformers', href: '/transformers' },
      ...(proj ? [{ label: proj.projectCode, href: `/projects/${t.projectId}` }] : []),
      { label: t.tagNumber },
    ]);

    renderMain(`
      <!-- Page Header -->
      <div class="page-header">
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
          <div style="width:48px;height:48px;border-radius:10px;background:${c.hex};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
            ${iconTransformer().replace('width="20" height="20"','width="22" height="22"').replace('stroke="currentColor"','stroke="#fff"')}
          </div>
          <div>
            <div class="page-title" style="font-family:monospace;letter-spacing:.5px;">${t.tagNumber}</div>
            <div class="page-sub" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-family:monospace;font-size:12px;">${t.serialNumber}</span>
              <span style="color:var(--color-gray-300);">·</span>
              <span>${t.mvaRating} MVA</span>
              <span style="color:var(--color-gray-300);">·</span>
              <span>${t.kvPrimary}/${t.kvSecondary} kV</span>
              ${proj ? `<span style="color:var(--color-gray-300);">·</span><span>${proj.projectCode}${proj.substationName ? ' — ' + proj.substationName : ''}</span>` : ''}
            </div>
          </div>
        </div>
        <div class="page-actions">
          ${badge(t.status)}
          ${canManage ? `<button class="btn btn-secondary" data-csp-onclick="ViewTransformers.openEdit('${t.id}')">${iconEdit()} Edit</button>` : ''}
          ${canManage ? `<button class="btn btn-secondary" data-csp-onclick="ViewTransformers.openStatusUpdate('${t.id}')">${iconCheck()} Advance Stage</button>` : ''}
          ${canCreateWO ? `<button class="btn btn-primary" data-csp-onclick="ViewWorkOrders.openCreate('${t.id}','${t.projectId}')">${iconPlus()} Work Order</button>` : ''}
        </div>
      </div>

      <!-- Lifecycle Stepper -->
      <div class="card mb-4">
        <div class="card-body" style="padding:20px 16px 16px;">
          <div style="display:flex;align-items:center;overflow-x:auto;padding-bottom:4px;">
            ${STATUS_ORDER.map((s, i) => {
              const done    = i < sIdx;
              const current = i === sIdx;
              const col     = stageColor(s).hex;
              return `
                ${i > 0 ? `<div style="flex:1;height:2px;min-width:12px;background:${done||current ? col : 'var(--color-gray-200)'};transition:background .3s;"></div>` : ''}
                <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex-shrink:0;">
                  <div style="width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;
                    background:${done||current ? col : 'var(--color-gray-100)'};
                    color:${done||current ? '#fff' : 'var(--color-gray-400)'};
                    border:2px solid ${current ? col : done ? col : 'var(--color-gray-200)'};
                    box-shadow:${current ? '0 0 0 3px '+col+'33' : 'none'};
                    transition:all .3s;">
                    ${done ? '✓' : i + 1}
                  </div>
                  <div style="font-size:9px;font-weight:${current?'700':'400'};color:${current ? col : done ? 'var(--color-gray-600)' : 'var(--color-gray-400)'};white-space:nowrap;text-transform:uppercase;letter-spacing:.4px;">
                    ${STAGE_LABELS[s]}
                  </div>
                </div>`;
            }).join('')}
          </div>
          ${prog.total > 0 ? `
            <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--color-gray-100);display:flex;align-items:center;gap:10px;">
              <span style="font-size:12px;color:var(--color-gray-500);white-space:nowrap;">Commissioning: ${prog.done}/${prog.total} steps</span>
              <div class="progress-bar-wrap" style="flex:1;height:6px;border-radius:4px;">
                <div class="progress-bar" style="width:${prog.pct}%;height:100%;border-radius:4px;background:${c.hex};transition:width .5s;"></div>
              </div>
              <span style="font-size:12px;font-weight:700;color:${c.hex};">${prog.pct}%</span>
            </div>` : ''}
        </div>
      </div>

      <!-- Spec Grid (3 columns) -->
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin-bottom:20px;">
        ${_specCard('MVA Rating',   t.mvaRating + ' MVA', '#3b82f6')}
        ${_specCard('kV Primary',   t.kvPrimary + ' kV',  '#8b5cf6')}
        ${_specCard('kV Secondary', t.kvSecondary + ' kV','#ec4899')}
        ${_specCard('Vector Group', t.vectorGroup || '—',  '#f59e0b')}
        ${_specCard('Cooling',      t.coolingType || '—',  '#10b981')}
        ${_specCard('Oil Volume',   t.oilVolumeLitres ? Number(t.oilVolumeLitres).toLocaleString() + ' L' : '—', '#6366f1')}
        ${mfr ? _specCard('Mfr. Engineer', mfr.fullName, '#64748b') : ''}
        ${proj ? _specCard('Project', proj.projectCode, '#0ea5e9') : ''}
      </div>

      <!-- 4-Tab Panel -->
      <div class="card">
        <div style="display:flex;border-bottom:1px solid var(--color-gray-200);padding:0 4px;gap:2px;overflow-x:auto;">
          ${['work-orders','dga','test-records'].map((tab, i) => {
            const labels = [
              `Work Orders <span class="tab-count">${workOrders.length}</span>`,
              'DGA History',
              'Test Records',
            ];
            return `<button id="tab-btn-${tab}" data-csp-onclick="ViewTransformers._switchTab('${id}','${tab}')"
              style="padding:12px 16px;font-size:13px;font-weight:500;border:none;background:none;cursor:pointer;white-space:nowrap;
                border-bottom:2px solid ${i===0 ? c.hex : 'transparent'};
                color:${i===0 ? c.hex : 'var(--color-gray-500)'};transition:all .15s;"
              data-csp-onmouseenter="if(this.style.borderBottomColor===''||this.style.color!=='${c.hex}'){this.style.color='var(--color-gray-800)'}"
              data-csp-onmouseleave="if(this.style.color!=='${c.hex}'){this.style.color='var(--color-gray-500)'}"
            >${labels[i]}</button>`;
          }).join('')}
        </div>
        <div id="tab-content" style="min-height:200px;">
          ${_tabWorkOrders(t, workOrders, canCreateWO, c.hex)}
        </div>
      </div>

      <!-- Commissioning Modules -->
      <div class="card" style="margin-top:1rem">
        <div class="card-header"><h3 class="card-title">Commissioning Modules</h3></div>
        <div class="card-body" style="padding:.75rem">
          <div style="font-size:.6875rem;font-weight:700;color:var(--gray-500);text-transform:uppercase;letter-spacing:.04em;margin-bottom:.5rem">Field Service Stages</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:.375rem;margin-bottom:1rem">
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/transportationlog/${t.id}')">Transport Log</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/receiptinspection/${t.id}')">Receipt Insp.</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/oillog/${t.id}')">Oil Log</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/foundation-checks/${t.id}')">Foundation</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/tank-checks/${t.id}')">Tank Checks</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/cabletests/${t.id}')">Cable Tests</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/noisevib/${t.id}')">Noise / Vib</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/erectionlog/${t.id}')">Installation Log</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/erectiondevicechecks/${t.id}')">Device IR Chk</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/tpchecks/${t.id}')">T&amp;P Checks</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/oiltreatment/${t.id}')">Oil Treatment</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/vacuumprocessing/${t.id}')">Vacuum Proc.</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/precommtests/${t.id}')">Pre-Comm Tests</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/commissioningchecklist/${t.id}')">Comm Checklist</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/charging-clearances/${t.id}')">Charging Gate</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/post-charging/${t.id}')">Post-Charging</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/postcommissioninglog/${t.id}')">Post-Comm Log</button>
          </div>
          <div style="font-size:.6875rem;font-weight:700;color:var(--gray-500);text-transform:uppercase;letter-spacing:.04em;margin-bottom:.5rem">Diagnostics &amp; Analysis</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:.375rem">
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/dga/${t.id}')">${iconChart()} DGA</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/healthindex/${t.id}')">${iconHealth()} Health Index</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/insulationaging/${t.id}')">Insulation Life</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/tapchanger/${t.id}')">Tap Changer</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/thermal/${t.id}')">Thermal Img</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/energymeter/${t.id}')">Energy Meter</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/loadprofile/${t.id}')">Load Profile</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/alarmmanager/${t.id}')">Alarms</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/spareparts/${t.id}')">Spare Parts</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/warranty/${t.id}')">Warranty</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/performancereport/${t.id}')">Performance</button>
            <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/failureanalysis/${t.id}')">Failure RCA</button>
          </div>
        </div>
      </div>
      ${canManage ? `
        <div style="display:flex;justify-content:flex-end;margin-top:.75rem">
          <button class="btn btn-danger btn-sm" data-csp-onclick="ViewTransformers.confirmDelete('${t.id}')">
            ${iconTrash()} Delete Transformer
          </button>
        </div>` : ''}
    `);
  }

  function _specCard(label, value, color) {
    return `
      <div style="background:var(--color-gray-50);border-radius:10px;padding:12px 14px;border-left:3px solid ${color};">
        <div style="font-size:10px;text-transform:uppercase;letter-spacing:.6px;color:var(--color-gray-500);margin-bottom:4px;">${label}</div>
        <div style="font-size:14px;font-weight:700;color:var(--color-gray-800);font-family:${label.includes('Vector')||label.includes('MVA')||label.includes('kV') ? 'monospace' : 'inherit'};">${value}</div>
      </div>`;
  }

  /* ── Tab rendering ──────────────────────────────────────────────────── */
  function _switchTab(transformerId, tab) {
    const t       = Transformers.find(transformerId);
    const c       = stageColor(t ? t.status : 'IN_TRANSIT');
    const allTabs = ['work-orders','dga','test-records'];
    allTabs.forEach(tb => {
      const btn = document.getElementById('tab-btn-' + tb);
      if (!btn) return;
      if (tb === tab) {
        btn.style.borderBottomColor = c.hex;
        btn.style.color             = c.hex;
      } else {
        btn.style.borderBottomColor = 'transparent';
        btn.style.color             = 'var(--color-gray-500)';
      }
    });
    const content = document.getElementById('tab-content');
    if (!content || !t) return;
    const wos = WorkOrders.byTransformer(transformerId);
    const canCreateWO = Auth.canDo('createWorkOrder');
    switch (tab) {
      case 'work-orders':  content.innerHTML = _tabWorkOrders(t, wos, canCreateWO, c.hex);   break;
      case 'dga':          content.innerHTML = _tabDGA(transformerId);                         break;
      case 'test-records': content.innerHTML = _tabTestRecords(transformerId);                 break;
    }
  }

  function _tabWorkOrders(t, wos, canCreateWO, accentColor) {
    if (wos.length === 0) {
      return `<div class="card-body">
        <div class="empty-state">
          ${iconWorkOrder()}
          <p>No work orders for this transformer</p>
          ${canCreateWO ? `<button class="btn btn-primary btn-sm" data-csp-onclick="ViewWorkOrders.openCreate('${t.id}','${t.projectId}')">${iconPlus()} Create Work Order</button>` : ''}
        </div>
      </div>`;
    }
    return `<div class="table-wrap">
      <table>
        <thead><tr>
          <th>Code</th><th>Type</th><th>Status</th><th>Assigned To</th><th>Scheduled</th><th>Progress</th><th>Actions</th>
        </tr></thead>
        <tbody>
          ${wos.map(wo => {
            const asgn  = Users.find(wo.assignedToId);
            const steps = CommissioningSteps.byWorkOrder(wo.id);
            const done  = steps.filter(s => s.status === 'PASSED').length;
            const pct   = steps.length ? Math.round(done / steps.length * 100) : 0;
            return `<tr>
              <td><span class="font-medium" style="font-family:monospace;font-size:12px;">${wo.workOrderCode}</span></td>
              <td style="font-size:12px;">${(wo.type || '').replace(/_/g,' ')}</td>
              <td>${badge(wo.status)}</td>
              <td style="font-size:12px;">${asgn ? asgn.fullName : '—'}</td>
              <td style="font-size:12px;">${fmtDate(wo.scheduledDate)}</td>
              <td style="min-width:100px;">
                ${steps.length > 0 ? `
                  <div style="display:flex;align-items:center;gap:6px;">
                    <div class="progress-bar-wrap" style="flex:1;height:5px;border-radius:3px;">
                      <div class="progress-bar" style="width:${pct}%;height:100%;border-radius:3px;background:${accentColor};"></div>
                    </div>
                    <span style="font-size:11px;color:var(--color-gray-500);">${done}/${steps.length}</span>
                  </div>` : '<span style="font-size:11px;color:var(--color-gray-500);">No steps</span>'}
              </td>
              <td>
                <div class="table-action-cell">
                  <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/workorders/${wo.id}')">${iconEye()} View</button>
                </div>
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
  }

  function _tabDGA(transformerId) {
    const allDGA = DB.all('dgaReadings')
      .filter(r => r.transformerId === transformerId)
      .sort((a, b) => (b.sampledAt || b.createdAt || '').localeCompare(a.sampledAt || a.createdAt || ''))
      .slice(0, 10);

    if (allDGA.length === 0) {
      return `<div class="card-body">
        <div class="empty-state">
          ${iconChart()}
          <p>No DGA readings recorded for this transformer</p>
          <button class="btn btn-secondary btn-sm" data-csp-onclick="Router.navigate('/dga/${transformerId}')">Go to DGA Analysis</button>
        </div>
      </div>`;
    }
    return `<div class="table-wrap">
      <table>
        <thead><tr>
          <th>Sampled</th><th>H₂</th><th>CH₄</th><th>C₂H₂</th><th>C₂H₄</th><th>CO</th><th>CO₂</th><th>TDCG</th><th>Severity</th>
        </tr></thead>
        <tbody>
          ${allDGA.map(r => {
            const sev = tdcgLabel(r.tdcg);
            return `<tr>
              <td style="font-size:12px;">${fmtDate(r.sampledAt || r.createdAt)}</td>
              <td>${r.h2 ?? '—'}</td>
              <td>${r.ch4 ?? '—'}</td>
              <td>${r.c2h2 ?? '—'}</td>
              <td>${r.c2h4 ?? '—'}</td>
              <td>${r.co ?? '—'}</td>
              <td>${r.co2 ?? '—'}</td>
              <td style="font-weight:700;">${r.tdcg ?? '—'}</td>
              <td><span class="badge ${sev.cls}">${sev.text}</span></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <div style="padding:8px 16px;font-size:11px;color:var(--color-gray-500);">
      Showing last ${allDGA.length} reading${allDGA.length !== 1 ? 's' : ''}.
      <button class="btn btn-ghost btn-sm" data-csp-onclick="Router.navigate('/dga/${transformerId}')" style="font-size:11px;padding:2px 8px;">View full history →</button>
    </div>`;
  }

  function _tabTestRecords(transformerId) {
    const wos       = WorkOrders.byTransformer(transformerId);
    const allSteps  = wos.flatMap(wo => CommissioningSteps.byWorkOrder(wo.id));
    const stepMap   = {};
    allSteps.forEach(s => { stepMap[s.id] = s; });
    const testRecs  = DB.all('testRecords')
      .filter(r => stepMap[r.stepId])
      .sort((a, b) => (b.conductedAt || b.createdAt || '').localeCompare(a.conductedAt || a.createdAt || ''))
      .slice(0, 20);

    if (testRecs.length === 0) {
      return `<div class="card-body">
        <div class="empty-state">
          ${iconCheck()}
          <p>No test records found for this transformer</p>
        </div>
      </div>`;
    }
    return `<div class="table-wrap">
      <table>
        <thead><tr>
          <th>Date</th><th>Test Step</th><th>Result</th><th>Value</th><th>Unit</th><th>Pass/Fail</th>
        </tr></thead>
        <tbody>
          ${testRecs.map(r => {
            const step = stepMap[r.stepId];
            const st = r.resultStatus || r.result || (r.passed === true ? 'PASS' : '');
            const stCls = st === 'PASS' ? 'badge-success' : st === 'MARGINAL' ? 'badge-warning' : st === 'FAIL' ? 'badge-danger' : 'badge-outline';
            return `<tr>
              <td style="font-size:12px;">${fmtDate(r.conductedAt || r.createdAt)}</td>
              <td style="font-size:12px;">${step ? step.name || step.stepCode || '—' : '—'}</td>
              <td style="font-size:12px;">${esc(st) || '—'}</td>
              <td style="font-size:12px;font-family:monospace;">${r.measuredValue ?? r.value ?? '—'}</td>
              <td style="font-size:12px;">${r.unit || '—'}</td>
              <td><span class="badge ${stCls}">${esc(st) || '—'}</span></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
  }


  /* ══════════════════════════════════════════════════════════════════════
     CRUD Modals
  ══════════════════════════════════════════════════════════════════════ */
  function openCreate(projectId) {
    const projects = Projects.all();
    Modal.open('Add Transformer', _formHtml(null, projectId, projects), 'lg');
    _bindCountryControls();
    document.getElementById('tf-form').addEventListener('submit', e => {
      e.preventDefault();
      const data = _collectForm();
      if (!_validateForm(data, null)) return;
      const user = Auth.currentUser();
      const newT = Transformers.create(data, user.id);
      Modal.close();
      toast('Transformer added successfully', 'success');
      if (data.projectId) {
        Router.navigate(`/projects/${data.projectId}/transformers/${newT.id}`);
      } else {
        renderAll();
      }
    });
  }

  function openEdit(id) {
    const t        = Transformers.find(id);
    const projects = Projects.all();
    Modal.open('Edit Transformer', _formHtml(t, t.projectId, projects), 'lg');
    _bindCountryControls();
    document.getElementById('tf-form').addEventListener('submit', e => {
      e.preventDefault();
      const data = _collectForm();
      if (!_validateForm(data, id)) return;
      const user = Auth.currentUser();
      Transformers.update(id, data, user.id);
      Modal.close();
      toast('Transformer updated', 'success');
      renderDetail(id, t.projectId);
    });
  }

  function _bindCountryControls() {
    const form = document.getElementById('tf-form');
    const operating = form.elements.operatingCountry;
    const origin = form.elements.countryOfOrigin;
    const japanRegion = form.elements.japanGridRegion;
    const japanRegionRow = document.getElementById('transformers-japan-region-row');
    const frequency = form.elements.frequencyHz;
    const hv = form.elements.kvPrimary;
    const phase = form.elements.phase;
    const threePhase = phase.querySelector('option[value="three-phase"]');
    const hint = document.getElementById('transformers-frequency-hint');
    const profiles = FspCountries.fixed;
    let lastCountry = operating.value;
    let lastJapanRegion = japanRegion.value;
    const update = () => {
      japanRegionRow.hidden = operating.value !== 'Japan';
      japanRegionRow.style.display = operating.value === 'Japan' ? '' : 'none';
      if (operating.value !== 'Japan') japanRegion.value = '';
      const japanProfile = FspCountries.japanFrequency[japanRegion.value];
      const expected = operating.value === 'Japan' ? japanProfile?.hz : profiles[operating.value];
      if (expected) {
        frequency.value = String(expected);
        frequency.readOnly = true;
        hint.textContent = operating.value === 'Japan' ? `${japanProfile.side} Japan uses ${expected} Hz. Frequency is locked and cannot be edited here.` : `${operating.value} uses a nominal ${expected} Hz grid profile. Frequency is locked and cannot be edited here.`;
        frequency.title = hint.textContent;
      } else {
        frequency.readOnly = false;
        if (operating.value !== lastCountry || japanRegion.value !== lastJapanRegion) frequency.value = '';
        hint.textContent = operating.value === 'Japan' ? 'Select the Japan location above to lock the correct frequency.' : operating.value === 'Saudi Arabia' ? 'Confirm the governing project grid profile before entering frequency.' : 'Enter the frequency from the applicable grid specification.';
        frequency.title = hint.textContent;
      }
      lastCountry = operating.value;
      lastJapanRegion = japanRegion.value;
      const singleOnly = operating.value === 'India' && Number(hv.value) >= 765;
      threePhase.disabled = singleOnly;
      if (singleOnly) phase.value = 'single-phase';
    };
    operating.addEventListener('change', update);
    japanRegion.addEventListener('change', update);
    let previousOrigin = origin.value;
    origin.addEventListener('change', () => {
      if (!operating.value || operating.value === previousOrigin) {
        operating.value = origin.value;
        update();
      }
      previousOrigin = origin.value;
    });
    hv.addEventListener('input', update);
    frequency.addEventListener('focus', () => {
      if (frequency.readOnly) toast(hint.textContent, 'info', 5000);
    });
    update();
  }

  function openStatusUpdate(id) {
    const t    = Transformers.find(id);
    const sIdx = stageIndex(t.status);
    Modal.open('Advance Lifecycle Stage', `
      <div style="margin-bottom:16px;">
        <div style="font-size:13px;color:var(--color-gray-500);margin-bottom:8px;">Current stage</div>
        <div style="display:flex;align-items:center;gap:8px;">
          ${badge(t.status)}
          <span style="font-size:13px;color:var(--color-gray-600);">${STAGE_LABELS[t.status]}</span>
        </div>
      </div>
      <div class="form-group">
        <label for="new-tf-status">New Stage</label>
        <select id="new-tf-status">
          ${STATUS_ORDER.map((s, i) => `
            <option value="${s}" ${t.status === s ? 'selected' : ''} ${i < sIdx ? 'style="color:var(--color-gray-500)"' : ''}>
              ${i < sIdx ? '✓ ' : i === sIdx ? '▶ ' : '  '}${STAGE_LABELS[s]}
            </option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label for="status-notes">Notes (optional)</label>
        <textarea id="status-notes" rows="2" placeholder="Reason for status change…" style="resize:vertical;"></textarea>
      </div>
      <div class="form-actions">
        <button class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewTransformers.saveStatus('${id}')">Update Stage</button>
      </div>
    `);
  }

  function saveStatus(id) {
    const st    = document.getElementById('new-tf-status').value;
    const notes = document.getElementById('status-notes')?.value || '';
    const user  = Auth.currentUser();
    const prev  = Transformers.find(id);
    Transformers.update(id, { status: st, statusNotes: notes || undefined }, user.id);
    Modal.close();
    toast(`Stage updated to ${STAGE_LABELS[st]}`, 'success');
    renderDetail(id, prev.projectId);
  }

  function confirmDelete(id) {
    const t = Transformers.find(id);
    if (!t) return;
    const woCount = WorkOrders.byTransformer(id).length;
    if (woCount) {
      toast(`Reassign or delete ${woCount} work order(s) first`, 'danger');
      return;
    }
    Modal.confirmDanger('Delete Transformer', `Delete transformer "${t.tagNumber}" (${t.serialNumber})? This cannot be undone.`, () => {
      const pid = t.projectId;
      Transformers.delete(id, Auth.currentUser().id);
      toast('Transformer deleted', 'danger');
      if (pid) Router.navigate(`/projects/${pid}`);
      else     Router.navigate('/transformers');
    });
  }

  /* ── Form HTML ────────────────────────────────────────────────────── */
  function _formHtml(t, presetProjectId, projects) {
    const v = t || {};
    const COUNTRIES = FspCountries.names.concat('Other');
    const countryOptions = selected => [''].concat(COUNTRIES, selected && !COUNTRIES.includes(selected) ? [selected] : []).filter((x, i, a) => a.indexOf(x) === i).map(x => `<option value="${esc(x)}" ${selected === x ? 'selected' : ''}>${x || 'Select country…'}</option>`).join('');
    const DESIGN_STANDARDS = ['','IEC 60076','IEEE C57','IS 2026','AS 60076','Other'];
    const TAP_CHANGER_TYPES = ['OLTC','DETC','NONE'];
    const INSULATION_CLASSES = ['','Oil Immersed Self-Cooled','Oil Immersed Water-Cooled','Dry Type','Gas Insulated','Other'];
    return `<form id="tf-form">
      <div class="form-group">
        <label for="transformers-projectId-1">Project *</label>
        <select name="projectId" required id="transformers-projectId-1">
          <option value="">Select project…</option>
          ${projects.map(p => `<option value="${p.id}" ${(v.projectId || presetProjectId) === p.id ? 'selected' : ''}>${p.projectCode} — ${p.substationName || p.title}</option>`).join('')}
        </select>
      </div>

      <div class="form-section-title">Identification</div>
      <div class="form-row">
        <div class="form-group">
          <label for="transformers-serialNumber-2">Serial Number *</label>
          <input name="serialNumber" required value="${v.serialNumber || ''}" placeholder="ABB-2025-TRF-001" style="font-family:monospace;" id="transformers-serialNumber-2">
        </div>
        <div class="form-group">
          <label for="transformers-tagNumber-3">Tag Number *</label>
          <input name="tagNumber" required value="${v.tagNumber || ''}" placeholder="T1-PNQ-001" style="font-family:monospace;" id="transformers-tagNumber-3">
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="transformers-manufacturer-4">Manufacturer</label>
          <input name="manufacturer" value="${v.manufacturer || ''}" placeholder="e.g. ABB, Siemens, BHEL" id="transformers-manufacturer-4">
        </div>
        <div class="form-group">
          <label for="transformers-countryOfOrigin-5">Country of Origin</label>
          <select name="countryOfOrigin" id="transformers-countryOfOrigin-5">${countryOptions(v.countryOfOrigin)}</select>
        </div>
        <div class="form-group">
          <label for="transformers-manufactureYear-6">Year of Manufacture</label>
          <input name="manufactureYear" type="number" min="1950" max="2099" value="${v.manufactureYear || ''}" placeholder="2025" id="transformers-manufactureYear-6">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="transformers-operatingCountry">Operating Country / Grid</label>
          <select name="operatingCountry" id="transformers-operatingCountry">${countryOptions(v.operatingCountry)}</select>
          <small>Used for grid rules; manufacture origin does not determine grid frequency.</small>
        </div>
      </div>
      <div class="form-row" id="transformers-japan-region-row" hidden style="display:none">
        <div class="form-group">
          <label for="transformers-japanGridRegion">Location in Japan</label>
          <select name="japanGridRegion" id="transformers-japanGridRegion">
            <option value="">Select region or city…</option>
            ${FspCountries.japanLocations.map(x => `<option value="${x.value}" ${v.japanGridRegion === x.value ? 'selected' : ''}>${x.label}</option>`).join('')}
            ${['east', 'west'].includes(v.japanGridRegion) ? `<option value="${v.japanGridRegion}" selected>${v.japanGridRegion === 'east' ? 'Eastern' : 'Western'} Japan (saved selection)</option>` : ''}
          </select>
          <small>Choose the location to set and lock the grid frequency.</small>
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="transformers-governingProfile-12c">Governing Grid Profile</label>
          <input name="governingProfile" value="${v.governingProfile || ''}" placeholder="e.g. India / CEA" id="transformers-governingProfile-12c">
        </div>
        <div class="form-group">
          <label for="transformers-governingStandard-12d">Governing Standard</label>
          <input name="governingStandard" value="${v.governingStandard || ''}" placeholder="e.g. CEA, IEC 60076" id="transformers-governingStandard-12d">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="transformers-designStandard-7">Design Standard</label>
          <select name="designStandard" id="transformers-designStandard-7">
            ${DESIGN_STANDARDS.map(s => `<option value="${s}" ${v.designStandard === s ? 'selected' : ''}>${s || '— Select —'}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="transformers-insulationClass-8">Insulation Class</label>
          <select name="insulationClass" id="transformers-insulationClass-8">
            ${INSULATION_CLASSES.map(s => `<option value="${s}" ${v.insulationClass === s ? 'selected' : ''}>${s || '— Select —'}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="form-section-title">Electrical Ratings</div>
      <div class="info-banner" style="margin-bottom:.75rem;font-size:.78rem">
        All rating data is entered manually from the factory end (nameplate / GTP). Large auto transformers may carry
        multiple MVA ratings, a tertiary voltage level and multiple impedance values — use the fields below.
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="transformers-mvaRating-9">MVA Rating *</label>
          <input name="mvaRating" type="number" step="any" min="0.001" required value="${v.mvaRating || ''}" id="transformers-mvaRating-9">
        </div>
        <div class="form-group">
          <label for="transformers-kvPrimary-10">kV Primary (HV) *</label>
          <input name="kvPrimary" type="number" step="any" min="0.001" required value="${v.kvPrimary || ''}" id="transformers-kvPrimary-10">
        </div>
        <div class="form-group">
          <label for="transformers-kvSecondary-11">kV Secondary (LV) *</label>
          <input name="kvSecondary" type="number" step="any" min="0.001" required value="${v.kvSecondary || ''}" id="transformers-kvSecondary-11">
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="transformers-applicationType-12">Application Type</label>
          <select name="applicationType" id="transformers-applicationType-12">
            ${APPLICATION_TYPES.map(([val, lbl]) => `<option value="${val}" ${(v.applicationType||'') === val ? 'selected' : ''}>${lbl}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="transformers-kvTertiary-13">Tertiary Voltage (kV)</label>
          <input name="kvTertiary" type="number" step="any" min="0" value="${v.kvTertiary || ''}" placeholder="Large autos only, e.g. 33" id="transformers-kvTertiary-13">
        </div>
        <div class="form-group">
          <label for="transformers-tertiaryCurrentA-14">Tertiary Current (A)</label>
          <input name="tertiaryCurrentA" type="number" step="any" min="0" value="${v.tertiaryCurrentA || ''}" placeholder="Load-bearing capacity" id="transformers-tertiaryCurrentA-14">
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="transformers-frequencyHz-12a">System Frequency (Hz)</label>
          <input name="frequencyHz" type="number" step="any" min="50" max="60" value="${v.frequencyHz || ''}" placeholder="50 or 60" id="transformers-frequencyHz-12a">
          <small id="transformers-frequency-hint">Select an operating country to apply a grid profile.</small>
        </div>
        <div class="form-group">
          <label for="transformers-phase-12b">Phase</label>
          <select name="phase" id="transformers-phase-12b">
            <option value="">Select…</option>
            <option value="single-phase" ${v.phase === 'single-phase' ? 'selected' : ''}>Single-phase</option>
            <option value="three-phase" ${v.phase === 'three-phase' ? 'selected' : ''}>Three-phase</option>
          </select>
        </div>
        <div class="form-group" style="display:flex;align-items:end;color:var(--gray-500);font-size:.75rem;padding-bottom:.6rem">
          Frequency and phase are checked against the country and voltage profile before saving.
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="transformers-mvaRatingsMulti-15">Multiple MVA Ratings</label>
          <input name="mvaRatingsMulti" value="${v.mvaRatingsMulti || ''}" placeholder="e.g. 500 / 500 / 166.7 (HV/IV/LV)" id="transformers-mvaRatingsMulti-15">
        </div>
        <div class="form-group">
          <label for="transformers-impedancesMulti-16">Multiple Impedances (%)</label>
          <input name="impedancesMulti" value="${v.impedancesMulti || ''}" placeholder="e.g. 12.5 / 45 / 28 (HV-IV/HV-LV/IV-LV)" id="transformers-impedancesMulti-16">
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="transformers-vectorGroup-17">Vector Group</label>
          <select name="vectorGroup" id="transformers-vectorGroup-17">
            <option value="">Select…</option>
            ${VECTOR_GROUPS.map(g => `<option ${v.vectorGroup === g ? 'selected' : ''}>${g}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="transformers-coolingType-18">Cooling Type</label>
          <select name="coolingType" id="transformers-coolingType-18">
            ${COOLING_TYPES.map(c => `<option ${v.coolingType === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="transformers-impedancePercent-19">Impedance (%)</label>
          <input name="impedancePercent" type="number" step="any" min="0" value="${v.impedancePercent || ''}" placeholder="e.g. 12.5" id="transformers-impedancePercent-19">
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="transformers-noLoadLossesKw-20">No-Load Losses (kW)</label>
          <input name="noLoadLossesKw" type="number" step="any" min="0" value="${v.noLoadLossesKw || ''}" placeholder="e.g. 45" id="transformers-noLoadLossesKw-20">
        </div>
        <div class="form-group">
          <label for="transformers-loadLossesKw-21">Load Losses (kW)</label>
          <input name="loadLossesKw" type="number" step="any" min="0" value="${v.loadLossesKw || ''}" placeholder="e.g. 280" id="transformers-loadLossesKw-21">
        </div>
        <div class="form-group">
          <label for="transformers-temperatureRise-22">Temperature Rise (°C)</label>
          <input name="temperatureRise" type="number" step="any" min="0" value="${v.temperatureRise || ''}" placeholder="e.g. 55" id="transformers-temperatureRise-22">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="transformers-hvBIL-23">HV BIL (kV peak)</label>
          <input name="hvBIL" type="number" step="any" min="0" value="${v.hvBIL || ''}" placeholder="e.g. 1050" id="transformers-hvBIL-23">
        </div>
        <div class="form-group">
          <label for="transformers-lvBIL-24">LV BIL (kV peak)</label>
          <input name="lvBIL" type="number" step="any" min="0" value="${v.lvBIL || ''}" placeholder="e.g. 325" id="transformers-lvBIL-24">
        </div>
      </div>

      <div class="form-section-title">Tap Changer</div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr 1fr 1fr">
        <div class="form-group">
          <label for="transformers-tapChangerType-25">Tap Changer Type</label>
          <select name="tapChangerType" id="transformers-tapChangerType-25">
            ${TAP_CHANGER_TYPES.map(t => `<option value="${t}" ${(v.tapChangerType||'NONE') === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="transformers-tapMin-26">Tap Min (%)</label>
          <input name="tapMin" type="number" step="any" value="${v.tapMin ?? ''}" placeholder="-10" id="transformers-tapMin-26">
        </div>
        <div class="form-group">
          <label for="transformers-tapMax-27">Tap Max (%)</label>
          <input name="tapMax" type="number" step="any" value="${v.tapMax ?? ''}" placeholder="+10" id="transformers-tapMax-27">
        </div>
        <div class="form-group">
          <label for="transformers-tapNominal-28">Tap Nominal</label>
          <input name="tapNominal" type="number" step="any" value="${v.tapNominal ?? ''}" placeholder="0" id="transformers-tapNominal-28">
        </div>
        <div class="form-group">
          <label for="transformers-tapStepCount-29">No. of Steps</label>
          <input name="tapStepCount" type="number" min="1" value="${v.tapStepCount || ''}" placeholder="17" id="transformers-tapStepCount-29">
        </div>
      </div>

      <div class="form-section-title">Physical &amp; Oil</div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="transformers-oilVolumeLitres-30">Oil Volume (Litres)</label>
          <input name="oilVolumeLitres" type="number" min="0" value="${v.oilVolumeLitres || ''}" id="transformers-oilVolumeLitres-30">
        </div>
        <div class="form-group">
          <label for="transformers-totalWeightKg-31">Total Weight (kg)</label>
          <input name="totalWeightKg" type="number" min="0" value="${v.totalWeightKg || ''}" placeholder="e.g. 45000" id="transformers-totalWeightKg-31">
        </div>
        <div class="form-group">
          <label for="transformers-conservatorCapacity-32">Conservator Capacity (L)</label>
          <input name="conservatorCapacity" type="number" min="0" value="${v.conservatorCapacity || ''}" id="transformers-conservatorCapacity-32">
        </div>
      </div>
      <div class="form-group">
        <label for="transformers-dimensions-33">Dimensions (L × W × H mm)</label>
        <input name="dimensions" value="${v.dimensions || ''}" placeholder="e.g. 4200 × 2800 × 3500" id="transformers-dimensions-33">
      </div>
      <div class="form-group">
        <label for="transformers-location-34">Location / Bay</label>
        <input name="location" value="${v.location || ''}" placeholder="e.g. Bay 3, Control Room Side" id="transformers-location-34">
      </div>

      <div class="form-section-title">Lifecycle Dates</div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="transformers-factoryTestDate-35">Factory Test Date</label>
          <input name="factoryTestDate" type="date" value="${(v.factoryTestDate || '').slice(0,10)}" id="transformers-factoryTestDate-35">
        </div>
        <div class="form-group">
          <label for="transformers-dispatchDate-36">Dispatch Date</label>
          <input name="dispatchDate" type="date" value="${(v.dispatchDate || '').slice(0,10)}" id="transformers-dispatchDate-36">
        </div>
        <div class="form-group">
          <label for="transformers-arrivalDate-37">Arrival Date</label>
          <input name="arrivalDate" type="date" value="${(v.arrivalDate || '').slice(0,10)}" id="transformers-arrivalDate-37">
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="transformers-transitDurationDays-38">Transit Duration (days)</label>
          <input name="transitDurationDays" type="number" min="0" value="${(() => { const a = (v.dispatchDate && v.arrivalDate) ? Math.round((new Date(v.arrivalDate) - new Date(v.dispatchDate)) / 86400000) : null; return (v.transitDurationDays && v.transitDurationDays !== a) ? v.transitDurationDays : ''; })()}" placeholder="Auto from dispatch → arrival" id="transformers-transitDurationDays-38">
        </div>
        <div class="form-group">
          <label for="transformers-foundationPlacementDate-39">Placement on Foundation</label>
          <input name="foundationPlacementDate" type="date" value="${(v.foundationPlacementDate || '').slice(0,10)}" id="transformers-foundationPlacementDate-39">
        </div>
        <div class="form-group">
          <label for="transformers-erectionDate-40">Installation Date</label>
          <input name="erectionDate" type="date" value="${(v.erectionDate || '').slice(0,10)}" id="transformers-erectionDate-40">
        </div>
        <div class="form-group">
          <label for="transformers-energizationDate-41">Energization Date</label>
          <input name="energizationDate" type="date" value="${(v.energizationDate || '').slice(0,10)}" id="transformers-energizationDate-41">
        </div>
        <div class="form-group">
          <label for="transformers-handoverDate-42">Handover Date</label>
          <input name="handoverDate" type="date" value="${(v.handoverDate || '').slice(0,10)}" id="transformers-handoverDate-42">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="transformers-warrantyExpiryDate-43">Warranty Expiry</label>
          <input name="warrantyExpiryDate" type="date" value="${(v.warrantyExpiryDate || '').slice(0,10)}" id="transformers-warrantyExpiryDate-43">
        </div>
        <div class="form-group">
          <label for="transformers-status-44">Status</label>
          <select name="status" id="transformers-status-44">
            ${STATUS_ORDER.map(s => `<option value="${s}" ${(v.status || 'IN_TRANSIT') === s ? 'selected' : ''}>${STAGE_LABELS[s]}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="form-group">
        <label for="transformers-notes-45">Notes</label>
        <textarea name="notes" rows="2" placeholder="Special remarks, transport notes, defects noted on arrival…" id="transformers-notes-45">${v.notes || ''}</textarea>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
        <button type="submit" class="btn btn-primary">${t ? 'Save Changes' : 'Add Transformer'}</button>
      </div>
    </form>`;
  }

  function _validateForm(data, editingId) {
    const lc = s => String(s || '').trim().toLowerCase();
    const dup = Transformers.all().some(t => t.id !== editingId &&
      ((lc(data.serialNumber) && lc(t.serialNumber) === lc(data.serialNumber)) ||
       (lc(data.tagNumber) && lc(t.tagNumber) === lc(data.tagNumber))));
    if (dup) { toast('Serial/Tag number already exists', 'error'); return false; }
    if (!(data.mvaRating > 0) || !(data.kvPrimary > 0) || !(data.kvSecondary > 0)) {
      toast('MVA rating and kV Primary/Secondary must be greater than 0', 'error'); return false;
    }
    if (data.dispatchDate && data.arrivalDate && new Date(data.arrivalDate) < new Date(data.dispatchDate)) {
      toast('Arrival date cannot be before dispatch date', 'error'); return false;
    }
    const guard = FspIntelligence.validate(data);
    data.validationRuleSet = '2026.12.23-provisional-1';
    data.validationState = { findings: guard.findings, outcome: guard.allowed ? (guard.warnings.length ? 'ACCEPTED_WITH_OVERRIDE' : 'ACCEPTED') : (guard.errors.length ? 'BLOCKED' : 'REVIEW_REQUIRED') };
    if (guard.errors.length) {
      toast(guard.errors.map(x => `${x.field}: ${x.message}`).join(' '), 'danger', 9000);
      return false;
    }
    if (guard.warnings.length) {
      toast(guard.warnings.map(x => `${x.field}: ${x.message}`).join(' '), 'warning', 9000);
      if (!window.confirm('Engineering review is required for this exceptional data. Continue?')) return false;
    }
    return true;
  }

  function _collectForm() {
    const f   = document.getElementById('tf-form');
    const fd  = new FormData(f);
    const sn  = fd.get('serialNumber').trim();
    const numOrNull = k => { const s = fd.get(k); if (s === null || String(s).trim() === '') return null; const n = parseFloat(s); return isNaN(n) ? null : n; };
    return {
      projectId:           fd.get('projectId'),
      serialNumber:        sn,
      tagNumber:           fd.get('tagNumber').trim(),
      manufacturer:        fd.get('manufacturer').trim() || null,
      countryOfOrigin:     fd.get('countryOfOrigin').trim() || null,
      operatingCountry:    fd.get('operatingCountry').trim() || null,
      japanGridRegion:    fd.get('japanGridRegion') || null,
      manufactureYear:     parseInt(fd.get('manufactureYear')) || null,
      designStandard:      fd.get('designStandard') || null,
      insulationClass:     fd.get('insulationClass') || null,
      mvaRating:           parseFloat(fd.get('mvaRating')),
      kvPrimary:           parseFloat(fd.get('kvPrimary')),
      kvSecondary:         parseFloat(fd.get('kvSecondary')),
      /* R1 review (Section 01) */
      applicationType:     fd.get('applicationType') || null,
      frequencyHz:         numOrNull('frequencyHz'),
      phase:               fd.get('phase') || null,
      governingProfile:    fd.get('governingProfile').trim() || null,
      governingStandard:   fd.get('governingStandard').trim() || null,
      kvTertiary:          parseFloat(fd.get('kvTertiary')) || null,
      tertiaryCurrentA:    parseFloat(fd.get('tertiaryCurrentA')) || null,
      mvaRatingsMulti:     (fd.get('mvaRatingsMulti') || '').trim() || null,
      impedancesMulti:     (fd.get('impedancesMulti') || '').trim() || null,
      vectorGroup:         fd.get('vectorGroup') || null,
      coolingType:         fd.get('coolingType'),
      impedancePercent:    parseFloat(fd.get('impedancePercent')) || null,
      noLoadLossesKw:      parseFloat(fd.get('noLoadLossesKw')) || null,
      loadLossesKw:        parseFloat(fd.get('loadLossesKw')) || null,
      temperatureRise:     parseFloat(fd.get('temperatureRise')) || null,
      hvBIL:               parseFloat(fd.get('hvBIL')) || null,
      lvBIL:               parseFloat(fd.get('lvBIL')) || null,
      tapChangerType:      fd.get('tapChangerType') || 'NONE',
      tapMin:              numOrNull('tapMin'),
      tapMax:              numOrNull('tapMax'),
      tapNominal:          numOrNull('tapNominal'),
      tapStepCount:        parseInt(fd.get('tapStepCount')) || null,
      oilVolumeLitres:     parseFloat(fd.get('oilVolumeLitres')) || 0,
      totalWeightKg:       parseFloat(fd.get('totalWeightKg')) || null,
      conservatorCapacity: parseFloat(fd.get('conservatorCapacity')) || null,
      dimensions:          fd.get('dimensions').trim() || null,
      location:            fd.get('location').trim() || null,
      factoryTestDate:     fd.get('factoryTestDate')   ? new Date(fd.get('factoryTestDate')).toISOString()   : null,
      dispatchDate:        fd.get('dispatchDate')      ? new Date(fd.get('dispatchDate')).toISOString()      : null,
      arrivalDate:         fd.get('arrivalDate')       ? new Date(fd.get('arrivalDate')).toISOString()       : null,
      erectionDate:        fd.get('erectionDate')      ? new Date(fd.get('erectionDate')).toISOString()      : null,
      energizationDate:    fd.get('energizationDate')  ? new Date(fd.get('energizationDate')).toISOString()  : null,
      handoverDate:        fd.get('handoverDate')      ? new Date(fd.get('handoverDate')).toISOString()      : null,
      warrantyExpiryDate:  fd.get('warrantyExpiryDate') ? new Date(fd.get('warrantyExpiryDate')).toISOString() : null,
      /* R1 review: transit duration — manual entry, or derived dispatch → arrival */
      transitDurationDays: (() => {
        const manual = parseInt(fd.get('transitDurationDays'));
        if (manual) return manual;
        const d1 = fd.get('dispatchDate'), d2 = fd.get('arrivalDate');
        if (d1 && d2) {
          const days = Math.round((new Date(d2) - new Date(d1)) / 86400000);
          return days >= 0 ? days : null;
        }
        return null;
      })(),
      foundationPlacementDate: fd.get('foundationPlacementDate') ? new Date(fd.get('foundationPlacementDate')).toISOString() : null,
      status:              fd.get('status'),
      notes:               fd.get('notes').trim() || null,
      qrCodePayload:       `TRF:${sn}`,
    };
  }

  /* ── Public API ───────────────────────────────────────────────────── */
  return {
    renderAll,
    renderDetail,
    openCreate,
    openEdit,
    openStatusUpdate,
    saveStatus,
    confirmDelete,
    applyFilter,
    _setView,
    _switchTab,
  };
})();
