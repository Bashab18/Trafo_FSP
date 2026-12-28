/**
 * views/oillog.js — Oil Management Log
 *
 * Tracks oil samples, filtration runs, top-ups, drains and replacements
 * per transformer. Displays BDV trend as an inline SVG line chart and
 * evaluates oil condition against IS 1866 thresholds.
 *
 * Table: oilLog
 * Fields: id, transformerId, workOrderId, entryType, bdvKv, moisturePpm,
 *         acidityMgKoh, interfacialTension, volumeLitres, operatorId,
 *         recordedAt, notes, labReference, createdAt, updatedAt
 */

const ViewOilLog = (() => {

  const ENTRY_TYPES = ['OIL_RECEIPT', 'SAMPLE', 'FILTRATION', 'TOP_UP', 'DRAIN', 'REPLACEMENT'];

  const ENTRY_ICONS = {
    OIL_RECEIPT: '🚛',
    SAMPLE:      '🧪',
    FILTRATION:  '🔄',
    TOP_UP:      '⬆️',
    DRAIN:       '⬇️',
    REPLACEMENT: '🔃',
  };

  const CEA_COLORS = {
    ACCEPTED:    'var(--color-success)',
    CONDITIONAL: 'var(--color-warning)',
    REJECTED:    'var(--color-danger)',
  };

  /* ── BDV quality thresholds (IS 1866) ───────────────────────────────── */
  function bdvQuality(kv) {
    if (kv == null) return null;
    const v = parseFloat(kv);
    if (v >= 60) return { label: 'GOOD',     color: 'var(--color-success)', cls: 'badge-green'  };
    if (v >= 40) return { label: 'MARGINAL', color: '#f97316',              cls: 'badge-orange' };
    return               { label: 'POOR',     color: 'var(--color-danger)',  cls: 'badge-red'    };
  }

  /* ── Data helpers ────────────────────────────────────────────────────── */
  function allEntries()              { return DB.all('oilLog').sort((a, b) => String(b.recordedAt || '').localeCompare(String(a.recordedAt || ''))); }
  function byTransformer(tid)        { return DB.filter('oilLog', e => e.transformerId === tid).sort((a, b) => String(b.recordedAt || '').localeCompare(String(a.recordedAt || ''))); }
  function samplesByTransformer(tid) { return byTransformer(tid).filter(e => e.entryType === 'SAMPLE'); }

  /* ── Render entry point ──────────────────────────────────────────────── */
  function render(transformerId) {
    if (transformerId) { renderForTransformer(transformerId); return; }
    renderPicker();
  }

  /* ── Picker: all transformers + latest BDV ───────────────────────────── */
  function renderPicker() {
    setBreadcrumb([
      { label: 'Transformers', href: '/transformers' },
      { label: 'Oil Log' },
    ]);

    const transformers = Transformers.all();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Oil Management Log</div>
          <div class="page-sub">Oil condition tracking across all transformers</div>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>Tag</th><th>Serial No.</th><th>MVA</th><th>Oil Volume (L)</th>
            <th>Latest BDV (kV)</th><th>BDV Status</th><th>Total Entries</th><th>Actions</th>
          </tr></thead>
          <tbody>
            ${transformers.length === 0
              ? `<tr><td colspan="8"><div class="empty-state"><p>No transformers found</p></div></td></tr>`
              : transformers.map(t => {
                  const entries  = byTransformer(t.id);
                  const samples  = entries.filter(e => e.entryType === 'SAMPLE');
                  const latest   = samples[0] || null;
                  const quality  = latest && latest.bdvKv != null ? bdvQuality(latest.bdvKv) : null;
                  return `<tr>
                    <td class="font-medium" style="cursor:pointer;color:var(--color-primary)"
                        data-csp-onclick="ViewOilLog.render('${t.id}')">${t.tagNumber}</td>
                    <td class="text-sm">${t.serialNumber}</td>
                    <td>${t.mvaRating} MVA</td>
                    <td>${Number(t.oilVolumeLitres).toLocaleString()} L</td>
                    <td class="font-medium">
                      ${latest && latest.bdvKv != null
                        ? `${latest.bdvKv} kV`
                        : `<span style="color:var(--color-text-muted)">No data</span>`}
                    </td>
                    <td>
                      ${quality
                        ? `<span class="badge ${quality.cls}">${quality.label}</span>`
                        : `<span style="color:var(--color-text-muted)">—</span>`}
                    </td>
                    <td style="text-align:center">
                      ${entries.length > 0
                        ? `<span class="font-medium">${entries.length}</span>`
                        : `<span style="color:var(--color-text-muted)">0</span>`}
                    </td>
                    <td>
                      <div class="table-action-cell">
                        <button class="btn btn-secondary btn-sm" data-csp-onclick="ViewOilLog.render('${t.id}')">${iconEye()} View</button>
                        ${Auth.canDo('manageOilOps') ? `<button class="btn btn-primary btn-sm" data-csp-onclick="ViewOilLog.openAddModal('${t.id}')">${iconPlus()} Log</button>` : ''}
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  /* ── Oil log for a single transformer ────────────────────────────────── */
  function renderForTransformer(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); Router.navigate('/transformers'); return; }

    const proj     = Projects.find(t.projectId);
    const entries  = byTransformer(transformerId);
    const samples  = entries.filter(e => e.entryType === 'SAMPLE');
    const latest   = samples[0] || null;
    const quality  = latest && latest.bdvKv != null ? bdvQuality(latest.bdvKv) : null;
    const isAdmin  = Auth.can(['ADMIN']);

    setBreadcrumb([
      { label: 'Transformers', href: '/transformers' },
      { label: t.tagNumber, href: `/projects/${t.projectId}/transformers/${t.id}` },
      { label: 'Oil Log' },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Oil Log — ${t.tagNumber}</div>
          <div class="page-sub">${t.serialNumber} · ${t.mvaRating} MVA · ${Number(t.oilVolumeLitres).toLocaleString()} L oil</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary btn-sm" data-csp-onclick="ViewOilLog.exportCsv('${t.id}')">Export CSV</button>
          ${Print.btn(`Oil Log — ${t.tagNumber}`)}
          ${Auth.canDo('manageOilOps') ? `<button class="btn btn-primary" data-csp-onclick="ViewOilLog.openAddModal('${t.id}')">${iconPlus()} Log Entry</button>` : ''}
        </div>
      </div>

      <!-- Transformer info card -->
      <div class="card mb-4">
        <div class="card-header"><h3>Transformer Details</h3>${badge(t.status)}</div>
        <div class="card-body">
          <div class="info-grid">
            <div class="info-item"><div class="info-label">Tag Number</div><div class="info-value">${t.tagNumber}</div></div>
            <div class="info-item"><div class="info-label">Serial Number</div><div class="info-value">${t.serialNumber}</div></div>
            <div class="info-item"><div class="info-label">MVA Rating</div><div class="info-value">${t.mvaRating} MVA</div></div>
            <div class="info-item"><div class="info-label">Oil Volume</div><div class="info-value">${Number(t.oilVolumeLitres).toLocaleString()} L</div></div>
            <div class="info-item"><div class="info-label">Project</div><div class="info-value">${proj ? proj.projectCode : '—'}</div></div>
            <div class="info-item"><div class="info-label">Cooling Type</div><div class="info-value">${t.coolingType}</div></div>
          </div>
        </div>
      </div>

      <!-- KPI row -->
      <div class="stats-row" style="margin-bottom:1.25rem">
        <div class="stat-card">
          <div class="stat-value" style="${quality ? `color:${quality.color}` : ''}">
            ${latest && latest.bdvKv != null ? `${latest.bdvKv} kV` : '—'}
          </div>
          <div class="stat-label">Latest BDV ${quality ? `(${quality.label})` : ''}</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${latest && latest.moisturePpm != null ? `${latest.moisturePpm} ppm` : '—'}</div>
          <div class="stat-label">Latest Moisture</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${entries.length}</div>
          <div class="stat-label">Total Log Entries</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${samples.length}</div>
          <div class="stat-label">Oil Samples</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${latest ? fmtDate(latest.recordedAt) : '—'}</div>
          <div class="stat-label">Latest Entry Date</div>
        </div>
      </div>

      <!-- BDV trend chart -->
      <div class="card mb-4">
        <div class="card-header"><h3>BDV Trend (Last 10 Samples)</h3></div>
        <div class="card-body">
          ${buildBdvChart(samples)}
        </div>
      </div>

      <!-- Full log table -->
      <div class="card">
        <div class="card-header"><h3>Log Entries (${entries.length})</h3></div>
        ${entries.length === 0
          ? `<div class="card-body"><div class="empty-state"><p>No oil log entries yet for this transformer</p>${Auth.canDo('manageOilOps') ? `<button class="btn btn-primary mt-3" data-csp-onclick="ViewOilLog.openAddModal('${t.id}')">${iconPlus()} Log First Entry</button>` : ''}</div></div>`
          : `<div class="table-wrap"><table>
               <thead><tr>
                 <th>Type</th><th>Date</th><th>BDV (kV)</th><th>Moisture (ppm)</th>
                 <th>Volume (L)</th><th>Reception Detail</th>
                 <th>CEA</th><th>Lab Ref.</th><th>Operator</th><th>Notes</th>
                 ${isAdmin ? '<th></th>' : ''}
               </tr></thead>
               <tbody>
                 ${entries.map(e => {
                   const op        = e.operatorId ? Users.find(e.operatorId) : null;
                   const bq        = e.bdvKv != null ? bdvQuality(e.bdvKv) : null;
                   const isReceipt = e.entryType === 'OIL_RECEIPT';
                   return `<tr>
                     <td style="white-space:nowrap">
                       <span style="margin-right:.3rem">${ENTRY_ICONS[e.entryType] || ''}</span>
                       <span class="badge badge-purple" style="font-size:.7rem">${e.entryType.replace(/_/g,' ')}</span>
                     </td>
                     <td class="text-sm">${fmtDateTime(e.recordedAt)}</td>
                     <td>
                       ${e.bdvKv != null
                         ? `<span class="font-medium" style="color:${bq ? bq.color : 'inherit'}">${e.bdvKv}</span> <span class="badge ${bq ? bq.cls : 'badge-gray'}" style="font-size:.65rem">${bq ? bq.label : ''}</span>`
                         : `<span style="color:var(--color-text-muted)">—</span>`}
                     </td>
                     <td>${e.moisturePpm != null ? e.moisturePpm : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     <td>${e.volumeLitres != null ? `${Number(e.volumeLitres).toLocaleString()} L` : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     <td style="font-size:.73rem">
                       ${isReceipt ? `
                         <div><strong>${e.receptionMethod||'—'}</strong>${e.vehicleNumber ? ' · '+e.vehicleNumber : ''}</div>
                         ${e.drumsTankersCount ? `<div>${e.drumsTankersCount} unit(s)</div>` : ''}
                         ${e.leakageCheck ? `<span class="badge ${e.leakageCheck==='PASS'?'badge-success':'badge-danger'}" style="font-size:.65rem">${e.leakageCheck}</span>` : ''}
                         ${e.preDrainBdvKv != null ? `<div style="margin-top:.2rem">BDV: <strong>${e.preDrainBdvKv} kV</strong> · PPM: <strong>${e.preDrainMoisturePpm??'—'}</strong></div>` : ''}
                         ${(e.rcptAcidityMgKoh != null || e.rcptIfTension != null || e.rcptTanDelta != null) ? `
                           <div>
                             ${e.rcptAcidityMgKoh != null ? `Acid: <strong>${e.rcptAcidityMgKoh}</strong> ` : ''}
                             ${e.rcptIfTension != null ? `IFT: <strong>${e.rcptIfTension}</strong> ` : ''}
                             ${e.rcptTanDelta != null ? `Tan-δ: <strong>${e.rcptTanDelta}</strong>` : ''}
                           </div>` : ''}
                       ` : `<span style="color:var(--color-text-muted)">—</span>`}
                     </td>
                     <td>${e.ceaAcceptance ? `<span class="badge" style="background:${CEA_COLORS[e.ceaAcceptance]||'var(--gray-400)'};color:#fff;font-size:.68rem">${e.ceaAcceptance}</span>` : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     <td class="text-sm font-mono">${e.labReference || '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     <td class="text-sm">${op ? op.fullName : '—'}</td>
                     <td class="text-sm" style="max-width:130px;white-space:normal">${e.notes || '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     ${isAdmin ? `<td><button class="btn btn-danger btn-sm" data-csp-onclick="ViewOilLog.deleteEntry('${e.id}','${t.id}')">${iconTrash()}</button></td>` : ''}
                   </tr>`;
                 }).join('')}
               </tbody>
             </table></div>`}
      </div>
    `);
  }

  /* ── BDV SVG trend chart ──────────────────────────────────────────────── */
  function buildBdvChart(samples) {
    const data = samples
      .filter(s => s.bdvKv != null)
      .slice(0, 10)
      .reverse(); // oldest first for left-to-right

    if (data.length < 2) {
      return `<div style="display:flex;align-items:center;justify-content:center;height:70px;color:var(--color-text-muted);font-size:.88rem">
        No data — fewer than 2 BDV samples recorded
      </div>`;
    }

    const W = 500, H = 80;
    const padL = 36, padR = 12, padT = 8, padB = 20;
    const chartW = W - padL - padR;
    const chartH = H - padT - padB;

    const maxKv = 80;
    const minKv = 0;

    // Scale helpers
    const xPt = i => padL + (i / (data.length - 1)) * chartW;
    const yPt = v => padT + chartH - ((parseFloat(v) - minKv) / (maxKv - minKv)) * chartH;

    const points = data.map((e, i) => `${xPt(i).toFixed(1)},${yPt(e.bdvKv).toFixed(1)}`).join(' ');

    // Threshold lines
    const y60 = yPt(60).toFixed(1);
    const y40 = yPt(40).toFixed(1);

    // Y-axis labels
    const yLabels = [0, 20, 40, 60, 80];

    // Dots + tooltips
    const dots = data.map((e, i) => {
      const bq  = bdvQuality(e.bdvKv);
      const cx  = xPt(i).toFixed(1);
      const cy  = yPt(e.bdvKv).toFixed(1);
      return `<circle cx="${cx}" cy="${cy}" r="4" fill="${bq ? bq.color : '#3b82f6'}" stroke="#fff" stroke-width="1.5">
        <title>${fmtDate(e.recordedAt)}: ${e.bdvKv} kV (${bq ? bq.label : ''})</title>
      </circle>`;
    }).join('');

    return `<div style="overflow-x:auto">
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="font-family:inherit;display:block">
        <!-- Background zones -->
        <rect x="${padL}" y="${padT}" width="${chartW}" height="${(yPt(60) - padT).toFixed(1)}"
              fill="rgba(34,197,94,.07)" />
        <rect x="${padL}" y="${y60}" width="${chartW}" height="${(yPt(40) - yPt(60)).toFixed(1)}"
              fill="rgba(249,115,22,.07)" />
        <rect x="${padL}" y="${y40}" width="${chartW}" height="${(padT + chartH - yPt(40)).toFixed(1)}"
              fill="rgba(239,68,68,.07)" />

        <!-- Threshold lines -->
        <line x1="${padL}" y1="${y60}" x2="${W - padR}" y2="${y60}"
              stroke="rgba(34,197,94,.5)" stroke-width="1" stroke-dasharray="4,3"/>
        <text x="${padL - 3}" y="${y60}" text-anchor="end" font-size="8" fill="rgba(34,197,94,.8)" dominant-baseline="middle">60</text>

        <line x1="${padL}" y1="${y40}" x2="${W - padR}" y2="${y40}"
              stroke="rgba(239,68,68,.5)" stroke-width="1" stroke-dasharray="4,3"/>
        <text x="${padL - 3}" y="${y40}" text-anchor="end" font-size="8" fill="rgba(239,68,68,.8)" dominant-baseline="middle">40</text>

        <!-- Y-axis labels -->
        ${yLabels.map(v => `<text x="${padL - 3}" y="${yPt(v).toFixed(1)}" text-anchor="end" font-size="8"
          fill="var(--color-text-muted)" dominant-baseline="middle">${v}</text>`).join('')}

        <!-- X-axis date labels -->
        ${data.map((e, i) => {
          if (data.length > 6 && i % 2 !== 0 && i !== data.length - 1) return '';
          const lbl = new Date(e.recordedAt).toLocaleDateString('en-IN', { day:'2-digit', month:'short' });
          return `<text x="${xPt(i).toFixed(1)}" y="${H - 4}" text-anchor="middle" font-size="7.5"
            fill="var(--color-text-muted)">${lbl}</text>`;
        }).join('')}

        <!-- BDV polyline -->
        <polyline points="${points}" fill="none" stroke="#3b82f6" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>

        <!-- Data dots -->
        ${dots}

        <!-- Y-axis label -->
        <text x="10" y="${(H / 2).toFixed(1)}" text-anchor="middle" font-size="8"
          fill="var(--color-text-muted)" transform="rotate(-90,10,${(H / 2).toFixed(1)})">kV</text>
      </svg>
    </div>`;
  }

  /* ── Add entry modal ─────────────────────────────────────────────────── */
  function openAddModal(transformerId) {
    if (!Auth.canDo('manageOilOps')) { toast('Not permitted', 'danger'); return; }
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const workOrders = WorkOrders.byTransformer(transformerId);
    const nowLocal   = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
                         .toISOString().slice(0, 16);

    Modal.open('Log Oil Entry', `
      <form id="oillog-add-form">
        <div class="form-row">
          <div class="form-group">
            <label for="ol-entry-type">Entry Type *</label>
            <select name="entryType" id="ol-entry-type" required data-csp-onchange="ViewOilLog._onTypeChange()">
              ${ENTRY_TYPES.map(t => `<option value="${t}">${ENTRY_ICONS[t]} ${t.replace(/_/g, ' ')}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="oillog-recordedAt-1">Recorded At *</label>
            <input name="recordedAt" type="datetime-local" required value="${nowLocal}" id="oillog-recordedAt-1">
          </div>
        </div>

        <!-- Oil Receipt fields (OIL_RECEIPT only) -->
        <div id="ol-receipt-fields" class="hidden">
          <div style="font-size:.8rem;font-weight:600;color:var(--color-text-muted);margin-bottom:.5rem;text-transform:uppercase;letter-spacing:.04em">Reception Details</div>
          <div class="form-row">
            <div class="form-group">
              <label for="ol-recv-method">Reception Method *</label>
              <select name="receptionMethod" id="ol-recv-method">
                <option value="TANKER">🚛 Tanker</option>
                <option value="DRUMS">🛢 Drums</option>
                <option value="ISO_CONTAINER">📦 ISO Container</option>
              </select>
            </div>
            <div class="form-group">
              <label for="oillog-vehicleNumber-2">Vehicle / Tanker No.</label>
              <input name="vehicleNumber" type="text" placeholder="e.g. TN-39-C-1234" id="oillog-vehicleNumber-2">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="oillog-arrivalDatetime-3">Arrival Date/Time</label>
              <input name="arrivalDatetime" type="datetime-local" id="oillog-arrivalDatetime-3">
            </div>
            <div class="form-group">
              <label for="oillog-volumeLitres-4">Quantity Received (L) *</label>
              <input name="receiptVolumeLitres" type="number" step="any" min="0" placeholder="e.g. 10000" id="oillog-volumeLitres-4">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="oillog-drumsTankersCount-5">Number of Drums / Tankers</label>
              <input name="drumsTankersCount" type="number" step="1" min="0" placeholder="e.g. 4" id="oillog-drumsTankersCount-5">
            </div>
            <div class="form-group">
              <label for="oillog-leakageCheck-6">Leakage / Seal Check</label>
              <select name="leakageCheck" id="oillog-leakageCheck-6">
                <option value="">— Not checked —</option>
                <option value="PASS">✅ PASS — No leakage found</option>
                <option value="FAIL">❌ FAIL — Leakage detected</option>
              </select>
            </div>
          </div>
          <div style="font-size:.8rem;font-weight:600;color:var(--color-text-muted);margin:.75rem 0 .4rem;text-transform:uppercase;letter-spacing:.04em">Pre-Drain / Batch Quality Check</div>
          <div style="font-size:.75rem;color:var(--slate-500);margin-bottom:.5rem;padding:.4rem .6rem;background:var(--slate-50);border-left:3px solid var(--slate-300);border-radius:.25rem">
            Parameters to test at site per IS 335 / IEC 60296: BDV, Moisture, Acidity, IFT, Tan-delta.
            No DGA interpretation for oil receipt — inference given only after first energisation.
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="oillog-preDrainBdvKv-7">Pre-Drain BDV (kV)</label>
              <input name="preDrainBdvKv" type="number" step="any" min="0" placeholder="e.g. 65 — IS 1866 min 60kV" id="oillog-preDrainBdvKv-7">
            </div>
            <div class="form-group">
              <label for="oillog-preDrainMoisturePpm-8">Pre-Drain Moisture (ppm)</label>
              <input name="preDrainMoisturePpm" type="number" step="any" min="0" placeholder="e.g. 10 — CEA max 10ppm" id="oillog-preDrainMoisturePpm-8">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="oillog-rcptAcidityMgKoh-9">Acidity (mgKOH/g)</label>
              <input name="rcptAcidityMgKoh" type="number" step="0.001" min="0" placeholder="e.g. 0.03 — max 0.05" id="oillog-rcptAcidityMgKoh-9">
            </div>
            <div class="form-group">
              <label for="oillog-rcptIfTension-10">Interfacial Tension (mN/m)</label>
              <input name="rcptIfTension" type="number" step="any" min="0" placeholder="e.g. 38 — min 28" id="oillog-rcptIfTension-10">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="oillog-rcptTanDelta-11">Tan-delta (at 90°C)</label>
              <input name="rcptTanDelta" type="number" step="0.0001" min="0" placeholder="e.g. 0.001 — max 0.002" id="oillog-rcptTanDelta-11">
            </div>
            <div class="form-group"><!-- spacer --></div>
          </div>

          <!-- CEA drum sampling reference table -->
          <details style="margin:.5rem 0 .75rem">
            <summary style="font-size:.75rem;font-weight:600;color:var(--slate-600);cursor:pointer">
              📋 CEA Drum Sampling Criteria (click to expand)
            </summary>
            <div style="margin-top:.5rem;overflow-x:auto">
              <table style="width:100%;border-collapse:collapse;font-size:.75rem">
                <thead><tr style="background:var(--slate-100)">
                  <th style="padding:.3rem .5rem;border:1px solid var(--slate-200);text-align:left">Drums Delivered</th>
                  <th style="padding:.3rem .5rem;border:1px solid var(--slate-200);text-align:center">Drums to Sample</th>
                </tr></thead>
                <tbody>
                  ${[['2 – 5','2'],['6 – 20','3'],['21 – 50','4'],['51 – 100','7'],
                     ['101 – 200','10'],['201 – 400','15']].map(([r,c]) =>
                    `<tr><td style="padding:.25rem .5rem;border:1px solid var(--slate-200)">${r}</td>
                          <td style="padding:.25rem .5rem;border:1px solid var(--slate-200);text-align:center;font-weight:600">${c}</td></tr>`
                  ).join('')}
                </tbody>
              </table>
              <div style="font-size:.7rem;color:var(--slate-500);margin-top:.3rem">Source: CEA Manual — acceptance criteria for drums received within India</div>
            </div>
          </details>

          <div class="form-row">
            <div class="form-group">
              <label for="oillog-ceaAcceptance-12">CEA Acceptance</label>
              <select name="ceaAcceptance" id="oillog-ceaAcceptance-12">
                <option value="">— Not assessed —</option>
                <option value="ACCEPTED">✅ ACCEPTED</option>
                <option value="CONDITIONAL">⚠️ CONDITIONAL</option>
                <option value="REJECTED">❌ REJECTED</option>
              </select>
            </div>
            <div class="form-group">
              <label for="oillog-labReference-13">Lab Reference No.</label>
              <input name="receiptLabReference" placeholder="e.g. LAB-2025-001" id="oillog-labReference-13">
            </div>
          </div>
          <div class="form-group">
            <label for="oillog-photoRef-14">Photo Record Reference</label>
            <input name="photoRef" placeholder="Photo IDs — manual readings are photographed for record (R1 review)" id="oillog-photoRef-14">
          </div>
        </div>

        <!-- Sample fields (SAMPLE only) -->
        <div id="ol-sample-fields" class="hidden">
          <div style="font-size:.8rem;font-weight:600;color:var(--color-text-muted);margin-bottom:.5rem;text-transform:uppercase;letter-spacing:.04em">Oil Analysis Results</div>
          <div class="form-row">
            <div class="form-group">
              <label for="oillog-bdvKv-15">BDV (kV) — IS 1866</label>
              <input name="bdvKv" type="number" step="any" min="0" placeholder="e.g. 65" id="oillog-bdvKv-15">
            </div>
            <div class="form-group">
              <label for="oillog-moisturePpm-16">Moisture (ppm)</label>
              <input name="moisturePpm" type="number" step="any" min="0" placeholder="e.g. 12" id="oillog-moisturePpm-16">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="oillog-acidityMgKoh-17">Acidity (mgKOH/g)</label>
              <input name="acidityMgKoh" type="number" step="any" min="0" placeholder="e.g. 0.05" id="oillog-acidityMgKoh-17">
            </div>
            <div class="form-group">
              <label for="oillog-interfacialTension-18">Interfacial Tension (mN/m)</label>
              <input name="interfacialTension" type="number" step="any" min="0" placeholder="e.g. 38" id="oillog-interfacialTension-18">
            </div>
          </div>
          <div class="form-group">
            <label for="oillog-labReference-19">Lab Reference No.</label>
            <input name="sampleLabReference" placeholder="e.g. LAB-2025-001" id="oillog-labReference-19">
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="oillog-dielectricStrengthKv-20">Dielectric Strength (kV)</label>
              <input name="dielectricStrengthKv" type="number" step="any" min="0" placeholder="e.g. 70" id="oillog-dielectricStrengthKv-20">
            </div>
            <div class="form-group">
              <label for="oillog-flashPointC-21">Flash Point (°C)</label>
              <input name="flashPointC" type="number" step="any" placeholder="e.g. 145" id="oillog-flashPointC-21">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="oillog-viscosityCst40-22">Viscosity at 40°C (cSt)</label>
              <input name="viscosityCst40" type="number" step="any" min="0" placeholder="e.g. 9.5" id="oillog-viscosityCst40-22">
            </div>
            <div class="form-group">
              <label for="oillog-colorAstm-23">Color (ASTM)</label>
              <input name="colorAstm" placeholder="e.g. L1.0" id="oillog-colorAstm-23">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="oillog-pourPointC-24">Pour Point (°C)</label>
              <input name="pourPointC" type="number" step="any" placeholder="e.g. -45" id="oillog-pourPointC-24">
            </div>
            <div class="form-group">
              <label for="oillog-dissolvedOxygenPpm-25">Dissolved O₂ (ppm)</label>
              <input name="dissolvedOxygenPpm" type="number" step="any" min="0" placeholder="e.g. 2000" id="oillog-dissolvedOxygenPpm-25">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="oillog-tdgPercent-26">TDG (%)</label>
              <input name="tdgPercent" type="number" step="any" min="0" max="100" placeholder="e.g. 0.5" id="oillog-tdgPercent-26">
            </div>
            <div class="form-group">
              <label for="oillog-furanPpb-27">Furan (ppb)</label>
              <input name="furanPpb" type="number" step="any" min="0" placeholder="e.g. 50" id="oillog-furanPpb-27">
            </div>
          </div>
          <div class="form-group">
            <label for="oillog-oilCondition-28">Oil Condition Assessment</label>
            <select name="oilCondition" id="oillog-oilCondition-28">
              <option value="">— Not assessed —</option>
              <option>GOOD</option><option>SATISFACTORY</option><option>MARGINAL</option>
              <option>POOR</option><option>CRITICAL</option>
            </select>
          </div>
        </div>

        <!-- Volume field (FILTRATION / TOP_UP / DRAIN) -->
        <div id="ol-volume-field" class="hidden">
          <div class="form-group">
            <label for="oillog-volumeLitres-29">Volume (Litres)</label>
            <input name="volumeLitres" type="number" step="any" min="0" placeholder="e.g. 500" id="oillog-volumeLitres-29">
          </div>
        </div>

        <div class="form-group">
          <label for="oillog-workOrderId-30">Work Order (optional)</label>
          <select name="workOrderId" id="oillog-workOrderId-30">
            <option value="">— Not linked —</option>
            ${workOrders.map(wo => `<option value="${wo.id}">${wo.workOrderCode} (${wo.type.replace(/_/g, ' ')})</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="oillog-notes-31">Notes</label>
          <textarea name="notes" placeholder="Observations, conditions, remarks…" id="oillog-notes-31"></textarea>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Entry</button>
        </div>
      </form>
    `);

    document.getElementById('oillog-add-form').addEventListener('submit', e => {
      e.preventDefault();
      createEntry(transformerId, new FormData(e.target));
    });

    // Set initial state of conditional fields
    _onTypeChange();
  }

  /* ── Toggle conditional fields on type change ──────────────────────── */
  function _onTypeChange() {
    const sel = document.getElementById('ol-entry-type');
    if (!sel) return;
    const type          = sel.value;
    const receiptFields = document.getElementById('ol-receipt-fields');
    const sampleFields  = document.getElementById('ol-sample-fields');
    const volumeField   = document.getElementById('ol-volume-field');

    const isReceipt = type === 'OIL_RECEIPT';
    const isSample  = type === 'SAMPLE';
    const isVolume  = ['FILTRATION', 'TOP_UP', 'DRAIN', 'REPLACEMENT'].includes(type);

    if (receiptFields) receiptFields.classList.toggle('hidden', !isReceipt);
    if (sampleFields)  sampleFields.classList.toggle('hidden', !isSample);
    if (volumeField)   volumeField.classList.toggle('hidden', !isVolume);
  }

  /* ── Create entry ─────────────────────────────────────────────────────── */
  function createEntry(transformerId, fd) {
    if (!Auth.canDo('manageOilOps')) { toast('Not permitted', 'danger'); return; }
    const u         = Auth.currentUser();
    const entryType = fd.get('entryType');

    const isReceipt = entryType === 'OIL_RECEIPT';
    const isSample  = entryType === 'SAMPLE';
    const isVolume  = ['OIL_RECEIPT', 'FILTRATION', 'TOP_UP', 'DRAIN', 'REPLACEMENT'].includes(entryType);

    const n = (key) => { const v = fd.get(key); return v && v.trim() !== '' ? parseFloat(v) : null; };

    const rec = DB.insert('oilLog', {
      transformerId,
      workOrderId:        fd.get('workOrderId')        || null,
      entryType,
      bdvKv:              isSample ? n('bdvKv')           : null,
      moisturePpm:        isSample ? n('moisturePpm')      : null,
      acidityMgKoh:       isSample ? n('acidityMgKoh')     : null,
      interfacialTension: isSample ? n('interfacialTension') : null,
      volumeLitres:       isReceipt ? n('receiptVolumeLitres') : (isVolume ? n('volumeLitres') : null),
      operatorId:         u.id,
      recordedAt:         fd.get('recordedAt') ? new Date(fd.get('recordedAt')).toISOString() : now(),
      notes:              fd.get('notes') || null,
      labReference:       isSample ? (fd.get('sampleLabReference') || null) : (isReceipt ? (fd.get('receiptLabReference') || null) : null),
      dielectricStrengthKv: isSample ? n('dielectricStrengthKv') : null,
      flashPointC:          isSample ? n('flashPointC')          : null,
      viscosityCst40:       isSample ? n('viscosityCst40')       : null,
      colorAstm:            isSample ? (fd.get('colorAstm') || null) : null,
      pourPointC:           isSample ? n('pourPointC')           : null,
      dissolvedOxygenPpm:   isSample ? n('dissolvedOxygenPpm')   : null,
      tdgPercent:           isSample ? n('tdgPercent')           : null,
      furanPpb:             isSample ? n('furanPpb')             : null,  // NOT set for OIL_RECEIPT
      oilCondition:         isSample ? (fd.get('oilCondition') || null) : null,
      // Reception-specific fields
      receptionMethod:    isReceipt ? (fd.get('receptionMethod') || null) : null,
      vehicleNumber:      isReceipt ? (fd.get('vehicleNumber') || null)   : null,
      arrivalDatetime:    isReceipt && fd.get('arrivalDatetime') ? new Date(fd.get('arrivalDatetime')).toISOString() : null,
      drumsTankersCount:  isReceipt ? n('drumsTankersCount')              : null,
      leakageCheck:       isReceipt ? (fd.get('leakageCheck') || null)    : null,
      preDrainBdvKv:      isReceipt ? n('preDrainBdvKv')                  : null,
      preDrainMoisturePpm:isReceipt ? n('preDrainMoisturePpm')            : null,
      rcptAcidityMgKoh:   isReceipt ? n('rcptAcidityMgKoh')               : null,
      rcptIfTension:      isReceipt ? n('rcptIfTension')                  : null,
      rcptTanDelta:       isReceipt ? n('rcptTanDelta')                   : null,
      ceaAcceptance:      isReceipt ? (fd.get('ceaAcceptance') || null)   : null,
      photoRef:           isReceipt ? (fd.get('photoRef') || null)        : null,   // R1 review
    });

    DB.audit(u.id, 'OilLog', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast('Oil entry logged ✓', 'success');
    renderForTransformer(transformerId);
  }

  /* ── Delete entry (with Undo) ────────────────────────────────────────── */
  async function deleteEntry(entryId, transformerId) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete oil log entries', 'danger'); return; }
    const e = DB.find('oilLog', entryId);
    if (!e) { toast('Entry not found', 'danger'); return; }

    const ok = await Confirm.ask(
      `Delete this <strong>${e.entryType}</strong> entry from <em>${fmtDate(e.recordedAt)}</em>?`,
      { title: 'Delete oil entry', okLabel: 'Delete', danger: true },
    );
    if (!ok) return;

    const u = Auth.currentUser();
    const snapshot = JSON.parse(JSON.stringify(e));
    DB.audit(u.id, 'OilLog', entryId, 'DELETE', e, null);
    DB.delete('oilLog', entryId);
    renderForTransformer(transformerId || e.transformerId);
    Undo.offer(`Oil entry from ${fmtDate(snapshot.recordedAt)} deleted`, () => {
      DB.restore('oilLog', snapshot);
      DB.audit(u.id, 'OilLog', entryId, 'UNDO_DELETE', null, snapshot);
      renderForTransformer(transformerId || snapshot.transformerId);
    });
  }

  /* ── Export entries to CSV ───────────────────────────────────────────── */
  function exportCsv(transformerId) {
    const t = Transformers.find(transformerId);
    const all = DB.filter('oilLog', e => e.transformerId === transformerId)
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
    if (!all.length) { toast('No oil entries to export', 'warning'); return; }
    const headers = ['recordedAt','entryType','dielectricStrengthKV','moisturePpm','acidityMgKOHg',
                     'colorIndex','ifTC','temperatureC','volumeLitres','batchNumber','notes'];
    ExportUtils.csv(all, headers, `oillog_${t?.tagNumber || transformerId}.csv`);
    toast('CSV exported', 'success');
  }

  // Expose type-change handler globally so the inline onchange attribute works
  window.ViewOilLog = window.ViewOilLog || {};

  return {
    render,
    openAddModal,
    createEntry,
    deleteEntry,
    exportCsv,
    _onTypeChange,
  };
})();
