/**
 * views/loadingguide.js — Transformer Thermal Loading Guide
 *
 * Implements the IEC 60076-7 thermal model to calculate top-oil temperature,
 * hotspot temperature, aging acceleration factor V, and loss of life (LOL).
 * Supports normal and emergency loading scenarios.
 *
 * Table: loadingCalculations
 * Route: /loadingguide
 * Standards: IEC 60076-7, IEEE C57.91
 */

const ViewLoadingGuide = globalThis.ViewLoadingGuide = (() => {

  /* ── IEC 60076-7 Thermal constants by cooling type ──────────────────── */

  const COOLING_DEFAULTS = {
    ONAN: { tauO: 210, x: 0.8, y: 1.3, deltaTheta_or: 55, deltaTheta_hr: 23, H: 1.3, R: 6.0 },
    ONAF: { tauO: 150, x: 0.8, y: 1.3, deltaTheta_or: 45, deltaTheta_hr: 23, H: 1.3, R: 6.0 },
    OFAF: { tauO:  90, x: 1.0, y: 1.3, deltaTheta_or: 40, deltaTheta_hr: 23, H: 1.3, R: 6.0 },
    OFWF: { tauO:  90, x: 1.0, y: 1.3, deltaTheta_or: 40, deltaTheta_hr: 23, H: 1.3, R: 6.0 },
    ODAF: { tauO:  90, x: 1.0, y: 2.0, deltaTheta_or: 40, deltaTheta_hr: 23, H: 1.3, R: 6.0 },
  };

  const COOLING_TYPES   = ['ONAN', 'ONAF', 'OFAF', 'OFWF', 'ODAF'];
  const NORMAL_LIFE_HRS = 200000; // IEC 60076-7 Clause 3

  /* ── IEC 60076-7 Thermal model ──────────────────────────────────────── */

  /**
   * Top oil temperature:
   *   θ_o = θ_a + Δθ_or × ((K²R + 1) / (R + 1))^x
   */
  function calcTopOilTemp(theta_a, K, R, deltaTheta_or, x) {
    const rise = deltaTheta_or * Math.pow((K * K * R + 1) / (R + 1), x);
    return theta_a + rise;
  }

  function calcTopOilRise(K, R, deltaTheta_or, x) {
    return deltaTheta_or * Math.pow((K * K * R + 1) / (R + 1), x);
  }

  /**
   * Hotspot temperature:
   *   θ_h = θ_o + H × Δθ_hr × K^y
   */
  function calcHotspotTemp(theta_o, H, deltaTheta_hr, K, y) {
    return theta_o + H * deltaTheta_hr * Math.pow(K, y);
  }

  /**
   * Aging acceleration factor (IEC 60076-7 Eq. 8):
   *   V = 2^((θ_h − 98) / 6)
   * Reference hotspot: 98°C
   */
  function calcAgingFactor(theta_h) {
    return Math.pow(2, (theta_h - 98) / 6);
  }

  /**
   * Loss of life per period:
   *   LOL = V × t  (pu-hours)
   */
  function calcLOL(V, hours) {
    return V * hours;
  }

  /* ── Assessment text ────────────────────────────────────────────────── */

  function assessmentText(theta_h) {
    if (theta_h < 98)  return { text: 'Normal loading — no accelerated aging', cls: 'badge-green',  color: '#16a34a' };
    if (theta_h < 120) return { text: 'Moderate aging — monitor closely',       cls: 'badge-yellow', color: '#d97706' };
    return               { text: 'High aging — limit duration',                 cls: 'badge-red',    color: '#dc2626' };
  }

  function hotspotColor(theta_h) {
    if (theta_h < 98)  return '#16a34a';
    if (theta_h < 120) return '#d97706';
    return '#dc2626';
  }

  /* ── Compute full results object ────────────────────────────────────── */

  function computeResults(p) {
    const { theta_a, K, R, deltaTheta_or, deltaTheta_hr, H, x, y, hours, emergencyEnabled,
            K_emg, hours_emg } = p;

    const topOilRise = calcTopOilRise(K, R, deltaTheta_or, x);
    const theta_o    = theta_a + topOilRise;
    const theta_h    = calcHotspotTemp(theta_o, H, deltaTheta_hr, K, y);
    const V          = calcAgingFactor(theta_h);
    const LOL        = calcLOL(V, hours);

    let emgHotspot = null, emgV = null, emgLOL = null, totalLOL = LOL;
    if (emergencyEnabled && K_emg && hours_emg) {
      const emgTopOilRise = calcTopOilRise(K_emg, R, deltaTheta_or, x);
      const emgTheta_o    = theta_a + emgTopOilRise;
      emgHotspot = calcHotspotTemp(emgTheta_o, H, deltaTheta_hr, K_emg, y);
      emgV       = calcAgingFactor(emgHotspot);
      emgLOL     = calcLOL(emgV, hours_emg);
      totalLOL   = LOL + emgLOL;
    }

    const assess = assessmentText(theta_h);

    return { topOilRise, theta_o, theta_h, V, LOL, emgHotspot, emgV, emgLOL, totalLOL, assess };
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

  function _allCalcs() {
    return DB.all('loadingCalculations').sort((a, b) =>
      (b.calcDate || '').localeCompare(a.calcDate || ''));
  }

  function _resultsOf(c) {
    if (c.results) return c.results;
    if (c.hotspotTempC == null) return null;
    return { topOilRise: c.topOilRiseDegC, theta_o: c.topOilTempC, theta_h: c.hotspotTempC, V: c.agingFactor, LOL: c.lolPuHrs, totalLOL: c.lolPuHrs };
  }

  function _nextCode() {
    const all  = DB.all('loadingCalculations');
    const nums = all
      .map(r => parseInt((r.code || '').replace('LG-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'LG-' + String(next).padStart(3, '0');
  }

  /* ── Main render ────────────────────────────────────────────────────── */

  function render() {
    setBreadcrumb([{ label: 'Thermal Loading Guide' }]);

    const calcs        = _allCalcs();
    const transformers = DB.all('transformers');

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Transformer Thermal Loading Guide</div>
          <div class="page-sub">IEC 60076-7 / IEEE C57.91 — Hotspot, Aging Factor &amp; Loss of Life</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewLoadingGuide.openCalcModal()`}">+ New Thermal Calculation</button>
        </div>
      </div>

      <!-- Info banner -->
      <div class="info-banner csp-style-3ffdc92604">
        IEC 60076-7 normal insulation life: <strong>${NORMAL_LIFE_HRS.toLocaleString()} hours</strong> at 98°C hotspot (Clause 3).
        Reference hotspot temperature: <strong>98°C</strong>.
      </div>

      <!-- Saved calculations table -->
      <div class="card csp-style-51c24293e9">
        <div class="csp-style-8237339bf6">
          <div class="csp-style-ed6db4dff7">Saved Calculations (${calcs.length})</div>
        </div>
        ${calcs.length === 0
          ? `<div class="csp-style-bb36163196"><div class="empty-state"><p>No thermal calculations saved yet. Run a new calculation above.</p></div></div>`
          : `<div class="csp-style-0ddf068bfb">
               <table class="table table-zebra">
                 <thead><tr>
                   <th>Date</th>
                   <th>Code</th>
                   <th>Transformer</th>
                   <th>Cooling</th>
                   <th>K (pu)</th>
                   <th>Ambient (°C)</th>
                   <th>Hotspot (°C)</th>
                   <th>V Factor</th>
                   <th>LOL (pu-hrs)</th>
                   <th>Assessment</th>
                   <th>Actions</th>
                 </tr></thead>
                 <tbody>
                   ${calcs.map(c => {
                     const tf     = DB.find('transformers', c.transformerId);
                     const cr     = _resultsOf(c);
                     const rs     = cr && Number.isFinite(cr.theta_h) && Number.isFinite(cr.V) && Number.isFinite(cr.LOL) ? cr : null;
                     const assess = assessmentText(rs ? rs.theta_h : 0);
                     return `<tr>
                       <td class="csp-style-7b404b4179">${_fmtDate(c.calcDate)}</td>
                       <td class="csp-style-036b5a8d57">${c.code || '—'}</td>
                       <td class="csp-style-02a2d333e2">${tf ? tf.tagNumber : '—'}</td>
                       <td><span class="chip">${c.coolingType || '—'}</span></td>
                       <td class="csp-style-54c2afb7ba">${c.K != null ? c.K.toFixed(2) : '—'}</td>
                       <td class="csp-style-54c2afb7ba">${c.theta_a != null ? c.theta_a : '—'}</td>
                       <td data-csp-style="text-align:right;font-weight:700;color:${rs ? hotspotColor(rs.theta_h) : 'inherit'}">${rs ? rs.theta_h.toFixed(1) + '°C' : '—'}</td>
                       <td class="csp-style-54c2afb7ba">${rs ? rs.V.toFixed(3) : '—'}</td>
                       <td class="csp-style-54c2afb7ba">${rs ? rs.LOL.toFixed(3) : '—'}</td>
                       <td><span class="badge ${rs ? assess.cls : 'badge-gray'} csp-style-0da13144de">${rs ? (rs.theta_h < 98 ? 'Normal' : rs.theta_h < 120 ? 'Moderate' : 'High') : '—'}</span></td>
                       <td>
                         <div class="csp-style-e81a0b93b6">
                           <button class="btn btn-sm" data-csp-onclick="${sealDelegatedAction`ViewLoadingGuide.viewDetail('${c.id}')`}">Detail</button>
                           ${Auth.canDo('manageProjects') && Auth.canDelete(c) ? `<button class="btn btn-sm btn-danger" data-csp-onclick="${sealDelegatedAction`ViewLoadingGuide.deleteCalc('${c.id}')`}">Del</button>` : ''}
                         </div>
                       </td>
                     </tr>`;
                   }).join('')}
                 </tbody>
               </table>
             </div>`}
      </div>

      <!-- IEC 60076-7 Reference -->
      <div class="card">
        <div class="csp-style-ec3c7d8adc">IEC 60076-7 Loading Capability Limits</div>
        <div class="csp-style-3c409baa37">
          <table class="table">
            <thead><tr>
              <th>Loading Condition</th>
              <th>Max Hotspot (°C)</th>
              <th>Max Top Oil (°C)</th>
              <th>Max K (pu)</th>
            </tr></thead>
            <tbody>
              <tr>
                <td>Normal service (continuous)</td>
                <td class="csp-style-91a87015f4"><span class="badge badge-green">98</span></td>
                <td class="csp-style-91a87015f4">105</td>
                <td class="csp-style-91a87015f4">1.0</td>
              </tr>
              <tr>
                <td>Long-time emergency</td>
                <td class="csp-style-91a87015f4"><span class="badge badge-yellow">120</span></td>
                <td class="csp-style-91a87015f4">115</td>
                <td class="csp-style-91a87015f4">1.5</td>
              </tr>
              <tr>
                <td>Short-time emergency</td>
                <td class="csp-style-91a87015f4"><span class="badge badge-red">140</span></td>
                <td class="csp-style-91a87015f4">115</td>
                <td class="csp-style-91a87015f4">1.8</td>
              </tr>
              <tr>
                <td>Distribution transformers</td>
                <td class="csp-style-91a87015f4"><span class="badge badge-red">140</span></td>
                <td class="csp-style-91a87015f4">105</td>
                <td class="csp-style-91a87015f4">—</td>
              </tr>
            </tbody>
          </table>
          <div class="csp-style-54611f486b">
            Normal insulation life: <strong>${NORMAL_LIFE_HRS.toLocaleString()} hours</strong> at 98°C hotspot — IEC 60076-7 Clause 3.
            Aging acceleration V = 2^((θ_h − 98)/6).
          </div>
        </div>
      </div>
    `);
  }

  /* ── New Calculation Modal ──────────────────────────────────────────── */

  function openCalcModal(prefillData) {
    if (!Auth.canDo('accessTesting')) { toast('You do not have permission to create thermal calculations', 'danger'); return; }
    const transformers = DB.all('transformers');
    const p = prefillData || {};

    Modal.open('New Thermal Calculation — IEC 60076-7', `
      <form id="lg-form" data-csp-onsubmit="${sealDelegatedAction`ViewLoadingGuide.submitCalc(event)`}">

        <div class="section-heading">Transformer Data</div>

        <div class="csp-style-f1117a4a4f">
          <div class="form-group">
            <label for="lg-transformer">Transformer *</label>
            <select id="lg-transformer" required data-csp-onchange="${sealDelegatedAction`ViewLoadingGuide.onTransformerChange()`}">
              <option value="">Select transformer</option>
              ${transformers.map(t => `<option value="${t.id}" ${p.transformerId===t.id?'selected':''}>${t.tagNumber}${t.mvaRating?' — '+t.mvaRating+' MVA':''}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="lg-date">Calculation Date</label>
            <input id="lg-date" type="date" value="${p.calcDate || _today()}">
          </div>
        </div>

        <div class="csp-style-02c5db5b66">
          <div class="form-group">
            <label for="lg-mva">MVA Rating</label>
            <input id="lg-mva" type="number" step="any" placeholder="Auto-filled" value="${p.mvaRating || ''}">
          </div>
          <div class="form-group">
            <label for="lg-cooling">Cooling Type</label>
            <select id="lg-cooling" data-csp-onchange="${sealDelegatedAction`ViewLoadingGuide.onCoolingChange()`}">
              ${COOLING_TYPES.map(c => `<option value="${c}" ${(p.coolingType||'ONAN')===c?'selected':''}>${c}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="lg-tauo">Oil Time Constant τ_o (min)</label>
            <input id="lg-tauo" type="number" step="1" value="${p.tauO || COOLING_DEFAULTS.ONAN.tauO}" placeholder="210">
          </div>
        </div>

        <div class="csp-style-02c5db5b66">
          <div class="form-group">
            <label for="lg-dtor">Rated Top Oil Rise Δθ_or (°C)</label>
            <input id="lg-dtor" type="number" step="any" value="${p.deltaTheta_or || COOLING_DEFAULTS.ONAN.deltaTheta_or}" data-csp-oninput="${sealDelegatedAction`ViewLoadingGuide.liveCalc()`}">
          </div>
          <div class="form-group">
            <label for="lg-dthr">Rated HS Gradient Δθ_hr (°C)</label>
            <input id="lg-dthr" type="number" step="any" value="${p.deltaTheta_hr || COOLING_DEFAULTS.ONAN.deltaTheta_hr}" data-csp-oninput="${sealDelegatedAction`ViewLoadingGuide.liveCalc()`}">
          </div>
          <div class="form-group">
            <label for="lg-H">Hot Spot Factor H</label>
            <input id="lg-H" type="number" step="any" value="${p.H || COOLING_DEFAULTS.ONAN.H}" data-csp-oninput="${sealDelegatedAction`ViewLoadingGuide.liveCalc()`}">
          </div>
        </div>

        <div class="csp-style-f1117a4a4f">
          <div class="form-group">
            <label for="lg-R">Loss Ratio R (load loss / no-load loss)</label>
            <input id="lg-R" type="number" step="any" value="${p.R || COOLING_DEFAULTS.ONAN.R}" data-csp-oninput="${sealDelegatedAction`ViewLoadingGuide.liveCalc()`}">
          </div>
          <div class="form-group">
            <label class="csp-style-bf74c10e48" for="lg-x">Exponents (auto by cooling)</label>
            <div class="csp-style-80cb878caf">
              <input class="csp-style-ec6626e1ed" id="lg-x" type="number" step="any" value="${p.x || COOLING_DEFAULTS.ONAN.x}" placeholder="x" data-csp-oninput="${sealDelegatedAction`ViewLoadingGuide.liveCalc()`}">
              <input class="csp-style-ec6626e1ed" id="lg-y" type="number" step="any" value="${p.y || COOLING_DEFAULTS.ONAN.y}" placeholder="y" data-csp-oninput="${sealDelegatedAction`ViewLoadingGuide.liveCalc()`}">
              <span class="csp-style-ff156bbf67">x (top oil), y (winding)</span>
            </div>
          </div>
        </div>

        <div class="section-heading csp-style-b310ca1dcf">Operating Conditions</div>

        <div class="csp-style-02c5db5b66">
          <div class="form-group">
            <label for="lg-theta-a">Ambient Temp θ_a (°C) *</label>
            <input id="lg-theta-a" type="number" step="any" required placeholder="e.g. 35" value="${p.theta_a || ''}" data-csp-oninput="${sealDelegatedAction`ViewLoadingGuide.liveCalc()`}">
          </div>
          <div class="form-group">
            <label for="lg-K">Load Factor K (pu) *</label>
            <input id="lg-K" type="number" step="any" min="0" max="2" required placeholder="e.g. 0.85" value="${p.K || ''}" data-csp-oninput="${sealDelegatedAction`ViewLoadingGuide.liveCalc()`}">
          </div>
          <div class="form-group">
            <label for="lg-hours">Operating Duration (hours) *</label>
            <input id="lg-hours" type="number" step="any" min="0" required placeholder="e.g. 8" value="${p.hours || ''}" data-csp-oninput="${sealDelegatedAction`ViewLoadingGuide.liveCalc()`}">
          </div>
        </div>

        <div class="section-heading csp-style-b310ca1dcf">Emergency Loading</div>

        <div class="form-group">
          <label class="csp-style-efd39d9f2c">
            <input type="checkbox" id="lg-emg-enable" ${p.emergencyEnabled?'checked':''} data-csp-onchange="${sealDelegatedAction`ViewLoadingGuide.toggleEmergency()`}">
            <span>Enable Emergency Load Scenario</span>
          </label>
        </div>

        <div id="lg-emg-panel" data-csp-style="${p.emergencyEnabled ? '' : 'display:none'}">
          <div class="csp-style-02c5db5b66">
            <div class="form-group">
              <label for="lg-K-emg">Emergency K_emg (pu)</label>
              <input id="lg-K-emg" type="number" step="any" min="0" max="2" placeholder="e.g. 1.3" value="${p.K_emg || ''}" data-csp-oninput="${sealDelegatedAction`ViewLoadingGuide.liveCalc()`}">
            </div>
            <div class="form-group">
              <label for="lg-hours-emg">Emergency Duration (hours)</label>
              <input id="lg-hours-emg" type="number" step="any" placeholder="e.g. 4" value="${p.hours_emg || ''}" data-csp-oninput="${sealDelegatedAction`ViewLoadingGuide.liveCalc()`}">
            </div>
            <div class="form-group">
              <label for="lg-max-hs">Max Permissible Hotspot (°C)</label>
              <input id="lg-max-hs" type="number" step="any" placeholder="98 / 120 / 140" value="${p.maxHotspot || 120}" data-csp-oninput="${sealDelegatedAction`ViewLoadingGuide.liveCalc()`}">
            </div>
          </div>
        </div>

        <!-- Live results panel -->
        <div class="csp-style-6fcb30be2f" id="lg-results-panel">
          <div class="csp-style-1cf95b6fb5">Results (IEC 60076-7) — Live</div>
          <div class="csp-style-237d252d55" id="lg-results-body">Enter ambient temperature and load factor to see results.</div>
        </div>

        <div class="form-group csp-style-2239d6d55d">
          <label for="lg-notes">Notes</label>
          <textarea id="lg-notes" rows="2" placeholder="Scenario description or additional notes…">${esc(p.notes || '')}</textarea>
        </div>

        <div class="csp-style-10b611db3c">
          <button type="button" class="btn" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Calculation</button>
        </div>
      </form>
    `, 'xl');
  }

  /* ── Transformer change: auto-fill cooling/MVA ──────────────────────── */

  function onTransformerChange() {
    const tid = document.getElementById('lg-transformer')?.value;
    if (!tid) return;
    const tf = DB.find('transformers', tid);
    if (!tf) return;
    if (tf.mvaRating) {
      const mvaEl = document.getElementById('lg-mva');
      if (mvaEl) mvaEl.value = tf.mvaRating;
    }
    if (tf.coolingType) {
      const coolingEl = document.getElementById('lg-cooling');
      if (coolingEl && Array.from(coolingEl.options).some(o => o.value === tf.coolingType)) {
        coolingEl.value = tf.coolingType;
        onCoolingChange();
      }
    }
    liveCalc();
  }

  /* ── Cooling type change: update defaults ───────────────────────────── */

  function onCoolingChange() {
    const cooling = document.getElementById('lg-cooling')?.value || 'ONAN';
    const d = COOLING_DEFAULTS[cooling] || COOLING_DEFAULTS.ONAN;

    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    set('lg-tauo', d.tauO);
    set('lg-dtor',  d.deltaTheta_or);
    set('lg-dthr',  d.deltaTheta_hr);
    set('lg-H',     d.H);
    set('lg-R',     d.R);
    set('lg-x',     d.x);
    set('lg-y',     d.y);
    liveCalc();
  }

  /* ── Toggle emergency panel ─────────────────────────────────────────── */

  function toggleEmergency() {
    const cb    = document.getElementById('lg-emg-enable');
    const panel = document.getElementById('lg-emg-panel');
    if (!cb || !panel) return;
    panel.style.display = cb.checked ? '' : 'none';
    liveCalc();
  }

  /* ── Live calculation ───────────────────────────────────────────────── */

  function liveCalc() {
    const get     = id => parseFloat(document.getElementById(id)?.value);
    const getBool = id => document.getElementById(id)?.checked || false;

    const theta_a      = get('lg-theta-a');
    const K            = get('lg-K');
    const R            = get('lg-R');
    const deltaTheta_or = get('lg-dtor');
    const deltaTheta_hr = get('lg-dthr');
    const H            = get('lg-H');
    const x            = get('lg-x');
    const y            = get('lg-y');
    const hours        = get('lg-hours');
    const emergencyEnabled = getBool('lg-emg-enable');
    const K_emg        = get('lg-K-emg');
    const hours_emg    = get('lg-hours-emg');
    const maxHotspot   = get('lg-max-hs');

    const bodyEl = document.getElementById('lg-results-body');
    if (!bodyEl) return;

    if (![theta_a, K, R, deltaTheta_or, deltaTheta_hr, H, x, y].every(Number.isFinite) ||
        theta_a < -40 || theta_a > 70 || K < 0 || K > 2 || R < 0 ||
        deltaTheta_or < 0 || deltaTheta_hr < 0 || H < 0 ||
        (emergencyEnabled && (!Number.isFinite(K_emg) || K_emg < 0 || K_emg > 2))) {
      bodyEl.textContent = 'Enter valid ambient temperature (-40 to 70°C), load factor (0 to 2), and non-negative model parameters.';
      return;
    }

    const res = computeResults({
      theta_a, K, R, deltaTheta_or, deltaTheta_hr, H, x, y,
      hours: isNaN(hours) ? 1 : hours,
      emergencyEnabled,
      K_emg: isNaN(K_emg) ? null : K_emg,
      hours_emg: isNaN(hours_emg) ? null : hours_emg,
    });

    if (![res.theta_o, res.theta_h, res.V, res.LOL, res.totalLOL].every(Number.isFinite) ||
        (emergencyEnabled && ![res.emgHotspot, res.emgV, res.emgLOL].every(Number.isFinite))) {
      bodyEl.textContent = 'Calculation produced an invalid result. Check the inputs.';
      return;
    }
    const hs_color = hotspotColor(res.theta_h);

    let emgHtml = '';
    if (emergencyEnabled && res.emgHotspot != null) {
      const emg_color  = hotspotColor(res.emgHotspot);
      const maxOk      = !isNaN(maxHotspot) && res.emgHotspot <= maxHotspot;
      emgHtml = `
        <div class="csp-style-05e0db23a5">
          <div class="csp-style-9d7cfb43af">Emergency Loading Scenario</div>
          <div class="csp-style-de05ee5c08">
            <div><span class="csp-style-e5242a0e2c">Emergency Hotspot:</span>
              <strong data-csp-style="color:${emg_color};margin-left:.3rem">${res.emgHotspot.toFixed(1)} °C</strong>
              ${!isNaN(maxHotspot) ? `<span data-csp-style="font-size:.75rem;margin-left:.3rem;color:${maxOk?'#16a34a':'#dc2626'}">(limit ${maxHotspot}°C — ${maxOk?'OK':'EXCEEDED'})</span>` : ''}
            </div>
            <div><span class="csp-style-e5242a0e2c">Emergency V factor:</span> <strong class="csp-style-914978bdeb">${res.emgV.toFixed(4)}</strong></div>
            <div><span class="csp-style-e5242a0e2c">Emergency LOL:</span> <strong class="csp-style-914978bdeb">${res.emgLOL.toFixed(4)} pu-hrs</strong></div>
            <div><span class="csp-style-e5242a0e2c">Total LOL (normal + emg):</span> <strong class="csp-style-914978bdeb">${res.totalLOL.toFixed(4)} pu-hrs</strong></div>
          </div>
        </div>`;
    }

    bodyEl.innerHTML = `
      <div class="csp-style-b4a3b96cc2">
        <div class="csp-style-5836366bdb">
          <div class="csp-style-2e62f17f77">Top Oil Temp Rise</div>
          <div class="csp-style-02aa7c1bb1">${res.topOilRise.toFixed(1)} °C</div>
        </div>
        <div class="csp-style-5836366bdb">
          <div class="csp-style-2e62f17f77">Top Oil Temperature</div>
          <div class="csp-style-02aa7c1bb1">${res.theta_o.toFixed(1)} °C</div>
        </div>
        <div class="csp-style-5836366bdb">
          <div class="csp-style-2e62f17f77">Hotspot Temperature</div>
          <div data-csp-style="font-size:1.2rem;font-weight:700;margin-top:.15rem;color:${hs_color}">${res.theta_h.toFixed(1)} °C</div>
        </div>
        <div class="csp-style-5836366bdb">
          <div class="csp-style-2e62f17f77">Aging Acceleration V</div>
          <div class="csp-style-02aa7c1bb1">${res.V.toFixed(4)}</div>
        </div>
        <div class="csp-style-5836366bdb">
          <div class="csp-style-2e62f17f77">Loss of Life (this period)</div>
          <div class="csp-style-02aa7c1bb1">${res.LOL.toFixed(4)} pu-hrs</div>
        </div>
        <div class="csp-style-5836366bdb">
          <div class="csp-style-2e62f17f77">Normal Insulation Life</div>
          <div class="csp-style-6242e6f3a6">${NORMAL_LIFE_HRS.toLocaleString()} hrs</div>
        </div>
      </div>
      <div data-csp-style="padding:.6rem .75rem;border-radius:6px;background:${res.theta_h < 98 ? 'rgba(22,163,74,.08)' : res.theta_h < 120 ? 'rgba(217,119,6,.08)' : 'rgba(220,38,38,.08)'};border:1px solid ${hs_color}">
        <span data-csp-style="font-weight:600;color:${hs_color}">Assessment:</span>
        <span class="csp-style-88714deb28">${res.assess.text}</span>
      </div>
      ${emgHtml}
    `;
  }

  /* ── Submit and save calculation ────────────────────────────────────── */

  function submitCalc(e) {
    e.preventDefault();
    if (!Auth.canDo('accessTesting')) { toast('You do not have permission to create thermal calculations', 'danger'); return; }

    const get     = id => parseFloat(document.getElementById(id)?.value);
    const getBool = id => document.getElementById(id)?.checked || false;
    const getStr  = id => document.getElementById(id)?.value?.trim() || null;

    const tid = document.getElementById('lg-transformer')?.value;
    if (!tid) { toast('Select a transformer', 'warning'); return; }

    const theta_a      = get('lg-theta-a');
    const K            = get('lg-K');
    const R            = get('lg-R');
    const deltaTheta_or = get('lg-dtor');
    const deltaTheta_hr = get('lg-dthr');
    const H            = get('lg-H');
    const x            = get('lg-x');
    const y            = get('lg-y');
    const hours        = get('lg-hours');
    const tauO         = get('lg-tauo');
    const emergencyEnabled = getBool('lg-emg-enable');
    const K_emg        = get('lg-K-emg');
    const hours_emg    = get('lg-hours-emg');
    const maxHotspot   = get('lg-max-hs');

    if (![theta_a, K, R, deltaTheta_or, deltaTheta_hr, H, x, y, hours].every(Number.isFinite) ||
        theta_a < -40 || theta_a > 70 || K < 0 || K > 2 || R < 0 ||
        deltaTheta_or < 0 || deltaTheta_hr < 0 || H < 0 || hours <= 0 ||
        (emergencyEnabled && (!Number.isFinite(K_emg) || K_emg < 0 || K_emg > 2))) {
      toast('Enter valid values for all model parameters, load factor and duration', 'warning');
      return;
    }

    const results = computeResults({
      theta_a, K, R, deltaTheta_or, deltaTheta_hr, H, x, y,
      hours: isNaN(hours) ? 1 : hours,
      emergencyEnabled,
      K_emg:     isNaN(K_emg)     ? null : K_emg,
      hours_emg: isNaN(hours_emg) ? null : hours_emg,
    });

    const user = Auth.currentUser();

    if (![results.theta_h, results.V, results.LOL, results.totalLOL].every(Number.isFinite)) {
      toast('Calculation produced an invalid result — check the inputs', 'warning');
      return;
    }

    const rec = DB.insert('loadingCalculations', {
      code:           _nextCode(),
      transformerId:  tid,
      calcDate:       document.getElementById('lg-date')?.value || _today(),
      coolingType:    document.getElementById('lg-cooling')?.value || 'ONAN',
      mvaRating:      get('lg-mva') || null,
      theta_a,
      K,
      R,
      deltaTheta_or,
      deltaTheta_hr,
      H,
      x,
      y,
      tauO:           isNaN(tauO)   ? null : tauO,
      hours:          isNaN(hours)  ? null : hours,
      emergencyEnabled,
      K_emg:          emergencyEnabled ? (isNaN(K_emg) ? null : K_emg) : null,
      hours_emg:      emergencyEnabled ? (isNaN(hours_emg) ? null : hours_emg) : null,
      maxHotspot:     emergencyEnabled ? (isNaN(maxHotspot) ? null : maxHotspot) : null,
      results: {
        topOilRise: parseFloat(results.topOilRise.toFixed(3)),
        theta_o:    parseFloat(results.theta_o.toFixed(3)),
        theta_h:    parseFloat(results.theta_h.toFixed(3)),
        V:          parseFloat(results.V.toFixed(6)),
        LOL:        parseFloat(results.LOL.toFixed(6)),
        emgHotspot: results.emgHotspot != null ? parseFloat(results.emgHotspot.toFixed(3)) : null,
        emgV:       results.emgV       != null ? parseFloat(results.emgV.toFixed(6))       : null,
        emgLOL:     results.emgLOL     != null ? parseFloat(results.emgLOL.toFixed(6))     : null,
        totalLOL:   parseFloat(results.totalLOL.toFixed(6)),
        assessment: results.assess.text,
      },
      notes:          getStr('lg-notes'),
      createdBy:      user ? user.id : null,
      createdAt:      new Date().toISOString(),
    });

    if (user) DB.audit(user.id, 'LoadingCalculation', rec.id, 'CREATE', null, rec);

    Modal.close();
    const assess = results.assess;
    toast(`Calculation ${rec.code} saved — Hotspot ${results.theta_h.toFixed(1)}°C`, results.theta_h >= 120 ? 'danger' : results.theta_h >= 98 ? 'warning' : 'success');
    render();
  }

  /* ── View detail modal ──────────────────────────────────────────────── */

  function viewDetail(id) {
    const c = DB.find('loadingCalculations', id);
    if (!c) { toast('Calculation not found', 'danger'); return; }

    const tf      = DB.find('transformers', c.transformerId);
    const r       = _resultsOf(c) || {};
    const assess  = assessmentText(r.theta_h || 0);
    const hs_col  = hotspotColor(r.theta_h || 0);

    Modal.open(`${c.code || 'Calculation'} — IEC 60076-7 Detail`, `
      <div class="csp-style-59706ff32f">
        <div>
          <div class="section-heading">Transformer &amp; Conditions</div>
          <div class="spec-grid csp-style-b310ca1dcf">
            <div class="spec-label">Transformer</div>
            <div class="spec-value">${tf ? tf.tagNumber : '—'}</div>
            <div class="spec-label">Date</div>
            <div class="spec-value">${_fmtDate(c.calcDate)}</div>
            <div class="spec-label">Cooling Type</div>
            <div class="spec-value"><span class="chip">${c.coolingType || '—'}</span></div>
            <div class="spec-label">MVA Rating</div>
            <div class="spec-value">${c.mvaRating != null ? c.mvaRating + ' MVA' : '—'}</div>
            <div class="spec-label">Ambient θ_a</div>
            <div class="spec-value">${c.theta_a != null ? c.theta_a + ' °C' : '—'}</div>
            <div class="spec-label">Load Factor K</div>
            <div class="spec-value">${c.K != null ? c.K + ' pu' : '—'}</div>
            <div class="spec-label">Duration</div>
            <div class="spec-value">${c.hours != null ? c.hours + ' hrs' : '—'}</div>
          </div>
        </div>
        <div>
          <div class="section-heading">Model Parameters (IEC 60076-7)</div>
          <div class="spec-grid csp-style-b310ca1dcf">
            <div class="spec-label">Δθ_or (rated top oil rise)</div>
            <div class="spec-value">${c.deltaTheta_or != null ? c.deltaTheta_or + ' °C' : '—'}</div>
            <div class="spec-label">Δθ_hr (HS gradient)</div>
            <div class="spec-value">${c.deltaTheta_hr != null ? c.deltaTheta_hr + ' °C' : '—'}</div>
            <div class="spec-label">Hot Spot Factor H</div>
            <div class="spec-value">${c.H != null ? c.H : '—'}</div>
            <div class="spec-label">Loss Ratio R</div>
            <div class="spec-value">${c.R != null ? c.R : '—'}</div>
            <div class="spec-label">Exponent x (top oil)</div>
            <div class="spec-value">${c.x != null ? c.x : '—'}</div>
            <div class="spec-label">Exponent y (winding)</div>
            <div class="spec-value">${c.y != null ? c.y : '—'}</div>
            <div class="spec-label">τ_o (oil time const.)</div>
            <div class="spec-value">${c.tauO != null ? c.tauO + ' min' : '—'}</div>
          </div>
        </div>
      </div>

      <div class="section-heading">Results (IEC 60076-7)</div>
      <div class="csp-style-a83c34fc91">
        <div class="csp-style-4e57ae9e38">
          <div class="csp-style-2e62f17f77">Top Oil Temp Rise</div>
          <div class="csp-style-4ddd76c6bb">${r.topOilRise != null ? r.topOilRise.toFixed(1) + ' °C' : '—'}</div>
          <div class="csp-style-15cf7bf609">Δθ_or × ((K²R+1)/(R+1))^x</div>
        </div>
        <div class="csp-style-4e57ae9e38">
          <div class="csp-style-2e62f17f77">Top Oil Temperature</div>
          <div class="csp-style-4ddd76c6bb">${r.theta_o != null ? r.theta_o.toFixed(1) + ' °C' : '—'}</div>
          <div class="csp-style-15cf7bf609">θ_a + Δθ_or rise</div>
        </div>
        <div data-csp-style="border:1px solid var(--color-border);border-radius:7px;padding:.75rem;border-color:${hs_col}">
          <div class="csp-style-2e62f17f77">Hotspot Temperature</div>
          <div data-csp-style="font-size:1.3rem;font-weight:700;margin-top:.2rem;color:${hs_col}">${r.theta_h != null ? r.theta_h.toFixed(1) + ' °C' : '—'}</div>
          <div class="csp-style-15cf7bf609">θ_o + H × Δθ_hr × K^y</div>
        </div>
        <div class="csp-style-4e57ae9e38">
          <div class="csp-style-2e62f17f77">Aging Acceleration V</div>
          <div class="csp-style-4ddd76c6bb">${r.V != null ? r.V.toFixed(4) : '—'}</div>
          <div class="csp-style-15cf7bf609">2^((θ_h − 98)/6)</div>
        </div>
        <div class="csp-style-4e57ae9e38">
          <div class="csp-style-2e62f17f77">Loss of Life</div>
          <div class="csp-style-4ddd76c6bb">${r.LOL != null ? r.LOL.toFixed(4) + ' pu-hrs' : '—'}</div>
          <div class="csp-style-15cf7bf609">V × duration</div>
        </div>
      </div>

      ${c.emergencyEnabled && r.emgHotspot != null ? `
        <div class="csp-style-2a2e822a65">
          <div class="csp-style-c348a9eb3b">Emergency Loading — K=${c.K_emg} pu for ${c.hours_emg} hrs</div>
          <div class="csp-style-ea967f5e71">
            <div><span class="csp-style-e5242a0e2c">Emg. Hotspot:</span> <strong data-csp-style="color:${hotspotColor(r.emgHotspot)}">${r.emgHotspot.toFixed(1)} °C</strong></div>
            <div><span class="csp-style-e5242a0e2c">Emg. V factor:</span> <strong>${r.emgV.toFixed(4)}</strong></div>
            <div><span class="csp-style-e5242a0e2c">Emg. LOL:</span> <strong>${r.emgLOL.toFixed(4)} pu-hrs</strong></div>
            <div><span class="csp-style-e5242a0e2c">Total LOL:</span> <strong>${r.totalLOL.toFixed(4)} pu-hrs</strong></div>
            ${c.maxHotspot != null ? `<div><span class="csp-style-e5242a0e2c">Max permitted:</span> <strong>${c.maxHotspot} °C — <span data-csp-style="color:${r.emgHotspot <= c.maxHotspot ? '#16a34a' : '#dc2626'}">${r.emgHotspot <= c.maxHotspot ? 'OK' : 'EXCEEDED'}</span></strong></div>` : ''}
          </div>
        </div>
      ` : ''}

      <div data-csp-style="margin-top:1rem;padding:.75rem;border-radius:7px;background:${assess.color === '#16a34a' ? 'rgba(22,163,74,.07)' : assess.color === '#d97706' ? 'rgba(217,119,6,.07)' : 'rgba(220,38,38,.07)'};border:1px solid ${assess.color}">
        <span data-csp-style="font-weight:600;color:${assess.color}">Assessment:</span>
        <span class="csp-style-d889c6da12">${r.assessment || assess.text}</span>
      </div>

      ${c.notes ? `<div class="csp-style-2227bed617"><strong>Notes:</strong> ${esc(c.notes)}</div>` : ''}
    `, 'xl');
  }

  /* ── Delete calculation ─────────────────────────────────────────────── */

  function deleteCalc(id) {
    if (!Auth.canDo('manageProjects')) { toast('You do not have permission to delete thermal calculations', 'danger'); return; }
    const c = DB.find('loadingCalculations', id);
    if (!c) { toast('Calculation not found', 'danger'); return; }
    if (Auth.refuseDelete(c)) return;
    Modal.confirmDanger('Delete Calculation', `Delete calculation ${c.code}? This cannot be undone.`, () => {
      const user = Auth.currentUser();
      if (user) DB.audit(user.id, 'LoadingCalculation', id, 'DELETE', c, null);
      DB.delete('loadingCalculations', id);
      toast('Calculation deleted', 'success');
      render();
    });
  }

  /* ── Public API ─────────────────────────────────────────────────────── */

  return {
    render,
    openCalcModal,
    onTransformerChange,
    onCoolingChange,
    toggleEmergency,
    liveCalc,
    submitCalc,
    viewDetail,
    deleteCalc,
  };

})();

Router.register('/loadingguide', () => ViewLoadingGuide.render(), 'accessTesting');
