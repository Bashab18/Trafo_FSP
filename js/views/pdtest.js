/**
 * views/pdtest.js — Partial Discharge Test Records
 *
 * Partial discharge measurement and evaluation per IEC 60270 and IEC 60076-3.
 * Supports full test capture, automatic PASS/FAIL evaluation, measurement point
 * logging, and standard limit reference tables.
 *
 * Table: pdTests
 * Fields: id, testCode, transformerId, workOrderId, testDate, standard,
 *         instrument, testCircuit, backgroundNoise_pC,
 *         testVoltageUm_kV, pdAtUm_pC,
 *         testVoltage15Um_kV, pdAt15Um_pC,
 *         pdiv_kV, pdev_kV, oilTemp_C,
 *         result, observations, conductedById,
 *         measurementPoints (array), createdAt, updatedAt
 */

const ViewPDTest = (() => {

  /* ── Constants ───────────────────────────────────────────────────────── */

  const STANDARDS      = ['IEC 60270', 'IEEE C57.12.90'];
  const TEST_CIRCUITS  = ['Direct', 'Balanced', 'Bridge'];

  const PD_LIMIT_UM    = 100;   // pC per IEC 60076-3
  const PD_LIMIT_15UM  = 500;   // pC per IEC 60076-3

  /* ── Data helpers ────────────────────────────────────────────────────── */

  function _allTests() {
    return DB.all('pdTests').sort((a, b) =>
      (b.testDate || '').localeCompare(a.testDate || ''));
  }

  function _nextCode() {
    const all  = DB.all('pdTests');
    const nums = all
      .map(r => parseInt((r.testCode || '').replace('PDT-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'PDT-' + String(next).padStart(3, '0');
  }

  const STD_UM_KV = [3.6, 7.2, 12, 17.5, 24, 36, 52, 72.5, 123, 145, 170, 245, 300, 362, 420, 550, 800];

  function _umKv(tf) {
    if (!tf) return 0;
    if (tf.umKv) return tf.umKv;
    const kv = tf.kvPrimary || tf.voltageRating_kV || tf.hvVoltage_kV || 0;
    if (!kv) return 0;
    return STD_UM_KV.find(u => u >= kv) || kv;
  }

  function _today() {
    return new Date().toISOString().slice(0, 10);
  }

  function _userName(userId) {
    if (!userId) return '—';
    const u = DB.all('users').find(u => u.id === userId);
    return u ? u.fullName : '—';
  }

  function _transformerName(tid) {
    const t = DB.find('transformers', tid);
    return t ? t.tagNumber : '—';
  }

  function _workOrderCode(woid) {
    if (!woid) return '—';
    const wo = DB.find('workOrders', woid);
    return wo ? wo.workOrderCode || wo.code || wo.id : woid;
  }

  /* ── Badge helpers ───────────────────────────────────────────────────── */

  function _resultBadge(result) {
    if (result === 'PASS') return '<span class="badge badge-green">PASS</span>';
    if (result === 'FAIL') return '<span class="badge badge-red">FAIL</span>';
    return `<span class="badge badge-gray">${result || '—'}</span>`;
  }

  function _autoResult(pdUm, pd15Um) {
    if (pdUm == null && pd15Um == null) return null;
    const umOk  = (pdUm == null) ? true : pdUm  <= PD_LIMIT_UM;
    const um15Ok = (pd15Um == null) ? true : pd15Um <= PD_LIMIT_15UM;
    return (umOk && um15Ok) ? 'PASS' : 'FAIL';
  }

  /* ── Stats helpers ───────────────────────────────────────────────────── */

  function _thisMonthCount(tests) {
    const now = new Date();
    const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return tests.filter(t => (t.testDate || '').startsWith(prefix)).length;
  }

  /* ── List view ───────────────────────────────────────────────────────── */

  function _renderList(filterTid, filterResult) {
    setBreadcrumb([{ label: 'Tests' }, { label: 'Partial Discharge' }]);

    let tests       = _allTests();
    const transformers = DB.all('transformers').sort((a, b) => (a.tagNumber || '').localeCompare(b.tagNumber || ''));
    const canRecord = Auth.canDo('addTestRecord') || Auth.can(['SERVICE_MANAGER']);
    const canDelete = Auth.can(['ADMIN', 'SERVICE_MANAGER']);

    if (filterTid)    tests = tests.filter(t => t.transformerId === filterTid);
    if (filterResult)  tests = tests.filter(t => t.result === filterResult);

    const total   = tests.length;
    const pass    = tests.filter(t => t.result === 'PASS').length;
    const fail    = tests.filter(t => t.result === 'FAIL').length;
    const month   = _thisMonthCount(tests);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Partial Discharge Tests</div>
          <div class="page-sub">IEC 60270 / IEC 60076-3</div>
        </div>
        <div class="page-actions">
          ${canRecord ? `<button class="btn btn-primary" data-csp-onclick="ViewPDTest.openAddModal()">+ New PD Test</button>` : ''}
        </div>
      </div>

      <!-- KPI bar -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:1rem;margin-bottom:1.5rem">
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-primary)">${total}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">Total Tests</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-success)">${pass}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">Pass</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-danger)">${fail}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">Fail</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-primary)">${month}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">This Month</div>
        </div>
      </div>

      <!-- Filter bar -->
      <div class="filter-bar" style="margin-bottom:1.25rem">
        <select id="pdt-filter-tf" data-csp-onchange="ViewPDTest.applyFilters()">
          <option value="">All Transformers</option>
          ${transformers.map(t =>
            `<option value="${t.id}" ${filterTid === t.id ? 'selected' : ''}>${t.tagNumber}</option>`
          ).join('')}
        </select>
        <select id="pdt-filter-result" data-csp-onchange="ViewPDTest.applyFilters()">
          <option value="">All Results</option>
          <option value="PASS" ${filterResult === 'PASS' ? 'selected' : ''}>PASS</option>
          <option value="FAIL" ${filterResult === 'FAIL' ? 'selected' : ''}>FAIL</option>
        </select>
      </div>

      <!-- Table -->
      <div class="card" style="padding:0;overflow-x:auto">
        ${tests.length === 0
          ? `<div class="card-body">
               <div class="empty-state">
                 <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-muted)" stroke-width="1.5">
                   <path d="M9 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V9"/>
                   <polyline points="9 3 9 9 15 9"/>
                   <line x1="12" y1="12" x2="12" y2="18"/>
                   <line x1="9" y1="15" x2="15" y2="15"/>
                 </svg>
                 <p>No partial discharge tests recorded yet.</p>
                 ${canRecord ? `<button class="btn btn-primary" style="margin-top:.75rem" data-csp-onclick="ViewPDTest.openAddModal()">+ New PD Test</button>` : ''}
               </div>
             </div>`
          : `<div style="overflow-x:auto">
               <table class="table table-zebra">
                 <thead>
                   <tr>
                     <th>Test Date</th>
                     <th>Transformer Tag</th>
                     <th>Work Order</th>
                     <th>Test Voltage<br><small style="font-weight:400">kV</small></th>
                     <th>PDIV<br><small style="font-weight:400">kV</small></th>
                     <th>PD @ Um/√3<br><small style="font-weight:400">pC</small></th>
                     <th>PD @ 1.5×Um<br><small style="font-weight:400">pC</small></th>
                     <th>Result</th>
                     <th>Conducted By</th>
                     <th>Actions</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${tests.map(t => {
                     const tf = DB.find('transformers', t.transformerId);
                     return `<tr style="cursor:pointer" data-csp-onclick="Router.navigate('/pdtest/${t.id}')">
                       <td style="white-space:nowrap;font-size:.85rem">${fmtDate(t.testDate)}</td>
                       <td class="font-medium">${tf ? tf.tagNumber : '—'}</td>
                       <td style="font-size:.85rem">${_workOrderCode(t.workOrderId)}</td>
                       <td style="text-align:right">${t.testVoltageUm_kV != null ? t.testVoltageUm_kV : '—'}</td>
                       <td style="text-align:right">${t.pdiv_kV != null ? t.pdiv_kV : '—'}</td>
                       <td style="text-align:right;font-weight:600;color:${t.pdAtUm_pC > PD_LIMIT_UM ? 'var(--color-danger)' : 'inherit'}">
                         ${t.pdAtUm_pC != null ? t.pdAtUm_pC : '—'}
                       </td>
                       <td style="text-align:right;color:${t.pdAt15Um_pC > PD_LIMIT_15UM ? 'var(--color-danger)' : 'inherit'}">
                         ${t.pdAt15Um_pC != null ? t.pdAt15Um_pC : '—'}
                       </td>
                       <td>${_resultBadge(t.result)}</td>
                       <td style="font-size:.85rem">${_userName(t.conductedById)}</td>
                       <td data-csp-onclick="event.stopPropagation()">
                         <div style="display:flex;gap:.3rem">
                           <button class="btn btn-sm btn-secondary" data-csp-onclick="Router.navigate('/pdtest/${t.id}')">View</button>
                           ${canDelete ? `<button class="btn btn-sm btn-danger" data-csp-onclick="ViewPDTest.confirmDelete('${t.id}')">Delete</button>` : ''}
                         </div>
                       </td>
                     </tr>`;
                   }).join('')}
                 </tbody>
               </table>
             </div>`}
      </div>
    `);
  }

  /* ── Detail view ─────────────────────────────────────────────────────── */

  function _renderDetail(id) {
    const t = DB.find('pdTests', id);
    if (!t) {
      toast('PD Test record not found', 'error');
      if (location.hash.replace(/^#/, '') === '/pdtest') { _renderList(null, null); } else { Router.navigate('/pdtest'); }
      return;
    }

    const tf  = DB.find('transformers', t.transformerId);
    const kvPrimary = tf ? (tf.kvPrimary || tf.voltageRating_kV || tf.hvVoltage_kV || 0) : 0;

    setBreadcrumb([
      { label: 'Tests', href: '/pdtest' },
      { label: 'Partial Discharge', href: '/pdtest' },
      { label: t.testCode || id },
    ]);

    const canDelete = Auth.can(['ADMIN', 'SERVICE_MANAGER']);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">${t.testCode || 'PD Test'}</div>
          <div class="page-sub">${tf ? tf.tagNumber : '—'} · ${fmtDate(t.testDate)}</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" data-csp-onclick="Router.navigate('/pdtest')">← Back to List</button>
          ${canDelete ? `<button class="btn btn-danger btn-sm" data-csp-onclick="ViewPDTest.confirmDelete('${t.id}')">Delete</button>` : ''}
        </div>
      </div>

      <!-- IEC 60270 info banner -->
      <div class="info-banner" style="margin-bottom:1.25rem">
        <strong>IEC 60270 Limits:</strong>
        PD level at Um/√3 ≤ <strong>${PD_LIMIT_UM} pC</strong> &nbsp;|&nbsp;
        PD level at 1.5×Um/√3 ≤ <strong>${PD_LIMIT_15UM} pC</strong> &nbsp;|&nbsp;
        Standard: IEC 60076-3 clause 10
      </div>

      <!-- Spec grid -->
      <div class="card" style="margin-bottom:1.25rem">
        <div class="card-header">
          <h3>Test Summary</h3>
          <span>${_resultBadge(t.result)}</span>
        </div>
        <div class="card-body">
          <div class="spec-grid">
            <span class="spec-label">Transformer</span>
            <span class="spec-value">${tf ? tf.tagNumber + (tf.serialNumber ? ' — ' + tf.serialNumber : '') : '—'}</span>
            <span class="spec-label">Work Order</span>
            <span class="spec-value">${_workOrderCode(t.workOrderId)}</span>
            <span class="spec-label">Test Date</span>
            <span class="spec-value">${fmtDate(t.testDate)}</span>
            <span class="spec-label">Standard</span>
            <span class="spec-value">${t.standard || '—'}</span>
            <span class="spec-label">Instrument</span>
            <span class="spec-value">${t.instrument || '—'}</span>
            <span class="spec-label">Test Circuit</span>
            <span class="spec-value">${t.testCircuit || '—'}</span>
            <span class="spec-label">Conducted By</span>
            <span class="spec-value">${_userName(t.conductedById)}</span>
            <span class="spec-label">Oil Temp at Test</span>
            <span class="spec-value">${t.oilTemp_C != null ? t.oilTemp_C + ' °C' : '—'}</span>
          </div>
        </div>
      </div>

      <!-- Tab bar -->
      <div class="card" style="padding:0;overflow:hidden">
        <div style="display:flex;border-bottom:1px solid var(--gray-200)">
          ${['data','points','limits','obs'].map((tab, i) => {
            const labels = { data: 'Test Data', points: 'Measurement Points', limits: 'Standard Limits', obs: 'Observations' };
            return `<button id="pdt-tab-${tab}"
              class="btn btn-ghost"
              style="border-radius:0;border-bottom:2px solid ${i === 0 ? 'var(--brand-600)' : 'transparent'};
                font-weight:${i === 0 ? '600' : '400'};color:${i === 0 ? 'var(--brand-600)' : 'var(--gray-500)'};
                padding:.75rem 1.25rem;font-size:.9rem"
              data-csp-onclick="ViewPDTest._switchTab('${id}','${tab}')">
              ${labels[tab]}
            </button>`;
          }).join('')}
        </div>
        <div id="pdt-tab-body" style="padding:0">
          ${_tabData(t)}
        </div>
      </div>
    `);
  }

  function _switchTab(id, tab) {
    ['data','points','limits','obs'].forEach(t => {
      const btn = document.getElementById(`pdt-tab-${t}`);
      if (!btn) return;
      if (t === tab) {
        btn.style.borderBottomColor = 'var(--brand-600)';
        btn.style.fontWeight = '600';
        btn.style.color = 'var(--brand-600)';
      } else {
        btn.style.borderBottomColor = 'transparent';
        btn.style.fontWeight = '400';
        btn.style.color = 'var(--gray-500)';
      }
    });
    const body = document.getElementById('pdt-tab-body');
    if (!body) return;
    const t = DB.find('pdTests', id);
    if (!t) return;
    if (tab === 'data')   body.innerHTML = _tabData(t);
    if (tab === 'points') body.innerHTML = _tabPoints(t);
    if (tab === 'limits') body.innerHTML = _tabLimits(t);
    if (tab === 'obs')    body.innerHTML = _tabObs(t);
  }

  function _tabData(t) {
    const umOk  = t.pdAtUm_pC  != null ? t.pdAtUm_pC  <= PD_LIMIT_UM  : null;
    const um5Ok = t.pdAt15Um_pC != null ? t.pdAt15Um_pC <= PD_LIMIT_15UM : null;
    return `
      <div style="padding:1.25rem;overflow-x:auto">
        <table class="table" style="max-width:640px">
          <tbody>
            <tr><td class="spec-label">Background Noise Level</td>
                <td>${t.backgroundNoise_pC != null ? t.backgroundNoise_pC + ' pC' : '—'}</td></tr>
            <tr><td class="spec-label">Test Voltage Um/√3</td>
                <td>${t.testVoltageUm_kV != null ? t.testVoltageUm_kV + ' kV' : '—'}</td></tr>
            <tr>
              <td class="spec-label">PD Level at Um/√3</td>
              <td style="color:${umOk === false ? 'var(--color-danger)' : umOk === true ? 'var(--color-success)' : 'inherit'}">
                ${t.pdAtUm_pC != null ? t.pdAtUm_pC + ' pC' : '—'}
                ${umOk === false ? ' <span class="badge badge-red">EXCEEDS LIMIT</span>' : ''}
                ${umOk === true  ? ' <span class="badge badge-green">OK</span>' : ''}
              </td>
            </tr>
            <tr><td class="spec-label">Test Voltage 1.5×Um/√3</td>
                <td>${t.testVoltage15Um_kV != null ? t.testVoltage15Um_kV + ' kV' : '—'}</td></tr>
            <tr>
              <td class="spec-label">PD Level at 1.5×Um/√3</td>
              <td style="color:${um5Ok === false ? 'var(--color-danger)' : um5Ok === true ? 'var(--color-success)' : 'inherit'}">
                ${t.pdAt15Um_pC != null ? t.pdAt15Um_pC + ' pC' : '—'}
                ${um5Ok === false ? ' <span class="badge badge-red">EXCEEDS LIMIT</span>' : ''}
                ${um5Ok === true  ? ' <span class="badge badge-green">OK</span>' : ''}
              </td>
            </tr>
            <tr><td class="spec-label">PDIV (PD Inception Voltage)</td>
                <td>${t.pdiv_kV != null ? t.pdiv_kV + ' kV' : '—'}</td></tr>
            <tr><td class="spec-label">PDEV (PD Extinction Voltage)</td>
                <td>${t.pdev_kV != null ? t.pdev_kV + ' kV' : '—'}</td></tr>
            <tr><td class="spec-label">Oil Temperature at Test</td>
                <td>${t.oilTemp_C != null ? t.oilTemp_C + ' °C' : '—'}</td></tr>
            <tr><td class="spec-label">Overall Result</td>
                <td>${_resultBadge(t.result)}</td></tr>
          </tbody>
        </table>
      </div>`;
  }

  function _tabPoints(t) {
    const pts = Array.isArray(t.measurementPoints) ? t.measurementPoints : [];
    if (pts.length === 0) {
      return `<div style="padding:1.5rem"><div class="empty-state"><p>No measurement points recorded for this test.</p></div></div>`;
    }
    return `
      <div style="padding:1.25rem;overflow-x:auto">
        <table class="table table-zebra">
          <thead>
            <tr>
              <th>#</th>
              <th>Voltage (kV)</th>
              <th>PD Level (pC)</th>
              <th>Phase</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            ${pts.map((p, i) => `
              <tr>
                <td>${i + 1}</td>
                <td>${p.voltage_kV != null ? p.voltage_kV : '—'}</td>
                <td style="font-weight:600">${p.pd_pC != null ? p.pd_pC : '—'}</td>
                <td>${p.phase || '—'}</td>
                <td style="font-size:.85rem">${esc(p.notes || '—')}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function _tabLimits(t) {
    const tf  = t.transformerId ? DB.find('transformers', t.transformerId) : null;
    const kvP = _umKv(tf);
    return `
      <div style="padding:1.25rem">
        <h4 class="section-heading">IEC 60076-3 Partial Discharge Limits by Voltage Class</h4>
        <div style="overflow-x:auto;margin-bottom:1.25rem">
          <table class="table">
            <thead>
              <tr>
                <th>Highest Voltage Um (kV)</th>
                <th>Test Voltage</th>
                <th>PD Limit (pC)</th>
                <th>Applicability</th>
              </tr>
            </thead>
            <tbody>
              <tr style="${kvP < 72.5 ? 'background:rgba(99,102,241,.07)' : ''}">
                <td>&lt; 72.5 kV</td>
                <td>—</td>
                <td>—</td>
                <td><span class="badge badge-gray">Routine test not required</span></td>
              </tr>
              <tr style="${kvP >= 72.5 && kvP <= 170 ? 'background:rgba(99,102,241,.07)' : ''}">
                <td>72.5 – 170 kV</td>
                <td>Um/√3</td>
                <td>≤ 100 pC</td>
                <td><span class="badge badge-blue">Required</span></td>
              </tr>
              <tr style="${kvP > 170 ? 'background:rgba(99,102,241,.07)' : ''}">
                <td>&gt; 170 kV</td>
                <td>Um/√3 and 1.5×Um/√3</td>
                <td>≤ 100 pC at Um/√3<br>≤ 500 pC at 1.5×Um/√3</td>
                <td><span class="badge badge-blue">Required (two levels)</span></td>
              </tr>
            </tbody>
          </table>
        </div>
        ${tf ? `<div class="info-banner">
          <strong>This Transformer (${tf.tagNumber}):</strong>
          Um = ${kvP || '?'} kV —
          ${kvP < 72.5
            ? 'Routine PD test not required per IEC 60076-3.'
            : kvP <= 170
              ? 'Test required at Um/√3. PD limit: ≤ 100 pC.'
              : 'Test required at Um/√3 (≤100 pC) and 1.5×Um/√3 (≤500 pC).'}
        </div>` : ''}
      </div>`;
  }

  function _tabObs(t) {
    return `
      <div style="padding:1.25rem">
        <h4 class="section-heading">Observations and Findings</h4>
        ${t.observations
          ? `<div style="background:var(--gray-50);border:1px solid var(--gray-200);border-radius:8px;padding:1rem;white-space:pre-wrap;font-size:.9rem;line-height:1.6">
               ${esc(t.observations)}
             </div>`
          : `<div class="empty-state"><p>No observations recorded for this test.</p></div>`}
      </div>`;
  }

  /* ── New PD Test modal ───────────────────────────────────────────────── */

  function openAddModal() {
    if (!(Auth.canDo('addTestRecord') || Auth.can(['SERVICE_MANAGER']))) { toast('Permission denied', 'error'); return; }

    const transformers = DB.all('transformers').sort((a, b) => (a.tagNumber || '').localeCompare(b.tagNumber || ''));
    const users        = DB.all('users').sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''));
    const cu           = Auth.currentUser();
    const firstTf      = transformers[0];
    const firstKvP     = _umKv(firstTf);
    const umSqrt3      = firstKvP ? (firstKvP / Math.sqrt(3)).toFixed(2) : '';
    const um15Sqrt3    = firstKvP ? (1.5 * firstKvP / Math.sqrt(3)).toFixed(2) : '';

    Modal.open('New Partial Discharge Test', `
      <form id="pdt-add-form" data-csp-onsubmit="ViewPDTest.createTest(event)">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">

          <div class="form-group" style="grid-column:1/-1">
            <label for="pdt-tf-sel">Transformer *</label>
            <select name="transformerId" id="pdt-tf-sel" required
              data-csp-onchange="ViewPDTest._onTfChange(this.value)">
              ${transformers.map(t =>
                `<option value="${t.id}">${t.tagNumber}${t.serialNumber ? ' — ' + t.serialNumber : ''}</option>`
              ).join('')}
            </select>
          </div>

          <div class="form-group" style="grid-column:1/-1">
            <label for="pdt-wo-sel">Work Order</label>
            <select name="workOrderId" id="pdt-wo-sel">
              <option value="">— Select Work Order —</option>
              ${firstTf ? (DB.filter('workOrders', w => w.transformerId === firstTf.id) || []).map(wo =>
                `<option value="${wo.id}">${wo.workOrderCode || wo.id}</option>`
              ).join('') : ''}
            </select>
          </div>

          <div class="form-group">
            <label for="pdtest-testDate-1">Test Date *</label>
            <input name="testDate" type="date" required value="${_today()}" id="pdtest-testDate-1">
          </div>

          <div class="form-group">
            <label for="pdtest-standard-2">Test Standard *</label>
            <select name="standard" required id="pdtest-standard-2">
              ${STANDARDS.map(s => `<option value="${s}">${s}</option>`).join('')}
            </select>
          </div>

          <div class="form-group" style="grid-column:1/-1">
            <label for="pdtest-instrument-3">Instrument / Make-Model</label>
            <input name="instrument" type="text" placeholder="e.g. HAEFELY MIAS 500" id="pdtest-instrument-3">
          </div>

          <div class="form-group">
            <label for="pdtest-testCircuit-4">Test Circuit</label>
            <select name="testCircuit" id="pdtest-testCircuit-4">
              ${TEST_CIRCUITS.map(c => `<option value="${c}">${c}</option>`).join('')}
            </select>
          </div>

          <div class="form-group">
            <label for="pdtest-backgroundNoise_pC-5">Background Noise Level (pC)</label>
            <input name="backgroundNoise_pC" type="number" min="0" step="0.1" placeholder="e.g. 5" id="pdtest-backgroundNoise_pC-5">
          </div>

          <div class="form-group">
            <label for="pdt-umv">Test Voltage Um/√3 (kV)</label>
            <input name="testVoltageUm_kV" id="pdt-umv" type="number" step="0.01"
              value="${umSqrt3}" placeholder="Auto-calculated">
          </div>

          <div class="form-group">
            <label for="pdtest-pdAtUm_pC-6">PD Level at Um/√3 (pC) — limit ≤ ${PD_LIMIT_UM} pC</label>
            <input name="pdAtUm_pC" type="number" min="0" step="0.1" placeholder="e.g. 50"
              data-csp-oninput="ViewPDTest._evalResult()" id="pdtest-pdAtUm_pC-6">
          </div>

          <div class="form-group">
            <label for="pdt-15umv">Test Voltage 1.5×Um/√3 (kV)</label>
            <input name="testVoltage15Um_kV" id="pdt-15umv" type="number" step="0.01"
              value="${um15Sqrt3}" placeholder="Auto-calculated">
          </div>

          <div class="form-group">
            <label for="pdtest-pdAt15Um_pC-7">PD Level at 1.5×Um/√3 (pC) — limit ≤ ${PD_LIMIT_15UM} pC</label>
            <input name="pdAt15Um_pC" type="number" min="0" step="0.1" placeholder="e.g. 200"
              data-csp-oninput="ViewPDTest._evalResult()" id="pdtest-pdAt15Um_pC-7">
          </div>

          <div class="form-group">
            <label for="pdtest-pdiv_kV-8">PDIV kV (PD Inception Voltage)</label>
            <input name="pdiv_kV" type="number" step="0.01" placeholder="e.g. 85" id="pdtest-pdiv_kV-8">
          </div>

          <div class="form-group">
            <label for="pdtest-pdev_kV-9">PDEV kV (PD Extinction Voltage)</label>
            <input name="pdev_kV" type="number" step="0.01" placeholder="e.g. 78" id="pdtest-pdev_kV-9">
          </div>

          <div class="form-group">
            <label for="pdtest-oilTemp_C-10">Oil Temperature at Test (°C)</label>
            <input name="oilTemp_C" type="number" step="0.1" placeholder="e.g. 25" id="pdtest-oilTemp_C-10">
          </div>

          <div class="form-group">
            <label for="pdtest-conductedById-11">Conducted By</label>
            <select name="conductedById" id="pdtest-conductedById-11">
              <option value="${cu.id}" selected>${cu.fullName}</option>
              ${users.filter(u => u.id !== cu.id).map(u =>
                `<option value="${u.id}">${u.fullName}</option>`
              ).join('')}
            </select>
          </div>

          <!-- Auto result indicator -->
          <div id="pdt-result-preview" style="grid-column:1/-1;padding:.75rem 1rem;border-radius:8px;
            background:var(--gray-50);border:1px solid var(--gray-200);display:flex;align-items:center;gap:.75rem">
            <span style="font-size:.85rem;color:var(--color-text-muted)">Provisional result will show after entering PD levels above.</span>
          </div>

          <div class="form-group" style="grid-column:1/-1">
            <label for="pdtest-observations-12">Observations</label>
            <textarea name="observations" rows="3" placeholder="Test conditions, findings, anomalies…" id="pdtest-observations-12"></textarea>
          </div>

        </div>
        <div style="display:flex;justify-content:flex-end;gap:.75rem;margin-top:1.25rem">
          <button type="button" class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save PD Test</button>
        </div>
      </form>
    `);
  }

  function _onTfChange(tid) {
    const tf    = DB.find('transformers', tid);
    const kvP   = _umKv(tf);
    const umV  = document.getElementById('pdt-umv');
    const um15V = document.getElementById('pdt-15umv');
    if (umV  && kvP) umV.value  = (kvP / Math.sqrt(3)).toFixed(2);
    if (um15V && kvP) um15V.value = (1.5 * kvP / Math.sqrt(3)).toFixed(2);

    const woSel = document.getElementById('pdt-wo-sel');
    if (woSel) {
      const wos = DB.filter('workOrders', w => w.transformerId === tid) || [];
      woSel.innerHTML = `<option value="">— Select Work Order —</option>` +
        wos.map(wo => `<option value="${wo.id}">${wo.workOrderCode || wo.id}</option>`).join('');
    }
    _evalResult();
  }

  function _evalResult() {
    const form   = document.getElementById('pdt-add-form');
    const prev   = document.getElementById('pdt-result-preview');
    if (!form || !prev) return;
    const pdUm  = parseFloat(form.querySelector('[name=pdAtUm_pC]')?.value);
    const pd15  = parseFloat(form.querySelector('[name=pdAt15Um_pC]')?.value);
    const result = _autoResult(isNaN(pdUm) ? null : pdUm, isNaN(pd15) ? null : pd15);
    if (!result) {
      prev.innerHTML = `<span style="font-size:.85rem;color:var(--color-text-muted)">Provisional result will show after entering PD levels above.</span>`;
      return;
    }
    const color  = result === 'PASS' ? 'var(--color-success)' : 'var(--color-danger)';
    const detail = result === 'FAIL'
      ? ((!isNaN(pdUm) && pdUm > PD_LIMIT_UM)
          ? `PD at Um/√3 (${pdUm} pC) exceeds limit of ${PD_LIMIT_UM} pC.`
          : `PD at 1.5×Um/√3 (${pd15} pC) exceeds limit of ${PD_LIMIT_15UM} pC.`)
      : 'All measured PD levels within IEC 60076-3 limits.';
    prev.innerHTML = `
      <span style="font-weight:700;color:${color};font-size:1rem">${result}</span>
      <span style="font-size:.85rem;color:var(--color-text-muted)">${detail}</span>`;
  }

  function createTest(event) {
    event.preventDefault();
    if (!(Auth.canDo('addTestRecord') || Auth.can(['SERVICE_MANAGER']))) { toast('Permission denied', 'error'); return; }
    const form = event.target;
    const fd   = new FormData(form);
    const get  = k => fd.get(k);
    const u    = Auth.currentUser();
    const num  = k => { const v = parseFloat(get(k)); return isNaN(v) ? null : v; };

    const pdUm  = parseFloat(get('pdAtUm_pC'));
    const pd15  = parseFloat(get('pdAt15Um_pC'));
    const result = _autoResult(isNaN(pdUm) ? null : pdUm, isNaN(pd15) ? null : pd15);
    if (!result) { toast('Enter at least one PD level to record a result', 'error'); return; }

    const rec = {
      testCode:           _nextCode(),
      transformerId:      get('transformerId'),
      workOrderId:        get('workOrderId') || null,
      testDate:           get('testDate'),
      standard:           get('standard'),
      instrument:         get('instrument') || null,
      testCircuit:        get('testCircuit') || null,
      backgroundNoise_pC: num('backgroundNoise_pC'),
      testVoltageUm_kV:   num('testVoltageUm_kV'),
      pdAtUm_pC:          isNaN(pdUm)  ? null : pdUm,
      testVoltage15Um_kV: num('testVoltage15Um_kV'),
      pdAt15Um_pC:        isNaN(pd15)  ? null : pd15,
      pdiv_kV:            num('pdiv_kV'),
      pdev_kV:            num('pdev_kV'),
      oilTemp_C:          num('oilTemp_C'),
      result,
      observations:       get('observations') || null,
      conductedById:      get('conductedById') || u.id,
      measurementPoints:  [],
      createdAt:          new Date().toISOString(),
      updatedAt:          new Date().toISOString(),
    };

    const saved = DB.insert('pdTests', rec);
    DB.audit(u.id, 'PDTest', saved.id, 'CREATE', null, saved);
    Modal.close();
    toast(`PD Test ${saved.testCode} saved — Result: ${result}`, result === 'PASS' ? 'success' : 'error');
    render();
  }

  function confirmDelete(id) {
    if (!Auth.can(['ADMIN', 'SERVICE_MANAGER'])) { toast('Permission denied', 'error'); return; }
    const t = DB.find('pdTests', id);
    if (!t) return;
    Modal.open('Confirm Delete', `
      <p>Delete PD Test <strong>${t.testCode}</strong> (${fmtDate(t.testDate)})? This cannot be undone.</p>
      <div style="display:flex;justify-content:flex-end;gap:.75rem;margin-top:1.25rem">
        <button class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger" data-csp-onclick="ViewPDTest._doDelete('${id}')">Delete</button>
      </div>
    `);
  }

  function _doDelete(id) {
    if (!Auth.can(['ADMIN', 'SERVICE_MANAGER'])) { toast('Permission denied', 'error'); return; }
    const t = DB.find('pdTests', id);
    if (!t) return;
    const u = Auth.currentUser();
    DB.delete('pdTests', id);
    DB.audit(u.id, 'PDTest', id, 'DELETE', t, null);
    Modal.close();
    toast('PD Test deleted', 'success');
    if (location.hash.replace(/^#/, '') === '/pdtest') { render(); } else { Router.navigate('/pdtest'); }
  }

  /* ── Filter handler ──────────────────────────────────────────────────── */

  function applyFilters() {
    const tid    = document.getElementById('pdt-filter-tf')?.value     || '';
    const result = document.getElementById('pdt-filter-result')?.value || '';
    _renderList(tid || null, result || null);
  }

  /* ── Render entry point ──────────────────────────────────────────────── */

  function render(params) {
    if (params && params.id) {
      _renderDetail(params.id);
    } else {
      _renderList(null, null);
    }
  }

  return {
    render,
    openAddModal,
    createTest,
    confirmDelete,
    _doDelete,
    applyFilters,
    _switchTab,
    _onTfChange,
    _evalResult,
  };
})();

Router.register('/pdtest',     ()  => ViewPDTest.render());
Router.register('/pdtest/:id', p   => ViewPDTest.render(p));
