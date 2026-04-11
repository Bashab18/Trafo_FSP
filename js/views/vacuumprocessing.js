/**
 * views/vacuumprocessing.js — Vacuum Processing, Oil Filling & Filtration Log
 *
 * Covers CG Procedure Rev 3 — Part F:
 *   • Vacuum pump setup & leak rate check
 *   • Vacuum application records (initial + final with cooler bank)
 *   • Dry air filling after vacuum
 *   • Oil filling under vacuum
 *   • Oil filtration / circulation cycles (NAS + main filter)
 *   • OLTC oil filtration
 *   • Oil quality parameters (BDV, PPM, DGA)
 *
 * Table: vacuumLogs
 */

const ViewVacuumProcessing = (() => {

  const PROCESS_TYPES = [
    { value: 'VACUUM_INITIAL',     label: 'Initial Vacuum (Main Tank)',     icon: '🔵', seq: 1 },
    { value: 'VACUUM_FINAL',       label: 'Final Vacuum (Tank + Cooler)',   icon: '🔷', seq: 2 },
    { value: 'DRY_AIR_FILL',       label: 'Dry Air Filling',                icon: '💨', seq: 3 },
    { value: 'OIL_FILLING',        label: 'Oil Filling Under Vacuum',       icon: '🛢️', seq: 4 },
    { value: 'OIL_FILTRATION',     label: 'Oil Filtration / Circulation',   icon: '♻️', seq: 5 },
    { value: 'NAS_FILTRATION',     label: 'NAS Filtration',                 icon: '✨', seq: 6 },
    { value: 'OLTC_OIL_FILT',      label: 'OLTC Oil Filtration',            icon: '⚙️', seq: 7 },
    { value: 'OIL_QUALITY_CHECK',  label: 'Oil Quality Check',              icon: '🧪', seq: 8 },
  ];

  const STATUS_MAP = {
    PASS: 'badge-success', FAIL: 'badge-danger', IN_PROGRESS: 'badge-warning',
    COMPLETED: 'badge-success', PENDING: 'badge-default',
  };

  /* ── Domain helpers ───────────────────────────────────────────────── */
  const VL = {
    all()              { return DB.all('vacuumLogs').sort((a,b) => (b.startTime||b.createdAt||'').localeCompare(a.startTime||a.createdAt||'')); },
    find(id)           { return DB.find('vacuumLogs', id); },
    byTransformer(tid) { return DB.filter('vacuumLogs', r => r.transformerId === tid).sort((a,b) => (b.startTime||b.createdAt||'').localeCompare(a.startTime||a.createdAt||'')); },
    create(data, actor){ const r = DB.insert('vacuumLogs', data); DB.audit(actor,'VacuumLog',r.id,'CREATE',null,r); return r; },
    update(id,patch,actor){ const p=VL.find(id); const r=DB.update('vacuumLogs',id,patch); DB.audit(actor,'VacuumLog',id,'UPDATE',p,r); return r; },
    delete(id,actor){ const p=VL.find(id); DB.audit(actor,'VacuumLog',id,'DELETE',p,null); return DB.delete('vacuumLogs',id); },
  };

  /* ── Helpers ──────────────────────────────────────────────────────── */
  function fmtDT(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('en-IN', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
  }
  function fmtD(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });
  }
  function typeMeta(v) { return PROCESS_TYPES.find(t => t.value === v) || { label: v, icon: '📋', seq: 99 }; }
  function statusBadge(s) { return `<span class="badge ${STATUS_MAP[s]||'badge-default'}">${s||'—'}</span>`; }

  /* Duration in hours between two ISO strings */
  function durationHrs(start, end) {
    if (!start || !end) return null;
    const hrs = (new Date(end) - new Date(start)) / 3600000;
    return Math.round(hrs * 10) / 10;
  }

  /* ── Render ───────────────────────────────────────────────────────── */
  function render(transformerId) {
    if (transformerId) { renderForTransformer(transformerId); return; }
    renderOverview();
  }

  function renderOverview() {
    setBreadcrumb([{ label: 'Vacuum & Oil Processing' }]);
    const all   = VL.all();
    const trans = Transformers.all();

    /* Type summary */
    const counts = {};
    PROCESS_TYPES.forEach(t => { counts[t.value] = 0; });
    all.forEach(r => { if (counts[r.processType] !== undefined) counts[r.processType]++; });

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Vacuum Processing & Oil Filling Log</h2>
          <div class="page-sub">Vacuum cycles, oil filling under vacuum, filtration & quality checks (CG Procedure Rev 3 — Part F)</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="ViewVacuumProcessing.openAdd()">+ New Log Entry</button>
        </div>
      </div>

      <!-- Process pipeline cards -->
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:.75rem;margin-bottom:1.5rem">
        ${PROCESS_TYPES.map(t => `
          <div class="card" style="padding:.85rem;text-align:center">
            <div style="font-size:1.4rem;margin-bottom:.35rem">${t.icon}</div>
            <div style="font-size:.7rem;font-weight:700;color:var(--gray-500);text-transform:uppercase;letter-spacing:.04em;margin-bottom:.2rem">${t.label}</div>
            <div style="font-size:1.5rem;font-weight:800;color:var(--gray-900)">${counts[t.value]}</div>
          </div>`).join('')}
      </div>

      <!-- Filter bar -->
      <div class="filter-bar" style="margin-bottom:1rem">
        <input type="search" id="vp-search" placeholder="Search transformer…"
          oninput="ViewVacuumProcessing.applyFilter()" style="min-width:200px">
        <select id="vp-type" onchange="ViewVacuumProcessing.applyFilter()">
          <option value="">All Process Types</option>
          ${PROCESS_TYPES.map(t => `<option value="${t.value}">${t.icon} ${t.label}</option>`).join('')}
        </select>
        <select id="vp-status" onchange="ViewVacuumProcessing.applyFilter()">
          <option value="">All Statuses</option>
          <option value="COMPLETED">Completed</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="PASS">Pass</option>
          <option value="FAIL">Fail</option>
        </select>
      </div>

      <div class="card" style="overflow:auto">
        <table class="data-table" id="vp-table">
          <thead>
            <tr>
              <th>Transformer</th>
              <th>Process</th>
              <th>Start</th>
              <th>End</th>
              <th>Duration</th>
              <th>Key Value</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody id="vp-tbody">
            ${all.length === 0
              ? `<tr><td colspan="8" class="empty-state"><div class="empty-state-icon">⚗️</div><div>No vacuum processing records yet</div><div class="empty-state-sub">Log your first vacuum cycle to begin tracking</div></td></tr>`
              : all.map(r => summaryRow(r, trans)).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  function summaryRow(r, trans) {
    trans = trans || Transformers.all();
    const t   = trans.find(x => x.id === r.transformerId);
    const tag = t ? t.tagNumber : r.transformerId || '—';
    const meta = typeMeta(r.processType);
    const dur  = durationHrs(r.startTime, r.endTime);
    let keyVal = '—';
    if (r.processType === 'VACUUM_INITIAL' || r.processType === 'VACUUM_FINAL') {
      keyVal = r.vacuumLeakRate != null ? `Leak: ${r.vacuumLeakRate} mmHg·L/min` : (r.vacuumLevelMbar != null ? `${r.vacuumLevelMbar} mbar` : '—');
    } else if (r.processType === 'OIL_FILLING') {
      keyVal = r.oilVolumeL != null ? `${r.oilVolumeL} L @ ${r.oilTempC||'?'}°C` : '—';
    } else if (['OIL_FILTRATION','NAS_FILTRATION','OLTC_OIL_FILT','OIL_QUALITY_CHECK'].includes(r.processType)) {
      keyVal = r.bdvKv != null ? `BDV: ${r.bdvKv} kV, PPM: ${r.moisturePpm||'—'}` : '—';
    } else if (r.processType === 'DRY_AIR_FILL') {
      keyVal = r.dewPointC != null ? `DP: ${r.dewPointC} °C` : '—';
    }
    const canEdit = Auth.can(['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR']);
    return `
      <tr>
        <td><span class="font-mono" style="font-size:.82rem">${tag}</span></td>
        <td><span style="margin-right:.3rem">${meta.icon}</span>${meta.label}</td>
        <td style="font-size:.82rem">${fmtDT(r.startTime)}</td>
        <td style="font-size:.82rem">${fmtDT(r.endTime)}</td>
        <td style="font-size:.82rem">${dur != null ? dur + ' hrs' : '—'}</td>
        <td style="font-size:.82rem;font-weight:500">${keyVal}</td>
        <td>${statusBadge(r.status)}</td>
        <td>
          <div style="display:flex;gap:.4rem">
            <button class="btn btn-sm btn-secondary" onclick="ViewVacuumProcessing.openDetail('${r.id}')">View</button>
            ${canEdit ? `<button class="btn btn-sm btn-secondary" onclick="ViewVacuumProcessing.openEdit('${r.id}')">Edit</button>` : ''}
            ${canEdit ? `<button class="btn btn-sm btn-secondary" onclick="ViewVacuumProcessing.confirmDelete('${r.id}')">✕</button>` : ''}
          </div>
        </td>
      </tr>`;
  }

  function renderForTransformer(tid) {
    const t    = Transformers.find(tid);
    const recs = VL.byTransformer(tid);
    setBreadcrumb([
      { label: 'Vacuum Processing', href: '/vacuumprocessing' },
      { label: t ? t.tagNumber : tid },
    ]);

    /* Group by process type for pipeline view */
    const byType = {};
    PROCESS_TYPES.forEach(pt => { byType[pt.value] = recs.filter(r => r.processType === pt.value); });

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Vacuum Processing — ${t ? t.tagNumber : tid}</h2>
          <div class="page-sub">${t ? `${t.serialNumber} · ${t.mvaRating} MVA · ${t.kvPrimary}/${t.kvSecondary} kV` : ''}</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" onclick="Router.navigate('/vacuumprocessing')">← All</button>
          <button class="btn btn-primary" onclick="ViewVacuumProcessing.openAdd('${tid}')">+ New Log</button>
        </div>
      </div>

      <!-- Process completion pipeline -->
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:.6rem;margin-bottom:1.5rem">
        ${PROCESS_TYPES.map(pt => {
          const cnt = byType[pt.value].length;
          const hasFail = byType[pt.value].some(r => r.status === 'FAIL');
          const hasPass = byType[pt.value].some(r => ['PASS','COMPLETED'].includes(r.status));
          return `<div class="card" style="padding:.75rem;text-align:center;border-top:3px solid ${hasFail?'var(--red-500)':hasPass?'var(--green-500)':'var(--gray-200)'}">
            <div style="font-size:1.2rem;margin-bottom:.25rem">${pt.icon}</div>
            <div style="font-size:.68rem;font-weight:700;color:var(--gray-500);text-transform:uppercase;letter-spacing:.03em">${pt.label}</div>
            <div style="font-size:1.25rem;font-weight:800;margin-top:.25rem">${cnt}</div>
            <div style="font-size:.7rem;color:${hasFail?'var(--red-500)':hasPass?'var(--green-500)':'var(--gray-400)'}">${hasFail?'FAIL':hasPass?'PASS':'—'}</div>
          </div>`;
        }).join('')}
      </div>

      <div class="card" style="overflow:auto">
        <table class="data-table">
          <thead><tr><th>Process</th><th>Start</th><th>End</th><th>Duration</th><th>Key Parameter</th><th>Status</th><th></th></tr></thead>
          <tbody>
            ${recs.length === 0
              ? `<tr><td colspan="7" class="empty-state"><div class="empty-state-icon">⚗️</div><div>No vacuum processing records yet</div></td></tr>`
              : recs.map(r => {
                  const meta = typeMeta(r.processType);
                  const dur  = durationHrs(r.startTime, r.endTime);
                  let kv = '—';
                  if (['VACUUM_INITIAL','VACUUM_FINAL'].includes(r.processType)) kv = r.vacuumLeakRate != null ? `Leak: ${r.vacuumLeakRate}` : (r.vacuumLevelMbar != null ? `${r.vacuumLevelMbar} mbar` : '—');
                  else if (r.processType === 'OIL_FILLING') kv = r.oilVolumeL != null ? `${r.oilVolumeL} L` : '—';
                  else if (r.bdvKv != null) kv = `BDV: ${r.bdvKv} kV, PPM: ${r.moisturePpm||'—'}`;
                  else if (r.dewPointC != null) kv = `DP: ${r.dewPointC} °C`;
                  return `<tr>
                    <td>${meta.icon} ${meta.label}</td>
                    <td style="font-size:.82rem">${fmtDT(r.startTime)}</td>
                    <td style="font-size:.82rem">${fmtDT(r.endTime)}</td>
                    <td>${dur != null ? dur + ' hrs' : '—'}</td>
                    <td style="font-weight:500">${kv}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td>
                      <button class="btn btn-sm btn-secondary" onclick="ViewVacuumProcessing.openDetail('${r.id}')">View</button>
                      <button class="btn btn-sm btn-secondary" onclick="ViewVacuumProcessing.openEdit('${r.id}')">Edit</button>
                    </td>
                  </tr>`;
                }).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  /* ── Filter ───────────────────────────────────────────────────────── */
  function applyFilter() {
    const q      = (document.getElementById('vp-search')?.value || '').toLowerCase();
    const type   = document.getElementById('vp-type')?.value || '';
    const status = document.getElementById('vp-status')?.value || '';
    const trans  = Transformers.all();
    VL.all().forEach((r, i) => {
      const t   = trans.find(x => x.id === r.transformerId);
      const tag = (t ? t.tagNumber + ' ' + t.serialNumber : '').toLowerCase();
      const show = (!q || tag.includes(q))
                && (!type || r.processType === type)
                && (!status || r.status === status);
      const el = document.querySelectorAll('#vp-tbody tr')[i];
      if (el) el.style.display = show ? '' : 'none';
    });
  }

  /* ── Detail Modal ─────────────────────────────────────────────────── */
  function openDetail(id) {
    const r    = VL.find(id);
    if (!r) return;
    const t    = Transformers.find(r.transformerId);
    const meta = typeMeta(r.processType);
    const dur  = durationHrs(r.startTime, r.endTime);
    const field = (label, val, unit) => val != null && val !== ''
      ? `<div style="display:flex;justify-content:space-between;padding:.35rem 0;border-bottom:1px solid var(--gray-100)"><span style="color:var(--gray-500);font-size:.85rem">${label}</span><span style="font-weight:600;font-size:.85rem">${val}${unit?' '+unit:''}</span></div>`
      : '';
    const sec = (title) => `<div class="form-section-title" style="margin-top:.75rem">${title}</div>`;

    Modal.open(`${meta.icon} ${meta.label}`, `
      <div style="max-height:70vh;overflow-y:auto;padding-right:.5rem">
        ${sec('Transformer & Process')}
        ${field('Transformer', t ? t.tagNumber : r.transformerId)}
        ${field('Serial Number', t ? t.serialNumber : '')}
        ${field('Process Type', meta.label)}
        ${field('Status', r.status)}
        ${field('Start', fmtDT(r.startTime))}
        ${field('End', fmtDT(r.endTime))}
        ${field('Duration', dur, 'hrs')}

        ${['VACUUM_INITIAL','VACUUM_FINAL'].includes(r.processType) ? `
          ${sec('Vacuum Parameters')}
          ${field('Vacuum Pump Capacity', r.vacuumPumpCapacity)}
          ${field('Vacuum Hose Diameter (mm)', r.vacuumHoseDiameter)}
          ${field('1 mbar Achieved At', fmtDT(r.oneMillibarAchievedAt))}
          ${field('Vacuum Level (mbar)', r.vacuumLevelMbar)}
          ${field('Leak Rate (mmHg·L/min)', r.vacuumLeakRate)}
          ${field('Permissible Limit', '< 150 mmHg·L/min')}
          ${field('Leak Rate Result', r.leakRatePass != null ? (r.leakRatePass ? 'PASS' : 'FAIL') : '—')}
        ` : ''}

        ${r.processType === 'DRY_AIR_FILL' ? `
          ${sec('Dry Air Parameters')}
          ${field('Dew Point of Generator (°C)', r.dewPointC)}
          ${field('Ambient Temperature (°C)', r.ambientTempC)}
          ${field('Relative Humidity (%)', r.relativeHumidity)}
          ${field('Fill Pressure (kg/cm²)', r.dryAirPressureKgCm2)}
          ${field('24h Pressure Check Result', r.pressureHoldResult)}
        ` : ''}

        ${r.processType === 'OIL_FILLING' ? `
          ${sec('Oil Filling Parameters')}
          ${field('Oil Temperature (°C)', r.oilTempC)}
          ${field('Fill Rate (L/hr)', r.oilFillRateLhr)}
          ${field('Volume Filled (L)', r.oilVolumeL)}
          ${field('Filling Method', r.oilFillMethod)}
        ` : ''}

        ${['OIL_FILTRATION','NAS_FILTRATION','OLTC_OIL_FILT','OIL_QUALITY_CHECK'].includes(r.processType) ? `
          ${sec('Oil Quality Parameters')}
          ${field('BDV (kV)', r.bdvKv)}
          ${field('Moisture (PPM)', r.moisturePpm)}
          ${field('NAS Cleanliness Level', r.nasLevel)}
          ${field('Filtration Cycle No.', r.cycleNumber)}
          ${field('Flow Rate (L/hr)', r.flowRateLhr)}
          ${field('Lab Reference', r.labReference)}
        ` : ''}

        ${r.coreIrCcG != null ? `
          ${sec('Core Insulation Test During/After Process')}
          ${field('CC-G (1 kV DC) MΩ', r.coreIrCcG)}
          ${field('CL-G (1 kV DC) MΩ', r.coreIrClG)}
          ${field('CC-CL (1 kV DC) MΩ', r.coreIrCcCl)}
        ` : ''}

        ${r.notes ? `${sec('Notes')}<p style="font-size:.875rem;color:var(--gray-700);margin:.5rem 0">${r.notes}</p>` : ''}
      </div>
      <div class="form-actions">
        <button class="btn btn-secondary" onclick="Modal.close()">Close</button>
        <button class="btn btn-primary" onclick="Modal.close();ViewVacuumProcessing.openEdit('${r.id}')">Edit</button>
      </div>
    `, 'lg');
  }

  /* ── Add / Edit Modal ─────────────────────────────────────────────── */
  function openAdd(presetTid) {
    if (!Auth.can(['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR','SITE_ENGINEER'])) {
      toast('Permission denied', 'error'); return;
    }
    Modal.open('New Vacuum Processing Log', formHtml(null, presetTid), 'xl');
    document.getElementById('vp-form').addEventListener('submit', e => {
      e.preventDefault();
      const data = collectForm();
      if (!data.transformerId) { toast('Select a transformer', 'error'); return; }
      VL.create(data, Auth.currentUser().id);
      Modal.close();
      toast('Log entry saved ✓', 'success');
      render(data.transformerId);
    });
    _bindTypeToggle();
  }

  function openEdit(id) {
    const r = VL.find(id);
    if (!r) return;
    Modal.open('Edit Vacuum Processing Log', formHtml(r, r.transformerId), 'xl');
    document.getElementById('vp-form').addEventListener('submit', e => {
      e.preventDefault();
      const data = collectForm();
      VL.update(id, data, Auth.currentUser().id);
      Modal.close();
      toast('Log updated ✓', 'success');
      render(data.transformerId);
    });
    _bindTypeToggle();
    // Set correct section visibility
    _onTypeChange(r.processType);
  }

  function _bindTypeToggle() {
    const sel = document.getElementById('vp-process-type');
    if (sel) sel.addEventListener('change', () => _onTypeChange(sel.value));
    const cur = sel ? sel.value : '';
    _onTypeChange(cur);
  }

  function _onTypeChange(type) {
    const sections = {
      vacuum:   ['VACUUM_INITIAL','VACUUM_FINAL'],
      dryair:   ['DRY_AIR_FILL'],
      oilfill:  ['OIL_FILLING'],
      filtrate: ['OIL_FILTRATION','NAS_FILTRATION','OLTC_OIL_FILT','OIL_QUALITY_CHECK'],
    };
    Object.keys(sections).forEach(sec => {
      const el = document.getElementById('vp-sec-' + sec);
      if (el) el.style.display = sections[sec].includes(type) ? '' : 'none';
    });
  }

  function formHtml(r, presetTid) {
    const v = r || {};
    const trans = Transformers.all();
    const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
    return `
    <form id="vp-form" style="max-height:75vh;overflow-y:auto;padding-right:.5rem">
      <div class="form-section-title">Process Details</div>
      <div class="form-row">
        <div class="form-group">
          <label>Transformer *</label>
          <select name="transformerId" required>
            <option value="">— Select —</option>
            ${trans.map(t => `<option value="${t.id}" ${(v.transformerId||presetTid)===t.id?'selected':''}>${t.tagNumber} — ${t.serialNumber}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Process Type *</label>
          <select name="processType" id="vp-process-type" required>
            ${PROCESS_TYPES.map(t => `<option value="${t.value}" ${v.processType===t.value?'selected':''}>${t.icon} ${t.label}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label>Status</label>
          <select name="status">
            <option value="IN_PROGRESS" ${(v.status||'IN_PROGRESS')==='IN_PROGRESS'?'selected':''}>In Progress</option>
            <option value="COMPLETED" ${v.status==='COMPLETED'?'selected':''}>Completed</option>
            <option value="PASS" ${v.status==='PASS'?'selected':''}>Pass</option>
            <option value="FAIL" ${v.status==='FAIL'?'selected':''}>Fail</option>
            <option value="PENDING" ${v.status==='PENDING'?'selected':''}>Pending</option>
          </select>
        </div>
        <div class="form-group">
          <label>Start Date & Time</label>
          <input name="startTime" type="datetime-local" value="${v.startTime ? new Date(v.startTime).toISOString().slice(0,16) : nowLocal}">
        </div>
        <div class="form-group">
          <label>End Date & Time</label>
          <input name="endTime" type="datetime-local" value="${v.endTime ? new Date(v.endTime).toISOString().slice(0,16) : ''}">
        </div>
      </div>

      <!-- VACUUM Section -->
      <div id="vp-sec-vacuum">
        <div class="form-section-title">Vacuum Parameters</div>
        <div class="form-row" style="grid-template-columns:1fr 1fr">
          <div class="form-group">
            <label>Vacuum Pump Capacity</label>
            <input name="vacuumPumpCapacity" value="${v.vacuumPumpCapacity||''}" placeholder="e.g. 300 m³/hr with booster">
          </div>
          <div class="form-group">
            <label>Vacuum Hose Diameter (mm)</label>
            <input name="vacuumHoseDiameter" type="number" step="any" value="${v.vacuumHoseDiameter||''}" placeholder="e.g. 100">
          </div>
        </div>
        <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
          <div class="form-group">
            <label>1 mbar Achieved At</label>
            <input name="oneMillibarAchievedAt" type="datetime-local" value="${v.oneMillibarAchievedAt ? new Date(v.oneMillibarAchievedAt).toISOString().slice(0,16) : ''}">
          </div>
          <div class="form-group">
            <label>Final Vacuum Level (mbar)</label>
            <input name="vacuumLevelMbar" type="number" step="any" min="0" value="${v.vacuumLevelMbar||''}" placeholder="e.g. 0.5">
          </div>
          <div class="form-group">
            <label>Vacuum Leak Rate (mmHg·L/min)</label>
            <input name="vacuumLeakRate" type="number" step="any" min="0" value="${v.vacuumLeakRate||''}" placeholder="Target: &lt; 150">
          </div>
        </div>
        <div class="form-group">
          <label>Leak Rate Result</label>
          <select name="leakRatePass">
            <option value="">— Not checked —</option>
            <option value="true" ${v.leakRatePass===true?'selected':''}>PASS (≤ 150 mmHg·L/min)</option>
            <option value="false" ${v.leakRatePass===false?'selected':''}>FAIL (> 150 mmHg·L/min)</option>
          </select>
        </div>
      </div>

      <!-- DRY AIR Section -->
      <div id="vp-sec-dryair">
        <div class="form-section-title">Dry Air Filling Parameters</div>
        <div class="form-row" style="grid-template-columns:1fr 1fr 1fr 1fr">
          <div class="form-group">
            <label>Dew Point of Generator (°C)</label>
            <input name="dewPointC" type="number" step="0.1" value="${v.dewPointC||''}" placeholder="e.g. -60">
          </div>
          <div class="form-group">
            <label>Ambient Temp (°C)</label>
            <input name="ambientTempC" type="number" step="0.5" value="${v.ambientTempC||''}" placeholder="e.g. 32">
          </div>
          <div class="form-group">
            <label>Relative Humidity (%)</label>
            <input name="relativeHumidity" type="number" step="0.1" value="${v.relativeHumidity||''}" placeholder="e.g. 65">
          </div>
          <div class="form-group">
            <label>Fill Pressure (kg/cm²)</label>
            <input name="dryAirPressureKgCm2" type="number" step="any" value="${v.dryAirPressureKgCm2||''}" placeholder="e.g. 1.0 (= 5 PSI)">
          </div>
        </div>
        <div class="form-group">
          <label>24-Hour Pressure Hold Result</label>
          <select name="pressureHoldResult">
            <option value="">— Not done —</option>
            <option value="PASS" ${v.pressureHoldResult==='PASS'?'selected':''}>PASS — No pressure drop</option>
            <option value="FAIL" ${v.pressureHoldResult==='FAIL'?'selected':''}>FAIL — Pressure dropped (leakage found)</option>
          </select>
        </div>
      </div>

      <!-- OIL FILLING Section -->
      <div id="vp-sec-oilfill">
        <div class="form-section-title">Oil Filling Parameters</div>
        <div style="font-size:.8rem;color:var(--gray-500);margin-bottom:.5rem">Oil temperature: 55–60°C. Fill rate: 2,500–3,500 L/hr. Fill from top under vacuum.</div>
        <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
          <div class="form-group">
            <label>Oil Temperature (°C)</label>
            <input name="oilTempC" type="number" step="any" value="${v.oilTempC||''}" placeholder="Target: 55–60°C">
          </div>
          <div class="form-group">
            <label>Fill Rate (L/hr)</label>
            <input name="oilFillRateLhr" type="number" step="any" value="${v.oilFillRateLhr||''}" placeholder="Target: 2500–3500">
          </div>
          <div class="form-group">
            <label>Volume Filled (Litres)</label>
            <input name="oilVolumeL" type="number" step="any" value="${v.oilVolumeL||''}" placeholder="e.g. 35000">
          </div>
        </div>
        <div class="form-group">
          <label>Filling Method</label>
          <select name="oilFillMethod">
            <option value="TOP_UNDER_VACUUM" ${(v.oilFillMethod||'TOP_UNDER_VACUUM')==='TOP_UNDER_VACUUM'?'selected':''}>From Top Under Vacuum (Standard)</option>
            <option value="BOTTOM_UNDER_VACUUM" ${v.oilFillMethod==='BOTTOM_UNDER_VACUUM'?'selected':''}>From Bottom Under Vacuum (OEM Specific)</option>
          </select>
        </div>
      </div>

      <!-- FILTRATION Section -->
      <div id="vp-sec-filtrate">
        <div class="form-section-title">Oil Quality Parameters</div>
        <div class="form-row" style="grid-template-columns:1fr 1fr 1fr 1fr">
          <div class="form-group">
            <label>BDV (kV)</label>
            <input name="bdvKv" type="number" step="any" min="0" value="${v.bdvKv||''}" placeholder="e.g. 75">
          </div>
          <div class="form-group">
            <label>Moisture (PPM)</label>
            <input name="moisturePpm" type="number" step="any" min="0" value="${v.moisturePpm||''}" placeholder="e.g. 8">
          </div>
          <div class="form-group">
            <label>NAS Cleanliness Level</label>
            <input name="nasLevel" type="number" min="1" max="12" value="${v.nasLevel||''}" placeholder="e.g. 7">
          </div>
          <div class="form-group">
            <label>Cycle No.</label>
            <input name="cycleNumber" type="number" min="1" value="${v.cycleNumber||''}" placeholder="e.g. 1">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Flow Rate (L/hr)</label>
            <input name="flowRateLhr" type="number" step="any" value="${v.flowRateLhr||''}" placeholder="OLTC: 1000–2000">
          </div>
          <div class="form-group">
            <label>Lab Reference No.</label>
            <input name="labReference" value="${v.labReference||''}" placeholder="LAB-2025-001" style="font-family:monospace">
          </div>
        </div>
      </div>

      <!-- Core Insulation Test (applicable to all types) -->
      <div class="form-section-title">Core Insulation Test (optional — during/after process)</div>
      <div style="font-size:.8rem;color:var(--gray-500);margin-bottom:.5rem">Remove shorting link. Apply 1 kV DC. Re-connect after measurement.</div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label>CC-G @ 1 kV (MΩ)</label>
          <input name="coreIrCcG" type="number" step="any" min="0" value="${v.coreIrCcG||''}">
        </div>
        <div class="form-group">
          <label>CL-G @ 1 kV (MΩ)</label>
          <input name="coreIrClG" type="number" step="any" min="0" value="${v.coreIrClG||''}">
        </div>
        <div class="form-group">
          <label>CC-CL @ 1 kV (MΩ)</label>
          <input name="coreIrCcCl" type="number" step="any" min="0" value="${v.coreIrCcCl||''}">
        </div>
      </div>

      <div class="form-section-title">Notes</div>
      <div class="form-group">
        <label>Notes / Observations</label>
        <textarea name="notes" rows="3" placeholder="Deviations, actions taken, abnormalities observed, weather conditions…">${v.notes||''}</textarea>
      </div>
      <div class="form-group">
        <label>Performed By</label>
        <select name="performedById">
          <option value="">— Select —</option>
          ${Users.all().map(u => `<option value="${u.id}" ${v.performedById===u.id?'selected':''}>${u.fullName}</option>`).join('')}
        </select>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Log Entry</button>
      </div>
    </form>`;
  }

  function collectForm() {
    const f  = document.getElementById('vp-form');
    const fd = new FormData(f);
    const pf = k => parseFloat(fd.get(k)) || null;
    const pi = k => parseInt(fd.get(k)) || null;
    const leakRaw = fd.get('leakRatePass');
    return {
      transformerId:          fd.get('transformerId'),
      processType:            fd.get('processType'),
      status:                 fd.get('status') || 'IN_PROGRESS',
      startTime:              fd.get('startTime') ? new Date(fd.get('startTime')).toISOString() : null,
      endTime:                fd.get('endTime') ? new Date(fd.get('endTime')).toISOString() : null,
      /* Vacuum */
      vacuumPumpCapacity:     fd.get('vacuumPumpCapacity') || null,
      vacuumHoseDiameter:     pf('vacuumHoseDiameter'),
      oneMillibarAchievedAt:  fd.get('oneMillibarAchievedAt') ? new Date(fd.get('oneMillibarAchievedAt')).toISOString() : null,
      vacuumLevelMbar:        pf('vacuumLevelMbar'),
      vacuumLeakRate:         pf('vacuumLeakRate'),
      leakRatePass:           leakRaw === 'true' ? true : leakRaw === 'false' ? false : null,
      /* Dry Air */
      dewPointC:              pf('dewPointC'),
      ambientTempC:           pf('ambientTempC'),
      relativeHumidity:       pf('relativeHumidity'),
      dryAirPressureKgCm2:    pf('dryAirPressureKgCm2'),
      pressureHoldResult:     fd.get('pressureHoldResult') || null,
      /* Oil Filling */
      oilTempC:               pf('oilTempC'),
      oilFillRateLhr:         pf('oilFillRateLhr'),
      oilVolumeL:             pf('oilVolumeL'),
      oilFillMethod:          fd.get('oilFillMethod') || null,
      /* Filtration */
      bdvKv:                  pf('bdvKv'),
      moisturePpm:            pf('moisturePpm'),
      nasLevel:               pi('nasLevel'),
      cycleNumber:            pi('cycleNumber'),
      flowRateLhr:            pf('flowRateLhr'),
      labReference:           fd.get('labReference') || null,
      /* Core IR */
      coreIrCcG:              pf('coreIrCcG'),
      coreIrClG:              pf('coreIrClG'),
      coreIrCcCl:             pf('coreIrCcCl'),
      /* General */
      performedById:          fd.get('performedById') || null,
      notes:                  fd.get('notes') || null,
    };
  }

  /* ── Delete ───────────────────────────────────────────────────────── */
  function confirmDelete(id) {
    const r = VL.find(id);
    if (!r) return;
    if (!confirm(`Delete ${typeMeta(r.processType).label} log entry?`)) return;
    VL.delete(id, Auth.currentUser().id);
    toast('Log deleted', 'danger');
    render(r.transformerId);
  }

  /* ── Public API ──────────────────────────────────────────────────── */
  return { render, openAdd, openEdit, openDetail, confirmDelete, applyFilter };
})();
