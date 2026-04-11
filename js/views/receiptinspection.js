/**
 * views/receiptinspection.js — Transformer Receipt Inspection & Pre-Erection Monitoring
 *
 * Covers CG Procedure Rev 3 — Part A & Part B pre-erection checks:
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
    { value: 'MONTHLY_MONITORING', label: 'Monthly Monitoring (3-Month)', seq: 3 },
    { value: 'DAILY_PRESSURE',     label: 'Daily Dry Air Monitoring',   seq: 4 },
  ];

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
          <div class="page-sub">Dry air, dew point, impact recorder, core insulation & accessory checks (CG Procedure Rev 3)</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="ViewReceiptInspection.openAdd()">+ New Inspection</button>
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
          oninput="ViewReceiptInspection.applyFilter()" style="min-width:200px">
        <select id="ri-type" onchange="ViewReceiptInspection.applyFilter()">
          <option value="">All Types</option>
          ${INSPECTION_TYPES.map(t => `<option value="${t.value}">${t.label}</option>`).join('')}
        </select>
        <select id="ri-status" onchange="ViewReceiptInspection.applyFilter()">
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
    const canEdit = Auth.can(['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR']);
    return `
      <tr>
        <td style="font-size:.85rem">${fmtD(r.inspectionDate)}</td>
        <td><span class="font-mono" style="font-size:.82rem">${tag}</span>${t ? `<div style="font-size:.75rem;color:var(--gray-500)">${t.serialNumber}</div>` : ''}</td>
        <td><span class="badge badge-outline" style="font-size:.75rem">${typeMeta(r.inspectionType).label}</span></td>
        <td style="font-weight:600">${r.dryAirPressureBar != null ? r.dryAirPressureBar + ' bar' : '—'}</td>
        <td style="${r.dewPointC != null && r.dewPointC > -40 ? 'color:var(--red-500);font-weight:600' : ''}">${r.dewPointC != null ? r.dewPointC + ' °C' : '—'}</td>
        <td>${r.relativeHumidity != null ? r.relativeHumidity + '%' : '—'}</td>
        <td>${r.ambientTempC != null ? r.ambientTempC + ' °C' : '—'}</td>
        <td>${statusBadge(r.overallStatus)}</td>
        <td style="font-size:.82rem">${u ? u.fullName : '—'}</td>
        <td>
          <div style="display:flex;gap:.4rem">
            <button class="btn btn-sm btn-secondary" onclick="ViewReceiptInspection.openDetail('${r.id}')">View</button>
            ${canEdit ? `<button class="btn btn-sm btn-secondary" onclick="ViewReceiptInspection.confirmDelete('${r.id}')">✕</button>` : ''}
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
          <button class="btn btn-secondary" onclick="Router.navigate('/receiptinspection')">← All</button>
          <button class="btn btn-primary" onclick="ViewReceiptInspection.openAdd('${tid}')">+ New Record</button>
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
                  <td style="${r.dewPointC > -40 ? 'color:var(--red-500);font-weight:600':''}">${r.dewPointC != null ? r.dewPointC + ' °C' : '—'}</td>
                  <td>${r.relativeHumidity != null ? r.relativeHumidity + '%' : '—'}</td>
                  <td>${r.ambientTempC != null ? r.ambientTempC + ' °C' : '—'}</td>
                  <td>${r.coreIrCcG != null ? r.coreIrCcG + ' MΩ' : '—'}</td>
                  <td>${r.oilBdvKv != null ? r.oilBdvKv + ' kV' : '—'}</td>
                  <td>${statusBadge(r.overallStatus)}</td>
                  <td>
                    <button class="btn btn-sm btn-secondary" onclick="ViewReceiptInspection.openDetail('${r.id}')">View</button>
                    <button class="btn btn-sm btn-secondary" onclick="ViewReceiptInspection.confirmDelete('${r.id}')">✕</button>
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
        ${field('Oil Level in MOG (mm)', r.oilLevelMm)}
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
        <button class="btn btn-secondary" onclick="Modal.close()">Close</button>
        <button class="btn btn-primary" onclick="Modal.close();ViewReceiptInspection.openEdit('${r.id}')">Edit</button>
      </div>
    `, 'lg');
  }

  /* ── Add / Edit Modal ─────────────────────────────────────────────── */
  function openAdd(presetTransformerId) {
    if (!Auth.can(['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR','SITE_ENGINEER'])) {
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
      render(data.transformerId);
    });
  }

  function openEdit(id) {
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
      render(data.transformerId);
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
          <label>Transformer *</label>
          <select name="transformerId" required>
            <option value="">— Select —</option>
            ${transformers.map(t => `<option value="${t.id}" ${(v.transformerId||presetTid)===t.id?'selected':''}>${t.tagNumber} — ${t.serialNumber}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Inspection Type *</label>
          <select name="inspectionType" required>
            ${INSPECTION_TYPES.map(t => `<option value="${t.value}" ${v.inspectionType===t.value?'selected':''}>${t.label}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Inspection Date *</label>
          <input name="inspectionDate" type="date" required value="${(v.inspectionDate||today).slice(0,10)}">
        </div>
        <div class="form-group">
          <label>Overall Status</label>
          <select name="overallStatus">
            <option value="OK" ${(v.overallStatus||'OK')==='OK'?'selected':''}>OK</option>
            <option value="ATTENTION" ${v.overallStatus==='ATTENTION'?'selected':''}>Attention Required</option>
            <option value="FAIL" ${v.overallStatus==='FAIL'?'selected':''}>Fail / Action Needed</option>
            <option value="PENDING" ${v.overallStatus==='PENDING'?'selected':''}>Pending</option>
          </select>
        </div>
      </div>

      <div class="form-section-title">Dry Air Pressure & Dew Point (CG Procedure Part A)</div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr 1fr">
        <div class="form-group">
          <label>Dry Air Pressure (bar)</label>
          <input name="dryAirPressureBar" type="number" step="0.01" min="0" value="${v.dryAirPressureBar||''}" placeholder="e.g. 0.35">
        </div>
        <div class="form-group">
          <label>Dew Point (°C)</label>
          <input name="dewPointC" type="number" step="0.1" value="${v.dewPointC||''}" placeholder="e.g. -55">
          <div style="font-size:.72rem;color:var(--gray-400);margin-top:.2rem">Acceptable: −55°C or lower</div>
        </div>
        <div class="form-group">
          <label>Ambient Temp (°C)</label>
          <input name="ambientTempC" type="number" step="0.5" value="${v.ambientTempC||''}" placeholder="e.g. 32">
        </div>
        <div class="form-group">
          <label>Rel. Humidity (%)</label>
          <input name="relativeHumidity" type="number" step="0.1" min="0" max="100" value="${v.relativeHumidity||''}" placeholder="e.g. 65">
          <div style="font-size:.72rem;color:var(--gray-400);margin-top:.2rem">Max allowed for open tank: 80%</div>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>CFT-IR Values at 1.5 kV</label>
          <input name="cftIrValues" value="${v.cftIrValues||''}" placeholder="e.g. 250 GΩ — record actual reading">
        </div>
        <div class="form-group">
          <label>Measurement Performed By (Name)</label>
          <input name="measuredByName" value="${v.measuredByName||''}" placeholder="Inspector name">
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label>Dew Point Meter Make</label>
          <input name="dewPointMeterMake" value="${v.dewPointMeterMake||''}" placeholder="e.g. Vaisala">
        </div>
        <div class="form-group">
          <label>Dew Point Meter Model</label>
          <input name="dewPointMeterModel" value="${v.dewPointMeterModel||''}" placeholder="Model no.">
        </div>
        <div class="form-group">
          <label>Calibration Date</label>
          <input name="dewPointMeterCalibDate" type="date" value="${(v.dewPointMeterCalibDate||'').slice(0,10)}">
        </div>
      </div>

      <div class="form-section-title">Oil Condition (if Oil-Filled Storage)</div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label>Oil Level in MOG (mm)</label>
          <input name="oilLevelMm" type="number" step="any" value="${v.oilLevelMm||''}" placeholder="mm">
        </div>
        <div class="form-group">
          <label>Oil BDV (kV)</label>
          <input name="oilBdvKv" type="number" step="any" min="0" value="${v.oilBdvKv||''}" placeholder="e.g. 65">
        </div>
        <div class="form-group">
          <label>Oil Moisture (PPM)</label>
          <input name="oilPpmValue" type="number" step="any" min="0" value="${v.oilPpmValue||''}" placeholder="e.g. 12">
        </div>
      </div>

      <div class="form-section-title">Impact Recorder Record</div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label>No. of Impact Recorders</label>
          <input name="impactRecorderCount" type="number" min="1" value="${v.impactRecorderCount||''}" placeholder="e.g. 2">
        </div>
        <div class="form-group">
          <label>Make & Model</label>
          <input name="impactRecorderMake" value="${v.impactRecorderMake||''}" placeholder="Make and model">
        </div>
        <div class="form-group">
          <label>Serial No.(s)</label>
          <input name="impactRecorderSerial" value="${v.impactRecorderSerial||''}" placeholder="Comma-separated if multiple">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Status at Removal</label>
          <select name="impactRecorderStatus">
            <option value="">— N/A —</option>
            <option value="ON" ${v.impactRecorderStatus==='ON'?'selected':''}>ON (Normal)</option>
            <option value="OFF" ${v.impactRecorderStatus==='OFF'?'selected':''}>OFF</option>
            <option value="DAMAGED" ${v.impactRecorderStatus==='DAMAGED'?'selected':''}>Damaged</option>
          </select>
        </div>
        <div class="form-group">
          <label>Date & Time of Removal</label>
          <input name="impactRecorderRemovedAt" type="datetime-local" value="${v.impactRecorderRemovedAt ? new Date(v.impactRecorderRemovedAt).toISOString().slice(0,16) : ''}">
        </div>
      </div>

      <div class="form-section-title">Core Insulation Test (CC, CL, Shield IR Values)</div>
      <div style="font-size:.8rem;color:var(--gray-500);margin-bottom:.5rem">Apply 1 kV DC with shorting link removed. Re-connect after measurement.</div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label>CC-G @ 1 kV (MΩ)</label>
          <input name="coreIrCcG" type="number" step="any" min="0" value="${v.coreIrCcG||''}" placeholder="MΩ">
        </div>
        <div class="form-group">
          <label>CL-G @ 1 kV (MΩ)</label>
          <input name="coreIrClG" type="number" step="any" min="0" value="${v.coreIrClG||''}" placeholder="MΩ">
        </div>
        <div class="form-group">
          <label>CC-CL @ 1 kV (MΩ)</label>
          <input name="coreIrCcCl" type="number" step="any" min="0" value="${v.coreIrCcCl||''}" placeholder="MΩ">
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label>Shield 1–Shield 2 @ 500V (MΩ)</label>
          <input name="shield1Shield2" type="number" step="any" min="0" value="${v.shield1Shield2||''}" placeholder="MΩ (shunt reactors only)">
        </div>
        <div class="form-group">
          <label>Shield 1–G @ 500V (MΩ)</label>
          <input name="shield1G" type="number" step="any" min="0" value="${v.shield1G||''}" placeholder="MΩ">
        </div>
        <div class="form-group">
          <label>Shield 2–G @ 500V (MΩ)</label>
          <input name="shield2G" type="number" step="any" min="0" value="${v.shield2G||''}" placeholder="MΩ">
        </div>
      </div>
      <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
        <div class="form-group">
          <label>IR Tester Make</label>
          <input name="irTesterMake" value="${v.irTesterMake||''}" placeholder="e.g. Megger, Fluke">
        </div>
        <div class="form-group">
          <label>IR Tester Model</label>
          <input name="irTesterModel" value="${v.irTesterModel||''}" placeholder="Model no.">
        </div>
        <div class="form-group">
          <label>IR Tester Calibration Date</label>
          <input name="irTesterCalibDate" type="date" value="${(v.irTesterCalibDate||'').slice(0,10)}">
        </div>
      </div>

      <div class="form-section-title">Accessory Inspection (Part B)</div>
      <div style="font-size:.75rem;color:var(--gray-500);margin-bottom:.5rem">Record inspection results for each accessory</div>
      <div class="form-row">
        <div class="form-group">
          <label>Cooler Pipeline Condition</label>
          <select name="coolerPipelineStatus">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.coolerPipelineStatus==='OK'?'selected':''}>OK — Clean & Paint Good</option>
            <option value="CLEANED" ${v.coolerPipelineStatus==='CLEANED'?'selected':''}>Cleaned & Touched Up</option>
            <option value="ATTENTION" ${v.coolerPipelineStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
        <div class="form-group">
          <label>Radiators Condition</label>
          <select name="radiatorsStatus">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.radiatorsStatus==='OK'?'selected':''}>OK — Pressure Maintained</option>
            <option value="FLUSHED" ${v.radiatorsStatus==='FLUSHED'?'selected':''}>Oil Flushed & Clean</option>
            <option value="ATTENTION" ${v.radiatorsStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Conservator — Main Tank</label>
          <select name="conservatorMainStatus">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.conservatorMainStatus==='OK'?'selected':''}>OK</option>
            <option value="CLEANED" ${v.conservatorMainStatus==='CLEANED'?'selected':''}>Cleaned & COPS Replaced</option>
            <option value="ATTENTION" ${v.conservatorMainStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
        <div class="form-group">
          <label>Conservator — OLTC</label>
          <select name="conservatorOltcStatus">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.conservatorOltcStatus==='OK'?'selected':''}>OK</option>
            <option value="CLEANED" ${v.conservatorOltcStatus==='CLEANED'?'selected':''}>Cleaned</option>
            <option value="ATTENTION" ${v.conservatorOltcStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Headers Condition</label>
          <select name="headersStatus">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.headersStatus==='OK'?'selected':''}>OK — Positive Pressure</option>
            <option value="CLEANED" ${v.headersStatus==='CLEANED'?'selected':''}>Cleaned & Gaskets Replaced</option>
            <option value="ATTENTION" ${v.headersStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
        <div class="form-group">
          <label>Other Pipelines (BR, OSR, PRD)</label>
          <select name="otherPipelinesStatus">
            <option value="">— Not checked —</option>
            <option value="OK" ${v.otherPipelinesStatus==='OK'?'selected':''}>OK</option>
            <option value="CLEANED" ${v.otherPipelinesStatus==='CLEANED'?'selected':''}>Cleaned & Flushed</option>
            <option value="ATTENTION" ${v.otherPipelinesStatus==='ATTENTION'?'selected':''}>Attention Required</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Pressure Test (5 PSI / 24h) Result</label>
          <select name="pressureTestStatus">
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
        <label>Notes</label>
        <textarea name="notes" rows="3" placeholder="Physical damage, deviations, actions taken, photographs submitted to OEM…">${v.notes||''}</textarea>
      </div>
      <div class="form-group">
        <label>Inspector</label>
        <select name="inspectedById">
          <option value="">— Select —</option>
          ${Users.all().map(u => `<option value="${u.id}" ${v.inspectedById===u.id?'selected':''}>${u.fullName}</option>`).join('')}
        </select>
      </div>

      <div class="form-actions">
        <button type="button" class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Inspection Record</button>
      </div>
    </form>`;
  }

  function collectForm() {
    const f  = document.getElementById('ri-form');
    const fd = new FormData(f);
    const pf = k => parseFloat(fd.get(k)) || null;
    const pi = k => parseInt(fd.get(k)) || null;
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
      pressureTestStatus:     fd.get('pressureTestStatus') || null,
      accessoriesChecked:     !!fd.get('accessoriesChecked'),
      inspectedById:          fd.get('inspectedById') || null,
      notes:                  fd.get('notes') || null,
    };
  }

  /* ── Delete ───────────────────────────────────────────────────────── */
  function confirmDelete(id) {
    const r = RI.find(id);
    if (!r) return;
    if (!confirm(`Delete inspection record dated ${fmtD(r.inspectionDate)}?`)) return;
    RI.delete(id, Auth.currentUser().id);
    toast('Record deleted', 'danger');
    render(r.transformerId);
  }

  /* ── Public API ──────────────────────────────────────────────────── */
  return { render, openAdd, openEdit, openDetail, confirmDelete, applyFilter };
})();
