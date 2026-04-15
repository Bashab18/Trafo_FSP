/**
 * foundationcheck.js — Foundation Inspection Checks
 * Covers: pre-placement flatness/rail checks and pre-cooler installation checks.
 * Source: Service Software Development Rev 1 spec.
 */

const ViewFoundationCheck = (() => {

  const CHECK_TYPES = [
    { value: 'PRE_PLACEMENT',       label: 'Pre-Placement Check',       seq: 1 },
    { value: 'PRE_COOLER_ERECTION', label: 'Pre-Cooler Installation Check', seq: 2 },
  ];

  const PLACEMENT_TYPES = [
    { value: 'FIXED',  label: 'Fixed (No Rollers)' },
    { value: 'ROLLER', label: 'Roller-Based'        },
  ];

  const STATUS_MAP = {
    PASS: 'badge-green', FAIL: 'badge-red', PENDING: 'badge-yellow', OBSERVATION: 'badge-orange',
  };

  function typeMeta(v)  { return CHECK_TYPES.find(t => t.value === v) || { label: v }; }
  function statusBadge(s) { return `<span class="badge ${STATUS_MAP[s] || 'badge-gray'}">${s}</span>`; }

  /* ── Domain helpers ──────────────────────────────────────────── */
  const FoundationChecks = {
    all()             { return DB.all('foundationChecks').sort((a,b) => b.checkDate.localeCompare(a.checkDate)); },
    find(id)          { return DB.find('foundationChecks', id); },
    byTransformer(tid){ return DB.filter('foundationChecks', c => c.transformerId === tid); },
    byWorkOrder(woid) { return DB.filter('foundationChecks', c => c.workOrderId === woid); },
    create(data, actor){ const r = DB.insert('foundationChecks', data); DB.audit(actor,'FoundationCheck',r.id,'CREATE',null,r); return r; },
    update(id,patch,actor){ const p=DB.find('foundationChecks',id); const r=DB.update('foundationChecks',id,patch); DB.audit(actor,'FoundationCheck',id,'UPDATE',p,r); return r; },
    delete(id,actor){ const p=DB.find('foundationChecks',id); DB.audit(actor,'FoundationCheck',id,'DELETE',p,null); return DB.delete('foundationChecks',id); },
  };

  /* ── Render main list ────────────────────────────────────────── */
  function render(transformerId) {
    if (transformerId) { renderForTransformer(transformerId); return; }
    renderPicker();
  }

  function renderPicker() {
    setBreadcrumb([{ label: 'Foundation Checks' }]);
    const allChecks = FoundationChecks.all();

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Foundation Checks</h2>
          <div class="page-sub">Foundation flatness, rail alignment, and erection prerequisites</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="ViewFoundationCheck.openAdd()">+ New Check</button>
        </div>
      </div>

      <!-- Summary cards -->
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:1rem;margin-bottom:1.5rem">
        ${CHECK_TYPES.map(type => {
          const cnt   = allChecks.filter(c => c.checkType === type.value).length;
          const fails = allChecks.filter(c => c.checkType === type.value && c.overallStatus === 'FAIL').length;
          return `<div class="card" style="padding:1rem">
            <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase;letter-spacing:.04em">${type.label}</div>
            <div style="font-size:1.75rem;font-weight:800;color:var(--gray-900);margin:.25rem 0">${cnt}</div>
            ${fails > 0 ? `<span class="badge badge-red">${fails} failed</span>` : `<span class="badge badge-green">All OK</span>`}
          </div>`;
        }).join('')}
      </div>

      <!-- Filter bar -->
      <div class="filter-bar">
        <input type="search" id="fc-search" placeholder="Search transformer or location…"
          oninput="ViewFoundationCheck.applyFilter()" style="min-width:220px">
        <select id="fc-type" onchange="ViewFoundationCheck.applyFilter()">
          <option value="">All Check Types</option>
          ${CHECK_TYPES.map(t => `<option value="${t.value}">${t.label}</option>`).join('')}
        </select>
        <select id="fc-status" onchange="ViewFoundationCheck.applyFilter()">
          <option value="">All Statuses</option>
          <option value="PASS">Pass</option>
          <option value="FAIL">Fail</option>
          <option value="OBSERVATION">Observation</option>
          <option value="PENDING">Pending</option>
        </select>
      </div>

      <div class="card" style="padding:0;overflow:hidden">
        <div class="table-wrap" style="margin:0">
          <table>
            <thead><tr>
              ${SortTable.th('foundchecks','checkDate','Date')}
              <th>Transformer</th>
              ${SortTable.th('foundchecks','checkType','Check Type')}
              <th>Placement</th>
              <th>Flatness (mm)</th>
              <th>Rail Align (mm)</th>
              ${SortTable.th('foundchecks','overallStatus','Status')}
              <th>Checked By</th>
              <th></th>
            </tr></thead>
            <tbody id="fc-tbody"><tr><td colspan="9" class="text-center text-muted">Loading…</td></tr></tbody>
          </table>
        </div>
        <div id="fc-pagination"></div>
      </div>`);

    applyFilter();
  }

  function renderForTransformer(tid) {
    const t = Transformers.find(tid);
    if (!t) { renderMain('<div class="alert alert-danger">Transformer not found.</div>'); return; }
    setBreadcrumb([{ label: 'Transformers', href: '/transformers' }, { label: t.tagNumber, href: `/transformers/${tid}` }, { label: 'Foundation Checks' }]);
    const checks = FoundationChecks.byTransformer(tid);
    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Foundation Checks — ${t.tagNumber}</h2>
          <div class="page-sub">${checks.length} record${checks.length !== 1 ? 's' : ''}</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="ViewFoundationCheck.openAdd('${tid}')">+ New Check</button>
        </div>
      </div>
      <div class="card" style="padding:0;overflow:hidden">
        <div class="table-wrap" style="margin:0">
          <table>
            <thead><tr>
              <th>Date</th><th>Check Type</th><th>Placement</th>
              <th>Flatness (mm)</th><th>Rail Align (mm)</th><th>Level (mm)</th>
              <th>Status</th><th></th>
            </tr></thead>
            <tbody>
              ${checks.length === 0 ? '<tr><td colspan="8" class="text-center text-muted">No records yet.</td></tr>' :
                checks.map(c => `<tr>
                  <td>${Fmt.date(c.checkDate)}</td>
                  <td>${typeMeta(c.checkType).label}</td>
                  <td>${PLACEMENT_TYPES.find(p=>p.value===c.placementType)?.label || c.placementType || '—'}</td>
                  <td>${c.flatnessMm ?? '—'}</td>
                  <td>${c.railAlignMm ?? '—'}</td>
                  <td>${c.railLevelMm ?? '—'}</td>
                  <td>${statusBadge(c.overallStatus)}</td>
                  <td><button class="btn btn-xs btn-secondary" onclick="ViewFoundationCheck.renderDetail('${c.id}')">View</button></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`);
  }

  /* ── Detail view ─────────────────────────────────────────────── */
  function renderDetail(id) {
    const c = FoundationChecks.find(id);
    if (!c) { Toast.show('Record not found.', 'error'); return; }
    const t = Transformers.find(c.transformerId);
    setBreadcrumb([
      { label: 'Foundation Checks', href: '/foundation-checks' },
      { label: `${typeMeta(c.checkType).label} — ${Fmt.date(c.checkDate)}` },
    ]);
    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">${typeMeta(c.checkType).label}</h2>
          <div class="page-sub">${t?.tagNumber || '—'} · ${Fmt.date(c.checkDate)}</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" onclick="ViewFoundationCheck.openEdit('${id}')">Edit</button>
          <button class="btn btn-danger"    onclick="ViewFoundationCheck.confirmDelete('${id}')">Delete</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
        <!-- Overview -->
        <div class="card">
          <div class="card-header"><h3 class="card-title">Overview</h3></div>
          <div class="card-body">
            ${kv('Check Type',    typeMeta(c.checkType).label)}
            ${kv('Transformer',   t?.tagNumber || '—')}
            ${kv('Check Date',    Fmt.date(c.checkDate))}
            ${kv('Placement Type', PLACEMENT_TYPES.find(p=>p.value===c.placementType)?.label || '—')}
            ${kv('Overall Status', statusBadge(c.overallStatus))}
            ${kv('Checked By',   c.checkedBy || '—')}
          </div>
        </div>

        <!-- Measurements -->
        <div class="card">
          <div class="card-header"><h3 class="card-title">Measurements</h3></div>
          <div class="card-body">
            ${kv('Foundation Flatness',  c.flatnessMm != null ? c.flatnessMm + ' mm' : '—')}
            ${kv('Rail Alignment',       c.railAlignMm != null ? c.railAlignMm + ' mm' : '—')}
            ${kv('Rail Level',           c.railLevelMm != null ? c.railLevelMm + ' mm' : '—')}
            ${kv('Surface Condition',    c.surfaceCondition || '—')}
            ${kv('Drain Pit Clear',      c.drainPitClear != null ? (c.drainPitClear ? 'Yes' : 'No') : '—')}
            ${kv('Anchor Bolts OK',      c.anchorBoltsOk != null ? (c.anchorBoltsOk ? 'Yes' : 'No') : '—')}
          </div>
        </div>

        <!-- Earthing & Civil -->
        <div class="card">
          <div class="card-header"><h3 class="card-title">Civil & Earthing</h3></div>
          <div class="card-body">
            ${kv('Earth Pit Ready',        c.earthPitReady != null ? (c.earthPitReady ? 'Yes' : 'No') : '—')}
            ${kv('Cable Trench Clear',     c.cableTrenchClear != null ? (c.cableTrenchClear ? 'Yes' : 'No') : '—')}
            ${kv('Firewall Erected',       c.firewallErected != null ? (c.firewallErected ? 'Yes' : 'No') : '—')}
            ${kv('Oil Containment Ready',  c.oilContainmentReady != null ? (c.oilContainmentReady ? 'Yes' : 'No') : '—')}
          </div>
        </div>

        <!-- Notes -->
        <div class="card">
          <div class="card-header"><h3 class="card-title">Notes &amp; Observations</h3></div>
          <div class="card-body">
            <p style="margin:0;white-space:pre-wrap">${c.notes || 'No notes.'}</p>
          </div>
        </div>
      </div>`);
  }

  function kv(label, val) {
    return `<div style="display:flex;justify-content:space-between;padding:.35rem 0;border-bottom:1px solid var(--gray-100)">
      <span style="color:var(--gray-500);font-size:.875rem">${label}</span>
      <span style="font-weight:500;font-size:.875rem">${val}</span>
    </div>`;
  }

  /* ── Add / Edit modal ────────────────────────────────────────── */
  function openAdd(transformerId) {
    const wos  = transformerId ? _loadWOs(transformerId) : [];
    const tOpts = Transformers.all().map(t => `<option value="${t.id}" ${t.id===transformerId?'selected':''}>${t.tagNumber} — ${t.serialNumber}</option>`).join('');

    Modal.open('New Foundation Check', `
      <form id="fc-form" onsubmit="ViewFoundationCheck.save(event)" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem">

        <div class="form-group" style="grid-column:1/2">
          <label>Transformer *</label>
          <select id="fc-transformerId" required onchange="ViewFoundationCheck._loadWOs(this.value)">${tOpts}</select>
        </div>
        <div class="form-group">
          <label>Work Order</label>
          <select id="fc-workOrderId">
            <option value="">— none —</option>
            ${wos.map(w=>`<option value="${w.id}">${w.workOrderCode}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Check Type *</label>
          <select id="fc-checkType" required>
            ${CHECK_TYPES.map(t=>`<option value="${t.value}">${t.label}</option>`).join('')}
          </select>
        </div>

        <div class="form-group">
          <label>Check Date *</label>
          <input type="date" id="fc-checkDate" required value="${new Date().toISOString().slice(0,10)}">
        </div>
        <div class="form-group">
          <label>Placement Type</label>
          <select id="fc-placementType">
            ${PLACEMENT_TYPES.map(p=>`<option value="${p.value}">${p.label}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Checked By</label>
          <input type="text" id="fc-checkedBy" placeholder="Engineer name">
        </div>

        <div style="grid-column:1/-1"><div class="form-section-title">Foundation Measurements</div></div>

        <div class="form-group">
          <label>Foundation Flatness (mm)</label>
          <input type="number" id="fc-flatnessMm" step="0.1" placeholder="max deviation from level">
        </div>
        <div class="form-group">
          <label>Rail Alignment (mm)</label>
          <input type="number" id="fc-railAlignMm" step="0.1" placeholder="roller-based only">
        </div>
        <div class="form-group">
          <label>Rail Level (mm)</label>
          <input type="number" id="fc-railLevelMm" step="0.1" placeholder="roller-based only">
        </div>

        <div class="form-group">
          <label>Surface Condition</label>
          <select id="fc-surfaceCondition">
            <option value="">— select —</option>
            <option value="DRY_CLEAN">Dry &amp; Clean</option>
            <option value="DAMP">Damp</option>
            <option value="WET">Wet</option>
            <option value="CRACKED">Cracked / Damaged</option>
          </select>
        </div>
        <div class="form-group" style="grid-column:2/4;display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <label style="display:flex;align-items:center;gap:.5rem;font-weight:400;cursor:pointer">
            <input type="checkbox" id="fc-drainPitClear"> Drain Pit Clear
          </label>
          <label style="display:flex;align-items:center;gap:.5rem;font-weight:400;cursor:pointer">
            <input type="checkbox" id="fc-anchorBoltsOk"> Anchor Bolts OK
          </label>
        </div>

        <div style="grid-column:1/-1"><div class="form-section-title">Civil &amp; Earthing</div></div>

        <div style="grid-column:1/-1;display:grid;grid-template-columns:repeat(4,1fr);gap:1rem">
          <label style="display:flex;align-items:center;gap:.5rem;font-weight:400;cursor:pointer">
            <input type="checkbox" id="fc-earthPitReady"> Earth Pit Ready
          </label>
          <label style="display:flex;align-items:center;gap:.5rem;font-weight:400;cursor:pointer">
            <input type="checkbox" id="fc-cableTrenchClear"> Cable Trench Clear
          </label>
          <label style="display:flex;align-items:center;gap:.5rem;font-weight:400;cursor:pointer">
            <input type="checkbox" id="fc-firewallErected"> Firewall Erected
          </label>
          <label style="display:flex;align-items:center;gap:.5rem;font-weight:400;cursor:pointer">
            <input type="checkbox" id="fc-oilContainmentReady"> Oil Containment Ready
          </label>
        </div>

        <div class="form-group" style="grid-column:1/-1">
          <label>Overall Status *</label>
          <select id="fc-overallStatus" required>
            <option value="PENDING">Pending</option>
            <option value="PASS">Pass</option>
            <option value="OBSERVATION">Observation</option>
            <option value="FAIL">Fail</option>
          </select>
        </div>

        <div class="form-group" style="grid-column:1/-1">
          <label>Notes / Observations</label>
          <textarea id="fc-notes" rows="3" placeholder="Any observations or remediation actions…"></textarea>
        </div>

        <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:.75rem">
          <button type="button" class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Check</button>
        </div>
      </form>`);
  }

  function openEdit(id) {
    const c = FoundationChecks.find(id);
    if (!c) { Toast.show('Record not found.', 'error'); return; }
    openAdd(c.transformerId);
    // pre-fill after modal renders
    setTimeout(() => {
      ['transformerId','workOrderId','checkType','checkDate','placementType','checkedBy',
       'flatnessMm','railAlignMm','railLevelMm','surfaceCondition','overallStatus','notes'].forEach(f => {
        const el = document.getElementById('fc-'+f);
        if (el) el.value = c[f] ?? '';
      });
      ['drainPitClear','anchorBoltsOk','earthPitReady','cableTrenchClear','firewallErected','oilContainmentReady'].forEach(f => {
        const el = document.getElementById('fc-'+f);
        if (el) el.checked = !!c[f];
      });
      const form = document.getElementById('fc-form');
      if (form) form.dataset.editId = id;
    }, 50);
  }

  function save(e) {
    e.preventDefault();
    const editId = document.getElementById('fc-form')?.dataset?.editId;
    const actor  = Auth.session()?.email || 'system';

    const data = {
      transformerId:      document.getElementById('fc-transformerId')?.value,
      workOrderId:        document.getElementById('fc-workOrderId')?.value || null,
      checkType:          document.getElementById('fc-checkType')?.value,
      checkDate:          document.getElementById('fc-checkDate')?.value,
      placementType:      document.getElementById('fc-placementType')?.value,
      checkedBy:          document.getElementById('fc-checkedBy')?.value.trim(),
      flatnessMm:         parseFloat(document.getElementById('fc-flatnessMm')?.value) || null,
      railAlignMm:        parseFloat(document.getElementById('fc-railAlignMm')?.value) || null,
      railLevelMm:        parseFloat(document.getElementById('fc-railLevelMm')?.value) || null,
      surfaceCondition:   document.getElementById('fc-surfaceCondition')?.value || null,
      drainPitClear:      document.getElementById('fc-drainPitClear')?.checked,
      anchorBoltsOk:      document.getElementById('fc-anchorBoltsOk')?.checked,
      earthPitReady:      document.getElementById('fc-earthPitReady')?.checked,
      cableTrenchClear:   document.getElementById('fc-cableTrenchClear')?.checked,
      firewallErected:    document.getElementById('fc-firewallErected')?.checked,
      oilContainmentReady: document.getElementById('fc-oilContainmentReady')?.checked,
      overallStatus:      document.getElementById('fc-overallStatus')?.value,
      notes:              document.getElementById('fc-notes')?.value.trim(),
    };

    const errors = Validate.check(data, {
      transformerId: [Validate.required('Transformer')],
      checkType:     [Validate.required('Check Type')],
      checkDate:     [Validate.required('Check Date')],
    });
    if (errors) { Validate.showErrors(errors, document.getElementById('fc-form')); return; }

    if (editId) { FoundationChecks.update(editId, data, actor); Toast.show('Foundation check updated.', 'success'); }
    else        { FoundationChecks.create(data, actor);         Toast.show('Foundation check saved.',   'success'); }

    Modal.close();
    renderPicker();
  }

  function applyFilter(resetPage = false) {
    if (resetPage) Paginator.resetPage('foundchecks');
    const q       = (document.getElementById('fc-search')?.value || '').toLowerCase().trim();
    const typeVal = document.getElementById('fc-type')?.value  || '';
    const statVal = document.getElementById('fc-status')?.value || '';

    let list = FoundationChecks.all();
    if (q) {
      list = list.filter(c => {
        const t = Transformers.find(c.transformerId);
        return [t?.tagNumber||'', t?.serialNumber||''].some(f => f.toLowerCase().includes(q));
      });
    }
    if (typeVal) list = list.filter(c => c.checkType === typeVal);
    if (statVal) list = list.filter(c => c.overallStatus === statVal);

    list = SortTable.sort(list, 'foundchecks', 'checkDate');
    const { items, total } = Paginator.paginate(list, 'foundchecks');
    renderTable(items, total);

    const pag = document.getElementById('fc-pagination');
    if (pag) pag.innerHTML = Paginator.renderBar(Paginator.paginate(list,'foundchecks'), 'foundchecks', 'ViewFoundationCheck.applyFilter');
  }

  function renderTable(list, total) {
    const tbody = document.getElementById('fc-tbody');
    if (!tbody) return;
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted">No foundation checks found.</td></tr>';
      return;
    }
    tbody.innerHTML = list.map(c => {
      const t = Transformers.find(c.transformerId);
      return `<tr>
        <td>${Fmt.date(c.checkDate)}</td>
        <td>${t?.tagNumber || '—'}</td>
        <td>${typeMeta(c.checkType).label}</td>
        <td>${PLACEMENT_TYPES.find(p=>p.value===c.placementType)?.label || c.placementType || '—'}</td>
        <td>${c.flatnessMm != null ? c.flatnessMm + ' mm' : '—'}</td>
        <td>${c.railAlignMm != null ? c.railAlignMm + ' mm' : '—'}</td>
        <td>${statusBadge(c.overallStatus)}</td>
        <td>${c.checkedBy || '—'}</td>
        <td style="white-space:nowrap">
          <button class="btn btn-xs btn-secondary" onclick="ViewFoundationCheck.renderDetail('${c.id}')">View</button>
          <button class="btn btn-xs btn-secondary" onclick="ViewFoundationCheck.openEdit('${c.id}')">Edit</button>
          <button class="btn btn-xs btn-danger"    onclick="ViewFoundationCheck.confirmDelete('${c.id}')">Del</button>
        </td>
      </tr>`;
    }).join('');
  }

  function confirmDelete(id) {
    const c = FoundationChecks.find(id);
    if (!c) return;
    Modal.open('Confirm Delete', `
      <p>Delete foundation check <strong>${typeMeta(c.checkType).label}</strong> on <strong>${Fmt.date(c.checkDate)}</strong>?</p>
      <p class="text-muted" style="font-size:.875rem">This action cannot be undone.</p>
      <div style="display:flex;justify-content:flex-end;gap:.75rem;margin-top:1rem">
        <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger"    onclick="ViewFoundationCheck._doDelete('${id}')">Delete</button>
      </div>`);
  }

  function _doDelete(id) {
    const actor = Auth.session()?.email || 'system';
    FoundationChecks.delete(id, actor);
    Modal.close();
    Toast.show('Foundation check deleted.', 'success');
    renderPicker();
  }

  function _loadWOs(transformerId) {
    const wos = transformerId ? WorkOrders.all().filter(w => w.transformerId === transformerId) : [];
    const sel = document.getElementById('fc-workOrderId');
    if (sel) {
      sel.innerHTML = '<option value="">— none —</option>' + wos.map(w=>`<option value="${w.id}">${w.workOrderCode}</option>`).join('');
    }
    return wos;
  }

  return { render, renderDetail, renderPicker, renderForTransformer, openAdd, openEdit, save, applyFilter, confirmDelete, _doDelete, _loadWOs };
})();
