/**
 * postcharging.js — Post-Charging & Post-Loading Checks
 * Records observations after energization and after load is applied.
 * Source: Service Software Development Rev 1 spec.
 */

const ViewPostCharging = globalThis.ViewPostCharging = (() => {

  const CHECK_TYPES = [
    { value: 'POST_CHARGING', label: 'Post-Charging Check',       seq: 1, desc: 'Immediately after energization' },
    { value: 'POST_LOADING',  label: 'Post-Loading Check',        seq: 2, desc: 'After rated load is applied' },
    { value: '24H_SOAK',      label: '24-Hour Soak Check',        seq: 3, desc: '24 hours after energization' },
    { value: '72H_SOAK',      label: '72-Hour Soak Check',        seq: 4, desc: '72 hours after energization' },
  ];

  const STATUS_MAP = {
    PASS: 'badge-green', FAIL: 'badge-red', PENDING: 'badge-yellow', OBSERVATION: 'badge-orange',
  };

  const canEditPC = () => Auth.canDo('addTestRecord');
  const canDelPC  = () => Auth.can(['ADMIN']);
  function typeMeta(v) { return CHECK_TYPES.find(t => t.value === v) || { label: v }; }
  function statusBadge(s) { return `<span class="badge ${STATUS_MAP[s] || 'badge-gray'}">${s}</span>`; }

  /* ── Domain helpers ──────────────────────────────────────────── */
  const PostChargingChecks = {
    all()             { return DB.all('postChargingChecks').sort((a,b) => String(b.checkDateTime || '').localeCompare(String(a.checkDateTime || ''))); },
    find(id)          { return DB.find('postChargingChecks', id); },
    byTransformer(tid){ return DB.filter('postChargingChecks', c => c.transformerId === tid); },
    byWorkOrder(woid) { return DB.filter('postChargingChecks', c => c.workOrderId === woid); },
    create(data,actor){ const r=DB.insert('postChargingChecks',data); DB.audit(actor,'PostChargingCheck',r.id,'CREATE',null,r); return r; },
    update(id,patch,actor){ const p=DB.find('postChargingChecks',id); const r=DB.update('postChargingChecks',id,patch); DB.audit(actor,'PostChargingCheck',id,'UPDATE',p,r); return r; },
    delete(id,actor){ const p=DB.find('postChargingChecks',id); DB.audit(actor,'PostChargingCheck',id,'DELETE',p,null); return DB.delete('postChargingChecks',id); },
  };

  /* ── Render ──────────────────────────────────────────────────── */
  function render(transformerId) {
    if (transformerId) { renderForTransformer(transformerId); return; }
    renderPicker();
  }

  function renderPicker() {
    setBreadcrumb([{ label: 'Post-Charging Checks' }]);
    const all = PostChargingChecks.all();

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Post-Charging &amp; Post-Loading Checks</h2>
          <div class="page-sub">Observations after energization and load application</div>
        </div>
        <div class="page-actions">
          ${canEditPC() ? `<button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewPostCharging.openAdd()`}">+ New Check</button>` : ''}
        </div>
      </div>

      <!-- Summary -->
      <div class="stats-grid csp-style-561f378bf0">
        ${CHECK_TYPES.map(type => {
          const cnt   = all.filter(c => c.checkType === type.value).length;
          const fails = all.filter(c => c.checkType === type.value && c.overallStatus === 'FAIL').length;
          return `<div class="stat-card">
            <div class="stat-label">${type.label}</div>
            <div class="stat-value">${cnt}</div>
            <div class="csp-style-e2f1e08b45">${type.desc}</div>
            ${fails > 0 ? `<span class="badge badge-red csp-style-4b4bfd433b">${fails} failed</span>` : ''}
          </div>`;
        }).join('')}
      </div>

      <div class="filter-bar">
        <input class="csp-style-5af557a50a" type="search" id="pc-search" placeholder="Search transformer tag…"
          data-csp-oninput="${sealDelegatedAction`ViewPostCharging.applyFilter()`}">
        <select id="pc-type" data-csp-onchange="${sealDelegatedAction`ViewPostCharging.applyFilter()`}">
          <option value="">All Check Types</option>
          ${CHECK_TYPES.map(t=>`<option value="${t.value}">${t.label}</option>`).join('')}
        </select>
        <select id="pc-status" data-csp-onchange="${sealDelegatedAction`ViewPostCharging.applyFilter()`}">
          <option value="">All Statuses</option>
          <option value="PASS">Pass</option><option value="FAIL">Fail</option>
          <option value="OBSERVATION">Observation</option><option value="PENDING">Pending</option>
        </select>
      </div>

      <div class="card csp-style-b9e7e46305">
        <div class="table-wrap csp-style-1169661891">
          <table>
            <thead><tr>
              <th>Date/Time</th>
              <th>Transformer</th>
              <th>Check Type</th>
              <th>HV Voltage (kV)</th>
              <th>Load (%)</th>
              <th>Buchholz</th>
              <th>Oil Temp (°C)</th>
              <th>Status</th>
              <th></th>
            </tr></thead>
            <tbody id="pc-tbody"><tr><td colspan="9" class="text-center text-muted">Loading…</td></tr></tbody>
          </table>
        </div>
        <div id="pc-pagination"></div>
      </div>`);

    applyFilter();
  }

  function renderForTransformer(tid) {
    const t = Transformers.find(tid);
    if (!t) { renderMain('<div class="alert alert-danger">Transformer not found.</div>'); return; }
    setBreadcrumb([{label:'Transformers',href:'/transformers'},{label:t.tagNumber,href:`/transformers/${tid}`},{label:'Post-Charging Checks'}]);
    const list = PostChargingChecks.byTransformer(tid);
    renderMain(`
      <div class="page-header">
        <div><h2 class="page-title">Post-Charging Checks — ${t.tagNumber}</h2></div>
        <div class="page-actions">
          ${canEditPC() ? `<button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewPostCharging.openAdd('${tid}')`}">+ New Check</button>` : ''}
        </div>
      </div>
      <div class="card csp-style-b9e7e46305">
        <div class="table-wrap csp-style-1169661891">
          <table>
            <thead><tr><th>Date/Time</th><th>Check Type</th><th>HV kV</th><th>Load %</th><th>Oil Temp °C</th><th>Status</th><th></th></tr></thead>
            <tbody>
              ${list.length===0?'<tr><td colspan="7" class="text-center text-muted">No records.</td></tr>':
                list.map(c=>`<tr>
                  <td>${Fmt.datetime(c.checkDateTime)}</td>
                  <td>${typeMeta(c.checkType).label}</td>
                  <td>${c.hvVoltageKv??'—'}</td>
                  <td>${c.loadPct??'—'}</td>
                  <td>${c.oilTempC??'—'}</td>
                  <td>${statusBadge(c.overallStatus)}</td>
                  <td><button class="btn btn-xs btn-secondary" data-csp-onclick="${sealDelegatedAction`ViewPostCharging.renderDetail('${c.id}')`}">View</button></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`);
  }

  /* ── Detail ──────────────────────────────────────────────────── */
  function renderDetail(id) {
    const c = PostChargingChecks.find(id);
    if (!c) { toast('Record not found.', 'error'); return; }
    const t = Transformers.find(c.transformerId);
    setBreadcrumb([{label:'Post-Charging Checks',href:'/post-charging'},{label:`${typeMeta(c.checkType).label}`}]);

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">${typeMeta(c.checkType).label}</h2>
          <div class="page-sub">${t?.tagNumber||'—'} · ${Fmt.datetime(c.checkDateTime)}</div>
        </div>
        <div class="page-actions">
          ${canEditPC() ? `<button class="btn btn-secondary" data-csp-onclick="${sealDelegatedAction`ViewPostCharging.openEdit('${id}')`}">Edit</button>` : ''}
          ${canDelPC() ? `<button class="btn btn-danger"    data-csp-onclick="${sealDelegatedAction`ViewPostCharging.confirmDelete('${id}')`}">Delete</button>` : ''}
        </div>
      </div>

      <div class="csp-style-f1117a4a4f">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Electrical Measurements</h3></div>
          <div class="card-body">
            ${kv('HV Voltage',     c.hvVoltageKv != null ? c.hvVoltageKv + ' kV' : '—')}
            ${kv('LV Voltage',     c.lvVoltageKv != null ? c.lvVoltageKv + ' kV' : '—')}
            ${kv('Load',           c.loadPct != null ? c.loadPct + ' %' : '—')}
            ${kv('Load Current HV', c.loadCurrentHvA != null ? c.loadCurrentHvA + ' A' : '—')}
            ${kv('Load Current LV', c.loadCurrentLvA != null ? c.loadCurrentLvA + ' A' : '—')}
            ${kv('OLTC Position',  c.oltcPosition ?? '—')}
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Thermal &amp; Oil</h3></div>
          <div class="card-body">
            ${kv('Oil Temperature',  c.oilTempC != null ? c.oilTempC + ' °C' : '—')}
            ${kv('Winding Temp HV',  c.windingTempHvC != null ? c.windingTempHvC + ' °C' : '—')}
            ${kv('Winding Temp LV',  c.windingTempLvC != null ? c.windingTempLvC + ' °C' : '—')}
            ${kv('Ambient Temp',     c.ambientTempC != null ? c.ambientTempC + ' °C' : '—')}
            ${kv('Oil Level',        c.oilLevelOk ? '<span class="badge badge-green">OK</span>' : '<span class="badge badge-red">Low</span>')}
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Protective Devices</h3></div>
          <div class="card-body">
            ${kv('Buchholz Alarm',   c.buchholzAlarm ? '<span class="badge badge-red">ALARM</span>' : '<span class="badge badge-green">Normal</span>')}
            ${kv('Buchholz Trip',    c.buchholzTrip ? '<span class="badge badge-red">TRIP</span>' : '<span class="badge badge-green">Normal</span>')}
            ${kv('OTI Alarm',        c.otiAlarm ? '<span class="badge badge-red">ALARM</span>' : '<span class="badge badge-green">Normal</span>')}
            ${kv('WTI Alarm',        c.wtiAlarm ? '<span class="badge badge-red">ALARM</span>' : '<span class="badge badge-green">Normal</span>')}
            ${kv('PRD Operated',     c.prdOperated ? '<span class="badge badge-red">YES</span>' : '<span class="badge badge-green">No</span>')}
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Visual &amp; Overall</h3></div>
          <div class="card-body">
            ${kv('Oil Leak Observed',    c.oilLeakObserved ? '<span class="badge badge-red">YES</span>' : '<span class="badge badge-green">None</span>')}
            ${kv('Abnormal Noise',       c.abnormalNoise ? '<span class="badge badge-red">YES</span>' : '<span class="badge badge-green">None</span>')}
            ${kv('Abnormal Vibration',   c.abnormalVibration ? '<span class="badge badge-red">YES</span>' : '<span class="badge badge-green">None</span>')}
            ${kv('Overall Status',       statusBadge(c.overallStatus))}
            ${kv('Checked By',           c.checkedBy || '—')}
          </div>
        </div>

        ${c.notes ? `<div class="card csp-style-068a8ddc17">
          <div class="card-header"><h3 class="card-title">Notes</h3></div>
          <div class="card-body"><p class="csp-style-5fac2a3318">${esc(c.notes)}</p></div>
        </div>` : ''}
      </div>`);
  }

  function kv(label, val) {
    return `<div class="csp-style-2a762785d8">
      <span class="csp-style-3dd4e0791a">${label}</span>
      <span class="csp-style-f8277db2d1">${val}</span>
    </div>`;
  }

  /* ── Add / Edit modal ────────────────────────────────────────── */
  function openAdd(transformerId) {
    if (!canEditPC()) { toast('Not permitted', 'error'); return; }
    const tOpts = Transformers.all().map(t=>`<option value="${t.id}" ${t.id===transformerId?'selected':''}>${t.tagNumber} — ${t.serialNumber}</option>`).join('');
    const nd    = new Date();
    nd.setMinutes(nd.getMinutes() - nd.getTimezoneOffset());
    const now   = nd.toISOString().slice(0,16);

    Modal.open('New Post-Charging Check', `
      <form class="csp-style-adcc843d5f" id="pc-form" data-csp-onsubmit="${sealDelegatedAction`ViewPostCharging.save(event)`}">

        <div class="form-group">
          <label for="pc-transformerId">Transformer *</label>
          <select id="pc-transformerId" required>${tOpts}</select>
        </div>
        <div class="form-group">
          <label for="pc-checkType">Check Type *</label>
          <select id="pc-checkType" required>
            ${CHECK_TYPES.map(t=>`<option value="${t.value}">${t.label}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="pc-checkDateTime">Date/Time *</label>
          <input type="datetime-local" id="pc-checkDateTime" required value="${now}">
        </div>

        <div class="csp-style-068a8ddc17"><div class="form-section-title">Electrical Measurements</div></div>

        <div class="form-group"><label for="pc-hvVoltageKv">HV Voltage (kV)</label><input type="number" id="pc-hvVoltageKv" step="0.1"></div>
        <div class="form-group"><label for="pc-lvVoltageKv">LV Voltage (kV)</label><input type="number" id="pc-lvVoltageKv" step="0.1"></div>
        <div class="form-group"><label for="pc-loadPct">Load (%)</label><input type="number" id="pc-loadPct" step="0.1" min="0" max="200"></div>
        <div class="form-group"><label for="pc-loadCurrentHvA">HV Load Current (A)</label><input type="number" id="pc-loadCurrentHvA" step="0.1"></div>
        <div class="form-group"><label for="pc-loadCurrentLvA">LV Load Current (A)</label><input type="number" id="pc-loadCurrentLvA" step="0.1"></div>
        <div class="form-group"><label for="pc-oltcPosition">OLTC Position</label><input type="number" id="pc-oltcPosition" min="1" max="33"></div>

        <div class="csp-style-068a8ddc17"><div class="form-section-title">Thermal &amp; Oil</div></div>

        <div class="form-group"><label for="pc-oilTempC">Oil Temperature (°C)</label><input type="number" id="pc-oilTempC" step="0.1"></div>
        <div class="form-group"><label for="pc-windingTempHvC">Winding Temp HV (°C)</label><input type="number" id="pc-windingTempHvC" step="0.1"></div>
        <div class="form-group"><label for="pc-windingTempLvC">Winding Temp LV (°C)</label><input type="number" id="pc-windingTempLvC" step="0.1"></div>
        <div class="form-group"><label for="pc-ambientTempC">Ambient Temp (°C)</label><input type="number" id="pc-ambientTempC" step="0.1"></div>

        <div class="csp-style-068a8ddc17"><div class="form-section-title">Protective Devices &amp; Visual</div></div>

        <div class="csp-style-a95f02a3e5">
          ${['oilLevelOk:Oil Level OK','buchholzAlarm:Buchholz Alarm','buchholzTrip:Buchholz Trip','otiAlarm:OTI Alarm',
             'wtiAlarm:WTI Alarm','prdOperated:PRD Operated','oilLeakObserved:Oil Leak','abnormalNoise:Abnormal Noise',
             'abnormalVibration:Abnormal Vibration'].map(s => {
              const [id, label] = s.split(':');
              return `<label class="csp-style-d24886d65d">
                <input type="checkbox" id="pc-${id}" ${id === 'oilLevelOk' ? 'checked' : ''}> ${label}
              </label>`;
            }).join('')}
        </div>

        <div class="form-group">
          <label for="pc-checkedBy">Checked By</label>
          <input type="text" id="pc-checkedBy" placeholder="Engineer name">
        </div>
        <div class="form-group">
          <label for="pc-overallStatus">Overall Status *</label>
          <select id="pc-overallStatus" required>
            <option value="PENDING">Pending</option>
            <option value="PASS">Pass</option>
            <option value="OBSERVATION">Observation</option>
            <option value="FAIL">Fail</option>
          </select>
        </div>

        <div class="form-group csp-style-068a8ddc17">
          <label for="pc-notes">Notes</label>
          <textarea id="pc-notes" rows="3" placeholder="Observations or corrective actions…"></textarea>
        </div>

        <div class="csp-style-51c655c573">
          <button type="button" class="btn btn-secondary" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Check</button>
        </div>
      </form>`);
  }

  function openEdit(id) {
    if (!canEditPC()) { toast('Not permitted', 'error'); return; }
    const c = PostChargingChecks.find(id);
    if (!c) return;
    openAdd(c.transformerId);
    setTimeout(() => {
      ['transformerId','checkType','checkDateTime','hvVoltageKv','lvVoltageKv','loadPct',
       'loadCurrentHvA','loadCurrentLvA','oltcPosition','oilTempC','windingTempHvC','windingTempLvC',
       'ambientTempC','checkedBy','overallStatus','notes'].forEach(f => {
        const el = document.getElementById('pc-'+f);
        if (el) el.value = c[f] ?? '';
      });
      ['oilLevelOk','buchholzAlarm','buchholzTrip','otiAlarm','wtiAlarm','prdOperated',
       'oilLeakObserved','abnormalNoise','abnormalVibration'].forEach(f => {
        const el = document.getElementById('pc-'+f);
        if (el) el.checked = !!c[f];
      });
      const form = document.getElementById('pc-form');
      if (form) form.dataset.editId = id;
    }, 50);
  }

  function save(e) {
    e.preventDefault();
    if (!canEditPC()) { toast('Not permitted', 'error'); return; }
    const num = id => { const v = parseFloat(document.getElementById(id)?.value); return isNaN(v) ? null : v; };
    const int = id => { const v = parseInt(document.getElementById(id)?.value, 10); return isNaN(v) ? null : v; };
    const editId = document.getElementById('pc-form')?.dataset?.editId;
    const actor  = Auth.currentUser()?.id || 'system';

    const data = {
      transformerId:     document.getElementById('pc-transformerId')?.value,
      checkType:         document.getElementById('pc-checkType')?.value,
      checkDateTime:     document.getElementById('pc-checkDateTime')?.value,
      hvVoltageKv:       num('pc-hvVoltageKv'),
      lvVoltageKv:       num('pc-lvVoltageKv'),
      loadPct:           num('pc-loadPct'),
      loadCurrentHvA:    num('pc-loadCurrentHvA'),
      loadCurrentLvA:    num('pc-loadCurrentLvA'),
      oltcPosition:      int('pc-oltcPosition'),
      oilTempC:          num('pc-oilTempC'),
      windingTempHvC:    num('pc-windingTempHvC'),
      windingTempLvC:    num('pc-windingTempLvC'),
      ambientTempC:      num('pc-ambientTempC'),
      oilLevelOk:        document.getElementById('pc-oilLevelOk')?.checked,
      buchholzAlarm:     document.getElementById('pc-buchholzAlarm')?.checked,
      buchholzTrip:      document.getElementById('pc-buchholzTrip')?.checked,
      otiAlarm:          document.getElementById('pc-otiAlarm')?.checked,
      wtiAlarm:          document.getElementById('pc-wtiAlarm')?.checked,
      prdOperated:       document.getElementById('pc-prdOperated')?.checked,
      oilLeakObserved:   document.getElementById('pc-oilLeakObserved')?.checked,
      abnormalNoise:     document.getElementById('pc-abnormalNoise')?.checked,
      abnormalVibration: document.getElementById('pc-abnormalVibration')?.checked,
      checkedBy:         document.getElementById('pc-checkedBy')?.value.trim(),
      overallStatus:     document.getElementById('pc-overallStatus')?.value,
      notes:             document.getElementById('pc-notes')?.value.trim(),
    };

    const { valid, errors } = Validate.check(data, {
      transformerId: [Validate.required('Transformer')],
      checkType:     [Validate.required('Check Type')],
      checkDateTime: [Validate.required('Date/Time')],
    });
    if (!valid) { Validate.showErrors(errors, document.getElementById('pc-form')); return; }

    if (editId && Auth.refuseMove(PostChargingChecks.find(editId), data.transformerId)) return;
    if (editId) { PostChargingChecks.update(editId, data, actor); toast('Check updated.', 'success'); }
    else        { PostChargingChecks.create(data, actor);          toast('Check saved.',   'success'); }

    Modal.close();
    renderPicker();
  }

  function applyFilter(resetPage = false) {
    if (resetPage) Paginator.resetPage('postcharging');
    const q   = (document.getElementById('pc-search')?.value || '').toLowerCase().trim();
    const typ = document.getElementById('pc-type')?.value   || '';
    const sta = document.getElementById('pc-status')?.value || '';

    let list = PostChargingChecks.all();
    if (q)   list = list.filter(c => { const t=Transformers.find(c.transformerId); return (t?.tagNumber||'').toLowerCase().includes(q); });
    if (typ) list = list.filter(c => c.checkType === typ);
    if (sta) list = list.filter(c => c.overallStatus === sta);

    list = list.sort((a,b) => String(b.checkDateTime || '').localeCompare(String(a.checkDateTime || '')));
    const page = Paginator.paginate(list, 'postcharging');

    const tbody = document.getElementById('pc-tbody');
    if (!tbody) return;
    if (page.items.length === 0) { tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted">No records found.</td></tr>'; return; }
    tbody.innerHTML = page.items.map(c => {
      const t = Transformers.find(c.transformerId);
      return `<tr>
        <td>${Fmt.datetime(c.checkDateTime)}</td>
        <td>${t?.tagNumber||'—'}</td>
        <td>${typeMeta(c.checkType).label}</td>
        <td>${c.hvVoltageKv??'—'}</td>
        <td>${c.loadPct??'—'}</td>
        <td>${c.buchholzAlarm||c.buchholzTrip?'<span class="badge badge-red">Alarm</span>':'<span class="badge badge-green">Normal</span>'}</td>
        <td>${c.oilTempC??'—'}</td>
        <td>${statusBadge(c.overallStatus)}</td>
        <td class="csp-style-86abdab991">
          <button class="btn btn-xs btn-secondary" data-csp-onclick="${sealDelegatedAction`ViewPostCharging.renderDetail('${c.id}')`}">View</button>
          ${canEditPC() ? `<button class="btn btn-xs btn-secondary" data-csp-onclick="${sealDelegatedAction`ViewPostCharging.openEdit('${c.id}')`}">Edit</button>` : ''}
          ${canDelPC() ? `<button class="btn btn-xs btn-danger"    data-csp-onclick="${sealDelegatedAction`ViewPostCharging.confirmDelete('${c.id}')`}">Del</button>` : ''}
        </td>
      </tr>`;
    }).join('');

    const pag = document.getElementById('pc-pagination');
    if (pag) pag.innerHTML = Paginator.renderBar(page, 'postcharging');
  }

  function confirmDelete(id) {
    if (!canDelPC()) { toast('Not permitted', 'error'); return; }
    const c = PostChargingChecks.find(id);
    if (!c) return;
    Modal.open('Confirm Delete', `
      <p>Delete <strong>${typeMeta(c.checkType).label}</strong>?</p>
      <div class="csp-style-b28325de19">
        <button class="btn btn-secondary" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-danger"    data-csp-onclick="${sealDelegatedAction`ViewPostCharging._doDelete('${id}')`}">Delete</button>
      </div>`);
  }

  function _doDelete(id) {
    if (!canDelPC()) { toast('Not permitted', 'error'); return; }
    const actor = Auth.currentUser()?.id || 'system';
    PostChargingChecks.delete(id, actor);
    Modal.close();
    toast('Record deleted.', 'success');
    renderPicker();
  }

  return { render, renderDetail, renderPicker, renderForTransformer, openAdd, openEdit, save, applyFilter, confirmDelete, _doDelete };
})();
