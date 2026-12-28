/**
 * views/receiptinspection.js — Transformer Receipt Inspection & Pre-Erection Monitoring
 *
 * Covers Procedure Rev 3 — Part A & Part B pre-erection checks:
 *   • Dry air pressure & dew point measurement log (daily monitoring)
 *   • Impact recorder removal record
 *   • Core insulation test (CC-G, CL-G, CC-CL, Shield IR values)
 *   • Oil condition for oil-filled transformers (BDV, PPM, oil level)
 *   • Accessory inspection verification checklist
 *
 * Table: receiptInspections
 */

const ViewReceiptInspection = (() => {

  const INSPECTION_TYPES = [
    { value: 'ON_ARRIVAL',         label: 'On Arrival at Site',         seq: 1 },
    { value: 'PRE_ERECTION',       label: 'Pre-Erection Measurement',   seq: 2 },
    { value: 'MONTHLY_MONITORING', label: 'Monthly Monitoring (Under Storage)', seq: 3 },
    { value: 'DAILY_PRESSURE',     label: 'Daily Dry Air Monitoring',   seq: 4 },
  ];

  const DEW_POINT_LIMIT_C = -55;

  const STATUS_MAP = {
    OK: 'badge-success', ATTENTION: 'badge-warning', FAIL: 'badge-danger', PENDING: 'badge-default',
  };

  /* ── Domain helpers ───────────────────────────────────────────────── */
  const RI = {
    all()              { return DB.all('receiptInspections').sort((a,b) => (b.inspectionDate||'').localeCompare(a.inspectionDate||'')); },
    find(id)           { return DB.find('receiptInspections', id); },
    byTransformer(tid) { return DB.filter('receiptInspections', r => r.transformerId === tid).sort((a,b) => (b.inspectionDate||'').localeCompare(a.inspectionDate||'')); },
    create(data, actor){ const r = DB.insert('receiptInspections', data); DB.audit(actor,'ReceiptInspection',r.id,'CREATE',null,r); return r; },
    update(id,patch,actor){ const p=RI.find(id); const r=DB.update('receiptInspections',id,patch); DB.audit(actor,'ReceiptInspection',id,'UPDATE',p,r); return r; },
    delete(id,actor){ const p=RI.find(id); DB.audit(actor,'ReceiptInspection',id,'DELETE',p,null); return DB.delete('receiptInspections',id); },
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
  function canEditRI() { return Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER', 'QA_INSPECTOR']); }
  function showTransformer(tid) {
    if (location.hash === '#/receiptinspection/' + tid) render(tid);
    else Router.navigate('/receiptinspection/' + tid);
  }
  function typeMeta(v) { return INSPECTION_TYPES.find(t => t.value === v) || { label: v, seq: 99 }; }
  function statusBadge(s) { return `<span class="badge ${STATUS_MAP[s]||'badge-default'}">${s||'—'}</span>`; }

  /* ── Render ───────────────────────────────────────────────────────── */
  function render(transformerId) {
    if (transformerId) { renderForTransformer(transformerId); return; }
    renderOverview();
  }

  function renderOverview() {
    setBreadcrumb([{ label: 'Receipt Inspections' }]);
    const all   = RI.all();
    const trans = Transformers.all();

    /* Summary by type */
    const typeCounts = {};
    INSPECTION_TYPES.forEach(t => { typeCounts[t.value] = 0; });
    all.forEach(r => { if (typeCounts[r.inspectionType] !== undefined) typeCounts[r.inspectionType]++; });

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Receipt Inspection & Pre-Erection Monitoring</h2>
          <div class="page-sub">Dry air, dew point, impact recorder, core insulation & accessory checks (Procedure Rev 3)</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" data-csp-onclick="ViewReceiptInspection.openAdd()">+ New Inspection</button>
        </div>
      </div>

      <!-- Summary cards -->
      <div class="stat-grid" style="margin-bottom:1.5rem">
        ${INSPECTION_TYPES.map(t => `
          <div class="stat-card">
            <div class="stat-label">${t.label}</div>
            <div class="stat-value">${typeCounts[t.value]}</div>
          </div>`).join('')}
      </div>

      <!-- Filter bar -->
      <div class="filter-bar" style="margin-bottom:1rem">
        <input type="search" id="ri-search" placeholder="Search transformer / inspector…"
          data-csp-oninput="ViewReceiptInspection.applyFilter()" style="min-width:200px">
        <select id="ri-type" data-csp-onchange="ViewReceiptInspection.applyFilter()">
          <option value="">All Types</option>
          ${INSPECTION_TYPES.map(t => `<option value="${t.value}">${t.label}</option>`).join('')}
        </select>
        <select id="ri-status" data-csp-onchange="ViewReceiptInspection.applyFilter()">
          <option value="">All Statuses</option>
          <option value="OK">OK</option>
          <option value="ATTENTION">Attention</option>
          <option value="FAIL">Fail</option>
        </select>
      </div>

      <!-- Table -->
      <div class="card" style="overflow:auto">
        <table class="data-table" id="ri-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Transformer</th>
              <th>Type</th>
              <th>Dry Air (bar)</th>
              <th>Dew Point (°C)</th>
              <th>RH (%)</th>
              <th>Ambient (°C)</th>
              <th>Status</th>
              <th>Inspector</th>
              <th></th>
            </tr>
          </thead>
          <tbody id="ri-tbody">
            ${all.length === 0 ? `<tr><td colspan="10" class="empty-state"><div class="empty-state-icon">🔍</div><div>No inspection records yet</div><div class="empty-state-sub">Log your first receipt inspection to begin monitoring</div></td></tr>` : all.map(r => rowHtml(r, trans)).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  function rowHtml(r, trans) {
    trans = trans || Transformers.all();
    const t   = trans.find(x => x.id === r.transformerId);
    const tag = t ? `${t.tagNumber}` : r.transformerId || '—';
    const u   = Users.find(r.inspectedById);
    const canEdit = Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER', 'QA_INSPECTOR']);
    return `
      <tr>
        <td style="font-size:.85rem">${fmtD(r.inspectionDate)}</td>
        <td><span class="font-mono" style="font-size:.82rem">${tag}</span>${t ? `<div style="font-size:.75rem;color:var(--gray-500)">${t.serialNumber}</div>` : ''}</td>
        <td><span class="badge badge-outline" style="font-size:.75rem">${typeMeta(r.inspectionType).label}</span></td>
        <td style="font-weight:600">${r.dryAirPressureBar != null ? r.dryAirPressureBar + ' bar' : '—'}</td>
        <td style="${r.dewPointC != null && r.dewPointC > DEW_POINT_LIMIT_C ? 'color:var(--red-500);font-weight:600' : ''}">${r.dewPointC != null ? r.dewPointC + ' °C' : '—'}</td>
        <td>${r.relativeHumidity != null ? r.relativeHumidity + '%' : '—'}</td>
        <td>${r.ambientTempC != null ? r.ambientTempC + ' °C' : '—'}</td>
        <td>${statusBadge(r.overallStatus)}</td>
        <td style="font-size:.82rem">${u ? u.fullName : '—'}</td>
        <td>
          <div style="display:flex;gap:.4rem">
            <button class="btn btn-sm btn-secondary" data-csp-onclick="ViewReceiptInspection.openDetail('${r.id}')">View</button>
            ${canEdit ? `<button class="btn btn-sm btn-secondary" data-csp-onclick="ViewReceiptInspection.confirmDelete('${r.id}')">✕</button>` : ''}
          </div>
        </td>
      </tr>`;
  }

  function renderForTransformer(tid) {
    const t    = Transformers.find(tid);
    const recs = RI.byTransformer(tid);
    setBreadcrumb([
      { label: 'Receipt Inspections', href: '/receiptinspection' },
      { label: t ? t.tagNumber : tid },
    ]);

    /* Latest values for quick summary */
    const latest = recs[0];

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Receipt Inspections — ${t ? t.tagNumber : tid}</h2>
          <div class="page-sub">${t ? t.serialNumber : ''} · ${t ? (t.mvaRating + ' MVA') : ''}</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" data-csp-onclick="Router.navigate('/receiptinspection')">← All</button>
          <button class="btn btn-primary" data-csp-onclick="ViewReceiptInspection.openAdd('${tid}')">+ New Record</button>
        </div>
      </div>

      ${latest ? `
        <!-- Latest values banner -->
        <div class="card" style="margin-bottom:1rem;padding:1rem;background:var(--brand-50,#eff6ff);border:1px solid var(--brand-200,#bfdbfe)">
          <div style="font-size:.75rem;font-weight:700;color:var(--brand-700,#1d4ed8);text-transform:uppercase;letter-spacing:.06em;margin-bottom:.5rem">Latest Reading — ${fmtD(latest.inspectionDate)}</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:.75rem">
            ${[
              ['Dry Air', latest.dryAirPressureBar != null ? latest.dryAirPressureBar + ' bar' : '—'],
              ['Dew Point', latest.dewPointC != null ? latest.dewPointC + ' °C' : '—'],
              ['Rel. Humidity', latest.relativeHumidity != null ? latest.relativeHumidity + '%' : '—'],
              ['Ambient Temp', latest.ambientTempC != null ? latest.ambientTempC + ' °C' : '—'],
              ['Status', latest.overallStatus || '—'],
            ].map(([k,v]) => `<div><div style="font-size:.7rem;color:var(--gray-500);font-weight:600">${k}</div><div style="font-weight:700;font-size:.95rem">${v}</div></div>`).join('')}
          </div>
        </div>` : ''}

      <div class="card" style="overflow:auto">
        <table class="data-table">
          <thead>
            <tr>
              <th>Date</th><th>Type</th><th>Dry Air (bar)</th>
              <th>Dew Point</th><th>RH%</th><th>Ambient</th>
              <th>Core IR CC-G</th><th>Oil BDV</th><th>Status</th><th></th>
            </tr>
          </thead>
          <tbody>
            ${recs.length === 0
              ? `<tr><td colspan="10" class="empty-state"><div class="empty-state-icon">📋</div><div>No records for this transformer</div></td></tr>`
              : recs.map(r => `
                <tr>
                  <td>${fmtD(r.inspectionDate)}</td>
                  <td><span class="badge badge-outline" style="font-size:.75rem">${typeMeta(r.inspectionType).label}</span></td>
                  <td>${r.dryAirPressureBar != null ? r.dryAirPressureBar + ' bar' : '—'}</td>
                  <td style="${r.dewPointC != null && r.dewPointC > DEW_POINT_LIMIT_C ? 'color:var(--red-500);font-weight:600':''}">${r.dewPointC != null ? r.dewPointC + ' °C' : '—'}</td>
                  <td>${r.relativeHumidity != null ? r.relativeHumidity + '%' : '—'}</td>
                  <td>${r.ambientTempC != null ? r.ambientTempC + ' °C' : '—'}</td>
                  <td>${r.coreIrCcG != null ? r.coreIrCcG + ' MΩ' : '—'}</td>
                  <td>${r.oilBdvKv != null ? r.oilBdvKv + ' kV' : '—'}</td>
                  <td>${statusBadge(r.overallStatus)}</td>
                  <td>
                    <button class="btn btn-sm btn-secondary" data-csp-onclick="ViewReceiptInspection.openDetail('${r.id}')">View</button>
                    ${canEditRI() ? `<button class="btn btn-sm btn-secondary" data-csp-onclick="ViewReceiptInspection.confirmDelete('${r.id}')">✕</button>` : ''}
                  </td>
                </tr>`).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  /* ── Filter ───────────────────────────────────────────────────────── */
  function applyFilter() {
    const q      = (document.getElementById('ri-search')?.value || '').toLowerCase();
    const type   = document.getElementById('ri-type')?.value || '';
    const status = document.getElementById('ri-status')?.value || '';
    const trans  = Transformers.all();
    const rows   = document.querySelectorAll('#ri-tbody tr[data-id], #ri-tbody tr');

    RI.all().forEach((r, i) => {
      const t   = trans.find(x => x.id === r.transformerId);
      const tag = (t ? t.tagNumber + ' ' + t.serialNumber : '').toLowerCase();
      const u   = Users.find(r.inspectedById);
      const name = u ? u.fullName.toLowerCase() : '';
      const show = (!q || tag.includes(q) || name.includes(q))
                && (!type || r.inspectionType === type)
                && (!status || r.overallStatus === status);
      const el = document.querySelectorAll('#ri-tbody tr')[i];
      if (el) el.style.display = show ? '' : 'none';
    });
  }

  /* ── Detail Modal ─────────────────────────────────────────────────── */
  function openDetail(id) {
    const r = RI.find(id);
    if (!r) return;
    const t = Transformers.find(r.transformerId);
    const u = Users.find(r.inspectedById);

    const section = (title) => `<div class="form-section-title" style="margin-top:1rem">${title}</div>`;
    const field = (label, val) => val != null && val !== '' && val !== null
      ? `<div style="display:flex;justify-content:space-between;padding:.35rem 0;border-bottom:1px solid var(--gray-100)"><span style="color:var(--gray-500);font-size:.85rem">${label}</span><span style="font-weight:600;font-size:.85rem">${val}</span></div>`
      : '';

    Modal.open(`Receipt Inspection — ${fmtD(r.inspectionDate)}`, `
      <div style="max-height:70vh;overflow-y:auto;padding-right:.5rem">
        ${section('Transformer')}
        ${field('Tag Number', t ? t.tagNumber : r.transformerId)}
        ${field('Serial Number', t ? t.serialNumber : '')}
        ${field('Inspection Type', typeMeta(r.inspectionType).label)}
        ${field('Date', fmtD(r.inspectionDate))}
        ${field('Inspector', u ? u.fullName : r.inspectedById)}
        ${field('Overall Status', r.overallStatus)}

        ${section('Dry Air & Dew Point')}
        ${field('Dry Air Pressure (bar)', r.dryAirPressureBar)}
        ${field('Dew Point (°C)', r.dewPointC)}
        ${field('Ambient Temperature (°C)', r.ambientTempC)}
        ${field('Relative Humidity (%)', r.relativeHumidity)}
        ${field('CFT-IR Values at 1.5 kV', r.cftIrValues)}
        ${field('Dew Point Meter Make', r.dewPointMeterMake)}
        ${field('Dew Point Meter Model', r.dewPointMeterModel)}
        ${field('Dew Point Meter Calibration Date', fmtD(r.dewPointMeterCalibDate))}

        ${r.impactRecorderMake || r.impactRecorderSerial ? section('Impact Recorder') : ''}
        ${field('Make & Model', r.impactRecorderMake)}
        ${field('Serial No.', r.impactRecorderSerial)}
        ${field('No. of Recorders', r.impactRecorderCount)}
        ${field('Status at Removal', r.impactRecorderStatus)}
        ${field('Removed At', fmtDT(r.impactRecorderRemovedAt))}

        ${r.coreIrCcG != null || r.coreIrClG != null ? section('Core Insulation Test') : ''}
        ${field('CC-G (1 kV DC) MΩ', r.coreIrCcG)}
        ${field('CL-G (1 kV DC) MΩ', r.coreIrClG)}
        ${field('CC-CL (1 kV DC) MΩ', r.coreIrCcCl)}
        ${field('Shield 1 – Shield 2 (500V) MΩ', r.shield1Shield2)}
        ${field('Shield 1 – G (500V) MΩ', r.shield1G)}
        ${field('Shield 2 – G (500V) MΩ', r.shield2G)}
        ${field('IR Tester Make', r.irTesterMake)}
        ${field('IR Tester Model', r.irTesterModel)}
        ${field('IR Tester Calibration Date', fmtD(r.irTesterCalibDate))}

        ${r.oilBdvKv != null ? section('Oil Condition (Oil-Filled Storage)') : ''}
        ${field('Oil Level in TOG', r.oilLevelMm)}
        ${field('BDV (kV)', r.oilBdvKv)}
        ${field('Moisture (PPM)', r.oilPpmValue)}
        ${field('CFT-IR at 1.5 kV', r.cftIrValues)}

        ${r.accessoriesChecked ? section('Accessory Inspection') : ''}
        ${field('Cooler Pipeline', r.coolerPipelineStatus)}
        ${field('Headers', r.headersStatus)}
        ${field('Radiators', r.radiatorsStatus)}
        ${field('Conservator (Main)', r.conservatorMainStatus)}
        ${field('Conservator (OLTC)', r.conservatorOltcStatus)}
        ${field('Other Pipelines', r.otherPipelinesStatus)}
        ${field('Pressure Test (5 PSI 24h)', r.pressureTestStatus)}

        ${r.notes ? section('Notes') : ''}
        ${r.notes ? `<p style="font-size:.875rem;color:var(--gray-700);margin:.5rem 0">${r.notes}</p>` : ''}
      </div>
      <div class="form-actions">
        <button class="btn btn-secondary" data-csp-onclick="Modal.close()">Close</button>
        ${canEditRI() ? `<button class="btn btn-primary" data-csp-onclick="Modal.close();ViewReceiptInspection.openEdit('${r.id}')">Edit</button>` : ''}
      </div>
    `, 'lg');
  }

  /* ── Add / Edit Modal ─────────────────────────────────────────────── */
  function openAdd(presetTransformerId) {
    if (!Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER', 'QA_INSPECTOR'])) {
      toast('Permission denied', 'error'); return;
    }
    const transformers = Transformers.all();
    Modal.open('New Receipt Inspection', formHtml(null, presetTransformerId, transformers), 'xl');
    document.getElementById('ri-form').addEventListener('submit', e => {
      e.preventDefault();
      const data = collectForm();
      if (!data.transformerId) { toast('Select a transformer', 'error'); return; }
      RI.create({ ...data }, Auth.currentUser().id);
      Modal.close();
      toast('Inspection record saved ✓', 'success');
      showTransformer(data.transformerId);
    });
  }

  function openEdit(id) {
    if (!canEditRI()) { toast('Permission denied', 'error'); return; }
    const r = RI.find(id);
    if (!r) return;
    const transformers = Transformers.all();
    Modal.open('Edit Receipt Inspection', formHtml(r, r.transformerId, transformers), 'xl');
    document.getElementById('ri-form').addEventListener('submit', e => {
      e.preventDefault();
      const data = collectForm();
      RI.update(id, data, Auth.currentUser().id);
      Modal.close();
      toast('Record updated ✓', 'success');
      showTransformer(data.transformerId);
    });
  }

  function formHtml(r, presetTid, transformers) {
    const v = r || {};
    const today = new Date().toISOString().slice(0, 10);
    return `
    <form id="ri-form" style="max-height:75vh;overflow-y:auto;padding-right:.5rem">
      <div class="form-section-title">Identification</div>
      <div class="form-row">
        <div class="form-group">
          <label for="receiptinspection-transformerId-1">Transformer *</label>
          <select name="transformerId" required id="receiptinspection-transformerId-1">
            <option value="">— Select —</option>
            ${transformers.map(t => `<option value="${t.id}" ${(v.transformerId||presetTid)===t.id?'selected':''}>${t.tagNumber} — ${t.serialNumber}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="receiptinspection-inspectionType-2">Inspection Type *</label>
          <select name="inspectionType" required id="receiptinspection-inspectionType-2">
            ${INSPECTION_TYPES.map(t => `<option value="${t.value}" ${v.inspectionType===t.value?'selected':''}>${t.label}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="receiptinspection-inspectionDate-3">Inspection Date *</label>
          <input name="inspectionDate" type="date" required value="${(v.inspectionDate||today).slice(0,10)}" id="receiptinspection-inspectionDate-3">
        </div>
        <div class="form-group">
          <label for="receiptinspection-overallStatus-4">Overall Status</label>
          <select name="overallStatus" id="receiptinspection-overallStatus-4">
            <option value="OK" ${(v.overallStatus||'OK')==='OK'?'selected':''}>OK</option>
            <option value="ATTENTION" ${v.overallStatus==='ATTENTION'?'selected':''}>Attention Required</option>
            <option value="FAIL" ${v.overallStatus==='FAIL'?'selected':''}>Fail / Action Needed</option>
            <option value="PENDING" ${v.overallStatus==='PENDING'?'selected':''}>Pending</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="receiptinspection-fillingMedium-5">Filling Medium as Received</label>
          <select name="fillingMedium" id="receiptinspection-fillingMedium-5">
            <option value="">— Select —</option>
            <option value="GAS_DRY_AIR" ${v.fillingMedium==='GAS_DRY_AIR'?'selected':''}>Gas / Dry Air Filled</option>
            <option value="OIL_FILLED" ${v.fillingMedium==='OIL_FILLED'?'selected':''}>Oil Filled (Main Tank)</option>
          </select>
          <div style="font-size:.72rem;color:var(--gray-500);margin-top:.2rem">Gas/dry-air filled → record pressure, dew point, gas temp &amp; humidity below. Oil filled → record oil condition section.</div>
        </div>
        <div class="form-group">
          <label for="receiptinspection-photoRef-6">Photo Record Reference</label>
          <input name="photoRef" value="${v.photoRef||''}" placeholder="Photo IDs / Photo Log reference (manual readings)" id="receiptinspection-photoRef-6">
        </div>
      </div>
      <div class="info-banner" style="margin-bottom:.75rem;font-size:.78rem">
        Pre-erection storage must not exceed <strong>90 days including transportation time</strong>. Plan erection accordingly
        and escalate if the storage clock approaches the limit.
      </div>

      <div class="form-section-title">Dry Air Pressure & Dew Point (Procedure Part A)</div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr 1fr">
        <div class="form-group">
          <label for="receiptinspection-dryAirPressureBar-7">Dry Air Pressure (bar)</label>
          <input name="dryAirPressureBar" type="number" step="0.01" min="0" value="${v.dryAirPressureBar ?? ''}" placeholder="e.g. 0.35" id="receiptinspection-dryAirPressureBar-7">
        </div>
        <div class="form-group">
          <label for="receiptinspection-dewPointC-8">Dew Point (°C)</label>
          <input name="dewPointC" type="number" step="0.1" value="${v.dewPointC ?? ''}" placeholder="e.g. -55" id="receiptinspection-dewPointC-8">
          <div style="font-size:.72rem;color:var(--gray-500);margin-top:.2rem">Acceptable: ${DEW_POINT_LIMIT_C.toString().replace('-', '−')}°C or lower</div>
        </div>
        <div class="form-group">
          <label for="receiptinspection-ambientTempC-9">Ambient Temp (°C)</label>
          <input name="ambientTempC" type="number" step="0.5" value="${v.ambientTempC ?? ''}" placeholder="e.g. 32" id="receiptinspection-ambientTempC-9">
        </div>
        <div class="form-group">
          <label for="receiptinspection-relativeHumidity-10">Rel. Humidity (%)</label>
          <input name="relativeHumidity" type="number" step="0.1" min="0" max="100" value="${v.relativeHumidity ?? ''}" placeholder="e.g. 65" id="receiptinspection-relativeHumidity-10">
          <div style="font-size:.72rem;color:var(--gray-500);margin-top:.2rem">Max allowed for open tank: 80%</div>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="receiptinspection-cftIrValues-11">CFT-IR Values at 1.5 kV</label>
          <input name="cftIrValues" value="${v.cftIrValues||''}" placeholder="e.g. 250 GΩ — record actual reading" id="receiptinspection-cftIrValues-11">
        </div>
        <div class="form-group">
          <label for="receiptinspection-measuredByName-12">Measurement Performed By (Name)</label>
          <input name="measuredByName" value="${v.measuredByName||''}" placeholder="Inspector name" id="receiptinspection-measuredByName-12">
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="receiptinspection-dewPointMeterMake-13">Dew Point Meter Make</label>
          <input name="dewPointMeterMake" value="${v.dewPointMeterMake||''}" placeholder="e.g. Vaisala" id="receiptinspection-dewPointMeterMake-13">
        </div>
        <div class="form-group">
          <label for="receiptinspection-dewPointMeterModel-14">Dew Point Meter Model</label>
          <input name="dewPointMeterModel" value="${v.dewPointMeterModel||''}" placeholder="Model no." id="receiptinspection-dewPointMeterModel-14">
        </div>
        <div class="form-group">
          <label for="receiptinspection-dewPointMeterCalibDate-15">Calibration Date</label>
          <input name="dewPointMeterCalibDate" type="date" value="${(v.dewPointMeterCalibDate||'').slice(0,10)}" id="receiptinspection-dewPointMeterCalibDate-15">
        </div>
      </div>

      <div class="form-section-title">Oil Condition (if Oil-Filled Storage)</div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="receiptinspection-oilLevelMm-16">Oil Level in TOG</label>
          <input name="oilLevelMm" type="number" step="any" value="${v.oilLevelMm ?? ''}" placeholder="mm" id="receiptinspection-oilLevelMm-16">
        </div>
        <div class="form-group">
          <label for="receiptinspection-oilBdvKv-17">Oil BDV (kV)</label>
          <input name="oilBdvKv" type="number" step="any" min="0" value="${v.oilBdvKv ?? ''}" placeholder="e.g. 65" id="receiptinspection-oilBdvKv-17">
        </div>
        <div class="form-group">
          <label for="receiptinspection-oilPpmValue-18">Oil Moisture (PPM)</label>
          <input name="oilPpmValue" type="number" step="any" min="0" value="${v.oilPpmValue ?? ''}" placeholder="e.g. 12" id="receiptinspection-oilPpmValue-18">
        </div>
      </div>

      <div class="form-section-title">Impact Recorder Record</div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="receiptinspection-impactRecorderCount-19">No. of Impact Recorders</label>
          <input name="impactRecorderCount" type="number" min="1" value="${v.impactRecorderCount ?? ''}" placeholder="e.g. 2" id="receiptinspection-impactRecorderCount-19">
        </div>
        <div class="form-group">
          <label for="receiptinspection-impactRecorderMake-20">Make & Model</label>
          <input name="impactRecorderMake" value="${v.impactRecorderMake||''}" placeholder="Make and model" id="receiptinspection-impactRecorderMake-20">
        </div>
        <div class="form-group">
          <label for="receiptinspection-impactRecorderSerial-21">Serial No.(s)</label>
          <input name="impactRecorderSerial" value="${v.impactRecorderSerial||''}" placeholder="Comma-separated if multiple" id="receiptinspection-impactRecorderSerial-21">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="receiptinspection-impactRecorderStatus-22">Status at Removal</label>
          <select name="impactRecorderStatus" id="receiptinspection-impactRecorderStatus-22">
            <option value="">— N/A —</option>
            <option value="ON" ${v.impactRecorderStatus==='ON'?'selected':''}>ON (Normal)</option>
            <option value="OFF" ${v.impactRecorderStatus==='OFF'?'selected':''}>OFF</option>
            <option value="DAMAGED" ${v.impactRecorderStatus==='DAMAGED'?'selected':''}>Damaged</option>
          </select>
        </div>
        <div class="form-group">
          <label for="receiptinspection-impactRecorderRemovedAt-23">Date & Time of Removal</label>
          <input name="impactRecorderRemovedAt" type="datetime-local" value="${v.impactRecorderRemovedAt ? new Date(new Date(v.impactRecorderRemovedAt).getTime() - new Date(v.impactRecorderRemovedAt).getTimezoneOffset()*60000).toISOString().slice(0,16) : ''}" id="receiptinspection-impactRecorderRemovedAt-23">
        </div>
      </div>

      <div class="form-section-title">Core Insulation Test (CC, CL, Shield IR Values)</div>
      <div style="font-size:.8rem;color:var(--gray-500);margin-bottom:.5rem">Apply 1 kV DC with shorting link removed. Re-connect after measurement.</div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="receiptinspection-coreIrCcG-24">CC-G @ 1 kV (MΩ)</label>
          <input name="coreIrCcG" type="number" step="any" min="0" value="${v.coreIrCcG ?? ''}" placeholder="MΩ" id="receiptinspection-coreIrCcG-24">
        </div>
        <div class="form-group">
          <label for="receiptinspection-coreIrClG-25">CL-G @ 1 kV (MΩ)</label>
          <input name="coreIrClG" type="number" step="any" min="0" value="${v.coreIrClG ?? ''}" placeholder="MΩ" id="receiptinspection-coreIrClG-25">
        </div>
        <div class="form-group">
          <label for="receiptinspection-coreIrCcCl-26">CC-CL @ 1 kV (MΩ)</label>
          <input name="coreIrCcCl" type="number" step="any" min="0" value="${v.coreIrCcCl ?? ''}" placeholder="MΩ" id="receiptinspection-coreIrCcCl-26">
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="receiptinspection-shield1Shield2-27">Shield 1–Shield 2 @ 500V (MΩ)</label>
          <input name="shield1Shield2" type="number" step="any" min="0" value="${v.shield1Shield2 ?? ''}" placeholder="MΩ (shunt reactors only)" id="receiptinspection-shield1Shield2-27">
        </div>
        <div class="form-group">
          <label for="receiptinspection-shield1G-28">Shield 1–G @ 500V (MΩ)</label>
          <input name="shield1G" type="number" step="any" min="0" value="${v.shield1G ?? ''}" placeholder="MΩ" id="receiptinspection-shield1G-28">
        </div>
        <div class="form-group">
          <label for="receiptinspection-shield2G-29">Shield 2–G @ 500V (MΩ)</label>
          <input name="shield2G" type="number" step="any" min="0" value="${v.shield2G ?? ''}" placeholder="MΩ" id="receiptinspection-shield2G-29">
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label for="receiptinspection-irTesterMake-30">IR Tester Make</label>
          <input name="irTesterMake" value="${v.irTesterMake||''}" placeholder="e.g. Megger, Fluke" id="receiptinspection-irTesterMake-30">
        </div>
        <div class="form-group">
          <label for="receiptinspection-irTesterModel-31">IR Tester Model</label>
          <input name="irTesterModel" value="${v.irTesterModel||''}" placeholder="Model no." id="receiptinspection-irTesterModel-31">
        </div>
        <div class="form-group">
          <label for="receiptinspection-irTesterCalibDate-32">IR Tester Calibration Date</label>
          <input name="irTesterCalibDate" type="date" value="${(v.irTesterCalibDate||'').slice(0,10)}" id="receiptinspection-irTesterCalibDate-32">
        </div>
      </div>

      <div class="form-section-title">Accessory Inspection (Part B)</div>
      <div style="font-size:.75rem;color:var(--gray-500);margin-bottom:.5rem">Record inspection results for each accessory</div>
      <div class="form-row">
        <div class="form-group">
          <label for="receiptinspection-coolerPipelineStatus-33">Cooler Pipeline Condition</label>
          <select name="coolerPipelineStatus" id="receiptinspection-coolerPipelineStatus-33">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.coolerPipelineStatus==='OK'?'selected':''}>OK — Clean & Paint Good</option>
            <option value="CLEANED" ${v.coolerPipelineStatus==='CLEANED'?'selected':''}>Cleaned & Touched Up</option>
            <option value="ATTENTION" ${v.coolerPipelineStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
        <div class="form-group">
          <label for="receiptinspection-radiatorsStatus-34">Radiators Condition</label>
          <select name="radiatorsStatus" id="receiptinspection-radiatorsStatus-34">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.radiatorsStatus==='OK'?'selected':''}>OK — Pressure Maintained</option>
            <option value="FLUSHED" ${v.radiatorsStatus==='FLUSHED'?'selected':''}>Oil Flushed & Clean</option>
            <option value="ATTENTION" ${v.radiatorsStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="receiptinspection-conservatorMainStatus-35">Conservator — Main Tank</label>
          <select name="conservatorMainStatus" id="receiptinspection-conservatorMainStatus-35">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.conservatorMainStatus==='OK'?'selected':''}>OK</option>
            <option value="CLEANED" ${v.conservatorMainStatus==='CLEANED'?'selected':''}>Cleaned & COPS Replaced</option>
            <option value="ATTENTION" ${v.conservatorMainStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
        <div class="form-group">
          <label for="receiptinspection-conservatorOltcStatus-36">Conservator — OLTC</label>
          <select name="conservatorOltcStatus" id="receiptinspection-conservatorOltcStatus-36">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.conservatorOltcStatus==='OK'?'selected':''}>OK</option>
            <option value="CLEANED" ${v.conservatorOltcStatus==='CLEANED'?'selected':''}>Cleaned</option>
            <option value="ATTENTION" ${v.conservatorOltcStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="receiptinspection-headersStatus-37">Headers Condition</label>
          <select name="headersStatus" id="receiptinspection-headersStatus-37">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.headersStatus==='OK'?'selected':''}>OK — Positive Pressure</option>
            <option value="CLEANED" ${v.headersStatus==='CLEANED'?'selected':''}>Cleaned & Gaskets Replaced</option>
            <option value="ATTENTION" ${v.headersStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
        <div class="form-group">
          <label for="receiptinspection-otherPipelinesStatus-38">Other Pipelines (BR, OSR, PRD)</label>
          <select name="otherPipelinesStatus" id="receiptinspection-otherPipelinesStatus-38">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.otherPipelinesStatus==='OK'?'selected':''}>OK</option>
            <option value="CLEANED" ${v.otherPipelinesStatus==='CLEANED'?'selected':''}>Cleaned & Flushed</option>
            <option value="ATTENTION" ${v.otherPipelinesStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="receiptinspection-accessoriesReceivedStatus-39">Accessories Received Condition</label>
          <select name="accessoriesReceivedStatus" id="receiptinspection-accessoriesReceivedStatus-39">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.accessoriesReceivedStatus==='OK'?'selected':''}>OK — Complete &amp; Undamaged</option>
            <option value="SHORTAGE" ${v.accessoriesReceivedStatus==='SHORTAGE'?'selected':''}>Shortage — Items Missing</option>
            <option value="DAMAGED" ${v.accessoriesReceivedStatus==='DAMAGED'?'selected':''}>Damage Observed</option>
          </select>
        </div>
        <div class="form-group">
          <label for="receiptinspection-bushingPackingStatus-40">Bushing Packing Cases Condition</label>
          <select name="bushingPackingStatus" id="receiptinspection-bushingPackingStatus-40">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.bushingPackingStatus==='OK'?'selected':''}>OK — Intact</option>
            <option value="DAMAGED" ${v.bushingPackingStatus==='DAMAGED'?'selected':''}>Damaged — Inspect Contents</option>
            <option value="ATTENTION" ${v.bushingPackingStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="receiptinspection-controlCubiclesStatus-41">Control Cubicles Received Condition</label>
          <select name="controlCubiclesStatus" id="receiptinspection-controlCubiclesStatus-41">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.controlCubiclesStatus==='OK'?'selected':''}>OK</option>
            <option value="DAMAGED" ${v.controlCubiclesStatus==='DAMAGED'?'selected':''}>Damaged</option>
            <option value="ATTENTION" ${v.controlCubiclesStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
        <div class="form-group">
          <label for="receiptinspection-instrumentsValvesStatus-42">Instruments, Valves &amp; Gaskets Condition</label>
          <select name="instrumentsValvesStatus" id="receiptinspection-instrumentsValvesStatus-42">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.instrumentsValvesStatus==='OK'?'selected':''}>OK</option>
            <option value="DAMAGED" ${v.instrumentsValvesStatus==='DAMAGED'?'selected':''}>Damaged / Short Supply</option>
            <option value="ATTENTION" ${v.instrumentsValvesStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="receiptinspection-smallPipelinesStatus-43">Small Pipelines &amp; Turrets Condition</label>
          <select name="smallPipelinesStatus" id="receiptinspection-smallPipelinesStatus-43">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.smallPipelinesStatus==='OK'?'selected':''}>OK</option>
            <option value="DAMAGED" ${v.smallPipelinesStatus==='DAMAGED'?'selected':''}>Damaged</option>
            <option value="ATTENTION" ${v.smallPipelinesStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
        <div class="form-group">
          <label for="receiptinspection-pressureTestStatus-44">Pressure Test (5 PSI / 24h) Result</label>
          <select name="pressureTestStatus" id="receiptinspection-pressureTestStatus-44">
            <option value="">— Not done —</option>
            <option value="PASS" ${v.pressureTestStatus==='PASS'?'selected':''}>Pass — No Leakage</option>
            <option value="FAIL" ${v.pressureTestStatus==='FAIL'?'selected':''}>Fail — Leakage Found</option>
            <option value="PENDING" ${v.pressureTestStatus==='PENDING'?'selected':''}>Pending</option>
          </select>
        </div>
        <div class="form-group">
          <label style="display:flex;align-items:center;gap:.4rem;font-weight:normal;cursor:pointer">
            <input type="checkbox" name="accessoriesChecked" ${v.accessoriesChecked?'checked':''} style="width:auto">
            All Accessories Inspected & Cleared
          </label>
        </div>
      </div>

      <div class="form-section-title">Notes & Observations</div>
      <div class="form-group">
        <label for="receiptinspection-notes-45">Notes</label>
        <textarea name="notes" rows="3" placeholder="Physical damage, deviations, actions taken, photographs submitted to OEM…" id="receiptinspection-notes-45">${v.notes||''}</textarea>
      </div>
      <div class="form-group">
        <label for="receiptinspection-inspectedById-46">Inspector</label>
        <select name="inspectedById" id="receiptinspection-inspectedById-46">
          <option value="">— Select —</option>
          ${Users.all().map(u => `<option value="${u.id}" ${v.inspectedById===u.id?'selected':''}>${u.fullName}</option>`).join('')}
        </select>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Inspection Record</button>
      </div>
    </form>`;
  }

  function collectForm() {
    const f  = document.getElementById('ri-form');
    const fd = new FormData(f);
    const pf = k => { const s = fd.get(k); if (s === null || s === '') return null; const n = parseFloat(s); return Number.isFinite(n) ? n : null; };
    const pi = k => { const s = fd.get(k); if (s === null || s === '') return null; const n = parseInt(s, 10); return Number.isFinite(n) ? n : null; };
    return {
      transformerId:          fd.get('transformerId'),
      inspectionType:         fd.get('inspectionType'),
      inspectionDate:         fd.get('inspectionDate') ? new Date(fd.get('inspectionDate')).toISOString() : null,
      overallStatus:          fd.get('overallStatus') || 'OK',
      dryAirPressureBar:      pf('dryAirPressureBar'),
      dewPointC:              pf('dewPointC'),
      ambientTempC:           pf('ambientTempC'),
      relativeHumidity:       pf('relativeHumidity'),
      cftIrValues:            fd.get('cftIrValues') || null,
      measuredByName:         fd.get('measuredByName') || null,
      dewPointMeterMake:      fd.get('dewPointMeterMake') || null,
      dewPointMeterModel:     fd.get('dewPointMeterModel') || null,
      dewPointMeterCalibDate: fd.get('dewPointMeterCalibDate') ? new Date(fd.get('dewPointMeterCalibDate')).toISOString() : null,
      oilLevelMm:             pf('oilLevelMm'),
      oilBdvKv:               pf('oilBdvKv'),
      oilPpmValue:            pf('oilPpmValue'),
      impactRecorderCount:    pi('impactRecorderCount'),
      impactRecorderMake:     fd.get('impactRecorderMake') || null,
      impactRecorderSerial:   fd.get('impactRecorderSerial') || null,
      impactRecorderStatus:   fd.get('impactRecorderStatus') || null,
      impactRecorderRemovedAt: fd.get('impactRecorderRemovedAt') ? new Date(fd.get('impactRecorderRemovedAt')).toISOString() : null,
      coreIrCcG:              pf('coreIrCcG'),
      coreIrClG:              pf('coreIrClG'),
      coreIrCcCl:             pf('coreIrCcCl'),
      shield1Shield2:         pf('shield1Shield2'),
      shield1G:               pf('shield1G'),
      shield2G:               pf('shield2G'),
      irTesterMake:           fd.get('irTesterMake') || null,
      irTesterModel:          fd.get('irTesterModel') || null,
      irTesterCalibDate:      fd.get('irTesterCalibDate') ? new Date(fd.get('irTesterCalibDate')).toISOString() : null,
      coolerPipelineStatus:   fd.get('coolerPipelineStatus') || null,
      radiatorsStatus:        fd.get('radiatorsStatus') || null,
      headersStatus:          fd.get('headersStatus') || null,
      conservatorMainStatus:  fd.get('conservatorMainStatus') || null,
      conservatorOltcStatus:  fd.get('conservatorOltcStatus') || null,
      otherPipelinesStatus:   fd.get('otherPipelinesStatus') || null,
      // R1 review (Section 04): filling medium, photo ref, receipt-condition fields
      fillingMedium:            fd.get('fillingMedium') || null,
      photoRef:                 fd.get('photoRef') || null,
      accessoriesReceivedStatus: fd.get('accessoriesReceivedStatus') || null,
      bushingPackingStatus:     fd.get('bushingPackingStatus') || null,
      controlCubiclesStatus:    fd.get('controlCubiclesStatus') || null,
      instrumentsValvesStatus:  fd.get('instrumentsValvesStatus') || null,
      smallPipelinesStatus:     fd.get('smallPipelinesStatus') || null,
      pressureTestStatus:     fd.get('pressureTestStatus') || null,
      accessoriesChecked:     !!fd.get('accessoriesChecked'),
      inspectedById:          fd.get('inspectedById') || null,
      notes:                  fd.get('notes') || null,
    };
  }

  /* ── Delete ───────────────────────────────────────────────────────── */
  function confirmDelete(id) {
    if (!canEditRI()) { toast('Permission denied', 'error'); return; }
    const r = RI.find(id);
    if (!r) return;
    Modal.confirmDanger('Delete Inspection Record', `Delete inspection record dated ${fmtD(r.inspectionDate)}?`, () => {
      RI.delete(id, Auth.currentUser().id);
      toast('Record deleted', 'danger');
      showTransformer(r.transformerId);
    });
  }

  /* ── Public API ──────────────────────────────────────────────────── */
  return { render, openAdd, openEdit, openDetail, confirmDelete, applyFilter };
})();
