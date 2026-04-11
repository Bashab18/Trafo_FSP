/**
 * views/dga.js — Dissolved Gas Analysis with Rogers Ratio & IEC Ratio methods
 */

const ViewDGA = (() => {

  function render(transformerId) {
    setBreadcrumb([{ label: 'DGA Analysis' }]);

    const transformers = Transformers.all();
    const readings = transformerId
      ? DGAReadings.byTransformer(transformerId)
      : DGAReadings.all().sort((a,b) => b.sampledAt.localeCompare(a.sampledAt));

    const selTransformer = transformerId ? Transformers.find(transformerId) : null;

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">DGA Analysis</div>
          <div class="page-sub">Dissolved Gas Analysis — Rogers Ratio & IEC 60599 methods</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="ViewDGA.openAddReading()">${iconPlus()} Record DGA Sample</button>
        </div>
      </div>

      <!-- Transformer filter -->
      <div class="filter-bar">
        <select id="dga-tf-filter" onchange="ViewDGA.filterByTransformer(this.value)">
          <option value="">All Transformers</option>
          ${transformers.map(t => `<option value="${t.id}" ${transformerId===t.id?'selected':''}>${t.tagNumber} (${t.serialNumber})</option>`).join('')}
        </select>
      </div>

      <!-- Readings table -->
      <div class="card mb-4">
        <div class="card-header"><h3>DGA Readings History</h3></div>
        ${readings.length === 0
          ? `<div class="card-body"><div class="empty-state"><p>No DGA readings recorded yet</p></div></div>`
          : `<div class="table-wrap"><table>
              <thead><tr>
                <th>Sampled</th><th>Transformer</th><th>H₂</th><th>CH₄</th><th>C₂H₂</th>
                <th>C₂H₄</th><th>CO</th><th>TDCG</th><th>Rogers</th><th>Severity</th><th>Actions</th>
              </tr></thead>
              <tbody>
                ${readings.map(r => {
                  const t = Transformers.find(r.transformerId);
                  const analysis = analyzeRogers(r);
                  const tdcgSev  = tdcgSeverity(r.tdcg);
                  return `<tr>
                    <td class="text-sm">${fmtDate(r.sampledAt)}</td>
                    <td class="text-sm">${t ? t.tagNumber : '—'}</td>
                    <td>${r.h2}</td><td>${r.ch4}</td><td>${r.c2h2}</td>
                    <td>${r.c2h4}</td><td>${r.co}</td>
                    <td class="font-medium">${r.tdcg}</td>
                    <td class="text-sm">${analysis.faultCode}</td>
                    <td><span class="badge severity-${tdcgSev.level} ${tdcgSev.cls}">${tdcgSev.level}</span></td>
                    <td>
                      <button class="btn btn-secondary btn-sm" onclick="ViewDGA.showAnalysis('${r.id}')">Analyse</button>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table></div>`}
      </div>

      <!-- Reference guide -->
      <div class="card">
        <div class="card-header"><h3>TDCG Severity Reference (IEEE C57.104)</h3></div>
        <div class="card-body">
          <div class="dga-grid" style="grid-template-columns:repeat(4,1fr)">
            ${[
              { range:'< 720 ppm',   level:'NORMAL',      desc:'Normal ageing. Continue routine monitoring.' },
              { range:'720–1920 ppm',level:'MONITOR',     desc:'Increased gas generation. Increase sampling frequency.' },
              { range:'1921–4630 ppm',level:'INVESTIGATE',desc:'High gas levels. Investigate and consider outage.' },
              { range:'> 4630 ppm',  level:'CRITICAL',    desc:'Very high levels. Plan immediate corrective action.' },
            ].map(r => `
              <div class="dga-result severity-${r.level}">
                <div class="font-semibold">${r.level}</div>
                <div class="text-sm font-medium">${r.range}</div>
                <div class="text-xs mt-1">${r.desc}</div>
              </div>`).join('')}
          </div>
        </div>
      </div>
    `);
  }

  /* ── Analysis modal ────────────────────────────────────────────────── */
  function showAnalysis(readingId) {
    const r = DGAReadings.all().find(x => x.id === readingId);
    if (!r) return;
    const t        = Transformers.find(r.transformerId);
    const rogers   = analyzeRogers(r);
    const iec      = analyzeIEC(r);
    const duvall   = analyzeDuvall(r);
    const tdcgSev  = tdcgSeverity(r.tdcg);

    Modal.open(`DGA Analysis — ${t ? t.tagNumber : 'Unknown'}`, `
      <div class="mb-3">
        <div class="alert alert-info">
          Sample date: ${fmtDate(r.sampledAt)} · Method: ${r.sampleMethod} · TDCG: <strong>${r.tdcg} ppm</strong>
        </div>
      </div>

      <!-- Gas values -->
      <h4 style="font-size:.88rem;font-weight:600;margin-bottom:.5rem">Gas Concentrations (ppm)</h4>
      <div class="dga-grid mb-4" style="grid-template-columns:repeat(5,1fr)">
        ${[['H₂',r.h2],['CH₄',r.ch4],['C₂H₆',r.c2h6],['C₂H₄',r.c2h4],['C₂H₂',r.c2h2],
           ['CO',r.co],['CO₂',r.co2],['O₂',r.o2],['N₂',r.n2],['TDCG',r.tdcg]].map(([k,v]) =>
          `<div style="background:var(--gray-50);border:1px solid var(--gray-200);border-radius:6px;padding:.5rem;text-align:center">
            <div style="font-size:.7rem;color:var(--gray-500)">${k}</div>
            <div style="font-weight:700">${v}</div>
          </div>`).join('')}
      </div>

      <!-- Severity -->
      <div class="dga-result severity-${tdcgSev.level} mb-4">
        <div class="font-semibold">Overall Severity: ${tdcgSev.level}</div>
        <div class="text-sm">${tdcgSev.desc}</div>
      </div>

      <!-- Rogers Ratio -->
      <h4 style="font-size:.88rem;font-weight:600;margin-bottom:.5rem">Rogers Ratio Method</h4>
      <div class="info-grid mb-4">
        <div class="info-item"><div class="info-label">CH₄/H₂</div><div class="info-value">${rogers.r1.toFixed(2)}</div></div>
        <div class="info-item"><div class="info-label">C₂H₂/C₂H₄</div><div class="info-value">${rogers.r2.toFixed(2)}</div></div>
        <div class="info-item"><div class="info-label">C₂H₄/C₂H₆</div><div class="info-value">${rogers.r3.toFixed(2)}</div></div>
        <div class="info-item"><div class="info-label">Fault Code</div><div class="info-value font-bold" style="color:var(--blue-600)">${rogers.faultCode}</div></div>
      </div>
      <div class="alert alert-warning mb-4">${rogers.interpretation}</div>

      <!-- IEC Ratio -->
      <h4 style="font-size:.88rem;font-weight:600;margin-bottom:.5rem">IEC 60599 Ratio Method</h4>
      <div class="info-grid mb-4">
        <div class="info-item"><div class="info-label">C₂H₂/C₂H₄</div><div class="info-value">${iec.r1.toFixed(2)}</div></div>
        <div class="info-item"><div class="info-label">CH₄/H₂</div><div class="info-value">${iec.r2.toFixed(2)}</div></div>
        <div class="info-item"><div class="info-label">C₂H₄/C₂H₆</div><div class="info-value">${iec.r3.toFixed(2)}</div></div>
        <div class="info-item"><div class="info-label">Fault Type</div><div class="info-value font-bold" style="color:var(--purple-600)">${iec.faultType}</div></div>
      </div>
      <div class="alert alert-info">${iec.interpretation}</div>

      <!-- Duval Triangle -->
      ${duvallTriangleSVG(r)}
    `, 'lg');
  }

  /* ── Rogers Ratio ──────────────────────────────────────────────────── */
  function analyzeRogers(r) {
    const h2   = +r.h2   || 0.001;
    const ch4  = +r.ch4  || 0;
    const c2h2 = +r.c2h2 || 0;
    const c2h4 = +r.c2h4 || 0.001;
    const c2h6 = +r.c2h6 || 0.001;

    const r1 = ch4  / h2;    // CH4/H2
    const r2 = c2h2 / c2h4;  // C2H2/C2H4
    const r3 = c2h4 / c2h6;  // C2H4/C2H6

    // Rogers fault codes
    let faultCode = 'Unknown';
    let interpretation = 'Pattern does not match standard fault signatures.';

    if (r1 < 0.1 && r2 < 0.1 && r3 < 0.1)         { faultCode = 'N'; interpretation = 'No fault (normal ageing).'; }
    else if (r1 >= 0.1 && r1 < 1 && r2 < 0.1 && r3 < 0.1) { faultCode = 'PD'; interpretation = 'Partial discharge in gas-filled cavities.'; }
    else if (r1 >= 0.1 && r1 < 1 && r2 < 0.1 && r3 >= 1 && r3 < 3) { faultCode = 'D1'; interpretation = 'Discharge of low energy (sparking).'; }
    else if (r1 >= 0.1 && r1 < 1 && r2 >= 0.1 && r2 < 3 && r3 >= 3) { faultCode = 'D2'; interpretation = 'Discharge of high energy (arcing).'; }
    else if (r1 >= 0.1 && r1 < 1 && r2 < 0.1 && r3 >= 1 && r3 < 3) { faultCode = 'T1'; interpretation = 'Thermal fault, temperature < 300°C.'; }
    else if (r1 >= 1  && r1 < 3 && r2 < 0.1 && r3 >= 1 && r3 < 3)   { faultCode = 'T2'; interpretation = 'Thermal fault, temperature 300–700°C.'; }
    else if (r1 >= 3  && r2 < 0.1 && r3 >= 3)                         { faultCode = 'T3'; interpretation = 'Thermal fault, temperature > 700°C.'; }

    return { r1, r2, r3, faultCode, interpretation };
  }

  /* ── IEC 60599 Ratio ───────────────────────────────────────────────── */
  function analyzeIEC(r) {
    const h2   = +r.h2   || 0.001;
    const ch4  = +r.ch4  || 0;
    const c2h2 = +r.c2h2 || 0;
    const c2h4 = +r.c2h4 || 0.001;
    const c2h6 = +r.c2h6 || 0.001;

    const r1 = c2h2 / c2h4;  // C2H2/C2H4
    const r2 = ch4  / h2;    // CH4/H2
    const r3 = c2h4 / c2h6;  // C2H4/C2H6

    let faultType = 'Normal / PD';
    let interpretation = 'No significant fault detected. Monitor at standard intervals.';

    if (r1 < 0.1 && r2 < 0.1 && r3 < 0.1) { faultType = 'Normal'; interpretation = 'Normal transformer operation. No fault signature.'; }
    else if (r1 < 0.1 && r2 >= 0.1 && r3 < 1) { faultType = 'PD';   interpretation = 'Partial discharge. Check insulation quality.'; }
    else if (r1 >= 0.1 && r1 < 3 && r2 < 0.1 && r3 < 1) { faultType = 'D1'; interpretation = 'Low-energy electrical discharge.'; }
    else if (r1 >= 3 && r2 < 0.1 && r3 < 1)   { faultType = 'D2';   interpretation = 'High-energy arc discharge. Immediate investigation required.'; }
    else if (r1 < 0.1 && r2 < 1 && r3 >= 1)   { faultType = 'T1';   interpretation = 'Low-temperature thermal fault (< 300°C).'; }
    else if (r1 < 0.1 && r2 >= 1 && r3 < 4)   { faultType = 'T2';   interpretation = 'Medium-temperature thermal fault (300–700°C).'; }
    else if (r1 < 0.1 && r2 >= 1 && r3 >= 4)  { faultType = 'T3';   interpretation = 'High-temperature thermal fault (> 700°C).'; }

    return { r1, r2, r3, faultType, interpretation };
  }

  /* ── Duval Triangle ──────────────────────────────────────────────── */
  function analyzeDuvall(r) {
    const c2h2 = +r.c2h2 || 0;
    const c2h4 = +r.c2h4 || 0;
    const ch4  = +r.ch4  || 0;
    const total = c2h2 + c2h4 + ch4 || 1;
    const pct_c2h2 = (c2h2 / total) * 100;
    const pct_c2h4 = (c2h4 / total) * 100;
    const pct_ch4  = (ch4  / total) * 100;
    return { pct_c2h2, pct_c2h4, pct_ch4 };
  }

  function getDuvalFaultType(pch4, pc2h4, pc2h2) {
    if (pc2h2 >= 29)                return 'D2'; // High-energy arc discharge
    if (pc2h2 >= 4 && pc2h4 < 23)  return 'D1'; // Low-energy discharge (sparking)
    if (pc2h4 >= 50 && pc2h2 < 15) return 'T3'; // Thermal fault > 700°C
    if (pc2h2 >= 13 && pc2h4 >= 23)return 'DT'; // Mixed electrical + thermal
    if (pc2h4 >= 20 && pc2h2 < 13) return 'T2'; // Thermal fault 300-700°C
    if (pc2h2 >= 4  && pc2h4 >= 23)return 'DT'; // Mixed
    if (pch4 >= 98)                 return 'PD'; // Partial discharge
    return 'T1'; // Thermal fault < 300°C
  }

  function duvallTriangleSVG(r) {
    const c2h2  = +r.c2h2 || 0;
    const c2h4  = +r.c2h4 || 0;
    const ch4   = +r.ch4  || 0;
    const total = c2h2 + c2h4 + ch4 || 1;
    const pc2h2 = c2h2 / total * 100;
    const pc2h4 = c2h4 / total * 100;
    const pch4  = ch4  / total * 100;

    // SVG coordinate transform: BL(40,360)=CH4, BR(360,360)=C2H4, T(200,20)=C2H2
    const px = 40 + pc2h4 / 100 * 320 + pc2h2 / 100 * 160;
    const py = 360 - pc2h2 / 100 * 340;

    const faultType = getDuvalFaultType(pch4, pc2h4, pc2h2);
    const FAULT_LABEL = {
      PD:'Partial Discharge', T1:'Thermal < 300°C', T2:'Thermal 300-700°C',
      T3:'Thermal > 700°C', DT:'Mixed D+T', D1:'Low Energy Discharge', D2:'High Energy Discharge',
    };
    const FAULT_COLOR = { PD:'#9333ea', T1:'#16a34a', T2:'#ca8a04', T3:'#ea580c', DT:'#0284c7', D1:'#2563eb', D2:'#dc2626' };
    const color = FAULT_COLOR[faultType] || '#6b7280';

    return `
    <div style="margin-top:1rem">
      <h4 style="font-size:.88rem;font-weight:600;margin-bottom:.5rem">Duval Triangle (IEC 60599)</h4>
      <div style="display:flex;align-items:flex-start;gap:1rem;flex-wrap:wrap">
        <svg viewBox="0 0 400 420" width="280" style="flex-shrink:0;display:block">
          <!-- Zone fills -->
          <polygon points="40,360 104,360 110.4,346.4 46.4,346.4"              fill="#dcfce7" stroke="#86efac" stroke-width=".5"/>
          <polygon points="104,360 200,360 220.8,315.8 124.8,315.8"            fill="#fef9c3" stroke="#fde047" stroke-width=".5"/>
          <polygon points="200,360 360,360 336,309 224,309"                    fill="#fed7aa" stroke="#fdba74" stroke-width=".5"/>
          <polygon points="110.4,346.4 206.4,346.4 220.8,315.8 224,309 336,309 313.6,261.4 160,261.4 134.4,315.8 124.8,315.8" fill="#e0f2fe" stroke="#7dd3fc" stroke-width=".5"/>
          <polygon points="46.4,346.4 120,346.4 134.4,315.8 160,261.4 86.4,261.4" fill="#dbeafe" stroke="#93c5fd" stroke-width=".5"/>
          <polygon points="200,20 86.4,261.4 313.6,261.4"                      fill="#fee2e2" stroke="#fca5a5" stroke-width=".5"/>
          <!-- Triangle outline -->
          <polygon points="40,360 360,360 200,20" fill="none" stroke="#374151" stroke-width="1.5"/>
          <!-- Zone labels -->
          <text x="72"  y="358" text-anchor="middle" font-size="7.5" fill="#15803d" font-weight="700">T1</text>
          <text x="155" y="354" text-anchor="middle" font-size="7.5" fill="#854d0e" font-weight="700">T2</text>
          <text x="278" y="352" text-anchor="middle" font-size="7.5" fill="#9a3412" font-weight="700">T3</text>
          <text x="215" y="334" text-anchor="middle" font-size="7.5" fill="#0369a1" font-weight="700">DT</text>
          <text x="99"  y="308" text-anchor="middle" font-size="7.5" fill="#1d4ed8" font-weight="700">D1</text>
          <text x="200" y="210" text-anchor="middle" font-size="8"   fill="#b91c1c" font-weight="700">D2</text>
          <!-- Corner labels -->
          <text x="28"  y="378" text-anchor="middle" font-size="9" fill="#374151" font-weight="600">%CH₄</text>
          <text x="372" y="378" text-anchor="middle" font-size="9" fill="#374151" font-weight="600">%C₂H₄</text>
          <text x="200" y="13"  text-anchor="middle" font-size="9" fill="#374151" font-weight="600">%C₂H₂</text>
          <!-- Sample percentage labels -->
          <text x="28"  y="394" text-anchor="middle" font-size="7.5" fill="#6b7280">${pch4.toFixed(1)}%</text>
          <text x="372" y="394" text-anchor="middle" font-size="7.5" fill="#6b7280">${pc2h4.toFixed(1)}%</text>
          <text x="200" y="400" text-anchor="middle" font-size="7.5" fill="#6b7280">${pc2h2.toFixed(1)}% C₂H₂</text>
          <!-- Sample point -->
          <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5.5" fill="${color}" stroke="white" stroke-width="1.5"/>
          <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="9" fill="none" stroke="${color}" stroke-width="1" opacity=".5"/>
        </svg>
        <div style="flex:1;min-width:140px">
          <div style="font-size:.78rem;color:var(--gray-500);margin-bottom:.5rem">Sample point falls in zone:</div>
          <div style="display:inline-flex;align-items:center;gap:.4rem;background:${color}1a;
            border:1.5px solid ${color};border-radius:var(--radius-full);
            padding:.3rem .75rem;margin-bottom:.75rem">
            <div style="width:10px;height:10px;border-radius:50%;background:${color}"></div>
            <span style="font-weight:700;color:${color};font-size:.9375rem">${faultType}</span>
          </div>
          <div style="font-size:.84375rem;font-weight:600;color:var(--gray-800);margin-bottom:.25rem">${FAULT_LABEL[faultType]}</div>
          <div style="font-size:.75rem;color:var(--gray-500)">Gas mix: CH₄ ${pch4.toFixed(1)}% · C₂H₄ ${pc2h4.toFixed(1)}% · C₂H₂ ${pc2h2.toFixed(1)}%</div>
        </div>
      </div>
    </div>`;
  }

  /* ── TDCG Severity ─────────────────────────────────────────────────── */
  function tdcgSeverity(tdcg) {
    const v = +tdcg;
    if (v < 720)  return { level:'NORMAL',      cls:'badge-green',  desc:'Normal ageing. Routine monitoring.' };
    if (v < 1920) return { level:'MONITOR',     cls:'badge-blue',   desc:'Elevated gases. Increase sampling frequency.' };
    if (v < 4630) return { level:'INVESTIGATE', cls:'badge-yellow', desc:'High gas levels. Investigate promptly.' };
    return           { level:'CRITICAL',    cls:'badge-red',    desc:'Critical levels. Immediate action required.' };
  }

  /* ── Add reading modal ──────────────────────────────────────────────── */
  function openAddReading(presetTransformerId) {
    const transformers = Transformers.all();
    Modal.open('Record DGA Sample', `
      <form id="dga-form">
        <div class="form-row">
          <div class="form-group">
            <label>Transformer *</label>
            <select name="transformerId" required>
              <option value="">Select transformer</option>
              ${transformers.map(t => `<option value="${t.id}" ${presetTransformerId===t.id?'selected':''}>${t.tagNumber} — ${t.serialNumber}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Sample Date *</label>
            <input name="sampledAt" type="date" required value="${new Date().toISOString().slice(0,10)}">
          </div>
        </div>
        <div class="form-group">
          <label>Sample Method</label>
          <select name="sampleMethod"><option>MANUAL</option><option>ONLINE</option></select>
        </div>
        <div class="form-row-3" style="margin-bottom:.5rem">
          <div class="form-group"><label>H₂ (ppm) *</label><input name="h2" type="number" step="any" required value="0"></div>
          <div class="form-group"><label>CH₄ (ppm) *</label><input name="ch4" type="number" step="any" required value="0"></div>
          <div class="form-group"><label>C₂H₆ (ppm)</label><input name="c2h6" type="number" step="any" value="0"></div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label>C₂H₄ (ppm)</label><input name="c2h4" type="number" step="any" value="0"></div>
          <div class="form-group"><label>C₂H₂ (ppm)</label><input name="c2h2" type="number" step="any" value="0"></div>
          <div class="form-group"><label>CO (ppm)</label><input name="co" type="number" step="any" value="0"></div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label>CO₂ (ppm)</label><input name="co2" type="number" step="any" value="0"></div>
          <div class="form-group"><label>O₂ (ppm)</label><input name="o2" type="number" step="any" value="0"></div>
          <div class="form-group"><label>N₂ (ppm)</label><input name="n2" type="number" step="any" value="0"></div>
        </div>
        <div class="form-section-title" style="margin-top:.75rem">Operating Conditions</div>
        <div class="form-row-3">
          <div class="form-group"><label>Oil Temp (°C)</label><input name="oilTempC" type="number" step="any" placeholder="e.g. 65"></div>
          <div class="form-group"><label>Ambient Temp (°C)</label><input name="ambientTempC" type="number" step="any" placeholder="e.g. 32"></div>
          <div class="form-group"><label>Load (%)</label><input name="loadPct" type="number" step="any" min="0" max="150" placeholder="e.g. 80"></div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label>Oil Level (%)</label><input name="oilLevelPct" type="number" step="any" min="0" max="100" placeholder="e.g. 95"></div>
          <div class="form-group"><label>Tank Pressure (kPa)</label><input name="tankPressureKpa" type="number" step="any" placeholder="e.g. 5"></div>
          <div class="form-group"></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Laboratory Name</label><input name="lab" placeholder="e.g. CPCB Accredited Lab, Mumbai"></div>
          <div class="form-group"><label>Lab Report No.</label><input name="labReportNo" placeholder="LAB-2025-0042" style="font-family:monospace"></div>
        </div>
        <div class="form-group"><label>Sampled By (Name)</label><input name="sampledByName" placeholder="Name of technician who drew the sample"></div>
        <div class="form-group"><label>Notes / Observations</label><textarea name="notes" rows="2" placeholder="Visual observations, unusual conditions, equipment status…"></textarea></div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save & Analyse</button>
        </div>
      </form>
    `, 'lg');
    document.getElementById('dga-form').addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const g = k => parseFloat(fd.get(k)) || 0;
      const h2=g('h2'), ch4=g('ch4'), c2h6=g('c2h6'), c2h4=g('c2h4'), c2h2=g('c2h2'),
            co=g('co'), co2=g('co2'), o2=g('o2'), n2=g('n2');
      const tdcg = h2 + ch4 + c2h6 + c2h4 + c2h2 + co;
      DGAReadings.create({
        transformerId: fd.get('transformerId'),
        h2, ch4, c2h6, c2h4, c2h2, co, co2, o2, n2, tdcg,
        sampledAt: fd.get('sampledAt') ? new Date(fd.get('sampledAt')).toISOString() : now(),
        sampleMethod: fd.get('sampleMethod'),
        oilTempC:        parseFloat(fd.get('oilTempC'))        || null,
        ambientTempC:    parseFloat(fd.get('ambientTempC'))    || null,
        oilLevelPct:     parseFloat(fd.get('oilLevelPct'))     || null,
        tankPressureKpa: parseFloat(fd.get('tankPressureKpa')) || null,
        loadPct:         parseFloat(fd.get('loadPct'))         || null,
        lab:             fd.get('lab')         || null,
        labReportNo:     fd.get('labReportNo') || null,
        sampledByName:   fd.get('sampledByName') || null,
        notes:           fd.get('notes')       || null,
      }, Auth.currentUser().id);
      Modal.close();
      toast('DGA reading saved', 'success');
      render(fd.get('transformerId') || undefined);
    });
  }

  function filterByTransformer(tid) {
    Router.navigate(tid ? `/dga/${tid}` : '/dga');
  }

  return { render, openAddReading, showAnalysis, filterByTransformer };
})();
