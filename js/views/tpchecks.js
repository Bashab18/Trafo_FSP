/**
 * views/tpchecks.js — T&P (Tools, Plants & Equipment) Readiness Checks
 *
 * Covers Procedure Rev 3 — Part C:
 *   • Oil storage tank condition checklist
 *   • Oil filter machine checks
 *   • Dry air generator checks
 *   • Particle filter machine checks
 *   • Oil transfer log (drums → storage tanks)
 *   • T&P availability list (20+ items with make/model/serial/calibration)
 *
 * Table: tpReadinessChecks
 */

const ViewTPChecks = (() => {

  /* ── T&P availability checklist items ──────────────────────────────── */
  const TP_ITEMS = [
    { id: 'dry_air_gen',       label: 'Dry air generator: 60–100 CFM, –60°C dew point capacity',       requiresCalib: true },
    { id: 'dew_point_meter',   label: 'Dew point meter (Vaisala make preferred)',                        requiresCalib: true },
    { id: 'vacuum_plant',      label: 'Vacuum plant with booster pump',                                  requiresCalib: true },
    { id: 'mcleod_gauge',      label: 'McLeod gauge / Digital vacuum gauge (valid calibration required)', requiresCalib: true },
    { id: 'vacuum_hoses',      label: 'Proper flanges and hose pipe for vacuum pulling',                  requiresCalib: false },
    { id: 'pressure_gauge',    label: 'Pressure gauge / compound gauge (PSI)',                            requiresCalib: true },
    { id: 'oil_dipping_rod',   label: 'Oil dipping SS rod with water-detecting paste for drum checking', requiresCalib: false },
    { id: 'filter_machine',    label: 'Filter machine — minimum 6000 litres/hr capacity',                requiresCalib: false },
    { id: 'oil_tankers',       label: 'Full oil capacity tankers with breather (specify individual size)',requiresCalib: false },
    { id: 'heater',            label: 'Heater arrangement (if necessary)',                                requiresCalib: false },
    { id: 'ir_instrument',     label: 'IR measurement instrument for use during filtration',              requiresCalib: true },
    { id: 'bdv_kit',           label: 'BDV measurement kit (100 kV motorized)',                           requiresCalib: true },
    { id: 'oil_moisture_meter',label: 'Oil moisture measurement instrument (Vaisala make preferred)',     requiresCalib: true },
    { id: 'test_apparatus',    label: 'Testing apparatus: CT tester, Tan-delta, Digital IR tester, multimeter etc.', requiresCalib: true },
    { id: 'bushing_slings',    label: 'Bushing lifting slings and fixtures (if required)',                requiresCalib: false },
    { id: 'hand_tools',        label: 'Standard hand tools: 3 sets minimum',                             requiresCalib: false },
    { id: 'torque_spanner',    label: 'Torque spanner: suitable capacity',                               requiresCalib: true },
    { id: 'particle_counter',  label: 'Particle count meter',                                            requiresCalib: true },
    { id: 'particle_filter',   label: 'Particle filter machine',                                         requiresCalib: false },
    { id: 'welding_machine',   label: 'Fabrication tools, welding machine and related tools',            requiresCalib: false },
    { id: 'painting_tools',    label: 'Small painting tools (brush, roller, spray gun)',                  requiresCalib: false },
    { id: 'crane',             label: 'Crane of suitable capacity for radiator/SA dismantling and erection', requiresCalib: false },
    { id: 'man_lifter',        label: 'Man lifter / scaffolding for working at heights',                  requiresCalib: false },
    { id: 'fire_fighting',     label: 'Firefighting arrangement during site works',                       requiresCalib: false },
  ];

  /* ── Oil storage tank checklist ─────────────────────────────────────── */
  const TANK_ITEMS = [
    { id: 'silica_breather',    label: 'Silica gel breather provided in the tank' },
    { id: 'no_open_uncovered',  label: 'No opening left uncovered' },
    { id: 'inside_paint',       label: 'Inside paint condition and cleanliness inside storage tank — OK' },
    { id: 'pipes_clean',        label: 'Cleanliness of inside of pipes/hoses to the storage tank' },
    { id: 'hoses_ok',           label: 'No damage of hoses to the storage tank' },
    { id: 'no_leakage',         label: 'No leakage in any location from valves or oil level indicator' },
    { id: 'unused_blanked',     label: 'All valves not in use are blanked' },
    { id: 'breather_oil_level', label: 'Breather bottom cup has oil level as required' },
  ];

  /* ── Oil filter machine checklist ──────────────────────────────────── */
  const FILTER_ITEMS = [
    { id: 'lube_oil_changed',   label: 'Changing of lubricating oil of vacuum pump done' },
    { id: 'filter_packs',       label: 'Cleaning of filter packs at site done' },
    { id: 'machine_flushed',    label: 'Flushing of whole filter machine with fresh oil done' },
    { id: 'vacuum_unloaded',    label: 'Vacuum obtained without load (mbar) — recorded and acceptable' },
    { id: 'no_leakage_fm',      label: 'No leakage in filter machine from oil circuit, valves and connecting pipes to Transformer' },
    { id: 'no_mseal',           label: 'No damage and no M-seal applied in filter machine joints and connecting pipes' },
    { id: 'magnetic_filter',    label: 'Magnetic filter cleanliness checked before oil processing' },
    { id: 'old_oil_drained',    label: 'All old oil drained from all chambers of filter machine via drain arrangement' },
    { id: 'bdv_ppm_flushed',    label: 'Filter machine flushed with fresh oil; BDV and PPM measured and recorded' },
  ];

  /* ── Particle filter machine checklist ─────────────────────────────── */
  const PF_ITEMS = [
    { id: 'pf_filter_packs',    label: 'Cleaning of filter packs at site done' },
    { id: 'pf_flushed',         label: 'Flushing of whole particle filter machine with fresh oil done' },
    { id: 'pf_magnetic',        label: 'Check and cleaning of magnetic filter (if applicable) done before filtration' },
    { id: 'pf_no_leak',         label: 'No leakage in particle filter machine and connecting pipes to Transformer' },
    { id: 'pf_no_mseal',        label: 'No damage and no M-seal applied in threaded joints and welded joints' },
  ];

  const STATUS_OPTIONS = ['OK', 'NOT_OK', 'NA', 'PENDING'];
  const STATUS_COLORS  = { OK:'#10b981', NOT_OK:'#ef4444', NA:'#94a3b8', PENDING:'#f59e0b' };

  /* ── Domain helpers ─────────────────────────────────────────────────── */
  const TPC = {
    all()       { return DB.all('tpReadinessChecks').sort((a,b) => (b.checkDate||b.createdAt||'').localeCompare(a.checkDate||a.createdAt||'')); },
    find(id)    { return DB.find('tpReadinessChecks', id); },
    forTx(tid)  { return TPC.all().filter(c => c.transformerId === tid); },
    create(d)   { return DB.insert('tpReadinessChecks', d); },
    update(id,d){ return DB.update('tpReadinessChecks', id, d); },
    remove(id)  { return DB.delete('tpReadinessChecks', id); },
  };

  function _fmtDate(s) {
    if (!s) return '—';
    return new Date(s).toLocaleDateString('en-ZA', { day:'2-digit', month:'short', year:'numeric' });
  }

  function _completionPct(check) {
    const all = [...TP_ITEMS, ...TANK_ITEMS, ...FILTER_ITEMS, ...PF_ITEMS];
    let total = all.length, done = 0;
    const checks = check.checks || {};
    all.forEach(item => {
      const v = checks[item.id];
      if (v === 'OK' || v === 'NA') done++;
    });
    return total ? Math.round(done / total * 100) : 0;
  }

  function _availablePct(check) {
    const avail = check.tpAvailability || {};
    const yes = TP_ITEMS.filter(i => avail[i.id]?.available === 'YES').length;
    return TP_ITEMS.length ? Math.round(yes / TP_ITEMS.length * 100) : 0;
  }

  /* ════════════════════════════════════════════════════════════════════
   *  RENDER
   * ════════════════════════════════════════════════════════════════════ */
  function render(transformerId) {
    const all = DB.all('transformers').sort((a,b) => (a.serialNumber||'').localeCompare(b.serialNumber||''));
    if (!transformerId) return _renderOverview(all);
    const tx = DB.find('transformers', transformerId);
    if (!tx) return _renderOverview(all);
    return _renderTransformer(tx);
  }

  function _renderOverview(all) {
    setBreadcrumb([{ label: 'T&P Readiness Checks' }]);
    const allChecks = TPC.all();

    const cards = all.map(tx => {
      const checks = allChecks.filter(c => c.transformerId === tx.id);
      const latest = checks[0];
      const pct = latest ? _completionPct(latest) : 0;
      const avail = latest ? _availablePct(latest) : 0;
      const barColor = pct === 100 ? '#10b981' : pct > 50 ? '#f59e0b' : '#6366f1';
      return `
        <div class="card card-hover" onclick="Router.navigate('/tpchecks/${tx.id}')" style="cursor:pointer">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:.75rem">
            <div>
              <div style="font-weight:600;color:var(--gray-900)">${tx.serialNumber||'(no SN)'}</div>
              <div style="font-size:.8125rem;color:var(--gray-500)">${tx.name||''} · ${tx.voltageRating||''}</div>
            </div>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-size:1rem;font-weight:700;color:${barColor}">${pct}%</div>
              <div style="font-size:.75rem;color:var(--gray-500)">${checks.length} check${checks.length!==1?'s':''}</div>
            </div>
          </div>
          <div style="margin-top:.6rem;background:var(--gray-100);border-radius:4px;height:5px;overflow:hidden">
            <div style="height:100%;width:${pct}%;background:${barColor}"></div>
          </div>
          ${latest ? `<div style="font-size:.78rem;color:var(--gray-500);margin-top:.4rem">T&P Available: ${avail}% · Last: ${_fmtDate(latest.checkDate)}</div>` : ''}
        </div>`;
    }).join('');

    document.getElementById('main-content').innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">T&amp;P Readiness Checks</h1>
          <p class="page-subtitle">Procedure Part C — Oil tank, filter machine, dry air generator and tools availability</p>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:1rem">
        ${cards || '<div class="alert alert-info">No transformers found.</div>'}
      </div>`;
  }

  function _renderTransformer(tx) {
    setBreadcrumb([
      { label: 'T&P Readiness', href: '/tpchecks' },
      { label: tx.serialNumber || tx.id },
    ]);
    const checks = TPC.forTx(tx.id);

    const rows = checks.map(c => `
      <tr>
        <td>${_fmtDate(c.checkDate)}</td>
        <td>${_completionPct(c)}%</td>
        <td>${_availablePct(c)}%</td>
        <td>${c.checkedBy || '—'}</td>
        <td>
          <button class="btn btn-sm btn-primary" onclick="ViewTPChecks.openForm('${tx.id}','${c.id}')">Edit</button>
          <button class="btn btn-sm btn-danger" onclick="ViewTPChecks.confirmDelete('${c.id}','${tx.id}')">Del</button>
        </td>
      </tr>`).join('');

    document.getElementById('main-content').innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">${tx.serialNumber||'Transformer'} — T&amp;P Readiness</h1>
          <p class="page-subtitle">${tx.name||''} · ${tx.voltageRating||''}</p>
        </div>
        <div style="display:flex;gap:.5rem">
          <button class="btn btn-secondary" onclick="Router.navigate('/tpchecks')">← All</button>
          <button class="btn btn-primary" onclick="ViewTPChecks.openForm('${tx.id}')">+ New Check</button>
        </div>
      </div>
      <div class="card" style="overflow-x:auto">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Checklist %</th><th>T&P Available %</th><th>Checked By</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="5" style="text-align:center;color:var(--gray-500)">No checks yet</td></tr>'}</tbody>
        </table>
      </div>`;
  }

  /* ════════════════════════════════════════════════════════════════════
   *  FORM
   * ════════════════════════════════════════════════════════════════════ */
  function _checklistSection(sectionLabel, items, keyPrefix, existingChecks) {
    const rows = items.map(item => {
      const cur = (existingChecks||{})[item.id] || 'PENDING';
      const remark = (existingChecks||{})[`${item.id}_remark`] || '';
      return `
        <div class="tpc-item" id="tpc-wrap-${keyPrefix}-${item.id}"
          style="display:flex;align-items:flex-start;gap:.75rem;padding:.5rem .75rem;border-radius:6px;border:1px solid var(--gray-200);margin-bottom:.35rem;background:var(--gray-50)">
          <div style="flex:1;font-size:.875rem;color:var(--gray-800)">${item.label}</div>
          <input type="text" id="tpc-remark-${keyPrefix}-${item.id}" value="${remark}"
            placeholder="Remarks" style="font-size:.78rem;width:150px;padding:.25rem .4rem" />
          <select id="tpc-sel-${keyPrefix}-${item.id}"
            onchange="ViewTPChecks._onItemChange('${keyPrefix}-${item.id}',this.value)"
            style="flex-shrink:0;font-size:.8125rem;padding:.25rem .4rem;width:100px">
            ${STATUS_OPTIONS.map(s => `<option value="${s}" ${s===cur?'selected':''}>${s}</option>`).join('')}
          </select>
        </div>`;
    }).join('');
    return `
      <div style="margin-bottom:1.25rem">
        <div class="form-section-title" style="margin-bottom:.6rem">${sectionLabel}</div>
        ${rows}
      </div>`;
  }

  function _tpAvailabilitySection(existing) {
    const avail = existing?.tpAvailability || {};
    const rows = TP_ITEMS.map(item => {
      const curAvail = (avail[item.id]||{}).available || '';
      const make     = (avail[item.id]||{}).make     || '';
      const serial   = (avail[item.id]||{}).serial   || '';
      const calibDate= (avail[item.id]||{}).calibDate|| '';
      return `
        <div style="background:var(--gray-50);border:1px solid var(--gray-200);border-radius:6px;padding:.6rem .75rem;margin-bottom:.35rem">
          <div style="font-size:.875rem;font-weight:500;color:var(--gray-800);margin-bottom:.4rem">${item.label}</div>
          <div style="display:flex;gap:.5rem;flex-wrap:wrap;align-items:center">
            <select id="tpa-avail-${item.id}" style="font-size:.78rem;padding:.2rem .35rem;width:90px">
              <option value="">—</option>
              <option value="YES" ${curAvail==='YES'?'selected':''}>Available</option>
              <option value="NO" ${curAvail==='NO'?'selected':''}>Not Available</option>
              <option value="PARTIAL" ${curAvail==='PARTIAL'?'selected':''}>Partial</option>
            </select>
            <input type="text" id="tpa-make-${item.id}" value="${make}" placeholder="Make/Model"
              style="font-size:.78rem;padding:.2rem .35rem;width:130px" />
            <input type="text" id="tpa-serial-${item.id}" value="${serial}" placeholder="Serial No."
              style="font-size:.78rem;padding:.2rem .35rem;width:110px" />
            ${item.requiresCalib ? `<input type="date" id="tpa-calib-${item.id}" value="${calibDate}"
              title="Calibration expiry" style="font-size:.78rem;padding:.2rem .35rem;width:130px" />` : ''}
          </div>
        </div>`;
    }).join('');

    return `
      <div style="margin-bottom:1.25rem">
        <div class="form-section-title" style="margin-bottom:.6rem">T&amp;P Availability List</div>
        <p style="font-size:.8125rem;color:var(--gray-500);margin-bottom:.75rem">
          If T&amp;P is not available or calibration is not valid, the related ETC activities cannot proceed.
        </p>
        ${rows}
      </div>`;
  }

  function _oilTransferSection(existing) {
    const transfers = existing?.oilTransfers || [
      { tank:'Tank-1', capacity:'', startDate:'', endDate:'', bdv:'', ppm:'' },
      { tank:'Tank-2', capacity:'', startDate:'', endDate:'', bdv:'', ppm:'' },
      { tank:'Tank-3', capacity:'', startDate:'', endDate:'', bdv:'', ppm:'' },
      { tank:'Tank-4', capacity:'', startDate:'', endDate:'', bdv:'', ppm:'' },
    ];
    const rows = transfers.map((t, i) => `
      <tr>
        <td style="font-weight:500">${t.tank}</td>
        <td><input type="number" id="ot-cap-${i}" value="${t.capacity}" placeholder="kL" style="width:70px" /></td>
        <td><input type="date" id="ot-start-${i}" value="${t.startDate}" style="width:120px" /></td>
        <td><input type="date" id="ot-end-${i}" value="${t.endDate}" style="width:120px" /></td>
        <td><input type="number" id="ot-bdv-${i}" value="${t.bdv}" step="0.1" placeholder="kV" style="width:70px" /></td>
        <td><input type="number" id="ot-ppm-${i}" value="${t.ppm}" step="0.1" placeholder="ppm" style="width:70px" /></td>
      </tr>`).join('');

    return `
      <div style="margin-bottom:1.25rem">
        <div class="form-section-title" style="margin-bottom:.6rem">Oil Transfer — Drums to Storage Tanks</div>
        <div class="form-row">
          <div class="form-group"><label for="ot-oil-make">Oil Make</label><input type="text" id="ot-oil-make" value="${existing?.oilMake||''}" placeholder="e.g. AGIP Nytro 10X" /></div>
          <div class="form-group"><label for="ot-oil-type">Oil Type / Grade</label><input type="text" id="ot-oil-type" value="${existing?.oilType||''}" placeholder="e.g. IEC 60296 Class II" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label for="ot-batch">Batch No. on Drums</label><input type="text" id="ot-batch" value="${existing?.oilBatchNo||''}" /></div>
          <div class="form-group"><label for="ot-drum-check">Drum Moisture Check</label>
            <select id="ot-drum-check">
              <option value="">Select</option>
              <option value="ALL_OK" ${existing?.drumMoistureCheck==='ALL_OK'?'selected':''}>All drums checked — free of moisture</option>
              <option value="SOME_REJECTED" ${existing?.drumMoistureCheck==='SOME_REJECTED'?'selected':''}>Some drums rejected</option>
              <option value="NOT_DONE" ${existing?.drumMoistureCheck==='NOT_DONE'?'selected':''}>Not done</option>
            </select>
          </div>
        </div>
        <table class="data-table" style="margin-top:.5rem">
          <thead>
            <tr><th>Tank</th><th>Capacity (kL)</th><th>Filtration Start</th><th>Filtration End</th><th>BDV (kV)</th><th>PPM</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <p style="font-size:.78rem;color:var(--gray-500);margin-top:.5rem">
          After filtration, oil sample from each tank to be lab-tested and results submitted to OEM for approval.
        </p>
      </div>`;
  }

  function openForm(transformerId, existingId) {
    const existing = existingId ? TPC.find(existingId) : null;
    const allTx = DB.all('transformers').sort((a,b) => (a.serialNumber||'').localeCompare(b.serialNumber||''));
    const txOpts = allTx.map(t => `<option value="${t.id}" ${t.id===transformerId?'selected':''}>${t.serialNumber} — ${t.name||''}</option>`).join('');

    const bodyHtml = `
      <div class="form-section-title">Check Header</div>
      <div class="form-row">
        <div class="form-group"><label for="tpc-tx">Transformer *</label><select id="tpc-tx">${txOpts}</select></div>
        <div class="form-group"><label for="tpc-date">Check Date *</label><input type="date" id="tpc-date" value="${existing?.checkDate||new Date().toISOString().slice(0,10)}" required /></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label for="tpc-by">Checked By</label><input type="text" id="tpc-by" value="${existing?.checkedBy||''}" placeholder="Name" /></div>
        <div class="form-group"><label for="tpc-tank-make">Oil Tank Make</label><input type="text" id="tpc-tank-make" value="${existing?.oilTankMake||''}" placeholder="e.g. MS welded tank" /></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label for="tpc-tank-cap">Oil Tank Capacity (kL)</label><input type="number" id="tpc-tank-cap" value="${existing?.oilTankCapacity||''}" step="0.1" /></div>
        <div class="form-group"><label for="tpc-fm-make">Filter Machine Make</label><input type="text" id="tpc-fm-make" value="${existing?.filterMachineMake||''}" placeholder="e.g. GlobeCore CMM-2.2" /></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label for="tpc-fm-cap">Filter Machine Capacity (L/hr)</label><input type="number" id="tpc-fm-cap" value="${existing?.filterMachineCapacity||''}" placeholder="≥6000" /></div>
        <div class="form-group"><label for="tpc-dag-make">Dry Air Generator Make</label><input type="text" id="tpc-dag-make" value="${existing?.dryAirGenMake||''}" /></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label for="tpc-dag-cap">Dry Air Generator Capacity (CFM)</label><input type="number" id="tpc-dag-cap" value="${existing?.dryAirGenCapacity||''}" placeholder="60–100 CFM" /></div>
        <div class="form-group"><label for="tpc-pf-make">Particle Filter Machine Make</label><input type="text" id="tpc-pf-make" value="${existing?.particleFilterMake||''}" /></div>
      </div>
      <div class="form-row">
        <div class="form-group"><label for="tpc-vac-unloaded">Vacuum Obtained without Load (mbar)</label><input type="number" id="tpc-vac-unloaded" value="${existing?.vacuumUnloadedMbar||''}" step="0.01" /></div>
        <div class="form-group"><label for="tpc-remarks">General Remarks</label><input type="text" id="tpc-remarks" value="${existing?.remarks||''}" /></div>
      </div>

      ${_checklistSection('Oil Storage Tank Checks', TANK_ITEMS, 'tank', existing?.checks)}
      ${_checklistSection('Oil Filter Machine Checks', FILTER_ITEMS, 'fm', existing?.checks)}
      ${_checklistSection('Particle Filter Machine Checks', PF_ITEMS, 'pf', existing?.checks)}
      ${_oilTransferSection(existing)}
      ${_tpAvailabilitySection(existing)}

      <div style="display:flex;gap:.75rem;justify-content:flex-end;margin-top:1.5rem;padding-top:1rem;border-top:1px solid var(--gray-200)">
        <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" onclick="ViewTPChecks._save(${existingId?`'${existingId}'`:'null'})">
          ${existingId ? 'Update' : 'Save'} Readiness Check
        </button>
      </div>`;

    Modal.open(existingId ? 'Edit T&P Readiness Check' : 'New T&P Readiness Check', bodyHtml, 'lg');

    // Apply colors
    setTimeout(() => {
      [...TANK_ITEMS, ...FILTER_ITEMS, ...PF_ITEMS].forEach(item => {
        [['tank',TANK_ITEMS],['fm',FILTER_ITEMS],['pf',PF_ITEMS]].forEach(([prefix, list]) => {
          if (list.includes(item)) {
            const v = (existing?.checks || {})[item.id] || 'PENDING';
            _onItemChange(`${prefix}-${item.id}`, v);
          }
        });
      });
    }, 50);
  }

  function _onItemChange(key, val) {
    const wrap = document.getElementById(`tpc-wrap-${key}`);
    if (!wrap) return;
    const bg = { OK:'#f0fdf4', NOT_OK:'#fef2f2', NA:'#f8fafc', PENDING:'#fffbeb' };
    const bdr= { OK:'#86efac', NOT_OK:'#fca5a5', NA:'#e2e8f0', PENDING:'#fde68a' };
    wrap.style.background   = bg[val]  || '#fffbeb';
    wrap.style.borderColor  = bdr[val] || '#fde68a';
  }

  function _v(id) { const el = document.getElementById(id); return el ? el.value.trim() : ''; }
  function _n(id) { const v = _v(id); return v === '' ? null : Number(v); }

  function _collectChecks() {
    const checks = {};
    [...TANK_ITEMS.map(i=>['tank',i]),...FILTER_ITEMS.map(i=>['fm',i]),...PF_ITEMS.map(i=>['pf',i])].forEach(([prefix, item]) => {
      checks[item.id] = _v(`tpc-sel-${prefix}-${item.id}`) || 'PENDING';
      const rem = _v(`tpc-remark-${prefix}-${item.id}`);
      if (rem) checks[`${item.id}_remark`] = rem;
    });
    return checks;
  }

  function _collectTPAvailability() {
    const avail = {};
    TP_ITEMS.forEach(item => {
      avail[item.id] = {
        available: _v(`tpa-avail-${item.id}`) || '',
        make:      _v(`tpa-make-${item.id}`)  || '',
        serial:    _v(`tpa-serial-${item.id}`)|| '',
        calibDate: _v(`tpa-calib-${item.id}`) || '',
      };
    });
    return avail;
  }

  function _collectOilTransfers() {
    return [0,1,2,3].map(i => ({
      tank:      `Tank-${i+1}`,
      capacity:  _n(`ot-cap-${i}`),
      startDate: _v(`ot-start-${i}`) || null,
      endDate:   _v(`ot-end-${i}`)   || null,
      bdv:       _n(`ot-bdv-${i}`),
      ppm:       _n(`ot-ppm-${i}`),
    }));
  }

  function _save(editId) {
    const tx   = _v('tpc-tx');
    const date = _v('tpc-date');
    if (!tx || !date) { toast('Transformer and date are required', 'error'); return; }

    const data = {
      transformerId:          tx,
      checkDate:              date,
      checkedBy:              _v('tpc-by'),
      oilTankMake:            _v('tpc-tank-make'),
      oilTankCapacity:        _n('tpc-tank-cap'),
      filterMachineMake:      _v('tpc-fm-make'),
      filterMachineCapacity:  _n('tpc-fm-cap'),
      dryAirGenMake:          _v('tpc-dag-make'),
      dryAirGenCapacity:      _n('tpc-dag-cap'),
      particleFilterMake:     _v('tpc-pf-make'),
      vacuumUnloadedMbar:     _n('tpc-vac-unloaded'),
      remarks:                _v('tpc-remarks'),
      oilMake:                _v('ot-oil-make'),
      oilType:                _v('ot-oil-type'),
      oilBatchNo:             _v('ot-batch'),
      drumMoistureCheck:      _v('ot-drum-check') || null,
      checks:                 _collectChecks(),
      tpAvailability:         _collectTPAvailability(),
      oilTransfers:           _collectOilTransfers(),
    };

    if (editId) {
      TPC.update(editId, data);
      toast('T&P check updated', 'success');
    } else {
      TPC.create(data);
      toast('T&P check saved', 'success');
    }
    Modal.close();
    render(tx);
  }

  function confirmDelete(id, tid) {
    Modal.setBody(`<p>Delete this T&P readiness check?</p>
      <div style="display:flex;gap:.75rem;justify-content:flex-end;margin-top:1rem">
        <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger" onclick="ViewTPChecks._doDelete('${id}','${tid}')">Delete</button>
      </div>`);
  }

  function _doDelete(id, tid) {
    TPC.remove(id);
    Modal.close();
    toast('Check deleted', 'success');
    render(tid);
  }

  return {
    render,
    openForm,
    confirmDelete,
    _save,
    _doDelete,
    _onItemChange,
  };
})();
