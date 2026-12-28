/**
 * views/cabletests.js — HV Cable Test Records
 *
 * Records high-voltage cable dielectric tests per transformer.
 * Supports HIPOT_AC, HIPOT_DC, PARTIAL_DISCHARGE, INSULATION_RESISTANCE,
 * TAN_DELTA, CAPACITANCE and SHEATH_TEST test types with conditional field
 * visibility, colour-coded results and printable test certificates.
 *
 * Table: cableTests
 */

const ViewCableTests = (() => {

  /* ── Constants ───────────────────────────────────────────────────────── */

  const TEST_TYPES = [
    'HIPOT_AC', 'HIPOT_DC', 'PARTIAL_DISCHARGE',
    'INSULATION_RESISTANCE', 'TAN_DELTA', 'CAPACITANCE', 'SHEATH_TEST',
  ];

  const TYPE_LABELS = {
    HIPOT_AC:              'HIPOT AC',
    HIPOT_DC:              'HIPOT DC',
    PARTIAL_DISCHARGE:     'Partial Discharge',
    INSULATION_RESISTANCE: 'Insulation Resistance',
    TAN_DELTA:             'Tan Delta',
    CAPACITANCE:           'Capacitance',
    SHEATH_TEST:           'Sheath Test',
  };

  const THRESHOLD_HINTS = {
    HIPOT_AC:              'No breakdown, no flashover. Leakage current stable throughout test duration.',
    HIPOT_DC:              'No breakdown. Leakage current must not increase after initial charging.',
    PARTIAL_DISCHARGE:     'PD level < 300 pC (IEC 60270). Record inception & extinction voltages.',
    INSULATION_RESISTANCE: 'IR ≥ 1 GΩ minimum. PI (10 min / 1 min) ≥ 2.0 indicates healthy insulation.',
    TAN_DELTA:             'tan δ < 0.5 % for new equipment, < 1.5 % for in-service (IEC 60450).',
    CAPACITANCE:           'Compare against factory reference ± 5 % tolerance.',
    SHEATH_TEST:           'No current leakage through outer sheath. Sheath IR ≥ 100 MΩ.',
  };

  /* ── Data helpers ────────────────────────────────────────────────────── */

  function _allTests() {
    return DB.all('cableTests').sort((a, b) =>
      (b.testDate || '').localeCompare(a.testDate || ''));
  }

  function _byTransformer(tid) {
    return _allTests().filter(t => t.transformerId === tid);
  }

  function _nextCode() {
    const all  = DB.all('cableTests');
    const nums = all
      .map(r => parseInt((r.testCode || '').replace('CBT-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'CBT-' + String(next).padStart(3, '0');
  }

  function _resultBadge(result) {
    const map = {
      PASS:     '<span class="badge badge-success">PASS</span>',
      FAIL:     '<span class="badge badge-danger">FAIL</span>',
      MARGINAL: '<span class="badge badge-warning">MARGINAL</span>',
    };
    return map[result] || `<span class="badge badge-outline">${result || '—'}</span>`;
  }

  function _rowStyle(result) {
    if (result === 'FAIL')     return 'background:rgba(239,68,68,.07);';
    if (result === 'MARGINAL') return 'background:rgba(245,158,11,.07);';
    if (result === 'PASS')     return 'background:rgba(34,197,94,.05);';
    return '';
  }

  /* ── Render entry point ──────────────────────────────────────────────── */

  function render(transformerId) {
    if (transformerId) { _renderForTransformer(transformerId); return; }
    _renderPicker();
  }

  /* ── Picker: transformer table ───────────────────────────────────────── */

  function _renderPicker() {
    setBreadcrumb([
      { label: 'Transformers', href: '/transformers' },
      { label: 'Cable Tests' },
    ]);

    const transformers = Transformers.all();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">HV Cable Test Records</div>
          <div class="page-sub">HIPOT, Partial Discharge, Insulation Resistance, Tan Delta and Sheath Tests</div>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>Tag</th><th>Serial No.</th><th>kV Class</th><th>MVA</th>
            <th>Total Tests</th><th>FAIL Count</th><th>Last Test</th><th>Actions</th>
          </tr></thead>
          <tbody>
            ${transformers.length === 0
              ? `<tr><td colspan="8"><div class="empty-state"><p>No transformers found</p></div></td></tr>`
              : transformers.map(tr => {
                  const tests   = _byTransformer(tr.id);
                  const fails   = tests.filter(t => t.result === 'FAIL').length;
                  const lastT   = tests[0] || null;
                  return `<tr>
                    <td class="font-medium" style="cursor:pointer;color:var(--color-primary)"
                        data-csp-onclick="ViewCableTests.render('${tr.id}')">${tr.tagNumber}</td>
                    <td class="text-sm">${tr.serialNumber}</td>
                    <td>${tr.kvPrimary != null ? tr.kvPrimary + ' kV' : '—'}</td>
                    <td>${tr.mvaRating} MVA</td>
                    <td style="text-align:center">
                      ${tests.length > 0
                        ? `<span class="font-medium">${tests.length}</span>`
                        : `<span style="color:var(--color-text-muted)">0</span>`}
                    </td>
                    <td style="text-align:center">
                      ${fails > 0
                        ? `<span class="badge badge-danger">${fails} FAIL</span>`
                        : `<span style="color:var(--color-text-muted)">—</span>`}
                    </td>
                    <td class="text-sm">${lastT ? fmtDate(lastT.testDate) : '<span style="color:var(--color-text-muted)">None</span>'}</td>
                    <td>
                      <div class="table-action-cell">
                        <button class="btn btn-secondary btn-sm" data-csp-onclick="ViewCableTests.render('${tr.id}')">${iconEye()} View</button>
                        <button class="btn btn-primary btn-sm" data-csp-onclick="ViewCableTests.openAddModal('${tr.id}')">${iconPlus()} Add Test</button>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  /* ── Per-transformer view ────────────────────────────────────────────── */

  function _renderForTransformer(transformerId) {
    const tr = Transformers.find(transformerId);
    if (!tr) { toast('Transformer not found', 'danger'); return; }

    const proj    = Projects.find ? Projects.find(tr.projectId) : null;
    const tests   = _byTransformer(transformerId);
    const total   = tests.length;
    const pass    = tests.filter(t => t.result === 'PASS').length;
    const fail    = tests.filter(t => t.result === 'FAIL').length;
    const marg    = tests.filter(t => t.result === 'MARGINAL').length;
    const isAdmin = Auth.can(['ADMIN']);

    setBreadcrumb([
      { label: 'Transformers', href: '/transformers' },
      { label: tr.tagNumber, href: `/projects/${tr.projectId}/transformers/${tr.id}` },
      { label: 'Cable Tests' },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Cable Tests — ${tr.tagNumber}</div>
          <div class="page-sub">${tr.serialNumber} · ${tr.mvaRating} MVA · ${tr.kvPrimary ? tr.kvPrimary + ' kV' : ''}</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" data-csp-onclick="ViewCableTests.openAddModal('${tr.id}')">${iconPlus()} Add Test</button>
        </div>
      </div>

      <!-- KPI bar -->
      <div class="stats-row" style="margin-bottom:1.25rem">
        <div class="stat-card">
          <div class="stat-value">${total}</div>
          <div class="stat-label">Total Tests</div>
        </div>
        <div class="stat-card">
          <div class="stat-value" style="color:var(--color-success)">${pass}</div>
          <div class="stat-label">Pass</div>
        </div>
        <div class="stat-card">
          <div class="stat-value" style="color:var(--color-danger)">${fail}</div>
          <div class="stat-label">Fail</div>
        </div>
        <div class="stat-card">
          <div class="stat-value" style="color:#f59e0b">${marg}</div>
          <div class="stat-label">Marginal</div>
        </div>
      </div>

      <!-- Test type summary grid -->
      ${_buildTypeSummary(tests)}

      <!-- Records table -->
      <div class="card">
        <div class="card-header">
          <h3>Test Records (${total})</h3>
        </div>
        ${total === 0
          ? `<div class="card-body"><div class="empty-state"><p>No cable tests recorded yet for this transformer</p>
               <button class="btn btn-primary mt-3" data-csp-onclick="ViewCableTests.openAddModal('${tr.id}')">${iconPlus()} Add First Test</button>
             </div></div>`
          : `<div class="table-wrap"><table>
               <thead><tr>
                 <th>Code</th><th>Date</th><th>Type</th><th>Cable ID</th>
                 <th>Voltage (kV)</th><th>Key Reading</th><th>Result</th>
                 <th>Witness</th><th>Standard</th><th>Actions</th>
               </tr></thead>
               <tbody>
                 ${tests.map(t => _testRow(t, isAdmin)).join('')}
               </tbody>
             </table></div>`}
      </div>
    `);
  }

  /* ── Type summary grid ───────────────────────────────────────────────── */

  function _buildTypeSummary(tests) {
    if (tests.length === 0) return '';

    const cards = TEST_TYPES.map(type => {
      const subset = tests.filter(t => t.testType === type);
      if (subset.length === 0) return '';
      const latest = subset[0];
      return `
        <div class="stat-card" style="min-width:160px;flex:1 1 160px">
          <div style="font-size:.7rem;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:var(--color-text-muted);margin-bottom:.4rem">
            ${TYPE_LABELS[type]}
          </div>
          <div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.35rem">
            ${_resultBadge(latest.result)}
            <span style="font-size:.8rem;color:var(--color-text-muted)">${subset.length} test${subset.length > 1 ? 's' : ''}</span>
          </div>
          <div style="font-size:.78rem;color:var(--color-text-muted)">Latest: ${fmtDate(latest.testDate)}</div>
        </div>`;
    }).filter(Boolean);

    if (cards.length === 0) return '';
    return `
      <div class="card mb-4">
        <div class="card-header"><h3>Test Type Summary</h3></div>
        <div class="card-body">
          <div style="display:flex;flex-wrap:wrap;gap:1rem">${cards.join('')}</div>
        </div>
      </div>`;
  }

  /* ── Table row ───────────────────────────────────────────────────────── */

  function _testRow(t, isAdmin) {
    const witness  = t.witnessedById ? Users.find ? Users.find(t.witnessedById) : null : null;
    const keyReading = _keyReading(t);

    return `<tr style="${_rowStyle(t.result)}">
      <td class="font-mono text-sm">${t.testCode}</td>
      <td class="text-sm">${fmtDate(t.testDate)}</td>
      <td><span class="badge badge-purple">${TYPE_LABELS[t.testType] || t.testType}</span></td>
      <td class="text-sm">${t.cableId || '—'}</td>
      <td>${t.voltage_kV != null ? t.voltage_kV + ' kV' : '—'}</td>
      <td class="text-sm">${keyReading}</td>
      <td>${_resultBadge(t.result)}</td>
      <td class="text-sm">${witness ? witness.fullName : '—'}</td>
      <td class="text-sm">${t.standardRef || '—'}</td>
      <td>
        <div class="table-action-cell">
          <button class="btn btn-secondary btn-sm" data-csp-onclick="ViewCableTests.printCertificate('${t.id}')">Print</button>
          ${isAdmin ? `<button class="btn btn-danger btn-sm" data-csp-onclick="ViewCableTests.deleteTest('${t.id}','${t.transformerId}')">${iconTrash()}</button>` : ''}
        </div>
      </td>
    </tr>`;
  }

  /* ── Key reading summary per test type ──────────────────────────────── */

  function _keyReading(t) {
    switch (t.testType) {
      case 'PARTIAL_DISCHARGE':
        return t.pdLevel_pC != null ? `${t.pdLevel_pC} pC` : '—';
      case 'INSULATION_RESISTANCE':
        return t.insResistance_GOhm != null ? `${t.insResistance_GOhm} GΩ` : '—';
      case 'TAN_DELTA':
        return t.tan_delta != null ? `${t.tan_delta} %` : '—';
      case 'CAPACITANCE':
        return t.capacitance_pF != null ? `${t.capacitance_pF} pF` : '—';
      case 'HIPOT_AC':
      case 'HIPOT_DC':
        return t.current_uA != null ? `${t.current_uA} µA leakage` : '—';
      case 'SHEATH_TEST':
        return t.insResistance_GOhm != null ? `${t.insResistance_GOhm} GΩ sheath` : '—';
      default:
        return '—';
    }
  }

  /* ── Add test modal ──────────────────────────────────────────────────── */

  function openAddModal(transformerId) {
    const tr = Transformers.find(transformerId);
    if (!tr) { toast('Transformer not found', 'danger'); return; }

    const workOrders = WorkOrders.all ? WorkOrders.all().filter(wo => wo.transformerId === transformerId) : [];
    const users      = Users.all ? Users.all() : [];
    const todayVal   = new Date().toISOString().slice(0, 10);

    Modal.open('Add Cable Test', `
      <form id="cbt-add-form" data-csp-onsubmit="ViewCableTests.createTest(event,'${transformerId}')">

        <div class="form-row">
          <div class="form-group">
            <label for="cbt-type-sel">Test Type *</label>
            <select name="testType" id="cbt-type-sel" required data-csp-onchange="ViewCableTests._toggleFields(this.value)">
              ${TEST_TYPES.map(tp => `<option value="${tp}">${TYPE_LABELS[tp]}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="cabletests-testDate-1">Test Date *</label>
            <input name="testDate" type="date" required value="${todayVal}" id="cabletests-testDate-1">
          </div>
        </div>

        <!-- Threshold hint -->
        <div id="cbt-hint" style="background:rgba(59,130,246,.08);border:1px solid rgba(59,130,246,.2);border-radius:6px;padding:.6rem .85rem;font-size:.8rem;color:var(--color-text-muted);margin-bottom:.9rem">
          ${THRESHOLD_HINTS.HIPOT_AC}
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="cabletests-cableId-2">Cable ID *</label>
            <input name="cableId" placeholder="e.g. 220kV Cable Circuit-1, HV Phase R" required id="cabletests-cableId-2">
          </div>
          <div class="form-group">
            <label for="cabletests-voltage_kV-3">Test Voltage (kV)</label>
            <input name="voltage_kV" type="number" step="any" min="0" placeholder="e.g. 220" id="cabletests-voltage_kV-3">
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="cabletests-testDuration_min-4">Test Duration (min)</label>
            <input name="testDuration_min" type="number" step="any" min="0" placeholder="e.g. 60" id="cabletests-testDuration_min-4">
          </div>
          <div class="form-group">
            <label for="cabletests-temperature_C-5">Temperature (°C)</label>
            <input name="temperature_C" type="number" step="any" placeholder="e.g. 28" id="cabletests-temperature_C-5">
          </div>
          <div class="form-group">
            <label for="cabletests-humidity_pct-6">Humidity (%)</label>
            <input name="humidity_pct" type="number" step="any" min="0" max="100" placeholder="e.g. 65" id="cabletests-humidity_pct-6">
          </div>
        </div>

        <!-- HIPOT fields -->
        <div id="cbt-grp-hipot">
          <div class="form-row">
            <div class="form-group">
              <label for="cabletests-current_uA-7">Leakage Current (µA)</label>
              <input name="current_uA" type="number" step="any" min="0" placeholder="e.g. 50" id="cabletests-current_uA-7">
            </div>
          </div>
        </div>

        <!-- Partial Discharge fields -->
        <div id="cbt-grp-pd" class="hidden">
          <div style="font-size:.78rem;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:var(--color-text-muted);margin-bottom:.5rem">Partial Discharge Measurements</div>
          <div class="form-row">
            <div class="form-group">
              <label for="cabletests-pdLevel_pC-8">PD Level (pC)</label>
              <input name="pdLevel_pC" type="number" step="any" min="0" placeholder="e.g. 150" id="cabletests-pdLevel_pC-8">
            </div>
            <div class="form-group">
              <label for="cabletests-pdInception_kV-9">PD Inception Voltage (kV)</label>
              <input name="pdInception_kV" type="number" step="any" min="0" placeholder="e.g. 110" id="cabletests-pdInception_kV-9">
            </div>
            <div class="form-group">
              <label for="cabletests-pdExtinction_kV-10">PD Extinction Voltage (kV)</label>
              <input name="pdExtinction_kV" type="number" step="any" min="0" placeholder="e.g. 95" id="cabletests-pdExtinction_kV-10">
            </div>
          </div>
        </div>

        <!-- IR / Sheath fields -->
        <div id="cbt-grp-ir" class="hidden">
          <div class="form-row">
            <div class="form-group">
              <label for="cabletests-insResistance_GOhm-11">Insulation Resistance (GΩ)</label>
              <input name="insResistance_GOhm" type="number" step="any" min="0" placeholder="e.g. 5.2" id="cabletests-insResistance_GOhm-11">
            </div>
          </div>
        </div>

        <!-- Tan Delta fields -->
        <div id="cbt-grp-td" class="hidden">
          <div class="form-row">
            <div class="form-group">
              <label for="cabletests-tan_delta-12">Tan Delta (%)</label>
              <input name="tan_delta" type="number" step="any" min="0" placeholder="e.g. 0.35" id="cabletests-tan_delta-12">
            </div>
            <div class="form-group">
              <label for="cabletests-capacitance_pF-13">Capacitance (pF)</label>
              <input name="capacitance_pF" type="number" step="any" min="0" placeholder="e.g. 420" id="cabletests-capacitance_pF-13">
            </div>
          </div>
        </div>

        <!-- Capacitance-only fields -->
        <div id="cbt-grp-cap" class="hidden">
          <div class="form-row">
            <div class="form-group">
              <label for="cabletests-capacitance_pF-14">Capacitance (pF)</label>
              <input name="capacitance_pF" type="number" step="any" min="0" placeholder="e.g. 420" id="cabletests-capacitance_pF-14">
            </div>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="cabletests-result-15">Result *</label>
            <select name="result" required id="cabletests-result-15">
              <option value="PASS">PASS</option>
              <option value="FAIL">FAIL</option>
              <option value="MARGINAL">MARGINAL</option>
            </select>
          </div>
          <div class="form-group" id="cbt-grp-failure">
            <label for="cabletests-failureMode-16">Failure Mode</label>
            <input name="failureMode" placeholder="e.g. Insulation breakdown at phase R" id="cabletests-failureMode-16">
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="cabletests-testedById-17">Tested By *</label>
            <select name="testedById" required id="cabletests-testedById-17">
              <option value="">— Select —</option>
              ${users.map(u => `<option value="${u.id}">${u.fullName}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="cabletests-witnessedById-18">Witnessed By</label>
            <select name="witnessedById" id="cabletests-witnessedById-18">
              <option value="">— None —</option>
              ${users.map(u => `<option value="${u.id}">${u.fullName}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="cabletests-workOrderId-19">Work Order</label>
            <select name="workOrderId" id="cabletests-workOrderId-19">
              <option value="">— Not linked —</option>
              ${workOrders.map(wo => `<option value="${wo.id}">${wo.workOrderCode}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="cabletests-standardRef-20">Standard Reference</label>
            <input name="standardRef" placeholder="e.g. IEC 60270, IEC 60450" id="cabletests-standardRef-20">
          </div>
        </div>

        <div class="form-group">
          <label for="cabletests-notes-21">Notes</label>
          <textarea name="notes" rows="2" placeholder="Test conditions, observations, remarks…" id="cabletests-notes-21"></textarea>
        </div>

        <div class="form-actions">
          <button type="button" class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Test</button>
        </div>
      </form>
    `, 'lg');

    // Set initial visibility
    _toggleFields('HIPOT_AC');
  }

  /* ── Toggle field groups by test type ───────────────────────────────── */

  function _toggleFields(testType) {
    const hint = document.getElementById('cbt-hint');
    if (hint) hint.textContent = THRESHOLD_HINTS[testType] || '';

    const groups = {
      'cbt-grp-hipot': ['HIPOT_AC', 'HIPOT_DC', 'SHEATH_TEST'],
      'cbt-grp-pd':    ['PARTIAL_DISCHARGE'],
      'cbt-grp-ir':    ['INSULATION_RESISTANCE', 'SHEATH_TEST'],
      'cbt-grp-td':    ['TAN_DELTA'],
      'cbt-grp-cap':   ['CAPACITANCE'],
    };

    Object.entries(groups).forEach(([id, types]) => {
      const el = document.getElementById(id);
      if (!el) return;
      const show = types.includes(testType);
      el.classList.toggle('hidden', !show);
      el.querySelectorAll('input, select, textarea').forEach(inp => { inp.disabled = !show; });
    });
  }

  /* ── Create test ─────────────────────────────────────────────────────── */

  function createTest(event, transformerId) {
    event.preventDefault();
    const fd     = new FormData(event.target);
    const u      = Auth.currentUser();
    const type   = fd.get('testType');

    const rec = DB.insert('cableTests', {
      testCode:           _nextCode(),
      transformerId,
      workOrderId:        fd.get('workOrderId')     || null,
      testType:           type,
      cableId:            fd.get('cableId')         || null,
      testedById:         fd.get('testedById')      || null,
      testDate:           fd.get('testDate')        || null,
      voltage_kV:         fd.get('voltage_kV')       ? parseFloat(fd.get('voltage_kV'))        : null,
      current_uA:         fd.get('current_uA')       ? parseFloat(fd.get('current_uA'))        : null,
      tan_delta:          fd.get('tan_delta')         ? parseFloat(fd.get('tan_delta'))         : null,
      capacitance_pF:     fd.get('capacitance_pF')   ? parseFloat(fd.get('capacitance_pF'))   : null,
      pdLevel_pC:         fd.get('pdLevel_pC')        ? parseFloat(fd.get('pdLevel_pC'))       : null,
      pdInception_kV:     fd.get('pdInception_kV')    ? parseFloat(fd.get('pdInception_kV'))   : null,
      pdExtinction_kV:    fd.get('pdExtinction_kV')   ? parseFloat(fd.get('pdExtinction_kV'))  : null,
      insResistance_GOhm: fd.get('insResistance_GOhm') ? parseFloat(fd.get('insResistance_GOhm')) : null,
      testDuration_min:   fd.get('testDuration_min')  ? parseFloat(fd.get('testDuration_min')) : null,
      temperature_C:      fd.get('temperature_C')     ? parseFloat(fd.get('temperature_C'))    : null,
      humidity_pct:       fd.get('humidity_pct')      ? parseFloat(fd.get('humidity_pct'))     : null,
      result:             fd.get('result'),
      failureMode:        fd.get('failureMode')        || null,
      witnessedById:      fd.get('witnessedById')      || null,
      standardRef:        fd.get('standardRef')        || null,
      notes:              fd.get('notes')              || null,
    });

    DB.audit(u.id, 'CableTest', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast('Test record saved ✓', 'success');
    _renderForTransformer(transformerId);
  }

  /* ── Delete test ─────────────────────────────────────────────────────── */

  function deleteTest(testId, transformerId) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete test records', 'danger'); return; }
    const t = DB.all('cableTests').find(r => r.id === testId);
    if (!t) { toast('Test record not found', 'danger'); return; }
    Modal.confirmDanger('Delete Cable Test', `Delete test ${t.testCode} (${t.cableId || t.testType})? This cannot be undone.`, () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'CableTest', testId, 'DELETE', t, null);
      DB.delete('cableTests', testId);
      toast('Test record deleted', 'success');
      _renderForTransformer(transformerId || t.transformerId);
    });
  }

  /* ── Print test certificate ──────────────────────────────────────────── */

  function printCertificate(testId) {
    const t = DB.all('cableTests').find(r => r.id === testId);
    if (!t) { toast('Test record not found', 'danger'); return; }

    const tr       = Transformers.find(t.transformerId);
    const tester   = t.testedById   ? (Users.find ? Users.find(t.testedById) : null)   : null;
    const witness  = t.witnessedById ? (Users.find ? Users.find(t.witnessedById) : null) : null;
    const proj     = tr ? (Projects.find ? Projects.find(tr.projectId) : null) : null;

    const resultColor = t.result === 'PASS' ? '#16a34a' : t.result === 'FAIL' ? '#dc2626' : '#d97706';

    const rows = [
      ['Test Code',          t.testCode],
      ['Test Type',          TYPE_LABELS[t.testType] || t.testType],
      ['Cable ID',           t.cableId || '—'],
      ['Test Date',          fmtDate(t.testDate)],
      ['Standard Reference', t.standardRef || '—'],
      ['Test Voltage (kV)',  t.voltage_kV != null ? t.voltage_kV : '—'],
      ['Test Duration (min)',t.testDuration_min != null ? t.testDuration_min : '—'],
      ['Temperature (°C)',   t.temperature_C != null ? t.temperature_C : '—'],
      ['Humidity (%)',       t.humidity_pct != null ? t.humidity_pct : '—'],
      t.current_uA         != null ? ['Leakage Current (µA)',       t.current_uA]         : null,
      t.pdLevel_pC         != null ? ['PD Level (pC)',               t.pdLevel_pC]         : null,
      t.pdInception_kV     != null ? ['PD Inception Voltage (kV)',   t.pdInception_kV]     : null,
      t.pdExtinction_kV    != null ? ['PD Extinction Voltage (kV)',  t.pdExtinction_kV]    : null,
      t.insResistance_GOhm != null ? ['Insulation Resistance (GΩ)',  t.insResistance_GOhm] : null,
      t.tan_delta          != null ? ['Tan Delta (%)',               t.tan_delta]          : null,
      t.capacitance_pF     != null ? ['Capacitance (pF)',            t.capacitance_pF]     : null,
      t.failureMode               ? ['Failure Mode',                 t.failureMode]        : null,
    ].filter(Boolean);

    const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Test Certificate — ${t.testCode}</title>
<style>
  body { font-family: Arial, sans-serif; font-size: 12px; margin: 0; padding: 20mm 18mm; color: #111; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  h2 { font-size: 13px; font-weight: normal; color: #555; margin: 0 0 16px; }
  .header { border-bottom: 2px solid #1e40af; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; }
  .logo-block { font-size: 10px; color: #666; text-align: right; }
  table.info { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
  table.info td { padding: 5px 8px; border: 1px solid #ddd; vertical-align: top; }
  table.info td:first-child { font-weight: bold; width: 42%; background: #f5f7ff; }
  .result-box { border: 2px solid ${resultColor}; border-radius: 6px; padding: 10px 16px; text-align: center; margin-bottom: 18px; }
  .result-label { font-size: 26px; font-weight: bold; color: ${resultColor}; letter-spacing: 2px; }
  .result-sub { font-size: 11px; color: #555; }
  .section-title { font-size: 11px; font-weight: bold; text-transform: uppercase; letter-spacing: .06em; color: #555; margin: 14px 0 6px; border-bottom: 1px solid #e5e7eb; padding-bottom: 3px; }
  .sig-row { display: flex; gap: 40px; margin-top: 24px; }
  .sig-block { flex: 1; border-top: 1px solid #333; padding-top: 6px; font-size: 11px; }
  .sig-name { font-weight: bold; margin-bottom: 2px; }
  .notes-box { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 4px; padding: 8px 10px; font-size: 11px; color: #444; min-height: 36px; }
  @media print { body { padding: 0; } }
</style></head>
<body>
  <div class="header">
    <div>
      <h1>HV Cable Test Certificate</h1>
      <h2>${TYPE_LABELS[t.testType] || t.testType} — ${t.testCode}</h2>
    </div>
    <div class="logo-block">
      ${proj ? proj.projectCode + '<br>' : ''}
      Issued: ${fmtDate(now())}
    </div>
  </div>

  <div class="section-title">Transformer Nameplate</div>
  <table class="info">
    <tr><td>Tag Number</td><td>${tr ? tr.tagNumber : '—'}</td></tr>
    <tr><td>Serial Number</td><td>${tr ? tr.serialNumber : '—'}</td></tr>
    <tr><td>MVA Rating</td><td>${tr ? tr.mvaRating + ' MVA' : '—'}</td></tr>
    <tr><td>Voltage Rating</td><td>${tr && tr.kvPrimary ? tr.kvPrimary + ' kV' : '—'}</td></tr>
  </table>

  <div class="result-box">
    <div class="result-label">${t.result}</div>
    <div class="result-sub">${TYPE_LABELS[t.testType]} on ${t.cableId || 'Cable'}</div>
  </div>

  <div class="section-title">Test Parameters &amp; Results</div>
  <table class="info">
    ${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}
  </table>

  <div class="section-title">Notes &amp; Observations</div>
  <div class="notes-box">${t.notes || 'No additional notes.'}</div>

  <div class="sig-row">
    <div class="sig-block">
      <div class="sig-name">${tester ? tester.fullName : 'Test Engineer'}</div>
      <div>Tested By</div>
      <div style="margin-top:22px;color:#aaa">Signature / Date</div>
    </div>
    <div class="sig-block">
      <div class="sig-name">${witness ? witness.fullName : 'Witness / Inspector'}</div>
      <div>Witnessed By</div>
      <div style="margin-top:22px;color:#aaa">Signature / Date</div>
    </div>
    <div class="sig-block">
      <div class="sig-name">Client Representative</div>
      <div>Approved By</div>
      <div style="margin-top:22px;color:#aaa">Signature / Date</div>
    </div>
  </div>
</body></html>`;

    const win = window.open('', '_blank', 'width=860,height=700');
    // A blocked pop-up returned null and the next line threw, so the button
    // appeared to do nothing at all. Tell the user what happened.
    if (!win) { toast('Pop-up blocked — please allow pop-ups for this site and try again', 'warning'); return; }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 400);
  }

  return {
    render,
    openAddModal,
    createTest,
    deleteTest,
    printCertificate,
    _toggleFields,
  };
})();
