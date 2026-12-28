/**
 * views/testrecords.js — Add / view test records for a commissioning step
 *
 * v5 testing upgrade:
 *  - Per-type metadata (IEC/IEEE preset limits, units, standard refs, guidance)
 *  - Direction-aware auto-verdict (higher-is-better vs lower-is-better) with a
 *    ±5 % marginal band; suggested result can still be overridden
 *  - IR helpers: temperature correction to 20 °C (doubling per 10 K) and
 *    polarization-index computation from the 10-min reading
 *  - Instrument calibration validity check against the test date
 *  - Trend line vs the previous record of the same type in this work order
 */

const ViewTestRecords = (() => {

  /* dir: HIGHER = measured must be ≥ limit · LOWER = measured must be ≤ limit */
  const TEST_META = {
    PTR:           { label: 'PTR — Turns Ratio (error %)',        unit: '%',   dir: 'LOWER',  signed: true, limit: 0.5,  std: 'IEC 60076-1',
                     hint: 'Ratio error vs nameplate, worst tap; acceptance ±0.5 %' },
    SFRA:          { label: 'SFRA — Sweep Response (corr.)',      unit: 'CC',  dir: 'HIGHER', limit: 0.95, std: 'IEC 60076-18',
                     hint: 'Worst-band correlation coefficient vs baseline / sister unit' },
    DGA:           { label: 'DGA — Governing Gas (ppm)',          unit: 'ppm', dir: 'LOWER',  limit: null, std: 'IEC 60599 / IEEE C57.104',
                     hint: 'Screen the governing gas against its typical value; interpret rates, not levels alone' },
    IR:            { label: 'IR — Insulation Resistance',         unit: 'MΩ',  dir: 'HIGHER', limit: 1000, std: 'IEEE 43 practice',
                     hint: 'Enter oil/winding temp below — limits are quoted at 20 °C' },
    BDV:           { label: 'BDV — Oil Breakdown Voltage',        unit: 'kV',  dir: 'HIGHER', limit: 60,   std: 'IEC 60156',
                     hint: '2.5 mm gap, mean of 6 breakdowns; new oil ≥ 60 kV' },
    WTR:           { label: 'WTR — Winding Res. (divergence %)',  unit: '%',   dir: 'LOWER',  limit: 2,    std: 'IEC 60076-1',
                     hint: 'Max phase-to-phase divergence, temperature-corrected' },
    TAN_DELTA:     { label: 'Tan δ — Dissipation Factor (%)',     unit: '%',   dir: 'LOWER',  limit: 0.5,  std: 'IEC 60247 / IEC 60422',
                     hint: 'Correct to 20 °C using the unit’s own curve, not a generic table' },
    DC_RESISTANCE: { label: 'DC Resistance (deviation %)',        unit: '%',   dir: 'LOWER',  signed: true, limit: 2,    std: 'IEC 60076-1',
                     hint: 'Deviation vs factory / reference value at reference temperature' },
    CAPACITANCE:   { label: 'Capacitance (ΔC %)',                 unit: '%',   dir: 'LOWER',  signed: true, limit: 5,    std: 'IEEE C57.152',
                     hint: 'ΔC vs nameplate / fingerprint; any step change after work → investigate' },
  };
  const MARGINAL_BAND = 0.05;          // within ±5 % of the limit
  const CALIB_VALID_DAYS = 365;        // instrument calibration validity window

  let _ctx = null;                     // { stepId, workOrderId } for live handlers

  /* ── Evaluation helpers ─────────────────────────────────────────────── */

  function evaluate(type, measured, limit) {
    const meta = TEST_META[type];
    if (!meta || measured == null || limit == null || isNaN(measured) || isNaN(limit)) return null;
    const m = meta.signed ? Math.abs(measured) : measured;
    const band = Math.abs(limit) * MARGINAL_BAND;
    if (meta.dir === 'HIGHER') {
      if (m >= limit + band) return 'PASS';
      if (m >= limit - band) return 'MARGINAL';
      return 'FAIL';
    }
    if (m <= limit - band) return 'PASS';
    if (m <= limit + band) return 'MARGINAL';
    return 'FAIL';
  }

  /** IR corrected to 20 °C — resistance roughly halves per 10 K rise. */
  function correctIR20(measured, tempC) {
    if (measured == null || tempC == null || isNaN(measured) || isNaN(tempC)) return null;
    return measured * Math.pow(2, (tempC - 20) / 10);
  }

  function calibExpired(calibDate, testDate) {
    if (!calibDate || !testDate) return false;
    return (new Date(testDate) - new Date(calibDate)) / 86400000 > CALIB_VALID_DAYS;
  }

  /** Latest previous record of the same type across all steps of this work order. */
  function previousRecord(workOrderId, testType) {
    const stepIds = new Set(CommissioningSteps.byWorkOrder(workOrderId).map(s => s.id));
    return TestRecords.all()
      .filter(r => stepIds.has(r.stepId) && r.testType === testType)
      .sort((a, b) => (b.conductedAt || '').localeCompare(a.conductedAt || ''))[0] || null;
  }

  /* ── Live form handlers ─────────────────────────────────────────────── */

  function _el(n) { return document.querySelector(`#test-form [name="${n}"]`); }

  function onTypeChange() {
    const type = _el('testType')?.value;
    const meta = TEST_META[type];
    if (!meta) return;
    const unitEl = _el('unit'), limitEl = _el('standardLimit'), stdEl = _el('standardRef');
    if (unitEl && !unitEl.dataset.touched)   unitEl.value = meta.unit;
    if (limitEl && !limitEl.dataset.touched) limitEl.value = meta.limit ?? '';
    if (stdEl && !stdEl.dataset.touched)     stdEl.value = meta.std;
    const hint = document.getElementById('tr-type-hint');
    if (hint) hint.textContent = `${meta.dir === 'HIGHER' ? 'Higher is better' : 'Lower is better'} · ${meta.hint}`;
    const irBlock = document.getElementById('tr-ir-helpers');
    if (irBlock) irBlock.style.display = (type === 'IR') ? '' : 'none';
    // trend vs previous record of this type
    const trendEl = document.getElementById('tr-trend');
    if (trendEl && _ctx) {
      const prev = previousRecord(_ctx.workOrderId, type);
      if (prev && prev.measuredValue != null) {
        trendEl.innerHTML = `Previous ${esc(type)}: <strong>${prev.measuredValue} ${esc(prev.unit || '')}</strong>` +
          ` on ${new Date(prev.conductedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}` +
          ` (${esc(prev.resultStatus || '—')})`;
        trendEl.style.display = '';
        trendEl.dataset.prevValue = prev.measuredValue;
      } else {
        trendEl.style.display = 'none';
        delete trendEl.dataset.prevValue;
      }
    }
    recalc();
  }

  function recalc() {
    const type     = _el('testType')?.value;
    const meta     = TEST_META[type] || {};
    const measured = parseFloat(_el('measuredValue')?.value);
    const limit    = parseFloat(_el('standardLimit')?.value);
    const temp     = parseFloat(_el('oilTempC')?.value);
    const ir10     = parseFloat(_el('ir10min')?.value);

    // IR: temperature correction + PI
    let effective = isNaN(measured) ? null : measured;
    const corrEl = document.getElementById('tr-corrected');
    if (corrEl) {
      if (type === 'IR' && effective != null && !isNaN(temp)) {
        const corr = correctIR20(effective, temp);
        corrEl.textContent = `Corrected to 20 °C: ${corr >= 100 ? Math.round(corr) : corr.toFixed(1)} ${_el('unit')?.value || 'MΩ'} (doubling per 10 K)`;
        corrEl.style.display = '';
        effective = corr;                          // judge IR against 20 °C limits
      } else corrEl.style.display = 'none';
    }
    const piEl = document.getElementById('tr-pi');
    if (piEl) {
      if (type === 'IR' && !isNaN(measured) && !isNaN(ir10) && measured > 0) {
        const pi = ir10 / measured;
        const piVerdict = pi >= 2 ? 'good' : pi >= 1.3 ? 'acceptable' : 'investigate (moisture / tracking)';
        piEl.textContent = `PI = ${pi.toFixed(2)} — ${piVerdict} (≥ 1.3–2 expected)`;
        piEl.style.display = '';
      } else piEl.style.display = 'none';
    }

    // auto-verdict
    const verdict = evaluate(type, effective, isNaN(limit) ? (meta.limit ?? null) : limit);
    const box = document.getElementById('tr-verdict');
    const sel = _el('resultStatus');
    if (box) {
      if (verdict) {
        const color = verdict === 'PASS' ? 'var(--green-600)' : verdict === 'FAIL' ? 'var(--red-600)' : '#b45309';
        box.innerHTML = `Suggested result: <strong style="color:${color}">${verdict}</strong>` +
          ` <span style="color:var(--gray-500)">(${meta.dir === 'HIGHER' ? '≥' : '≤'} limit, ±5 % marginal band${type === 'IR' ? ', 20 °C-corrected' : ''})</span>`;
        box.style.display = '';
        if (sel && !sel.dataset.touched) sel.value = verdict;
      } else box.style.display = 'none';
    }

    // calibration validity
    const calibEl = document.getElementById('tr-calib-warn');
    if (calibEl) {
      const expired = calibExpired(_el('calibrationDate')?.value, _el('conductedAt')?.value);
      calibEl.style.display = expired ? '' : 'none';
    }

    // trend delta
    const trendEl = document.getElementById('tr-trend');
    if (trendEl && trendEl.dataset.prevValue && !isNaN(measured)) {
      const prev = parseFloat(trendEl.dataset.prevValue);
      if (prev) {
        const d = ((measured - prev) / Math.abs(prev)) * 100;
        const base = trendEl.innerHTML.split(' · Δ')[0];
        trendEl.innerHTML = base + ` · Δ <strong>${d >= 0 ? '+' : ''}${d.toFixed(1)} %</strong> vs previous`;
      }
    }
  }

  /* ── Modal ──────────────────────────────────────────────────────────── */

  function openAdd(stepId, workOrderId) {
    const u = Auth.currentUser();
    _ctx = { stepId, workOrderId };
    Modal.open('Add Test Result', `
      <form id="test-form">
        <div class="form-row">
          <div class="form-group">
            <label for="testrecords-testType-1">Test Type *</label>
            <select name="testType" required data-csp-onchange="ViewTestRecords._onTypeChange()" id="testrecords-testType-1">
              ${Object.entries(TEST_META).map(([k, m]) => `<option value="${k}">${m.label}</option>`).join('')}
            </select>
            <div id="tr-type-hint" class="form-hint"></div>
          </div>
          <div class="form-group">
            <label for="testrecords-conductedAt-2">Date Conducted *</label>
            <input name="conductedAt" type="date" required value="${new Date().toISOString().slice(0,10)}"
                   data-csp-oninput="ViewTestRecords._recalc()" id="testrecords-conductedAt-2">
          </div>
        </div>

        <div id="tr-trend" style="display:none;font-size:.78rem;color:var(--gray-500);background:var(--gray-50);
             border:1px solid var(--gray-200);border-radius:6px;padding:.45rem .6rem;margin-bottom:.75rem"></div>

        <div class="form-row-3">
          <div class="form-group">
            <label for="testrecords-measuredValue-3">Measured Value</label>
            <input name="measuredValue" type="number" step="any" placeholder="e.g. 74"
                   data-csp-oninput="ViewTestRecords._recalc()" id="testrecords-measuredValue-3">
            <div id="tr-corrected" class="form-hint" style="display:none;color:var(--brand-600);font-weight:600"></div>
          </div>
          <div class="form-group">
            <label for="testrecords-standardLimit-4">Acceptance Limit</label>
            <input name="standardLimit" type="number" step="any" placeholder="preset per type"
                   data-csp-oninput="this.dataset.touched=1;ViewTestRecords._recalc()" id="testrecords-standardLimit-4">
          </div>
          <div class="form-group">
            <label for="testrecords-unit-5">Unit</label>
            <input name="unit" placeholder="kV, GΩ, %…" data-csp-oninput="this.dataset.touched=1" id="testrecords-unit-5">
          </div>
        </div>

        <div id="tr-ir-helpers" style="display:none">
          <div class="form-row">
            <div class="form-group">
              <label for="testrecords-oilTempC-6">Oil / Winding Temp (°C)</label>
              <input name="oilTempC" type="number" step="any" placeholder="for 20 °C correction"
                     data-csp-oninput="ViewTestRecords._recalc()" id="testrecords-oilTempC-6">
            </div>
            <div class="form-group">
              <label for="testrecords-ir10min-7">IR at 10 min (same unit)</label>
              <input name="ir10min" type="number" step="any" placeholder="for PI (measured value = 1-min IR)"
                     data-csp-oninput="ViewTestRecords._recalc()" id="testrecords-ir10min-7">
              <div id="tr-pi" class="form-hint" style="display:none;color:var(--brand-600);font-weight:600"></div>
            </div>
          </div>
        </div>

        <div id="tr-verdict" style="display:none;font-size:.82rem;background:var(--gray-50);border:1px solid var(--gray-200);
             border-radius:6px;padding:.5rem .65rem;margin-bottom:.75rem"></div>

        <div class="form-group">
          <label for="testrecords-resultStatus-8">Result *</label>
          <select name="resultStatus" required data-csp-onchange="this.dataset.touched=1" id="testrecords-resultStatus-8">
            <option>PASS</option><option>FAIL</option><option>MARGINAL</option>
          </select>
          <div class="form-hint">Auto-filled from the evaluation above — override only with justification in the notes.</div>
        </div>
        <div class="form-group">
          <label for="testrecords-rawData-9">Raw Data / Notes (JSON or text)</label>
          <textarea name="rawData" placeholder='{"readings":[74,72], "standard":"IEC 60156"}' id="testrecords-rawData-9"></textarea>
        </div>

        <div class="form-section-title" style="font-size:.75rem;color:var(--gray-500);text-transform:uppercase;letter-spacing:.05em;font-weight:600;padding:.25rem 0">Instrument &amp; Conditions</div>
        <div class="form-row">
          <div class="form-group">
            <label for="testrecords-testInstrument-10">Test Instrument</label>
            <input name="testInstrument" placeholder="e.g. Megger MIT1025, Omicron CPC100" id="testrecords-testInstrument-10">
          </div>
          <div class="form-group">
            <label for="testrecords-instrumentSerial-11">Instrument Serial No.</label>
            <input name="instrumentSerial" placeholder="e.g. UK/MIT/1025-001" style="font-family:monospace" id="testrecords-instrumentSerial-11">
          </div>
        </div>
        <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
          <div class="form-group">
            <label for="testrecords-calibrationDate-12">Calibration Date</label>
            <input name="calibrationDate" type="date" data-csp-oninput="ViewTestRecords._recalc()" id="testrecords-calibrationDate-12">
            <div id="tr-calib-warn" class="form-hint" style="display:none;color:var(--red-600);font-weight:600">
              ⚠ Calibration older than 12 months at test date — result may be challenged.
            </div>
          </div>
          <div class="form-group">
            <label for="testrecords-ambientTempC-13">Ambient Temp (°C)</label>
            <input name="ambientTempC" type="number" step="any" placeholder="e.g. 28" id="testrecords-ambientTempC-13">
          </div>
          <div class="form-group">
            <label for="testrecords-humidityPct-14">Humidity (%)</label>
            <input name="humidityPct" type="number" step="any" min="0" max="100" placeholder="e.g. 65" id="testrecords-humidityPct-14">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="testrecords-testVoltageKv-15">Test Voltage (kV)</label>
            <input name="testVoltageKv" type="number" step="any" min="0" placeholder="e.g. 132" id="testrecords-testVoltageKv-15">
          </div>
          <div class="form-group">
            <label for="testrecords-testFrequencyHz-16">Test Frequency (Hz)</label>
            <input name="testFrequencyHz" type="number" step="any" min="0" placeholder="e.g. 50" id="testrecords-testFrequencyHz-16">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="testrecords-witnessedBy-17">Witnessed By</label>
            <input name="witnessedBy" placeholder="Name of witness / client representative" id="testrecords-witnessedBy-17">
          </div>
          <div class="form-group">
            <label for="testrecords-standardRef-18">Standard Reference</label>
            <input name="standardRef" placeholder="preset per type" data-csp-oninput="this.dataset.touched=1" id="testrecords-standardRef-18">
          </div>
        </div>
        <div class="form-group" style="display:flex;align-items:center;gap:.5rem">
          <input type="checkbox" name="retestRequired" id="retest-cb" style="width:auto">
          <label for="retest-cb" style="margin:0;cursor:pointer;font-weight:normal">Retest Required</label>
        </div>
        <div class="form-group">
          <label for="testrecords-testNotes-19">Additional Notes</label>
          <textarea name="testNotes" rows="2" placeholder="Observations, deviations, override justification…" id="testrecords-testNotes-19"></textarea>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Test Record</button>
        </div>
      </form>
    `);

    onTypeChange();   // apply presets for the initially selected type

    document.getElementById('test-form').addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      let raw = {};
      try { raw = JSON.parse(fd.get('rawData')); } catch { raw = { notes: fd.get('rawData') }; }

      const num = k => { const x = parseFloat(fd.get(k)); return isNaN(x) ? null : x; };
      const type      = fd.get('testType');
      const measured = parseFloat(fd.get('measuredValue'));
      const limit     = parseFloat(fd.get('standardLimit'));
      const oilTemp   = parseFloat(fd.get('oilTempC'));
      const ir10      = parseFloat(fd.get('ir10min'));
      const corrected = (type === 'IR') ? correctIR20(isNaN(measured) ? null : measured, isNaN(oilTemp) ? null : oilTemp) : null;
      const autoVerdict = evaluate(type, corrected ?? (isNaN(measured) ? null : measured), isNaN(limit) ? null : limit);
      const chosen    = fd.get('resultStatus');
      const expired   = calibExpired(fd.get('calibrationDate'), fd.get('conductedAt'));

      if (isNaN(measured) && chosen === 'PASS' && !(fd.get('testNotes') || '').trim()) {
        toast('Enter a measured value, or explain in the notes why none is recorded.', 'warning', 5000);
        return;
      }
      if (expired && !window.confirm('The instrument calibration is older than 12 months at the test date. Save anyway?')) return;
      if (autoVerdict && chosen !== autoVerdict && !(fd.get('testNotes') || '').trim()) {
        toast(`Result overrides the ${autoVerdict} evaluation — add a justification note.`, 'warning', 5000);
        return;
      }

      TestRecords.create({
        stepId,
        workOrderId,
        testType:       type,
        conductedById:  u.id,
        conductedAt:    fd.get('conductedAt') ? new Date(fd.get('conductedAt')).toISOString() : now(),
        rawDataJson:    raw,
        resultStatus:   chosen,
        measuredValue:  isNaN(measured) ? null : measured,
        standardLimit:  isNaN(limit) ? null : limit,
        unit:           fd.get('unit') || null,
        attachmentUrls: [],
        /* v5 testing upgrade */
        autoVerdict:          autoVerdict || null,
        verdictOverridden:    !!(autoVerdict && chosen !== autoVerdict),
        oilTempC:             isNaN(oilTemp) ? null : oilTemp,
        correctedValue20C:    corrected != null ? Math.round(corrected * 100) / 100 : null,
        ir10minValue:         isNaN(ir10) ? null : ir10,
        polarizationIndex:    (type === 'IR' && !isNaN(measured) && !isNaN(ir10) && measured > 0)
                                ? Math.round((ir10 / measured) * 100) / 100 : null,
        calibrationExpiredAtTest: expired,
        /* instrument & conditions */
        testInstrument:   fd.get('testInstrument')   || null,
        instrumentSerial: fd.get('instrumentSerial') || null,
        calibrationDate:  fd.get('calibrationDate') ? new Date(fd.get('calibrationDate')).toISOString() : null,
        ambientTempC:     num('ambientTempC'),
        humidityPct:      num('humidityPct'),
        testVoltageKv:    num('testVoltageKv'),
        testFrequencyHz:  num('testFrequencyHz'),
        witnessedBy:      fd.get('witnessedBy')   || null,
        standardRef:      fd.get('standardRef')   || null,
        retestRequired:   !!fd.get('retestRequired'),
        testNotes:        fd.get('testNotes')     || null,
      }, u.id);
      Modal.close();
      toast(autoVerdict ? `Test record saved — ${chosen}${chosen !== autoVerdict ? ' (override logged)' : ''}` : 'Test record saved', 'success');
      ViewCommissioning.renderStep(workOrderId, stepId);
    });
  }

  return { openAdd, _onTypeChange: onTypeChange, _recalc: recalc,
           evaluate, correctIR20, TEST_META };
})();
