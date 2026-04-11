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

  const ENTRY_TYPES = ['SAMPLE', 'FILTRATION', 'TOP_UP', 'DRAIN', 'REPLACEMENT'];

  const ENTRY_ICONS = {
    SAMPLE:      '🧪',
    FILTRATION:  '🔄',
    TOP_UP:      '⬆️',
    DRAIN:       '⬇️',
    REPLACEMENT: '🔃',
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
  function allEntries()              { return DB.all('oilLog').sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)); }
  function byTransformer(tid)        { return DB.filter('oilLog', e => e.transformerId === tid).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)); }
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
                        onclick="ViewOilLog.render('${t.id}')">${t.tagNumber}</td>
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
                        <button class="btn btn-secondary btn-sm" onclick="ViewOilLog.render('${t.id}')">${iconEye()} View</button>
                        <button class="btn btn-primary btn-sm" onclick="ViewOilLog.openAddModal('${t.id}')">${iconPlus()} Log</button>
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
          <button class="btn btn-primary" onclick="ViewOilLog.openAddModal('${t.id}')">${iconPlus()} Log Entry</button>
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
          ? `<div class="card-body"><div class="empty-state"><p>No oil log entries yet for this transformer</p><button class="btn btn-primary mt-3" onclick="ViewOilLog.openAddModal('${t.id}')">${iconPlus()} Log First Entry</button></div></div>`
          : `<div class="table-wrap"><table>
               <thead><tr>
                 <th>Type</th><th>Date</th><th>BDV (kV)</th><th>Moisture (ppm)</th>
                 <th>Acidity (mgKOH/g)</th><th>IFT</th><th>Volume (L)</th>
                 <th>Lab Ref.</th><th>Operator</th><th>Notes</th>
                 ${isAdmin ? '<th></th>' : ''}
               </tr></thead>
               <tbody>
                 ${entries.map(e => {
                   const op      = e.operatorId ? Users.find(e.operatorId) : null;
                   const bq      = e.bdvKv != null ? bdvQuality(e.bdvKv) : null;
                   return `<tr>
                     <td style="white-space:nowrap">
                       <span style="margin-right:.3rem">${ENTRY_ICONS[e.entryType] || ''}</span>
                       <span class="badge badge-purple">${e.entryType.replace('_', ' ')}</span>
                     </td>
                     <td class="text-sm">${fmtDateTime(e.recordedAt)}</td>
                     <td>
                       ${e.bdvKv != null
                         ? `<span class="font-medium" style="color:${bq ? bq.color : 'inherit'}">${e.bdvKv}</span> <span class="badge ${bq ? bq.cls : 'badge-gray'}" style="font-size:.65rem">${bq ? bq.label : ''}</span>`
                         : `<span style="color:var(--color-text-muted)">—</span>`}
                     </td>
                     <td>${e.moisturePpm      != null ? e.moisturePpm      : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     <td>${e.acidityMgKoh     != null ? e.acidityMgKoh     : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     <td>${e.interfacialTension != null ? e.interfacialTension : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     <td>${e.volumeLitres      != null ? `${Number(e.volumeLitres).toLocaleString()} L` : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     <td class="text-sm font-mono">${e.labReference || '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     <td class="text-sm">${op ? op.fullName : '—'}</td>
                     <td class="text-sm" style="max-width:160px;white-space:normal">${e.notes || '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     ${isAdmin ? `<td><button class="btn btn-danger btn-sm" onclick="ViewOilLog.deleteEntry('${e.id}','${t.id}')">${iconTrash()}</button></td>` : ''}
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
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const workOrders = WorkOrders.byTransformer(transformerId);
    const nowLocal   = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
                         .toISOString().slice(0, 16);

    Modal.open('Log Oil Entry', `
      <form id="oillog-add-form">
        <div class="form-row">
          <div class="form-group">
            <label>Entry Type *</label>
            <select name="entryType" id="ol-entry-type" required onchange="ViewOilLog._onTypeChange()">
              ${ENTRY_TYPES.map(t => `<option value="${t}">${ENTRY_ICONS[t]} ${t.replace('_', ' ')}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Recorded At *</label>
            <input name="recordedAt" type="datetime-local" required value="${nowLocal}">
          </div>
        </div>

        <!-- Sample fields (SAMPLE only) -->
        <div id="ol-sample-fields">
          <div style="font-size:.8rem;font-weight:600;color:var(--color-text-muted);margin-bottom:.5rem;text-transform:uppercase;letter-spacing:.04em">Oil Analysis Results</div>
          <div class="form-row">
            <div class="form-group">
              <label>BDV (kV) — IS 1866</label>
              <input name="bdvKv" type="number" step="any" min="0" placeholder="e.g. 65">
            </div>
            <div class="form-group">
              <label>Moisture (ppm)</label>
              <input name="moisturePpm" type="number" step="any" min="0" placeholder="e.g. 12">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Acidity (mgKOH/g)</label>
              <input name="acidityMgKoh" type="number" step="any" min="0" placeholder="e.g. 0.05">
            </div>
            <div class="form-group">
              <label>Interfacial Tension (mN/m)</label>
              <input name="interfacialTension" type="number" step="any" min="0" placeholder="e.g. 38">
            </div>
          </div>
          <div class="form-group">
            <label>Lab Reference No.</label>
            <input name="labReference" placeholder="e.g. LAB-2025-001">
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Dielectric Strength (kV)</label>
              <input name="dielectricStrengthKv" type="number" step="any" min="0" placeholder="e.g. 70">
            </div>
            <div class="form-group">
              <label>Flash Point (°C)</label>
              <input name="flashPointC" type="number" step="any" placeholder="e.g. 145">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Viscosity at 40°C (cSt)</label>
              <input name="viscosityCst40" type="number" step="any" min="0" placeholder="e.g. 9.5">
            </div>
            <div class="form-group">
              <label>Color (ASTM)</label>
              <input name="colorAstm" placeholder="e.g. L1.0">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Pour Point (°C)</label>
              <input name="pourPointC" type="number" step="any" placeholder="e.g. -45">
            </div>
            <div class="form-group">
              <label>Dissolved O₂ (ppm)</label>
              <input name="dissolvedOxygenPpm" type="number" step="any" min="0" placeholder="e.g. 2000">
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>TDG (%)</label>
              <input name="tdgPercent" type="number" step="any" min="0" max="100" placeholder="e.g. 0.5">
            </div>
            <div class="form-group">
              <label>Furan (ppb)</label>
              <input name="furanPpb" type="number" step="any" min="0" placeholder="e.g. 50">
            </div>
          </div>
          <div class="form-group">
            <label>Oil Condition Assessment</label>
            <select name="oilCondition">
              <option value="">— Not assessed —</option>
              <option>GOOD</option><option>SATISFACTORY</option><option>MARGINAL</option>
              <option>POOR</option><option>CRITICAL</option>
            </select>
          </div>
        </div>

        <!-- Volume field (FILTRATION / TOP_UP / DRAIN) -->
        <div id="ol-volume-field" class="hidden">
          <div class="form-group">
            <label>Volume (Litres)</label>
            <input name="volumeLitres" type="number" step="any" min="0" placeholder="e.g. 500">
          </div>
        </div>

        <div class="form-group">
          <label>Work Order (optional)</label>
          <select name="workOrderId">
            <option value="">— Not linked —</option>
            ${workOrders.map(wo => `<option value="${wo.id}">${wo.workOrderCode} (${wo.type.replace(/_/g, ' ')})</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Notes</label>
          <textarea name="notes" placeholder="Observations, conditions, remarks…"></textarea>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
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
    const sampleFields  = document.getElementById('ol-sample-fields');
    const volumeField   = document.getElementById('ol-volume-field');
    if (!sampleFields || !volumeField) return;

    const isSample  = type === 'SAMPLE';
    const isVolume  = ['FILTRATION', 'TOP_UP', 'DRAIN', 'REPLACEMENT'].includes(type);

    sampleFields.classList.toggle('hidden', !isSample);
    volumeField.classList.toggle('hidden', !isVolume);
  }

  /* ── Create entry ─────────────────────────────────────────────────────── */
  function createEntry(transformerId, fd) {
    const u         = Auth.currentUser();
    const entryType = fd.get('entryType');

    const isSample  = entryType === 'SAMPLE';
    const isVolume  = ['FILTRATION', 'TOP_UP', 'DRAIN', 'REPLACEMENT'].includes(entryType);

    const rec = DB.insert('oilLog', {
      transformerId,
      workOrderId:        fd.get('workOrderId')        || null,
      entryType,
      bdvKv:              isSample && fd.get('bdvKv')           ? parseFloat(fd.get('bdvKv'))           : null,
      moisturePpm:        isSample && fd.get('moisturePpm')      ? parseFloat(fd.get('moisturePpm'))      : null,
      acidityMgKoh:       isSample && fd.get('acidityMgKoh')     ? parseFloat(fd.get('acidityMgKoh'))     : null,
      interfacialTension: isSample && fd.get('interfacialTension') ? parseFloat(fd.get('interfacialTension')) : null,
      volumeLitres:       isVolume && fd.get('volumeLitres')     ? parseFloat(fd.get('volumeLitres'))     : null,
      operatorId:         u.id,
      recordedAt:         fd.get('recordedAt') ? new Date(fd.get('recordedAt')).toISOString() : now(),
      notes:              fd.get('notes') || null,
      labReference:       fd.get('labReference') || null,
      dielectricStrengthKv: isSample && fd.get('dielectricStrengthKv') ? parseFloat(fd.get('dielectricStrengthKv')) : null,
      flashPointC:          isSample && fd.get('flashPointC')          ? parseFloat(fd.get('flashPointC'))          : null,
      viscosityCst40:       isSample && fd.get('viscosityCst40')       ? parseFloat(fd.get('viscosityCst40'))       : null,
      colorAstm:            isSample ? (fd.get('colorAstm') || null) : null,
      pourPointC:           isSample && fd.get('pourPointC')           ? parseFloat(fd.get('pourPointC'))           : null,
      dissolvedOxygenPpm:   isSample && fd.get('dissolvedOxygenPpm')   ? parseFloat(fd.get('dissolvedOxygenPpm'))   : null,
      tdgPercent:           isSample && fd.get('tdgPercent')           ? parseFloat(fd.get('tdgPercent'))           : null,
      furanPpb:             isSample && fd.get('furanPpb')             ? parseFloat(fd.get('furanPpb'))             : null,
      oilCondition:         isSample ? (fd.get('oilCondition') || null) : null,
    });

    DB.audit(u.id, 'OilLog', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast('Oil entry logged ✓', 'success');
    renderForTransformer(transformerId);
  }

  /* ── Delete entry ────────────────────────────────────────────────────── */
  function deleteEntry(entryId, transformerId) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete oil log entries', 'danger'); return; }
    const e = DB.find('oilLog', entryId);
    if (!e) { toast('Entry not found', 'danger'); return; }

    if (!confirm(`Delete this ${e.entryType} entry from ${fmtDate(e.recordedAt)}? This cannot be undone.`)) return;

    const u = Auth.currentUser();
    DB.audit(u.id, 'OilLog', entryId, 'DELETE', e, null);
    DB.delete('oilLog', entryId);
    toast('Entry deleted', 'success');
    renderForTransformer(transformerId || e.transformerId);
  }

  // Expose type-change handler globally so the inline onchange attribute works
  window.ViewOilLog = window.ViewOilLog || {};

  return {
    render,
    openAddModal,
    createEntry,
    deleteEntry,
    _onTypeChange,
  };
})();
