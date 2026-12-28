/**
 * views/noisevib.js — Noise & Vibration Measurement Log
 *
 * Acoustic noise and mechanical vibration measurements per IEC 60076-10.
 * Includes background noise correction, result derivation from contractual
 * or IEC limits, and a per-transformer SVG bar chart by load condition.
 *
 * Table: noiseVibRecords
 * Fields: id, recCode, transformerId, workOrderId, measurementDate,
 *         measuredById, loadCondition, measurementType, location,
 *         valueDb, backgroundNoiseDb, correctedValueDb, limitDb,
 *         result, ambientTempC, humidity, notes, createdAt, updatedAt
 */

const ViewNoiseVib = (() => {

  /* ── Constants ──────────────────────────────────────────────────────── */

  const LOAD_CONDITIONS = [
    'NO_LOAD', '25_PCT', '50_PCT', '75_PCT', '100_PCT', 'OVERLOAD',
  ];

  const LOAD_CONDITION_LABELS = {
    NO_LOAD:  'No Load',
    '25_PCT': '25%',
    '50_PCT': '50%',
    '75_PCT': '75%',
    '100_PCT':'100%',
    OVERLOAD: 'Overload',
  };

  const LOAD_CONDITION_COLOURS = {
    NO_LOAD:  '#9ca3af',   // grey
    '25_PCT': '#bfdbfe',   // light blue
    '50_PCT': '#3b82f6',   // blue
    '75_PCT': '#f59e0b',   // amber
    '100_PCT':'#f97316',   // orange
    OVERLOAD: '#dc2626',   // red
  };

  const MEASUREMENT_TYPES = [
    'SOUND_LEVEL', 'VIBRATION_ACCELERATION', 'SOUND_POWER',
  ];

  const MEASUREMENT_TYPE_ICONS = {
    SOUND_LEVEL:            '🔊',
    VIBRATION_ACCELERATION: '📳',
    SOUND_POWER:            '📢',
    OTHER:                  '📋',
  };

  const MEASUREMENT_TYPE_UNITS = {
    SOUND_LEVEL:            'dB(A)',
    VIBRATION_ACCELERATION: 'dB re 1μm/s²',
    SOUND_POWER:            'dB(A)',
  };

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
    const all  = DB.all('noiseVibRecords');
    const nums = all
      .map(r => parseInt((r.recCode || '').replace('NVR-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'NVR-' + String(next).padStart(3, '0');
  }

  function _allRecords() {
    return DB.all('noiseVibRecords').sort((a, b) =>
      (b.measurementDate || '').localeCompare(a.measurementDate || ''));
  }

  function _recordsByTransformer(tid) {
    return DB.filter('noiseVibRecords', r => r.transformerId === tid)
      .sort((a, b) => (b.measurementDate || '').localeCompare(a.measurementDate || ''));
  }

  function _userName(userId) {
    if (!userId) return '—';
    const u = DB.all('users').find(u => u.id === userId);
    return u ? u.fullName : '—';
  }

  /**
   * IEC 60076-10 background noise correction.
   * Returns { correctedValue, correction, warning } or null if no background.
   */
  function _applyBgCorrection(valueDb, backgroundNoiseDb) {
    const val = parseFloat(valueDb);
    const bg  = parseFloat(backgroundNoiseDb);

    if (isNaN(val) || isNaN(bg)) return null;

    const diff = val - bg;

    if (diff >= 10) {
      return { correctedValue: val, correction: 0, warning: null };
    } else if (diff >= 6) {
      return { correctedValue: val - 1, correction: -1, warning: null };
    } else if (diff >= 3) {
      return { correctedValue: val - 3, correction: -3, warning: null };
    } else {
      return { correctedValue: null, correction: null, warning: 'Measurement invalid: signal too close to background noise (< 3 dB difference).' };
    }
  }

  function _deriveResult(correctedOrRaw, limitDb) {
    const val   = parseFloat(correctedOrRaw);
    const limit = parseFloat(limitDb);
    if (isNaN(val) || isNaN(limit)) return null;
    if (val <= limit)         return 'PASS';
    if (val > limit + 3)      return 'FAIL';
    return 'MARGINAL';
  }

  function _effVal(r) {
    if (r.result === 'INVALID') return NaN;
    return parseFloat(r.correctedValueDb != null ? r.correctedValueDb : r.valueDb);
  }

  function _isSoundLevel(r) {
    return !r.measurementType || r.measurementType === 'SOUND_LEVEL';
  }

  function _resultBadge(result) {
    const map = {
      INVALID:  '<span class="badge badge-outline" title="Background noise too close to measured value">INVALID</span>',
      PASS:     '<span class="badge badge-success">PASS</span>',
      FAIL:     '<span class="badge badge-danger">FAIL</span>',
      MARGINAL: '<span class="badge badge-warning">MARGINAL</span>',
    };
    return map[result] || `<span class="badge badge-outline">${result || '—'}</span>`;
  }

  function _worstResult(results) {
    if (results.includes('FAIL'))     return 'FAIL';
    if (results.includes('MARGINAL')) return 'MARGINAL';
    if (results.includes('PASS'))     return 'PASS';
    return null;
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
    setBreadcrumb([{ label: 'Noise & Vibration Log' }]);

    const transformers = Transformers.all();
    const allRecs      = _allRecords();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Noise &amp; Vibration Measurement Log</div>
          <div class="page-sub">Acoustic noise and mechanical vibration measurements per IEC 60076-10</div>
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
                <th>Records</th>
                <th>Max Noise (dB)</th>
                <th>Last Measurement</th>
                <th>Worst Result</th>
                <th>Actions</th>
              </tr></thead>
              <tbody>
                ${transformers.map(t => {
                  const recs   = allRecs.filter(r => r.transformerId === t.id);
                  const vals   = recs.filter(_isSoundLevel).map(_effVal).filter(v => !isNaN(v));
                  const maxDb  = vals.length > 0 ? Math.max(...vals).toFixed(1) : null;
                  const last   = recs[0] || null;
                  const worst  = _worstResult(recs.map(r => r.result).filter(Boolean));
                  return `<tr>
                    <td class="font-medium" style="cursor:pointer;color:var(--color-primary)"
                        data-csp-onclick="ViewNoiseVib.render('${t.id}')">${t.tagNumber}</td>
                    <td class="font-mono" style="font-size:.82rem">${t.serialNumber}</td>
                    <td>${t.mvaRating} MVA</td>
                    <td style="text-align:center">
                      ${recs.length > 0
                        ? `<span class="font-medium">${recs.length}</span>`
                        : `<span style="color:var(--color-text-muted)">0</span>`}
                    </td>
                    <td style="text-align:right;font-size:.9rem">
                      ${maxDb != null
                        ? `<strong>${maxDb}</strong> <span style="color:var(--color-text-muted);font-size:.78rem">dB(A)</span>`
                        : '<span style="color:var(--color-text-muted)">—</span>'}
                    </td>
                    <td style="font-size:.85rem">${last ? _fmtDate(last.measurementDate) : '<span style="color:var(--color-text-muted)">Never</span>'}</td>
                    <td>${worst ? _resultBadge(worst) : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                    <td>
                      <div style="display:flex;gap:.4rem;flex-wrap:wrap">
                        <button class="btn btn-sm btn-outline" data-csp-onclick="ViewNoiseVib.render('${t.id}')">View</button>
                        <button class="btn btn-sm btn-primary" data-csp-onclick="ViewNoiseVib.openAddModal('${t.id}')">+ Measure</button>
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

    const recs     = _recordsByTransformer(transformerId);
    const isAdmin  = Auth.can(['ADMIN']);

    const allVals  = recs.filter(_isSoundLevel).map(_effVal).filter(v => !isNaN(v));
    const maxDb    = allVals.length > 0 ? Math.max(...allVals).toFixed(1) : null;
    const failCount = recs.filter(r => r.result === 'FAIL').length;

    // Average at 100% load
    const fullLoadRecs = recs.filter(r => r.loadCondition === '100_PCT' && _isSoundLevel(r));
    const fullLoadVals = fullLoadRecs.map(_effVal).filter(v => !isNaN(v));
    const avgFullLoad  = fullLoadVals.length > 0
      ? (fullLoadVals.reduce((s, v) => s + v, 0) / fullLoadVals.length).toFixed(1)
      : null;

    // Group records by measurement type for display
    const byType = {};
    MEASUREMENT_TYPES.forEach(mt => {
      const typeRecs = recs.filter(r => r.measurementType === mt);
      if (typeRecs.length > 0) byType[mt] = typeRecs;
    });
    const otherRecs = recs.filter(r => !MEASUREMENT_TYPES.includes(r.measurementType));
    if (otherRecs.length > 0) byType.OTHER = otherRecs;

    setBreadcrumb([
      { label: 'Noise & Vibration Log', href: '/noisevib' },
      { label: t.tagNumber },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Noise &amp; Vibration — ${t.tagNumber}</div>
          <div class="page-sub">${t.serialNumber} · ${t.mvaRating} MVA · ${t.kvPrimary}/${t.kvSecondary} kV</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-outline" data-csp-onclick="ViewNoiseVib.render()">← All Transformers</button>
          <button class="btn btn-outline" data-csp-onclick="ViewNoiseVib.printReport('${t.id}')">Print Report</button>
          <button class="btn btn-primary" data-csp-onclick="ViewNoiseVib.openAddModal('${t.id}')">+ New Measurement</button>
        </div>
      </div>

      <!-- KPI bar -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:1rem;margin-bottom:1.5rem">
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-primary)">${recs.length}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">Total Measurements</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-primary)">
            ${maxDb != null ? maxDb : '—'}
          </div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">Max Sound Level dB(A)</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-primary)">
            ${avgFullLoad != null ? avgFullLoad : '—'}
          </div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">Avg @ 100% Load dB(A)</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:${failCount > 0 ? 'var(--color-danger)' : 'var(--color-text-muted)'}">${failCount}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">FAIL Count</div>
        </div>
      </div>

      <!-- Bar chart -->
      ${recs.length > 0 ? _buildBarChart(recs) : ''}

      <!-- Records grouped by measurement type -->
      ${Object.keys(byType).length === 0
        ? `<div class="card"><div class="card-body"><div class="empty-state">
             <p>No measurements recorded for this transformer yet.</p>
             <button class="btn btn-primary" style="margin-top:1rem" data-csp-onclick="ViewNoiseVib.openAddModal('${t.id}')">+ Record First Measurement</button>
           </div></div></div>`
        : Object.keys(byType).map(mt => {
            const typeRecs = byType[mt];
            return `
              <div class="card" style="margin-bottom:1.25rem">
                <div class="card-header">
                  <h3>${MEASUREMENT_TYPE_ICONS[mt] || ''} ${mt === 'OTHER' ? 'Other / unspecified' : (mt || '').replace(/_/g, ' ')}
                    <span style="font-weight:400;font-size:.85rem;color:var(--color-text-muted);margin-left:.4rem">(${typeRecs.length} record${typeRecs.length !== 1 ? 's' : ''})</span>
                  </h3>
                </div>
                <div style="overflow-x:auto">
                  <table class="data-table">
                    <thead><tr>
                      <th>Code</th><th>Date</th><th>Location</th>
                      <th>Load</th><th>Measured (dB)</th>
                      <th>Bg. Noise (dB)</th><th>Corrected (dB)</th>
                      <th>Limit (dB)</th><th>Result</th>
                      <th>Measured By</th><th>Actions</th>
                    </tr></thead>
                    <tbody>
                      ${typeRecs.map(r => `<tr>
                        <td class="font-mono" style="font-size:.82rem">${r.recCode || '—'}</td>
                        <td style="font-size:.85rem;white-space:nowrap">${_fmtDate(r.measurementDate)}</td>
                        <td style="font-size:.82rem;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${r.location || ''}">${r.location || '—'}</td>
                        <td>
                          <span style="display:inline-block;padding:.15rem .45rem;border-radius:4px;font-size:.8rem;font-weight:600;background:${LOAD_CONDITION_COLOURS[r.loadCondition] || '#eee'};color:${['NO_LOAD','25_PCT'].includes(r.loadCondition) ? '#333' : '#fff'}">
                            ${r.loadCondition ? (LOAD_CONDITION_LABELS[r.loadCondition] || r.loadCondition) : '—'}
                          </span>
                        </td>
                        <td style="text-align:right">${r.valueDb != null ? r.valueDb : '—'}</td>
                        <td style="text-align:right">${r.backgroundNoiseDb != null ? r.backgroundNoiseDb : '—'}</td>
                        <td style="text-align:right;font-weight:600">${r.correctedValueDb != null ? r.correctedValueDb : '—'}</td>
                        <td style="text-align:right">${r.limitDb != null ? r.limitDb : '—'}</td>
                        <td>${_resultBadge(r.result)}</td>
                        <td style="font-size:.85rem">${_userName(r.measuredById)}</td>
                        <td>
                          <div style="display:flex;gap:.3rem;flex-wrap:wrap">
                            ${isAdmin ? `<button class="btn btn-sm btn-danger" data-csp-onclick="ViewNoiseVib.deleteRecord('${r.id}')">Delete</button>` : ''}
                          </div>
                        </td>
                      </tr>`).join('')}
                    </tbody>
                  </table>
                </div>
              </div>`;
          }).join('')}
    `);
  }

  /* ── Bar chart SVG (400×160px) by load condition ─────────────────────── */

  function _buildBarChart(allRecs) {
    const recs = allRecs.filter(_isSoundLevel);
    if (recs.length === 0) return '';
    // Average measured/corrected dB per load condition
    const avgByLoad = {};
    LOAD_CONDITIONS.forEach(lc => {
      const lcRecs = recs.filter(r => r.loadCondition === lc);
      if (lcRecs.length === 0) { avgByLoad[lc] = null; return; }
      const vals = lcRecs.map(_effVal).filter(v => !isNaN(v));
      avgByLoad[lc] = vals.length > 0 ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
    });

    // Most common limit value
    const limits = recs.map(r => parseFloat(r.limitDb)).filter(v => !isNaN(v) && v > 0);
    let limitLine = null;
    if (limits.length > 0) {
      const freq = {};
      limits.forEach(v => { freq[v] = (freq[v] || 0) + 1; });
      limitLine = parseFloat(Object.keys(freq).sort((a, b) => freq[b] - freq[a])[0]);
    }

    const svgW   = 400;
    const svgH   = 160;
    const padL   = 42;  // for y-axis label
    const padR   = 10;
    const padT   = 12;
    const padB   = 32;  // for x-axis labels
    const chartW = svgW - padL - padR;
    const chartH = svgH - padT - padB;

    const dataMax = Math.max(0, limitLine || 0, ...Object.values(avgByLoad).filter(v => v !== null));
    const maxY   = Math.max(40, Math.ceil((dataMax + 10) / 20) * 20);
    const minY   = 0;
    const range  = maxY - minY;

    const barCount = LOAD_CONDITIONS.length;
    const barSlot  = chartW / barCount;
    const barW     = Math.max(barSlot * 0.6, 12);
    const barGap   = (barSlot - barW) / 2;

    // Y gridlines every 20 dB up to maxY
    const gridLines = Array.from({ length: maxY / 20 + 1 }, (_, k) => k * 20).map(v => {
      const y = padT + chartH - (v / range) * chartH;
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${svgW - padR}" y2="${y.toFixed(1)}"
              stroke="#e5e7eb" stroke-width="1"/>
        <text x="${(padL - 4).toFixed(1)}" y="${(y + 4).toFixed(1)}"
              text-anchor="end" font-size="9" fill="#9ca3af">${v}</text>`;
    }).join('');

    // Bars
    const bars = LOAD_CONDITIONS.map((lc, i) => {
      const avg = avgByLoad[lc];
      if (avg === null) return '';
      const barH = (Math.max(avg, minY) / range) * chartH;
      const x    = padL + i * barSlot + barGap;
      const y    = padT + chartH - barH;
      const col  = LOAD_CONDITION_COLOURS[lc];
      return `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}"
              fill="${col}" rx="2"/>
        <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 3).toFixed(1)}"
              text-anchor="middle" font-size="8.5" fill="#374151" font-weight="600">${avg.toFixed(1)}</text>`;
    }).join('');

    // X-axis labels
    const xLabels = LOAD_CONDITIONS.map((lc, i) => {
      const cx = padL + i * barSlot + barSlot / 2;
      return `<text x="${cx.toFixed(1)}" y="${(svgH - padB + 14).toFixed(1)}"
                    text-anchor="middle" font-size="9" fill="#6b7280">${LOAD_CONDITION_LABELS[lc]}</text>`;
    }).join('');

    // Limit line
    const limitLineSvg = (limitLine != null && limitLine > 0)
      ? (() => {
          const ly = padT + chartH - (limitLine / range) * chartH;
          return `
            <line x1="${padL}" y1="${ly.toFixed(1)}" x2="${svgW - padR}" y2="${ly.toFixed(1)}"
                  stroke="#dc2626" stroke-width="1.5" stroke-dasharray="5,3"/>
            <text x="${(svgW - padR + 2).toFixed(1)}" y="${(ly + 4).toFixed(1)}"
                  font-size="8.5" fill="#dc2626">Limit</text>`;
        })()
      : '';

    // Y-axis label
    const yAxisLabel = `<text x="10" y="${(padT + chartH / 2).toFixed(1)}"
          text-anchor="middle" font-size="9" fill="#6b7280"
          transform="rotate(-90, 10, ${(padT + chartH / 2).toFixed(1)})">dB(A)</text>`;

    const svg = `
      <svg width="${svgW}" height="${svgH}" xmlns="http://www.w3.org/2000/svg" style="display:block">
        ${gridLines}
        ${yAxisLabel}
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + chartH}"
              stroke="#d1d5db" stroke-width="1"/>
        <line x1="${padL}" y1="${padT + chartH}" x2="${svgW - padR}" y2="${padT + chartH}"
              stroke="#d1d5db" stroke-width="1"/>
        ${bars}
        ${xLabels}
        ${limitLineSvg}
      </svg>`;

    return `
      <div class="card" style="margin-bottom:1.25rem">
        <div class="card-header"><h3>Sound Level by Load Condition (Average)</h3></div>
        <div class="card-body" style="overflow-x:auto;padding:.75rem 1rem">
          ${svg}
          ${limitLine != null ? `<div style="font-size:.78rem;color:var(--color-text-muted);margin-top:.4rem">
            — — Limit line at ${limitLine} dB (most common contractual limit across records)
          </div>` : ''}
        </div>
      </div>`;
  }

  /* ── Add modal ───────────────────────────────────────────────────────── */

  function openAddModal(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const workOrders = DB.filter('workOrders', wo => wo.transformerId === transformerId);
    const users      = DB.all('users').filter(u => u.isActive);

    Modal.open(`New Measurement — ${t.tagNumber}`, `
      <form id="nvr-add-form">

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="nvr-date" class="form-label">Measurement Date *</label>
            <input id="nvr-date" class="form-control" type="date" required value="${_today()}">
          </div>
          <div class="form-group">
            <label for="nvr-measurer" class="form-label">Measured By *</label>
            <select id="nvr-measurer" class="form-control" required>
              <option value="">Select engineer</option>
              ${users.map(u => `<option value="${u.id}">${u.fullName}</option>`).join('')}
            </select>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="nvr-type" class="form-label">Measurement Type *</label>
            <select id="nvr-type" class="form-control" required>
              <option value="">Select type</option>
              ${MEASUREMENT_TYPES.map(mt => `<option value="${mt}">${MEASUREMENT_TYPE_ICONS[mt]} ${mt.replace(/_/g, ' ')}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="nvr-load" class="form-label">Load Condition *</label>
            <select id="nvr-load" class="form-control" required>
              <option value="">Select load condition</option>
              ${LOAD_CONDITIONS.map(lc => `<option value="${lc}">${LOAD_CONDITION_LABELS[lc]}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="form-group">
          <label for="nvr-location" class="form-label">Location / Measurement Point</label>
          <input id="nvr-location" class="form-control" type="text"
                 placeholder="e.g. HV Side, 1m from tank wall">
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="nvr-value" class="form-label">Measured Value (dB) *</label>
            <input id="nvr-value" class="form-control" type="number" step="0.1" required
                   placeholder="e.g. 68.5"
                   data-csp-oninput="ViewNoiseVib._updateCorrectionLive()">
          </div>
          <div class="form-group">
            <label for="nvr-bg" class="form-label">Background Noise (dB)</label>
            <input id="nvr-bg" class="form-control" type="number" step="0.1"
                   placeholder="e.g. 52.0 (optional)"
                   data-csp-oninput="ViewNoiseVib._updateCorrectionLive()">
          </div>
          <div class="form-group">
            <label for="nvr-limit" class="form-label">Contractual Limit (dB)</label>
            <input id="nvr-limit" class="form-control" type="number" step="0.1"
                   placeholder="e.g. 75.0 (optional)"
                   data-csp-oninput="ViewNoiseVib._updateCorrectionLive()">
          </div>
        </div>

        <!-- IEC 60076-10 correction display -->
        <div id="nvr-correction" style="min-height:28px;margin-bottom:.75rem"></div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="nvr-temp" class="form-label">Ambient Temp (°C)</label>
            <input id="nvr-temp" class="form-control" type="number" step="0.1" placeholder="e.g. 35.0">
          </div>
          <div class="form-group">
            <label for="nvr-humidity" class="form-label">Relative Humidity (%)</label>
            <input id="nvr-humidity" class="form-control" type="number" step="1" min="0" max="100" placeholder="e.g. 65">
          </div>
        </div>

        <div class="form-group">
          <label for="nvr-notes" class="form-label">Notes</label>
          <textarea id="nvr-notes" class="form-control" rows="2"
                    placeholder="IEC instrument, measurement conditions, observer notes…"></textarea>
        </div>

        <div class="form-group">
          <label for="nvr-wo" class="form-label">Work Order (optional)</label>
          <select id="nvr-wo" class="form-control">
            <option value="">— Not linked —</option>
            ${workOrders.map(wo => `<option value="${wo.id}">${wo.workOrderCode}${wo.type ? ' — ' + wo.type.replace(/_/g, ' ') : ''}</option>`).join('')}
          </select>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Measurement</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('nvr-add-form').addEventListener('submit', e => {
      e.preventDefault();
      createRecord(transformerId);
    });
  }

  /* ── Live correction display ─────────────────────────────────────────── */

  function _updateCorrectionLive() {
    const valueRaw = document.getElementById('nvr-value')?.value;
    const bgRaw    = document.getElementById('nvr-bg')?.value;
    const limitRaw = document.getElementById('nvr-limit')?.value;
    const div      = document.getElementById('nvr-correction');
    if (!div) return;

    const value = parseFloat(valueRaw);
    const bg    = parseFloat(bgRaw);
    const limit = parseFloat(limitRaw);

    if (isNaN(value)) { div.innerHTML = ''; return; }

    let correctedValue = value;
    let correctionHtml = '';

    if (!isNaN(bg)) {
      const corr = _applyBgCorrection(value, bg);
      if (corr) {
        if (corr.warning) {
          div.innerHTML = `<div class="alert alert-warning" style="padding:.4rem .75rem;font-size:.83rem">
            ⚠ ${corr.warning}
          </div>`;
          return;
        }
        correctedValue = corr.correctedValue;
        if (corr.correction !== 0) {
          correctionHtml = `IEC 60076-10 correction: <strong>${corr.correction} dB</strong> applied &rarr; corrected value: <strong>${correctedValue.toFixed(1)} dB</strong>`;
        } else {
          correctionHtml = `Difference ≥ 10 dB — <strong>no correction needed</strong>. Corrected value: <strong>${correctedValue.toFixed(1)} dB</strong>`;
        }
      }
    }

    let resultHtml = '';
    if (!isNaN(limit) && limit > 0) {
      const result = _deriveResult(correctedValue, limit);
      if (result) {
        const resultColour = result === 'PASS' ? 'var(--color-success)' : result === 'FAIL' ? 'var(--color-danger)' : 'var(--color-warning)';
        resultHtml = ` &nbsp;·&nbsp; vs limit ${limit} dB &rarr; <strong style="color:${resultColour}">${result}</strong>`;
      }
    }

    if (correctionHtml || resultHtml) {
      div.innerHTML = `<div class="alert alert-info" style="padding:.4rem .75rem;font-size:.83rem">
        ${correctionHtml}${resultHtml}
      </div>`;
    } else {
      div.innerHTML = '';
    }
  }

  /* ── Create record ───────────────────────────────────────────────────── */

  function createRecord(transformerId) {
    const u = Auth.currentUser();

    const measuredById = document.getElementById('nvr-measurer')?.value;
    const measurementType = document.getElementById('nvr-type')?.value;
    const loadCondition   = document.getElementById('nvr-load')?.value;
    const valueDb         = parseFloat(document.getElementById('nvr-value')?.value);

    if (!measuredById)     { toast('Select the engineer who performed the measurement', 'warning'); return; }
    if (!measurementType)  { toast('Select measurement type', 'warning'); return; }
    if (!loadCondition)    { toast('Select load condition', 'warning'); return; }
    if (isNaN(valueDb))    { toast('Enter a valid measured value in dB', 'warning'); return; }

    const bgRaw    = parseFloat(document.getElementById('nvr-bg')?.value);
    const limitRaw = parseFloat(document.getElementById('nvr-limit')?.value);

    const backgroundNoiseDb = !isNaN(bgRaw) ? bgRaw : null;
    const limitDb           = !isNaN(limitRaw) && limitRaw > 0 ? limitRaw : null;

    // Apply IEC correction
    let correctedValueDb = null;
    let bgInvalid = false;
    if (backgroundNoiseDb !== null) {
      const corr = _applyBgCorrection(valueDb, backgroundNoiseDb);
      if (corr && corr.warning) {
        toast(corr.warning, 'warning');
        bgInvalid = true;
      } else if (corr) {
        correctedValueDb = parseFloat(corr.correctedValue.toFixed(2));
      }
    }

    const effectiveVal = correctedValueDb != null ? correctedValueDb : valueDb;
    const result = bgInvalid ? 'INVALID' : (limitDb !== null ? _deriveResult(effectiveVal, limitDb) : null);

    const rec = DB.insert('noiseVibRecords', {
      recCode:          _nextCode(),
      transformerId,
      workOrderId:      document.getElementById('nvr-wo')?.value || null,
      measurementDate:  document.getElementById('nvr-date')?.value || _today(),
      measuredById,
      loadCondition,
      measurementType,
      location:         document.getElementById('nvr-location')?.value?.trim() || null,
      valueDb:          parseFloat(valueDb.toFixed(2)),
      backgroundNoiseDb,
      correctedValueDb,
      limitDb,
      result,
      ambientTempC:     parseFloat(document.getElementById('nvr-temp')?.value) || null,
      humidity:         parseFloat(document.getElementById('nvr-humidity')?.value) || null,
      notes:            document.getElementById('nvr-notes')?.value?.trim() || null,
      createdAt:        new Date().toISOString(),
      updatedAt:        new Date().toISOString(),
    });

    DB.audit(u.id, 'NoiseVibRecord', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast(`Measurement ${rec.recCode} saved${result ? ' — ' + result : ''}`, 'success');
    _renderForTransformer(transformerId);
  }

  /* ── Delete record (ADMIN only) ──────────────────────────────────────── */

  function deleteRecord(id) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete measurement records', 'danger'); return; }

    const r = DB.find('noiseVibRecords', id);
    if (!r) { toast('Record not found', 'danger'); return; }

    Modal.confirmDanger('Delete Measurement Record', `Delete measurement ${r.recCode || _fmtDate(r.measurementDate)} (${_fmtDate(r.measurementDate)})? This cannot be undone.`, () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'NoiseVibRecord', id, 'DELETE', r, null);
      DB.delete('noiseVibRecords', id);
      toast('Measurement record deleted', 'success');
      _renderForTransformer(r.transformerId);
    });
  }

  /* ── Print report ────────────────────────────────────────────────────── */

  function printReport(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const recs  = _recordsByTransformer(transformerId);
    const total = recs.length;

    // Summary by load condition
    const summaryByLoad = LOAD_CONDITIONS.map(lc => {
      const lcRecs = recs.filter(r => r.loadCondition === lc);
      if (lcRecs.length === 0) return null;
      const vals = lcRecs.filter(_isSoundLevel).map(_effVal).filter(v => !isNaN(v));
      const avg  = vals.length > 0 ? (vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(1) : '—';
      const max  = vals.length > 0 ? Math.max(...vals).toFixed(1) : '—';
      const worst = _worstResult(lcRecs.map(r => r.result).filter(Boolean));
      return { lc, count: lcRecs.length, avg, max, worst };
    }).filter(Boolean);

    const summaryRows = summaryByLoad.map(s => `
      <tr>
        <td>${LOAD_CONDITION_LABELS[s.lc]}</td>
        <td style="text-align:right">${s.count}</td>
        <td style="text-align:right">${s.avg}</td>
        <td style="text-align:right">${s.max}</td>
        <td>${s.worst || '—'}</td>
      </tr>`).join('');

    const fullRows = recs.map(r => `
      <tr>
        <td>${r.recCode || '—'}</td>
        <td>${_fmtDate(r.measurementDate)}</td>
        <td>${(r.measurementType || '').replace(/_/g, ' ')}</td>
        <td>${r.loadCondition ? (LOAD_CONDITION_LABELS[r.loadCondition] || r.loadCondition) : '—'}</td>
        <td>${r.location || '—'}</td>
        <td style="text-align:right">${r.valueDb != null ? r.valueDb : '—'}</td>
        <td style="text-align:right">${r.backgroundNoiseDb != null ? r.backgroundNoiseDb : '—'}</td>
        <td style="text-align:right">${r.correctedValueDb != null ? r.correctedValueDb : '—'}</td>
        <td style="text-align:right">${r.limitDb != null ? r.limitDb : '—'}</td>
        <td><strong>${r.result || '—'}</strong></td>
        <td>${_userName(r.measuredById)}</td>
      </tr>`).join('');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Noise &amp; Vibration Report — ${t.tagNumber}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 11pt; color: #111; padding: 20mm; }
    h1 { font-size: 16pt; margin-bottom: 4px; }
    h2 { font-size: 13pt; margin: 16px 0 8px; border-bottom: 2px solid #333; padding-bottom: 4px; }
    .nameplate { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 12px 0; padding: 10px; border: 1px solid #ccc; background: #f8f8f8; }
    .nameplate-item label { font-size: 8pt; text-transform: uppercase; color: #666; display: block; }
    .nameplate-item span { font-weight: bold; font-size: 11pt; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9pt; }
    th { background: #333; color: #fff; padding: 5px 6px; text-align: left; }
    td { padding: 4px 6px; border-bottom: 1px solid #ddd; vertical-align: top; }
    tr:nth-child(even) td { background: #f9f9f9; }
    .footer { margin-top: 24px; font-size: 8.5pt; color: #666; border-top: 1px solid #ccc; padding-top: 8px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px; }
    .iec-note { margin-top: 16px; padding: 8px 12px; border-left: 3px solid #333; background: #f4f4f4; font-size: 9pt; color: #444; }
    @media print { body { padding: 10mm; } }
  </style>
</head>
<body>
  <h1>Noise &amp; Vibration Measurement Report</h1>
  <p style="color:#555;margin-bottom:8px">Generated: ${new Date().toLocaleString('en-IN')} &nbsp;·&nbsp; Standard: IEC 60076-10</p>

  <h2>Transformer Nameplate</h2>
  <div class="nameplate">
    <div class="nameplate-item"><label>Tag Number</label><span>${t.tagNumber}</span></div>
    <div class="nameplate-item"><label>Serial Number</label><span>${t.serialNumber}</span></div>
    <div class="nameplate-item"><label>MVA Rating</label><span>${t.mvaRating} MVA</span></div>
    <div class="nameplate-item"><label>Voltage (kV)</label><span>${t.kvPrimary}/${t.kvSecondary} kV</span></div>
  </div>

  <h2>Summary by Load Condition</h2>
  ${summaryByLoad.length > 0
    ? `<table>
        <thead><tr>
          <th>Load Condition</th>
          <th style="text-align:right">Records</th>
          <th style="text-align:right">Avg dB(A)</th>
          <th style="text-align:right">Max dB(A)</th>
          <th>Worst Result</th>
        </tr></thead>
        <tbody>${summaryRows}</tbody>
      </table>`
    : '<p style="color:#888">No measurement records found.</p>'}

  ${total > 0 ? `
  <h2>Full Measurement Records</h2>
  <table>
    <thead>
      <tr>
        <th>Code</th><th>Date</th><th>Type</th><th>Load</th><th>Location</th>
        <th style="text-align:right">Measured (dB)</th>
        <th style="text-align:right">Bg. Noise (dB)</th>
        <th style="text-align:right">Corrected (dB)</th>
        <th style="text-align:right">Limit (dB)</th>
        <th>Result</th><th>Measured By</th>
      </tr>
    </thead>
    <tbody>${fullRows}</tbody>
  </table>` : ''}

  <div class="iec-note">
    <strong>IEC 60076-10 Background Noise Correction Reference:</strong><br>
    Difference ≥ 10 dB: No correction applied. &nbsp;|&nbsp;
    6–9 dB: −1 dB correction. &nbsp;|&nbsp;
    3–5 dB: −3 dB correction. &nbsp;|&nbsp;
    &lt; 3 dB: Measurement invalid.
    <br>Result classification: PASS ≤ Limit; MARGINAL = Limit &lt; value ≤ Limit + 3 dB; FAIL &gt; Limit + 3 dB.
  </div>

  <div class="footer">
    <span>Transformer: ${t.tagNumber} — ${t.serialNumber}</span>
    <span>Total Measurements: ${total}</span>
    <span>Standard: IEC 60076-10</span>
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
    createRecord,
    deleteRecord,
    printReport,
    _updateCorrectionLive,
  };

})();
