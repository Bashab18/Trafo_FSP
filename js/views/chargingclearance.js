/**
 * chargingclearance.js — Charging Clearance Gate
 * A pre-energization prerequisite checklist. ALL items must be checked PASS
 * before the clearance can be issued. Issuing date/time is recorded.
 * Source: Service Software Development Rev 1 spec.
 */

const ViewChargingClearance = (() => {

  const CHECKLIST_ITEMS = [
    { key: 'tankChecksDone',       label: 'All tank checks completed and passed' },
    { key: 'foundationChecksDone', label: 'Foundation checks completed and passed' },
    { key: 'oilFilledVerified',    label: 'Oil filled and BDV ≥ 60 kV verified' },
    { key: 'nitrogenRelieved',     label: 'Nitrogen pressure relieved to ambient' },
    { key: 'bushingsInstalled',    label: 'All bushings installed and torqued' },
    { key: 'coolerConnected',      label: 'Cooler bank connected and tested' },
    { key: 'buchholzPrimed',       label: 'Buchholz relay primed and vented' },
    { key: 'oltcOilFilled',        label: 'OLTC compartment oil filled and BDV OK' },
    { key: 'earthingConnected',    label: 'HV/LV/Tank earthing connected' },
    { key: 'relaySettingsDone',    label: 'Protection relay settings applied and tested' },
    { key: 'ptwIssued',            label: 'Permit to Work (PTW) issued and active' },
    { key: 'calibrationValid',     label: 'All test instruments calibration valid' },
    { key: 'clearanceFromSafety',  label: 'Safety Officer clearance obtained' },
    { key: 'siteIsolated',         label: 'Site isolated, exclusion zone enforced' },
  ];

  const STATUS_MAP = {
    DRAFT:   'badge-gray',
    PENDING: 'badge-yellow',
    ISSUED:  'badge-green',
    REVOKED: 'badge-red',
  };

  function statusBadge(s) { return `<span class="badge ${STATUS_MAP[s] || 'badge-gray'}">${s}</span>`; }

  /* ── Domain helpers ──────────────────────────────────────────── */
  const ChargingClearances = {
    all()             { return DB.all('chargingClearances').sort((a,b) => b.createdAt.localeCompare(a.createdAt)); },
    find(id)          { return DB.find('chargingClearances', id); },
    byTransformer(tid){ return DB.filter('chargingClearances', c => c.transformerId === tid); },
    byWorkOrder(woid) { return DB.filter('chargingClearances', c => c.workOrderId === woid); },
    create(data, actor){ const r = DB.insert('chargingClearances', { ...data, createdAt: new Date().toISOString() }); DB.audit(actor,'ChargingClearance',r.id,'CREATE',null,r); return r; },
    update(id,patch,actor){ const p=DB.find('chargingClearances',id); const r=DB.update('chargingClearances',id,patch); DB.audit(actor,'ChargingClearance',id,'UPDATE',p,r); return r; },
    delete(id,actor){ const p=DB.find('chargingClearances',id); DB.audit(actor,'ChargingClearance',id,'DELETE',p,null); return DB.delete('chargingClearances',id); },
    issue(id,actor){
      const c = DB.find('chargingClearances', id);
      const allPassed = CHECKLIST_ITEMS.every(item => c[item.key]);
      if (!allPassed) { Toast.show('All checklist items must be checked before issuing clearance.', 'error'); return null; }
      const patch = { status: 'ISSUED', issuedAt: new Date().toISOString(), issuedBy: actor };
      const r = DB.update('chargingClearances', id, patch);
      DB.audit(actor,'ChargingClearance',id,'ISSUE',c,r);
      // Trigger warranty start date calculation
      _triggerWarrantyCalc(r.transformerId, r.issuedAt);
      return r;
    },
    revoke(id,reason,actor){
      const p = DB.find('chargingClearances',id);
      const r = DB.update('chargingClearances',id,{ status:'REVOKED', revokedAt:new Date().toISOString(), revokeReason:reason, revokedBy:actor });
      DB.audit(actor,'ChargingClearance',id,'REVOKE',p,r);
      return r;
    },
  };

  function _triggerWarrantyCalc(transformerId, issuedAt) {
    // If a warranty record exists for this transformer, auto-set startDate
    const warranties = DB.filter('warranties', w => w.transformerId === transformerId);
    warranties.forEach(w => {
      if (!w.startDate) {
        DB.update('warranties', w.id, { startDate: issuedAt.slice(0,10), autoStartSource: 'CHARGING_CLEARANCE' });
        Toast.show('Warranty start date auto-set from charging clearance.', 'info');
      }
    });
  }

  /* ── Render main list ────────────────────────────────────────── */
  function render(transformerId) {
    if (transformerId) { renderForTransformer(transformerId); return; }
    renderPicker();
  }

  function renderPicker() {
    setBreadcrumb([{ label: 'Charging Clearances' }]);
    const all = ChargingClearances.all();
    const issued  = all.filter(c => c.status === 'ISSUED').length;
    const pending = all.filter(c => c.status === 'PENDING' || c.status === 'DRAFT').length;
    const revoked = all.filter(c => c.status === 'REVOKED').length;

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Charging Clearances</h2>
          <div class="page-sub">Pre-energization gate — all checks must pass before clearance is issued</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="ViewChargingClearance.openAdd()">+ New Clearance</button>
        </div>
      </div>

      <!-- KPI row -->
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:1rem;margin-bottom:1.5rem">
        <div class="card" style="padding:1rem">
          <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase">Issued</div>
          <div style="font-size:1.75rem;font-weight:800;color:#16a34a">${issued}</div>
        </div>
        <div class="card" style="padding:1rem">
          <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase">Pending / Draft</div>
          <div style="font-size:1.75rem;font-weight:800;color:#d97706">${pending}</div>
        </div>
        <div class="card" style="padding:1rem">
          <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase">Revoked</div>
          <div style="font-size:1.75rem;font-weight:800;color:#dc2626">${revoked}</div>
        </div>
      </div>

      <!-- Filter bar -->
      <div class="filter-bar">
        <input type="search" id="cc-search" placeholder="Search transformer or clearance number…"
          oninput="ViewChargingClearance.applyFilter()" style="min-width:220px">
        <select id="cc-status" onchange="ViewChargingClearance.applyFilter()">
          <option value="">All Statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="PENDING">Pending</option>
          <option value="ISSUED">Issued</option>
          <option value="REVOKED">Revoked</option>
        </select>
      </div>

      <div class="card" style="padding:0;overflow:hidden">
        <div class="table-wrap" style="margin:0">
          <table>
            <thead><tr>
              ${SortTable.th('charging','clearanceNumber','Clearance #')}
              <th>Transformer</th>
              <th>Work Order</th>
              ${SortTable.th('charging','status','Status')}
              ${SortTable.th('charging','issuedAt','Issued At')}
              <th>Issued By</th>
              <th>Checklist</th>
              <th></th>
            </tr></thead>
            <tbody id="cc-tbody"><tr><td colspan="8" class="text-center text-muted">Loading…</td></tr></tbody>
          </table>
        </div>
        <div id="cc-pagination"></div>
      </div>`);

    applyFilter();
  }

  function renderForTransformer(tid) {
    const t = Transformers.find(tid);
    if (!t) { renderMain('<div class="alert alert-danger">Transformer not found.</div>'); return; }
    setBreadcrumb([{ label:'Transformers', href:'/transformers' }, { label:t.tagNumber, href:`/transformers/${tid}` }, { label:'Charging Clearances' }]);
    const list = ChargingClearances.byTransformer(tid);
    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Charging Clearances — ${t.tagNumber}</h2>
          <div class="page-sub">${list.length} record${list.length!==1?'s':''}</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="ViewChargingClearance.openAdd('${tid}')">+ New Clearance</button>
        </div>
      </div>
      <div class="card" style="padding:0;overflow:hidden">
        <div class="table-wrap" style="margin:0">
          <table>
            <thead><tr><th>Clearance #</th><th>Status</th><th>Checklist</th><th>Issued At</th><th>Issued By</th><th></th></tr></thead>
            <tbody>
              ${list.length === 0 ? '<tr><td colspan="6" class="text-center text-muted">No clearances yet.</td></tr>' :
                list.map(c => {
                  const passed = CHECKLIST_ITEMS.filter(i => c[i.key]).length;
                  return `<tr>
                    <td>${c.clearanceNumber || '—'}</td>
                    <td>${statusBadge(c.status)}</td>
                    <td><span class="badge ${passed===CHECKLIST_ITEMS.length?'badge-green':'badge-yellow'}">${passed}/${CHECKLIST_ITEMS.length}</span></td>
                    <td>${c.issuedAt ? Fmt.datetime(c.issuedAt) : '—'}</td>
                    <td>${c.issuedBy || '—'}</td>
                    <td><button class="btn btn-xs btn-secondary" onclick="ViewChargingClearance.renderDetail('${c.id}')">View</button></td>
                  </tr>`;
                }).join('')}
            </tbody>
          </table>
        </div>
      </div>`);
  }

  /* ── Detail view ─────────────────────────────────────────────── */
  function renderDetail(id) {
    const c = ChargingClearances.find(id);
    if (!c) { Toast.show('Record not found.', 'error'); return; }
    const t  = Transformers.find(c.transformerId);
    const wo = WorkOrders.find(c.workOrderId);
    const passed = CHECKLIST_ITEMS.filter(i => c[i.key]).length;
    const allPassed = passed === CHECKLIST_ITEMS.length;
    setBreadcrumb([{ label:'Charging Clearances', href:'/charging-clearances' }, { label: c.clearanceNumber || id }]);

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Charging Clearance ${c.clearanceNumber || ''}</h2>
          <div class="page-sub">${t?.tagNumber || '—'} · ${statusBadge(c.status)}</div>
        </div>
        <div class="page-actions">
          ${c.status !== 'ISSUED' && c.status !== 'REVOKED' ? `
            <button class="btn btn-secondary" onclick="ViewChargingClearance.openEdit('${id}')">Edit</button>
            <button class="btn btn-primary ${allPassed?'':'btn-disabled'}"
              onclick="ViewChargingClearance.issueNow('${id}')"
              ${allPassed?'':'disabled title="All checklist items must pass first"'}>
              Issue Clearance
            </button>` : ''}
          ${c.status === 'ISSUED' ? `
            <button class="btn btn-danger" onclick="ViewChargingClearance.revokeModal('${id}')">Revoke</button>` : ''}
          <button class="btn btn-secondary" onclick="ViewChargingClearance.confirmDelete('${id}')">Delete</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
        <!-- Info -->
        <div class="card">
          <div class="card-header"><h3 class="card-title">Clearance Info</h3></div>
          <div class="card-body">
            ${kv('Clearance #', c.clearanceNumber || '—')}
            ${kv('Transformer', t?.tagNumber || '—')}
            ${kv('Work Order',  wo?.workOrderCode || '—')}
            ${kv('Status',      statusBadge(c.status))}
            ${kv('Issued At',   c.issuedAt ? Fmt.datetime(c.issuedAt) : '—')}
            ${kv('Issued By',   c.issuedBy || '—')}
            ${c.revokeReason ? kv('Revoke Reason', c.revokeReason) : ''}
          </div>
        </div>

        <!-- Checklist progress -->
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Checklist Progress</h3>
            <span class="badge ${allPassed?'badge-green':'badge-yellow'}">${passed}/${CHECKLIST_ITEMS.length} passed</span>
          </div>
          <div class="card-body" style="padding:.5rem 1rem">
            ${CHECKLIST_ITEMS.map(item => `
              <div style="display:flex;align-items:center;gap:.6rem;padding:.35rem 0;border-bottom:1px solid var(--gray-100)">
                <span style="color:${c[item.key]?'#16a34a':'#9ca3af'};font-size:1rem">${c[item.key]?'✓':'○'}</span>
                <span style="font-size:.875rem;color:${c[item.key]?'var(--gray-900)':'var(--gray-500)'}">${item.label}</span>
              </div>`).join('')}
          </div>
        </div>

        ${c.notes ? `<div class="card" style="grid-column:1/-1">
          <div class="card-header"><h3 class="card-title">Notes</h3></div>
          <div class="card-body"><p style="margin:0;white-space:pre-wrap">${c.notes}</p></div>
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
  function openAdd(transformerId) {
    const tOpts = Transformers.all().map(t => `<option value="${t.id}" ${t.id===transformerId?'selected':''}>${t.tagNumber} — ${t.serialNumber}</option>`).join('');
    const num   = 'CC-' + String(ChargingClearances.all().length + 1).padStart(4, '0');

    Modal.open('New Charging Clearance', `
      <form id="cc-form" onsubmit="ViewChargingClearance.save(event)" style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
        <div class="form-group">
          <label>Clearance Number</label>
          <input type="text" id="cc-clearanceNumber" value="${num}" placeholder="Auto-generated">
        </div>
        <div class="form-group">
          <label>Transformer *</label>
          <select id="cc-transformerId" required onchange="ViewChargingClearance._loadWOs(this.value)">${tOpts}</select>
        </div>
        <div class="form-group">
          <label>Work Order</label>
          <select id="cc-workOrderId">
            <option value="">— none —</option>
            ${transformerId ? WorkOrders.all().filter(w=>w.transformerId===transformerId).map(w=>`<option value="${w.id}">${w.workOrderCode}</option>`).join('') : ''}
          </select>
        </div>
        <div class="form-group">
          <label>Status</label>
          <select id="cc-status">
            <option value="DRAFT">Draft</option>
            <option value="PENDING">Pending</option>
          </select>
        </div>

        <div style="grid-column:1/-1"><div class="form-section-title">Prerequisite Checklist</div></div>
        <div style="grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;gap:.4rem">
          ${CHECKLIST_ITEMS.map(item => `
            <label style="display:flex;align-items:flex-start;gap:.5rem;font-weight:400;cursor:pointer;padding:.3rem .4rem;border-radius:.25rem;border:1px solid var(--gray-200)">
              <input type="checkbox" id="cc-${item.key}" style="margin-top:2px;flex-shrink:0">
              <span style="font-size:.8125rem">${item.label}</span>
            </label>`).join('')}
        </div>

        <div class="form-group" style="grid-column:1/-1">
          <label>Notes</label>
          <textarea id="cc-notes" rows="3" placeholder="Additional notes or conditions…"></textarea>
        </div>

        <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:.75rem">
          <button type="button" class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save</button>
        </div>
      </form>`);
  }

  function openEdit(id) {
    const c = ChargingClearances.find(id);
    if (!c) return;
    openAdd(c.transformerId);
    setTimeout(() => {
      ['clearanceNumber','transformerId','workOrderId','status','notes'].forEach(f => {
        const el = document.getElementById('cc-'+f);
        if (el) el.value = c[f] ?? '';
      });
      CHECKLIST_ITEMS.forEach(item => {
        const el = document.getElementById('cc-'+item.key);
        if (el) el.checked = !!c[item.key];
      });
      const form = document.getElementById('cc-form');
      if (form) form.dataset.editId = id;
    }, 50);
  }

  function save(e) {
    e.preventDefault();
    const editId = document.getElementById('cc-form')?.dataset?.editId;
    const actor  = Auth.session()?.email || 'system';

    const checklistData = {};
    CHECKLIST_ITEMS.forEach(item => {
      checklistData[item.key] = document.getElementById('cc-'+item.key)?.checked || false;
    });

    const data = {
      clearanceNumber: document.getElementById('cc-clearanceNumber')?.value.trim(),
      transformerId:   document.getElementById('cc-transformerId')?.value,
      workOrderId:     document.getElementById('cc-workOrderId')?.value || null,
      status:          document.getElementById('cc-status')?.value || 'DRAFT',
      notes:           document.getElementById('cc-notes')?.value.trim(),
      ...checklistData,
    };

    const errors = Validate.check(data, { transformerId: [Validate.required('Transformer')] });
    if (errors) { Validate.showErrors(errors, document.getElementById('cc-form')); return; }

    if (editId) { ChargingClearances.update(editId, data, actor); Toast.show('Clearance updated.', 'success'); }
    else        { ChargingClearances.create(data, actor);          Toast.show('Clearance saved.',   'success'); }

    Modal.close();
    renderPicker();
  }

  function issueNow(id) {
    const actor = Auth.session()?.email || 'system';
    const r = ChargingClearances.issue(id, actor);
    if (r) { Toast.show('Charging clearance issued.', 'success'); renderDetail(id); }
  }

  function revokeModal(id) {
    Modal.open('Revoke Clearance', `
      <p>Provide a reason for revoking this charging clearance:</p>
      <div class="form-group">
        <label>Reason *</label>
        <textarea id="revoke-reason" rows="3" required placeholder="e.g. Protection relay settings changed…"></textarea>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:.75rem;margin-top:1rem">
        <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger"    onclick="ViewChargingClearance._doRevoke('${id}')">Revoke</button>
      </div>`);
  }

  function _doRevoke(id) {
    const reason = document.getElementById('revoke-reason')?.value.trim();
    if (!reason) { Toast.show('Reason is required.', 'error'); return; }
    const actor = Auth.session()?.email || 'system';
    ChargingClearances.revoke(id, reason, actor);
    Modal.close();
    Toast.show('Clearance revoked.', 'success');
    renderDetail(id);
  }

  function applyFilter(resetPage = false) {
    if (resetPage) Paginator.resetPage('charging');
    const q   = (document.getElementById('cc-search')?.value || '').toLowerCase().trim();
    const sta = document.getElementById('cc-status')?.value || '';

    let list = ChargingClearances.all();
    if (q) list = list.filter(c => {
      const t = Transformers.find(c.transformerId);
      return [c.clearanceNumber||'', t?.tagNumber||''].some(f => f.toLowerCase().includes(q));
    });
    if (sta) list = list.filter(c => c.status === sta);

    list = SortTable.sort(list, 'charging', 'createdAt');
    const { items, total } = Paginator.paginate(list, 'charging');

    const tbody = document.getElementById('cc-tbody');
    if (!tbody) return;

    if (items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">No clearances found.</td></tr>';
    } else {
      tbody.innerHTML = items.map(c => {
        const t  = Transformers.find(c.transformerId);
        const wo = WorkOrders.find(c.workOrderId);
        const passed = CHECKLIST_ITEMS.filter(i => c[i.key]).length;
        return `<tr>
          <td>${c.clearanceNumber || '—'}</td>
          <td>${t?.tagNumber || '—'}</td>
          <td>${wo?.workOrderCode || '—'}</td>
          <td>${statusBadge(c.status)}</td>
          <td>${c.issuedAt ? Fmt.datetime(c.issuedAt) : '—'}</td>
          <td>${c.issuedBy || '—'}</td>
          <td><span class="badge ${passed===CHECKLIST_ITEMS.length?'badge-green':'badge-yellow'}">${passed}/${CHECKLIST_ITEMS.length}</span></td>
          <td style="white-space:nowrap">
            <button class="btn btn-xs btn-secondary" onclick="ViewChargingClearance.renderDetail('${c.id}')">View</button>
            ${c.status !== 'ISSUED' && c.status !== 'REVOKED' ? `<button class="btn btn-xs btn-secondary" onclick="ViewChargingClearance.openEdit('${c.id}')">Edit</button>` : ''}
            <button class="btn btn-xs btn-danger" onclick="ViewChargingClearance.confirmDelete('${c.id}')">Del</button>
          </td>
        </tr>`;
      }).join('');
    }

    const pag = document.getElementById('cc-pagination');
    if (pag) pag.innerHTML = Paginator.renderBar(Paginator.paginate(list,'charging'), 'charging', 'ViewChargingClearance.applyFilter');
  }

  function confirmDelete(id) {
    const c = ChargingClearances.find(id);
    if (!c) return;
    Modal.open('Confirm Delete', `
      <p>Delete charging clearance <strong>${c.clearanceNumber || id}</strong>?</p>
      <div style="display:flex;justify-content:flex-end;gap:.75rem;margin-top:1rem">
        <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger"    onclick="ViewChargingClearance._doDelete('${id}')">Delete</button>
      </div>`);
  }

  function _doDelete(id) {
    const actor = Auth.session()?.email || 'system';
    ChargingClearances.delete(id, actor);
    Modal.close();
    Toast.show('Clearance deleted.', 'success');
    renderPicker();
  }

  function _loadWOs(transformerId) {
    const wos = WorkOrders.all().filter(w => w.transformerId === transformerId);
    const sel = document.getElementById('cc-workOrderId');
    if (sel) sel.innerHTML = '<option value="">— none —</option>' + wos.map(w=>`<option value="${w.id}">${w.workOrderCode}</option>`).join('');
    return wos;
  }

  return { render, renderDetail, renderPicker, renderForTransformer, openAdd, openEdit, save, issueNow, revokeModal, _doRevoke, applyFilter, confirmDelete, _doDelete, _loadWOs };
})();
