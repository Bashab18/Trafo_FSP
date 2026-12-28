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

const ViewLoadingGuide = (() => {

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
          <button class="btn btn-primary" data-csp-onclick="ViewLoadingGuide.openCalcModal()">+ New Thermal Calculation</button>
        </div>
      </div>

      <!-- Info banner -->
      <div class="info-banner" style="margin-bottom:1.25rem">
        IEC 60076-7 normal insulation life: <strong>${NORMAL_LIFE_HRS.toLocaleString()} hours</strong> at 98°C hotspot (Clause 3).
        Reference hotspot temperature: <strong>98°C</strong>.
      </div>

      <!-- Saved calculations table -->
      <div class="card" style="margin-bottom:1.5rem;overflow-x:auto">
        <div style="padding:.75rem 1rem;border-bottom:1px solid var(--color-border);display:flex;justify-content:space-between;align-items:center">
          <div style="font-weight:600;font-size:.9rem">Saved Calculations (${calcs.length})</div>
        </div>
        ${calcs.length === 0
          ? `<div style="padding:2rem;text-align:center"><div class="empty-state"><p>No thermal calculations saved yet. Run a new calculation above.</p></div></div>`
          : `<div style="overflow-x:auto">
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
                       <td style="white-space:nowrap;font-size:.85rem">${_fmtDate(c.calcDate)}</td>
                       <td style="font-family:monospace;font-size:.82rem">${c.code || '—'}</td>
                       <td style="font-weight:500">${tf ? tf.tagNumber : '—'}</td>
                       <td><span class="chip">${c.coolingType || '—'}</span></td>
                       <td style="text-align:right">${c.K != null ? c.K.toFixed(2) : '—'}</td>
                       <td style="text-align:right">${c.theta_a != null ? c.theta_a : '—'}</td>
                       <td style="text-align:right;font-weight:700;color:${rs ? hotspotColor(rs.theta_h) : 'inherit'}">${rs ? rs.theta_h.toFixed(1) + '°C' : '—'}</td>
                       <td style="text-align:right">${rs ? rs.V.toFixed(3) : '—'}</td>
                       <td style="text-align:right">${rs ? rs.LOL.toFixed(3) : '—'}</td>
                       <td><span class="badge ${rs ? assess.cls : 'badge-gray'}" style="font-size:.75rem">${rs ? (rs.theta_h < 98 ? 'Normal' : rs.theta_h < 120 ? 'Moderate' : 'High') : '—'}</span></td>
                       <td>
                         <div style="display:flex;gap:.3rem">
                           <button class="btn btn-sm" data-csp-onclick="ViewLoadingGuide.viewDetail('${c.id}')">Detail</button>
                           ${Auth.canDo('manageProjects') ? `<button class="btn btn-sm btn-danger" data-csp-onclick="ViewLoadingGuide.deleteCalc('${c.id}')">Del</button>` : ''}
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
        <div style="padding:.75rem 1rem;border-bottom:1px solid var(--color-border);font-weight:600;font-size:.9rem">IEC 60076-7 Loading Capability Limits</div>
        <div style="padding:1rem;overflow-x:auto">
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
                <td style="text-align:center"><span class="badge badge-green">98</span></td>
                <td style="text-align:center">105</td>
                <td style="text-align:center">1.0</td>
              </tr>
              <tr>
                <td>Long-time emergency</td>
                <td style="text-align:center"><span class="badge badge-yellow">120</span></td>
                <td style="text-align:center">115</td>
                <td style="text-align:center">1.5</td>
              </tr>
              <tr>
                <td>Short-time emergency</td>
                <td style="text-align:center"><span class="badge badge-red">140</span></td>
                <td style="text-align:center">115</td>
                <td style="text-align:center">1.8</td>
              </tr>
              <tr>
                <td>Distribution transformers</td>
                <td style="text-align:center"><span class="badge badge-red">140</span></td>
                <td style="text-align:center">105</td>
                <td style="text-align:center">—</td>
              </tr>
            </tbody>
          </table>
          <div style="margin-top:.75rem;font-size:.82rem;color:var(--color-text-muted)">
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
      <form id="lg-form" data-csp-onsubmit="ViewLoadingGuide.submitCalc(event)">

        <div class="section-heading">Transformer Data</div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="lg-transformer">Transformer *</label>
            <select id="lg-transformer" required data-csp-onchange="ViewLoadingGuide.onTransformerChange()">
              <option value="">Select transformer</option>
              ${transformers.map(t => `<option value="${t.id}" ${p.transformerId===t.id?'selected':''}>${t.tagNumber}${t.mvaRating?' — '+t.mvaRating+' MVA':''}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="lg-date">Calculation Date</label>
            <input id="lg-date" type="date" value="${p.calcDate || _today()}">
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="lg-mva">MVA Rating</label>
            <input id="lg-mva" type="number" step="any" placeholder="Auto-filled" value="${p.mvaRating || ''}">
          </div>
          <div class="form-group">
            <label for="lg-cooling">Cooling Type</label>
            <select id="lg-cooling" data-csp-onchange="ViewLoadingGuide.onCoolingChange()">
              ${COOLING_TYPES.map(c => `<option value="${c}" ${(p.coolingType||'ONAN')===c?'selected':''}>${c}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="lg-tauo">Oil Time Constant τ_o (min)</label>
            <input id="lg-tauo" type="number" step="1" value="${p.tauO || COOLING_DEFAULTS.ONAN.tauO}" placeholder="210">
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="lg-dtor">Rated Top Oil Rise Δθ_or (°C)</label>
            <input id="lg-dtor" type="number" step="any" value="${p.deltaTheta_or || COOLING_DEFAULTS.ONAN.deltaTheta_or}" data-csp-oninput="ViewLoadingGuide.liveCalc()">
          </div>
          <div class="form-group">
            <label for="lg-dthr">Rated HS Gradient Δθ_hr (°C)</label>
            <input id="lg-dthr" type="number" step="any" value="${p.deltaTheta_hr || COOLING_DEFAULTS.ONAN.deltaTheta_hr}" data-csp-oninput="ViewLoadingGuide.liveCalc()">
          </div>
          <div class="form-group">
            <label for="lg-H">Hot Spot Factor H</label>
            <input id="lg-H" type="number" step="any" value="${p.H || COOLING_DEFAULTS.ONAN.H}" data-csp-oninput="ViewLoadingGuide.liveCalc()">
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="lg-R">Loss Ratio R (load loss / no-load loss)</label>
            <input id="lg-R" type="number" step="any" value="${p.R || COOLING_DEFAULTS.ONAN.R}" data-csp-oninput="ViewLoadingGuide.liveCalc()">
          </div>
          <div class="form-group">
            <label for="lg-x" style="font-size:.78rem;color:var(--color-text-muted)">Exponents (auto by cooling)</label>
            <div style="display:flex;gap:.5rem">
              <input id="lg-x" type="number" step="any" value="${p.x || COOLING_DEFAULTS.ONAN.x}" placeholder="x" style="width:70px" data-csp-oninput="ViewLoadingGuide.liveCalc()">
              <input id="lg-y" type="number" step="any" value="${p.y || COOLING_DEFAULTS.ONAN.y}" placeholder="y" style="width:70px" data-csp-oninput="ViewLoadingGuide.liveCalc()">
              <span style="font-size:.75rem;color:var(--color-text-muted);align-self:center">x (top oil), y (winding)</span>
            </div>
          </div>
        </div>

        <div class="section-heading" style="margin-top:.5rem">Operating Conditions</div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="lg-theta-a">Ambient Temp θ_a (°C) *</label>
            <input id="lg-theta-a" type="number" step="any" required placeholder="e.g. 35" value="${p.theta_a || ''}" data-csp-oninput="ViewLoadingGuide.liveCalc()">
          </div>
          <div class="form-group">
            <label for="lg-K">Load Factor K (pu) *</label>
            <input id="lg-K" type="number" step="any" min="0" max="2" required placeholder="e.g. 0.85" value="${p.K || ''}" data-csp-oninput="ViewLoadingGuide.liveCalc()">
          </div>
          <div class="form-group">
            <label for="lg-hours">Operating Duration (hours) *</label>
            <input id="lg-hours" type="number" step="any" min="0" required placeholder="e.g. 8" value="${p.hours || ''}" data-csp-oninput="ViewLoadingGuide.liveCalc()">
          </div>
        </div>

        <div class="section-heading" style="margin-top:.5rem">Emergency Loading</div>

        <div class="form-group">
          <label style="display:flex;align-items:center;gap:.5rem;cursor:pointer;font-weight:400">
            <input type="checkbox" id="lg-emg-enable" ${p.emergencyEnabled?'checked':''} data-csp-onchange="ViewLoadingGuide.toggleEmergency()">
            <span>Enable Emergency Load Scenario</span>
          </label>
        </div>

        <div id="lg-emg-panel" style="${p.emergencyEnabled ? '' : 'display:none'}">
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem">
            <div class="form-group">
              <label for="lg-K-emg">Emergency K_emg (pu)</label>
              <input id="lg-K-emg" type="number" step="any" min="0" max="2" placeholder="e.g. 1.3" value="${p.K_emg || ''}" data-csp-oninput="ViewLoadingGuide.liveCalc()">
            </div>
            <div class="form-group">
              <label for="lg-hours-emg">Emergency Duration (hours)</label>
              <input id="lg-hours-emg" type="number" step="any" placeholder="e.g. 4" value="${p.hours_emg || ''}" data-csp-oninput="ViewLoadingGuide.liveCalc()">
            </div>
            <div class="form-group">
              <label for="lg-max-hs">Max Permissible Hotspot (°C)</label>
              <input id="lg-max-hs" type="number" step="any" placeholder="98 / 120 / 140" value="${p.maxHotspot || 120}" data-csp-oninput="ViewLoadingGuide.liveCalc()">
            </div>
          </div>
        </div>

        <!-- Live results panel -->
        <div id="lg-results-panel" style="margin-top:1rem;padding:1rem;border:1px solid var(--color-border);border-radius:8px;background:var(--color-bg-alt,#f9fafb)">
          <div style="font-weight:600;font-size:.9rem;margin-bottom:.75rem">Results (IEC 60076-7) — Live</div>
          <div id="lg-results-body" style="color:var(--color-text-muted);font-size:.875rem">Enter ambient temperature and load factor to see results.</div>
        </div>

        <div class="form-group" style="margin-top:1rem">
          <label for="lg-notes">Notes</label>
          <textarea id="lg-notes" rows="2" placeholder="Scenario description or additional notes…">${p.notes || ''}</textarea>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">
          <button type="button" class="btn" data-csp-onclick="Modal.close()">Cancel</button>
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
        <div style="margin-top:.75rem;padding:.75rem;border:1px solid var(--color-border);border-radius:6px;background:rgba(220,38,38,.04)">
          <div style="font-weight:600;font-size:.82rem;margin-bottom:.5rem;color:#dc2626">Emergency Loading Scenario</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.5rem;font-size:.875rem">
            <div><span style="color:var(--color-text-muted)">Emergency Hotspot:</span>
              <strong style="color:${emg_color};margin-left:.3rem">${res.emgHotspot.toFixed(1)} °C</strong>
              ${!isNaN(maxHotspot) ? `<span style="font-size:.75rem;margin-left:.3rem;color:${maxOk?'#16a34a':'#dc2626'}">(limit ${maxHotspot}°C — ${maxOk?'OK':'EXCEEDED'})</span>` : ''}
            </div>
            <div><span style="color:var(--color-text-muted)">Emergency V factor:</span> <strong style="margin-left:.3rem">${res.emgV.toFixed(4)}</strong></div>
            <div><span style="color:var(--color-text-muted)">Emergency LOL:</span> <strong style="margin-left:.3rem">${res.emgLOL.toFixed(4)} pu-hrs</strong></div>
            <div><span style="color:var(--color-text-muted)">Total LOL (normal + emg):</span> <strong style="margin-left:.3rem">${res.totalLOL.toFixed(4)} pu-hrs</strong></div>
          </div>
        </div>`;
    }

    bodyEl.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:.5rem;margin-bottom:.75rem">
        <div style="padding:.6rem .75rem;border-radius:6px;background:#fff;border:1px solid var(--color-border)">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Top Oil Temp Rise</div>
          <div style="font-size:1.2rem;font-weight:700;margin-top:.15rem">${res.topOilRise.toFixed(1)} °C</div>
        </div>
        <div style="padding:.6rem .75rem;border-radius:6px;background:#fff;border:1px solid var(--color-border)">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Top Oil Temperature</div>
          <div style="font-size:1.2rem;font-weight:700;margin-top:.15rem">${res.theta_o.toFixed(1)} °C</div>
        </div>
        <div style="padding:.6rem .75rem;border-radius:6px;background:#fff;border:1px solid var(--color-border)">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Hotspot Temperature</div>
          <div style="font-size:1.2rem;font-weight:700;margin-top:.15rem;color:${hs_color}">${res.theta_h.toFixed(1)} °C</div>
        </div>
        <div style="padding:.6rem .75rem;border-radius:6px;background:#fff;border:1px solid var(--color-border)">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Aging Acceleration V</div>
          <div style="font-size:1.2rem;font-weight:700;margin-top:.15rem">${res.V.toFixed(4)}</div>
        </div>
        <div style="padding:.6rem .75rem;border-radius:6px;background:#fff;border:1px solid var(--color-border)">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Loss of Life (this period)</div>
          <div style="font-size:1.2rem;font-weight:700;margin-top:.15rem">${res.LOL.toFixed(4)} pu-hrs</div>
        </div>
        <div style="padding:.6rem .75rem;border-radius:6px;background:#fff;border:1px solid var(--color-border)">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Normal Insulation Life</div>
          <div style="font-size:1rem;font-weight:600;margin-top:.15rem">${NORMAL_LIFE_HRS.toLocaleString()} hrs</div>
        </div>
      </div>
      <div style="padding:.6rem .75rem;border-radius:6px;background:${res.theta_h < 98 ? 'rgba(22,163,74,.08)' : res.theta_h < 120 ? 'rgba(217,119,6,.08)' : 'rgba(220,38,38,.08)'};border:1px solid ${hs_color}">
        <span style="font-weight:600;color:${hs_color}">Assessment:</span>
        <span style="margin-left:.4rem;font-size:.875rem">${res.assess.text}</span>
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
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-bottom:1rem">
        <div>
          <div class="section-heading">Transformer &amp; Conditions</div>
          <div class="spec-grid" style="margin-top:.5rem">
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
          <div class="spec-grid" style="margin-top:.5rem">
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
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:.75rem;margin-top:.75rem">
        <div style="border:1px solid var(--color-border);border-radius:7px;padding:.75rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Top Oil Temp Rise</div>
          <div style="font-size:1.3rem;font-weight:700;margin-top:.2rem">${r.topOilRise != null ? r.topOilRise.toFixed(1) + ' °C' : '—'}</div>
          <div style="font-size:.72rem;color:var(--color-text-muted);margin-top:.2rem">Δθ_or × ((K²R+1)/(R+1))^x</div>
        </div>
        <div style="border:1px solid var(--color-border);border-radius:7px;padding:.75rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Top Oil Temperature</div>
          <div style="font-size:1.3rem;font-weight:700;margin-top:.2rem">${r.theta_o != null ? r.theta_o.toFixed(1) + ' °C' : '—'}</div>
          <div style="font-size:.72rem;color:var(--color-text-muted);margin-top:.2rem">θ_a + Δθ_or rise</div>
        </div>
        <div style="border:1px solid var(--color-border);border-radius:7px;padding:.75rem;border-color:${hs_col}">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Hotspot Temperature</div>
          <div style="font-size:1.3rem;font-weight:700;margin-top:.2rem;color:${hs_col}">${r.theta_h != null ? r.theta_h.toFixed(1) + ' °C' : '—'}</div>
          <div style="font-size:.72rem;color:var(--color-text-muted);margin-top:.2rem">θ_o + H × Δθ_hr × K^y</div>
        </div>
        <div style="border:1px solid var(--color-border);border-radius:7px;padding:.75rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Aging Acceleration V</div>
          <div style="font-size:1.3rem;font-weight:700;margin-top:.2rem">${r.V != null ? r.V.toFixed(4) : '—'}</div>
          <div style="font-size:.72rem;color:var(--color-text-muted);margin-top:.2rem">2^((θ_h − 98)/6)</div>
        </div>
        <div style="border:1px solid var(--color-border);border-radius:7px;padding:.75rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Loss of Life</div>
          <div style="font-size:1.3rem;font-weight:700;margin-top:.2rem">${r.LOL != null ? r.LOL.toFixed(4) + ' pu-hrs' : '—'}</div>
          <div style="font-size:.72rem;color:var(--color-text-muted);margin-top:.2rem">V × duration</div>
        </div>
      </div>

      ${c.emergencyEnabled && r.emgHotspot != null ? `
        <div style="margin-top:1rem;padding:.75rem;border:1px solid #dc2626;border-radius:7px;background:rgba(220,38,38,.04)">
          <div style="font-weight:600;font-size:.85rem;color:#dc2626;margin-bottom:.5rem">Emergency Loading — K=${c.K_emg} pu for ${c.hours_emg} hrs</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.5rem;font-size:.875rem">
            <div><span style="color:var(--color-text-muted)">Emg. Hotspot:</span> <strong style="color:${hotspotColor(r.emgHotspot)}">${r.emgHotspot.toFixed(1)} °C</strong></div>
            <div><span style="color:var(--color-text-muted)">Emg. V factor:</span> <strong>${r.emgV.toFixed(4)}</strong></div>
            <div><span style="color:var(--color-text-muted)">Emg. LOL:</span> <strong>${r.emgLOL.toFixed(4)} pu-hrs</strong></div>
            <div><span style="color:var(--color-text-muted)">Total LOL:</span> <strong>${r.totalLOL.toFixed(4)} pu-hrs</strong></div>
            ${c.maxHotspot != null ? `<div><span style="color:var(--color-text-muted)">Max permitted:</span> <strong>${c.maxHotspot} °C — <span style="color:${r.emgHotspot <= c.maxHotspot ? '#16a34a' : '#dc2626'}">${r.emgHotspot <= c.maxHotspot ? 'OK' : 'EXCEEDED'}</span></strong></div>` : ''}
          </div>
        </div>
      ` : ''}

      <div style="margin-top:1rem;padding:.75rem;border-radius:7px;background:${assess.color === '#16a34a' ? 'rgba(22,163,74,.07)' : assess.color === '#d97706' ? 'rgba(217,119,6,.07)' : 'rgba(220,38,38,.07)'};border:1px solid ${assess.color}">
        <span style="font-weight:600;color:${assess.color}">Assessment:</span>
        <span style="margin-left:.4rem">${r.assessment || assess.text}</span>
      </div>

      ${c.notes ? `<div style="margin-top:.75rem;font-size:.875rem;color:var(--color-text-muted)"><strong>Notes:</strong> ${c.notes}</div>` : ''}
    `, 'xl');
  }

  /* ── Delete calculation ─────────────────────────────────────────────── */

  function deleteCalc(id) {
    if (!Auth.canDo('manageProjects')) { toast('You do not have permission to delete thermal calculations', 'danger'); return; }
    const c = DB.find('loadingCalculations', id);
    if (!c) { toast('Calculation not found', 'danger'); return; }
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
