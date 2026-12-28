/**
 * views/oilquality.js — Oil Quality Reports
 *
 * Full transformer insulating oil quality assessment per IEC 60296 (new oil)
 * and IEC 60422 (in-service maintenance). Covers physical, chemical, and
 * electrical properties with IEC 60422 action level classification.
 *
 * Table: oilQualityTests
 * Fields: id, reportNo, transformerId, workOrderId, sampleDate, receivedDate,
 *         labName, sampleMethod, appearance, colorASTM, densityKgM3,
 *         viscosity40C, viscosityM30C, flashPointC, pourPointC,
 *         bdvAvgKv, waterPpm, tanDelta90, tanMgkohG, iftMnM,
 *         inhibitorPct, pcbMgkg, furanUgL, oxidationStabH,
 *         labObservations, recommendedAction, overallResult,
 *         createdBy, createdAt, updatedAt
 */

const ViewOilQuality = (() => {

  /* ── Constants ───────────────────────────────────────────────────────── */

  const SAMPLE_METHODS = ['BOTTOM', 'MID', 'TOP', 'ONLINE'];

  const APPEARANCE_OPTIONS = ['CLEAR', 'CLOUDY', 'TURBID', 'SEDIMENT'];

  const OVERALL_RESULTS = ['SATISFACTORY', 'MONITOR', 'ACTION REQUIRED'];

  /* ── IEC 60422 Action Level Limits ───────────────────────────────────── */
  const LIMITS = {
    // [action_threshold, monitor_threshold, satisfactory_threshold]
    // lower is worse for BDV and IFT; higher is worse for water, TAN, furan
    bdv:   { action: 40,  monitor: 50,  good: 50,  dir: 'high' },
    water: { action: 25,  monitor: 15,  good: 15,  dir: 'low'  },
    tan:   { action: 0.3, monitor: 0.1, good: 0.1, dir: 'low'  },
    ift:   { action: 22,  monitor: 28,  good: 28,  dir: 'high' },
    furan: { action: 1000, monitor: 250, good: 250, dir: 'low' },
  };

  /* ── Auto overall result ─────────────────────────────────────────────── */
  function calcOverall(f) {
    const pf    = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
    const bdv   = pf(f.bdvAvgKv);
    const water = pf(f.waterPpm);
    const tan   = pf(f.tanMgkohG);
    const ift   = pf(f.iftMnM);
    const furan = pf(f.furanUgL);

    if (
      (bdv   !== null && bdv   < 40)  ||
      (water !== null && water > 25)  ||
      (tan   !== null && tan   > 0.3) ||
      (ift   !== null && ift   < 22)  ||
      (furan !== null && furan > LIMITS.furan.action)
    ) return 'ACTION REQUIRED';

    if (
      (bdv   !== null && bdv   < 50)   ||
      (water !== null && water > 15)   ||
      (tan   !== null && tan   > 0.1)  ||
      (ift   !== null && ift   < 28)   ||
      (furan !== null && furan > 250)
    ) return 'MONITOR';

    return 'SATISFACTORY';
  }

  /* ── Result badge ────────────────────────────────────────────────────── */
  function resultBadge(result) {
    const map = {
      'SATISFACTORY':    '<span class="badge badge-green">SATISFACTORY</span>',
      'MONITOR':         '<span class="badge badge-yellow">MONITOR</span>',
      'ACTION REQUIRED': '<span class="badge badge-red">ACTION REQUIRED</span>',
    };
    return map[result] || `<span class="badge badge-gray">${result || '—'}</span>`;
  }

  function resultBannerClass(result) {
    if (result === 'ACTION REQUIRED') return 'danger';
    if (result === 'MONITOR')         return 'warning';
    return 'success';
  }

  /* ── Parameter status badge ──────────────────────────────────────────── */
  function paramStatus(value, limitKey) {
    const v = parseFloat(value);
    if (isNaN(v)) return '<span class="badge badge-gray">N/A</span>';
    const L = LIMITS[limitKey];
    if (!L) return '<span class="badge badge-gray">—</span>';
    if (L.dir === 'high') {
      if (v < L.action)  return '<span class="badge badge-red">ACTION</span>';
      if (v < L.monitor) return '<span class="badge badge-yellow">MONITOR</span>';
      return '<span class="badge badge-green">OK</span>';
    } else {
      if (v > L.action)  return '<span class="badge badge-red">ACTION</span>';
      if (v > L.monitor) return '<span class="badge badge-yellow">MONITOR</span>';
      return '<span class="badge badge-green">OK</span>';
    }
  }

  /* ── Generic param row for spec tables ──────────────────────────────── */
  /* IEC 60422:2005 Table 5 assessment — category-based limits from the
     standards engine (voltage class of the parent transformer decides the
     category; previously this view used generic hardcoded thresholds). */
  function _iec60422Card(rec) {
    const tx = Transformers.find(rec.transformerId);
    const a = TransformerStandards.assessOil({
      bdvKv:    rec.bdvAvgKv  != null ? parseFloat(rec.bdvAvgKv)  : null,
      waterPpm: rec.waterPpm  != null ? parseFloat(rec.waterPpm)  : null,
      acidity:  rec.tanMgkohG != null ? parseFloat(rec.tanMgkohG) : null,
      ddf90:    rec.tanDelta90!= null ? parseFloat(rec.tanDelta90): null,
      iftMnM:   rec.iftMnM    != null ? parseFloat(rec.iftMnM)    : null,
    }, tx ? parseFloat(tx.kvPrimary) : null);
    if (!a.overall) return '';
    const SC = { GOOD: 'var(--green-600)', FAIR: 'var(--amber-700)', POOR: 'var(--red-600)' };
    return `
      <div class="card mb-4">
        <div class="card-header">
          <h3>IEC 60422:2005 Table 5 Assessment</h3>
          <span class="chip">${a.categoryLabel}</span>
        </div>
        <div class="card-body">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.5rem;margin-bottom:.75rem">
            ${Object.values(a.params).map(p => `
              <div style="background:var(--gray-50);border:1px solid var(--gray-200);border-radius:6px;padding:.5rem;text-align:center">
                <div style="font-size:.7rem;color:var(--gray-500)">${p.label}</div>
                <div style="font-weight:700;color:${SC[p.status]}">${p.status}</div>
                <div style="font-size:.7rem;color:var(--gray-500)">${p.value} ${p.unit} · ${p.limits}</div>
              </div>`).join('')}
          </div>
          <div class="alert ${a.overall === 'POOR' ? 'alert-danger' : a.overall === 'FAIR' ? 'alert-warning' : 'alert-info'}">
            <strong>Overall: ${a.overall}</strong> (worst parameter governs) — ${a.action}
          </div>
        </div>
      </div>`;
  }

  function paramRow(label, measured, unitStr, iec296Limit, iec422Limit, statusKey) {
    const val   = measured != null && measured !== '' ? `${measured} ${unitStr}` : '—';
    const s296  = iec296Limit  || '—';
    const s422  = iec422Limit  || '—';
    const badge = statusKey ? paramStatus(measured, statusKey) : '<span class="badge badge-gray">—</span>';
    return `<tr>
      <td class="spec-label">${label}</td>
      <td class="spec-value font-medium">${val}</td>
      <td class="text-sm">${s296}</td>
      <td class="text-sm">${s422}</td>
      <td>${badge}</td>
    </tr>`;
  }

  /* ── Stats helpers ───────────────────────────────────────────────────── */
  function thisMonthCount(records) {
    const now = new Date();
    return records.filter(r => {
      const d = new Date(r.sampleDate || r.createdAt || '');
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    }).length;
  }

  /* ── Next report number ──────────────────────────────────────────────── */
  function nextReportNo() {
    const all  = DB.all('oilQualityTests');
    const year = String(new Date().getFullYear());
    const used = new Set(all.map(r => r.reportNo));
    const nums = all
      .map(r => /^OQ-(\d{4})-(\d+)$/.exec(r.reportNo || ''))
      .filter(m => m && m[1] === year)
      .map(m => parseInt(m[2], 10));
    let next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    while (used.has('OQ-' + year + '-' + String(next).padStart(3, '0'))) next++;
    return 'OQ-' + year + '-' + String(next).padStart(3, '0');
  }

  /* ── Transformer options HTML ────────────────────────────────────────── */
  function tfOptions(selectedId) {
    const tfs = DB.all('transformers');
    return tfs.map(t =>
      `<option value="${t.id}" ${t.id === selectedId ? 'selected' : ''}>${t.tagNumber}${t.serialNumber ? ' — ' + t.serialNumber : ''}</option>`
    ).join('');
  }

  /* ═══════════════════════════════════════════════════════════════════════
     LIST VIEW  /oilquality
  ═══════════════════════════════════════════════════════════════════════ */
  function renderList(params) {
    setBreadcrumb([{ label: 'Oil Quality Reports' }]);

    const all = DB.all('oilQualityTests').sort((a, b) =>
      (b.sampleDate || '').localeCompare(a.sampleDate || ''));

    // Filters from params
    const filterTf     = (params && params.tf)     || '';
    const filterResult = (params && params.result) || '';
    const filterFrom   = (params && params.from)   || '';
    const filterTo     = (params && params.to)     || '';

    let records = all;
    if (filterTf)     records = records.filter(r => r.transformerId === filterTf);
    if (filterResult) records = records.filter(r => r.overallResult === filterResult);
    if (filterFrom)   records = records.filter(r => (r.sampleDate || '').slice(0, 10) >= filterFrom);
    if (filterTo)     records = records.filter(r => (r.sampleDate || '').slice(0, 10) <= filterTo);

    const total       = all.length;
    const satisf      = all.filter(r => r.overallResult === 'SATISFACTORY').length;
    const monitor     = all.filter(r => r.overallResult === 'MONITOR').length;
    const action      = all.filter(r => r.overallResult === 'ACTION REQUIRED').length;
    const thisMonth   = thisMonthCount(all);

    const transformers = DB.all('transformers');
    const tfMap = {};
    transformers.forEach(t => { tfMap[t.id] = t; });

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Oil Quality Reports</div>
          <div class="page-sub">IEC 60296 / IEC 60422 / IS 335</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" data-csp-onclick="ViewOilQuality.openNewReport()">+ New Oil Quality Report</button>
        </div>
      </div>

      <!-- Stats -->
      <div class="stats-row" style="display:grid;grid-template-columns:repeat(5,1fr);gap:1rem;margin-bottom:1.5rem">
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.8rem;font-weight:700">${total}</div>
          <div class="text-sm" style="color:var(--gray-500)">Total Reports</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center;border-left:3px solid var(--color-success)">
          <div style="font-size:1.8rem;font-weight:700;color:var(--color-success)">${satisf}</div>
          <div class="text-sm" style="color:var(--gray-500)">SATISFACTORY</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center;border-left:3px solid var(--amber-500)">
          <div style="font-size:1.8rem;font-weight:700;color:var(--amber-500)">${monitor}</div>
          <div class="text-sm" style="color:var(--gray-500)">MONITOR</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center;border-left:3px solid var(--color-danger)">
          <div style="font-size:1.8rem;font-weight:700;color:var(--color-danger)">${action}</div>
          <div class="text-sm" style="color:var(--gray-500)">ACTION REQUIRED</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.8rem;font-weight:700">${thisMonth}</div>
          <div class="text-sm" style="color:var(--gray-500)">This Month</div>
        </div>
      </div>

      <!-- Filters -->
      <div class="filter-bar" style="display:flex;gap:.75rem;flex-wrap:wrap;margin-bottom:1rem;align-items:flex-end">
        <div class="form-group" style="margin:0;min-width:180px">
          <label for="oq-tf-filter" style="font-size:.78rem">Transformer</label>
          <select id="oq-tf-filter" data-csp-onchange="ViewOilQuality.applyFilters()">
            <option value="">All Transformers</option>
            ${transformers.map(t => `<option value="${t.id}" ${filterTf===t.id?'selected':''}>${t.tagNumber}</option>`).join('')}
          </select>
        </div>
        <div class="form-group" style="margin:0;min-width:160px">
          <label for="oq-result-filter" style="font-size:.78rem">Overall Result</label>
          <select id="oq-result-filter" data-csp-onchange="ViewOilQuality.applyFilters()">
            <option value="">All Results</option>
            ${OVERALL_RESULTS.map(r => `<option value="${r}" ${filterResult===r?'selected':''}>${r}</option>`).join('')}
          </select>
        </div>
        <div class="form-group" style="margin:0">
          <label for="oq-from-filter" style="font-size:.78rem">Date From</label>
          <input type="date" id="oq-from-filter" value="${filterFrom}" data-csp-onchange="ViewOilQuality.applyFilters()">
        </div>
        <div class="form-group" style="margin:0">
          <label for="oq-to-filter" style="font-size:.78rem">Date To</label>
          <input type="date" id="oq-to-filter" value="${filterTo}" data-csp-onchange="ViewOilQuality.applyFilters()">
        </div>
        <button class="btn btn-sm" data-csp-onclick="ViewOilQuality.clearFilters()" style="margin-bottom:2px">Clear</button>
      </div>

      <!-- Table -->
      <div class="card">
        <div class="card-header">
          <h3>Oil Quality Reports (${records.length})</h3>
        </div>
        ${records.length === 0
          ? `<div class="card-body"><div class="empty-state"><p>No oil quality reports found. Adjust filters or add a new report.</p></div></div>`
          : `<div class="table-wrap"><table class="table table-zebra">
              <thead><tr>
                <th>Date</th>
                <th>Report No.</th>
                <th>Transformer</th>
                <th>Sample Method</th>
                <th>BDV (kV)</th>
                <th>Water (ppm)</th>
                <th>TAN (mgKOH/g)</th>
                <th>IFT (mN/m)</th>
                <th>Tan δ 90°C</th>
                <th>Furan (μg/L)</th>
                <th>Overall</th>
                <th>Actions</th>
              </tr></thead>
              <tbody>
                ${records.map(r => {
                  const t = tfMap[r.transformerId];
                  return `<tr>
                    <td class="text-sm">${fmtDate(r.sampleDate)}</td>
                    <td class="font-medium">${r.reportNo || '—'}</td>
                    <td class="text-sm">${t ? t.tagNumber : '—'}</td>
                    <td><span class="chip">${r.sampleMethod || '—'}</span></td>
                    <td>${r.bdvAvgKv != null ? r.bdvAvgKv : '—'}</td>
                    <td>${r.waterPpm  != null ? r.waterPpm  : '—'}</td>
                    <td>${r.tanMgkohG != null ? r.tanMgkohG : '—'}</td>
                    <td>${r.iftMnM    != null ? r.iftMnM    : '—'}</td>
                    <td>${r.tanDelta90 != null ? r.tanDelta90 : '—'}</td>
                    <td>${r.furanUgL  != null ? r.furanUgL  : '—'}</td>
                    <td>${resultBadge(r.overallResult)}</td>
                    <td>
                      <button class="btn btn-sm btn-primary" data-csp-onclick="Router.navigate('/oilquality/${r.id}')">View</button>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table></div>`}
      </div>
    `);
  }

  /* ── Filter helpers ──────────────────────────────────────────────────── */
  function applyFilters() {
    const tf     = document.getElementById('oq-tf-filter')?.value     || '';
    const result = document.getElementById('oq-result-filter')?.value || '';
    const from   = document.getElementById('oq-from-filter')?.value   || '';
    const to     = document.getElementById('oq-to-filter')?.value     || '';
    renderList({ tf, result, from, to });
  }

  function clearFilters() {
    renderList({});
  }

  /* ═══════════════════════════════════════════════════════════════════════
     DETAIL VIEW  /oilquality/:id
  ═══════════════════════════════════════════════════════════════════════ */
  function renderDetail(params) {
    const id = params && params.id;
    const rec = id ? DB.find('oilQualityTests', id) : null;
    if (!rec) {
      toast('Oil quality report not found', 'danger');
      Router.navigate('/oilquality');
      return;
    }

    const transformer = DB.find('transformers', rec.transformerId);
    const tfName = transformer ? transformer.tagNumber : '—';

    setBreadcrumb([
      { label: 'Oil Quality Reports', href: '/oilquality' },
      { label: rec.reportNo || 'Report' },
    ]);

    // Trending: other reports for same transformer
    const allForTf = DB.filter('oilQualityTests', r =>
      r.transformerId === rec.transformerId && r.id !== rec.id
    ).sort((a, b) => (b.sampleDate || '').localeCompare(a.sampleDate || '')).slice(0, 9);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">${rec.reportNo || 'Oil Quality Report'}</div>
          <div class="page-sub">${tfName} · ${fmtDate(rec.sampleDate)}</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" data-csp-onclick="window.print()">Print Report</button>
        </div>
      </div>

      <!-- Header spec grid -->
      <div class="card mb-4">
        <div class="card-body">
          <div class="spec-grid">
            <div class="spec-label">Transformer</div><div class="spec-value">${tfName}</div>
            <div class="spec-label">Report No.</div><div class="spec-value">${rec.reportNo || '—'}</div>
            <div class="spec-label">Sample Date</div><div class="spec-value">${fmtDate(rec.sampleDate)}</div>
            <div class="spec-label">Received Date</div><div class="spec-value">${fmtDate(rec.receivedDate)}</div>
            <div class="spec-label">Lab Name</div><div class="spec-value">${rec.labName || '—'}</div>
            <div class="spec-label">Sample Method</div><div class="spec-value"><span class="chip">${rec.sampleMethod || '—'}</span></div>
          </div>
        </div>
      </div>

      <!-- Overall banner -->
      <div class="info-banner ${resultBannerClass(rec.overallResult)}" style="margin-bottom:1.5rem;font-size:1rem;font-weight:600">
        Overall Assessment: ${rec.overallResult || 'PENDING'}
        ${rec.overallResult === 'ACTION REQUIRED' ? ' — Immediate corrective action required per IEC 60422' : ''}
        ${rec.overallResult === 'MONITOR' ? ' — Increase sampling frequency and monitor closely' : ''}
        ${rec.overallResult === 'SATISFACTORY' ? ' — Oil condition within acceptable limits' : ''}
      </div>

      <!-- Tabs -->
      <div class="tabs" id="oq-tabs">
        <button class="tab-btn active" data-csp-onclick="ViewOilQuality.switchTab('physical',this)">Physical Properties</button>
        <button class="tab-btn" data-csp-onclick="ViewOilQuality.switchTab('electrical',this)">Electrical Properties</button>
        <button class="tab-btn" data-csp-onclick="ViewOilQuality.switchTab('chemical',this)">Chemical Properties</button>
        <button class="tab-btn" data-csp-onclick="ViewOilQuality.switchTab('assessment',this)">IEC 60422 Assessment</button>
        <button class="tab-btn" data-csp-onclick="ViewOilQuality.switchTab('trending',this)">Trending (${allForTf.length})</button>
      </div>

      <!-- Tab 1: Physical Properties -->
      <div class="tab-panel active" id="oq-tab-physical">
        <div class="card">
          <div class="card-header"><h3>Physical Properties</h3><span class="chip">IEC 60296 / IEC 60422</span></div>
          <div class="table-wrap">
            <table class="table">
              <thead><tr>
                <th style="width:220px">Parameter</th>
                <th>Measured Value</th>
                <th>IEC 60296 (New Oil)</th>
                <th>IEC 60422 (In-Service)</th>
                <th>Status</th>
              </tr></thead>
              <tbody>
                <tr>
                  <td class="spec-label">Appearance</td>
                  <td class="spec-value">${rec.appearance || '—'}</td>
                  <td class="text-sm">Clear, free of sediment</td>
                  <td class="text-sm">—</td>
                  <td>${rec.appearance === 'CLEAR'
                    ? '<span class="badge badge-green">OK</span>'
                    : rec.appearance
                      ? '<span class="badge badge-yellow">CHECK</span>'
                      : '<span class="badge badge-gray">N/A</span>'}</td>
                </tr>
                <tr>
                  <td class="spec-label">Colour (ASTM D1500)</td>
                  <td class="spec-value">${rec.colorASTM || '—'}</td>
                  <td class="text-sm">≤ L0.5</td>
                  <td class="text-sm">≤ L3.0</td>
                  <td><span class="badge badge-gray">—</span></td>
                </tr>
                ${paramRow('Density at 20°C', rec.densityKgM3, 'kg/m³', '≤ 895', '—', null)}
                ${paramRow('Kinematic Viscosity at 40°C', rec.viscosity40C, 'mm²/s', '≤ 12', '≤ 12', null)}
                ${paramRow('Kinematic Viscosity at −30°C', rec.viscosityM30C, 'mm²/s', '≤ 1800', '—', null)}
                ${paramRow('Flash Point (PMCC)', rec.flashPointC, '°C', '≥ 135', '≥ 135', null)}
                ${paramRow('Pour Point', rec.pourPointC, '°C', '≤ −30', '≤ −30', null)}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Tab 2: Electrical Properties -->
      <div class="tab-panel" id="oq-tab-electrical">
        ${_iec60422Card(rec)}
        <div class="card">
          <div class="card-header"><h3>Electrical Properties</h3><span class="chip">IEC 60156 / IEC 60814</span></div>
          <div class="table-wrap">
            <table class="table">
              <thead><tr>
                <th style="width:220px">Parameter</th>
                <th>Measured Value</th>
                <th>IEC 60296 (New Oil)</th>
                <th>IEC 60422 (In-Service)</th>
                <th>Status</th>
              </tr></thead>
              <tbody>
                ${paramRow('BDV Average', rec.bdvAvgKv, 'kV', '≥ 70 kV', '≥ 50 kV (>72.5kV sys)', 'bdv')}
                ${paramRow('Water Content (Karl Fischer)', rec.waterPpm, 'mg/kg', '≤ 30 new / ≤ 20 processed', '≤ 15 (>72.5kV)', 'water')}
                ${paramRow('Tan Delta at 90°C', rec.tanDelta90, '', '≤ 0.001', '≤ 0.05 alarm / ≤ 0.10 action', null)}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Tab 3: Chemical Properties -->
      <div class="tab-panel" id="oq-tab-chemical">
        <div class="card">
          <div class="card-header"><h3>Chemical Properties</h3><span class="chip">IEC 60422 / ASTM</span></div>
          <div class="table-wrap">
            <table class="table">
              <thead><tr>
                <th style="width:220px">Parameter</th>
                <th>Measured Value</th>
                <th>IEC 60296 (New Oil)</th>
                <th>IEC 60422 (In-Service)</th>
                <th>Status</th>
              </tr></thead>
              <tbody>
                ${paramRow('Acidity / TAN', rec.tanMgkohG, 'mgKOH/g', '≤ 0.01', '≤ 0.3 alarm / ≤ 0.5 action', 'tan')}
                ${paramRow('Interfacial Tension (IFT)', rec.iftMnM, 'mN/m', '≥ 40', '≥ 22 alarm', 'ift')}
                ${paramRow('Inhibitor Content (DBPC)', rec.inhibitorPct, '% mass', '≤ 0.3', '≤ 0.08 threshold', null)}
                ${paramRow('PCB Content', rec.pcbMgkg, 'mg/kg', 'Absent', '< 2', null)}
                ${paramRow('2-Furfural (Furan)', rec.furanUgL, 'μg/L', '—', '≤ 250 monitor / ≤ 1000 action', 'furan')}
                ${paramRow('Oxidation Stability (TOST)', rec.oxidationStabH, 'h', '≥ 500', '—', null)}
              </tbody>
            </table>
          </div>
        </div>
        ${rec.labObservations || rec.recommendedAction ? `
          <div class="card mt-3">
            <div class="card-header"><h3>Lab Observations & Recommendations</h3></div>
            <div class="card-body">
              ${rec.labObservations ? `<div class="form-group"><div class="spec-label">Lab Observations</div><p style="margin-top:.4rem;font-size:.88rem;line-height:1.6">${rec.labObservations}</p></div>` : ''}
              ${rec.recommendedAction ? `<div class="form-group mt-2"><div class="spec-label">Recommended Action</div><p style="margin-top:.4rem;font-size:.88rem;line-height:1.6">${rec.recommendedAction}</p></div>` : ''}
            </div>
          </div>` : ''}
      </div>

      <!-- Tab 4: IEC 60422 Assessment -->
      <div class="tab-panel" id="oq-tab-assessment">
        <div class="card mb-3">
          <div class="card-header"><h3>IEC 60422 Action Level Classification</h3></div>
          <div class="card-body">
            <div class="info-banner" style="margin-bottom:1rem">
              IEC 60422 defines four action levels for mineral insulating oil in service transformers.
              The overall assessment is driven by the <strong>worst</strong> parameter result.
            </div>
            <table class="table">
              <thead><tr>
                <th>Level</th><th>BDV (kV)</th><th>Water (ppm)</th><th>TAN (mgKOH/g)</th><th>IFT (mN/m)</th><th>Interpretation</th>
              </tr></thead>
              <tbody>
                <tr style="background:var(--green-50)">
                  <td><span class="badge badge-gray">Level 0 (NEW)</span></td>
                  <td>≥ 70</td><td>≤ 30</td><td>≤ 0.01</td><td>≥ 40</td>
                  <td class="text-sm">New oil specification per IEC 60296</td>
                </tr>
                <tr style="background:var(--green-50)">
                  <td><span class="badge badge-green">Level 1 — SATISFACTORY</span></td>
                  <td>≥ 50</td><td>≤ 15</td><td>≤ 0.10</td><td>≥ 28</td>
                  <td class="text-sm">Oil in good condition. Continue routine sampling.</td>
                </tr>
                <tr style="background:var(--amber-50)">
                  <td><span class="badge badge-yellow">Level 2 — MONITOR</span></td>
                  <td>40–50</td><td>15–25</td><td>0.10–0.30</td><td>22–28</td>
                  <td class="text-sm">Oil degrading. Increase sampling frequency. Plan reconditioning.</td>
                </tr>
                <tr style="background:var(--rose-50)">
                  <td><span class="badge badge-red">Level 3 — ACTION</span></td>
                  <td>&lt; 40</td><td>&gt; 25</td><td>&gt; 0.30</td><td>&lt; 22</td>
                  <td class="text-sm">Immediate action required. Recondition or replace oil. Consider transformer outage.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- This report's assessment summary -->
        <div class="card">
          <div class="card-header"><h3>Assessment Summary — This Report</h3></div>
          <div class="card-body">
            <div class="spec-grid">
              ${_assessmentRow('BDV', rec.bdvAvgKv, 'kV', 'bdv', '≥ 50 kV (Sat) | 40–50 (Mon) | < 40 (Action)')}
              ${_assessmentRow('Water Content', rec.waterPpm, 'ppm', 'water', '≤ 15 (Sat) | 15–25 (Mon) | > 25 (Action)')}
              ${_assessmentRow('TAN / Acidity', rec.tanMgkohG, 'mgKOH/g', 'tan', '≤ 0.1 (Sat) | 0.1–0.3 (Mon) | > 0.3 (Action)')}
              ${_assessmentRow('IFT', rec.iftMnM, 'mN/m', 'ift', '≥ 28 (Sat) | 22–28 (Mon) | < 22 (Action)')}
              ${_assessmentRow('Furan (2-Furfural)', rec.furanUgL, 'μg/L', 'furan', '≤ 250 (Sat) | 250–1000 (Mon) | > 1000 (Action)')}
            </div>
            <div style="margin-top:1.25rem;padding-top:1rem;border-top:1px solid var(--gray-200)">
              <span style="font-weight:600">Triggered Action Level: </span>${resultBadge(rec.overallResult)}
            </div>
          </div>
        </div>
      </div>

      <!-- Tab 5: Trending -->
      <div class="tab-panel" id="oq-tab-trending">
        ${allForTf.length === 0
          ? `<div class="card"><div class="card-body"><div class="empty-state"><p>No previous oil quality reports found for this transformer.</p></div></div></div>`
          : `<div class="card">
              <div class="card-header"><h3>Historical Comparison — ${tfName}</h3></div>
              <div class="table-wrap">
                <table class="table table-zebra">
                  <thead><tr>
                    <th>Date</th><th>Report No.</th>
                    <th>BDV (kV)</th><th>Water (ppm)</th><th>TAN (mgKOH/g)</th>
                    <th>IFT (mN/m)</th><th>Tan δ 90°C</th><th>Furan (μg/L)</th>
                    <th>Overall</th>
                  </tr></thead>
                  <tbody>
                    <tr style="background:var(--blue-50);font-weight:600">
                      <td>${fmtDate(rec.sampleDate)}</td>
                      <td>${rec.reportNo || '—'} <span class="chip" style="font-size:.7rem">Current</span></td>
                      <td>${rec.bdvAvgKv  ?? '—'}</td>
                      <td>${rec.waterPpm  ?? '—'}</td>
                      <td>${rec.tanMgkohG ?? '—'}</td>
                      <td>${rec.iftMnM    ?? '—'}</td>
                      <td>${rec.tanDelta90 ?? '—'}</td>
                      <td>${rec.furanUgL  ?? '—'}</td>
                      <td>${resultBadge(rec.overallResult)}</td>
                    </tr>
                    ${allForTf.map(h => `<tr>
                      <td>${fmtDate(h.sampleDate)}</td>
                      <td><a href="#" data-csp-onclick="Router.navigate('/oilquality/${h.id}');return false">${h.reportNo || '—'}</a></td>
                      <td>${h.bdvAvgKv  ?? '—'}</td>
                      <td>${h.waterPpm  ?? '—'}</td>
                      <td>${h.tanMgkohG ?? '—'}</td>
                      <td>${h.iftMnM    ?? '—'}</td>
                      <td>${h.tanDelta90 ?? '—'}</td>
                      <td>${h.furanUgL  ?? '—'}</td>
                      <td>${resultBadge(h.overallResult)}</td>
                    </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>`}
      </div>
    `);
  }

  /* ── Assessment row helper ───────────────────────────────────────────── */
  function _assessmentRow(label, value, unit, limitKey, limitDesc) {
    const display = value != null && value !== '' ? `${value} ${unit}` : '—';
    return `
      <div class="spec-label">${label}</div>
      <div class="spec-value" style="display:flex;align-items:center;gap:.5rem">
        <span>${display}</span>
        ${paramStatus(value, limitKey)}
        <span class="text-sm" style="color:var(--gray-500);font-weight:400">${limitDesc}</span>
      </div>`;
  }

  /* ── Tab switch ──────────────────────────────────────────────────────── */
  function switchTab(name, btn) {
    const panels = ['physical', 'electrical', 'chemical', 'assessment', 'trending'];
    panels.forEach(p => {
      const el = document.getElementById('oq-tab-' + p);
      if (el) el.classList.remove('active');
    });
    document.querySelectorAll('#oq-tabs .tab-btn').forEach(b => b.classList.remove('active'));
    const target = document.getElementById('oq-tab-' + name);
    if (target) target.classList.add('active');
    if (btn) btn.classList.add('active');
  }

  /* ═══════════════════════════════════════════════════════════════════════
     NEW REPORT MODAL
  ═══════════════════════════════════════════════════════════════════════ */
  function openNewReport(presetTfId) {
    const transformers = DB.all('transformers');
    const workOrders   = DB.all('workOrders');
    const today        = new Date().toISOString().slice(0, 10);
    const newNo        = nextReportNo();

    Modal.open('New Oil Quality Report', `
      <form id="oq-form" data-csp-onsubmit="ViewOilQuality.submitReport(event)">

        <!-- Identification -->
        <div class="section-heading">Identification</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
          <div class="form-group">
            <label for="oq-tf-select">Transformer *</label>
            <select name="transformerId" id="oq-tf-select" required data-csp-onchange="ViewOilQuality.loadWOs(this.value)">
              <option value="">Select transformer</option>
              ${transformers.map(t => `<option value="${t.id}" ${t.id===presetTfId?'selected':''}>${t.tagNumber}${t.serialNumber?' — '+t.serialNumber:''}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="oq-wo-select">Work Order</label>
            <select name="workOrderId" id="oq-wo-select">
              <option value="">— None —</option>
              ${workOrders.map(w => `<option value="${w.id}">${w.workOrderCode || w.id}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="oilquality-sampleDate-1">Sample Date *</label>
            <input name="sampleDate" type="date" required value="${today}" id="oilquality-sampleDate-1">
          </div>
          <div class="form-group">
            <label for="oilquality-receivedDate-2">Received Date</label>
            <input name="receivedDate" type="date" value="${today}" id="oilquality-receivedDate-2">
          </div>
          <div class="form-group">
            <label for="oilquality-labName-3">Lab Name</label>
            <input name="labName" type="text" placeholder="e.g. ERDA / CPRI / Inhouse" id="oilquality-labName-3">
          </div>
          <div class="form-group">
            <label for="oilquality-reportNo-4">Report Number</label>
            <input name="reportNo" type="text" value="${newNo}" id="oilquality-reportNo-4">
          </div>
          <div class="form-group">
            <label for="oilquality-sampleMethod-5">Sample Method</label>
            <select name="sampleMethod" id="oilquality-sampleMethod-5">
              ${SAMPLE_METHODS.map(m => `<option value="${m}">${m}</option>`).join('')}
            </select>
          </div>
        </div>

        <!-- Physical Properties -->
        <div class="section-heading" style="margin-top:1rem">Physical Properties</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
          <div class="form-group">
            <label for="oilquality-appearance-6">Appearance</label>
            <select name="appearance" id="oilquality-appearance-6">
              <option value="">— Not tested —</option>
              ${APPEARANCE_OPTIONS.map(a => `<option value="${a}">${a}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="oilquality-colorASTM-7">Colour (ASTM D1500)</label>
            <input name="colorASTM" type="text" placeholder="e.g. L0.5" id="oilquality-colorASTM-7">
          </div>
          <div class="form-group">
            <label for="oilquality-densityKgM3-8">Density at 20°C (kg/m³) <span class="chip" style="font-size:.7rem">≤ 895</span></label>
            <input name="densityKgM3" type="number" step="any" min="0" placeholder="e.g. 870" id="oilquality-densityKgM3-8">
          </div>
          <div class="form-group">
            <label for="oilquality-viscosity40C-9">Kinematic Viscosity at 40°C (mm²/s) <span class="chip" style="font-size:.7rem">≤ 12</span></label>
            <input name="viscosity40C" type="number" step="any" min="0" placeholder="e.g. 9.5" id="oilquality-viscosity40C-9">
          </div>
          <div class="form-group">
            <label for="oilquality-viscosityM30C-10">Kinematic Viscosity at −30°C (mm²/s) <span class="chip" style="font-size:.7rem">≤ 1800</span></label>
            <input name="viscosityM30C" type="number" step="any" min="0" placeholder="e.g. 1200" id="oilquality-viscosityM30C-10">
          </div>
          <div class="form-group">
            <label for="oilquality-flashPointC-11">Flash Point PMCC (°C) <span class="chip" style="font-size:.7rem">≥ 135</span></label>
            <input name="flashPointC" type="number" step="any" min="0" placeholder="e.g. 145" id="oilquality-flashPointC-11">
          </div>
          <div class="form-group">
            <label for="oilquality-pourPointC-12">Pour Point (°C) <span class="chip" style="font-size:.7rem">≤ −30</span></label>
            <input name="pourPointC" type="number" step="any" placeholder="e.g. -42" id="oilquality-pourPointC-12">
          </div>
        </div>

        <!-- Electrical Properties -->
        <div class="section-heading" style="margin-top:1rem">Electrical Properties</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
          <div class="form-group">
            <label for="oilquality-bdvAvgKv-13">BDV Average (kV) <span class="chip" style="font-size:.7rem">≥ 70 new / ≥ 50 in-svc</span></label>
            <input name="bdvAvgKv" type="number" step="any" min="0" placeholder="e.g. 65" data-csp-oninput="ViewOilQuality.liveStatus(this,'bdv')" id="oilquality-bdvAvgKv-13">
            <div id="oq-live-bdv" style="margin-top:.3rem;font-size:.78rem"></div>
          </div>
          <div class="form-group">
            <label for="oilquality-waterPpm-14">Water Content, Karl Fischer (mg/kg) <span class="chip" style="font-size:.7rem">≤ 15 ppm</span></label>
            <input name="waterPpm" type="number" step="any" min="0" placeholder="e.g. 12" data-csp-oninput="ViewOilQuality.liveStatus(this,'water')" id="oilquality-waterPpm-14">
            <div id="oq-live-water" style="margin-top:.3rem;font-size:.78rem"></div>
          </div>
          <div class="form-group">
            <label for="oilquality-tanDelta90-15">Tan Delta at 90°C <span class="chip" style="font-size:.7rem">≤ 0.001 new / ≤ 0.05 alarm</span></label>
            <input name="tanDelta90" type="number" step="any" min="0" placeholder="e.g. 0.002" id="oilquality-tanDelta90-15">
          </div>
        </div>

        <!-- Chemical Properties -->
        <div class="section-heading" style="margin-top:1rem">Chemical Properties</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
          <div class="form-group">
            <label for="oilquality-tanMgkohG-16">TAN / Acidity (mgKOH/g) <span class="chip" style="font-size:.7rem">≤ 0.01 new / ≤ 0.3 alarm</span></label>
            <input name="tanMgkohG" type="number" step="any" min="0" placeholder="e.g. 0.05" data-csp-oninput="ViewOilQuality.liveStatus(this,'tan')" id="oilquality-tanMgkohG-16">
            <div id="oq-live-tan" style="margin-top:.3rem;font-size:.78rem"></div>
          </div>
          <div class="form-group">
            <label for="oilquality-iftMnM-17">IFT — Interfacial Tension (mN/m) <span class="chip" style="font-size:.7rem">≥ 22 alarm</span></label>
            <input name="iftMnM" type="number" step="any" min="0" placeholder="e.g. 35" data-csp-oninput="ViewOilQuality.liveStatus(this,'ift')" id="oilquality-iftMnM-17">
            <div id="oq-live-ift" style="margin-top:.3rem;font-size:.78rem"></div>
          </div>
          <div class="form-group">
            <label for="oilquality-inhibitorPct-18">Inhibitor DBPC (% mass) <span class="chip" style="font-size:.7rem">≤ 0.3 new / ≤ 0.08</span></label>
            <input name="inhibitorPct" type="number" step="any" min="0" placeholder="e.g. 0.15" id="oilquality-inhibitorPct-18">
          </div>
          <div class="form-group">
            <label for="oilquality-pcbMgkg-19">PCB Content (mg/kg) <span class="chip" style="font-size:.7rem">&lt; 2</span></label>
            <input name="pcbMgkg" type="number" step="any" min="0" placeholder="e.g. 0.5" id="oilquality-pcbMgkg-19">
          </div>
          <div class="form-group">
            <label for="oilquality-furanUgL-20">2-Furfural / Furan (μg/L) <span class="chip" style="font-size:.7rem">≤ 250 monitor / ≤ 1000 action</span></label>
            <input name="furanUgL" type="number" step="any" min="0" placeholder="e.g. 100" data-csp-oninput="ViewOilQuality.liveStatus(this,'furan')" id="oilquality-furanUgL-20">
            <div id="oq-live-furan" style="margin-top:.3rem;font-size:.78rem"></div>
          </div>
          <div class="form-group">
            <label for="oilquality-oxidationStabH-21">Oxidation Stability TOST (h) <span class="chip" style="font-size:.7rem">≥ 500</span></label>
            <input name="oxidationStabH" type="number" step="any" min="0" placeholder="e.g. 600" id="oilquality-oxidationStabH-21">
          </div>
        </div>

        <!-- Overall preview -->
        <div class="info-banner" id="oq-overall-preview" style="margin-top:1rem">
          Overall result will be calculated automatically from key parameters.
        </div>

        <!-- Notes -->
        <div class="section-heading" style="margin-top:1rem">Notes</div>
        <div class="form-group">
          <label for="oilquality-labObservations-22">Lab Observations</label>
          <textarea name="labObservations" rows="3" placeholder="Lab test observations, anomalies noted…" id="oilquality-labObservations-22"></textarea>
        </div>
        <div class="form-group">
          <label for="oilquality-recommendedAction-23">Recommended Action</label>
          <textarea name="recommendedAction" rows="2" placeholder="Recommended corrective or preventive action…" id="oilquality-recommendedAction-23"></textarea>
        </div>

        <div class="form-actions" style="margin-top:1.25rem">
          <button type="button" class="btn" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Report</button>
        </div>
      </form>
    `, 'xl');
  }

  /* ── Live per-field status indicator ────────────────────────────────── */
  function liveStatus(input, limitKey) {
    const el = document.getElementById('oq-live-' + limitKey);
    if (!el) return;
    const v = parseFloat(input.value);
    if (isNaN(v)) { el.innerHTML = ''; return; }
    const L = LIMITS[limitKey];
    let msg, color;
    if (L.dir === 'high') {
      if (v < L.action)  { msg = 'ACTION REQUIRED'; color = 'var(--color-danger)'; }
      else if (v < L.monitor) { msg = 'MONITOR'; color = 'var(--amber-500)'; }
      else               { msg = 'OK — within limit'; color = 'var(--color-success)'; }
    } else {
      if (v > L.action)  { msg = 'ACTION REQUIRED'; color = 'var(--color-danger)'; }
      else if (v > L.monitor) { msg = 'MONITOR'; color = 'var(--amber-500)'; }
      else               { msg = 'OK — within limit'; color = 'var(--color-success)'; }
    }
    el.innerHTML = `<span style="color:${color};font-weight:600">${msg}</span>`;
    _updateOverallPreview();
  }

  function _updateOverallPreview() {
    const form = document.getElementById('oq-form');
    if (!form) return;
    const fd = new FormData(form);
    const f = {
      bdvAvgKv:  fd.get('bdvAvgKv'),
      waterPpm:  fd.get('waterPpm'),
      tanMgkohG: fd.get('tanMgkohG'),
      iftMnM:    fd.get('iftMnM'),
      furanUgL:  fd.get('furanUgL'),
    };
    const result = calcOverall(f);
    const el = document.getElementById('oq-overall-preview');
    if (!el) return;
    const colors = { 'SATISFACTORY': 'success', 'MONITOR': 'warning', 'ACTION REQUIRED': 'danger' };
    el.className = `info-banner ${colors[result] || ''}`;
    el.innerHTML = `<strong>Predicted Overall Result:</strong> ${result}`;
  }

  /* ── Load work orders for selected transformer ───────────────────────── */
  function loadWOs(tfId) {
    const sel = document.getElementById('oq-wo-select');
    if (!sel) return;
    const wos = DB.filter('workOrders', w => w.transformerId === tfId);
    sel.innerHTML = '<option value="">— None —</option>' +
      wos.map(w => `<option value="${w.id}">${w.workOrderCode || w.id}</option>`).join('');
  }

  /* ── Submit new report ───────────────────────────────────────────────── */
  function submitReport(e) {
    e.preventDefault();
    const fd  = new FormData(e.target);
    const get = k => fd.get(k) || null;
    const num = k => { const v = fd.get(k); return v && v !== '' ? parseFloat(v) : null; };

    const data = {
      reportNo:        get('reportNo') || nextReportNo(),
      transformerId:   get('transformerId'),
      workOrderId:     get('workOrderId'),
      sampleDate:      get('sampleDate'),
      receivedDate:    get('receivedDate'),
      labName:         get('labName'),
      sampleMethod:    get('sampleMethod'),
      appearance:      get('appearance'),
      colorASTM:       get('colorASTM'),
      densityKgM3:     num('densityKgM3'),
      viscosity40C:    num('viscosity40C'),
      viscosityM30C:   num('viscosityM30C'),
      flashPointC:     num('flashPointC'),
      pourPointC:      num('pourPointC'),
      bdvAvgKv:        num('bdvAvgKv'),
      waterPpm:        num('waterPpm'),
      tanDelta90:      num('tanDelta90'),
      tanMgkohG:       num('tanMgkohG'),
      iftMnM:          num('iftMnM'),
      inhibitorPct:    num('inhibitorPct'),
      pcbMgkg:         num('pcbMgkg'),
      furanUgL:        num('furanUgL'),
      oxidationStabH:  num('oxidationStabH'),
      labObservations: get('labObservations'),
      recommendedAction: get('recommendedAction'),
      createdBy:       Auth.currentUser().id,
    };

    const nonNeg = ['densityKgM3','viscosity40C','viscosityM30C','flashPointC','bdvAvgKv','waterPpm','tanDelta90','tanMgkohG','iftMnM','inhibitorPct','pcbMgkg','furanUgL','oxidationStabH'];
    if (nonNeg.some(k => data[k] != null && data[k] < 0)) { toast('Lab values cannot be negative', 'error'); return; }

    data.overallResult = calcOverall(data);

    const saved = DB.insert('oilQualityTests', data);
    DB.audit(Auth.currentUser().id, 'oilQualityTests', saved.id, 'CREATE', null, data);

    Modal.close();
    toast(`Oil quality report ${data.reportNo} saved — ${data.overallResult}`, 'success');
    Router.navigate('/oilquality/' + saved.id);
  }

  /* ── Public render entry point ───────────────────────────────────────── */
  function render(params) {
    if (params && params.id) {
      renderDetail(params);
    } else {
      renderList(params);
    }
  }

  return {
    render,
    renderList,
    renderDetail,
    openNewReport,
    submitReport,
    applyFilters,
    clearFilters,
    switchTab,
    liveStatus,
    loadWOs,
  };
})();

Router.register('/oilquality',     () => ViewOilQuality.render());
Router.register('/oilquality/:id', p  => ViewOilQuality.render(p));
