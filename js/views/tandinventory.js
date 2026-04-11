/**
 * tandinventory.js — Tools & Plants (T&P) Inventory
 * Site tool / instrument inventory with calibration validity gate.
 * Blocks activities flagged as "calibration-gated" when calibration is expired.
 * Source: Service Software Development Rev 1 spec.
 */

const ViewTandPInventory = (() => {

  const CATEGORIES = [
    { value: 'MEASURING_INSTRUMENT', label: 'Measuring Instrument' },
    { value: 'SAFETY_EQUIPMENT',     label: 'Safety Equipment'     },
    { value: 'HAND_TOOL',            label: 'Hand Tool'            },
    { value: 'POWER_TOOL',           label: 'Power Tool'           },
    { value: 'LIFTING_EQUIPMENT',    label: 'Lifting Equipment'    },
    { value: 'ELECTRICAL_TEST_KIT',  label: 'Electrical Test Kit'  },
    { value: 'COMMUNICATION',        label: 'Communication Device' },
    { value: 'OTHER',                label: 'Other'                },
  ];

  const STATUS_MAP = {
    AVAILABLE:  'badge-green',
    IN_USE:     'badge-blue',
    CALIBRATING:'badge-yellow',
    FAULTY:     'badge-red',
    MISSING:    'badge-red',
  };

  function catLabel(v) { return CATEGORIES.find(c => c.value === v)?.label || v; }
  function statusBadge(s) { return `<span class="badge ${STATUS_MAP[s] || 'badge-gray'}">${s?.replace(/_/g,' ')}</span>`; }

  function isCalibrationExpired(item) {
    if (!item.requiresCalibration || !item.calibrationExpiryDate) return false;
    return new Date(item.calibrationExpiryDate) < new Date();
  }

  function calibrationStatus(item) {
    if (!item.requiresCalibration) return '<span class="badge badge-gray">N/A</span>';
    if (!item.calibrationExpiryDate) return '<span class="badge badge-yellow">Not Set</span>';
    const exp = new Date(item.calibrationExpiryDate);
    const now = new Date();
    const daysLeft = Math.ceil((exp - now) / 86400000);
    if (daysLeft < 0)  return `<span class="badge badge-red">Expired ${Math.abs(daysLeft)}d ago</span>`;
    if (daysLeft < 30) return `<span class="badge badge-orange">Expires in ${daysLeft}d</span>`;
    return `<span class="badge badge-green">Valid · ${Fmt.date(item.calibrationExpiryDate)}</span>`;
  }

  /* ── Domain helpers ──────────────────────────────────────────── */
  const TandPItems = {
    all()         { return DB.all('tandpItems').sort((a,b) => (a.itemCode||'').localeCompare(b.itemCode||'')); },
    find(id)      { return DB.find('tandpItems', id); },
    byProject(pid){ return DB.filter('tandpItems', i => i.projectId === pid); },
    expiredCalibration(){ return DB.all('tandpItems').filter(i => i.requiresCalibration && i.calibrationExpiryDate && new Date(i.calibrationExpiryDate) < new Date()); },
    create(data,actor){ const r=DB.insert('tandpItems',data); DB.audit(actor,'TandPItem',r.id,'CREATE',null,r); return r; },
    update(id,patch,actor){ const p=DB.find('tandpItems',id); const r=DB.update('tandpItems',id,patch); DB.audit(actor,'TandPItem',id,'UPDATE',p,r); return r; },
    delete(id,actor){ const p=DB.find('tandpItems',id); DB.audit(actor,'TandPItem',id,'DELETE',p,null); return DB.delete('tandpItems',id); },
  };

  /* ── Public gate check (called by other modules) ─────────────── */
  function checkCalibrationGate(projectId) {
    const expired = TandPItems.all().filter(i =>
      (!projectId || i.projectId === projectId) && isCalibrationExpired(i)
    );
    return expired; // empty = all OK
  }

  /* ── Render ──────────────────────────────────────────────────── */
  function render() {
    setBreadcrumb([{ label: 'T&P Inventory' }]);
    const all     = TandPItems.all();
    const expired = all.filter(isCalibrationExpired);
    const expiringSoon = all.filter(i => {
      if (!i.requiresCalibration || !i.calibrationExpiryDate) return false;
      const daysLeft = Math.ceil((new Date(i.calibrationExpiryDate) - new Date()) / 86400000);
      return daysLeft >= 0 && daysLeft < 30;
    });

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Tools &amp; Plants Inventory</h2>
          <div class="page-sub">Site equipment register with calibration validity tracking</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="ViewTandPInventory.openAdd()">+ Add Item</button>
        </div>
      </div>

      ${expired.length > 0 ? `
        <div class="alert alert-danger" style="margin-bottom:1rem">
          <strong>⚠ Calibration Expired:</strong> ${expired.length} instrument${expired.length>1?'s':''} have expired calibration.
          Activities gated on calibration may be blocked until recalibrated.
          <a href="#" onclick="ViewTandPInventory.applyFilter(false,'EXPIRED');return false;" style="margin-left:.5rem;font-weight:600">View expired</a>
        </div>` : ''}

      <!-- Summary cards -->
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin-bottom:1.5rem">
        <div class="card" style="padding:1rem">
          <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase">Total Items</div>
          <div style="font-size:1.75rem;font-weight:800;color:var(--gray-900)">${all.length}</div>
        </div>
        <div class="card" style="padding:1rem">
          <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase">Available</div>
          <div style="font-size:1.75rem;font-weight:800;color:#16a34a">${all.filter(i=>i.status==='AVAILABLE').length}</div>
        </div>
        <div class="card" style="padding:1rem">
          <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase">Calibration Expired</div>
          <div style="font-size:1.75rem;font-weight:800;color:#dc2626">${expired.length}</div>
        </div>
        <div class="card" style="padding:1rem">
          <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase">Expiring Soon (30d)</div>
          <div style="font-size:1.75rem;font-weight:800;color:#d97706">${expiringSoon.length}</div>
        </div>
      </div>

      <!-- Filter bar -->
      <div class="filter-bar">
        <input type="search" id="tp-search" placeholder="Search item code, name, serial…"
          oninput="ViewTandPInventory.applyFilter()" style="min-width:220px">
        <select id="tp-category" onchange="ViewTandPInventory.applyFilter()">
          <option value="">All Categories</option>
          ${CATEGORIES.map(c=>`<option value="${c.value}">${c.label}</option>`).join('')}
        </select>
        <select id="tp-status" onchange="ViewTandPInventory.applyFilter()">
          <option value="">All Statuses</option>
          <option value="AVAILABLE">Available</option>
          <option value="IN_USE">In Use</option>
          <option value="CALIBRATING">Calibrating</option>
          <option value="FAULTY">Faulty</option>
          <option value="MISSING">Missing</option>
          <option value="EXPIRED">Calibration Expired</option>
        </select>
      </div>

      <div class="card" style="padding:0;overflow:hidden">
        <div class="table-wrap" style="margin:0">
          <table>
            <thead><tr>
              ${SortTable.th('tandp','itemCode','Item Code')}
              ${SortTable.th('tandp','itemName','Name')}
              ${SortTable.th('tandp','category','Category')}
              <th>Serial / Tag</th>
              ${SortTable.th('tandp','status','Status')}
              <th>Calibration</th>
              <th>Location</th>
              <th>Assigned To</th>
              <th></th>
            </tr></thead>
            <tbody id="tp-tbody"><tr><td colspan="9" class="text-center text-muted">Loading…</td></tr></tbody>
          </table>
        </div>
        <div id="tp-pagination"></div>
      </div>`);

    applyFilter();
  }

  /* ── Detail ──────────────────────────────────────────────────── */
  function renderDetail(id) {
    const item = TandPItems.find(id);
    if (!item) { Toast.show('Item not found.', 'error'); return; }
    setBreadcrumb([{ label:'T&P Inventory', href:'/tandp-inventory' }, { label: item.itemCode || item.itemName }]);
    const expired = isCalibrationExpired(item);

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">${item.itemName}</h2>
          <div class="page-sub">${item.itemCode || ''} · ${catLabel(item.category)} ${expired ? '· <span style="color:#dc2626;font-weight:700">CALIBRATION EXPIRED</span>' : ''}</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" onclick="ViewTandPInventory.openEdit('${id}')">Edit</button>
          <button class="btn btn-danger"    onclick="ViewTandPInventory.confirmDelete('${id}')">Delete</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Item Details</h3></div>
          <div class="card-body">
            ${kv('Item Code',      item.itemCode || '—')}
            ${kv('Name',           item.itemName)}
            ${kv('Category',       catLabel(item.category))}
            ${kv('Make / Model',   item.makeModel || '—')}
            ${kv('Serial Number',  item.serialNumber || '—')}
            ${kv('Status',         statusBadge(item.status))}
            ${kv('Location',       item.location || '—')}
            ${kv('Assigned To',    item.assignedTo || '—')}
          </div>
        </div>

        <div class="card ${expired ? 'border border-red-500' : ''}">
          <div class="card-header"><h3 class="card-title">Calibration</h3></div>
          <div class="card-body">
            ${kv('Requires Calibration', item.requiresCalibration ? 'Yes' : 'No')}
            ${kv('Calibration Agency',   item.calibrationAgency || '—')}
            ${kv('Last Calibrated',      item.lastCalibratedDate ? Fmt.date(item.lastCalibratedDate) : '—')}
            ${kv('Calibration Expiry',   item.calibrationExpiryDate ? Fmt.date(item.calibrationExpiryDate) : '—')}
            ${kv('Certificate Number',   item.calibrationCertNumber || '—')}
            ${kv('Status',               calibrationStatus(item))}
          </div>
        </div>

        ${item.notes ? `<div class="card" style="grid-column:1/-1">
          <div class="card-header"><h3 class="card-title">Notes</h3></div>
          <div class="card-body"><p style="margin:0;white-space:pre-wrap">${item.notes}</p></div>
        </div>` : ''}
      </div>`);
  }

  function kv(label, val) {
    return `<div style="display:flex;justify-content:space-between;padding:.35rem 0;border-bottom:1px solid var(--gray-100)">
      <span style="color:var(--gray-500);font-size:.875rem">${label}</span>
      <span style="font-weight:500;font-size:.875rem">${val}</span>
    </div>`;
  }

  /* ── Add / Edit modal ────────────────────────────────────────── */
  function openAdd() {
    Modal.open('Add T&P Item', `
      <form id="tp-form" onsubmit="ViewTandPInventory.save(event)" style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
        <div class="form-group">
          <label>Item Code</label>
          <input type="text" id="tp-itemCode" placeholder="e.g. MEAS-001">
        </div>
        <div class="form-group">
          <label>Item Name *</label>
          <input type="text" id="tp-itemName" required placeholder="e.g. Tan Delta Test Kit">
        </div>
        <div class="form-group">
          <label>Category *</label>
          <select id="tp-cat" required>
            ${CATEGORIES.map(c=>`<option value="${c.value}">${c.label}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Make / Model</label>
          <input type="text" id="tp-makeModel" placeholder="Manufacturer and model">
        </div>
        <div class="form-group">
          <label>Serial Number</label>
          <input type="text" id="tp-serialNumber">
        </div>
        <div class="form-group">
          <label>Status</label>
          <select id="tp-status">
            <option value="AVAILABLE">Available</option>
            <option value="IN_USE">In Use</option>
            <option value="CALIBRATING">Calibrating</option>
            <option value="FAULTY">Faulty</option>
            <option value="MISSING">Missing</option>
          </select>
        </div>
        <div class="form-group">
          <label>Location</label>
          <input type="text" id="tp-location" placeholder="Site storage area">
        </div>
        <div class="form-group">
          <label>Assigned To</label>
          <input type="text" id="tp-assignedTo" placeholder="Engineer name">
        </div>

        <div style="grid-column:1/-1">
          <label style="display:flex;align-items:center;gap:.5rem;font-weight:600;cursor:pointer">
            <input type="checkbox" id="tp-requiresCalibration" onchange="ViewTandPInventory._toggleCalFields(this.checked)">
            Requires Calibration / Certification
          </label>
        </div>

        <div id="tp-cal-fields" style="grid-column:1/-1;display:none;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label>Calibration Agency</label>
            <input type="text" id="tp-calibrationAgency">
          </div>
          <div class="form-group">
            <label>Certificate Number</label>
            <input type="text" id="tp-calibrationCertNumber">
          </div>
          <div class="form-group">
            <label>Last Calibrated Date</label>
            <input type="date" id="tp-lastCalibratedDate">
          </div>
          <div class="form-group">
            <label>Calibration Expiry Date</label>
            <input type="date" id="tp-calibrationExpiryDate">
          </div>
        </div>

        <div class="form-group" style="grid-column:1/-1">
          <label>Notes</label>
          <textarea id="tp-notes" rows="2" placeholder="Additional notes…"></textarea>
        </div>

        <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:.75rem">
          <button type="button" class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Item</button>
        </div>
      </form>`);
  }

  function _toggleCalFields(show) {
    const el = document.getElementById('tp-cal-fields');
    if (el) el.style.display = show ? 'grid' : 'none';
  }

  function openEdit(id) {
    const item = TandPItems.find(id);
    if (!item) return;
    openAdd();
    setTimeout(() => {
      ['itemCode','itemName','makeModel','serialNumber','location','assignedTo',
       'calibrationAgency','calibrationCertNumber','lastCalibratedDate','calibrationExpiryDate','notes'].forEach(f => {
        const el = document.getElementById('tp-'+f);
        if (el) el.value = item[f] ?? '';
      });
      const catEl = document.getElementById('tp-cat');
      if (catEl) catEl.value = item.category || '';
      const statEl = document.getElementById('tp-status');
      if (statEl) statEl.value = item.status || 'AVAILABLE';
      const calCb = document.getElementById('tp-requiresCalibration');
      if (calCb) { calCb.checked = !!item.requiresCalibration; _toggleCalFields(!!item.requiresCalibration); }
      const form = document.getElementById('tp-form');
      if (form) form.dataset.editId = id;
    }, 50);
  }

  function save(e) {
    e.preventDefault();
    const editId = document.getElementById('tp-form')?.dataset?.editId;
    const actor  = Auth.session()?.email || 'system';

    const data = {
      itemCode:              document.getElementById('tp-itemCode')?.value.trim() || null,
      itemName:              document.getElementById('tp-itemName')?.value.trim(),
      category:              document.getElementById('tp-cat')?.value,
      makeModel:             document.getElementById('tp-makeModel')?.value.trim() || null,
      serialNumber:          document.getElementById('tp-serialNumber')?.value.trim() || null,
      status:                document.getElementById('tp-status')?.value || 'AVAILABLE',
      location:              document.getElementById('tp-location')?.value.trim() || null,
      assignedTo:            document.getElementById('tp-assignedTo')?.value.trim() || null,
      requiresCalibration:   document.getElementById('tp-requiresCalibration')?.checked || false,
      calibrationAgency:     document.getElementById('tp-calibrationAgency')?.value.trim() || null,
      calibrationCertNumber: document.getElementById('tp-calibrationCertNumber')?.value.trim() || null,
      lastCalibratedDate:    document.getElementById('tp-lastCalibratedDate')?.value || null,
      calibrationExpiryDate: document.getElementById('tp-calibrationExpiryDate')?.value || null,
      notes:                 document.getElementById('tp-notes')?.value.trim() || null,
    };

    const errors = Validate.check(data, {
      itemName: [Validate.required('Item Name')],
      category: [Validate.required('Category')],
    });
    if (errors) { Validate.showErrors(errors, document.getElementById('tp-form')); return; }

    if (editId) { TandPItems.update(editId, data, actor); Toast.show('Item updated.', 'success'); }
    else        { TandPItems.create(data, actor);          Toast.show('Item added.',   'success'); }

    Modal.close();
    render();
  }

  function applyFilter(resetPage = false, calFilter = '') {
    if (resetPage) Paginator.resetPage('tandp');
    const q   = (document.getElementById('tp-search')?.value || '').toLowerCase().trim();
    const cat = document.getElementById('tp-category')?.value || '';
    const sta = document.getElementById('tp-status')?.value || calFilter;

    let list = TandPItems.all();
    if (q) list = list.filter(i => [i.itemCode||'',i.itemName||'',i.serialNumber||'',i.makeModel||''].some(f=>f.toLowerCase().includes(q)));
    if (cat) list = list.filter(i => i.category === cat);
    if (sta === 'EXPIRED') list = list.filter(isCalibrationExpired);
    else if (sta) list = list.filter(i => i.status === sta);

    list = SortTable.sort(list, 'tandp', 'itemCode');
    const { items } = Paginator.paginate(list, 'tandp');

    const tbody = document.getElementById('tp-tbody');
    if (!tbody) return;
    if (items.length === 0) { tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted">No items found.</td></tr>'; return; }
    tbody.innerHTML = items.map(item => `
      <tr ${isCalibrationExpired(item) ? 'style="background:rgba(239,68,68,.05)"' : ''}>
        <td>${item.itemCode || '—'}</td>
        <td>${item.itemName}</td>
        <td>${catLabel(item.category)}</td>
        <td>${item.serialNumber || '—'}</td>
        <td>${statusBadge(item.status)}</td>
        <td>${calibrationStatus(item)}</td>
        <td>${item.location || '—'}</td>
        <td>${item.assignedTo || '—'}</td>
        <td style="white-space:nowrap">
          <button class="btn btn-xs btn-secondary" onclick="ViewTandPInventory.renderDetail('${item.id}')">View</button>
          <button class="btn btn-xs btn-secondary" onclick="ViewTandPInventory.openEdit('${item.id}')">Edit</button>
          <button class="btn btn-xs btn-danger"    onclick="ViewTandPInventory.confirmDelete('${item.id}')">Del</button>
        </td>
      </tr>`).join('');

    const pag = document.getElementById('tp-pagination');
    if (pag) pag.innerHTML = Paginator.renderBar(Paginator.paginate(list,'tandp'), 'tandp', 'ViewTandPInventory.applyFilter');
  }

  function confirmDelete(id) {
    const item = TandPItems.find(id);
    if (!item) return;
    Modal.open('Confirm Delete', `
      <p>Delete <strong>${item.itemName}</strong> (${item.itemCode || id})?</p>
      <div style="display:flex;justify-content:flex-end;gap:.75rem;margin-top:1rem">
        <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger"    onclick="ViewTandPInventory._doDelete('${id}')">Delete</button>
      </div>`);
  }

  function _doDelete(id) {
    TandPItems.delete(id, Auth.session()?.email || 'system');
    Modal.close();
    Toast.show('Item deleted.', 'success');
    render();
  }

  return { render, renderDetail, openAdd, openEdit, save, applyFilter, confirmDelete, _doDelete, _toggleCalFields, checkCalibrationGate };
})();
