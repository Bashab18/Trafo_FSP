/**
 * tankcheck.js — Main Tank Inspection Checks
 * Covers: pre-unloading checks (OLTC, pressure, CFT-IR, dew point, shock recorder),
 *         post-placement checks, daily exposure records during erection.
 * Source: Service Software Development Rev 1 spec.
 */

const ViewTankCheck = (() => {

  const CHECK_TYPES = [
    { value: 'PRE_UNLOADING',      label: 'Pre-Unloading Check',       seq: 1 },
    { value: 'POST_PLACEMENT',     label: 'Post-Placement Check',      seq: 2 },
    { value: 'POST_COOLER',        label: 'Post-Cooler Assembly Check', seq: 3 },
    { value: 'DAILY_EXPOSURE',     label: 'Daily Exposure Record',     seq: 4 },
    { value: 'ACCESS_ROAD',        label: 'Access Road Inspection',    seq: 0 },
  ];

  const STATUS_MAP = {
    PASS: 'badge-green', FAIL: 'badge-red', PENDING: 'badge-yellow', OBSERVATION: 'badge-orange',
  };

  function typeMeta(v) { return CHECK_TYPES.find(t => t.value === v) || { label: v }; }

  function statusBadge(s) {
    return `<span class="badge ${STATUS_MAP[s] || 'badge-gray'}">${s}</span>`;
  }

  /* ── Domain helpers ─────────────────────────────────────────── */
  const TankChecks = {
    all()             { return DB.all('tankChecks').sort((a,b) => b.checkDate.localeCompare(a.checkDate)); },
    find(id)          { return DB.find('tankChecks', id); },
    byTransformer(tid){ return DB.filter('tankChecks', c => c.transformerId === tid); },
    byWorkOrder(woid) { return DB.filter('tankChecks', c => c.workOrderId === woid); },
    create(data, actor){ const r = DB.insert('tankChecks', data); DB.audit(actor,'TankCheck',r.id,'CREATE',null,r); return r; },
    update(id,patch,actor){ const p=DB.find('tankChecks',id); const r=DB.update('tankChecks',id,patch); DB.audit(actor,'TankCheck',id,'UPDATE',p,r); return r; },
    delete(id,actor){ const p=DB.find('tankChecks',id); DB.audit(actor,'TankCheck',id,'DELETE',p,null); return DB.delete('tankChecks',id); },
  };

  /* ── Render main list ───────────────────────────────────────── */
  function render(transformerId) {
    if (transformerId) { renderForTransformer(transformerId); return; }
    renderPicker();
  }

  function renderPicker() {
    setBreadcrumb([{ label: 'Tank Checks' }]);
    const transformers = Transformers.all();
    const allChecks    = TankChecks.all();

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Tank Checks</h2>
          <div class="page-sub">Main tank inspections — pre-unloading, post-placement, daily exposure</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="ViewTankCheck.openAdd()">+ New Check</button>
        </div>
      </div>

      <!-- Summary cards -->
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin-bottom:1.5rem">
        ${['PRE_UNLOADING','POST_PLACEMENT','POST_COOLER','DAILY_EXPOSURE'].map(type => {
          const cnt   = allChecks.filter(c => c.checkType === type).length;
          const fails = allChecks.filter(c => c.checkType === type && c.overallStatus === 'FAIL').length;
          const meta  = typeMeta(type);
          return `<div class="card" style="padding:1rem">
            <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase;letter-spacing:.04em">${meta.label}</div>
            <div style="font-size:1.75rem;font-weight:800;color:var(--gray-900);margin:.25rem 0">${cnt}</div>
            ${fails > 0 ? `<span class="badge badge-red">${fails} failed</span>` : `<span class="badge badge-green">All OK</span>`}
          </div>`;
        }).join('')}
      </div>

      <!-- Filter bar -->
      <div class="filter-bar">
        <input type="search" id="tc-search" placeholder="Search transformer tag or serial…"
          oninput="ViewTankCheck.applyFilter()" style="min-width:220px">
        <select id="tc-type" onchange="ViewTankCheck.applyFilter()">
          <option value="">All Check Types</option>
          ${CHECK_TYPES.map(t => `<option value="${t.value}">${t.label}</option>`).join('')}
        </select>
        <select id="tc-status" onchange="ViewTankCheck.applyFilter()">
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
              ${SortTable.th('tankchecks','checkDate','Date')}
              <th>Transformer</th>
              ${SortTable.th('tankchecks','checkType','Check Type')}
              <th>OLTC</th>
              <th>Pressure (kPa)</th>
              <th>CFT-IR (°C)</th>
              <th>Dew Point (°C)</th>
              <th>Shock Recorder</th>
              ${SortTable.th('tankchecks','overallStatus','Result')}
              <th>Actions</th>
            </tr></thead>
            <tbody id="tc-tbody"></tbody>
          </table>
        </div>
        <div id="tc-pagination"></div>
      </div>
    `);
    applyFilter();
  }

  function applyFilter(resetPage = false) {
    if (resetPage) Paginator.resetPage('tankchecks');
    const q    = (document.getElementById('tc-search')?.value || '').toLowerCase();
    const type = document.getElementById('tc-type')?.value || '';
    const st   = document.getElementById('tc-status')?.value || '';

    let list = TankChecks.all();
    if (q) list = list.filter(c => {
      const t = Transformers.find(c.transformerId);
      return (t?.tagNumber||'').toLowerCase().includes(q) || (t?.serialNumber||'').toLowerCase().includes(q);
    });
    if (type) list = list.filter(c => c.checkType === type);
    if (st)   list = list.filter(c => c.overallStatus === st);
    list = SortTable.sort(list, 'tankchecks', 'checkDate');
    const page = Paginator.paginate(list, 'tankchecks', 20);

    const tbody = document.getElementById('tc-tbody');
    if (!tbody) return;

    if (page.items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10"><div class="empty-state" style="padding:2.5rem">
        <p style="font-weight:500">No tank checks recorded yet</p>
        <p class="text-sm text-gray-400" style="margin-top:.25rem">Click "New Check" to start recording</p>
      </div></td></tr>`;
    } else {
      tbody.innerHTML = page.items.map(c => {
        const t = Transformers.find(c.transformerId);
        return `<tr style="cursor:pointer" onclick="ViewTankCheck.renderDetail('${c.id}')">
          <td class="text-sm">${fmtDate(c.checkDate)}</td>
          <td>
            <div class="font-medium" style="color:var(--brand-600)">${t?.tagNumber || '—'}</div>
            <div class="text-xs text-gray-400">${t?.serialNumber || ''}</div>
          </td>
          <td><span class="badge badge-indigo" style="font-size:.68rem">${typeMeta(c.checkType).label}</span></td>
          <td class="text-sm">${c.oltcCondition || '—'}</td>
          <td class="text-sm">${c.pressureKPa != null ? c.pressureKPa + ' kPa' : '—'}</td>
          <td class="text-sm">${c.cftIrValue != null ? c.cftIrValue + '°C' : '—'}</td>
          <td class="text-sm">${c.dewPointCelsius != null ? c.dewPointCelsius + '°C' : '—'}</td>
          <td class="text-sm">${c.shockRecorderRemoved ? '<span class="badge badge-green">Removed</span>' : '<span class="badge badge-gray">—</span>'}</td>
          <td>${statusBadge(c.overallStatus || 'PENDING')}</td>
          <td onclick="event.stopPropagation()">
            <div class="table-action-cell">
              <button class="btn btn-secondary btn-sm" onclick="ViewTankCheck.renderDetail('${c.id}')">View</button>
              <button class="btn btn-ghost btn-icon btn-sm" onclick="ViewTankCheck.confirmDelete('${c.id}')" title="Delete">${iconTrash()}</button>
            </div>
          </td>
        </tr>`;
      }).join('');
    }
    const pgEl = document.getElementById('tc-pagination');
    if (pgEl) pgEl.innerHTML = Paginator.renderBar(page, 'tankchecks');
  }

  /* ── Detail view ────────────────────────────────────────────── */
  function renderDetail(id) {
    const c = TankChecks.find(id);
    if (!c) { toast('Record not found','error'); return; }
    const t  = Transformers.find(c.transformerId);
    const wo = WorkOrders.find(c.workOrderId);
    const actor = Users.find(c.conductedById);

    setBreadcrumb([
      { label: 'Tank Checks', href: '/tankcheck' },
      { label: `${typeMeta(c.checkType).label} — ${t?.tagNumber || id}` },
    ]);

    const row = (label, value) =>
      `<div class="settings-row"><span class="text-muted">${label}</span><span>${value ?? '—'}</span></div>`;

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">${typeMeta(c.checkType).label}</h2>
          <div class="page-sub">${t ? `${t.tagNumber} · ${t.serialNumber}` : ''} · ${fmtDate(c.checkDate)}</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-outline" onclick="Router.navigate('/tankcheck')">← Back</button>
          <button class="btn btn-primary" onclick="ViewTankCheck.openEdit('${id}')">Edit</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1.25rem">

        <!-- Core Measurements -->
        <div class="card">
          <h3 class="card-title">Measurements</h3>
          <div class="settings-info-list">
            ${row('OLTC Condition', c.oltcCondition)}
            ${row('Pressure', c.pressureKPa != null ? `${c.pressureKPa} kPa` : null)}
            ${row('CFT-IR Value', c.cftIrValue != null ? `${c.cftIrValue} °C` : null)}
            ${row('Dew Point', c.dewPointCelsius != null ? `${c.dewPointCelsius} °C` : null)}
            ${row('Oil BDV', c.oilBdvKV != null ? `${c.oilBdvKV} kV` : null)}
            ${row('Oil PPM (moisture)', c.oilPpmMoisture != null ? `${c.oilPpmMoisture} ppm` : null)}
          </div>
        </div>

        <!-- Shock Recorder & Status -->
        <div class="card">
          <h3 class="card-title">Shock Recorder & Result</h3>
          <div class="settings-info-list">
            ${row('Shock Recorder Removed', c.shockRecorderRemoved ? '✅ Yes' : '❌ No')}
            ${row('Shock Recorder Reading', c.shockRecorderReading)}
            ${row('Overall Status', statusBadge(c.overallStatus || 'PENDING'))}
            ${row('Conducted By', actor?.fullName)}
            ${row('Work Order', wo ? `<span style="color:var(--brand-600)">${wo.workOrderCode}</span>` : null)}
          </div>
        </div>

        <!-- Gas & Environment -->
        <div class="card">
          <h3 class="card-title">Gas & Environmental Readings</h3>
          <div class="settings-info-list">
            ${row('Gas Pressure', c.gasPressureKPa != null ? `${c.gasPressureKPa} kPa` : null)}
            ${row('Ambient Temperature', c.ambientTempC != null ? `${c.ambientTempC} °C` : null)}
            ${row('Relative Humidity', c.humidityPct != null ? `${c.humidityPct}%` : null)}
            ${row('Weather Condition', c.weatherCondition)}
          </div>
        </div>

        <!-- Notes & Observations -->
        <div class="card">
          <h3 class="card-title">Notes & Observations</h3>
          <div style="padding:.25rem 0">
            ${c.observations ? `<p style="font-size:.875rem;line-height:1.6;color:var(--gray-700)">${c.observations}</p>` : `<p class="text-muted text-sm">No observations recorded</p>`}
            ${c.deviationNoted ? `<div class="alert alert-warning" style="margin-top:.75rem">⚠ Deviation noted: ${c.deviationNoted}</div>` : ''}
          </div>
        </div>

      </div>
    `);
  }

  /* ── Add / Edit modal ───────────────────────────────────────── */
  function openAdd(transformerId) {
    const transformers = Transformers.all();
    const workOrders   = WorkOrders.all();
    const users        = Users.all();

    Modal.open('Record Tank Check', `
      <div class="form-row">
        <div class="form-group">
          <label>Transformer *</label>
          <select id="tc-f-transformer" data-field="transformerId" onchange="ViewTankCheck._loadWOs(this.value)">
            <option value="">Select transformer…</option>
            ${transformers.map(t => `<option value="${t.id}" ${t.id===transformerId?'selected':''}>${t.tagNumber} — ${t.serialNumber}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Check Type *</label>
          <select id="tc-f-type" data-field="checkType">
            ${CHECK_TYPES.map(t => `<option value="${t.value}">${t.label}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Work Order</label>
          <select id="tc-f-wo" data-field="workOrderId">
            <option value="">Select work order…</option>
            ${workOrders.map(w => `<option value="${w.id}">${w.workOrderCode}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Check Date *</label>
          <input type="date" id="tc-f-date" data-field="checkDate" value="${new Date().toISOString().slice(0,10)}">
        </div>
      </div>

      <div class="section-heading" style="margin:.75rem 0 .5rem">Measurements</div>
      <div class="form-row-3">
        <div class="form-group">
          <label>OLTC Condition</label>
          <select id="tc-f-oltc" data-field="oltcCondition">
            <option value="">Select…</option>
            <option>OK</option><option>Leak Observed</option><option>Damaged</option><option>Not Applicable</option>
          </select>
        </div>
        <div class="form-group">
          <label>Tank Pressure (kPa)</label>
          <input type="number" id="tc-f-pressure" data-field="pressureKPa" placeholder="e.g. 5.0" step="0.1">
        </div>
        <div class="form-group">
          <label>CFT-IR Value (°C)</label>
          <input type="number" id="tc-f-cftir" data-field="cftIrValue" placeholder="e.g. 25.3" step="0.1">
        </div>
      </div>
      <div class="form-row-3">
        <div class="form-group">
          <label>Dew Point (°C)</label>
          <input type="number" id="tc-f-dewpoint" data-field="dewPointCelsius" placeholder="e.g. -10" step="0.1">
        </div>
        <div class="form-group">
          <label>Gas Pressure (kPa)</label>
          <input type="number" id="tc-f-gaspressure" data-field="gasPressureKPa" placeholder="e.g. 12.0" step="0.1">
        </div>
        <div class="form-group">
          <label>Ambient Temp (°C)</label>
          <input type="number" id="tc-f-ambtemp" data-field="ambientTempC" placeholder="e.g. 32" step="0.1">
        </div>
      </div>
      <div class="form-row-3">
        <div class="form-group">
          <label>Relative Humidity (%)</label>
          <input type="number" id="tc-f-humidity" data-field="humidityPct" placeholder="e.g. 65" min="0" max="100">
        </div>
        <div class="form-group">
          <label>Oil BDV (kV)</label>
          <input type="number" id="tc-f-bdv" data-field="oilBdvKV" placeholder="e.g. 60" step="0.1">
        </div>
        <div class="form-group">
          <label>Oil PPM (moisture)</label>
          <input type="number" id="tc-f-ppm" data-field="oilPpmMoisture" placeholder="e.g. 8" step="0.1">
        </div>
      </div>

      <div class="section-heading" style="margin:.75rem 0 .5rem">Shock Recorder</div>
      <div class="form-row">
        <div class="form-group">
          <label style="display:flex;align-items:center;gap:.5rem;cursor:pointer">
            <input type="checkbox" id="tc-f-shockremoved" style="width:auto;accent-color:var(--brand-600)">
            Shock recorder removed
          </label>
        </div>
        <div class="form-group">
          <label>Shock Recorder Reading</label>
          <input type="text" id="tc-f-shockreading" data-field="shockRecorderReading" placeholder="e.g. 0.3g — No anomaly">
        </div>
      </div>

      <div class="section-heading" style="margin:.75rem 0 .5rem">Result & Notes</div>
      <div class="form-row">
        <div class="form-group">
          <label>Overall Status *</label>
          <select id="tc-f-status" data-field="overallStatus">
            <option value="PASS">Pass</option>
            <option value="OBSERVATION">Observation</option>
            <option value="FAIL">Fail</option>
            <option value="PENDING">Pending</option>
          </select>
        </div>
        <div class="form-group">
          <label>Conducted By</label>
          <select id="tc-f-actor" data-field="conductedById">
            ${users.map(u => `<option value="${u.id}">${u.fullName}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-group">
        <label>Observations / Notes</label>
        <textarea id="tc-f-obs" rows="3" placeholder="Record any observations, deviations or follow-up actions…"></textarea>
      </div>
      <div class="form-group">
        <label>Deviation Noted (if any)</label>
        <input type="text" id="tc-f-deviation" placeholder="Describe any deviation from standard procedure">
      </div>

      <div class="form-actions">
        <button class="btn btn-outline" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" onclick="ViewTankCheck.save()">Save Check</button>
      </div>
    `, 'lg');

    // Set current user as default conductor
    const me = Auth.currentUser();
    if (me) document.getElementById('tc-f-actor').value = me.id;
  }

  function _loadWOs(transformerId) {
    const wos = WorkOrders.all().filter(w => w.transformerId === transformerId);
    const sel = document.getElementById('tc-f-wo');
    if (!sel) return;
    sel.innerHTML = '<option value="">Select work order…</option>' +
      wos.map(w => `<option value="${w.id}">${w.workOrderCode}</option>`).join('');
  }

  function openEdit(id) {
    const c = TankChecks.find(id);
    if (!c) return;
    openAdd(c.transformerId);
    // Pre-fill
    setTimeout(() => {
      const f = (fid, val) => { const el = document.getElementById(fid); if (el) el.value = val ?? ''; };
      f('tc-f-transformer', c.transformerId);
      f('tc-f-type', c.checkType);
      f('tc-f-wo', c.workOrderId);
      f('tc-f-date', c.checkDate?.slice(0,10));
      f('tc-f-oltc', c.oltcCondition);
      f('tc-f-pressure', c.pressureKPa);
      f('tc-f-cftir', c.cftIrValue);
      f('tc-f-dewpoint', c.dewPointCelsius);
      f('tc-f-gaspressure', c.gasPressureKPa);
      f('tc-f-ambtemp', c.ambientTempC);
      f('tc-f-humidity', c.humidityPct);
      f('tc-f-bdv', c.oilBdvKV);
      f('tc-f-ppm', c.oilPpmMoisture);
      f('tc-f-shockreading', c.shockRecorderReading);
      f('tc-f-status', c.overallStatus);
      f('tc-f-actor', c.conductedById);
      f('tc-f-obs', c.observations);
      f('tc-f-deviation', c.deviationNoted);
      const cb = document.getElementById('tc-f-shockremoved'); if (cb) cb.checked = !!c.shockRecorderRemoved;
      document.querySelector('#modal-body button.btn-primary').onclick = () => ViewTankCheck.save(id);
      _loadWOs(c.transformerId);
      document.getElementById('tc-f-wo').value = c.workOrderId || '';
    }, 50);
  }

  function save(existingId) {
    const g = id => document.getElementById(id);
    const num = id => { const v = g(id)?.value; return v !== '' && v != null ? parseFloat(v) : null; };

    const { valid, errors } = Validate.check({
      transformerId: g('tc-f-transformer')?.value,
      checkDate:     g('tc-f-date')?.value,
      overallStatus: g('tc-f-status')?.value,
    }, {
      transformerId: [Validate.required('Transformer')],
      checkDate:     [Validate.required('Check date')],
    });
    if (!valid) { Validate.showErrors(errors, document.getElementById('modal-body')); return; }

    const data = {
      transformerId:        g('tc-f-transformer').value,
      workOrderId:          g('tc-f-wo')?.value || null,
      checkType:            g('tc-f-type').value,
      checkDate:            g('tc-f-date').value,
      oltcCondition:        g('tc-f-oltc')?.value || null,
      pressureKPa:          num('tc-f-pressure'),
      cftIrValue:           num('tc-f-cftir'),
      dewPointCelsius:      num('tc-f-dewpoint'),
      gasPressureKPa:       num('tc-f-gaspressure'),
      ambientTempC:         num('tc-f-ambtemp'),
      humidityPct:          num('tc-f-humidity'),
      oilBdvKV:             num('tc-f-bdv'),
      oilPpmMoisture:       num('tc-f-ppm'),
      shockRecorderRemoved: document.getElementById('tc-f-shockremoved')?.checked || false,
      shockRecorderReading: g('tc-f-shockreading')?.value || null,
      overallStatus:        g('tc-f-status').value,
      conductedById:        g('tc-f-actor')?.value || null,
      observations:         g('tc-f-obs')?.value || null,
      deviationNoted:       g('tc-f-deviation')?.value || null,
    };

    const actor = Auth.currentUser();
    if (existingId) {
      TankChecks.update(existingId, data, actor?.id);
      toast('Tank check updated', 'success');
    } else {
      TankChecks.create(data, actor?.id);
      toast('Tank check recorded', 'success');
    }
    Modal.close();
    Router.dispatch();
  }

  function confirmDelete(id) {
    Modal.open('Delete Check', `
      <p>Permanently delete this tank check record?</p>
      <div class="form-actions">
        <button class="btn btn-outline" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger" onclick="ViewTankCheck._doDelete('${id}')">Delete</button>
      </div>
    `, 'sm');
  }

  function _doDelete(id) {
    const actor = Auth.currentUser();
    TankChecks.delete(id, actor?.id);
    Modal.close();
    toast('Record deleted', 'success');
    Router.dispatch();
  }

  function renderForTransformer(tid) {
    const t     = Transformers.find(tid);
    const checks = TankChecks.byTransformer(tid);
    setBreadcrumb([
      { label: 'Transformers', href: '/transformers' },
      { label: t?.tagNumber || tid },
      { label: 'Tank Checks' },
    ]);
    renderMain(`
      <div class="page-header">
        <div><h2 class="page-title">Tank Checks — ${t?.tagNumber || tid}</h2></div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="ViewTankCheck.openAdd('${tid}')">+ New Check</button>
        </div>
      </div>
      ${checks.length === 0
        ? `<div class="empty-state"><p>No checks recorded for this transformer</p></div>`
        : `<div class="card" style="padding:0;overflow:hidden">
          <div class="table-wrap" style="margin:0"><table>
            <thead><tr><th>Date</th><th>Check Type</th><th>Pressure</th><th>CFT-IR</th><th>Dew Point</th><th>Status</th><th></th></tr></thead>
            <tbody>${checks.map(c => `<tr>
              <td class="text-sm">${fmtDate(c.checkDate)}</td>
              <td><span class="badge badge-indigo" style="font-size:.68rem">${typeMeta(c.checkType).label}</span></td>
              <td class="text-sm">${c.pressureKPa != null ? c.pressureKPa+' kPa' : '—'}</td>
              <td class="text-sm">${c.cftIrValue != null ? c.cftIrValue+'°C' : '—'}</td>
              <td class="text-sm">${c.dewPointCelsius != null ? c.dewPointCelsius+'°C' : '—'}</td>
              <td>${statusBadge(c.overallStatus||'PENDING')}</td>
              <td><button class="btn btn-secondary btn-sm" onclick="ViewTankCheck.renderDetail('${c.id}')">View</button></td>
            </tr>`).join('')}</tbody>
          </table></div>
        </div>`}
    `);
  }

  return { render, renderDetail, renderForTransformer, openAdd, openEdit, save, applyFilter, confirmDelete, _doDelete, _loadWOs };
})();
