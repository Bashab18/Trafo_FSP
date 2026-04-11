/**
 * views/testrecords.js — Add / view test records for a commissioning step
 */

const ViewTestRecords = (() => {

  const TEST_TYPES = ['PTR','SFRA','DGA','IR','BDV','WTR','TAN_DELTA','DC_RESISTANCE','CAPACITANCE'];

  function openAdd(stepId, workOrderId) {
    const u = Auth.currentUser();
    Modal.open('Add Test Result', `
      <form id="test-form">
        <div class="form-row">
          <div class="form-group">
            <label>Test Type *</label>
            <select name="testType" required>
              ${TEST_TYPES.map(t => `<option>${t}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Date Conducted *</label>
            <input name="conductedAt" type="date" required value="${new Date().toISOString().slice(0,10)}">
          </div>
        </div>
        <div class="form-row-3">
          <div class="form-group">
            <label>Measured Value</label>
            <input name="measuredValue" type="number" step="any" placeholder="e.g. 74">
          </div>
          <div class="form-group">
            <label>Standard Limit</label>
            <input name="standardLimit" type="number" step="any" placeholder="e.g. 60">
          </div>
          <div class="form-group">
            <label>Unit</label>
            <input name="unit" placeholder="kV, GΩ, %…">
          </div>
        </div>
        <div class="form-group">
          <label>Result *</label>
          <select name="resultStatus" required>
            <option>PASS</option><option>FAIL</option><option>MARGINAL</option>
          </select>
        </div>
        <div class="form-group">
          <label>Raw Data / Notes (JSON or text)</label>
          <textarea name="rawData" placeholder='{"readings":[74,72], "standard":"IEC 60156"}'></textarea>
        </div>
        <div class="form-section-title" style="font-size:.75rem;color:var(--gray-500);text-transform:uppercase;letter-spacing:.05em;font-weight:600;padding:.25rem 0">Instrument &amp; Conditions</div>
        <div class="form-row">
          <div class="form-group">
            <label>Test Instrument</label>
            <input name="testInstrument" placeholder="e.g. Megger MIT1025, Omicron CPC100">
          </div>
          <div class="form-group">
            <label>Instrument Serial No.</label>
            <input name="instrumentSerial" placeholder="e.g. UK/MIT/1025-001" style="font-family:monospace">
          </div>
        </div>
        <div class="form-row" style="grid-template-columns:1fr 1fr 1fr">
          <div class="form-group">
            <label>Calibration Date</label>
            <input name="calibrationDate" type="date">
          </div>
          <div class="form-group">
            <label>Ambient Temp (°C)</label>
            <input name="ambientTempC" type="number" step="any" placeholder="e.g. 28">
          </div>
          <div class="form-group">
            <label>Humidity (%)</label>
            <input name="humidityPct" type="number" step="any" min="0" max="100" placeholder="e.g. 65">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Test Voltage (kV)</label>
            <input name="testVoltageKv" type="number" step="any" min="0" placeholder="e.g. 132">
          </div>
          <div class="form-group">
            <label>Test Frequency (Hz)</label>
            <input name="testFrequencyHz" type="number" step="any" min="0" placeholder="e.g. 50">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Witnessed By</label>
            <input name="witnessedBy" placeholder="Name of witness / client representative">
          </div>
          <div class="form-group">
            <label>Standard Reference</label>
            <input name="standardRef" placeholder="e.g. IEC 60156, IEEE C57.12.90">
          </div>
        </div>
        <div class="form-group" style="display:flex;align-items:center;gap:.5rem">
          <input type="checkbox" name="retestRequired" id="retest-cb" style="width:auto">
          <label for="retest-cb" style="margin:0;cursor:pointer;font-weight:normal">Retest Required</label>
        </div>
        <div class="form-group">
          <label>Additional Notes</label>
          <textarea name="testNotes" rows="2" placeholder="Observations, deviations, special conditions…"></textarea>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Test Record</button>
        </div>
      </form>
    `);
    document.getElementById('test-form').addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      let raw = {};
      try { raw = JSON.parse(fd.get('rawData')); } catch { raw = { notes: fd.get('rawData') }; }
      TestRecords.create({
        stepId,
        testType:       fd.get('testType'),
        conductedById:  u.id,
        conductedAt:    fd.get('conductedAt') ? new Date(fd.get('conductedAt')).toISOString() : now(),
        rawDataJson:    raw,
        resultStatus:   fd.get('resultStatus'),
        measuredValue:  parseFloat(fd.get('measuredValue')) || null,
        standardLimit:  parseFloat(fd.get('standardLimit')) || null,
        unit:           fd.get('unit') || null,
        attachmentUrls: [],
        testInstrument:   fd.get('testInstrument')   || null,
        instrumentSerial: fd.get('instrumentSerial') || null,
        calibrationDate:  fd.get('calibrationDate') ? new Date(fd.get('calibrationDate')).toISOString() : null,
        ambientTempC:     parseFloat(fd.get('ambientTempC'))   || null,
        humidityPct:      parseFloat(fd.get('humidityPct'))    || null,
        testVoltageKv:    parseFloat(fd.get('testVoltageKv'))  || null,
        testFrequencyHz:  parseFloat(fd.get('testFrequencyHz'))|| null,
        witnessedBy:      fd.get('witnessedBy')   || null,
        standardRef:      fd.get('standardRef')   || null,
        retestRequired:   !!fd.get('retestRequired'),
        testNotes:        fd.get('testNotes')     || null,
      }, u.id);
      Modal.close();
      toast('Test record saved', 'success');
      ViewCommissioning.renderStep(workOrderId, stepId);
    });
  }

  return { openAdd };
})();
