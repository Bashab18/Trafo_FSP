/**
 * views/relaytest.js — Protection Relay Test Records
 *
 * Secondary injection tests, setting verification, and trip time measurements
 * for protection relays associated with power transformers.
 *
 * Table: relayTests
 * Fields: id, testCode, transformerId, workOrderId, testDate, testedById,
 *         relayType, relayMake, relayModel, relaySerialNo, protectedElement,
 *         settingsVerified, settingsRef, testMethod, pickupCurrentA,
 *         pickupVoltageV, operatingTimeMs, resetTimeMs, expectedOperatingTimeMs,
 *         timingResult, overallResult, findings, recommendations,
 *         witnessedById, createdAt, updatedAt
 */

const ViewRelayTest = (() => {

  /* ── Constants ──────────────────────────────────────────────────────── */

  const RELAY_TYPES = [
    'DIFFERENTIAL', 'OVERCURRENT', 'EARTH_FAULT', 'BUCHHOLZ', 'OTI', 'WTI',
    'RESTRICTED_EARTH_FAULT', 'OVERVOLTAGE', 'UNDERVOLTAGE', 'DISTANCE', 'OTHER',
  ];

  const RELAY_TYPE_ICONS = {
    DIFFERENTIAL:          '⚡',
    OVERCURRENT:           '🔴',
    EARTH_FAULT:           '🌍',
    BUCHHOLZ:              '💧',
    OTI:                   '🌡',
    WTI:                   '🌡',
    RESTRICTED_EARTH_FAULT:'🔒',
    OVERVOLTAGE:           '⬆️',
    UNDERVOLTAGE:          '⬇️',
    DISTANCE:              '📏',
    OTHER:                 '🔧',
  };

  const TEST_METHODS = [
    'SECONDARY_INJECTION', 'PRIMARY_INJECTION', 'SIMULATION', 'FUNCTIONAL',
  ];

  const TIMING_METHODS = ['SECONDARY_INJECTION', 'PRIMARY_INJECTION'];

  const OVERALL_RESULTS = ['PASS', 'FAIL', 'CONDITIONAL_PASS'];

  const TIMING_RESULTS  = ['PASS', 'FAIL', 'NOT_TESTED'];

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
    const all  = DB.all('relayTests');
    const nums = all
      .map(r => parseInt((r.testCode || '').replace('RLY-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'RLY-' + String(next).padStart(3, '0');
  }

  const _LEGACY_RELAY_TYPES = { DIFFERENTIAL_87T: 'DIFFERENTIAL', REF_64: 'RESTRICTED_EARTH_FAULT' };

  function _norm(r) {
    if (!r) return r;
    return Object.assign({}, r, {
      relayType:       _LEGACY_RELAY_TYPES[r.relayType] || r.relayType,
      relayMake:       r.relayMake != null ? r.relayMake : r.make,
      relayModel:      r.relayModel != null ? r.relayModel : r.model,
      operatingTimeMs: r.operatingTimeMs != null ? r.operatingTimeMs : r.tripTimeMs,
    });
  }

  function _allTests() {
    return DB.all('relayTests').map(_norm).sort((a, b) =>
      (b.testDate || '').localeCompare(a.testDate || ''));
  }

  function _testsByTransformer(tid) {
    return DB.filter('relayTests', r => r.transformerId === tid).map(_norm)
      .sort((a, b) => (b.testDate || '').localeCompare(a.testDate || ''));
  }

  function _resultBadge(result) {
    const map = {
      PASS:             '<span class="badge badge-success">PASS</span>',
      FAIL:             '<span class="badge badge-danger">FAIL</span>',
      CONDITIONAL_PASS: '<span class="badge badge-warning">CONDITIONAL PASS</span>',
      NOT_TESTED:       '<span class="badge badge-outline">NOT TESTED</span>',
    };
    return map[result] || `<span class="badge badge-outline">${result || '—'}</span>`;
  }

  function _computeDeviation(actual, expected) {
    if (!(actual > 0) || !(expected > 0)) return null;
    return Math.abs(actual - expected) / expected * 100;
  }

  function _worstResult(results) {
    if (results.includes('FAIL'))             return 'FAIL';
    if (results.includes('CONDITIONAL_PASS')) return 'CONDITIONAL_PASS';
    if (results.includes('PASS'))             return 'PASS';
    return null;
  }

  function _userName(userId) {
    if (!userId) return '—';
    const u = DB.all('users').find(u => u.id === userId);
    return u ? u.fullName : '—';
  }

  /* ── Render entry point ──────────────────────────────────────────────── */

  function render(transformerId) {
    if (transformerId) {
      _renderForTransformer(transformerId);
    } else {
      _renderPicker();
    }
  }

  /* ── Picker: all transformers ────────────────────────────────────────── */

  function _renderPicker() {
    setBreadcrumb([{ label: 'Protection Relay Tests' }]);

    const transformers = Transformers.all();
    const allTests     = _allTests();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Protection Relay Test Records</div>
          <div class="page-sub">Secondary injection, setting verification and trip time measurements across all transformers</div>
        </div>
      </div>

      ${transformers.length === 0
        ? `<div class="card"><div class="card-body"><div class="empty-state"><p>No transformers found. Add transformers first.</p></div></div></div>`
        : `<div class="card" style="padding:0;overflow-x:auto">
            <table class="data-table">
              <thead><tr>
                <th>Tag</th>
                <th>Serial No.</th>
                <th>MVA</th>
                <th>Tests</th>
                <th>FAIL Count</th>
                <th>Last Test</th>
                <th>Worst Result</th>
                <th>Actions</th>
              </tr></thead>
              <tbody>
                ${transformers.map(t => {
                  const tests     = allTests.filter(r => r.transformerId === t.id);
                  const failCount = tests.filter(r => r.overallResult === 'FAIL').length;
                  const lastTest  = tests[0] || null;
                  const worst     = _worstResult(tests.map(r => r.overallResult).filter(Boolean));
                  return `<tr>
                    <td class="font-medium" style="cursor:pointer;color:var(--color-primary)"
                        data-csp-onclick="ViewRelayTest.render('${t.id}')">${t.tagNumber}</td>
                    <td class="font-mono" style="font-size:.82rem">${t.serialNumber}</td>
                    <td>${t.mvaRating} MVA</td>
                    <td style="text-align:center">
                      ${tests.length > 0
                        ? `<span class="font-medium">${tests.length}</span>`
                        : `<span style="color:var(--color-text-muted)">0</span>`}
                    </td>
                    <td style="text-align:center">
                      ${failCount > 0
                        ? `<span class="badge badge-danger">${failCount}</span>`
                        : `<span style="color:var(--color-text-muted)">—</span>`}
                    </td>
                    <td style="font-size:.85rem">${lastTest ? _fmtDate(lastTest.testDate) : '<span style="color:var(--color-text-muted)">Never</span>'}</td>
                    <td>${worst ? _resultBadge(worst) : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                    <td>
                      <div style="display:flex;gap:.4rem;flex-wrap:wrap">
                        <button class="btn btn-sm btn-outline" data-csp-onclick="ViewRelayTest.render('${t.id}')">View</button>
                        <button class="btn btn-sm btn-primary" data-csp-onclick="ViewRelayTest.openAddModal('${t.id}')">+ New Test</button>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`}
    `);
  }

  /* ── Detail view for a single transformer ────────────────────────────── */

  function _renderForTransformer(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const tests    = _testsByTransformer(transformerId);
    const passed   = tests.filter(r => r.overallResult === 'PASS').length;
    const failed   = tests.filter(r => r.overallResult === 'FAIL').length;
    const condPass = tests.filter(r => r.overallResult === 'CONDITIONAL_PASS').length;
    const isAdmin  = Auth.can(['ADMIN']);

    setBreadcrumb([
      { label: 'Protection Relay Tests', href: '/relaytest' },
      { label: t.tagNumber },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Relay Tests — ${t.tagNumber}</div>
          <div class="page-sub">${t.serialNumber} · ${t.mvaRating} MVA · ${t.kvPrimary}/${t.kvSecondary} kV</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-outline" data-csp-onclick="ViewRelayTest.render()">← All Transformers</button>
          <button class="btn btn-outline" data-csp-onclick="ViewRelayTest.printTestReport('${t.id}')">Print Report</button>
          <button class="btn btn-primary" data-csp-onclick="ViewRelayTest.openAddModal('${t.id}')">+ New Test</button>
        </div>
      </div>

      <!-- KPI bar -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:1rem;margin-bottom:1.5rem">
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-primary)">${tests.length}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">Total Tests</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-success)">${passed}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">Passed</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-danger)">${failed}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">Failed</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-warning)">${condPass}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">Conditional Pass</div>
        </div>
      </div>

      <!-- Relay type summary -->
      ${_buildRelayTypeSummary(tests)}

      <!-- Full records table -->
      <div class="card" style="margin-top:1.5rem">
        <div class="card-header"><h3>Test Records (${tests.length})</h3></div>
        ${tests.length === 0
          ? `<div class="card-body"><div class="empty-state">
               <p>No relay tests recorded for this transformer yet.</p>
               <button class="btn btn-primary" style="margin-top:1rem" data-csp-onclick="ViewRelayTest.openAddModal('${t.id}')">+ Record First Test</button>
             </div></div>`
          : `<div style="overflow-x:auto">
               <table class="data-table">
                 <thead><tr>
                   <th>Code</th><th>Date</th><th>Relay Type</th>
                   <th>Make / Model</th><th>Protected Element</th>
                   <th>Method</th><th>Op. Time (ms)</th>
                   <th>Timing</th><th>Overall</th>
                   <th>Tested By</th><th>Actions</th>
                 </tr></thead>
                 <tbody>
                   ${tests.map(r => {
                     return `<tr>
                       <td class="font-mono" style="font-size:.82rem">${r.testCode || '—'}</td>
                       <td style="font-size:.85rem;white-space:nowrap">${_fmtDate(r.testDate)}</td>
                       <td style="white-space:nowrap">
                         <span style="margin-right:.3rem">${RELAY_TYPE_ICONS[r.relayType] || ''}</span>
                         <span style="font-size:.82rem">${(r.relayType || '').replace(/_/g, ' ')}</span>
                       </td>
                       <td style="font-size:.82rem">${r.relayMake || '—'} ${r.relayModel ? '/ ' + r.relayModel : ''}</td>
                       <td style="font-size:.82rem;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${r.protectedElement || ''}">${r.protectedElement || '—'}</td>
                       <td style="font-size:.82rem">${(r.testMethod || '').replace(/_/g, ' ')}</td>
                       <td style="text-align:right;font-size:.85rem">
                         ${r.operatingTimeMs != null ? r.operatingTimeMs : '—'}
                         ${r.expectedOperatingTimeMs != null
                           ? `<span style="color:var(--color-text-muted);font-size:.78rem"> / ${r.expectedOperatingTimeMs}</span>`
                           : ''}
                       </td>
                       <td>${_resultBadge(r.timingResult)}</td>
                       <td>${_resultBadge(r.overallResult)}</td>
                       <td style="font-size:.85rem">${_userName(r.testedById)}</td>
                       <td>
                         <div style="display:flex;gap:.3rem;flex-wrap:wrap">
                           <button class="btn btn-sm btn-outline" data-csp-onclick="ViewRelayTest.openEditModal('${r.id}')">Edit</button>
                           ${isAdmin ? `<button class="btn btn-sm btn-danger" data-csp-onclick="ViewRelayTest.deleteTest('${r.id}')">Delete</button>` : ''}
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

  /* ── Relay type summary grid ─────────────────────────────────────────── */

  function _buildRelayTypeSummary(tests) {
    if (tests.length === 0) return '';

    const byType = {};
    tests.forEach(r => {
      if (!r.relayType) return;
      if (!byType[r.relayType]) byType[r.relayType] = [];
      byType[r.relayType].push(r);
    });

    const entries = Object.keys(byType).sort();
    if (entries.length === 0) return '';

    return `
      <div class="card">
        <div class="card-header"><h3>Summary by Relay Type</h3></div>
        <div class="card-body">
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:.75rem">
            ${entries.map(type => {
              const tRecs  = byType[type];
              const worst  = _worstResult(tRecs.map(r => r.overallResult).filter(Boolean));
              const last   = tRecs[0];
              return `
                <div style="border:1px solid var(--color-border-light);border-radius:8px;padding:.75rem">
                  <div style="display:flex;align-items:center;gap:.4rem;margin-bottom:.4rem">
                    <span style="font-size:1.1rem">${RELAY_TYPE_ICONS[type] || '🔧'}</span>
                    <span style="font-weight:600;font-size:.82rem">${type.replace(/_/g, ' ')}</span>
                  </div>
                  <div style="font-size:.8rem;color:var(--color-text-muted);margin-bottom:.35rem">${tRecs.length} test${tRecs.length !== 1 ? 's' : ''}</div>
                  <div style="margin-bottom:.35rem">${worst ? _resultBadge(worst) : '<span style="color:var(--color-text-muted)">No result</span>'}</div>
                  <div style="font-size:.78rem;color:var(--color-text-muted)">Last: ${_fmtDate(last.testDate)}</div>
                </div>`;
            }).join('')}
          </div>
        </div>
      </div>`;
  }

  /* ── Add modal ───────────────────────────────────────────────────────── */

  function openAddModal(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const workOrders = DB.filter('workOrders', wo => wo.transformerId === transformerId);
    const users      = DB.all('users').filter(u => u.isActive);

    Modal.open(`New Relay Test — ${t.tagNumber}`, `
      <form id="rly-add-form">

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="rly-date" class="form-label">Test Date *</label>
            <input id="rly-date" class="form-control" type="date" required value="${_today()}">
          </div>
          <div class="form-group">
            <label for="rly-tester" class="form-label">Tested By *</label>
            <select id="rly-tester" class="form-control" required>
              <option value="">Select engineer</option>
              ${users.map(u => `<option value="${u.id}">${u.fullName}</option>`).join('')}
            </select>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="rly-type" class="form-label">Relay Type *</label>
            <select id="rly-type" class="form-control" required>
              <option value="">Select relay type</option>
              ${RELAY_TYPES.map(rt => `<option value="${rt}">${RELAY_TYPE_ICONS[rt]} ${rt.replace(/_/g, ' ')}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="rly-method" class="form-label">Test Method *</label>
            <select id="rly-method" class="form-control" required
                    data-csp-onchange="ViewRelayTest._toggleTimingFields()">
              <option value="">Select method</option>
              ${TEST_METHODS.map(m => `<option value="${m}">${m.replace(/_/g, ' ')}</option>`).join('')}
            </select>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="rly-make" class="form-label">Relay Make</label>
            <input id="rly-make" class="form-control" type="text" placeholder="e.g. Siemens, SEL, ABB">
          </div>
          <div class="form-group">
            <label for="rly-model" class="form-label">Relay Model</label>
            <input id="rly-model" class="form-control" type="text" placeholder="e.g. 7UT85, 387">
          </div>
          <div class="form-group">
            <label for="rly-serial" class="form-label">Relay Serial No.</label>
            <input id="rly-serial" class="form-control" type="text" placeholder="e.g. S/N 1234567">
          </div>
        </div>

        <div class="form-group">
          <label for="rly-element" class="form-label">Protected Element</label>
          <input id="rly-element" class="form-control" type="text" placeholder="e.g. 132kV HV Winding, LV Bushing">
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label class="form-label" style="display:flex;align-items:center;gap:.5rem;cursor:pointer">
              <input type="checkbox" id="rly-settings-verified">
              <span>Settings Verified</span>
            </label>
          </div>
          <div class="form-group">
            <label for="rly-settings-ref" class="form-label">Settings Reference (Drawing/Doc No.)</label>
            <input id="rly-settings-ref" class="form-control" type="text" placeholder="e.g. DWG-PROT-132-001">
          </div>
        </div>

        <!-- Timing fields — shown only for SECONDARY_INJECTION / PRIMARY_INJECTION -->
        <div id="rly-timing-section" style="display:none">
          <div style="border-top:1px solid var(--color-border-light);margin:1rem 0;padding-top:1rem">
            <div style="font-weight:600;font-size:.9rem;margin-bottom:.75rem;color:var(--color-primary)">Timing Measurements</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:1rem">
              <div class="form-group">
                <label for="rly-pickup-i" class="form-label">Pickup Current (A)</label>
                <input id="rly-pickup-i" class="form-control" type="number" step="0.001" placeholder="e.g. 1.200">
              </div>
              <div class="form-group">
                <label for="rly-pickup-v" class="form-label">Pickup Voltage (V)</label>
                <input id="rly-pickup-v" class="form-control" type="number" step="0.1" placeholder="e.g. 110.5">
              </div>
              <div class="form-group">
                <label for="rly-op-time" class="form-label">Operating Time (ms)</label>
                <input id="rly-op-time" class="form-control" type="number" step="0.1" min="0"
                       placeholder="e.g. 42.5"
                       data-csp-oninput="ViewRelayTest._updateDeviationLive()">
              </div>
              <div class="form-group">
                <label for="rly-exp-time" class="form-label">Expected Op. Time (ms)</label>
                <input id="rly-exp-time" class="form-control" type="number" step="0.1" min="0"
                       placeholder="e.g. 40.0"
                       data-csp-oninput="ViewRelayTest._updateDeviationLive()">
              </div>
              <div class="form-group">
                <label for="rly-reset-time" class="form-label">Reset Time (ms)</label>
                <input id="rly-reset-time" class="form-control" type="number" step="0.1" min="0"
                       placeholder="e.g. 35.0">
              </div>
            </div>
            <!-- Deviation hint -->
            <div id="rly-deviation-hint" style="margin-top:.5rem;min-height:28px"></div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="rly-timing-result" class="form-label">Timing Result *</label>
            <select id="rly-timing-result" class="form-control" required>
              ${TIMING_RESULTS.map(r => `<option value="${r}" ${r === 'NOT_TESTED' ? 'selected' : ''}>${r.replace(/_/g, ' ')}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="rly-overall-result" class="form-label">Overall Result *</label>
            <select id="rly-overall-result" class="form-control" required>
              <option value="">Select result</option>
              ${OVERALL_RESULTS.map(r => `<option value="${r}">${r.replace(/_/g, ' ')}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="form-group">
          <label for="rly-findings" class="form-label">Findings</label>
          <textarea id="rly-findings" class="form-control" rows="3"
                    placeholder="Describe test observations, anomalies, deviations from spec…"></textarea>
        </div>

        <div class="form-group">
          <label for="rly-recommendations" class="form-label">Recommendations</label>
          <textarea id="rly-recommendations" class="form-control" rows="2"
                    placeholder="Recommended corrective action, re-test intervals…"></textarea>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="rly-witness" class="form-label">Witnessed By</label>
            <select id="rly-witness" class="form-control">
              <option value="">— None —</option>
              ${users.map(u => `<option value="${u.id}">${u.fullName}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="rly-wo" class="form-label">Work Order (optional)</label>
            <select id="rly-wo" class="form-control">
              <option value="">— Not linked —</option>
              ${workOrders.map(wo => `<option value="${wo.id}">${wo.workOrderCode}${wo.type ? ' — ' + wo.type.replace(/_/g, ' ') : ''}</option>`).join('')}
            </select>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Test Record</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('rly-add-form').addEventListener('submit', e => {
      e.preventDefault();
      createTest(transformerId);
    });
  }

  /* ── Toggle timing fields based on test method ───────────────────────── */

  function _toggleTimingFields() {
    const method  = document.getElementById('rly-method')?.value || '';
    const section = document.getElementById('rly-timing-section');
    if (!section) return;
    const show = TIMING_METHODS.includes(method);
    section.style.display = show ? '' : 'none';
    if (!show) {
      document.getElementById('rly-deviation-hint').innerHTML = '';
    }
  }

  /* ── Live deviation hint ─────────────────────────────────────────────── */

  function _updateDeviationLive() {
    const actual   = parseFloat(document.getElementById('rly-op-time')?.value);
    const expected = parseFloat(document.getElementById('rly-exp-time')?.value);
    const hint     = document.getElementById('rly-deviation-hint');
    if (!hint) return;

    if (!(actual > 0) || !(expected > 0)) {
      hint.innerHTML = '';
      return;
    }

    const deviation = _computeDeviation(actual, expected);
    if (deviation === null) { hint.innerHTML = ''; return; }

    const suggest = deviation > 5 ? 'FAIL' : 'PASS';
    const colour  = deviation > 5 ? 'var(--color-danger)' : 'var(--color-success)';
    hint.innerHTML = `
      <div class="alert ${deviation > 5 ? 'alert-warning' : 'alert-info'}" style="padding:.45rem .75rem;font-size:.85rem">
        Timing deviation: <strong>${deviation.toFixed(1)}%</strong>
        ${deviation > 5
          ? '(>5% tolerance) — <strong style="color:var(--color-danger)">Suggests FAIL</strong>'
          : '(within 5% tolerance) — <strong style="color:var(--color-success)">Suggests PASS</strong>'}
      </div>`;

    // Auto-suggest timing result select
    const timingSelect = document.getElementById('rly-timing-result');
    if (timingSelect) timingSelect.value = suggest;
  }

  /* ── Create test record ──────────────────────────────────────────────── */

  function createTest(transformerId) {
    const u = Auth.currentUser();

    const testedById  = document.getElementById('rly-tester')?.value;
    const relayType   = document.getElementById('rly-type')?.value;
    const testMethod  = document.getElementById('rly-method')?.value;
    const overallResult = document.getElementById('rly-overall-result')?.value;

    if (!testedById)    { toast('Select the engineer who performed the test', 'warning'); return; }
    if (!relayType)     { toast('Select relay type', 'warning'); return; }
    if (!testMethod)    { toast('Select test method', 'warning'); return; }
    if (!overallResult) { toast('Select overall result', 'warning'); return; }

    const isTimingMethod = TIMING_METHODS.includes(testMethod);
    if (overallResult === 'PASS' && isTimingMethod && document.getElementById('rly-timing-result')?.value === 'FAIL') {
      toast('Overall result cannot PASS when timing failed', 'error'); return;
    }

    const rec = DB.insert('relayTests', {
      testCode:                _nextCode(),
      transformerId,
      workOrderId:             document.getElementById('rly-wo')?.value || null,
      testDate:                document.getElementById('rly-date')?.value || _today(),
      testedById,
      relayType,
      relayMake:               document.getElementById('rly-make')?.value?.trim() || null,
      relayModel:              document.getElementById('rly-model')?.value?.trim() || null,
      relaySerialNo:           document.getElementById('rly-serial')?.value?.trim() || null,
      protectedElement:        document.getElementById('rly-element')?.value?.trim() || null,
      settingsVerified:        document.getElementById('rly-settings-verified')?.checked || false,
      settingsRef:             document.getElementById('rly-settings-ref')?.value?.trim() || null,
      testMethod,
      pickupCurrentA:          isTimingMethod ? (parseFloat(document.getElementById('rly-pickup-i')?.value) || null) : null,
      pickupVoltageV:          isTimingMethod ? (parseFloat(document.getElementById('rly-pickup-v')?.value) || null) : null,
      operatingTimeMs:         isTimingMethod ? (parseFloat(document.getElementById('rly-op-time')?.value) || null) : null,
      resetTimeMs:             isTimingMethod ? (parseFloat(document.getElementById('rly-reset-time')?.value) || null) : null,
      expectedOperatingTimeMs: isTimingMethod ? (parseFloat(document.getElementById('rly-exp-time')?.value) || null) : null,
      timingResult:            (isTimingMethod && parseFloat(document.getElementById('rly-op-time')?.value) > 0)
                                 ? (document.getElementById('rly-timing-result')?.value || 'NOT_TESTED') : 'NOT_TESTED',
      overallResult,
      findings:                document.getElementById('rly-findings')?.value?.trim() || null,
      recommendations:         document.getElementById('rly-recommendations')?.value?.trim() || null,
      witnessedById:           document.getElementById('rly-witness')?.value || null,
      createdAt:               new Date().toISOString(),
      updatedAt:               new Date().toISOString(),
    });

    DB.audit(u.id, 'RelayTest', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast(`Relay test ${rec.testCode} saved — ${overallResult.replace(/_/g, ' ')}`, 'success');
    _renderForTransformer(transformerId);
  }

  /* ── Edit modal ──────────────────────────────────────────────────────── */

  function openEditModal(id) {
    const r = _norm(DB.find('relayTests', id));
    if (!r) { toast('Record not found', 'danger'); return; }

    const t = Transformers.find(r.transformerId);
    const workOrders = DB.filter('workOrders', wo => wo.transformerId === r.transformerId);
    const users      = DB.all('users').filter(u => u.isActive);

    const isTimingMethod = TIMING_METHODS.includes(r.testMethod);

    Modal.open(`Edit Relay Test — ${r.testCode || r.id}`, `
      <form id="rly-edit-form">

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="rly-e-date" class="form-label">Test Date *</label>
            <input id="rly-e-date" class="form-control" type="date" required value="${r.testDate || _today()}">
          </div>
          <div class="form-group">
            <label for="rly-e-tester" class="form-label">Tested By *</label>
            <select id="rly-e-tester" class="form-control" required>
              <option value="">Select engineer</option>
              ${users.map(u => `<option value="${u.id}" ${u.id === r.testedById ? 'selected' : ''}>${u.fullName}</option>`).join('')}
            </select>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="rly-e-type" class="form-label">Relay Type *</label>
            <select id="rly-e-type" class="form-control" required>
              ${r.relayType && !RELAY_TYPES.includes(r.relayType) ? `<option value="${r.relayType}" selected>${r.relayType.replace(/_/g, ' ')}</option>` : ''}
              ${RELAY_TYPES.map(rt => `<option value="${rt}" ${rt === r.relayType ? 'selected' : ''}>${RELAY_TYPE_ICONS[rt]} ${rt.replace(/_/g, ' ')}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="rly-e-method" class="form-label">Test Method *</label>
            <select id="rly-e-method" class="form-control" required
                    data-csp-onchange="ViewRelayTest._toggleEditTimingFields()">
              ${TEST_METHODS.includes(r.testMethod) ? '' : '<option value="" selected>Select method</option>'}
              ${TEST_METHODS.map(m => `<option value="${m}" ${m === r.testMethod ? 'selected' : ''}>${m.replace(/_/g, ' ')}</option>`).join('')}
            </select>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="rly-e-make" class="form-label">Relay Make</label>
            <input id="rly-e-make" class="form-control" type="text" value="${r.relayMake || ''}">
          </div>
          <div class="form-group">
            <label for="rly-e-model" class="form-label">Relay Model</label>
            <input id="rly-e-model" class="form-control" type="text" value="${r.relayModel || ''}">
          </div>
          <div class="form-group">
            <label for="rly-e-serial" class="form-label">Relay Serial No.</label>
            <input id="rly-e-serial" class="form-control" type="text" value="${r.relaySerialNo || ''}">
          </div>
        </div>

        <div class="form-group">
          <label for="rly-e-element" class="form-label">Protected Element</label>
          <input id="rly-e-element" class="form-control" type="text" value="${r.protectedElement || ''}">
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label class="form-label" style="display:flex;align-items:center;gap:.5rem;cursor:pointer">
              <input type="checkbox" id="rly-e-settings-verified" ${r.settingsVerified ? 'checked' : ''}>
              <span>Settings Verified</span>
            </label>
          </div>
          <div class="form-group">
            <label for="rly-e-settings-ref" class="form-label">Settings Reference</label>
            <input id="rly-e-settings-ref" class="form-control" type="text" value="${r.settingsRef || ''}">
          </div>
        </div>

        <!-- Timing section -->
        <div id="rly-e-timing-section" style="display:${isTimingMethod ? '' : 'none'}">
          <div style="border-top:1px solid var(--color-border-light);margin:1rem 0;padding-top:1rem">
            <div style="font-weight:600;font-size:.9rem;margin-bottom:.75rem;color:var(--color-primary)">Timing Measurements</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:1rem">
              <div class="form-group">
                <label for="rly-e-pickup-i" class="form-label">Pickup Current (A)</label>
                <input id="rly-e-pickup-i" class="form-control" type="number" step="0.001" value="${r.pickupCurrentA != null ? r.pickupCurrentA : ''}">
              </div>
              <div class="form-group">
                <label for="rly-e-pickup-v" class="form-label">Pickup Voltage (V)</label>
                <input id="rly-e-pickup-v" class="form-control" type="number" step="0.1" value="${r.pickupVoltageV != null ? r.pickupVoltageV : ''}">
              </div>
              <div class="form-group">
                <label for="rly-e-op-time" class="form-label">Operating Time (ms)</label>
                <input id="rly-e-op-time" class="form-control" type="number" step="0.1" min="0" value="${r.operatingTimeMs != null ? r.operatingTimeMs : ''}"
                       data-csp-oninput="ViewRelayTest._updateEditDeviationLive()">
              </div>
              <div class="form-group">
                <label for="rly-e-exp-time" class="form-label">Expected Op. Time (ms)</label>
                <input id="rly-e-exp-time" class="form-control" type="number" step="0.1" min="0" value="${r.expectedOperatingTimeMs != null ? r.expectedOperatingTimeMs : ''}"
                       data-csp-oninput="ViewRelayTest._updateEditDeviationLive()">
              </div>
              <div class="form-group">
                <label for="rly-e-reset-time" class="form-label">Reset Time (ms)</label>
                <input id="rly-e-reset-time" class="form-control" type="number" step="0.1" min="0" value="${r.resetTimeMs != null ? r.resetTimeMs : ''}">
              </div>
            </div>
            <div id="rly-e-deviation-hint" style="margin-top:.5rem;min-height:28px"></div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="rly-e-timing-result" class="form-label">Timing Result</label>
            <select id="rly-e-timing-result" class="form-control">
              ${TIMING_RESULTS.includes(r.timingResult) ? '' : '<option value="" selected>—</option>'}
              ${TIMING_RESULTS.map(tr => `<option value="${tr}" ${tr === r.timingResult ? 'selected' : ''}>${tr.replace(/_/g, ' ')}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="rly-e-overall-result" class="form-label">Overall Result *</label>
            <select id="rly-e-overall-result" class="form-control" required>
              ${OVERALL_RESULTS.map(or => `<option value="${or}" ${or === r.overallResult ? 'selected' : ''}>${or.replace(/_/g, ' ')}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="form-group">
          <label for="rly-e-findings" class="form-label">Findings</label>
          <textarea id="rly-e-findings" class="form-control" rows="3">${r.findings || ''}</textarea>
        </div>

        <div class="form-group">
          <label for="rly-e-recommendations" class="form-label">Recommendations</label>
          <textarea id="rly-e-recommendations" class="form-control" rows="2">${r.recommendations || ''}</textarea>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="rly-e-witness" class="form-label">Witnessed By</label>
            <select id="rly-e-witness" class="form-control">
              <option value="">— None —</option>
              ${users.map(u => `<option value="${u.id}" ${u.id === r.witnessedById ? 'selected' : ''}>${u.fullName}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="rly-e-wo" class="form-label">Work Order (optional)</label>
            <select id="rly-e-wo" class="form-control">
              <option value="">— Not linked —</option>
              ${workOrders.map(wo => `<option value="${wo.id}" ${wo.id === r.workOrderId ? 'selected' : ''}>${wo.workOrderCode}${wo.type ? ' — ' + wo.type.replace(/_/g, ' ') : ''}</option>`).join('')}
            </select>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('rly-edit-form').addEventListener('submit', e => {
      e.preventDefault();
      _updateTest(id);
    });
  }

  /* ── Toggle edit timing fields ───────────────────────────────────────── */

  function _toggleEditTimingFields() {
    const method  = document.getElementById('rly-e-method')?.value || '';
    const section = document.getElementById('rly-e-timing-section');
    if (!section) return;
    section.style.display = TIMING_METHODS.includes(method) ? '' : 'none';
  }

  /* ── Live deviation in edit modal ────────────────────────────────────── */

  function _updateEditDeviationLive() {
    const actual   = parseFloat(document.getElementById('rly-e-op-time')?.value);
    const expected = parseFloat(document.getElementById('rly-e-exp-time')?.value);
    const hint     = document.getElementById('rly-e-deviation-hint');
    if (!hint) return;

    if (!(actual > 0) || !(expected > 0)) { hint.innerHTML = ''; return; }

    const deviation = _computeDeviation(actual, expected);
    if (deviation === null) { hint.innerHTML = ''; return; }

    const suggest = deviation > 5 ? 'FAIL' : 'PASS';
    hint.innerHTML = `
      <div class="alert ${deviation > 5 ? 'alert-warning' : 'alert-info'}" style="padding:.45rem .75rem;font-size:.85rem">
        Timing deviation: <strong>${deviation.toFixed(1)}%</strong>
        ${deviation > 5
          ? '(>5% tolerance) — <strong style="color:var(--color-danger)">Suggests FAIL</strong>'
          : '(within 5% tolerance) — <strong style="color:var(--color-success)">Suggests PASS</strong>'}
      </div>`;

    const timingSelect = document.getElementById('rly-e-timing-result');
    if (timingSelect) timingSelect.value = suggest;
  }

  /* ── Update record ───────────────────────────────────────────────────── */

  function _updateTest(id) {
    const r = DB.find('relayTests', id);
    if (!r) { toast('Record not found', 'danger'); return; }

    const u = Auth.currentUser();

    const testMethod = document.getElementById('rly-e-method')?.value || r.testMethod;
    const isTimingMethod = TIMING_METHODS.includes(testMethod);

    const patch = {
      testDate:                document.getElementById('rly-e-date')?.value || r.testDate,
      testedById:              document.getElementById('rly-e-tester')?.value || r.testedById,
      relayType:               document.getElementById('rly-e-type')?.value || r.relayType,
      testMethod,
      relayMake:               document.getElementById('rly-e-make')?.value?.trim() || null,
      relayModel:              document.getElementById('rly-e-model')?.value?.trim() || null,
      relaySerialNo:           document.getElementById('rly-e-serial')?.value?.trim() || null,
      protectedElement:        document.getElementById('rly-e-element')?.value?.trim() || null,
      settingsVerified:        document.getElementById('rly-e-settings-verified')?.checked || false,
      settingsRef:             document.getElementById('rly-e-settings-ref')?.value?.trim() || null,
      pickupCurrentA:          isTimingMethod ? (parseFloat(document.getElementById('rly-e-pickup-i')?.value) || null) : null,
      pickupVoltageV:          isTimingMethod ? (parseFloat(document.getElementById('rly-e-pickup-v')?.value) || null) : null,
      operatingTimeMs:         isTimingMethod ? (parseFloat(document.getElementById('rly-e-op-time')?.value) || null) : null,
      resetTimeMs:             isTimingMethod ? (parseFloat(document.getElementById('rly-e-reset-time')?.value) || null) : null,
      expectedOperatingTimeMs: isTimingMethod ? (parseFloat(document.getElementById('rly-e-exp-time')?.value) || null) : null,
      timingResult:            (isTimingMethod && parseFloat(document.getElementById('rly-e-op-time')?.value) > 0)
                                 ? (document.getElementById('rly-e-timing-result')?.value || r.timingResult || 'NOT_TESTED') : 'NOT_TESTED',
      overallResult:           document.getElementById('rly-e-overall-result')?.value || r.overallResult,
      findings:                document.getElementById('rly-e-findings')?.value?.trim() || null,
      recommendations:         document.getElementById('rly-e-recommendations')?.value?.trim() || null,
      witnessedById:           document.getElementById('rly-e-witness')?.value || null,
      workOrderId:             document.getElementById('rly-e-wo')?.value || null,
      updatedAt:               new Date().toISOString(),
    };

    if (patch.overallResult === 'PASS' && patch.timingResult === 'FAIL') {
      toast('Overall result cannot PASS when timing failed', 'error'); return;
    }

    DB.update('relayTests', id, patch);
    DB.audit(u.id, 'RelayTest', id, 'UPDATE', r, { ...r, ...patch });
    Modal.close();
    toast('Relay test updated', 'success');
    _renderForTransformer(r.transformerId);
  }

  /* ── Delete test (ADMIN only) ────────────────────────────────────────── */

  function deleteTest(id) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete relay test records', 'danger'); return; }

    const r = DB.find('relayTests', id);
    if (!r) { toast('Record not found', 'danger'); return; }

    Modal.confirmDanger('Delete Relay Test', `Delete relay test ${r.testCode || r.id} (${_fmtDate(r.testDate)})? This cannot be undone.`, () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'RelayTest', id, 'DELETE', r, null);
      DB.delete('relayTests', id);
      toast('Relay test deleted', 'success');
      _renderForTransformer(r.transformerId);
    });
  }

  /* ── Print test report ───────────────────────────────────────────────── */

  function printTestReport(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const tests = _testsByTransformer(transformerId);
    const total  = tests.length;
    const passed = tests.filter(r => r.overallResult === 'PASS').length;
    const failed = tests.filter(r => r.overallResult === 'FAIL').length;
    const condP  = tests.filter(r => r.overallResult === 'CONDITIONAL_PASS').length;

    const summaryRows = tests.map(r => {
      const deviation = _computeDeviation(r.operatingTimeMs, r.expectedOperatingTimeMs);
      return `
        <tr>
          <td>${r.testCode || '—'}</td>
          <td>${_fmtDate(r.testDate)}</td>
          <td>${(r.relayType || '').replace(/_/g, ' ')}</td>
          <td>${r.relayMake || '—'} ${r.relayModel ? '/ ' + r.relayModel : ''}</td>
          <td>${r.protectedElement || '—'}</td>
          <td>${(r.testMethod || '').replace(/_/g, ' ')}</td>
          <td style="text-align:right">${r.operatingTimeMs != null ? r.operatingTimeMs : '—'}</td>
          <td style="text-align:right">${r.expectedOperatingTimeMs != null ? r.expectedOperatingTimeMs : '—'}</td>
          <td style="text-align:right">${deviation !== null ? deviation.toFixed(1) + '%' : '—'}</td>
          <td>${r.timingResult || '—'}</td>
          <td><strong>${(r.overallResult || '').replace(/_/g, ' ')}</strong></td>
          <td>${_userName(r.testedById)}</td>
          <td>${_userName(r.witnessedById)}</td>
        </tr>`;
    }).join('');

    const detailSections = tests.map(r => {
      const deviation = _computeDeviation(r.operatingTimeMs, r.expectedOperatingTimeMs);
      return `
        <div class="test-detail">
          <h3>${r.testCode || '—'} — ${(r.relayType || '').replace(/_/g, ' ')} — ${_fmtDate(r.testDate)}</h3>
          <table class="detail-table">
            <tr><td>Relay Make / Model</td><td>${r.relayMake || '—'} ${r.relayModel ? '/ ' + r.relayModel : ''}</td>
                <td>Relay Serial No.</td><td>${r.relaySerialNo || '—'}</td></tr>
            <tr><td>Protected Element</td><td>${r.protectedElement || '—'}</td>
                <td>Test Method</td><td>${(r.testMethod || '').replace(/_/g, ' ')}</td></tr>
            <tr><td>Settings Verified</td><td>${r.settingsVerified ? 'Yes' : 'No'}</td>
                <td>Settings Reference</td><td>${r.settingsRef || '—'}</td></tr>
            ${r.pickupCurrentA != null ? `<tr><td>Pickup Current</td><td>${r.pickupCurrentA} A</td>
                <td>Pickup Voltage</td><td>${r.pickupVoltageV != null ? r.pickupVoltageV + ' V' : '—'}</td></tr>` : ''}
            ${r.operatingTimeMs != null ? `<tr><td>Operating Time</td><td>${r.operatingTimeMs} ms</td>
                <td>Expected Op. Time</td><td>${r.expectedOperatingTimeMs != null ? r.expectedOperatingTimeMs + ' ms' : '—'}</td></tr>` : ''}
            ${(r.resetTimeMs != null || deviation !== null) ? `<tr><td>Reset Time</td><td>${r.resetTimeMs != null ? r.resetTimeMs + ' ms' : '—'}</td>
                <td>Timing Deviation</td><td>${deviation !== null ? deviation.toFixed(1) + '%' : '—'}</td></tr>` : ''}
            <tr><td>Timing Result</td><td><strong>${(r.timingResult || '').replace(/_/g, ' ')}</strong></td>
                <td>Overall Result</td><td><strong>${(r.overallResult || '').replace(/_/g, ' ')}</strong></td></tr>
            <tr><td>Tested By</td><td>${_userName(r.testedById)}</td>
                <td>Witnessed By</td><td>${_userName(r.witnessedById)}</td></tr>
          </table>
          ${r.findings ? `<p><strong>Findings:</strong> ${r.findings}</p>` : ''}
          ${r.recommendations ? `<p><strong>Recommendations:</strong> ${r.recommendations}</p>` : ''}
        </div>`;
    }).join('');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Protection Relay Test Dossier — ${t.tagNumber}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 11pt; color: #111; padding: 20mm; }
    h1 { font-size: 16pt; margin-bottom: 4px; }
    h2 { font-size: 13pt; margin: 16px 0 8px; border-bottom: 2px solid #333; padding-bottom: 4px; }
    h3 { font-size: 11pt; margin: 12px 0 6px; color: #333; }
    .nameplate { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 12px 0; padding: 10px; border: 1px solid #ccc; background: #f8f8f8; }
    .nameplate-item label { font-size: 8pt; text-transform: uppercase; color: #666; display: block; }
    .nameplate-item span { font-weight: bold; font-size: 11pt; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 12px 0; }
    .kpi { border: 1px solid #ccc; padding: 8px; text-align: center; }
    .kpi-val { font-size: 20pt; font-weight: bold; }
    .kpi-label { font-size: 8pt; color: #666; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9pt; }
    th { background: #333; color: #fff; padding: 5px 6px; text-align: left; }
    td { padding: 4px 6px; border-bottom: 1px solid #ddd; vertical-align: top; }
    tr:nth-child(even) td { background: #f9f9f9; }
    .detail-table td:nth-child(odd) { font-weight: bold; color: #555; width: 18%; }
    .test-detail { margin-bottom: 16px; page-break-inside: avoid; border: 1px solid #ccc; padding: 10px; border-radius: 4px; }
    p { margin: 6px 0; font-size: 10pt; line-height: 1.5; }
    .footer { margin-top: 24px; font-size: 8.5pt; color: #666; border-top: 1px solid #ccc; padding-top: 8px; display: flex; justify-content: space-between; }
    @media print { body { padding: 10mm; } }
  </style>
</head>
<body>
  <h1>Protection Relay Test Dossier</h1>
  <p style="color:#555;margin-bottom:8px">Generated: ${new Date().toLocaleString('en-IN')}</p>

  <h2>Transformer Nameplate</h2>
  <div class="nameplate">
    <div class="nameplate-item"><label>Tag Number</label><span>${t.tagNumber}</span></div>
    <div class="nameplate-item"><label>Serial Number</label><span>${t.serialNumber}</span></div>
    <div class="nameplate-item"><label>MVA Rating</label><span>${t.mvaRating} MVA</span></div>
    <div class="nameplate-item"><label>Voltage (kV)</label><span>${t.kvPrimary}/${t.kvSecondary} kV</span></div>
  </div>

  <h2>Test Summary</h2>
  <div class="kpis">
    <div class="kpi"><div class="kpi-val">${total}</div><div class="kpi-label">Total Tests</div></div>
    <div class="kpi"><div class="kpi-val" style="color:#16a34a">${passed}</div><div class="kpi-label">Passed</div></div>
    <div class="kpi"><div class="kpi-val" style="color:#dc2626">${failed}</div><div class="kpi-label">Failed</div></div>
    <div class="kpi"><div class="kpi-val" style="color:#d97706">${condP}</div><div class="kpi-label">Conditional Pass</div></div>
  </div>

  ${total > 0 ? `
  <h2>Test Records — Summary Table</h2>
  <table>
    <thead>
      <tr>
        <th>Code</th><th>Date</th><th>Relay Type</th><th>Make / Model</th>
        <th>Protected Element</th><th>Method</th>
        <th>Op. Time (ms)</th><th>Exp. Time (ms)</th><th>Deviation</th>
        <th>Timing</th><th>Overall</th><th>Tested By</th><th>Witnessed By</th>
      </tr>
    </thead>
    <tbody>${summaryRows}</tbody>
  </table>

  <h2>Individual Test Details</h2>
  ${detailSections}
  ` : '<p style="color:#888">No test records found for this transformer.</p>'}

  <div class="footer">
    <span>Transformer: ${t.tagNumber} — ${t.serialNumber}</span>
    <span>Total Tests: ${total}</span>
    <span>Printed: ${new Date().toLocaleString('en-IN')}</span>
  </div>
</body>
</html>`;

    const win = window.open('', '_blank');
    if (!win) { toast('Popup blocked — please allow popups for this site', 'danger'); return; }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 400);
  }

  /* ── Public API ──────────────────────────────────────────────────────── */

  return {
    render,
    openAddModal,
    createTest,
    openEditModal,
    deleteTest,
    printTestReport,
    _toggleTimingFields,
    _toggleEditTimingFields,
    _updateDeviationLive,
    _updateEditDeviationLive,
  };

})();
