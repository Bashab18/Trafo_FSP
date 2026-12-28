/**
 * views/bushingtest.js — Bushing Condition Assessment
 *
 * Measures tan delta (power factor) and capacitance (C1/C2) of transformer
 * bushings, compared against factory values per IEC 60137 / IEC 60076-3.
 *
 * Table: bushingTests
 * Routes: /bushingtest (list), /bushingtest/:id (detail)
 */

const ViewBushingTest = (() => {

  /* ── Constants ──────────────────────────────────────────────────────── */

  const BUSHING_TYPES = ['HV', 'LV', 'NEUTRAL', 'TERTIARY'];

  const BUSHING_TAGS_DEFAULT = ['HV-A', 'HV-B', 'HV-C', 'LV-a', 'LV-b', 'LV-c', 'NEUTRAL'];

  const RESULT_ORDER = ['PASS', 'CAUTION', 'FAIL'];

  let _filters = { tf: '', result: '', type: '' };

  /* ── Pure calculation helpers ───────────────────────────────────────── */

  function calcDeltaPct(factory, measured) {
    const f = parseFloat(factory);
    const m = parseFloat(measured);
    if (!f || isNaN(f) || isNaN(m)) return null;
    return ((m - f) / f) * 100;
  }

  function bushingResult(tanDelta, deltaC1Pct) {
    const td  = parseFloat(tanDelta);
    const dc1 = Math.abs(parseFloat(deltaC1Pct));
    const hasTd = !isNaN(td), hasDc = !isNaN(dc1);
    if (!hasTd && !hasDc) return null;
    // FAIL: Tan δ > 0.7% or |ΔC1| > 10%
    if ((hasTd && td > 0.7) || (hasDc && dc1 > 10)) return 'FAIL';
    // CAUTION: 0.4% < Tan δ ≤ 0.7% or 5% < |ΔC1| ≤ 10%
    if ((hasTd && td > 0.4) || (hasDc && dc1 > 5)) return 'CAUTION';
    return 'PASS';
  }

  function overallResult(bushings) {
    let worst = 0;
    (bushings || []).forEach(b => {
      const idx = RESULT_ORDER.indexOf(b.result);
      if (idx > worst) worst = idx;
    });
    return RESULT_ORDER[worst] || 'PASS';
  }

  /* ── Badge helpers ──────────────────────────────────────────────────── */

  function resultBadge(result) {
    const map = {
      PASS:    '<span class="badge badge-green">PASS</span>',
      CAUTION: '<span class="badge badge-yellow">CAUTION</span>',
      FAIL:    '<span class="badge badge-red">FAIL</span>',
    };
    return map[result] || `<span class="badge badge-gray">${result || '—'}</span>`;
  }

  function resultBadgeClass(result) {
    if (result === 'PASS')    return 'badge-green';
    if (result === 'CAUTION') return 'badge-yellow';
    if (result === 'FAIL')    return 'badge-red';
    return 'badge-gray';
  }

  /* ── Date helpers ───────────────────────────────────────────────────── */

  function _today() {
    return new Date().toISOString().slice(0, 10);
  }

  function _fmtDate(d) {
    if (!d) return '—';
    return fmtDate ? fmtDate(d) : new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  /* ── Data helpers ───────────────────────────────────────────────────── */

  function _norm(t) {
    if (!t) return t;
    const pick = (o, k, alt) => (o[k] != null ? o[k] : o[alt]);
    return Object.assign({}, t, {
      code:        t.code != null ? t.code : t.testNo,
      testVoltage: pick(t, 'testVoltage', 'testVoltageKV'),
      ambientTemp: pick(t, 'ambientTemp', 'ambientTempC'),
      oilTemp:     pick(t, 'oilTemp', 'oilTempC'),
      bushings:    (t.bushings || []).map(b => Object.assign({}, b, {
        voltageClass:       pick(b, 'voltageClass', 'voltageClassKV'),
        factoryC1:          pick(b, 'factoryC1', 'factoryC1pF'),
        measuredC1:         pick(b, 'measuredC1', 'measuredC1pF'),
        factoryC2:          pick(b, 'factoryC2', 'factoryC2pF'),
        measuredC2:         pick(b, 'measuredC2', 'measuredC2pF'),
        factoryTanDeltaC1:  pick(b, 'factoryTanDeltaC1', 'factoryTanD1Pct'),
        measuredTanDeltaC1: pick(b, 'measuredTanDeltaC1', 'measuredTanD1Pct'),
      })),
    });
  }

  function _allTests() {
    return DB.all('bushingTests').map(_norm).sort((a, b) =>
      (b.assessmentDate || '').localeCompare(a.assessmentDate || ''));
  }

  function _nextCode() {
    const all  = DB.all('bushingTests');
    const nums = all
      .map(r => parseInt((r.code || '').replace('BT-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'BT-' + String(next).padStart(3, '0');
  }

  function _thisMonth(tests) {
    const now = new Date();
    const ym  = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return tests.filter(t => (t.assessmentDate || '').startsWith(ym)).length;
  }

  /* ── List render ────────────────────────────────────────────────────── */

  function render(params) {
    if (params && params.id) {
      _renderDetail(params.id);
    } else {
      _renderList();
    }
  }

  function _renderList() {
    setBreadcrumb([{ label: 'Bushing Assessment' }]);

    const tests        = _allTests();
    const transformers = DB.all('transformers');

    const total      = tests.length;
    const passCnt    = tests.filter(t => t.overallResult === 'PASS').length;
    const cautionCnt = tests.filter(t => t.overallResult === 'CAUTION').length;
    const failCnt    = tests.filter(t => t.overallResult === 'FAIL').length;
    const monthCnt   = _thisMonth(tests);

    // Filter state from URL query or defaults
    const fTf     = _filters.tf;
    const fResult = _filters.result;
    const fType   = _filters.type;

    const filtered = tests.filter(t => {
      if (fTf     && t.transformerId !== fTf)   return false;
      if (fResult && t.overallResult !== fResult) return false;
      if (fType) {
        const hasType = (t.bushings || []).some(b => b.bushingType === fType || b.type === fType);
        if (!hasType) return false;
      }
      return true;
    });

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Bushing Condition Assessment</div>
          <div class="page-sub">IEC 60137 / IEC 60076-3</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" data-csp-onclick="ViewBushingTest.openNewModal()">+ New Assessment</button>
        </div>
      </div>

      <!-- KPI Stats -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:1rem;margin-bottom:1.5rem">
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.8rem;font-weight:700;color:var(--color-primary)">${total}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">Total</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.8rem;font-weight:700;color:#16a34a">${passCnt}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">PASS</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.8rem;font-weight:700;color:#d97706">${cautionCnt}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">CAUTION</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.8rem;font-weight:700;color:#dc2626">${failCnt}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">FAIL</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.8rem;font-weight:700;color:var(--color-primary)">${monthCnt}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">This Month</div>
        </div>
      </div>

      <!-- Filters -->
      <div class="card" style="padding:.75rem 1rem;margin-bottom:1rem">
        <div style="display:flex;gap:.75rem;flex-wrap:wrap;align-items:center">
          <select id="bt-filter-tf" data-csp-onchange="ViewBushingTest.applyFilters()" style="min-width:180px;padding:.35rem .5rem;border:1px solid var(--color-border);border-radius:5px;font-size:.875rem">
            <option value="">All Transformers</option>
            ${transformers.map(t => `<option value="${t.id}" ${fTf===t.id?'selected':''}>${t.tagNumber}</option>`).join('')}
          </select>
          <select id="bt-filter-result" data-csp-onchange="ViewBushingTest.applyFilters()" style="min-width:130px;padding:.35rem .5rem;border:1px solid var(--color-border);border-radius:5px;font-size:.875rem">
            <option value="">All Results</option>
            <option value="PASS"    ${fResult==='PASS'   ?'selected':''}>PASS</option>
            <option value="CAUTION" ${fResult==='CAUTION'?'selected':''}>CAUTION</option>
            <option value="FAIL"    ${fResult==='FAIL'   ?'selected':''}>FAIL</option>
          </select>
          <select id="bt-filter-type" data-csp-onchange="ViewBushingTest.applyFilters()" style="min-width:130px;padding:.35rem .5rem;border:1px solid var(--color-border);border-radius:5px;font-size:.875rem">
            <option value="">All Bushing Types</option>
            ${BUSHING_TYPES.map(bt => `<option value="${bt}" ${fType===bt?'selected':''}>${bt}</option>`).join('')}
          </select>
          ${(fTf || fResult || fType) ? `<button class="btn btn-sm" data-csp-onclick="ViewBushingTest.clearFilters()" style="font-size:.8rem">Clear</button>` : ''}
        </div>
      </div>

      <!-- Table -->
      <div class="card" style="overflow-x:auto">
        ${filtered.length === 0
          ? `<div style="padding:2rem;text-align:center">
               <div class="empty-state"><p>${tests.length === 0 ? 'No bushing assessments recorded yet.' : 'No assessments match the current filters.'}</p></div>
             </div>`
          : `<div style="overflow-x:auto">
               <table class="table table-zebra">
                 <thead><tr>
                   <th>Date</th>
                   <th>Transformer</th>
                   <th>Bushing</th>
                   <th>Voltage Class</th>
                   <th>C1 (pF)</th>
                   <th>ΔC1%</th>
                   <th>Tan δ C1 (%)</th>
                   <th>Result</th>
                   <th>Actions</th>
                 </tr></thead>
                 <tbody>
                   ${filtered.map(t => {
                     const tf      = DB.find('transformers', t.transformerId);
                     const worst   = (t.bushings || []).reduce((w, b) => {
                       if (b.result === 'FAIL') return b;
                       if (b.result === 'CAUTION' && w.result !== 'FAIL') return b;
                       return w;
                     }, (t.bushings || [])[0] || {});
                     return `<tr>
                       <td style="white-space:nowrap;font-size:.85rem">${_fmtDate(t.assessmentDate)}</td>
                       <td style="font-weight:500">${tf ? tf.tagNumber : '—'}</td>
                       <td style="font-size:.85rem">${worst.tag || '—'}</td>
                       <td style="font-size:.85rem">${worst.voltageClass ? worst.voltageClass + ' kV' : '—'}</td>
                       <td style="text-align:right;font-variant-numeric:tabular-nums">${worst.measuredC1 != null ? worst.measuredC1 : '—'}</td>
                       <td style="text-align:right;font-variant-numeric:tabular-nums">${worst.deltaC1Pct != null ? worst.deltaC1Pct.toFixed(2) + '%' : '—'}</td>
                       <td style="text-align:right;font-variant-numeric:tabular-nums">${worst.measuredTanDeltaC1 != null ? worst.measuredTanDeltaC1.toFixed(3) + '%' : '—'}</td>
                       <td>${resultBadge(t.overallResult)}</td>
                       <td>
                         <button class="btn btn-sm" data-csp-onclick="Router.navigate('/bushingtest/${t.id}')">View</button>
                       </td>
                     </tr>`;
                   }).join('')}
                 </tbody>
               </table>
             </div>`}
      </div>
    `);
  }

  /* ── Filter helpers ─────────────────────────────────────────────────── */

  function applyFilters() {
    const tf     = document.getElementById('bt-filter-tf')?.value     || '';
    const result = document.getElementById('bt-filter-result')?.value || '';
    const type   = document.getElementById('bt-filter-type')?.value   || '';
    _filters = { tf, result, type };
    _renderList();
  }

  function clearFilters() {
    _filters = { tf: '', result: '', type: '' };
    _renderList();
  }

  /* ── Detail render ──────────────────────────────────────────────────── */

  function _renderDetail(id) {
    const test = _norm(DB.find('bushingTests', id));
    if (!test) {
      toast('Bushing assessment not found', 'danger');
      Router.navigate('/bushingtest');
      return;
    }

    const tf = DB.find('transformers', test.transformerId);

    setBreadcrumb([
      { label: 'Bushing Assessment', href: '/bushingtest' },
      { label: test.code || id },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">${test.code || 'Bushing Assessment'}</div>
          <div class="page-sub">${tf ? tf.tagNumber + ' — ' : ''}${_fmtDate(test.assessmentDate)}</div>
        </div>
        <div class="page-actions">
          <button class="btn" data-csp-onclick="Router.navigate('/bushingtest')">← Back</button>
        </div>
      </div>

      <!-- Overall result banner -->
      <div class="info-banner${test.overallResult === 'FAIL' ? ' danger' : test.overallResult === 'CAUTION' ? ' warning' : ''}" style="margin-bottom:1.25rem">
        Overall Result: <strong>${test.overallResult || 'PASS'}</strong>
        ${test.overallResult === 'FAIL' ? ' — Immediate action required' : test.overallResult === 'CAUTION' ? ' — Monitor closely, schedule re-test' : ' — Bushing condition acceptable'}
      </div>

      <!-- Spec grid -->
      <div class="card" style="margin-bottom:1.25rem">
        <div style="padding:.75rem 1rem;border-bottom:1px solid var(--color-border);font-weight:600;font-size:.9rem">Assessment Details</div>
        <div class="spec-grid" style="padding:1rem">
          <div class="spec-label">Transformer</div>
          <div class="spec-value">${tf ? tf.tagNumber + (tf.serialNumber ? ' / ' + tf.serialNumber : '') : '—'}</div>
          <div class="spec-label">Assessment Date</div>
          <div class="spec-value">${_fmtDate(test.assessmentDate)}</div>
          <div class="spec-label">Test Voltage</div>
          <div class="spec-value">${test.testVoltage ? test.testVoltage + ' kV' : '—'}</div>
          <div class="spec-label">Ambient Temp</div>
          <div class="spec-value">${test.ambientTemp != null ? test.ambientTemp + ' °C' : '—'}</div>
          <div class="spec-label">Oil Temp</div>
          <div class="spec-value">${test.oilTemp != null ? test.oilTemp + ' °C' : '—'}</div>
          <div class="spec-label">Instrument</div>
          <div class="spec-value">${test.instrument || '—'}</div>
          <div class="spec-label">Standard</div>
          <div class="spec-value">IEC 60137 / IEC 60076-3</div>
          <div class="spec-label">Work Order</div>
          <div class="spec-value">${test.workOrderId ? (() => { const wo = DB.find('workOrders', test.workOrderId); return wo ? wo.workOrderCode || wo.id : test.workOrderId; })() : '—'}</div>
          <div class="spec-label">Notes</div>
          <div class="spec-value">${test.notes || '—'}</div>
        </div>
      </div>

      <!-- IEC info banner -->
      <div class="info-banner" style="margin-bottom:1.25rem">
        Per IEC 60137 Annex D: Tan δ alarm level <strong>0.7%</strong> for oil-impregnated (OIP) bushings at 10 kV. ΔC1 exceeding ±10% indicates significant deterioration.
      </div>

      <!-- Tabs -->
      <div class="tabs" id="bt-tabs">
        <button class="tab-btn active" data-csp-onclick="ViewBushingTest.switchTab('measurements')">Bushing Measurements</button>
        <button class="tab-btn" data-csp-onclick="ViewBushingTest.switchTab('trend')">Trend Analysis</button>
        <button class="tab-btn" data-csp-onclick="ViewBushingTest.switchTab('reference')">IEC 60137 Reference</button>
        <button class="tab-btn" data-csp-onclick="ViewBushingTest.switchTab('actions')">Actions</button>
      </div>

      <!-- Tab: Measurements -->
      <div class="tab-panel active" id="bt-tab-measurements">
        <div class="card" style="margin-top:.75rem;overflow-x:auto">
          ${(test.bushings || []).length === 0
            ? `<div style="padding:2rem;text-align:center"><div class="empty-state"><p>No bushing measurements recorded.</p></div></div>`
            : `<div style="overflow-x:auto">
                 <table class="table">
                   <thead><tr>
                     <th>Tag</th>
                     <th>Type</th>
                     <th>kV Class</th>
                     <th>Factory C1 (pF)</th>
                     <th>Measured C1 (pF)</th>
                     <th>ΔC1 (%)</th>
                     <th>Tan δ C1 (%)</th>
                     <th>Factory Tan δ (%)</th>
                     <th>Δ Tan δ (%)</th>
                     <th>Factory C2 (pF)</th>
                     <th>Measured C2 (pF)</th>
                     <th>ΔC2 (%)</th>
                     <th>Result</th>
                   </tr></thead>
                   <tbody>
                     ${(test.bushings || []).map(b => {
                       const dTanD = (b.measuredTanDeltaC1 != null && b.factoryTanDeltaC1 != null)
                         ? (b.measuredTanDeltaC1 - b.factoryTanDeltaC1).toFixed(3)
                         : '—';
                       return `<tr style="${b.result === 'FAIL' ? 'background:rgba(220,38,38,.06)' : b.result === 'CAUTION' ? 'background:rgba(217,119,6,.05)' : ''}">
                         <td style="font-weight:600">${b.tag || '—'}</td>
                         <td>${b.bushingType || '—'}</td>
                         <td>${b.voltageClass != null ? b.voltageClass + ' kV' : '—'}</td>
                         <td style="text-align:right">${b.factoryC1 != null ? b.factoryC1 : '—'}</td>
                         <td style="text-align:right">${b.measuredC1 != null ? b.measuredC1 : '—'}</td>
                         <td style="text-align:right;font-weight:600;color:${Math.abs(b.deltaC1Pct) > 10 ? '#dc2626' : Math.abs(b.deltaC1Pct) > 5 ? '#d97706' : 'inherit'}">${b.deltaC1Pct != null ? b.deltaC1Pct.toFixed(2) + '%' : '—'}</td>
                         <td style="text-align:right;font-weight:600;color:${b.measuredTanDeltaC1 > 0.7 ? '#dc2626' : b.measuredTanDeltaC1 > 0.4 ? '#d97706' : 'inherit'}">${b.measuredTanDeltaC1 != null ? b.measuredTanDeltaC1.toFixed(3) + '%' : '—'}</td>
                         <td style="text-align:right">${b.factoryTanDeltaC1 != null ? b.factoryTanDeltaC1.toFixed(3) + '%' : '—'}</td>
                         <td style="text-align:right">${dTanD !== '—' ? dTanD + '%' : '—'}</td>
                         <td style="text-align:right">${b.factoryC2 != null ? b.factoryC2 : '—'}</td>
                         <td style="text-align:right">${b.measuredC2 != null ? b.measuredC2 : '—'}</td>
                         <td style="text-align:right">${b.deltaC2Pct != null ? b.deltaC2Pct.toFixed(2) + '%' : '—'}</td>
                         <td>${resultBadge(b.result)}</td>
                       </tr>`;
                     }).join('')}
                   </tbody>
                 </table>
               </div>`}
        </div>
      </div>

      <!-- Tab: Trend Analysis -->
      <div class="tab-panel" id="bt-tab-trend">
        <div class="card" style="margin-top:.75rem">
          <div style="padding:.75rem 1rem;border-bottom:1px solid var(--color-border);font-weight:600;font-size:.9rem">Previous Readings — Same Transformer</div>
          ${(() => {
            const history = DB.filter('bushingTests', t =>
              t.transformerId === test.transformerId && t.id !== test.id
            ).map(_norm).sort((a, b) => (b.assessmentDate || '').localeCompare(a.assessmentDate || '')).slice(0, 10);
            if (!history.length) return `<div style="padding:1.5rem;text-align:center;color:var(--color-text-muted);font-size:.875rem">No previous assessments found for this transformer.</div>`;
            return `<div style="overflow-x:auto"><table class="table table-zebra">
              <thead><tr><th>Date</th><th>Code</th><th>Worst Tan δ C1 (%)</th><th>Worst ΔC1 (%)</th><th>Overall Result</th></tr></thead>
              <tbody>
                ${history.map(h => {
                  const worstTD  = (h.bushings || []).reduce((mx, b) => Math.max(mx, b.measuredTanDeltaC1 || 0), 0);
                  const worstDC1 = (h.bushings || []).reduce((mx, b) => Math.max(mx, Math.abs(b.deltaC1Pct || 0)), 0);
                  return `<tr>
                    <td>${_fmtDate(h.assessmentDate)}</td>
                    <td><a href="#/bushingtest/${h.id}" style="color:var(--color-primary)">${h.code || h.id}</a></td>
                    <td style="text-align:right">${worstTD.toFixed(3)}%</td>
                    <td style="text-align:right">${worstDC1.toFixed(2)}%</td>
                    <td>${resultBadge(h.overallResult)}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table></div>`;
          })()}
        </div>
      </div>

      <!-- Tab: IEC 60137 Reference -->
      <div class="tab-panel" id="bt-tab-reference">
        <div class="card" style="margin-top:.75rem">
          <div style="padding:.75rem 1rem;border-bottom:1px solid var(--color-border);font-weight:600;font-size:.9rem">IEC 60137 Acceptance Criteria</div>
          <div style="padding:1rem;overflow-x:auto">
            <table class="table">
              <thead><tr>
                <th>Bushing Type</th>
                <th>Normal Tan δ at 10 kV</th>
                <th>Alarm Level</th>
                <th>Max ΔC1</th>
                <th>Max ΔC2</th>
              </tr></thead>
              <tbody>
                <tr>
                  <td>OIP (Oil Impregnated Paper)</td>
                  <td>≤ 0.4%</td>
                  <td><span class="badge badge-red">&gt; 0.7%</span></td>
                  <td>± 10%</td>
                  <td>± 10%</td>
                </tr>
                <tr>
                  <td>RIP (Resin Impregnated Paper)</td>
                  <td>≤ 0.3%</td>
                  <td><span class="badge badge-red">&gt; 0.5%</span></td>
                  <td>± 5%</td>
                  <td>± 5%</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div style="padding:0 1rem 1rem">
            <div class="section-heading" style="margin-top:1rem">Pass / Caution / Fail Criteria (This Application)</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:.75rem;margin-top:.75rem">
              <div style="border:1px solid #16a34a;border-radius:8px;padding:.75rem;background:rgba(22,163,74,.04)">
                <div class="badge badge-green" style="margin-bottom:.5rem">PASS</div>
                <ul style="margin:0;padding-left:1.2rem;font-size:.875rem;line-height:1.7">
                  <li>Tan δ ≤ 0.4%</li>
                  <li>|ΔC1| ≤ 5%</li>
                </ul>
              </div>
              <div style="border:1px solid #d97706;border-radius:8px;padding:.75rem;background:rgba(217,119,6,.04)">
                <div class="badge badge-yellow" style="margin-bottom:.5rem">CAUTION</div>
                <ul style="margin:0;padding-left:1.2rem;font-size:.875rem;line-height:1.7">
                  <li>0.4% &lt; Tan δ ≤ 0.7%</li>
                  <li>5% &lt; |ΔC1| ≤ 10%</li>
                </ul>
              </div>
              <div style="border:1px solid #dc2626;border-radius:8px;padding:.75rem;background:rgba(220,38,38,.04)">
                <div class="badge badge-red" style="margin-bottom:.5rem">FAIL</div>
                <ul style="margin:0;padding-left:1.2rem;font-size:.875rem;line-height:1.7">
                  <li>Tan δ &gt; 0.7%</li>
                  <li>|ΔC1| &gt; 10%</li>
                </ul>
              </div>
            </div>

            <div class="info-banner warning" style="margin-top:1rem">
              IEC 60137 Annex D: For oil-impregnated paper bushings, the tan delta alarm level is 0.7% measured at 10 kV and rated frequency. Temperature-corrected values should be used where significant deviation from reference temperature (20°C) exists.
            </div>
          </div>
        </div>
      </div>

      <!-- Tab: Actions -->
      <div class="tab-panel" id="bt-tab-actions">
        <div class="card" style="margin-top:.75rem">
          <div style="padding:.75rem 1rem;border-bottom:1px solid var(--color-border);font-weight:600;font-size:.9rem">Linked Defects & Maintenance Actions</div>
          ${(() => {
            const defects = DB.filter('defects', d => (test.transformerId && d.transformerId === test.transformerId) || (test.workOrderId && d.workOrderId === test.workOrderId));
            if (!defects.length) return `<div style="padding:1.5rem;text-align:center;color:var(--color-text-muted);font-size:.875rem">No defects or maintenance actions linked to this assessment.</div>`;
            return `<div style="overflow-x:auto"><table class="table table-zebra">
              <thead><tr><th>Defect #</th><th>Title</th><th>Severity</th><th>Status</th><th>Reported</th></tr></thead>
              <tbody>
                ${defects.map(d => `<tr>
                  <td style="font-family:monospace;font-size:.82rem">${d.defectCode || d.id}</td>
                  <td>${d.title || '—'}</td>
                  <td>${badge ? badge(d.severity) : d.severity || '—'}</td>
                  <td>${badge ? badge(d.status) : d.status || '—'}</td>
                  <td style="font-size:.85rem">${_fmtDate(d.reportedAt || d.createdAt)}</td>
                </tr>`).join('')}
              </tbody>
            </table></div>`;
          })()}
          <div style="padding:1rem;border-top:1px solid var(--color-border);display:flex;gap:.5rem;flex-wrap:wrap">
            ${test.overallResult === 'FAIL' || test.overallResult === 'CAUTION'
              ? `<button class="btn btn-primary btn-sm" data-csp-onclick="ViewBushingTest.raiseDefect('${id}')">Raise Defect</button>` : ''}
            <button class="btn btn-sm" data-csp-onclick="Router.navigate('/workorders')">View Work Orders</button>
          </div>
        </div>
      </div>
    `);
  }

  /* ── Tab switching ──────────────────────────────────────────────────── */

  function switchTab(name) {
    const tabIds = ['measurements', 'trend', 'reference', 'actions'];
    tabIds.forEach(t => {
      const panel = document.getElementById('bt-tab-' + t);
      const btn   = document.querySelector(`[data-csp-onclick="ViewBushingTest.switchTab('${t}')"]`);
      if (panel) panel.classList.toggle('active', t === name);
      if (btn)   btn.classList.toggle('active',   t === name);
    });
  }

  /* ── Raise defect shortcut ──────────────────────────────────────────── */

  function raiseDefect(testId) {
    const test = DB.find('bushingTests', testId);
    if (!test) return;
    const tf = DB.find('transformers', test.transformerId);
    if (!Auth.canDo('manageDefects')) { toast('You do not have permission to raise defects', 'warning'); return; }
    if (!test.workOrderId) {
      toast('Select the work order in Defects to raise a defect for ' + (tf ? tf.tagNumber : 'this transformer'), 'info');
      Router.navigate('/defects');
      return;
    }
    Router.navigate('/defects/' + test.workOrderId);
    setTimeout(() => ViewDefects.openAddModal(test.workOrderId), 0);
  }

  /* ── New Assessment Modal ───────────────────────────────────────────── */

  function openNewModal() {
    const transformers = DB.all('transformers');

    Modal.open('New Bushing Assessment', `
      <form id="bt-form" data-csp-onsubmit="ViewBushingTest.submitNew(event)">

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="bt-transformer">Transformer *</label>
            <select id="bt-transformer" required data-csp-onchange="ViewBushingTest.onTransformerChange()">
              <option value="">Select transformer</option>
              ${transformers.map(t => `<option value="${t.id}">${t.tagNumber}${t.serialNumber ? ' / ' + t.serialNumber : ''}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="bt-wo">Work Order</label>
            <select id="bt-wo">
              <option value="">— Not linked —</option>
            </select>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="bt-date">Assessment Date *</label>
            <input id="bt-date" type="date" required value="${_today()}">
          </div>
          <div class="form-group">
            <label for="bt-instrument">Instrument / Make-Model</label>
            <input id="bt-instrument" type="text" placeholder="e.g. Doble M4100, Megger BITE3">
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="bt-testvoltage">Test Voltage (kV)</label>
            <select id="bt-testvoltage">
              <option value="2">2 kV</option>
              <option value="10" selected>10 kV</option>
            </select>
          </div>
          <div class="form-group">
            <label for="bt-ambtemp">Ambient Temp (°C)</label>
            <input id="bt-ambtemp" type="number" step="0.1" placeholder="e.g. 32">
          </div>
          <div class="form-group">
            <label for="bt-oiltemp">Oil Temp (°C)</label>
            <input id="bt-oiltemp" type="number" step="0.1" placeholder="e.g. 45">
          </div>
        </div>

        <!-- Bushing entries -->
        <div style="margin-top:.5rem">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.25rem;flex-wrap:wrap;gap:.5rem">
            <div style="font-weight:600;font-size:.9rem">Bushing Measurements</div>
            <div style="display:flex;gap:.4rem;align-items:center">
              <input type="number" id="bt-bushing-count" min="1" max="24" placeholder="No. of bushings"
                     style="width:120px;font-size:.78rem;padding:.25rem .4rem" title="Bushing count varies per unit — can be 12 or more">
              <button type="button" class="btn btn-sm" data-csp-onclick="ViewBushingTest.generateRows()">Generate Rows</button>
              <button type="button" class="btn btn-sm" data-csp-onclick="ViewBushingTest.addBushingRow()">+ Add Bushing</button>
            </div>
          </div>
          <div style="font-size:.72rem;color:var(--gray-500);margin-bottom:.5rem">
            All data entry is manual. The number of bushings varies per transformer — up to 12, sometimes more
            (HV / LV / tertiary / neutral). Enter the count and generate rows, or add them one by one.
          </div>
          <div id="bt-bushing-rows"></div>
        </div>

        <div class="form-group" style="margin-top:.75rem">
          <label for="bt-notes">Overall Notes</label>
          <textarea id="bt-notes" rows="3" placeholder="Any additional observations or notes…"></textarea>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">
          <button type="button" class="btn" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Assessment</button>
        </div>
      </form>
    `, 'xl');

    // Pre-populate bushing rows with defaults
    BUSHING_TAGS_DEFAULT.forEach(tag => addBushingRow(tag));
  }

  /* ── Transformer change: cascade work orders ────────────────────────── */

  function onTransformerChange() {
    const tid  = document.getElementById('bt-transformer')?.value;
    const woSel = document.getElementById('bt-wo');
    if (!woSel) return;
    const wos = tid ? DB.filter('workOrders', wo => wo.transformerId === tid) : [];
    woSel.innerHTML = '<option value="">— Not linked —</option>' +
      wos.map(wo => `<option value="${wo.id}">${wo.workOrderCode || wo.id}</option>`).join('');
  }

  /* ── Add bushing row to modal ───────────────────────────────────────── */

  function addBushingRow(defaultTag) {
    const container = document.getElementById('bt-bushing-rows');
    if (!container) return;

    const idx = container.querySelectorAll('.bt-bushing-row').length;
    const div = document.createElement('div');
    div.className = 'bt-bushing-row';
    div.style.cssText = 'border:1px solid var(--color-border);border-radius:7px;padding:.75rem;margin-bottom:.5rem;background:var(--color-bg-alt,#f9fafb)';
    div.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.5rem">
        <div style="font-weight:600;font-size:.82rem;color:var(--color-text-muted)">Bushing ${idx + 1}</div>
        <button type="button" class="btn btn-sm btn-danger" data-csp-onclick="this.closest('.bt-bushing-row').remove();ViewBushingTest.recalcLive()">Remove</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:.5rem">
        <div class="form-group">
          <label style="font-size:.78rem">Tag</label>
          <input type="text" class="bt-b-tag" value="${defaultTag || ''}" placeholder="e.g. HV-A" data-csp-oninput="ViewBushingTest.recalcLive()" aria-label="Tag">
        </div>
        <div class="form-group">
          <label style="font-size:.78rem">Type</label>
          <select class="bt-b-type" aria-label="Type">
            ${BUSHING_TYPES.map(t => `<option value="${t}">${t}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label style="font-size:.78rem">kV Class</label>
          <input type="number" class="bt-b-kv" step="1" placeholder="e.g. 220" data-csp-oninput="ViewBushingTest.recalcLive()" aria-label="kV Class">
        </div>
        <div class="form-group">
          <label style="font-size:.78rem">Factory C1 (pF)</label>
          <input type="number" class="bt-b-fc1" step="any" placeholder="e.g. 250" data-csp-oninput="ViewBushingTest.recalcLive()" aria-label="Factory C1 (pF)">
        </div>
        <div class="form-group">
          <label style="font-size:.78rem">Measured C1 (pF)</label>
          <input type="number" class="bt-b-mc1" step="any" placeholder="e.g. 252" data-csp-oninput="ViewBushingTest.recalcLive()" aria-label="Measured C1 (pF)">
        </div>
        <div class="form-group">
          <label style="font-size:.78rem">ΔC1 (%)</label>
          <input type="text" class="bt-b-dc1" readonly placeholder="Auto" style="background:var(--color-bg,#fff);color:var(--color-text-muted)" aria-label="ΔC1 (%)">
        </div>
        <div class="form-group">
          <label style="font-size:.78rem">Factory Tan δ C1 (%)</label>
          <input type="number" class="bt-b-ftd1" step="any" placeholder="e.g. 0.25" data-csp-oninput="ViewBushingTest.recalcLive()" aria-label="Factory Tan δ C1 (%)">
        </div>
        <div class="form-group">
          <label style="font-size:.78rem">Measured Tan δ C1 (%)</label>
          <input type="number" class="bt-b-mtd1" step="any" placeholder="e.g. 0.31" data-csp-oninput="ViewBushingTest.recalcLive()" aria-label="Measured Tan δ C1 (%)">
        </div>
        <div class="form-group">
          <label style="font-size:.78rem">Factory C2 (pF)</label>
          <input type="number" class="bt-b-fc2" step="any" placeholder="e.g. 650" aria-label="Factory C2 (pF)">
        </div>
        <div class="form-group">
          <label style="font-size:.78rem">Measured C2 (pF)</label>
          <input type="number" class="bt-b-mc2" step="any" placeholder="e.g. 655" aria-label="Measured C2 (pF)">
        </div>
        <div class="form-group">
          <label style="font-size:.78rem">Measured Tan δ C2 (%)</label>
          <input type="number" class="bt-b-mtd2" step="any" placeholder="e.g. 0.28" aria-label="Measured Tan δ C2 (%)">
        </div>
        <div class="form-group" style="display:flex;align-items:flex-end">
          <div class="bt-b-result-badge" style="font-size:.82rem;padding:.4rem .6rem;border-radius:5px;background:#f0f0f0;min-width:70px;text-align:center;font-weight:600">—</div>
        </div>
      </div>
    `;
    container.appendChild(div);
  }

  /* R1 review (Section 09): generate N bushing rows from the count field */
  function generateRows() {
    const n = parseInt(document.getElementById('bt-bushing-count')?.value);
    if (!n || n < 1) { toast('Enter the number of bushings first', 'warning'); return; }
    const container = document.getElementById('bt-bushing-rows');
    if (!container) return;
    const existing = container.querySelectorAll('.bt-bushing-row').length;
    for (let i = existing; i < n; i++) addBushingRow();
    if (existing >= n) toast(`${existing} row(s) already present — remove extras manually if needed`, 'default');
  }

  /* ── Live recalculation in modal ────────────────────────────────────── */

  function recalcLive() {
    const rows = document.querySelectorAll('.bt-bushing-row');
    rows.forEach(row => {
      const fc1  = parseFloat(row.querySelector('.bt-b-fc1')?.value);
      const mc1  = parseFloat(row.querySelector('.bt-b-mc1')?.value);
      const mtd1 = parseFloat(row.querySelector('.bt-b-mtd1')?.value);
      const dc1El     = row.querySelector('.bt-b-dc1');
      const resultEl  = row.querySelector('.bt-b-result-badge');

      let dc1Pct = null;
      if (!isNaN(fc1) && !isNaN(mc1) && fc1 !== 0) {
        dc1Pct = ((mc1 - fc1) / fc1) * 100;
      }

      if (dc1El) {
        dc1El.value = dc1Pct != null ? dc1Pct.toFixed(2) + '%' : '';
      }

      if (resultEl) {
        const res = bushingResult(isNaN(mtd1) ? null : mtd1, dc1Pct);
        resultEl.textContent = res || '—';
        resultEl.style.background = !res ? '#f0f0f0' : res === 'PASS' ? '#dcfce7' : res === 'CAUTION' ? '#fef9c3' : '#fee2e2';
        resultEl.style.color      = !res ? '' : res === 'PASS' ? '#16a34a' : res === 'CAUTION' ? '#b45309' : '#dc2626';
      }
    });
  }

  /* ── Submit new assessment ──────────────────────────────────────────── */

  function submitNew(e) {
    e.preventDefault();

    const tid  = document.getElementById('bt-transformer')?.value;
    if (!tid) { toast('Select a transformer', 'warning'); return; }

    const rows    = document.querySelectorAll('.bt-bushing-row');
    const bushings = [];

    rows.forEach(row => {
      const fc1  = parseFloat(row.querySelector('.bt-b-fc1')?.value)  || null;
      const mc1  = parseFloat(row.querySelector('.bt-b-mc1')?.value)  || null;
      const mtd1 = parseFloat(row.querySelector('.bt-b-mtd1')?.value);
      const ftd1 = parseFloat(row.querySelector('.bt-b-ftd1')?.value);
      const fc2  = parseFloat(row.querySelector('.bt-b-fc2')?.value)  || null;
      const mc2  = parseFloat(row.querySelector('.bt-b-mc2')?.value)  || null;
      const mtd2 = parseFloat(row.querySelector('.bt-b-mtd2')?.value);
      const dc1Pct  = calcDeltaPct(fc1, mc1);
      const dc2Pct  = calcDeltaPct(fc2, mc2);
      const res     = bushingResult(isNaN(mtd1) ? null : mtd1, dc1Pct);

      if (mc1 == null && isNaN(mtd1) && mc2 == null && isNaN(mtd2)) return;

      bushings.push({
        tag:               row.querySelector('.bt-b-tag')?.value?.trim() || '',
        bushingType:       row.querySelector('.bt-b-type')?.value || 'HV',
        voltageClass:      parseFloat(row.querySelector('.bt-b-kv')?.value)  || null,
        factoryC1:         fc1,
        measuredC1:        mc1,
        deltaC1Pct:        dc1Pct != null ? parseFloat(dc1Pct.toFixed(3)) : null,
        factoryTanDeltaC1: isNaN(ftd1) ? null : ftd1,
        measuredTanDeltaC1: isNaN(mtd1) ? null : mtd1,
        factoryC2:         fc2,
        measuredC2:        mc2,
        deltaC2Pct:        dc2Pct != null ? parseFloat(dc2Pct.toFixed(3)) : null,
        measuredTanDeltaC2: isNaN(mtd2) ? null : mtd2,
        result:            res,
      });
    });

    if (!bushings.some(b => b.result)) {
      toast('Enter Tan δ, or factory and measured C1, for at least one bushing', 'warning');
      return;
    }

    const overall = overallResult(bushings);
    const user    = Auth.currentUser();

    const rec = DB.insert('bushingTests', {
      code:           _nextCode(),
      transformerId:  tid,
      workOrderId:    document.getElementById('bt-wo')?.value || null,
      assessmentDate: document.getElementById('bt-date')?.value || _today(),
      instrument:     document.getElementById('bt-instrument')?.value?.trim() || null,
      testVoltage:    parseFloat(document.getElementById('bt-testvoltage')?.value) || 10,
      ambientTemp:    parseFloat(document.getElementById('bt-ambtemp')?.value)     || null,
      oilTemp:        parseFloat(document.getElementById('bt-oiltemp')?.value)     || null,
      bushings,
      overallResult:  overall,
      notes:          document.getElementById('bt-notes')?.value?.trim() || null,
      createdBy:      user ? user.id : null,
      createdAt:      new Date().toISOString(),
    });

    if (user) DB.audit(user.id, 'BushingTest', rec.id, 'CREATE', null, rec);

    Modal.close();
    toast(`Bushing assessment ${rec.code} saved — ${overall}`, overall === 'FAIL' ? 'danger' : overall === 'CAUTION' ? 'warning' : 'success');
    Router.navigate('/bushingtest/' + rec.id);
  }

  /* ── Public API ─────────────────────────────────────────────────────── */

  return {
    render,
    openNewModal,
    onTransformerChange,
    addBushingRow,
    generateRows,
    recalcLive,
    submitNew,
    switchTab,
    applyFilters,
    clearFilters,
    raiseDefect,
  };

})();

Router.register('/bushingtest',     ()  => ViewBushingTest.render());
Router.register('/bushingtest/:id', p   => ViewBushingTest.render(p));
