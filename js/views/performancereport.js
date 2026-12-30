/**
 * views/performancereport.js — Transformer Performance Analysis
 *
 * Records factory and site performance test results per IEC 60076.
 * Supports NO_LOAD_LOSS, LOAD_LOSS, IMPEDANCE, HEAT_RUN, EFFICIENCY,
 * NOISE_LEVEL, INDUCED_OV, and APPLIED_OV test categories.
 *
 * Table: performanceTests
 * Fields: id, testCode, transformerId, workOrderId, testedById, testDate,
 *   testCategory, testLocation, voltageRatio_measured, voltageRatio_specified,
 *   impedance_pct_measured, impedance_pct_specified, noLoadLoss_kW,
 *   loadLoss_kW, totalLoss_kW, efficiency_pct, noLoadCurrent_pct,
 *   topOilTempRise_K, avgWindingTempRise_K, noiseLevelDB, ambientTemp_C,
 *   supplyFrequency_Hz, notes, result, createdAt, updatedAt
 */

const ViewPerformanceReport = globalThis.ViewPerformanceReport = (() => {

  /* ── Constants ──────────────────────────────────────────────────────── */

  const TEST_CATEGORIES = [
    'NO_LOAD_LOSS', 'LOAD_LOSS', 'IMPEDANCE', 'HEAT_RUN',
    'EFFICIENCY', 'NOISE_LEVEL', 'INDUCED_OV', 'APPLIED_OV',
  ];

  const CATEGORY_LABELS = {
    NO_LOAD_LOSS: 'No-Load Loss',
    LOAD_LOSS:    'Load Loss',
    IMPEDANCE:    'Impedance',
    HEAT_RUN:     'Heat Run',
    EFFICIENCY:   'Efficiency',
    NOISE_LEVEL:  'Noise Level',
    INDUCED_OV:   'Induced OV',
    APPLIED_OV:   'Applied OV',
  };

  const TEST_LOCATIONS = ['FACTORY', 'SITE'];

  const RESULTS = ['PASS', 'FAIL', 'CONDITIONAL'];

  /* ── Pure helpers ────────────────────────────────────────────────────── */

  function _fmtDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    return isNaN(d) ? dateStr : d.toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  function _today() {
    return new Date().toISOString().slice(0, 10);
  }

  function _nextCode() {
    const all  = DB.all('performanceTests');
    const nums = all
      .map(r => parseInt((r.testCode || '').replace('PRT-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'PRT-' + String(next).padStart(3, '0');
  }

  function _allTests() {
    return DB.all('performanceTests')
      .map(r => ({
        ...r,
        testCategory: r.testCategory ?? r.testType,
        testLocation: r.testLocation ?? 'SITE',
        noLoadLoss_kW: r.noLoadLoss_kW ?? r.noLoadKW,
        loadLoss_kW: r.loadLoss_kW ?? r.loadKW,
        impedance_pct_measured: r.impedance_pct_measured ?? r.impedancePct,
        testedById: r.testedById ?? r.conductedById,
      }))
      .sort((a, b) => (b.testDate || '').localeCompare(a.testDate || ''));
  }

  function _testsByTransformer(tid) {
    return _allTests().filter(r => r.transformerId === tid);
  }

  function _userName(userId) {
    if (!userId) return '—';
    const u = DB.all('users').find(u => u.id === userId);
    return u ? u.fullName : '—';
  }

  /**
   * Efficiency at full load:
   *   η = (MVA × 1000 × PF) / (MVA × 1000 × PF + totalLoss_kW) × 100
   * For PF=1: η = ratedKVA / (ratedKVA + totalLoss_kW) × 100
   */
  function _calcEfficiency(mva, totalLossKW, pf) {
    if (!(mva > 0) || !(totalLossKW >= 0)) return null;
    const outputKW = mva * 1000 * (pf || 1.0);
    return outputKW / (outputKW + totalLossKW) * 100;
  }

  /**
   * Returns {pct, alert} where alert = true if |measured−specified|/specified > 2%
   */
  function _impedanceDeviation(measured, specified) {
    if (!(measured > 0) || !(specified > 0)) return null;
    return Math.abs(measured - specified) / specified * 100;
  }

  function _resultBadge(result) {
    const map = {
      PASS:        '<span class="badge badge-success">PASS</span>',
      FAIL:        '<span class="badge badge-danger">FAIL</span>',
      CONDITIONAL: '<span class="badge badge-warning">CONDITIONAL</span>',
    };
    return map[result] || `<span class="badge badge-outline">${result || '—'}</span>`;
  }

  /* ── Efficiency vs Load SVG curve ───────────────────────────────────── */

  function _buildEfficiencyCurve(mva, noLoadLoss, loadLoss) {
    if (!(mva > 0) || noLoadLoss == null || !(noLoadLoss >= 0) || !(loadLoss > 0)) {
      return `<div class="csp-style-1955140acb">
        Insufficient data — add a test record with no-load loss and load loss to generate curve.
      </div>`;
    }

    const W = 520, H = 220;
    const padL = 56, padR = 20, padT = 18, padB = 36;
    const chartW = W - padL - padR;
    const chartH = H - padT - padB;

    // Generate points: x = load% 0..120 step 5
    const points_pf1 = [], points_pf08 = [];
    for (let loadPct = 5; loadPct <= 120; loadPct += 5) {
      const m = loadPct / 100;
      // At m p.u. load: iron loss = noLoadLoss (const), copper loss = m²×loadLoss
      const totalPF1   = noLoadLoss + m * m * loadLoss;
      const totalPF08  = noLoadLoss + m * m * loadLoss;
      const outputPF1  = mva * 1000 * m * 1.0;
      const outputPF08 = mva * 1000 * m * 0.8;
      const effPF1  = outputPF1  > 0 ? outputPF1  / (outputPF1  + totalPF1)  * 100 : 0;
      const effPF08 = outputPF08 > 0 ? outputPF08 / (outputPF08 + totalPF08) * 100 : 0;
      points_pf1.push({ load: loadPct, eff: effPF1 });
      points_pf08.push({ load: loadPct, eff: effPF08 });
    }

    const allEff = [...points_pf1, ...points_pf08].map(p => p.eff);
    const minEff = Math.max(0, Math.min(...allEff) - 0.2);
    const maxEff = Math.min(100, Math.max(...allEff) + 0.2);

    function toX(load) { return padL + (load / 120) * chartW; }
    function toY(eff)  { return padT + chartH - ((eff - minEff) / (maxEff - minEff)) * chartH; }

    function buildPath(pts) {
      return pts.map((p, i) =>
        `${i === 0 ? 'M' : 'L'}${toX(p.load).toFixed(1)},${toY(p.eff).toFixed(1)}`
      ).join(' ');
    }

    // Y axis ticks
    const yTicks = [];
    const yStep  = [0.1, 0.2, 0.5, 1, 2, 5, 10].find(st => (maxEff - minEff) / st <= 8) || 10;
    for (let v = Math.ceil(minEff / yStep) * yStep; v <= maxEff + 0.001; v += yStep) {
      yTicks.push(parseFloat(v.toFixed(2)));
      if (yTicks.length > 50) break;
    }

    // X axis ticks every 20%
    const xTicks = [0, 20, 40, 60, 80, 100, 120];

    return `
      <svg class="csp-style-16215c2663" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <!-- Grid -->
        ${yTicks.map(v => `
          <line x1="${padL}" y1="${toY(v).toFixed(1)}" x2="${W - padR}" y2="${toY(v).toFixed(1)}"
            stroke="var(--color-border)" stroke-width="1" stroke-dasharray="4,3"/>
          <text x="${padL - 6}" y="${(toY(v) + 4).toFixed(1)}" text-anchor="end"
            font-size="10" fill="var(--color-text-muted)">${v.toFixed(1)}%</text>
        `).join('')}
        ${xTicks.map(v => `
          <line x1="${toX(v).toFixed(1)}" y1="${padT}" x2="${toX(v).toFixed(1)}" y2="${padT + chartH}"
            stroke="var(--color-border)" stroke-width="1" stroke-dasharray="4,3"/>
          <text x="${toX(v).toFixed(1)}" y="${padT + chartH + 14}" text-anchor="middle"
            font-size="10" fill="var(--color-text-muted)">${v}%</text>
        `).join('')}
        <!-- Axes -->
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + chartH + 2}"
          stroke="var(--color-text-muted)" stroke-width="1.5"/>
        <line x1="${padL - 2}" y1="${padT + chartH}" x2="${W - padR}" y2="${padT + chartH}"
          stroke="var(--color-text-muted)" stroke-width="1.5"/>
        <!-- Curves -->
        <path d="${buildPath(points_pf1)}" fill="none"
          stroke="var(--color-primary)" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="${buildPath(points_pf08)}" fill="none"
          stroke="var(--color-warning)" stroke-width="2" stroke-dasharray="6,3" stroke-linejoin="round"/>
        <!-- Legend -->
        <line x1="${padL + 10}" y1="${padT + 8}" x2="${padL + 30}" y2="${padT + 8}"
          stroke="var(--color-primary)" stroke-width="2.5"/>
        <text x="${padL + 34}" y="${padT + 12}" font-size="10" fill="var(--color-text)">PF = 1.0</text>
        <line x1="${padL + 90}" y1="${padT + 8}" x2="${padL + 110}" y2="${padT + 8}"
          stroke="var(--color-warning)" stroke-width="2" stroke-dasharray="6,3"/>
        <text x="${padL + 114}" y="${padT + 12}" font-size="10" fill="var(--color-text)">PF = 0.8</text>
        <!-- Axis labels -->
        <text x="${padL + chartW / 2}" y="${H - 2}" text-anchor="middle"
          font-size="11" fill="var(--color-text-muted)">Load (%)</text>
        <text x="10" y="${padT + chartH / 2}" text-anchor="middle"
          font-size="11" fill="var(--color-text-muted)"
          transform="rotate(-90,10,${padT + chartH / 2})">Efficiency (%)</text>
      </svg>
    `;
  }

  /* ── Factory vs Site comparison table ──────────────────────────────── */

  function _buildComparisonTable(tests) {
    const byCategoryAndLocation = {};
    tests.forEach(t => {
      if (!byCategoryAndLocation[t.testCategory]) {
        byCategoryAndLocation[t.testCategory] = {};
      }
      // Keep latest by date for each location
      const existing = byCategoryAndLocation[t.testCategory][t.testLocation];
      if (!existing || t.testDate > existing.testDate) {
        byCategoryAndLocation[t.testCategory][t.testLocation] = t;
      }
    });

    const categories = Object.keys(byCategoryAndLocation).filter(cat => {
      const locs = byCategoryAndLocation[cat];
      return locs['FACTORY'] && locs['SITE'];
    });

    if (categories.length === 0) return '';

    const rows = categories.map(cat => {
      const fac  = byCategoryAndLocation[cat]['FACTORY'];
      const site = byCategoryAndLocation[cat]['SITE'];

      // Compute impedance deviation if available
      let impDevHtml = '—';
      if (fac.impedance_pct_measured != null && site.impedance_pct_measured != null) {
        const dev = Math.abs(fac.impedance_pct_measured - site.impedance_pct_measured);
        const pct = fac.impedance_pct_measured > 0
          ? (dev / fac.impedance_pct_measured * 100).toFixed(2) : '—';
        const alert = parseFloat(pct) > 2;
        impDevHtml = `<span data-csp-style="color:${alert ? 'var(--color-danger)' : 'var(--color-success)'}">
          ${pct}%${alert ? ' ⚠' : ''}
        </span>`;
      }

      return `<tr>
        <td class="font-medium">${CATEGORY_LABELS[cat] || cat}</td>
        <td>${_resultBadge(fac.result)}</td>
        <td>${fac.impedance_pct_measured != null ? fac.impedance_pct_measured + '%' : '—'}</td>
        <td>${fac.efficiency_pct != null ? fac.efficiency_pct.toFixed(2) + '%' : '—'}</td>
        <td>${fac.totalLoss_kW != null ? fac.totalLoss_kW + ' kW' : '—'}</td>
        <td>${_resultBadge(site.result)}</td>
        <td>${site.impedance_pct_measured != null ? site.impedance_pct_measured + '%' : '—'}</td>
        <td>${site.efficiency_pct != null ? site.efficiency_pct.toFixed(2) + '%' : '—'}</td>
        <td>${site.totalLoss_kW != null ? site.totalLoss_kW + ' kW' : '—'}</td>
        <td>${impDevHtml}</td>
      </tr>`;
    }).join('');

    return `
      <div class="card csp-style-561f378bf0">
        <div class="card-header"><h3>Factory vs Site Comparison</h3></div>
        <div class="csp-style-0ddf068bfb">
          <table class="data-table">
            <thead>
              <tr>
                <th rowspan="2">Category</th>
                <th class="csp-style-33d83bfa70" colspan="4">FACTORY</th>
                <th class="csp-style-737d5bd49c" colspan="4">SITE</th>
                <th rowspan="2">Imp. Dev.</th>
              </tr>
              <tr>
                <th>Result</th><th>Imp %</th><th>Efficiency</th><th>Total Loss</th>
                <th>Result</th><th>Imp %</th><th>Efficiency</th><th>Total Loss</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ── Category summary grid ──────────────────────────────────────────── */

  function _buildCategorySummary(tests) {
    return `
      <div class="csp-style-855af99e4f">
        ${TEST_CATEGORIES.map(cat => {
          const catTests = tests.filter(t => t.testCategory === cat)
            .sort((a, b) => (b.testDate || '').localeCompare(a.testDate || ''));
          const latest = catTests[0] || null;
          return `
            <div class="card csp-style-5c6860ae02">
              <div class="csp-style-0b2e540d68">
                ${CATEGORY_LABELS[cat] || cat}
              </div>
              <div class="csp-style-495e1c8674">
                ${latest ? _resultBadge(latest.result) : '<span class="badge badge-outline">No Data</span>'}
              </div>
              <div class="csp-style-bf74c10e48">
                ${catTests.length} test${catTests.length !== 1 ? 's' : ''}
                ${latest ? '<br>' + _fmtDate(latest.testDate) : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  /* ── KPI cards ──────────────────────────────────────────────────────── */

  function _buildKPICards(transformer, tests) {
    const latestEff = tests.find(t => t.efficiency_pct != null);
    const latestImp = tests.find(t => t.impedance_pct_measured != null);
    const latestHeat = tests.find(t => t.avgWindingTempRise_K != null);
    const latestLoss = tests.find(t => t.totalLoss_kW != null);

    const effVal  = latestEff  ? latestEff.efficiency_pct.toFixed(2) + '%' : '—';
    const lossVal = latestLoss ? latestLoss.totalLoss_kW + ' kW' : '—';
    const impVal  = latestImp  ? latestImp.impedance_pct_measured + '%' : '—';
    const windVal = latestHeat ? latestHeat.avgWindingTempRise_K + ' K' : '—';

    // Impedance deviation alert
    let impAlert = '';
    if (latestImp && latestImp.impedance_pct_specified > 0) {
      const dev = _impedanceDeviation(latestImp.impedance_pct_measured, latestImp.impedance_pct_specified);
      if (dev !== null && dev > 2) {
        impAlert = `<div class="csp-style-d8dce14cb9">
          ⚠ Deviation ${dev.toFixed(2)}% &gt; 2%
        </div>`;
      }
    }

    return `
      <div class="csp-style-c47046c73e">
        <div class="card csp-style-860db85bee">
          <div class="csp-style-46833262ac">${effVal}</div>
          <div class="csp-style-8afb2c84c8">Latest Efficiency</div>
        </div>
        <div class="card csp-style-860db85bee">
          <div class="csp-style-34eea4a20d">${lossVal}</div>
          <div class="csp-style-8afb2c84c8">Total Losses</div>
        </div>
        <div class="card csp-style-860db85bee">
          <div class="csp-style-b9e8532f5d">${impVal}</div>
          <div class="csp-style-8afb2c84c8">Impedance %</div>
          ${impAlert}
        </div>
        <div class="card csp-style-860db85bee">
          <div class="csp-style-9c2946ec1c">${windVal}</div>
          <div class="csp-style-8afb2c84c8">Avg Winding Rise</div>
        </div>
        <div class="card csp-style-860db85bee">
          <div class="csp-style-8e17883fbd">${tests.length}</div>
          <div class="csp-style-8afb2c84c8">Total Tests</div>
        </div>
      </div>
    `;
  }

  /* ── Render entry point ──────────────────────────────────────────────── */

  function render(transformerId) {
    if (transformerId) {
      _renderForTransformer(transformerId);
    } else {
      _renderPicker();
    }
  }

  /* ── Picker ──────────────────────────────────────────────────────────── */

  function _renderPicker() {
    setBreadcrumb([{ label: 'Performance Reports' }]);

    const transformers = Transformers.all();
    const allTests     = _allTests();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Transformer Performance Analysis</div>
          <div class="page-sub">Factory &amp; site performance tests per IEC 60076</div>
        </div>
      </div>

      ${transformers.length === 0
        ? `<div class="card"><div class="card-body">
            <div class="empty-state"><p>No transformers found. Add transformers first.</p></div>
           </div></div>`
        : `<div class="card csp-style-b9e7e46305">
            <table class="data-table">
              <thead><tr>
                <th>Tag</th>
                <th>Serial No.</th>
                <th>MVA Rating</th>
                <th>Tests</th>
                <th>Latest Efficiency</th>
                <th>Latest Result</th>
                <th>Last Test Date</th>
                <th>Actions</th>
              </tr></thead>
              <tbody>
                ${transformers.map(t => {
                  const tests      = allTests.filter(r => r.transformerId === t.id);
                  const latestEff  = tests.find(r => r.efficiency_pct != null);
                  const latestTest = tests[0] || null;
                  return `<tr>
                    <td class="font-medium csp-style-d760798ee1"
                        data-csp-onclick="${sealDelegatedAction`ViewPerformanceReport.render('${t.id}')`}">${t.tagNumber}</td>
                    <td class="font-mono csp-style-1fe8667280">${t.serialNumber}</td>
                    <td>${t.mvaRating} MVA</td>
                    <td class="csp-style-91a87015f4">
                      ${tests.length > 0
                        ? `<span class="font-medium">${tests.length}</span>`
                        : `<span class="csp-style-e5242a0e2c">0</span>`}
                    </td>
                    <td class="csp-style-86d4e927d0">
                      ${latestEff ? latestEff.efficiency_pct.toFixed(2) + '%' : '—'}
                    </td>
                    <td>${latestTest ? _resultBadge(latestTest.result) : '<span class="csp-style-e5242a0e2c">—</span>'}</td>
                    <td class="csp-style-9bcd21d223">
                      ${latestTest ? _fmtDate(latestTest.testDate) : '<span class="csp-style-e5242a0e2c">Never</span>'}
                    </td>
                    <td>
                      <div class="csp-style-5600189ee1">
                        <button class="btn btn-sm btn-outline"
                          data-csp-onclick="${sealDelegatedAction`ViewPerformanceReport.render('${t.id}')`}">View</button>
                        <button class="btn btn-sm btn-primary"
                          data-csp-onclick="${sealDelegatedAction`ViewPerformanceReport.openAddModal('${t.id}')`}">+ Add Test</button>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`}
    `);
  }

  /* ── Detail view for a single transformer ───────────────────────────── */

  function _renderForTransformer(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const tests   = _testsByTransformer(transformerId);
    const isAdmin = Auth.can(['ADMIN']);

    // Derive curve data from latest heat-run or load-loss test
    const nllTest        = tests.find(r => r.noLoadLoss_kW != null);
    const llTest         = tests.find(r => r.loadLoss_kW != null);
    const noLoadLoss     = nllTest ? nllTest.noLoadLoss_kW : null;
    const loadLossKW     = llTest ? llTest.loadLoss_kW : null;

    setBreadcrumb([
      { label: 'Performance Reports', href: '/performancereport' },
      { label: t.tagNumber },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Performance Report — ${t.tagNumber}</div>
          <div class="page-sub">${t.serialNumber} · ${t.mvaRating} MVA · ${t.kvPrimary}/${t.kvSecondary} kV · IEC 60076</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`ViewPerformanceReport.render()`}">← All Transformers</button>
          <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`ViewPerformanceReport.printCertificate('${t.id}')`}">Print Certificate</button>
          <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewPerformanceReport.openAddModal('${t.id}')`}">+ Add Test</button>
        </div>
      </div>

      ${_buildKPICards(t, tests)}
      ${_buildCategorySummary(tests)}
      ${_buildComparisonTable(tests)}

      <!-- Efficiency vs Load curve -->
      <div class="card csp-style-561f378bf0">
        <div class="card-header">
          <h3>Efficiency vs Load Curve</h3>
          <span class="csp-style-1f055d24db">
            Based on latest no-load &amp; load-loss test values
          </span>
        </div>
        <div class="card-body csp-style-ea111ff5eb">
          ${_buildEfficiencyCurve(t.mvaRating, noLoadLoss, loadLossKW)}
        </div>
      </div>

      <!-- Full records table -->
      <div class="card">
        <div class="card-header">
          <h3>Test Records (${tests.length})</h3>
        </div>
        ${tests.length === 0
          ? `<div class="card-body">
              <div class="empty-state">
                <p>No performance tests recorded for this transformer yet.</p>
                <button class="btn btn-primary csp-style-2239d6d55d"
                  data-csp-onclick="${sealDelegatedAction`ViewPerformanceReport.openAddModal('${t.id}')`}">+ Record First Test</button>
              </div>
             </div>`
          : `<div class="csp-style-0ddf068bfb">
              <table class="data-table">
                <thead><tr>
                  <th>Code</th><th>Date</th><th>Category</th><th>Location</th>
                  <th>Impedance (M/S)</th><th>No-Load Loss</th><th>Load Loss</th>
                  <th>Total Loss</th><th>Efficiency</th><th>Winding Rise</th>
                  <th>Result</th><th>Tested By</th>
                  ${isAdmin ? '<th>Del</th>' : ''}
                </tr></thead>
                <tbody>
                  ${tests.map(r => {
                    const impStr = (r.impedance_pct_measured != null && r.impedance_pct_specified != null)
                      ? `${r.impedance_pct_measured}% / ${r.impedance_pct_specified}%`
                      : (r.impedance_pct_measured != null ? r.impedance_pct_measured + '%' : '—');
                    const dev = _impedanceDeviation(r.impedance_pct_measured, r.impedance_pct_specified);
                    const devAlert = dev !== null && dev > 2
                      ? ` <span class="csp-style-20a35d2392">⚠${dev.toFixed(1)}%</span>` : '';
                    return `<tr>
                      <td class="font-mono csp-style-1fe8667280">${r.testCode}</td>
                      <td class="csp-style-c96b3499cc">${_fmtDate(r.testDate)}</td>
                      <td class="csp-style-1fe8667280">${CATEGORY_LABELS[r.testCategory] || r.testCategory}</td>
                      <td>
                        <span class="badge ${r.testLocation === 'FACTORY' ? 'badge-info' : 'badge-outline'}">
                          ${r.testLocation}
                        </span>
                      </td>
                      <td class="csp-style-9bcd21d223">${impStr}${devAlert}</td>
                      <td>${r.noLoadLoss_kW != null ? r.noLoadLoss_kW + ' kW' : '—'}</td>
                      <td>${r.loadLoss_kW   != null ? r.loadLoss_kW   + ' kW' : '—'}</td>
                      <td>${r.totalLoss_kW  != null ? r.totalLoss_kW  + ' kW' : '—'}</td>
                      <td class="csp-style-8d2c74a4fd">
                        ${r.efficiency_pct != null ? r.efficiency_pct.toFixed(2) + '%' : '—'}
                      </td>
                      <td>${r.avgWindingTempRise_K != null ? r.avgWindingTempRise_K + ' K' : '—'}</td>
                      <td>${_resultBadge(r.result)}</td>
                      <td class="csp-style-1fe8667280">${_userName(r.testedById)}</td>
                      ${isAdmin
                        ? `<td><button class="btn btn-sm btn-danger"
                             data-csp-onclick="${sealDelegatedAction`ViewPerformanceReport.deleteTest('${r.id}','${t.id}')`}">Del</button></td>`
                        : ''}
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
             </div>`}
      </div>
    `);
  }

  /* ── Add modal ───────────────────────────────────────────────────────── */

  function openAddModal(transformerId) {
    const transformers = Transformers.all();
    const workOrders   = WorkOrders.all().filter(w => !transformerId || w.transformerId === transformerId);
    const users        = Users.all();
    const selTf        = transformerId ? Transformers.find(transformerId) : null;

    Modal.open('Record Performance Test', `
      <form class="csp-style-700a21af7b" id="prf-form">
        <div class="form-row">
          <div class="form-group">
            <label for="prf-tf">Transformer *</label>
            <select name="transformerId" id="prf-tf" required
              data-csp-onchange="${sealDelegatedAction`ViewPerformanceReport._onTfChange(this.value)`}">
              <option value="">— Select —</option>
              ${transformers.map(t =>
                `<option value="${t.id}" ${t.id === transformerId ? 'selected' : ''}>
                  ${t.tagNumber} (${t.serialNumber})
                </option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="performancereport-workOrderId-1">Work Order</label>
            <select name="workOrderId" id="performancereport-workOrderId-1">
              <option value="">None</option>
              ${workOrders.map(w => `<option value="${w.id}">${w.workOrderCode || w.id}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="performancereport-testCategory-2">Test Category *</label>
            <select name="testCategory" required id="performancereport-testCategory-2">
              ${TEST_CATEGORIES.map(c => `<option value="${c}">${CATEGORY_LABELS[c]}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="performancereport-testLocation-3">Test Location *</label>
            <select name="testLocation" required id="performancereport-testLocation-3">
              ${TEST_LOCATIONS.map(l => `<option>${l}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="performancereport-testDate-4">Test Date *</label>
            <input type="date" name="testDate" required value="${_today()}" id="performancereport-testDate-4">
          </div>
          <div class="form-group">
            <label for="performancereport-testedById-5">Tested By *</label>
            <select name="testedById" required id="performancereport-testedById-5">
              <option value="">— Select —</option>
              ${users.map(u => `<option value="${u.id}">${esc(u.fullName)}</option>`).join('')}
            </select>
          </div>
        </div>

        <hr class="csp-style-be9af60f7b">
        <div class="csp-style-7750c8ffeb">
          Voltage Ratio
        </div>
        <div class="form-row-3">
          <div class="form-group">
            <label for="performancereport-voltageRatio_measured-6">Measured Ratio</label>
            <input type="number" name="voltageRatio_measured" step="any" placeholder="e.g. 10.5" id="performancereport-voltageRatio_measured-6">
          </div>
          <div class="form-group">
            <label for="performancereport-voltageRatio_specified-7">Specified Ratio</label>
            <input type="number" name="voltageRatio_specified" step="any" placeholder="e.g. 10.5" id="performancereport-voltageRatio_specified-7">
          </div>
          <div class="form-group">
            <label for="performancereport-supplyFrequency_Hz-8">Supply Freq (Hz)</label>
            <input type="number" name="supplyFrequency_Hz" value="50" step="any" id="performancereport-supplyFrequency_Hz-8">
          </div>
        </div>

        <hr class="csp-style-be9af60f7b">
        <div class="csp-style-7750c8ffeb">
          Impedance &amp; Losses
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="prf-imp-m">Impedance Measured (%)</label>
            <input type="number" name="impedance_pct_measured" step="any" id="prf-imp-m"
              placeholder="e.g. 6.25" data-csp-oninput="${sealDelegatedAction`ViewPerformanceReport._onLossInput()`}">
          </div>
          <div class="form-group">
            <label for="prf-imp-s">Impedance Specified (%)</label>
            <input type="number" name="impedance_pct_specified" step="any" id="prf-imp-s"
              placeholder="e.g. 6.00">
          </div>
        </div>
        <div class="form-row-3">
          <div class="form-group">
            <label for="prf-nll">No-Load Loss (kW)</label>
            <input type="number" name="noLoadLoss_kW" step="any" id="prf-nll"
              placeholder="e.g. 25.4" data-csp-oninput="${sealDelegatedAction`ViewPerformanceReport._onLossInput()`}">
          </div>
          <div class="form-group">
            <label for="prf-ll">Load Loss (kW)</label>
            <input type="number" name="loadLoss_kW" step="any" id="prf-ll"
              placeholder="e.g. 180" data-csp-oninput="${sealDelegatedAction`ViewPerformanceReport._onLossInput()`}">
          </div>
          <div class="form-group">
            <label for="prf-tl">Total Loss (kW) <span class="csp-style-1e83a9d81d" id="prf-total-hint"></span></label>
            <input type="number" name="totalLoss_kW" step="any" id="prf-tl"
              placeholder="Auto-calc or enter" data-csp-oninput="${sealDelegatedAction`ViewPerformanceReport._onTotalInput()`}">
          </div>
        </div>
        <div class="form-group">
          <label>Calculated Efficiency</label>
          <div class="csp-style-0b788fbe8f" id="prf-eff-display"></div>
          <input type="hidden" name="efficiency_pct" id="prf-eff-hidden">
        </div>

        <hr class="csp-style-be9af60f7b">
        <div class="csp-style-7750c8ffeb">
          Temperature &amp; Other
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="performancereport-noLoadCurrent_pct-9">No-Load Current (%)</label>
            <input type="number" name="noLoadCurrent_pct" step="any" placeholder="e.g. 0.3" id="performancereport-noLoadCurrent_pct-9">
          </div>
          <div class="form-group">
            <label for="performancereport-topOilTempRise_K-10">Top Oil Temp Rise (K)</label>
            <input type="number" name="topOilTempRise_K" step="any" placeholder="e.g. 45" id="performancereport-topOilTempRise_K-10">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="performancereport-avgWindingTempRise_K-11">Avg Winding Temp Rise (K)</label>
            <input type="number" name="avgWindingTempRise_K" step="any" placeholder="e.g. 55" id="performancereport-avgWindingTempRise_K-11">
          </div>
          <div class="form-group">
            <label for="performancereport-noiseLevelDB-12">Noise Level (dB)</label>
            <input type="number" name="noiseLevelDB" step="any" placeholder="e.g. 68" id="performancereport-noiseLevelDB-12">
          </div>
        </div>
        <div class="form-group">
          <label for="performancereport-ambientTemp_C-13">Ambient Temp (°C)</label>
          <input type="number" name="ambientTemp_C" step="any" placeholder="e.g. 30" id="performancereport-ambientTemp_C-13">
        </div>

        <hr class="csp-style-be9af60f7b">
        <div class="form-row">
          <div class="form-group">
            <label for="performancereport-result-14">Result *</label>
            <select name="result" required id="performancereport-result-14">
              ${RESULTS.map(r => `<option>${r}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="performancereport-notes-15">Notes</label>
          <textarea name="notes" rows="3" placeholder="Test conditions, deviations, observations…" id="performancereport-notes-15"></textarea>
        </div>

        <div class="form-actions">
          <button type="button" class="btn btn-secondary" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Test Record</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('prf-form').addEventListener('submit', e => {
      e.preventDefault();
      createTest(new FormData(e.target));
    });
  }

  function _onTfChange(tfId) {
    _onLossInput();
  }

  function _onTotalInput() {
    const tlEl = document.getElementById('prf-tl');
    const hint = document.getElementById('prf-total-hint');
    if (tlEl) tlEl._manualEdit = tlEl.value !== '';
    if (hint) hint.textContent = '';
    _onLossInput();
  }

  function _onLossInput() {
    const nll   = parseFloat(document.getElementById('prf-nll')?.value) || 0;
    const ll    = parseFloat(document.getElementById('prf-ll')?.value) || 0;
    const tlEl  = document.getElementById('prf-tl');
    const effEl = document.getElementById('prf-eff-display');
    const effHid= document.getElementById('prf-eff-hidden');
    const hint  = document.getElementById('prf-total-hint');

    // Auto-fill total if not manually set
    if (nll > 0 && ll > 0 && tlEl && !tlEl._manualEdit) {
      const total = (nll + ll).toFixed(2);
      tlEl.value = total;
      if (hint) hint.textContent = '(auto)';
    }

    const totalLoss = parseFloat(tlEl?.value) || null;

    // Pull transformer MVA from picker if selected
    const tfSel = document.getElementById('prf-tf');
    const tfId  = tfSel ? tfSel.value : null;
    const tf    = tfId ? Transformers.find(tfId) : null;
    const mva   = tf ? (tf.mvaRating || null) : null;

    if (mva && totalLoss != null) {
      const eff = _calcEfficiency(mva, totalLoss, 1.0);
      if (eff !== null && effEl && effHid) {
        effEl.textContent = eff.toFixed(4) + '%';
        effHid.value = eff.toFixed(4);
      } else if (effHid) {
        effHid.value = '';
      }
    } else {
      if (effEl) effEl.textContent = 'Select transformer and enter losses';
      if (effHid) effHid.value = '';
    }
  }

  /* ── Create ──────────────────────────────────────────────────────────── */

  function createTest(formData) {
    const u = Auth.currentUser();

    const nll  = parseFloat(formData.get('noLoadLoss_kW')) || null;
    const ll   = parseFloat(formData.get('loadLoss_kW'))   || null;
    let   tl   = parseFloat(formData.get('totalLoss_kW'))  || null;
    if (tl == null && nll != null && ll != null) tl = nll + ll;

    let eff = null;
    if (tl != null) {
      const tfId = formData.get('transformerId');
      const tf   = tfId ? Transformers.find(tfId) : null;
      if (tf) eff = _calcEfficiency(tf.mvaRating, tl, 1.0);
    }

    const record = {
      id:                       uid(),
      testCode:                 _nextCode(),
      transformerId:            formData.get('transformerId'),
      workOrderId:              formData.get('workOrderId') || null,
      testedById:               formData.get('testedById'),
      testDate:                 formData.get('testDate'),
      testCategory:             formData.get('testCategory'),
      testLocation:             formData.get('testLocation'),
      voltageRatio_measured:    parseFloat(formData.get('voltageRatio_measured'))  || null,
      voltageRatio_specified:   parseFloat(formData.get('voltageRatio_specified')) || null,
      impedance_pct_measured:   parseFloat(formData.get('impedance_pct_measured')) || null,
      impedance_pct_specified:  parseFloat(formData.get('impedance_pct_specified'))|| null,
      noLoadLoss_kW:            nll,
      loadLoss_kW:              ll,
      totalLoss_kW:             tl,
      efficiency_pct:           eff != null ? parseFloat(eff.toFixed(4)) : null,
      noLoadCurrent_pct:        parseFloat(formData.get('noLoadCurrent_pct'))      || null,
      topOilTempRise_K:         parseFloat(formData.get('topOilTempRise_K'))       || null,
      avgWindingTempRise_K:     parseFloat(formData.get('avgWindingTempRise_K'))   || null,
      noiseLevelDB:             parseFloat(formData.get('noiseLevelDB'))            || null,
      ambientTemp_C:            parseFloat(formData.get('ambientTemp_C'))          || null,
      supplyFrequency_Hz:       parseFloat(formData.get('supplyFrequency_Hz'))     || 50,
      notes:                    formData.get('notes') || null,
      result:                   formData.get('result'),
      createdAt:                now(),
      updatedAt:                now(),
    };

    DB.insert('performanceTests', record);
    DB.audit(u.id, 'performanceTests', record.id, 'CREATE', null, record);

    Modal.close();
    toast(`Test ${record.testCode} saved`, 'success');
    render(record.transformerId);
  }

  /* ── Delete ──────────────────────────────────────────────────────────── */

  function deleteTest(testId, transformerId) {
    if (!Auth.can(['ADMIN'])) { toast('Admin only', 'danger'); return; }
    Modal.confirmDanger('Delete Performance Test', 'Delete this performance test record? This cannot be undone.', () => {
      const u    = Auth.currentUser();
      const prev = DB.all('performanceTests').find(r => r.id === testId);
      DB.delete('performanceTests', testId);
      DB.audit(u.id, 'performanceTests', testId, 'DELETE', prev, null);
      toast('Test record deleted', 'success');
      render(transformerId);
    });
  }

  /* ── Print certificate ───────────────────────────────────────────────── */

  function printCertificate(transformerId) {
    const t     = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }
    const tests = _testsByTransformer(transformerId);

    const rows = tests.map(r => `
      <tr>
        <td>${r.testCode}</td>
        <td>${_fmtDate(r.testDate)}</td>
        <td>${CATEGORY_LABELS[r.testCategory] || r.testCategory}</td>
        <td>${r.testLocation}</td>
        <td>${r.impedance_pct_measured != null ? r.impedance_pct_measured + '%' : '—'}</td>
        <td>${r.totalLoss_kW != null ? r.totalLoss_kW + ' kW' : '—'}</td>
        <td>${r.efficiency_pct != null ? r.efficiency_pct.toFixed(2) + '%' : '—'}</td>
        <td>${r.result}</td>
      </tr>
    `).join('');

    const win = window.open('', '_blank');
    // A blocked pop-up returned null and the next line threw, so the button
    // appeared to do nothing at all. Tell the user what happened.
    if (!win) { toast('Pop-up blocked — please allow pop-ups for this site and try again', 'warning'); return; }
    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Performance Test Certificate — ${t.tagNumber}</title>
        <style>
          body { font-family: Arial, sans-serif; font-size: 11pt; margin: 2cm; color: #111; }
          h1   { font-size: 14pt; margin-bottom: .2em; }
          h2   { font-size: 12pt; border-bottom: 1px solid #999; padding-bottom: .3em; margin-top: 1.5em; }
          .meta { display: grid; grid-template-columns: 1fr 1fr; gap: .4em 2em; margin: 1em 0; font-size: 10pt; }
          .meta span { color: #555; }
          table { border-collapse: collapse; width: 100%; margin-top: .5em; font-size: 9.5pt; }
          th, td { border: 1px solid #bbb; padding: 4px 8px; }
          th { background: #f0f0f0; font-weight: 600; }
          .footer { margin-top: 2em; font-size: 9pt; color: #777; }
          @page { size: A4 landscape; margin: 1.5cm; }
        </style>
      </head>
      <body>
        <h1>Performance Test Certificate</h1>
        <div class="csp-style-587dd45efc">IEC 60076 — Factory &amp; Site Acceptance Tests</div>
        <div class="meta">
          <div><span>Transformer Tag:</span> <strong>${t.tagNumber}</strong></div>
          <div><span>Serial No.:</span> ${t.serialNumber}</div>
          <div><span>MVA Rating:</span> ${t.mvaRating} MVA</div>
          <div><span>Voltage:</span> ${t.kvPrimary} / ${t.kvSecondary} kV</div>
          <div><span>Manufacturer:</span> ${t.manufacturer || '—'}</div>
          <div><span>Print Date:</span> ${new Date().toLocaleDateString('en-IN', { dateStyle: 'long' })}</div>
        </div>
        <h2>Test Records</h2>
        <table>
          <thead><tr>
            <th>Test Code</th><th>Date</th><th>Category</th><th>Location</th>
            <th>Impedance</th><th>Total Loss</th><th>Efficiency</th><th>Result</th>
          </tr></thead>
          <tbody>${rows || '<tr><td class="csp-style-91a87015f4" colspan="8">No tests recorded</td></tr>'}</tbody>
        </table>
        <div class="footer">
          Printed from Transformer FSP · ${new Date().toISOString().slice(0,19).replace('T',' ')}
        </div>
      </body>
      </html>
    `);
    win.document.close();
    win.print();
  }

  /* ── Public API ──────────────────────────────────────────────────────── */

  return {
    render,
    openAddModal,
    createTest,
    deleteTest,
    printCertificate,
    _onTfChange,
    _onLossInput,
    _onTotalInput,
  };

})();
