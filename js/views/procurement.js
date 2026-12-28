/**
 * views/procurement.js — Procurement Order Tracker
 * Tracks purchase orders for materials, spare parts, and equipment.
 * Table: `procurementOrders`
 *
 * Status FSM: DRAFT → RAISED → APPROVED → ORDERED → RECEIVED
 *             Any state except RECEIVED → CANCELLED
 */

const ViewProcurement = (() => {

  const CATEGORIES = [
    'TRANSFORMER_OIL', 'SPARE_PARTS', 'CONSUMABLES',
    'SAFETY_EQUIPMENT', 'TEST_EQUIPMENT', 'CIVIL', 'GENERAL',
  ];

  const CATEGORY_LABELS = {
    TRANSFORMER_OIL:  'Transformer Oil',
    SPARE_PARTS:      'Spare Parts',
    CONSUMABLES:      'Consumables',
    SAFETY_EQUIPMENT: 'Safety Equipment',
    TEST_EQUIPMENT:   'Test Equipment',
    CIVIL:            'Civil',
    GENERAL:          'General',
  };

  const UNITS = ['nos', 'litres', 'kg', 'metres', 'sets', 'lot', 'MT'];

  const STATUSES = ['DRAFT', 'RAISED', 'APPROVED', 'ORDERED', 'RECEIVED', 'DELIVERED', 'CANCELLED'];

  const STATUS_FLOW = {
    DRAFT:     ['RAISED', 'CANCELLED'],
    RAISED:    ['APPROVED', 'CANCELLED'],
    APPROVED:  ['ORDERED', 'CANCELLED'],
    ORDERED:   ['RECEIVED', 'CANCELLED'],
    RECEIVED:  [],
    DELIVERED: [],
    CANCELLED: [],
  };

  const STATUS_BADGE = {
    DRAFT:     'badge-secondary',
    RAISED:    'badge-primary',
    APPROVED:  'badge-info',
    ORDERED:   'badge-warning',
    RECEIVED:  'badge-success',
    DELIVERED: 'badge-success',
    CANCELLED: 'badge-danger',
  };

  const STATUS_NEXT_LABEL = {
    RAISED:   'Mark Approved',
    APPROVED: 'Mark Ordered',
    ORDERED:  'Mark Received',
  };

  /* ── State ────────────────────────────────────────────────────────────── */
  let _activeProject = null;
  let _filterStatus  = '';
  let _filterCat     = '';

  /* ── Helpers ──────────────────────────────────────────────────────────── */
  function nowIso()   { return new Date().toISOString(); }
  function todayStr() { return new Date().toISOString().slice(0, 10); }

  function localFmtDate(str) {
    if (!str) return '—';
    return new Date(str).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  /**
   * Format number in Indian Rupee notation: ₹X,XX,XXX
   * Uses the Indian grouping system (last 3 digits, then groups of 2).
   */
  function formatINR(amount) {
    if (amount == null || isNaN(amount)) return '₹0';
    const n      = Number(amount);
    const abs    = Math.abs(n);
    const intPart = Math.floor(abs).toString();
    let result;
    if (intPart.length <= 3) {
      result = intPart;
    } else {
      const last3 = intPart.slice(-3);
      const rest  = intPart.slice(0, -3);
      const groups = [];
      let i = rest.length;
      while (i > 0) {
        groups.unshift(rest.slice(Math.max(0, i - 2), i));
        i -= 2;
      }
      result = groups.join(',') + ',' + last3;
    }
    const sign = n < 0 ? '-' : '';
    return `${sign}₹${result}`;
  }

  function nextPONumber() {
    const all  = DB.all('procurementOrders');
    const year = new Date().getFullYear();
    const num  = all.length + 1;
    return `PO-${year}-${String(num).padStart(3, '0')}`;
  }

  function allOrders() {
    return DB.all('procurementOrders').sort((a, b) =>
      String(b.orderDate || '').localeCompare(String(a.orderDate || ''))
    );
  }

  function projectName(projectId) {
    if (!projectId) return '—';
    const p = Projects.all().find(x => x.id === projectId);
    return p ? (p.title || p.projectCode || projectId) : projectId;
  }

  function userName(userId) {
    if (!userId) return '—';
    const u = DB.find('users', userId);
    return u ? (u.fullName || u.email) : userId;
  }

  function isThisMonth(dateStr) {
    if (!dateStr) return false;
    const d   = new Date(dateStr);
    const now = new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }

  /* ── Main render ──────────────────────────────────────────────────────── */
  function render(projectId) {
    _activeProject = projectId || null;

    setBreadcrumb(
      _activeProject
        ? [{ label: 'Projects', href: '/projects' }, { label: projectName(_activeProject) }, { label: 'Procurement' }]
        : [{ label: 'Procurement' }]
    );

    const canManage  = Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER']);
    const canApprove = Auth.can(['ADMIN', 'SERVICE_MANAGER']);

    let orders = allOrders();
    if (_activeProject)  orders = orders.filter(o => o.projectId === _activeProject);
    if (_filterStatus)   orders = orders.filter(o => o.status === _filterStatus);
    if (_filterCat)      orders = orders.filter(o => o.category === _filterCat);

    const totalValue    = orders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
    const pending       = orders.filter(o => ['APPROVED', 'ORDERED'].includes(o.status)).length;
    const thisMonth     = orders.filter(o => isThisMonth(o.orderDate)).length;

    const projects   = Projects.all();
    const projFilter = `
      <select class="form-control" style="max-width:220px" data-csp-onchange="ViewProcurement.setProjectFilter(this.value)">
        <option value="">All Projects</option>
        ${projects.map(p => `<option value="${p.id}" ${_activeProject === p.id ? 'selected' : ''}>${esc(p.title || p.projectCode || "Project")}</option>`).join('')}
      </select>`;

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Procurement Orders</div>
          <div class="page-sub">
            ${_activeProject ? `Project: <strong>${projectName(_activeProject)}</strong>` : 'All procurement orders across projects'}
          </div>
        </div>
        <div style="display:flex;gap:.5rem">
          ${canManage ? `<button class="btn btn-primary" data-csp-onclick="ViewProcurement.openAddModal()">+ Raise PO</button>` : ''}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:1rem;margin-bottom:1.25rem">
        <div class="card" style="padding:.75rem 1rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Total POs</div>
          <div style="font-size:1.5rem;font-weight:700">${orders.length}</div>
        </div>
        <div class="card" style="padding:.75rem 1rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Total Value</div>
          <div style="font-size:1.2rem;font-weight:700;color:var(--color-primary)">${formatINR(totalValue)}</div>
        </div>
        <div class="card" style="padding:.75rem 1rem;${pending > 0 ? 'border-color:#f59e0b' : ''}">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Pending Delivery</div>
          <div style="font-size:1.5rem;font-weight:700;color:${pending > 0 ? '#f59e0b' : 'inherit'}">${pending}</div>
        </div>
        <div class="card" style="padding:.75rem 1rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">This Month</div>
          <div style="font-size:1.5rem;font-weight:700">${thisMonth}</div>
        </div>
      </div>

      <div style="display:flex;align-items:center;gap:.75rem;margin-bottom:1rem;flex-wrap:wrap">
        ${projFilter}
        <select class="form-control" style="max-width:180px" data-csp-onchange="ViewProcurement.setStatusFilter(this.value)">
          <option value="">All Statuses</option>
          ${STATUSES.map(s => `<option value="${s}" ${_filterStatus === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
        <select class="form-control" style="max-width:200px" data-csp-onchange="ViewProcurement.setCategoryFilter(this.value)">
          <option value="">All Categories</option>
          ${CATEGORIES.map(c => `<option value="${c}" ${_filterCat === c ? 'selected' : ''}>${CATEGORY_LABELS[c] || c}</option>`).join('')}
        </select>
        ${(_filterStatus || _filterCat || _activeProject)
          ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewProcurement.clearFilters()">Clear Filters</button>`
          : ''}
      </div>

      <div class="card" style="padding:0;overflow-x:auto">
        <div style="overflow-x:auto">
          <table class="data-table">
            <thead><tr>
              <th>PO Number</th><th>Description</th><th>Project</th>
              <th>Category</th><th>Vendor</th>
              <th style="text-align:right">Qty</th>
              <th style="text-align:right">Amount</th>
              <th>Status</th><th>Expected</th><th>Actions</th>
            </tr></thead>
            <tbody id="po-tbody">
              ${renderRows(orders, canManage, canApprove)}
            </tbody>
          </table>
        </div>
      </div>
    `);
  }

  /* ── Table rows ───────────────────────────────────────────────────────── */
  function renderRows(orders, canManage, canApprove) {
    if (orders.length === 0) {
      return `<tr><td colspan="10"><div class="empty-state">
        <p>No procurement orders found.</p>
        ${canManage ? `<button class="btn btn-primary" style="margin-top:.75rem" data-csp-onclick="ViewProcurement.openAddModal()">+ Raise First PO</button>` : ''}
      </div></td></tr>`;
    }

    return orders.map(po => {
      const nexts = STATUS_FLOW[po.status] || [];
      const progressNext = nexts.find(s => s !== 'CANCELLED');
      const canCancel    = nexts.includes('CANCELLED') && canManage;
      const isOverdue    = po.status === 'ORDERED' && po.requiredDate && new Date(po.requiredDate) < new Date();

      return `<tr ${isOverdue ? 'style="background:rgba(239,68,68,0.05)"' : ''}>
        <td class="font-mono" style="font-size:.8rem;white-space:nowrap">${po.poNumber}</td>
        <td>
          <strong>${po.title}</strong>
          ${po.invoiceRef ? `<div style="font-size:.75rem;color:var(--color-text-muted)">Inv: ${po.invoiceRef}</div>` : ''}
        </td>
        <td style="font-size:.8rem">${projectName(po.projectId)}</td>
        <td style="font-size:.8rem">${CATEGORY_LABELS[po.category] || po.category}</td>
        <td style="font-size:.8rem">${po.supplierName || '—'}</td>
        <td style="text-align:right;font-size:.8rem">${(po.qty || po.items?.[0]?.qty) ? `${Number(po.qty || po.items[0].qty).toLocaleString('en-IN')} ${po.unit || po.items?.[0]?.unit || ''}` : '—'}</td>
        <td style="text-align:right;font-weight:600;white-space:nowrap">${po.totalAmount ? formatINR(po.totalAmount) : '—'}</td>
        <td>
          <span class="badge ${STATUS_BADGE[po.status] || 'badge-secondary'}" style="font-size:.7rem">
            ${po.status}
          </span>
        </td>
        <td style="font-size:.8rem;white-space:nowrap${isOverdue ? ';color:#ef4444;font-weight:600' : ''}">
          ${localFmtDate(po.requiredDate)}
          ${isOverdue ? ' <span title="Overdue">&#9888;</span>' : ''}
        </td>
        <td>
          <div style="display:flex;gap:.3rem;flex-wrap:wrap">
            ${canManage ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewProcurement.openEditModal('${po.id}')" title="Edit">Edit</button>` : ''}
            ${progressNext && (progressNext === 'RAISED' ? canManage : canApprove || canManage)
              ? `<button class="btn btn-sm btn-primary" data-csp-onclick="ViewProcurement.advance('${po.id}','${progressNext}')"
                   title="${STATUS_NEXT_LABEL[progressNext] || progressNext}">
                   ${STATUS_NEXT_LABEL[progressNext] || progressNext}
                 </button>`
              : ''}
            ${canCancel
              ? `<button class="btn btn-sm btn-danger" data-csp-onclick="ViewProcurement.advance('${po.id}','CANCELLED')" title="Cancel PO">Cancel</button>`
              : ''}
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  /* ── Filters ──────────────────────────────────────────────────────────── */
  function setProjectFilter(val) {
    _activeProject = val || null;
    render(_activeProject);
  }

  function setStatusFilter(val) {
    _filterStatus = val;
    render(_activeProject);
  }

  function setCategoryFilter(val) {
    _filterCat = val;
    render(_activeProject);
  }

  function clearFilters() {
    _filterStatus  = '';
    _filterCat     = '';
    _activeProject = null;
    render(null);
  }

  /* ── FSM advance ──────────────────────────────────────────────────────── */
  function advance(poId, newStatus) {
    const po   = DB.find('procurementOrders', poId);
    const user = Auth.currentUser();
    if (!po) return;

    const allowed = STATUS_FLOW[po.status] || [];
    if (!allowed.includes(newStatus)) {
      toast('Invalid status transition', 'error');
      return;
    }

    const patch = { status: newStatus };

    if (newStatus === 'RAISED')   patch.raisedById  = user?.id || null;
    if (newStatus === 'APPROVED') patch.approvedById = user?.id || null;
    if (newStatus === 'RECEIVED') patch.receivedDate = todayStr();

    const prev = { ...po };
    DB.update('procurementOrders', poId, patch);
    DB.audit(user?.id, 'procurementOrders', poId, newStatus, prev, patch);

    toast(`PO ${po.poNumber} → ${newStatus}`, 'success');
    render(_activeProject);
  }

  /* ── Add PO modal ─────────────────────────────────────────────────────── */
  function openAddModal() {
    _renderPOModal(null);
  }

  function openEditModal(poId) {
    const po = DB.find('procurementOrders', poId);
    if (!po) return;
    _renderPOModal(po);
  }

  function _renderPOModal(po) {
    const isEdit     = !!po;
    const projects   = Projects.all();
    const catOptions = CATEGORIES.map(c =>
      `<option value="${c}" ${po?.category === c ? 'selected' : ''}>${CATEGORY_LABELS[c] || c}</option>`
    ).join('');
    const unitOptions = UNITS.map(u =>
      `<option value="${u}" ${po?.unit === u ? 'selected' : ''}>${u}</option>`
    ).join('');
    const projOptions = projects.map(p =>
      `<option value="${p.id}" ${(po?.projectId || _activeProject) === p.id ? 'selected' : ''}>${esc(p.title || p.projectCode || "Project")}</option>`
    ).join('');

    Modal.open(isEdit ? `Edit PO — ${po.poNumber}` : 'Raise New Purchase Order', `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
        <div class="form-group" style="grid-column:1/-1">
          <label for="po-desc" class="form-label">Description *</label>
          <input id="po-desc" class="form-control" value="${esc(po?.title || po?.description || '')}" placeholder="e.g. Transformer Oil — Diala S4 ZX-I">
        </div>
        <div class="form-group">
          <label for="po-project" class="form-label">Project *</label>
          <select id="po-project" class="form-control">
            <option value="">— Select Project —</option>
            ${projOptions}
          </select>
        </div>
        <div class="form-group">
          <label for="po-category" class="form-label">Category *</label>
          <select id="po-category" class="form-control">${catOptions}</select>
        </div>
        <div class="form-group" style="grid-column:1/-1">
          <label for="po-supplierName" class="form-label">Vendor</label>
          <input id="po-supplierName" class="form-control" value="${esc(po?.supplierName || '')}" placeholder="Vendor / supplier name">
        </div>
        <div class="form-group">
          <label for="po-qty" class="form-label">Quantity</label>
          <input id="po-qty" type="number" min="0" step="any" class="form-control" value="${po?.qty || ''}"
            data-csp-oninput="ViewProcurement.updateTotal()">
        </div>
        <div class="form-group">
          <label for="po-unit" class="form-label">Unit</label>
          <select id="po-unit" class="form-control">${unitOptions}</select>
        </div>
        <div class="form-group">
          <label for="po-unit-rate" class="form-label">Unit Rate (₹)</label>
          <input id="po-unit-rate" type="number" min="0" step="any" class="form-control"
            value="${po?.unitRate || ''}"
            data-csp-oninput="ViewProcurement.updateTotal()">
        </div>
        <div class="form-group">
          <label for="po-total" class="form-label">Total Amount (₹)</label>
          <input id="po-total" type="number" min="0" step="any" class="form-control" value="${po?.totalAmount || ''}">
        </div>
        <div class="form-group">
          <label for="po-raised-date" class="form-label">Raised Date</label>
          <input id="po-raised-date" type="date" class="form-control" value="${po?.orderDate || todayStr()}">
        </div>
        <div class="form-group">
          <label for="po-exp-delivery" class="form-label">Expected Delivery</label>
          <input id="po-exp-delivery" type="date" class="form-control" value="${po?.requiredDate || ''}">
        </div>
        <div class="form-group">
          <label for="po-invoice" class="form-label">Invoice Ref</label>
          <input id="po-invoice" class="form-control" value="${esc(po?.invoiceRef || '')}" placeholder="Invoice number">
        </div>
        <div class="form-group" style="grid-column:1/-1">
          <label for="po-notes" class="form-label">Notes</label>
          <textarea id="po-notes" class="form-control" rows="2">${esc(po?.notes || '')}</textarea>
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewProcurement.savePO('${po?.id || ''}')">
          ${isEdit ? 'Save Changes' : 'Raise PO'}
        </button>
      </div>
    `, 'lg');
  }

  function updateTotal() {
    const qty  = parseFloat(document.getElementById('po-qty')?.value)  || 0;
    const rate = parseFloat(document.getElementById('po-unit-rate')?.value) || 0;
    const totalEl = document.getElementById('po-total');
    if (totalEl && qty && rate) totalEl.value = (qty * rate).toFixed(2);
  }

  function savePO(poId) {
    const desc = document.getElementById('po-desc')?.value.trim();
    const proj = document.getElementById('po-project')?.value;
    if (!desc) { toast('Description is required', 'error'); return; }
    if (!proj) { toast('Please select a project', 'error'); return; }
    const negQty   = parseFloat(document.getElementById('po-qty')?.value);
    const negRate  = parseFloat(document.getElementById('po-unit-rate')?.value);
    const negTotal = parseFloat(document.getElementById('po-total')?.value);
    if (negQty < 0 || negRate < 0 || negTotal < 0) { toast('Quantity, rate and total cannot be negative', 'error'); return; }

    const user = Auth.currentUser();
    const isEdit = !!poId;

    const data = {
      title:      desc,
      projectId:        proj,
      category:         document.getElementById('po-category')?.value || 'CONSUMABLES',
      supplierName:           document.getElementById('po-supplierName')?.value.trim() || '',
      qty:         parseFloat(document.getElementById('po-qty')?.value) || null,
      unit:             document.getElementById('po-unit')?.value || 'nos',
      unitRate:         parseFloat(document.getElementById('po-unit-rate')?.value) || null,
      totalAmount:      parseFloat(document.getElementById('po-total')?.value) || null,
      currency:         'INR',
      orderDate:       document.getElementById('po-raised-date')?.value || todayStr(),
      requiredDate: document.getElementById('po-exp-delivery')?.value || '',
      invoiceRef:       document.getElementById('po-invoice')?.value.trim() || '',
      notes:            document.getElementById('po-notes')?.value.trim() || '',
    };

    if (isEdit) {
      const prev = DB.find('procurementOrders', poId);
      DB.update('procurementOrders', poId, data);
      DB.audit(user?.id, 'procurementOrders', poId, 'UPDATE', prev, data);
      Modal.close();
      toast('PO updated', 'success');
    } else {
      data.poNumber    = nextPONumber();
      data.status      = 'DRAFT';
      data.raisedById  = user?.id || null;
      data.approvedById = null;
      data.receivedDate = null;
      const created = DB.insert('procurementOrders', data);
      DB.audit(user?.id, 'procurementOrders', created.id, 'CREATE', null, data);
      Modal.close();
      toast(`${data.poNumber} raised`, 'success');
    }

    render(_activeProject);
  }

  return {
    render,
    setProjectFilter,
    setStatusFilter,
    setCategoryFilter,
    clearFilters,
    advance,
    openAddModal,
    openEditModal,
    updateTotal,
    savePO,
  };

})();
