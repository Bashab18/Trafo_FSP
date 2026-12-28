/**
 * shortcircuit.js — Short Circuit Withstand Assessment
 * Standards: IEC 60076-5, IEEE C57.12.00
 */
const ViewShortCircuit = (() => {

  /* ── helpers ─────────────────────────────────────────────────── */
  function users()        { return DB.all('users'); }
  function transformers() { return DB.all('transformers'); }
  function workOrders()   { return DB.all('workOrders'); }
  function records()      { return DB.all('shortCircuitRecords').sort((a,b)=>String(b.eventDate || '').localeCompare(String(a.eventDate || ''))); }

  function userName(id) {
    const u = users().find(x => x.id === id);
    return u ? u.fullName : '—';
  }
  function trfTag(id) {
    const t = transformers().find(x => x.id === id);
    return t ? t.tagNumber : '—';
  }

  // IEC 60076-5: short circuit strength — impedance change limit
  // ΔZ% alarm: > 1% for transformers ≥ 100MVA
  //            > 2% for 10–100 MVA
  //            > 4% for < 10 MVA
  function scImpedanceLimit(mva) {
    if (mva >= 100) return 1.0;
    if (mva >= 10)  return 2.0;
    return 4.0;
  }

  function deltaZBadge(deltaZ, mva) {
    const lim = scImpedanceLimit(mva);
    if (Math.abs(deltaZ) <= lim)          return '<span class="badge badge-green">PASS (ΔZ≤'+lim+'%)</span>';
    if (Math.abs(deltaZ) <= lim * 1.5)    return '<span class="badge badge-yellow">CAUTION</span>';
    return '<span class="badge badge-red">FAIL (ΔZ>'+lim+'%)</span>';
  }

  /* ── List view ───────────────────────────────────────────────── */
  function renderList() {
    setBreadcrumb([{ label:'Tests' }, { label:'Short Circuit Assessment' }]);
    const recs   = records();
    const pass   = recs.filter(r => r.overallResult === 'PASS').length;
    const fail   = recs.filter(r => r.overallResult === 'FAIL').length;
    const caution= recs.filter(r => r.overallResult === 'CAUTION').length;
    const canAdd = Auth.canDo('manageProjects');
    const canManage = canAdd;

    renderMain(`
    <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:1.5rem;">
      <div>
        <h1 class="page-title">Short Circuit Assessment</h1>
        <p class="page-sub" style="color:var(--gray-500);margin:0;">IEC 60076-5 — Ability to Withstand Short Circuit</p>
      </div>
      ${canAdd ? `<button class="btn btn-primary" data-csp-onclick="ViewShortCircuit.openCreate()">+ New Record</button>` : ''}
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:1rem;margin-bottom:1.5rem;">
      ${statCard('Total',recs.length,'var(--brand-500)')}
      ${statCard('Pass',pass,'#16a34a')}
      ${statCard('Caution',caution,'#d97706')}
      ${statCard('Fail',fail,'#dc2626')}
    </div>

    <div class="info-banner warning" style="margin-bottom:1.5rem;">
      <strong>IEC 60076-5 Clause 8.2:</strong> A transformer has withstood a short circuit if the impedance change (ΔZ%) after test is within limits:
      ≥100 MVA → ≤1% | 10–100 MVA → ≤2% | &lt;10 MVA → ≤4%. SFRA comparison and visual inspection are also required.
    </div>

    ${recs.length === 0 ? `<div class="empty-state"><div class="empty-icon">⚡</div><p>No short circuit records yet.</p></div>` : `
    <div class="card" style="overflow:auto;">
      <table class="table table-zebra table-clickable">
        <thead><tr>
          <th>Event Date</th><th>Transformer</th><th>Type</th>
          <th>Fault Current (kA)</th><th>Duration (ms)</th>
          <th>Z Before (%)</th><th>Z After (%)</th><th>ΔZ (%)</th>
          <th>SFRA</th><th>Result</th><th>Actions</th>
        </tr></thead>
        <tbody>
          ${recs.map(r => {
            const t = transformers().find(x => x.id === r.transformerId);
            const mva = t ? t.mvaRating : 100;
            const dz = r.impedanceAfterPct != null && r.impedanceBeforePct != null
              ? ((r.impedanceAfterPct - r.impedanceBeforePct) / r.impedanceBeforePct * 100).toFixed(3)
              : '—';
            return `<tr data-csp-onclick="Router.navigate('/shortcircuit/${r.id}')">
              <td>${fmtDate(r.eventDate)}</td>
              <td><strong>${trfTag(r.transformerId)}</strong></td>
              <td><span class="chip chip-blue">${r.faultType||'—'}</span></td>
              <td>${r.faultCurrentKA||'—'}</td>
              <td>${r.durationMs||'—'}</td>
              <td>${r.impedanceBeforePct != null ? r.impedanceBeforePct+'%' : '—'}</td>
              <td>${r.impedanceAfterPct  != null ? r.impedanceAfterPct+'%'  : '—'}</td>
              <td>${dz !== '—' ? deltaZBadge(parseFloat(dz), mva) : '—'}</td>
              <td>${r.sfraCompared ? '<span class="badge badge-blue">Done</span>' : '<span class="badge badge-gray">—</span>'}</td>
              <td>${badge(r.overallResult||'PENDING')}</td>
              <td>${canManage ? `<button class="btn btn-sm btn-danger" data-csp-onclick="event.stopPropagation();ViewShortCircuit.deleteRecord('${r.id}')">Delete</button>` : ''}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`}

    <div class="card" style="margin-top:1.5rem;">
      <h3 style="font-weight:600;margin-bottom:1rem;">IEC 60076-5 Impedance Change Limits</h3>
      <table class="table">
        <thead><tr><th>Rating (MVA)</th><th>Max ΔZ (%)</th><th>Notes</th></tr></thead>
        <tbody>
          <tr><td>≥ 100 MVA</td><td style="color:var(--brand-600);font-weight:600;">≤ 1.0 %</td><td>Including auto-transformers</td></tr>
          <tr><td>10 – 100 MVA</td><td style="color:var(--brand-600);font-weight:600;">≤ 2.0 %</td><td></td></tr>
          <tr><td>&lt; 10 MVA</td><td style="color:var(--brand-600);font-weight:600;">≤ 4.0 %</td><td>Distribution class</td></tr>
        </tbody>
      </table>
      <p style="color:var(--gray-500);font-size:.85rem;margin-top:.75rem;">
        ΔZ% = (Z_after – Z_before) / Z_before × 100. Also required: SFRA post-fault comparison per IEC 60076-18,
        visual inspection, and repeat DGA within 48h per IEC 60599.
      </p>
    </div>
    `);
  }

  function statCard(label, val, color) {
    return `<div class="card" style="text-align:center;padding:1rem;">
      <div style="font-size:1.8rem;font-weight:700;color:${color};">${val}</div>
      <div style="color:var(--gray-500);font-size:.85rem;">${label}</div>
    </div>`;
  }

  /* ── Detail view ─────────────────────────────────────────────── */
  function renderDetail(id) {
    const r = DB.find('shortCircuitRecords', id);
    if (!r) { toast('Record not found','error'); return renderList(); }
    const t = transformers().find(x => x.id === r.transformerId);
    const mva = t ? t.mvaRating : 100;
    const dz = r.impedanceAfterPct != null && r.impedanceBeforePct != null
      ? ((r.impedanceAfterPct - r.impedanceBeforePct) / r.impedanceBeforePct * 100).toFixed(3)
      : null;
    const lim = scImpedanceLimit(mva);

    setBreadcrumb([
      { label:'Tests' },
      { label:'Short Circuit Assessment', href:'#/shortcircuit' },
      { label: r.recordNo || id.slice(0,8) }
    ]);

    renderMain(`
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1.5rem;flex-wrap:wrap;gap:.75rem;">
      <div>
        <h1 class="page-title">${r.recordNo || 'SC Record'}</h1>
        <p style="color:var(--gray-500);margin:0;">Short Circuit Event Assessment — ${trfTag(r.transformerId)}</p>
      </div>
      <div style="display:flex;gap:.5rem;">
        ${badge(r.overallResult||'PENDING')}
        <button class="btn btn-sm" data-csp-onclick="window.print()">🖨 Print</button>
      </div>
    </div>

    <div class="spec-grid" style="margin-bottom:1.5rem;">
      <div><span class="spec-label">Transformer</span><span class="spec-value">${trfTag(r.transformerId)} — ${t ? t.serialNumber : ''}</span></div>
      <div><span class="spec-label">MVA Rating</span><span class="spec-value">${mva} MVA</span></div>
      <div><span class="spec-label">Event Date</span><span class="spec-value">${fmtDateTime(r.eventDate)}</span></div>
      <div><span class="spec-label">Fault Type</span><span class="spec-value">${r.faultType||'—'}</span></div>
      <div><span class="spec-label">Fault Current</span><span class="spec-value">${r.faultCurrentKA||'—'} kA</span></div>
      <div><span class="spec-label">Duration</span><span class="spec-value">${r.durationMs||'—'} ms</span></div>
      <div><span class="spec-label">Recorded By</span><span class="spec-value">${userName(r.recordedById)}</span></div>
      <div><span class="spec-label">Standard</span><span class="spec-value">IEC 60076-5</span></div>
    </div>

    ${dz != null ? `
    <div class="info-banner ${Math.abs(parseFloat(dz))>lim?'danger':Math.abs(parseFloat(dz))>lim*0.7?'warning':'success'}" style="margin-bottom:1.5rem;">
      <strong>Impedance Change ΔZ = ${dz}%</strong> &nbsp;|&nbsp; IEC 60076-5 limit for ${mva} MVA: ≤ ${lim}%
      &nbsp;→&nbsp; ${deltaZBadge(parseFloat(dz), mva)}
    </div>` : ''}

    <div class="tabs" id="sc-tabs">
      <button class="tab-btn active" data-csp-onclick="ViewShortCircuit.switchTab('sc-tabs',0,this)">Impedance Test</button>
      <button class="tab-btn"        data-csp-onclick="ViewShortCircuit.switchTab('sc-tabs',1,this)">Short Circuit Data</button>
      <button class="tab-btn"        data-csp-onclick="ViewShortCircuit.switchTab('sc-tabs',2,this)">Post-Fault Checks</button>
      <button class="tab-btn"        data-csp-onclick="ViewShortCircuit.switchTab('sc-tabs',3,this)">IEC 60076-5 Reference</button>
    </div>

    <!-- Tab 0: Impedance -->
    <div class="tab-panel active" style="margin-top:1rem;">
      <div class="card">
        <h3 class="section-heading">Impedance Measurement (IEC 60076-5 Clause 8.2)</h3>
        <table class="table">
          <thead><tr><th>Parameter</th><th>Before Fault</th><th>After Fault</th><th>Change</th><th>Limit</th><th>Status</th></tr></thead>
          <tbody>
            <tr>
              <td>Positive Seq. Impedance Z₁ (%)</td>
              <td>${r.impedanceBeforePct != null ? r.impedanceBeforePct : '—'}</td>
              <td>${r.impedanceAfterPct  != null ? r.impedanceAfterPct  : '—'}</td>
              <td>${dz != null ? dz+'%' : '—'}</td>
              <td>≤ ${lim}%</td>
              <td>${dz != null ? deltaZBadge(parseFloat(dz), mva) : '—'}</td>
            </tr>
            <tr>
              <td>Zero Seq. Impedance Z₀ (%)</td>
              <td>${r.z0BeforePct != null ? r.z0BeforePct : '—'}</td>
              <td>${r.z0AfterPct  != null ? r.z0AfterPct  : '—'}</td>
              <td>${r.z0BeforePct != null && r.z0AfterPct != null ? ((r.z0AfterPct-r.z0BeforePct)/r.z0BeforePct*100).toFixed(3)+'%' : '—'}</td>
              <td>≤ ${lim}%</td>
              <td>—</td>
            </tr>
          </tbody>
        </table>
        <p style="color:var(--gray-500);font-size:.85rem;margin-top:.75rem;">
          Test method: Short circuit one winding, apply reduced voltage to other. Measure V, I, power at rated frequency. IEC 60076-1 Clause 11.
        </p>
      </div>
    </div>

    <!-- Tab 1: SC Data -->
    <div class="tab-panel" style="margin-top:1rem;">
      <div class="card">
        <h3 class="section-heading">Short Circuit Event Data</h3>
        <div class="spec-grid">
          <div><span class="spec-label">Fault Type</span><span class="spec-value">${r.faultType||'—'}</span></div>
          <div><span class="spec-label">Symmetrical Fault Current (kA)</span><span class="spec-value">${r.faultCurrentKA||'—'}</span></div>
          <div><span class="spec-label">Peak Fault Current (kA)</span><span class="spec-value">${r.peakCurrentKA||'—'}</span></div>
          <div><span class="spec-label">Duration (ms)</span><span class="spec-value">${r.durationMs||'—'}</span></div>
          <div><span class="spec-label">Number of Shots</span><span class="spec-value">${r.numberOfShots||1}</span></div>
          <div><span class="spec-label">Fault Location</span><span class="spec-value">${r.faultLocation||'—'}</span></div>
          <div><span class="spec-label">System Voltage (kV)</span><span class="spec-value">${r.systemVoltageKV||'—'}</span></div>
          <div><span class="spec-label">X/R Ratio</span><span class="spec-value">${r.xrRatio||'—'}</span></div>
        </div>
      </div>
      <div class="card" style="margin-top:1rem;">
        <h3 class="section-heading">IEC 60076-5 Short Circuit Capability Formula</h3>
        <div style="background:var(--gray-50);border-radius:var(--radius-sm);padding:1rem;font-family:monospace;font-size:.85rem;line-height:1.8;">
          Asymmetrical peak current: î_pk = √2 × κ × I_k<br>
          κ = 1.02 + 0.98 × exp(-3 × R/X) &nbsp;[IEC 60076-5 Eq. 1]<br>
          Thermal equivalent current: I_th = I_k × √(1 + (τ/Tk) × (κ²/2 - 1))<br>
          where τ = DC time constant = X/(ω×R), T_k = fault duration
        </div>
      </div>
    </div>

    <!-- Tab 2: Post-fault checks -->
    <div class="tab-panel" style="margin-top:1rem;">
      <div class="card">
        <h3 class="section-heading">Post-Fault Inspection Checklist (IEC 60076-5 Clause 8)</h3>
        <table class="table">
          <thead><tr><th>Check</th><th>Result</th><th>Notes</th></tr></thead>
          <tbody>
            <tr><td>Visual inspection — no oil leaks</td><td>${chk(r.checks?.noOilLeak)}</td><td>${r.checks?.noOilLeakNote||''}</td></tr>
            <tr><td>Visual inspection — no bushing damage</td><td>${chk(r.checks?.noBushingDamage)}</td><td></td></tr>
            <tr><td>Buchholz relay not tripped / gas-free</td><td>${chk(r.checks?.buchholzClear)}</td><td>${r.checks?.buchholzNote||''}</td></tr>
            <tr><td>PRD not activated</td><td>${chk(r.checks?.prdClear)}</td><td></td></tr>
            <tr><td>SFRA comparison with baseline</td><td>${chk(r.sfraCompared)}</td><td>${r.sfraNote||''}</td></tr>
            <tr><td>DGA sample taken within 48h post-fault</td><td>${chk(r.dgaTaken)}</td><td>${r.dgaNote||''}</td></tr>
            <tr><td>IR / Insulation resistance re-test</td><td>${chk(r.irRetested)}</td><td></td></tr>
          </tbody>
        </table>
      </div>
      ${r.observations ? `<div class="card" style="margin-top:1rem;"><h3 class="section-heading">Observations</h3><p>${r.observations}</p></div>` : ''}
    </div>

    <!-- Tab 3: Reference -->
    <div class="tab-panel" style="margin-top:1rem;">
      <div class="card">
        <h3 class="section-heading">IEC 60076-5:2006 — Key Requirements</h3>
        <table class="table">
          <thead><tr><th>Rating</th><th>Max ΔZ (pos. seq.)</th><th>Required Tests</th></tr></thead>
          <tbody>
            <tr><td>≥ 100 MVA</td><td>≤ 1.0 %</td><td>Impedance, SFRA, DGA, Visual</td></tr>
            <tr><td>10 – 100 MVA</td><td>≤ 2.0 %</td><td>Impedance, SFRA, Visual</td></tr>
            <tr><td>&lt; 10 MVA</td><td>≤ 4.0 %</td><td>Impedance, Visual</td></tr>
          </tbody>
        </table>
        <div style="margin-top:1rem;color:var(--gray-600);font-size:.9rem;line-height:1.7;">
          <strong>Clause 4.3 — Test current:</strong> The fault current shall correspond to minimum short-circuit impedance of the system.
          For 3-phase test: I_sc = U_n / (√3 × Z_k).<br><br>
          <strong>Clause 8.3 — Acceptance:</strong> After short circuit test, the transformer shall be capable of carrying rated current continuously and shall show no sign of internal fault (via DGA and SFRA).<br><br>
          <strong>IEEE C57.12.00 Table 10:</strong> Comparable requirements; uses ΔZ ≤ 1% for ≥100 MVA.
        </div>
      </div>
    </div>
    `);
  }

  function chk(val) {
    if (val === true  || val === 'YES') return '<span class="badge badge-green">✓</span>';
    if (val === false || val === 'NO')  return '<span class="badge badge-red">✗</span>';
    return '<span class="badge badge-gray">—</span>';
  }

  /* ── Create modal ────────────────────────────────────────────── */
  function openCreate() {
    if (!Auth.canDo('manageProjects')) { toast('Permission denied', 'error'); return; }
    const trfs = transformers();
    Modal.open('New Short Circuit Record', `
    <form id="sc-form" data-csp-onsubmit="ViewShortCircuit.save(event)" style="display:grid;gap:1rem;">
      <div style="background:var(--gray-50);padding:.75rem;border-radius:var(--radius-sm);font-size:.85rem;color:var(--gray-600);">
        IEC 60076-5 — Record short circuit events and post-fault impedance measurements.
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;">
        <div class="form-group">
          <label for="sc-trf">Transformer *</label>
          <select id="sc-trf" required data-csp-onchange="ViewShortCircuit.loadWOs(this.value)">
            <option value="">Select transformer…</option>
            ${trfs.map(t=>`<option value="${t.id}">${t.tagNumber} — ${t.serialNumber}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="sc-wo">Work Order</label>
          <select id="sc-wo"><option value="">Select WO…</option></select>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;">
        <div class="form-group"><label for="sc-no">Record No</label><input id="sc-no" placeholder="SC-2025-001"/></div>
        <div class="form-group"><label for="sc-date">Event Date *</label><input type="datetime-local" id="sc-date" required/></div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;">
        <div class="form-group">
          <label for="sc-type">Fault Type *</label>
          <select id="sc-type" required>
            <option value="">Select…</option>
            <option value="3-PHASE_SYMMETRICAL">3-Phase Symmetrical</option>
            <option value="PHASE_TO_PHASE">Phase-to-Phase</option>
            <option value="SINGLE_PHASE_EARTH">Single Phase to Earth</option>
            <option value="DOUBLE_PHASE_EARTH">Double Phase to Earth</option>
            <option value="INRUSH_TEST">Inrush Test (Laboratory)</option>
          </select>
        </div>
        <div class="form-group"><label for="sc-sysvolt">System Voltage (kV)</label><input type="number" id="sc-sysvolt" step="0.1"/></div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.75rem;">
        <div class="form-group"><label for="sc-ikA">Sym. Fault Current (kA)</label><input type="number" id="sc-ikA" step="0.01" placeholder="e.g. 25.5"/></div>
        <div class="form-group"><label for="sc-ipk">Peak Current (kA)</label><input type="number" id="sc-ipk" step="0.01"/></div>
        <div class="form-group"><label for="sc-dur">Duration (ms)</label><input type="number" id="sc-dur" step="1" placeholder="e.g. 150"/></div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;">
        <div class="form-group"><label for="sc-shots">Number of Shots</label><input type="number" id="sc-shots" value="1" min="1" max="20"/></div>
        <div class="form-group"><label for="sc-xr">X/R Ratio</label><input type="number" id="sc-xr" step="0.1" placeholder="e.g. 14.0"/></div>
      </div>

      <h4 style="font-weight:600;margin:.5rem 0 0;">Impedance Measurement (IEC 60076-5 Cl. 8.2)</h4>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;">
        <div class="form-group"><label for="sc-zb">Z₁ Before Fault (%)</label><input type="number" id="sc-zb" step="0.001" placeholder="e.g. 12.145"/></div>
        <div class="form-group"><label for="sc-za">Z₁ After Fault (%)</label><input type="number" id="sc-za" step="0.001" data-csp-onchange="ViewShortCircuit.calcDZ()" placeholder="e.g. 12.182"/></div>
      </div>
      <div id="sc-dz-result" style="font-weight:600;color:var(--brand-600);"></div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;">
        <div class="form-group"><label for="sc-z0b">Z₀ Before Fault (%)</label><input type="number" id="sc-z0b" step="0.001"/></div>
        <div class="form-group"><label for="sc-z0a">Z₀ After Fault (%)</label><input type="number" id="sc-z0a" step="0.001"/></div>
      </div>

      <h4 style="font-weight:600;margin:.5rem 0 0;">Post-Fault Checks</h4>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.5rem;">
        ${checkRow('sc-chk-oil',    'No oil leaks observed')}
        ${checkRow('sc-chk-bush',   'No bushing damage')}
        ${checkRow('sc-chk-buch',   'Buchholz relay clear')}
        ${checkRow('sc-chk-prd',    'PRD not activated')}
        ${checkRow('sc-chk-sfra',   'SFRA comparison done')}
        ${checkRow('sc-chk-dga',    'DGA sample taken within 48h')}
        ${checkRow('sc-chk-ir',     'IR test repeated')}
      </div>

      <div class="form-group"><label for="sc-loc">Fault Location</label><input id="sc-loc" placeholder="e.g. Bus-1 Bay 4, 400kV system"/></div>
      <div class="form-group"><label for="sc-obs">Observations</label><textarea id="sc-obs" rows="3" placeholder="Post-fault visual inspection findings…"></textarea></div>

      <div class="form-group">
        <label for="sc-by">Recorded By</label>
        <select id="sc-by">
          ${users().map(u=>`<option value="${u.id}">${u.fullName} — ${roleLabel(u.role)}</option>`).join('')}
        </select>
      </div>

      <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:.5rem;">
        <button type="button" class="btn" data-csp-onclick="Modal.close()">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Record</button>
      </div>
    </form>`);
  }

  function checkRow(id, label) {
    return `<label style="display:flex;align-items:center;gap:.5rem;cursor:pointer;font-size:.9rem;">
      <input type="checkbox" id="${id}"/> ${label}
    </label>`;
  }

  function loadWOs(trfId) {
    const sel = document.getElementById('sc-wo');
    if (!sel) return;
    const wos = workOrders().filter(w => w.transformerId === trfId);
    sel.innerHTML = '<option value="">Select WO…</option>' +
      wos.map(w=>`<option value="${w.id}">${w.workOrderCode}</option>`).join('');
  }

  function calcDZ() {
    const zb = parseFloat(document.getElementById('sc-zb')?.value);
    const za = parseFloat(document.getElementById('sc-za')?.value);
    const trfId = document.getElementById('sc-trf')?.value;
    const t = transformers().find(x => x.id === trfId);
    const mva = t ? t.mvaRating : 100;
    const div = document.getElementById('sc-dz-result');
    if (!div) return;
    if (isNaN(zb) || isNaN(za) || zb === 0) { div.textContent = ''; return; }
    const dz = ((za - zb) / zb * 100);
    const lim = scImpedanceLimit(mva);
    div.innerHTML = `ΔZ = ${dz.toFixed(3)}% &nbsp; ${deltaZBadge(dz, mva)} &nbsp; (Limit ≤ ${lim}% per IEC 60076-5)`;
  }

  function save(e) {
    e.preventDefault();
    if (!Auth.canDo('manageProjects')) { toast('Permission denied', 'error'); return; }
    const u = Auth.currentUser();
    const transformerId = document.getElementById('sc-trf').value;
    const t = transformers().find(x => x.id === transformerId);
    const mva = t ? t.mvaRating : 100;
    const zb = parseFloat(document.getElementById('sc-zb').value) || null;
    const za = parseFloat(document.getElementById('sc-za').value) || null;
    const dz = (zb && za) ? (za - zb) / zb * 100 : null;
    const lim = scImpedanceLimit(mva);
    let overall = 'PENDING';
    if (dz !== null) {
      overall = Math.abs(dz) <= lim ? 'PASS' : Math.abs(dz) <= lim * 1.5 ? 'CAUTION' : 'FAIL';
      const checksDone = ['sc-chk-oil','sc-chk-bush','sc-chk-buch','sc-chk-prd','sc-chk-sfra','sc-chk-dga']
        .every(cid => document.getElementById(cid).checked);
      if (overall === 'PASS' && !checksDone) overall = 'CAUTION';
    }

    const rec = {
      recordNo: document.getElementById('sc-no').value || `SC-${Date.now()}`,
      transformerId,
      workOrderId: document.getElementById('sc-wo').value || null,
      eventDate: new Date(document.getElementById('sc-date').value).toISOString(),
      faultType: document.getElementById('sc-type').value,
      systemVoltageKV: parseFloat(document.getElementById('sc-sysvolt').value) || null,
      faultCurrentKA: parseFloat(document.getElementById('sc-ikA').value) || null,
      peakCurrentKA: parseFloat(document.getElementById('sc-ipk').value) || null,
      durationMs: parseFloat(document.getElementById('sc-dur').value) || null,
      numberOfShots: parseInt(document.getElementById('sc-shots').value) || 1,
      xrRatio: parseFloat(document.getElementById('sc-xr').value) || null,
      impedanceBeforePct: zb,
      impedanceAfterPct: za,
      z0BeforePct: parseFloat(document.getElementById('sc-z0b').value) || null,
      z0AfterPct: parseFloat(document.getElementById('sc-z0a').value) || null,
      checks: {
        noOilLeak:       document.getElementById('sc-chk-oil').checked,
        noBushingDamage: document.getElementById('sc-chk-bush').checked,
        buchholzClear:   document.getElementById('sc-chk-buch').checked,
        prdClear:        document.getElementById('sc-chk-prd').checked,
      },
      sfraCompared: document.getElementById('sc-chk-sfra').checked,
      dgaTaken:     document.getElementById('sc-chk-dga').checked,
      irRetested:   document.getElementById('sc-chk-ir').checked,
      faultLocation: document.getElementById('sc-loc').value,
      observations: document.getElementById('sc-obs').value,
      recordedById: document.getElementById('sc-by').value,
      overallResult: overall,
      standard: 'IEC 60076-5',
    };

    const inserted = DB.insert('shortCircuitRecords', rec);
    DB.audit(u.id, 'ShortCircuitRecord', inserted.id, 'CREATE', null, rec);
    Modal.close();
    toast('Short circuit record saved — ' + overall, overall === 'PASS' ? 'success' : overall === 'FAIL' ? 'error' : 'default');
    renderList();
  }

  function deleteRecord(id) {
    if (!Auth.canDo('manageProjects')) { toast('Permission denied', 'error'); return; }
    Modal.confirmDanger('Delete Short Circuit Record', 'Delete this short circuit record?', () => {
      const u = Auth.currentUser();
      const rec = DB.find('shortCircuitRecords', id);
      DB.audit(u.id, 'ShortCircuitRecord', id, 'DELETE', rec, null);
      DB.delete('shortCircuitRecords', id);
      toast('Record deleted', 'default');
      renderList();
    });
  }

  /* ── Tab switcher helper ─────────────────────────────────────── */
  function switchTab(containerId, idx, btn) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.querySelectorAll('.tab-btn').forEach((b,i) => b.classList.toggle('active', i === idx));
    const panels = container.parentElement.querySelectorAll('.tab-panel');
    panels.forEach((p,i) => p.classList.toggle('active', i === idx));
  }

  /* ── render dispatcher ───────────────────────────────────────── */
  function render(params) {
    if (params && params.id) renderDetail(params.id);
    else renderList();
  }

  return { render, openCreate, save, loadWOs, calcDZ, deleteRecord, switchTab };
})();

Router.register('/shortcircuit',     () => ViewShortCircuit.render(), 'accessTesting');
Router.register('/shortcircuit/:id', p  => ViewShortCircuit.render(p), 'accessTesting');
