/**
 * efficiencycalc.js — Transformer Efficiency & Loss Calculator
 * Standards: IEC 60076-1, IEC 60076-7, IS 2026-1
 * Calculates: No-load loss, Load loss, Total loss, Efficiency at 25/50/75/100/125%
 * Also: All-day efficiency, Energy saving, CO₂ emission comparison
 */
const ViewEfficiencyCalc = (() => {

  /* ── DB helpers ──────────────────────────────────────────────── */
  function transformers() { return DB.all('transformers'); }
  function allCalcs()     { return DB.all('efficiencyCalcs').sort((a,b)=>String(b.createdAt || '').localeCompare(String(a.createdAt || ''))); }
  function users()        { return DB.all('users'); }

  /* ── IEC 60076-1 Standard loss reference values ──────────────── */
  // Approximate guaranteed loss values per IEC 60076-1 Table D.1 (no-load / load loss in watts)
  const IEC_LOSS_REF = {
    // [MVA]: { noLoadW, loadLossW, impedancePct }
    0.025:  { noLoad:  65,    loadLoss:  625,   impPct: 4.0 },
    0.063:  { noLoad: 130,    loadLoss: 1250,   impPct: 4.0 },
    0.160:  { noLoad: 270,    loadLoss: 2750,   impPct: 4.0 },
    0.250:  { noLoad: 380,    loadLoss: 3800,   impPct: 4.0 },
    0.400:  { noLoad: 530,    loadLoss: 5500,   impPct: 4.0 },
    0.630:  { noLoad: 720,    loadLoss: 7600,   impPct: 4.0 },
    1.0:    { noLoad:1000,    loadLoss: 10500,  impPct: 5.0 },
    1.6:    { noLoad:1400,    loadLoss: 14500,  impPct: 5.0 },
    2.0:    { noLoad:1700,    loadLoss: 18000,  impPct: 5.0 },
    3.15:   { noLoad:2200,    loadLoss: 24000,  impPct: 5.5 },
    6.3:    { noLoad:3600,    loadLoss: 41000,  impPct: 6.0 },
    10:     { noLoad:5000,    loadLoss: 60000,  impPct: 7.0 },
    16:     { noLoad:7000,    loadLoss: 88000,  impPct: 7.0 },
    25:     { noLoad:9500,    loadLoss: 120000, impPct: 8.0 },
    31.5:   { noLoad:11000,   loadLoss: 145000, impPct: 8.0 },
    40:     { noLoad:12500,   loadLoss: 175000, impPct: 8.0 },
    63:     { noLoad:17000,   loadLoss: 240000, impPct: 8.5 },
    100:    { noLoad:24000,   loadLoss: 340000, impPct: 9.0 },
    160:    { noLoad:34000,   loadLoss: 510000, impPct:10.0 },
    200:    { noLoad:41000,   loadLoss: 600000, impPct:11.0 },
    250:    { noLoad:48000,   loadLoss: 720000, impPct:12.0 },
    315:    { noLoad:57000,   loadLoss: 860000, impPct:12.0 },
    400:    { noLoad:68000,   loadLoss:1010000, impPct:12.5 },
    500:    { noLoad:80000,   loadLoss:1200000, impPct:12.5 },
  };

  function findRefLoss(mva) {
    const keys = Object.keys(IEC_LOSS_REF).map(Number).sort((a,b)=>a-b);
    // exact match first
    if (IEC_LOSS_REF[mva]) return IEC_LOSS_REF[mva];
    // nearest
    let best = keys[0];
    for (const k of keys) { if (Math.abs(k - mva) < Math.abs(best - mva)) best = k; }
    return IEC_LOSS_REF[best];
  }

  /* ── Calculation engine ──────────────────────────────────────── */
  function calcEfficiency(noLoadW, loadLossW, mva, pf, loadPct) {
    const k = loadPct / 100;
    const outputW = k * mva * 1e6 * pf;
    const totalLossW = noLoadW + (k * k * loadLossW);
    const inputW = outputW + totalLossW;
    const efficiency = (outputW / inputW) * 100;
    return { k, outputW, totalLossW, inputW, efficiency, noLoadW, varLoadLossW: k * k * loadLossW };
  }

  function calcAllDayEfficiency(noLoadW, loadLossW, mva, pf, loadProfile) {
    // loadProfile: array of {hours, loadPct}
    let totalOutputWh = 0, totalLossWh = 0;
    let totalHours = 0;
    for (const p of loadProfile) {
      const r = calcEfficiency(noLoadW, loadLossW, mva, pf, p.loadPct);
      totalOutputWh += r.outputW * p.hours;
      totalLossWh   += r.totalLossW * p.hours;
      totalHours    += p.hours;
    }
    // remaining hours = no-load only
    const remainH = 24 - totalHours;
    if (remainH > 0) totalLossWh += noLoadW * remainH;
    const allDayEff = totalOutputWh / (totalOutputWh + totalLossWh) * 100;
    return { totalOutputWh, totalLossWh, allDayEff };
  }

  /* ── Live calculation (called from form) ─────────────────────── */
  let _refFilled = false;

  function recalcLive(edited) {
    if (edited) _refFilled = false;
    const noLoad  = Number(document.getElementById('ec-noload')?.value);
    const loadL   = Number(document.getElementById('ec-load')?.value);
    const mva     = Number(document.getElementById('ec-mva')?.value);
    const pf      = Number(document.getElementById('ec-pf')?.value);
    const tbody   = document.getElementById('ec-result-body');
    const totalSpan = document.getElementById('ec-annual-loss');
    if (!tbody) return;
    if (![noLoad, loadL, mva, pf].every(Number.isFinite) || noLoad < 0 || loadL < 0 || mva <= 0 || pf <= 0 || pf > 1 || noLoad + loadL === 0) {
      tbody.innerHTML = '<tr><td colspan="7">Enter positive MVA, power factor from 0 to 1, and non-negative losses.</td></tr>';
      if (totalSpan) totalSpan.textContent = '';
      return;
    }

    const loads = [25, 50, 75, 100, 125];
    const rows = loads.map(lp => {
      const r = calcEfficiency(noLoad, loadL, mva, pf, lp);
      const eff = r.efficiency.toFixed(4);
      const effNum = parseFloat(eff);
      const color = effNum >= 99.5 ? 'var(--brand-600)' : effNum >= 99.0 ? '#16a34a' : effNum >= 98.0 ? '#d97706' : '#dc2626';
      return `<tr>
        <td>${lp}%</td>
        <td>${(r.outputW/1e6).toFixed(3)} MW</td>
        <td>${noLoad.toFixed(0)} W</td>
        <td>${r.varLoadLossW.toFixed(0)} W</td>
        <td>${r.totalLossW.toFixed(0)} W</td>
        <td>${(r.inputW/1e6).toFixed(3)} MW</td>
        <td style="font-weight:700;color:${color};">${eff} %</td>
      </tr>`;
    }).join('');
    tbody.innerHTML = rows;

    // Annual energy loss at 75% average loading, 8760h
    const r75 = calcEfficiency(noLoad, loadL, mva, pf, 75);
    const annualLossKWh = r75.totalLossW * 8760 / 1000;
    const co2Kg = annualLossKWh * 0.82; // CEA India grid emission factor ~0.82 kg CO₂/kWh
    if (totalSpan) totalSpan.innerHTML = `
      Annual energy loss @75% load: <strong>${annualLossKWh.toLocaleString('en-IN',{maximumFractionDigits:0})} kWh/yr</strong>
      &nbsp;|&nbsp; CO₂ equivalent: <strong>${(co2Kg/1000).toFixed(2)} tCO₂/yr</strong>
      &nbsp;(CEA grid factor 0.82 kgCO₂/kWh)`;

    const optEl = document.getElementById('ec-optimal');
    if (optEl) {
      const kopt = Math.sqrt(noLoad / loadL);
      if (isFinite(kopt) && kopt > 0) {
        const ro = calcEfficiency(noLoad, loadL, mva, pf, kopt * 100);
        optEl.textContent = `K_opt = ${kopt.toFixed(3)} pu (${(kopt * 100).toFixed(1)}% load) | Peak efficiency = ${ro.efficiency.toFixed(4)}%`;
      } else {
        optEl.textContent = '';
      }
    }
  }

  function autoFillRef() {
    const trfSel = document.getElementById('ec-trf');
    const trfId  = trfSel?.value;
    if (!trfId) return;
    const t = transformers().find(x => x.id === trfId);
    if (!t) return;
    const mva = t.mvaRating;
    const ref = findRefLoss(mva);
    document.getElementById('ec-mva').value    = mva;
    document.getElementById('ec-kv').value     = t.kvPrimary;
    document.getElementById('ec-noload').value = ref.noLoad;
    document.getElementById('ec-load').value   = ref.loadLoss;
    document.getElementById('ec-imp').value    = ref.impPct;
    _refFilled = true;
    recalcLive();
  }

  /* ── List view ───────────────────────────────────────────────── */
  function renderList() {
    setBreadcrumb([{ label:'Calculations' }, { label:'Efficiency Calculator' }]);
    const calcs = allCalcs();
    const canAdd = Auth.canDo('accessTesting');
    _refFilled = false;

    renderMain(`
    <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:1.5rem;">
      <div>
        <h1 class="page-title">Transformer Efficiency Calculator</h1>
        <p class="page-sub" style="color:var(--gray-500);margin:0;">IEC 60076-1 / IS 2026-1 — Loss & Efficiency Analysis</p>
      </div>
      ${canAdd ? `<button class="btn btn-primary" data-csp-onclick="ViewEfficiencyCalc.openCalc()">+ New Calculation</button>` : ''}
    </div>

    <div class="info-banner" style="margin-bottom:1.5rem;">
      <strong>IEC 60076-1 Clause 10:</strong> Efficiency η = P_out / (P_out + P_no-load + K² × P_load) × 100%.
      Maximum efficiency occurs when variable loss = constant loss (K_opt = √(P_no-load / P_load)).
    </div>

    <!-- Live Calculator Card -->
    <div class="card" style="margin-bottom:1.5rem;">
      <h3 class="section-heading">Live Efficiency Calculator</h3>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.75rem;margin-bottom:1rem;">
        <div class="form-group" style="margin:0;">
          <label for="ec-trf">Transformer</label>
          <select id="ec-trf" data-csp-onchange="ViewEfficiencyCalc.autoFillRef()">
            <option value="">Custom / Manual…</option>
            ${transformers().map(t=>`<option value="${t.id}">${t.tagNumber} (${t.mvaRating} MVA)</option>`).join('')}
          </select>
        </div>
        <div class="form-group" style="margin:0;">
          <label for="ec-mva">Rating (MVA)</label>
          <input type="number" id="ec-mva" value="1" step="0.001" min="0.001" data-csp-oninput="ViewEfficiencyCalc.recalcLive()"/>
        </div>
        <div class="form-group" style="margin:0;">
          <label for="ec-kv">HV Voltage (kV)</label>
          <input type="number" id="ec-kv" value="11" step="0.1"/>
        </div>
        <div class="form-group" style="margin:0;">
          <label for="ec-noload">No-Load Loss P₀ (W)</label>
          <input type="number" id="ec-noload" value="1000" step="1" data-csp-oninput="ViewEfficiencyCalc.recalcLive(true)"/>
        </div>
        <div class="form-group" style="margin:0;">
          <label for="ec-load">Load Loss Pk (W)</label>
          <input type="number" id="ec-load" value="10500" step="1" data-csp-oninput="ViewEfficiencyCalc.recalcLive(true)"/>
        </div>
        <div class="form-group" style="margin:0;">
          <label for="ec-imp">Impedance (%)</label>
          <input type="number" id="ec-imp" value="5.0" step="0.01"/>
        </div>
        <div class="form-group" style="margin:0;">
          <label for="ec-pf">Load Power Factor</label>
          <input type="number" id="ec-pf" value="0.85" step="0.01" min="0.1" max="1.0" data-csp-oninput="ViewEfficiencyCalc.recalcLive()"/>
        </div>
      </div>

      <div style="overflow-x:auto;">
        <table class="table table-zebra" style="min-width:600px;">
          <thead><tr>
            <th>Load %</th><th>Output (MW)</th><th>No-Load Loss (W)</th>
            <th>Load Loss (W)</th><th>Total Loss (W)</th><th>Input (MW)</th><th>Efficiency (%)</th>
          </tr></thead>
          <tbody id="ec-result-body">
            <tr><td colspan="7" style="text-align:center;color:var(--gray-500);">Enter transformer parameters above…</td></tr>
          </tbody>
        </table>
      </div>
      <div id="ec-annual-loss" style="margin-top:.75rem;font-size:.9rem;color:var(--gray-600);"></div>

      ${canAdd ? `<div style="margin-top:1rem;">
        <button class="btn btn-sm btn-primary" data-csp-onclick="ViewEfficiencyCalc.saveCalcFromLive()">💾 Save This Calculation</button>
      </div>` : ''}
    </div>

    <!-- IEC 60076-1 Optimal Load -->
    <div class="card" style="margin-bottom:1.5rem;">
      <h3 class="section-heading">Optimal Loading Point (IEC 60076-1)</h3>
      <div style="font-size:.9rem;color:var(--gray-600);line-height:1.8;">
        Maximum efficiency occurs at load K_opt where: &nbsp;<strong>K_opt = √(P₀ / Pk)</strong><br>
        For max efficiency: Variable loss (K² × Pk) = Constant loss (P₀)<br><br>
        <strong>Example:</strong> P₀ = 1000W, Pk = 10500W → K_opt = √(1000/10500) = 0.309 pu (30.9% load)<br>
        Efficiency at K_opt is the peak efficiency of the transformer.
      </div>
      <div id="ec-optimal" style="margin-top:1rem;font-weight:600;color:var(--brand-600);"></div>
    </div>

    <!-- IEC Standard Loss Reference -->
    <div class="card" style="margin-bottom:1.5rem;">
      <h3 class="section-heading">IEC 60076-1 — Typical Guaranteed Loss Values</h3>
      <div style="overflow-x:auto;">
        <table class="table table-zebra" style="min-width:500px;font-size:.85rem;">
          <thead><tr><th>Rating (MVA)</th><th>No-Load Loss P₀ (W)</th><th>Load Loss Pk (W)</th><th>Impedance (%)</th><th>η @100%, pf=0.85 (%)</th></tr></thead>
          <tbody>
            ${[1,10,25,63,100,160,250,315,400].map(mva => {
              const ref = IEC_LOSS_REF[mva] || findRefLoss(mva);
              const r = calcEfficiency(ref.noLoad, ref.loadLoss, mva, 0.85, 100);
              return `<tr><td>${mva}</td><td>${ref.noLoad.toLocaleString('en-IN')}</td><td>${ref.loadLoss.toLocaleString('en-IN')}</td><td>${ref.impPct}</td><td style="font-weight:600;color:var(--brand-600);">${r.efficiency.toFixed(4)}</td></tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- Saved calculations -->
    ${calcs.length > 0 ? `
    <div class="card">
      <h3 class="section-heading">Saved Calculations</h3>
      <table class="table table-zebra" style="overflow-x:auto;">
        <thead><tr><th>Date</th><th>Transformer</th><th>P₀ (W)</th><th>Pk (W)</th><th>η @75%</th><th>η @100%</th><th>Annual Loss (kWh)</th><th>By</th></tr></thead>
        <tbody>
          ${calcs.map(c => {
            const r75  = calcEfficiency(c.noLoadW, c.loadLossW, c.mva, c.powerFactor||0.85, 75);
            const r100 = calcEfficiency(c.noLoadW, c.loadLossW, c.mva, c.powerFactor||0.85, 100);
            const annualKWh = r75.totalLossW * 8760 / 1000;
            const t = transformers().find(x=>x.id===c.transformerId);
            return `<tr>
              <td>${fmtDate(c.createdAt)}</td>
              <td>${t ? t.tagNumber : '—'}</td>
              <td>${(c.noLoadW||0).toLocaleString('en-IN')}</td>
              <td>${(c.loadLossW||0).toLocaleString('en-IN')}</td>
              <td>${r75.efficiency.toFixed(4)}%</td>
              <td>${r100.efficiency.toFixed(4)}%</td>
              <td>${annualKWh.toLocaleString('en-IN',{maximumFractionDigits:0})}</td>
              <td>${users().find(u=>u.id===c.calculatedById)?.fullName||'—'}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>` : ''}

    <!-- Standards reference -->
    <div class="card" style="margin-top:1.5rem;">
      <h3 class="section-heading">Standards Reference</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;font-size:.88rem;color:var(--gray-600);line-height:1.7;">
        <div>
          <strong>IEC 60076-1 Cl. 10 — Efficiency</strong><br>
          η = P_out / (P_out + P₀ + K² × Pk)<br>
          P₀ = no-load loss (iron loss)<br>
          Pk = load loss at rated current (copper loss)<br>
          K = load factor (pu)
        </div>
        <div>
          <strong>IEC 60076-1 Cl. 10.1 — All-Day Efficiency</strong><br>
          η_AD = ΣP_out × t / (ΣP_out × t + ΣP_losses × t)<br>
          where sum is over 24-hour cycle.<br>
          Relevant for distribution transformers with variable load.
        </div>
        <div>
          <strong>IS 2026-1 / IEC 60076-1 Table D.1</strong><br>
          Typical guaranteed losses vary by manufacturer tier.
          Efficiency class: A0 (standard), B0, C0 (low loss), Dk0 (very low loss)
        </div>
        <div>
          <strong>Energy Savings & CO₂</strong><br>
          Annual energy loss = P_loss × 8760 hours<br>
          CO₂ (India) = Energy loss × 0.82 kgCO₂/kWh<br>
          (CEA 2022 grid emission factor for India)
        </div>
      </div>
    </div>
    `);

    // trigger initial calc
    setTimeout(() => recalcLive(), 50);
  }

  /* ── Save modal ──────────────────────────────────────────────── */
  function openCalc() {
    const trfs = transformers();
    Modal.open('Save Efficiency Calculation', `
    <form id="eff-save-form" data-csp-onsubmit="ViewEfficiencyCalc.saveCalc(event)" style="display:grid;gap:1rem;">
      <div class="form-group">
        <label for="eff-trf">Transformer</label>
        <select id="eff-trf">
          <option value="">None (generic)</option>
          ${trfs.map(t=>`<option value="${t.id}">${t.tagNumber} — ${t.mvaRating} MVA</option>`).join('')}
        </select>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;">
        <div class="form-group"><label for="eff-mva">MVA Rating</label><input type="number" id="eff-mva" value="1" step="0.001" min="0.001" required/></div>
        <div class="form-group"><label for="eff-imp">Impedance (%)</label><input type="number" id="eff-imp" value="5.0" step="0.01"/></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;">
        <div class="form-group"><label for="eff-p0">No-Load Loss P₀ (W) *</label><input type="number" id="eff-p0" min="0" step="any" required/></div>
        <div class="form-group"><label for="eff-pk">Load Loss Pk at rated (W) *</label><input type="number" id="eff-pk" min="0" step="any" required/></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;">
        <div class="form-group"><label for="eff-pf">Load Power Factor</label><input type="number" id="eff-pf" value="0.85" step="0.01" min="0.1" max="1"/></div>
        <div class="form-group">
          <label for="eff-src">Source of Data</label>
          <select id="eff-src">
            <option value="FACTORY_TEST">Factory Test Certificate</option>
            <option value="FIELD_MEASURED">Field Measured</option>
            <option value="IEC_TABLE">IEC 60076-1 Table (reference)</option>
            <option value="NAMEPLATE">Nameplate</option>
          </select>
        </div>
      </div>
      <div class="form-group"><label for="eff-notes">Notes</label><textarea id="eff-notes" rows="2"></textarea></div>
      <div style="display:flex;gap:.5rem;justify-content:flex-end;">
        <button type="button" class="btn" data-csp-onclick="Modal.close()">Cancel</button>
        <button type="submit" class="btn btn-primary">Save</button>
      </div>
    </form>`);
  }

  function saveCalcFromLive() {
    if (!Auth.canDo('accessTesting')) { toast('You do not have permission to save calculations', 'error'); return; }
    const mva    = Number(document.getElementById('ec-mva')?.value);
    const noLoad = Number(document.getElementById('ec-noload')?.value);
    const loadL  = Number(document.getElementById('ec-load')?.value);
    const pf = Number(document.getElementById('ec-pf')?.value);
    if (![mva, noLoad, loadL, pf].every(Number.isFinite) || mva <= 0 || noLoad < 0 || loadL < 0 || noLoad + loadL === 0 || pf <= 0 || pf > 1) { toast('Enter positive MVA, power factor from 0 to 1, and non-negative losses','error'); return; }
    const u = Auth.currentUser();
    const trfId = document.getElementById('ec-trf')?.value || null;
    const rec = {
      transformerId: trfId || null,
      mva, noLoadW: noLoad, loadLossW: loadL,
      powerFactor: pf,
      impedancePct: parseFloat(document.getElementById('ec-imp')?.value) || null,
      source: _refFilled ? 'IEC_TABLE' : 'FIELD_MEASURED',
      calculatedById: u.id,
    };
    const ins = DB.insert('efficiencyCalcs', rec);
    DB.audit(u.id, 'EfficiencyCalc', ins.id, 'CREATE', null, rec);
    toast('Calculation saved', 'success');
    renderList();
  }

  function saveCalc(e) {
    e.preventDefault();
    if (!Auth.canDo('accessTesting')) { toast('You do not have permission to save calculations', 'error'); return; }
    const u = Auth.currentUser();
    const rec = {
      transformerId: document.getElementById('eff-trf').value || null,
      mva:       parseFloat(document.getElementById('eff-mva').value),
      noLoadW:   parseFloat(document.getElementById('eff-p0').value),
      loadLossW: parseFloat(document.getElementById('eff-pk').value),
      powerFactor: Number(document.getElementById('eff-pf').value),
      impedancePct: parseFloat(document.getElementById('eff-imp').value) || null,
      source: document.getElementById('eff-src').value,
      notes:  document.getElementById('eff-notes').value,
      calculatedById: u.id,
    };
    if (![rec.mva, rec.noLoadW, rec.loadLossW, rec.powerFactor].every(Number.isFinite) || rec.mva <= 0 || rec.noLoadW < 0 || rec.loadLossW < 0 || rec.noLoadW + rec.loadLossW === 0 || rec.powerFactor <= 0 || rec.powerFactor > 1) { toast('Enter positive MVA, power factor from 0 to 1, and non-negative losses','error'); return; }
    const ins = DB.insert('efficiencyCalcs', rec);
    DB.audit(u.id, 'EfficiencyCalc', ins.id, 'CREATE', null, rec);
    Modal.close();
    toast('Efficiency calculation saved', 'success');
    renderList();
  }

  // Expose for inline onchange
  function _IEC_LOSS_REF() { return IEC_LOSS_REF; }
  function _calcEff(a,b,c,d,e) { return calcEfficiency(a,b,c,d,e); }

  function render() {
    renderList();
  }

  return { render, recalcLive, autoFillRef, openCalc, saveCalc, saveCalcFromLive, IEC_LOSS_REF: _IEC_LOSS_REF, calcEfficiency: _calcEff };
})();

Router.register('/efficiencycalc', () => ViewEfficiencyCalc.render());
