/**
 * views/workorders.js — Work Order list & detail
 * Modern, polished UI with FSM transitions, stat cards, progress rings, tabs
 */

const ViewWorkOrders = globalThis.ViewWorkOrders = (() => {

  const WO_TYPES = [
    'ERECTION', 'PRE_COMMISSIONING', 'COMMISSIONING',
    'TESTING', 'MAINTENANCE', 'REPAIR', 'INSPECTION',
  ];
  const WO_STATUSES = [
    'DRAFT', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_APPROVAL', 'APPROVED', 'CLOSED',
  ];

  // Valid FSM transitions (forward only)
  const TRANSITIONS = {
    DRAFT:            ['ASSIGNED'],
    ASSIGNED:         ['IN_PROGRESS'],
    IN_PROGRESS:      ['PENDING_APPROVAL'],
    PENDING_APPROVAL: ['APPROVED'],
    APPROVED:         ['CLOSED'],
    CLOSED:           [],
  };

  // Icons for FSM transition buttons
  const TRANSITION_META = {
    ASSIGNED:         { label: 'Assign',          icon: '👤', cls: 'btn-secondary' },
    IN_PROGRESS:      { label: 'Start Work',       icon: '▶',  cls: 'btn-primary'   },
    PENDING_APPROVAL: { label: 'Submit for Approval', icon: '📋', cls: 'btn-secondary' },
    APPROVED:         { label: 'Approve',          icon: '✅', cls: 'btn-success'   },
    CLOSED:           { label: 'Close',            icon: '🔒', cls: 'btn-danger'    },
  };

  // Type display labels
  function typeLabel(t) {
    const map = {
      ERECTION:          'Installation',
      PRE_COMMISSIONING: 'Pre-Comm',
      COMMISSIONING:     'Commissioning',
      TESTING:           'Testing',
      MAINTENANCE:       'Maintenance',
      REPAIR:            'Repair',
      INSPECTION:        'Inspection',
    };
    return map[t] || t.replace(/_/g, ' ');
  }

  // Mini donut SVG for stat cards
  function donutSvg(pct, color) {
    const r = 18;
    const circ = 2 * Math.PI * r;
    const dash = (pct / 100) * circ;
    return `<svg class="csp-style-b2d26bf531" width="48" height="48" viewBox="0 0 48 48">
      <circle cx="24" cy="24" r="${r}" fill="none" stroke="var(--gray-100)" stroke-width="5"/>
      <circle cx="24" cy="24" r="${r}" fill="none" stroke="${color}" stroke-width="5"
        stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}" stroke-linecap="round"/>
    </svg>`;
  }

  // Progress ring SVG for detail page
  function progressRing(pct) {
    const r = 36;
    const circ = 2 * Math.PI * r;
    const dash = (pct / 100) * circ;
    const color = pct >= 80 ? 'var(--green-500,#22c55e)' : pct >= 40 ? 'var(--orange-500,#f97316)' : 'var(--red-500,#ef4444)';
    return `
      <svg class="csp-style-b2d26bf531" width="96" height="96" viewBox="0 0 96 96">
        <circle cx="48" cy="48" r="${r}" fill="none" stroke="var(--gray-100)" stroke-width="8"/>
        <circle class="csp-style-110e4ad912" cx="48" cy="48" r="${r}" fill="none" stroke="${color}" stroke-width="8"
          stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}" stroke-linecap="round"
         />
      </svg>
      <div class="csp-style-b773d7eacf">
        <span data-csp-style="font-size:1.35rem;font-weight:700;color:${color};line-height:1">${pct}%</span>
        <span class="csp-style-2417ea45cb">complete</span>
      </div>`;
  }

  // Empty state SVG illustration
  function emptyStateSvg() {
    return `<svg width="120" height="100" viewBox="0 0 120 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="10" y="20" width="100" height="65" rx="6" fill="var(--gray-100)" stroke="var(--gray-200)" stroke-width="1.5"/>
      <rect x="20" y="32" width="50" height="6" rx="3" fill="var(--gray-200)"/>
      <rect x="20" y="45" width="80" height="5" rx="2.5" fill="var(--gray-200)"/>
      <rect x="20" y="56" width="70" height="5" rx="2.5" fill="var(--gray-200)"/>
      <rect x="20" y="67" width="40" height="5" rx="2.5" fill="var(--gray-200)"/>
      <circle cx="95" cy="28" r="18" fill="var(--gray-50)" stroke="var(--gray-200)" stroke-width="1.5"/>
      <line x1="90" y1="28" x2="100" y2="28" stroke="var(--gray-300)" stroke-width="2" stroke-linecap="round"/>
      <line x1="95" y1="23" x2="95" y2="33" stroke="var(--gray-300)" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  }

  function _canMove(ns, wo) {
    if (ns === 'APPROVED' && Auth.created(wo)) return false;   // needs a second person
    return Auth.canDo(ns === 'APPROVED' || ns === 'CLOSED' ? 'approveWorkOrder' : 'createWorkOrder');
  }

  // Bulk selection state
  let _selected = new Set();
  let _filters  = { q: '', st: '', tp: '' };

  // Tables keyed by workOrderId whose rows would otherwise be orphaned by a delete.
  const _WO_DEP_TABLES = [
    ['commissioningSteps', 'commissioning step'],
    ['permitsToWork',      'permit to work'],
    ['signatures',         'signature record'],
    ['defects',            'defect'],
    ['punchItems',         'punch item'],
    ['materials',          'material issue'],
    ['documents',          'document'],
    ['chargingClearances', 'charging clearance'],
    ['postChargingChecks', 'post-charging check'],
    ['workCertificates',   'certificate'],
    ['handoverReports',    'handover report'],
    ['deviations',         'deviation'],
    ['bushingTests',       'bushing test'],
    ['photoLog',           'photo'],
    ['tankChecks',         'tank check'],
    ['foundationChecks',   'foundation check'],
    ['riskAssessments',    'risk assessment'],
  ];

  function _woDependents(id) {
    const parts = [];
    let total = 0;
    _WO_DEP_TABLES.forEach(([table, label]) => {
      const count = DB.filter(table, r => r.workOrderId === id).length;
      if (count) { parts.push({ table, label, count }); total += count; }
    });
    const stepIds = DB.filter('commissioningSteps', s => s.workOrderId === id).map(s => s.id);
    if (stepIds.length) {
      const testCount = DB.filter('testRecords', t => stepIds.includes(t.stepId)).length;
      if (testCount) { parts.push({ table: 'testRecords', label: 'test record', count: testCount }); total += testCount; }
    }
    return { total, parts };
  }

  function _woDeleteCascade(id) {
    const stepIds = DB.filter('commissioningSteps', s => s.workOrderId === id).map(s => s.id);
    if (stepIds.length) {
      DB.filter('testRecords', t => stepIds.includes(t.stepId)).forEach(t => DB.delete('testRecords', t.id));
    }
    _WO_DEP_TABLES.forEach(([table]) => {
      DB.filter(table, r => r.workOrderId === id).forEach(r => DB.delete(table, r.id));
    });
  }

  function _isLocked(wo) { return ['APPROVED', 'CLOSED'].includes(wo.status); }

  // Statuses in which the server still lets a controlled record go. Others must be kept.
  const _DELETABLE = {
    permitsToWork: ['DRAFT'], chargingClearances: ['DRAFT', 'PENDING'], workCertificates: ['DRAFT'],
    handoverReports: ['DRAFT'], riskAssessments: ['DRAFT'], documents: ['DRAFT', 'UNDER_REVIEW', 'OBSOLETE'],
    deviations: ['OPEN', 'PENDING_APPROVAL', 'REJECTED'],
  };

  /* Why this work order and everything linked to it cannot be deleted, or ''. */
  function _deleteBlocker(id) {
    const wo = WorkOrders.find(id);
    if (!wo) return '';
    if (_isLocked(wo)) return `${wo.workOrderCode} is approved and must be kept`;
    const stepIds = DB.filter('commissioningSteps', s => s.workOrderId === id).map(s => s.id);
    const linked = _WO_DEP_TABLES.flatMap(([table]) => DB.filter(table, r => r.workOrderId === id).map(r => [table, r]))
      .concat(DB.filter('testRecords', t => stepIds.includes(t.stepId)).map(t => ['testRecords', t]));
    if (![wo, ...linked.map(([, r]) => r)].every(Auth.canDelete)) {
      return `${wo.workOrderCode} holds records of other people; only an administrator can delete it`;
    }
    const kept = linked.filter(([table, r]) => table === 'signatures'
      ? (r.signingChain || []).some(s => s.status === 'SIGNED')
      : _DELETABLE[table] && r.status && !_DELETABLE[table].includes(r.status)).length;
    return kept ? `${wo.workOrderCode} has ${kept} approved, issued or signed record${kept > 1 ? 's' : ''} that must be kept` : '';
  }

  function _depSummary(parts) {
    return parts.map(p => `${p.count} ${p.label}${p.count > 1 ? 's' : ''}`).join(', ');
  }

  /* ════════════════════════════════════════════════════════════════════
     renderAll — Work Order list page
  ════════════════════════════════════════════════════════════════════ */
  function renderAll() {
    _selected.clear();
    setBreadcrumb([{ label: 'Work Orders' }]);
    const canCreate = Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER']);

    const allWOs   = WorkOrders.all();
    const total    = allWOs.length;
    const inProg   = allWOs.filter(w => w.status === 'IN_PROGRESS').length;
    const pendAppr = allWOs.filter(w => w.status === 'PENDING_APPROVAL').length;
    const closed   = allWOs.filter(w => w.status === 'CLOSED').length;

    const inProgPct   = total ? Math.round((inProg   / total) * 100) : 0;
    const pendApprPct = total ? Math.round((pendAppr / total) * 100) : 0;
    const closedPct   = total ? Math.round((closed   / total) * 100) : 0;

    renderMain(`
      <!-- ── Page Header ─────────────────────────────────────────── -->
      <div class="page-header">
        <div>
          <div class="page-title">
            Work Orders
            <span class="badge badge-gray csp-style-8e3dea0b19">${total}</span>
          </div>
          <div class="page-sub">All commissioning &amp; field service work orders</div>
        </div>
        <div class="page-actions">
          ${canCreate ? `
            <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewWorkOrders.openCreate()`}">
              ${iconPlus()} New Work Order
            </button>` : ''}
        </div>
      </div>

      <!-- ── Stat Cards ───────────────────────────────────────────── -->
      <div class="csp-style-e8d4b62ed0">

        <div class="stat-card csp-style-2edfa80b13">
          <div>
            <div class="csp-style-3c2ffbe595">Total</div>
            <div class="csp-style-eb364c579e">${total}</div>
            <div class="csp-style-151c71f623">work orders</div>
          </div>
          ${donutSvg(100, 'var(--gray-300)')}
        </div>

        <div class="stat-card csp-style-2edfa80b13">
          <div>
            <div class="csp-style-98ba771f93">In Progress</div>
            <div class="csp-style-eb364c579e">${inProg}</div>
            <div class="csp-style-151c71f623">${inProgPct}% of total</div>
          </div>
          ${donutSvg(inProgPct, 'var(--blue-500,#3b82f6)')}
        </div>

        <div class="stat-card csp-style-2edfa80b13">
          <div>
            <div class="csp-style-fdb97618e3">Pending Approval</div>
            <div class="csp-style-eb364c579e">${pendAppr}</div>
            <div class="csp-style-151c71f623">${pendApprPct}% of total</div>
          </div>
          ${donutSvg(pendApprPct, 'var(--orange-400,#fb923c)')}
        </div>

        <div class="stat-card csp-style-2edfa80b13">
          <div>
            <div class="csp-style-f08063afef">Closed</div>
            <div class="csp-style-eb364c579e">${closed}</div>
            <div class="csp-style-151c71f623">${closedPct}% of total</div>
          </div>
          ${donutSvg(closedPct, 'var(--green-400,#4ade80)')}
        </div>

      </div>

      <!-- ── Filter Bar ────────────────────────────────────────────── -->
      <div class="filter-bar">
        <input class="csp-style-5bd1668a24" type="search" id="wo-search"
          placeholder="Search WO code or transformer tag…"
          data-csp-oninput="${sealDelegatedAction`ViewWorkOrders.applyFilter(true)`}"
         >
        <select id="wo-status" data-csp-onchange="${sealDelegatedAction`ViewWorkOrders.applyFilter(true)`}">
          <option value="">All Statuses</option>
          ${WO_STATUSES.map(s => `<option value="${s}">${s.replace(/_/g,' ')}</option>`).join('')}
        </select>
        <select id="wo-type" data-csp-onchange="${sealDelegatedAction`ViewWorkOrders.applyFilter(true)`}">
          <option value="">All Types</option>
          ${WO_TYPES.map(t => `<option value="${t}">${typeLabel(t)}</option>`).join('')}
        </select>
        <span class="ml-auto csp-style-83661f3539">Sort by column header</span>
      </div>

      <!-- ── Bulk action bar (hidden until rows selected) ──────────── -->
      <div id="wo-bulk-bar" class="bulk-bar csp-style-6b99de8b69">
        <span class="bulk-count" id="wo-bulk-count">0</span> selected
        <button class="btn btn-danger btn-sm" data-csp-onclick="${sealDelegatedAction`ViewWorkOrders.bulkDelete()`}">Delete Selected</button>
        <button class="btn btn-ghost btn-sm" data-csp-onclick="${sealDelegatedAction`ViewWorkOrders.clearSelection()`}">Clear</button>
      </div>

      <!-- ── Table ─────────────────────────────────────────────────── -->
      <div class="card csp-style-b9e7e46305">
        <div class="table-wrap csp-style-1169661891">
          <table>
            <thead>
              <tr>
                <th class="csp-style-3872989743"><input type="checkbox" class="row-check" id="wo-check-all" data-csp-onchange="${sealDelegatedAction`ViewWorkOrders.toggleAll(this.checked)`}" title="Select all"></th>
                ${SortTable.th('workorders','workOrderCode','WO Code')}
                ${SortTable.th('workorders','type','Type')}
                ${SortTable.th('workorders','status','Status')}
                <th>Transformer</th>
                <th>Project</th>
                <th>Assigned To</th>
                ${SortTable.th('workorders','scheduledDate','Scheduled')}
                <th>Progress</th>
                <th class="csp-style-db4cf10b18">Actions</th>
              </tr>
            </thead>
            <tbody id="wo-tbody"></tbody>
          </table>
        </div>
        <div id="wo-pagination"></div>
      </div>
    `);

    const _fs = document.getElementById('wo-search');
    const _fst = document.getElementById('wo-status');
    const _ftp = document.getElementById('wo-type');
    if (_fs)  _fs.value  = _filters.q;
    if (_fst) _fst.value = _filters.st;
    if (_ftp) _ftp.value = _filters.tp;
    applyFilter();
  }

  function applyFilter(resetPage = false) {
    if (resetPage) Paginator.resetPage('workorders');
    const q  = (document.getElementById('wo-search')?.value || '').toLowerCase().trim();
    const st = document.getElementById('wo-status')?.value || '';
    const tp = document.getElementById('wo-type')?.value || '';
    _filters = { q: document.getElementById('wo-search')?.value || '', st, tp };

    let list = WorkOrders.all();
    if (q)  list = list.filter(w => {
      const t = Transformers.find(w.transformerId);
      return w.workOrderCode.toLowerCase().includes(q) ||
             (t && t.tagNumber.toLowerCase().includes(q));
    });
    if (st) list = list.filter(w => w.status === st);
    if (tp) list = list.filter(w => w.type === tp);

    list = SortTable.sort(list, 'workorders', 'createdAt');
    const page = Paginator.paginate(list, 'workorders', 25);
    const visibleIds = new Set(page.items.map(w => w.id));
    [..._selected].forEach(sid => { if (!visibleIds.has(sid)) _selected.delete(sid); });
    renderTable(page.items, list.length);
    const pgEl = document.getElementById('wo-pagination');
    if (pgEl) pgEl.innerHTML = Paginator.renderBar(page, 'workorders');
    updateBulkBar();
    const chkAll = document.getElementById('wo-check-all');
    if (chkAll) chkAll.checked = page.items.length > 0 && page.items.every(w => _selected.has(w.id));
  }

  function toggleAll(checked) {
    document.querySelectorAll('.wo-row-check').forEach(cb => {
      cb.checked = checked;
      checked ? _selected.add(cb.dataset.id) : _selected.delete(cb.dataset.id);
    });
    updateBulkBar();
  }

  function toggleRow(id, checked) {
    checked ? _selected.add(id) : _selected.delete(id);
    updateBulkBar();
    const allCbs = document.querySelectorAll('.wo-row-check');
    const allChecked = [...allCbs].every(c => c.checked);
    const chkAll = document.getElementById('wo-check-all');
    if (chkAll) chkAll.checked = allChecked;
  }

  function updateBulkBar() {
    const bar   = document.getElementById('wo-bulk-bar');
    const count = document.getElementById('wo-bulk-count');
    if (!bar) return;
    bar.style.display = _selected.size > 0 ? 'flex' : 'none';
    if (count) count.textContent = _selected.size;
  }

  function clearSelection() {
    _selected.clear();
    document.querySelectorAll('.wo-row-check, #wo-check-all').forEach(cb => { cb.checked = false; });
    updateBulkBar();
  }

  function bulkDelete() {
    if (_selected.size === 0) return;
    const canDelete = Auth.can(['ADMIN', 'SERVICE_MANAGER']);
    if (!canDelete) { toast('Insufficient permissions', 'error'); return; }

    const ids = [..._selected];
    const blocked = ids.map(_deleteBlocker).find(Boolean);
    if (blocked) { toast(blocked, 'error'); return; }
    let depTotal = 0, nonDraft = 0;
    const depCounts = {};
    ids.forEach(id => {
      const wo = WorkOrders.find(id);
      if (wo && wo.status !== 'DRAFT') nonDraft++;
      const deps = _woDependents(id);
      depTotal += deps.total;
      deps.parts.forEach(p => { depCounts[p.label] = (depCounts[p.label] || 0) + p.count; });
    });
    const depSummary = Object.entries(depCounts).map(([label, count]) => `${count} ${label}${count > 1 ? 's' : ''}`).join(', ');
    const warn = [
      nonDraft ? `${nonDraft} of the selected work order${nonDraft > 1 ? 's are' : ' is'} not in DRAFT status.` : '',
      depTotal ? `This will also permanently delete ${depTotal} linked record${depTotal > 1 ? 's' : ''} (${depSummary}).` : '',
    ].filter(Boolean).join(' ');

    Modal.open('Delete Work Orders', `
      <p>Delete <strong>${_selected.size}</strong> selected work order${_selected.size > 1 ? 's' : ''}? ${warn} This cannot be undone.</p>
      <div class="form-actions">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-danger" data-csp-onclick="${sealDelegatedAction`ViewWorkOrders._doBulkDelete()`}">Delete</button>
      </div>
    `, 'sm');
  }

  function _doBulkDelete() {
    const actor = Auth.currentUser();
    _selected.forEach(id => {
      _woDeleteCascade(id);
      WorkOrders.delete(id, actor?.id);
    });
    _selected.clear();
    Modal.close();
    toast(`Deleted work orders`, 'success');
    renderAll();
  }

  function renderTable(list, totalFiltered) {
    const tbody = document.getElementById('wo-tbody');
    if (!tbody) return;

    const canDelete = Auth.can(['ADMIN', 'SERVICE_MANAGER']);

    if (list.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="10">
            <div class="empty-state empty-state-lg">
              ${emptyStateSvg()}
              <p class="csp-style-40d000a84b">No work orders found</p>
              <p class="csp-style-95e7dd209e">Try adjusting your filters or create a new work order</p>
            </div>
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = list.map(wo => {
      const t    = Transformers.find(wo.transformerId);
      const proj = Projects.find(wo.projectId || (t && t.projectId));
      const asgn = Users.find(wo.assignedToId);
      const steps = CommissioningSteps.byWorkOrder(wo.id);
      const done  = steps.filter(s => s.status === 'PASSED').length;
      const pct   = steps.length ? Math.round((done / steps.length) * 100) : 0;
      const progColor = pct >= 80 ? 'var(--green-500,#22c55e)' : pct >= 40 ? 'var(--orange-500,#f97316)' : 'var(--red-500,#ef4444)';
      const isSelected = _selected.has(wo.id);
      const isOverdue  = wo.dueDate && new Date(wo.dueDate) < new Date() && !['CLOSED','APPROVED'].includes(wo.status);

      return `
        <tr data-csp-style="cursor:pointer${isOverdue ? ';background:var(--red-50)' : ''}" data-csp-onclick="${sealDelegatedAction`Router.navigate('/workorders/${wo.id}')`}">
          <td data-csp-onclick="${sealDelegatedAction`event.stopPropagation()`}">
            <input type="checkbox" class="row-check wo-row-check" data-id="${wo.id}"
              ${isSelected ? 'checked' : ''}
              data-csp-onchange="${sealDelegatedAction`ViewWorkOrders.toggleRow('${wo.id}', this.checked)`}">
          </td>
          <td>
            <span class="font-medium csp-style-66fca6d96a">${wo.workOrderCode}</span>
            ${isOverdue ? `<span class="badge badge-red csp-style-3fd13ab8c3">Overdue</span>` : ''}
          </td>
          <td>
            <span class="badge badge-purple csp-style-652db75ef3">${typeLabel(wo.type)}</span>
          </td>
          <td>${badge(wo.status)}</td>
          <td class="text-sm">${t ? `<span class="font-medium">${t.tagNumber}</span>` : '<span class="text-gray-400">—</span>'}</td>
          <td class="text-sm">${proj ? proj.projectCode : '<span class="text-gray-400">—</span>'}</td>
          <td class="text-sm">${asgn ? asgn.fullName : '<span class="text-gray-400">Unassigned</span>'}</td>
          <td class="text-sm">${fmtDate(wo.scheduledDate)}</td>
          <td class="csp-style-651945a073">
            ${steps.length > 0 ? `
              <div class="csp-style-615b9ada2b">
                <div class="progress-bar-wrap csp-style-a5aa2d338f">
                  <div class="progress-bar" data-csp-style="width:${pct}%;background:${progColor}"></div>
                </div>
                <span class="csp-style-a1e74735fe">${done}/${steps.length}</span>
              </div>` : `<span class="text-xs text-gray-400">No steps</span>`}
          </td>
          <td data-csp-onclick="${sealDelegatedAction`event.stopPropagation()`}">
            <div class="table-action-cell">
              <button class="btn btn-secondary btn-sm" data-csp-onclick="${sealDelegatedAction`Router.navigate('/workorders/${wo.id}')`}">
                ${iconEye()} View
              </button>
              ${canDelete && !_isLocked(wo) && Auth.canDelete(wo) ? `
                <button class="btn btn-ghost btn-icon btn-sm" title="Delete"
                  data-csp-onclick="${sealDelegatedAction`ViewWorkOrders.confirmDelete('${wo.id}')`}">
                  ${iconTrash()}
                </button>` : ''}
            </div>
          </td>
        </tr>`;
    }).join('');
  }

  /* ════════════════════════════════════════════════════════════════════
     renderDetail — Work Order detail page
  ════════════════════════════════════════════════════════════════════ */
  function renderDetail(id) {
    const wo = WorkOrders.find(id);
    if (!wo) {
      toast('Work order not found', 'error');
      Router.navigate('/workorders');
      return;
    }

    const t     = Transformers.find(wo.transformerId);
    const proj  = Projects.find(wo.projectId || (t && t.projectId));
    const asgn  = Users.find(wo.assignedToId);
    const steps = CommissioningSteps.byWorkOrder(id).sort((a, b) => a.sequence - b.sequence);
    const done  = steps.filter(s => s.status === 'PASSED').length;
    const pct   = steps.length ? Math.round((done / steps.length) * 100) : 0;

    const canCreate     = Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER']);
    const nextStatuses  = (TRANSITIONS[wo.status] || []).filter(ns => _canMove(ns, wo));

    setBreadcrumb([
      { label: 'Work Orders', href: '/workorders' },
      { label: wo.workOrderCode },
    ]);

    renderMain(`
      <!-- ── Page Header ──────────────────────────────────────────── -->
      <div class="page-header">
        <div>
          <div class="page-title csp-style-708bb7474d">
            ${wo.workOrderCode}
            ${badge(wo.status)}
          </div>
          <div class="page-sub">
            <span class="badge badge-purple csp-style-b6d4d18005">${typeLabel(wo.type)}</span>
            ${t ? `<span class="csp-style-10664d47b1">${t.tagNumber}</span>` : ''}
            ${proj ? `<span class="csp-style-eee182bf80"> · </span><span>${proj.projectCode}</span>` : ''}
          </div>
        </div>
        <div class="page-actions">
          ${nextStatuses.length ? nextStatuses.map(ns => {
            const meta = TRANSITION_META[ns] || { label: ns, icon: '→', cls: 'btn-secondary' };
            return `<button class="btn ${meta.cls} btn-sm"
              data-csp-onclick="${sealDelegatedAction`ViewWorkOrders.transition('${id}','${ns}')`}">
              ${meta.icon} ${meta.label}
            </button>`;
          }).join('') : ''}
          <button class="btn btn-secondary btn-sm" data-csp-onclick="${sealDelegatedAction`Router.navigate('/workorders')`}">
            ← Back
          </button>
        </div>
      </div>

      <!-- ── FSM Status Timeline ───────────────────────────────────── -->
      <div class="card csp-style-3ffdc92604">
        <div class="card-body csp-style-3ef52b7a92">
          <div class="csp-style-f560a568a0">
            ${WO_STATUSES.map((s, i) => {
              const currentIdx = WO_STATUSES.indexOf(wo.status);
              const isDone    = i < currentIdx;
              const isCurrent = i === currentIdx;
              const dotBg     = isDone ? 'var(--green-500,#22c55e)' : isCurrent ? 'var(--brand-600)' : 'var(--gray-200)';
              const dotColor  = (isDone || isCurrent) ? '#fff' : 'var(--gray-400)';
              const lineColor = isDone ? 'var(--green-400,#4ade80)' : 'var(--gray-200)';
              return `
                ${i > 0 ? `<div data-csp-style="flex:1;height:2px;background:${lineColor};min-width:12px;margin:0 2px"></div>` : ''}
                <div class="csp-style-2bef50622f">
                  <div data-csp-style="width:28px;height:28px;border-radius:50%;background:${dotBg};color:${dotColor};
                    display:flex;align-items:center;justify-content:center;font-size:.7rem;font-weight:700;
                    flex-shrink:0;border:2px solid ${isCurrent ? 'var(--brand-600)' : 'transparent'}">
                    ${isDone ? '✓' : i + 1}
                  </div>
                  <span data-csp-style="font-size:.6rem;font-weight:${isCurrent ? '700' : '500'};
                    color:${isCurrent ? 'var(--brand-600)' : isDone ? 'var(--green-600,#16a34a)' : 'var(--gray-400)'};
                    text-align:center;white-space:nowrap;letter-spacing:.02em">
                    ${s.replace(/_/g, ' ')}
                  </span>
                </div>`;
            }).join('')}
          </div>
        </div>
      </div>

      <!-- ── Main content grid: detail + progress ─────────────────── -->
      <div class="csp-style-f11458bc4c">

        <!-- Detail card -->
        <div class="card">
          <div class="card-header">
            <h3>Work Order Details</h3>
            ${canCreate && !_isLocked(wo) ? `<button class="btn btn-ghost btn-sm" data-csp-onclick="${sealDelegatedAction`ViewWorkOrders.openEdit('${id}')`}">${iconEdit()} Edit</button>` : ''}
          </div>
          <div class="card-body">
            <div class="info-grid csp-style-155a4936a1">
              <div class="info-item">
                <div class="info-label">Type</div>
                <div class="info-value">${typeLabel(wo.type)}</div>
              </div>
              <div class="info-item">
                <div class="info-label">Assigned Engineer</div>
                <div class="info-value">${asgn ? asgn.fullName : '<span class="text-gray-400">Unassigned</span>'}</div>
              </div>
              <div class="info-item">
                <div class="info-label">Transformer</div>
                <div class="info-value">
                  ${t ? `<a class="csp-style-66fca6d96a" href="#/projects/${t.projectId}/transformers/${t.id}">${t.tagNumber}</a>` : '—'}
                </div>
              </div>
              <div class="info-item">
                <div class="info-label">Project</div>
                <div class="info-value">
                  ${proj ? `<a class="csp-style-66fca6d96a" href="#/projects/${proj.id}">${proj.projectCode}</a>` : '—'}
                </div>
              </div>
              <div class="info-item">
                <div class="info-label">Scheduled Date</div>
                <div class="info-value">${fmtDate(wo.scheduledDate)}</div>
              </div>
              <div class="info-item">
                <div class="info-label">Completed Date</div>
                <div class="info-value">${wo.completedDate ? fmtDate(wo.completedDate) : '<span class="text-gray-400">—</span>'}</div>
              </div>
              <div class="info-item">
                <div class="info-label">SAP Order ID</div>
                <div class="info-value">${wo.sapOrderId || '<span class="text-gray-400">—</span>'}</div>
              </div>
              <div class="info-item">
                <div class="info-label">Created</div>
                <div class="info-value">${fmtDateTime ? fmtDateTime(wo.createdAt) : fmtDate(wo.createdAt)}</div>
              </div>
              <div class="info-item">
                <div class="info-label">Last Updated</div>
                <div class="info-value">${fmtDateTime ? fmtDateTime(wo.updatedAt) : fmtDate(wo.updatedAt)}</div>
              </div>
            </div>
            ${wo.notes ? `
              <div class="alert alert-info csp-style-2239d6d55d">
                <strong>Notes:</strong> ${esc(wo.notes)}
              </div>` : ''}
          </div>
        </div>

        <!-- Right sidebar -->
        <div class="csp-style-2c54f9d868">

          <!-- Progress ring card -->
          <div class="card">
            <div class="card-header"><h3>Progress</h3></div>
            <div class="card-body csp-style-913ecf89f0">
              <div class="csp-style-6d826bcbf7">
                ${progressRing(pct)}
              </div>
              <div class="csp-style-c2871a57c9">
                <div class="csp-style-025fa4bf82">${done} of ${steps.length} steps</div>
                <div class="csp-style-c520067ed4">passed</div>
              </div>
              ${steps.length > 0 ? `
                <div class="progress-bar-wrap csp-style-0b157f82a6">
                  <div class="progress-bar" data-csp-style="width:${pct}%;background:${pct >= 80 ? 'var(--green-500,#22c55e)' : pct >= 40 ? 'var(--orange-500,#f97316)' : 'var(--red-500,#ef4444)'}"></div>
                </div>` : ''}
            </div>
          </div>

          <!-- Quick actions card -->
          <div class="card">
            <div class="card-header"><h3>Quick Actions</h3></div>
            <div class="card-body csp-style-01e04aaf68">
              <div class="csp-style-b4cba92e26">
                <button class="btn btn-secondary btn-sm csp-style-db6bdfa12d"
                  data-csp-onclick="${sealDelegatedAction`Router.navigate('/ptw/${id}')`}">
                  <span class="csp-style-f15bdb61bd">🛡</span>
                  <span class="csp-style-652db75ef3">PTW</span>
                </button>
                <button class="btn btn-secondary btn-sm csp-style-db6bdfa12d"
                  data-csp-onclick="${sealDelegatedAction`Router.navigate('/signatures/${id}')`}">
                  <span class="csp-style-f15bdb61bd">✍</span>
                  <span class="csp-style-652db75ef3">Signatures</span>
                </button>
                <button class="btn btn-secondary btn-sm csp-style-db6bdfa12d"
                  data-csp-onclick="${sealDelegatedAction`Router.navigate('/dga/${wo.transformerId}')`}">
                  <span class="csp-style-f15bdb61bd">🔬</span>
                  <span class="csp-style-652db75ef3">DGA</span>
                </button>
                <button class="btn btn-secondary btn-sm csp-style-db6bdfa12d"
                  data-csp-onclick="${sealDelegatedAction`Router.navigate('/defects/${id}')`}">
                  <span class="csp-style-f15bdb61bd">⚠</span>
                  <span class="csp-style-652db75ef3">Defects</span>
                </button>
                <button class="btn btn-secondary btn-sm csp-style-db6bdfa12d"
                  data-csp-onclick="${sealDelegatedAction`Router.navigate('/punchlist/${id}')`}">
                  <span class="csp-style-f15bdb61bd">✅</span>
                  <span class="csp-style-652db75ef3">Punch List</span>
                </button>
                <button class="btn btn-secondary btn-sm csp-style-db6bdfa12d"
                  data-csp-onclick="${sealDelegatedAction`Router.navigate('/riskassessment/${id}')`}">
                  <span class="csp-style-f15bdb61bd">⚡</span>
                  <span class="csp-style-652db75ef3">Risk Assess.</span>
                </button>
                <button class="btn btn-secondary btn-sm csp-style-db6bdfa12d"
                  data-csp-onclick="${sealDelegatedAction`Router.navigate('/workcertificate/${id}')`}">
                  <span class="csp-style-f15bdb61bd">📋</span>
                  <span class="csp-style-652db75ef3">Work Cert.</span>
                </button>
                <button class="btn btn-secondary btn-sm csp-style-db6bdfa12d"
                  data-csp-onclick="${sealDelegatedAction`Router.navigate('/deviations/${id}')`}">
                  <span class="csp-style-f15bdb61bd">📊</span>
                  <span class="csp-style-652db75ef3">Deviations</span>
                </button>
                <button class="btn btn-secondary btn-sm csp-style-db6bdfa12d"
                  data-csp-onclick="${sealDelegatedAction`Router.navigate('/relaytest/${id}')`}">
                  <span class="csp-style-f15bdb61bd">⚙</span>
                  <span class="csp-style-652db75ef3">Relay Test</span>
                </button>
                <button class="btn btn-secondary btn-sm csp-style-db6bdfa12d"
                  data-csp-onclick="${sealDelegatedAction`Router.navigate('/loto/${wo.projectId || ''}')`}">
                  <span class="csp-style-f15bdb61bd">🔒</span>
                  <span class="csp-style-652db75ef3">LOTO</span>
                </button>
              </div>
            </div>
          </div>

        </div>
      </div>

      <!-- ── Tab bar ───────────────────────────────────────────────── -->
      <div class="card csp-style-22a267439b">
        <div class="csp-style-c9dd704987">
          ${['steps','testrecords','ptw','signatures'].map((tab, i) => {
            const stepsDone  = steps.filter(s => s.status === 'PASSED').length;
            const labels = {
              steps:       `Steps <span class="tab-count">${steps.length}</span>`,
              testrecords: 'Test Records',
              ptw:         'PTW',
              signatures:  'Signatures',
            };
            return `<button id="wo-tab-${tab}"
              class="btn btn-ghost"
              data-csp-style="border-radius:0;border-bottom:2px solid ${i === 0 ? 'var(--brand-600)' : 'transparent'};
                font-weight:${i === 0 ? '600' : '400'};color:${i === 0 ? 'var(--brand-600)' : 'var(--gray-500)'};
                padding:.75rem 1.25rem"
              data-csp-onclick="${sealDelegatedAction`ViewWorkOrders._switchTab('${id}','${tab}')`}">
              ${labels[tab]}
            </button>`;
          }).join('')}
        </div>
        <div class="csp-style-41d7d7e25b" id="wo-tab-body">
          ${renderStepsTab(steps, wo, canCreate)}
        </div>
      </div>
    `);
  }

  function _switchTab(woId, tab) {
    // Update tab button styles
    ['steps', 'testrecords', 'ptw', 'signatures'].forEach(t => {
      const btn = document.getElementById(`wo-tab-${t}`);
      if (!btn) return;
      if (t === tab) {
        btn.style.borderBottomColor = 'var(--brand-600)';
        btn.style.fontWeight = '600';
        btn.style.color = 'var(--brand-600)';
      } else {
        btn.style.borderBottomColor = 'transparent';
        btn.style.fontWeight = '400';
        btn.style.color = 'var(--gray-500)';
      }
    });

    const body = document.getElementById('wo-tab-body');
    if (!body) return;

    const wo    = WorkOrders.find(woId);
    const steps = CommissioningSteps.byWorkOrder(woId).sort((a, b) => a.sequence - b.sequence);
    const canCreate = Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER']);

    if (tab === 'steps') {
      body.innerHTML = renderStepsTab(steps, wo, canCreate);
    } else if (tab === 'testrecords') {
      body.innerHTML = renderTestRecordsTab(woId, steps);
    } else if (tab === 'ptw') {
      body.innerHTML = renderPtwTab(woId);
    } else if (tab === 'signatures') {
      body.innerHTML = renderSignaturesTab(woId);
    }
  }

  /* ── Tab content renderers ──────────────────────────────────────── */

  function renderStepsTab(steps, wo, canCreate) {
    if (steps.length === 0) {
      return `
        <div class="empty-state empty-state-lg">
          ${emptyStateSvg()}
          <p class="csp-style-40d000a84b">No commissioning steps defined</p>
          ${canCreate ? `
            <p class="csp-style-95e7dd209e">Add steps to track work progress</p>
            <button class="btn btn-primary csp-style-2239d6d55d"
              data-csp-onclick="${sealDelegatedAction`ViewCommissioning.openAddStep('${wo.id}')`}">
              ${iconPlus()} Add First Step
            </button>` : ''}
        </div>`;
    }

    return `
      <div class="csp-style-01e04aaf68">
        ${canCreate ? `
          <div class="csp-style-731d0d4818">
            <button class="btn btn-primary btn-sm" data-csp-onclick="${sealDelegatedAction`ViewCommissioning.openAddStep('${wo.id}')`}">
              ${iconPlus()} Add Step
            </button>
          </div>` : ''}
        <div class="timeline">
          ${steps.map(s => renderStepRow(s, wo)).join('')}
        </div>
      </div>`;
  }

  function renderStepRow(s, wo) {
    const asgn = s.assignedToId ? Users.find(s.assignedToId) : null;
    const canUpdate = Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER', 'QA_INSPECTOR']);

    const _dotCls = s.status === 'PASSED'   ? 'done'
      : s.status === 'FAILED'      ? 'danger'
      : s.status === 'IN_PROGRESS' ? 'active'
      : s.status === 'WAIVED'      ? 'warning'
      : '';

    return `
      <div class="timeline-item">
        <div class="timeline-left">
          <div class="timeline-dot ${_dotCls}">
            ${s.status === 'PASSED' ? '✓' : s.sequence}
          </div>
          <div class="timeline-line"></div>
        </div>
        <div class="timeline-content csp-style-22885544cb">
          <div class="timeline-header">
            <span class="timeline-action">${s.stepCode || `Step ${s.sequence}`}</span>
            <span class="timeline-actor">${esc(s.title)}</span>
            ${!s.isMandatory ? `<span class="badge badge-gray csp-style-7171988908">Optional</span>` : ''}
          </div>
          <div class="csp-style-dde3873e23">
            ${badge(s.status)}
            ${asgn ? `<span class="csp-style-bc4e39aebc">${esc(asgn.fullName)}</span>` : ''}
            ${s.standardRef ? `<span class="csp-style-bc4e39aebc">Std: ${s.standardRef}</span>` : ''}
            ${s.scheduledDate ? `<span class="csp-style-bc4e39aebc">${fmtDate(s.scheduledDate)}</span>` : ''}
          </div>
          <div class="table-action-cell csp-style-f08cdb86d1">
            <button class="btn btn-secondary btn-sm"
              data-csp-onclick="${sealDelegatedAction`Router.navigate('/workorders/${wo.id}/steps/${s.id}')`}">
              ${iconEye()} Detail
            </button>
            ${canUpdate ? `
              <button class="btn btn-ghost btn-icon btn-sm" title="Update status"
                data-csp-onclick="${sealDelegatedAction`ViewCommissioning.openStatusUpdate('${s.id}','${wo.id}')`}">
                ${iconEdit()}
              </button>` : ''}
          </div>
        </div>
      </div>`;
  }

  function renderTestRecordsTab(woId, steps) {
    // Gather test records across all steps of this WO
    const allRecords = [];
    steps.forEach(s => {
      if (typeof TestRecords !== 'undefined' && TestRecords.byStep) {
        TestRecords.byStep(s.id).forEach(r => allRecords.push({ ...r, _stepTitle: s.title, _stepCode: s.stepCode }));
      }
    });

    if (allRecords.length === 0) {
      return `
        <div class="empty-state csp-style-37509c1fb4">
          <p class="csp-style-d6ec6368e7">No test records yet</p>
          <p class="csp-style-95e7dd209e">Test records are created from within each commissioning step</p>
        </div>`;
    }

    return `
      <div class="table-wrap csp-style-1169661891">
        <table>
          <thead>
            <tr><th>Step</th><th>Test Type</th><th>Result</th><th>Measured</th><th>Limit</th><th>Date</th></tr>
          </thead>
          <tbody>
            ${allRecords.map(r => `
              <tr>
                <td class="text-sm">${r._stepCode || ''} ${r._stepTitle || ''}</td>
                <td class="text-sm">${r.testType || '—'}</td>
                <td>${badge(r.resultStatus || 'PENDING')}</td>
                <td class="text-sm">${r.measuredValue != null ? r.measuredValue + (r.unit ? ' ' + r.unit : '') : '—'}</td>
                <td class="text-sm">${r.standardLimit != null ? r.standardLimit + (r.unit ? ' ' + r.unit : '') : '—'}</td>
                <td class="text-sm">${fmtDate(r.conductedAt || r.createdAt)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function renderPtwTab(woId) {
    const records = PermitsToWork.byWorkOrder(woId);
    if (records.length === 0) {
      return `
        <div class="empty-state csp-style-37509c1fb4">
          <p class="csp-style-d6ec6368e7">No Permit to Work records</p>
          <p class="csp-style-95e7dd209e">PTW records ensure safe work authorization</p>
          <button class="btn btn-primary csp-style-2239d6d55d"
            data-csp-onclick="${sealDelegatedAction`Router.navigate('/ptw/${woId}')`}">
            Open PTW Module
          </button>
        </div>`;
    }
    return `
      <div class="table-wrap csp-style-1169661891">
        <table>
          <thead><tr><th>PTW #</th><th>Type</th><th>Status</th><th>Valid From</th><th>Valid To</th><th>Actions</th></tr></thead>
          <tbody>
            ${records.map(r => `
              <tr>
                <td class="font-medium text-sm">${r.permitNumber || r.id}</td>
                <td class="text-sm">${r.permitType || '—'}</td>
                <td>${badge(r.status)}</td>
                <td class="text-sm">${fmtDate(r.validFrom)}</td>
                <td class="text-sm">${fmtDate(r.validTo)}</td>
                <td>
                  <div class="table-action-cell">
                    <button class="btn btn-secondary btn-sm" data-csp-onclick="${sealDelegatedAction`Router.navigate('/ptw/${woId}')`}">
                      ${iconEye()} View
                    </button>
                  </div>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function renderSignaturesTab(woId) {
    const chain = (DB.filter('signatures', s => s.workOrderId === woId)[0] || {}).signingChain || [];
    const records = chain.filter(step => step.status === 'SIGNED');
    if (records.length === 0) {
      return `
        <div class="empty-state csp-style-37509c1fb4">
          <p class="csp-style-d6ec6368e7">No signatures collected</p>
          <p class="csp-style-95e7dd209e">Signatures confirm sign-off at each milestone</p>
          <button class="btn btn-primary csp-style-2239d6d55d"
            data-csp-onclick="${sealDelegatedAction`Router.navigate('/signatures/${woId}')`}">
            Open Signatures Module
          </button>
        </div>`;
    }
    return `
      <div class="table-wrap csp-style-1169661891">
        <table>
          <thead><tr><th>Role</th><th>Signed By</th><th>Method</th><th>Date</th><th>Status</th></tr></thead>
          <tbody>
            ${records.map(r => {
              const signer = Users.find(r.signedById);
              return `
                <tr>
                  <td class="text-sm">${r.label || r.role || '—'}</td>
                  <td class="text-sm font-medium">${signer ? signer.fullName : '—'}</td>
                  <td class="text-sm">${r.method || '—'}</td>
                  <td class="text-sm">${fmtDate(r.signedAt)}</td>
                  <td>${badge(r.status || 'SIGNED')}</td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
  }

  /* ════════════════════════════════════════════════════════════════════
     FSM Transition
  ════════════════════════════════════════════════════════════════════ */
  function transition(id, newStatus) {
    const wo = WorkOrders.find(id);
    if (!wo) { toast('Work order not found', 'error'); return; }

    const allowed = TRANSITIONS[wo.status] || [];
    if (!allowed.includes(newStatus)) {
      toast(`Cannot transition from ${wo.status} to ${newStatus}`, 'error');
      return;
    }
    if (!_canMove(newStatus, wo)) { toast(newStatus === 'APPROVED' && Auth.created(wo) ? 'Someone other than the creator must approve this work order' : 'Permission denied', 'error'); return; }

    const u    = Auth.currentUser();
    const prev = { ...wo };
    const patch = { status: newStatus };

    if (newStatus === 'CLOSED') {
      patch.completedDate = new Date().toISOString();
    }
    if (newStatus === 'ASSIGNED' && !wo.assignedToId) {
      toast('Please assign an engineer before changing status', 'warning');
      return;
    }
    if (newStatus === 'PENDING_APPROVAL' && ['PRE_COMMISSIONING', 'COMMISSIONING'].includes(wo.type)) {
      const blockers = CommissioningSteps.byWorkOrder(id)
        .filter(s => s.isMandatory && s.status !== 'PASSED' && s.status !== 'WAIVED');
      if (blockers.length) {
        toast(`${blockers.length} mandatory step${blockers.length > 1 ? 's' : ''} not passed: ${blockers.map(s => s.stepCode).join(', ')}`, 'warning');
        return;
      }
    }

    DB.update('workOrders', id, patch);
    DB.audit(u.id, 'WorkOrder', id, `STATUS_TRANSITION_${wo.status}_TO_${newStatus}`, prev, { ...wo, ...patch });

    toast(`Work order moved to ${newStatus.replace(/_/g, ' ')}`, 'success');
    renderDetail(id);
  }

  /* ════════════════════════════════════════════════════════════════════
     Create / Edit Work Order modal
  ════════════════════════════════════════════════════════════════════ */
  function openCreate(preTransformerId, preProjectId) {
    const canCreate = Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER']);
    if (!canCreate) { toast('Permission denied', 'error'); return; }

    Modal.open('New Work Order', _buildForm(null, preTransformerId, preProjectId), 'lg');
    _bindFormEvents(null, preTransformerId, preProjectId);
  }

  function openEdit(id) {
    const wo = WorkOrders.find(id);
    if (!wo) { toast('Work order not found', 'error'); return; }

    const canEdit = Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER']);
    if (!canEdit) { toast('Permission denied', 'error'); return; }
    if (_isLocked(wo)) { toast('An approved work order cannot be changed', 'error'); return; }

    Modal.open('Edit Work Order', _buildForm(wo, wo.transformerId, wo.projectId), 'lg');
    // A colleague plans the work; what the work is stays with its creator.
    if (!Auth.canDelete(wo)) {
      ['workOrderCode', 'type', 'sapOrderId', 'workInstructions'].forEach(name => {
        document.querySelector(`#wo-form [name="${name}"]`).disabled = true;
      });
    }
    _bindFormEvents(wo, wo.transformerId, wo.projectId);
  }

  function _buildForm(wo, preTransformerId, preProjectId) {
    const v         = wo || {};
    const projects  = Projects.all().filter(p => p.status !== 'ARCHIVED');
    const engineers = Users.all().filter(u => ['MANUFACTURER_ENGINEER','QA_INSPECTOR','SERVICE_MANAGER','ADMIN'].includes(u.role));

    // Auto-generate a WO code if new
    let autoCode = v.workOrderCode || '';
    if (!autoCode) {
      const yr    = new Date().getFullYear();
      const prefix = `WO-${yr}-`;
      const nums   = WorkOrders.all()
        .map(w => String(w.workOrderCode || ''))
        .filter(c => c.startsWith(prefix))
        .map(c => parseInt(c.slice(prefix.length), 10))
        .filter(n => !isNaN(n));
      const count  = nums.length ? Math.max(...nums) + 1 : 1;
      autoCode     = `${prefix}${String(count).padStart(3, '0')}`;
    }

    // Transformers for pre-selected project
    const initProject = preProjectId || v.projectId || '';
    const transformers = initProject
      ? Transformers.all().filter(t => t.projectId === initProject)
      : (preTransformerId ? [Transformers.find(preTransformerId)].filter(Boolean) : []);

  return `
  <form id="wo-form" autocomplete="off">
    <div class="form-section-title">Work Order Details</div>
    <div class="form-row">
      <div class="form-group">
        <label for="workorders-workOrderCode-1">Work Order Code *</label>
        <input class="csp-style-72126da263" name="workOrderCode" required value="${autoCode}" placeholder="WO-2025-001" id="workorders-workOrderCode-1">
      </div>
      <div class="form-group">
        <label for="workorders-type-2">Type *</label>
        <select name="type" required id="workorders-type-2">
          ${WO_TYPES.map(t => `<option value="${t}" ${v.type === t ? 'selected' : ''}>${typeLabel(t)}</option>`).join('')}
        </select>
      </div>
    </div>

    <div class="form-row">
      <div class="form-group">
        <label for="wo-form-project">Project *</label>
        <select name="projectId" id="wo-form-project" required data-csp-onchange="${sealDelegatedAction`ViewWorkOrders._onProjectChange(this.value)`}"
          ${wo ? 'disabled' : ''}>
          <option value="">Select project…</option>
          ${projects.map(p => `<option value="${p.id}" ${initProject === p.id ? 'selected' : ''}>${p.projectCode} — ${esc(p.title)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label for="wo-form-transformer">Transformer *</label>
        <select name="transformerId" id="wo-form-transformer" required ${wo ? 'disabled' : ''}>
          <option value="">Select transformer…</option>
          ${transformers.map(t => `<option value="${t.id}" ${(preTransformerId || v.transformerId) === t.id ? 'selected' : ''}>${t.tagNumber} — ${t.serialNumber}</option>`).join('')}
        </select>
      </div>
    </div>

    <div class="form-section-title">Assignment &amp; Schedule</div>
    <div class="form-row">
      <div class="form-group">
        <label for="workorders-assignedToId-3">Assign To</label>
        <select name="assignedToId" id="workorders-assignedToId-3">
          <option value="">Select engineer…</option>
          ${unlistedPerson(v.assignedToId, engineers)}
          ${engineers.map(e => `<option value="${e.id}" ${v.assignedToId === e.id ? 'selected' : ''}>${esc(e.fullName)} (${roleLabel ? roleLabel(e.role) : e.role})</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label for="workorders-priority-4">Priority</label>
        <select name="priority" id="workorders-priority-4">
          <option value="MEDIUM" ${(v.priority||'MEDIUM')==='MEDIUM'?'selected':''}>Medium</option>
          <option value="LOW" ${v.priority==='LOW'?'selected':''}>Low</option>
          <option value="HIGH" ${v.priority==='HIGH'?'selected':''}>High</option>
          <option value="CRITICAL" ${v.priority==='CRITICAL'?'selected':''}>Critical</option>
        </select>
      </div>
    </div>
    <div class="form-row csp-style-cb7c5c70a2">
      <div class="form-group">
        <label for="workorders-plannedStartDate-5">Planned Start Date</label>
        <input name="plannedStartDate" type="date" value="${(v.plannedStartDate || '').slice(0, 10)}" id="workorders-plannedStartDate-5">
      </div>
      <div class="form-group">
        <label for="workorders-scheduledDate-6">Scheduled Date *</label>
        <input name="scheduledDate" type="date" required value="${(v.scheduledDate || '').slice(0, 10)}" id="workorders-scheduledDate-6">
      </div>
      <div class="form-group">
        <label for="workorders-dueDate-7">Due Date</label>
        <input name="dueDate" type="date" value="${(v.dueDate || '').slice(0, 10)}" id="workorders-dueDate-7">
      </div>
    </div>
    <div class="form-row">
      <div class="form-group">
        <label for="workorders-estimatedHours-8">Estimated Hours</label>
        <input name="estimatedHours" type="number" step="0.5" min="0" value="${v.estimatedHours || ''}" placeholder="e.g. 16" id="workorders-estimatedHours-8">
      </div>
      <div class="form-group">
        <label for="workorders-riskLevel-9">Risk Level</label>
        <select name="riskLevel" id="workorders-riskLevel-9">
          <option value="LOW" ${(v.riskLevel||'LOW')==='LOW'?'selected':''}>Low</option>
          <option value="MEDIUM" ${v.riskLevel==='MEDIUM'?'selected':''}>Medium</option>
          <option value="HIGH" ${v.riskLevel==='HIGH'?'selected':''}>High</option>
          <option value="VERY_HIGH" ${v.riskLevel==='VERY_HIGH'?'selected':''}>Very High</option>
        </select>
      </div>
    </div>
    <div class="form-row">
      <div class="form-group">
        <label for="workorders-standardDurationDays-10">Standard Duration (days)</label>
        <input name="standardDurationDays" type="number" step="0.5" min="0" value="${v.standardDurationDays || ''}"
               placeholder="Approx. standard time for this activity type" id="workorders-standardDurationDays-10">
      </div>
      <div class="form-group">
        <label for="workorders-varianceReason-11">Variance / Delay Reason</label>
        <input name="varianceReason" value="${v.varianceReason || ''}"
               placeholder="If actual time deviates from plan, record why" id="workorders-varianceReason-11">
      </div>
    </div>

    <div class="form-section-title">Reference &amp; Instructions</div>
    <div class="form-group">
      <label for="workorders-sapOrderId-12">SAP Order ID</label>
      <input class="csp-style-72126da263" name="sapOrderId" value="${v.sapOrderId || ''}" placeholder="SAPO-XXXXX" id="workorders-sapOrderId-12">
    </div>
    <div class="form-group">
      <label for="workorders-workInstructions-13">Work Instructions</label>
      <textarea name="workInstructions" rows="3" placeholder="Specific instructions, method statement reference, scope of work…" id="workorders-workInstructions-13">${v.workInstructions || ''}</textarea>
    </div>
    <div class="form-group">
      <label for="workorders-notes-14">Notes</label>
      <textarea name="notes" rows="2" placeholder="Additional notes…" id="workorders-notes-14">${esc(v.notes || '')}</textarea>
    </div>

    <div class="form-actions">
      <button type="button" class="btn btn-secondary" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
      <button type="submit" class="btn btn-primary">${wo ? 'Save Changes' : 'Create Work Order'}</button>
    </div>
  </form>`;
  }

  function _onProjectChange(projectId) {
    const sel = document.getElementById('wo-form-transformer');
    if (!sel) return;
    const transformers = projectId
      ? Transformers.all().filter(t => t.projectId === projectId)
      : [];
    sel.innerHTML = `<option value="">Select transformer…</option>` +
      transformers.map(t => `<option value="${t.id}">${t.tagNumber} — ${t.serialNumber}</option>`).join('');
  }

  function _bindFormEvents(wo, preTransformerId, preProjectId) {
    const form = document.getElementById('wo-form');
    if (!form) return;

    form.addEventListener('submit', e => {
      e.preventDefault();
      const fd   = new FormData(form);
      const u    = Auth.currentUser();

      // Resolve project ID (disabled select won't post)
      const projectId     = fd.get('projectId') || wo?.projectId || preProjectId || null;
      const transformerId = fd.get('transformerId') || wo?.transformerId || preTransformerId || null;

      if (!transformerId) { toast('Please select a transformer', 'warning'); return; }
      if (!projectId)     { toast('Please select a project', 'warning'); return; }

      const own     = name => form.elements[name]?.disabled ? wo?.[name] : fd.get(name);
      const codeVal = String(own('workOrderCode') || '').trim();
      if (WorkOrders.all().some(w => w.id !== wo?.id && String(w.workOrderCode || '').toLowerCase() === codeVal.toLowerCase())) {
        toast('Another work order already uses this code', 'warning'); return;
      }
      const dPlan = fd.get('plannedStartDate') || '', dSched = fd.get('scheduledDate') || '', dDue = fd.get('dueDate') || '';
      if (dPlan && dSched && dPlan > dSched) { toast('Planned start must be on or before the scheduled date', 'warning'); return; }
      if (dSched && dDue && dDue < dSched)   { toast('Due date must be on or after the scheduled date', 'warning'); return; }

      const data = {
        workOrderCode:    own('workOrderCode'),
        type:             own('type'),
        projectId,
        transformerId,
        assignedToId:     fd.get('assignedToId') || null,
        priority:         fd.get('priority') || 'MEDIUM',
        plannedStartDate: fd.get('plannedStartDate') ? new Date(fd.get('plannedStartDate')).toISOString() : null,
        scheduledDate:    fd.get('scheduledDate') ? new Date(fd.get('scheduledDate')).toISOString() : null,
        dueDate:          fd.get('dueDate') ? new Date(fd.get('dueDate')).toISOString() : null,
        estimatedHours:   parseFloat(fd.get('estimatedHours')) || null,
        standardDurationDays: parseFloat(fd.get('standardDurationDays')) || null,   // R1 review
        varianceReason:   (fd.get('varianceReason') || '').trim() || null,          // R1 review
        riskLevel:        fd.get('riskLevel') || 'LOW',
        sapOrderId:       own('sapOrderId') || null,
        workInstructions: own('workInstructions') || null,
        notes:            fd.get('notes') || null,
      };

      if (wo) {
        const prev = { ...wo };
        DB.update('workOrders', wo.id, data);
        DB.audit(u.id, 'WorkOrder', wo.id, 'UPDATE', prev, { ...wo, ...data });
        Modal.close();
        toast('Work order updated', 'success');
        renderDetail(wo.id);
      } else {
        data.status      = 'DRAFT';
        data.createdById = u.id;
        const newId = DB.insert('workOrders', data).id;
        DB.audit(u.id, 'WorkOrder', newId, 'CREATE', null, data);
        Modal.close();
        toast('Work order created', 'success');
        Router.navigate(`/workorders/${newId}`);
      }
    });
  }

  /* ════════════════════════════════════════════════════════════════════
     Delete
  ════════════════════════════════════════════════════════════════════ */
  function confirmDelete(id) {
    const wo = WorkOrders.find(id);
    if (!wo) return;
    const blocked = _deleteBlocker(id);
    if (blocked) { toast(blocked, 'error'); return; }
    const deps = _woDependents(id);
    const statusNote = wo.status !== 'DRAFT' ? ` This work order is ${wo.status}.` : '';
    const message = deps.total
      ? `Delete work order "${wo.workOrderCode}"?${statusNote} This will also permanently delete ${deps.total} linked record${deps.total > 1 ? 's' : ''} (${_depSummary(deps.parts)}). This cannot be undone.`
      : `Delete work order "${wo.workOrderCode}"?${statusNote} This cannot be undone.`;
    Modal.confirmDanger('Delete Work Order', message, () => {
      const u = Auth.currentUser();
      if (deps.total) _woDeleteCascade(id);
      DB.audit(u.id, 'WorkOrder', id, 'DELETE', { ...wo }, null);
      DB.delete('workOrders', id);
      toast('Work order deleted', 'success');
      Router.navigate('/workorders');
    }, deps.total ? 'Delete Anyway' : 'Delete');
  }

  /* ── Public API ─────────────────────────────────────────────────── */
  return {
    renderAll,
    renderDetail,
    openCreate,
    openEdit,
    confirmDelete,
    transition,
    applyFilter,
    toggleAll,
    toggleRow,
    clearSelection,
    bulkDelete,
    _doBulkDelete,
    _switchTab,
    _onProjectChange,
  };
})();
