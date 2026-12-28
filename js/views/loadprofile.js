/**
 * views/loadprofile.js — Load Profile Recorder
 * Records hourly/daily/weekly load readings per transformer.
 * Renders SVG load duration curve and daily bar chart.
 * Table: `loadReadings`
 */

const ViewLoadProfile = (() => {

  const PERIOD_TYPES = ['HOURLY', 'DAILY', 'WEEKLY'];

  /* ── State ───────────────────────────────────────────────────────────── */
  let _transformerId = null;
  let _dateFrom      = '';
  let _dateTo        = '';

  /* ── Domain helpers ──────────────────────────────────────────────────── */
  function withSeedFields(r) {
    if (r.loadMVA == null && r.pf == null && r.hvVoltKV == null && r.lvVoltKV == null) return r;
    const o = { ...r };
    const has = r.loadMVA != null && r.pf != null;
    if (o.mva == null && r.loadMVA != null) o.mva = r.loadMVA;
    if (o.powerFactor == null && r.pf != null) o.powerFactor = r.pf;
    if (o.hvVoltageKv == null && r.hvVoltKV != null) o.hvVoltageKv = r.hvVoltKV;
    if (o.lvVoltageKv == null && r.lvVoltKV != null) o.lvVoltageKv = r.lvVoltKV;
    if (o.mw == null && has) o.mw = +(r.loadMVA * r.pf).toFixed(2);
    if (o.mvar == null && has) o.mvar = +(r.loadMVA * Math.sqrt(Math.max(0, 1 - r.pf * r.pf))).toFixed(2);
    return o;
  }

  function allReadings(txId) {
    let rows = DB.all('loadReadings').filter(r => r.transformerId === txId).map(withSeedFields);
    if (_dateFrom) rows = rows.filter(r => r.recordedAt >= _dateFrom);
    if (_dateTo)   rows = rows.filter(r => r.recordedAt <= _dateTo + 'T23:59:59');
    return rows.sort((a, b) => (b.recordedAt || '').localeCompare(a.recordedAt || ''));
  }

  function calcMva(mw, mvar) {
    const m = Number(mw) || 0;
    const v = Number(mvar) || 0;
    return Math.sqrt(m * m + v * v);
  }

  function calcPf(mw, mva) {
    const m = Number(mw) || 0;
    const a = Number(mva) || 0;
    if (a === 0) return 0;
    return Math.min(1, Math.abs(m / a));
  }

  function calcLoadPct(mva, ratedMva) {
    const r = Number(ratedMva) || 0;
    if (r === 0) return 0;
    return Math.min(200, (Number(mva) / r) * 100);
  }

  function loadZoneColor(pct) {
    if (pct >= 90) return '#ef4444';
    if (pct >= 70) return '#f59e0b';
    return '#10b981';
  }

  function peakAnalysis(readings) {
    if (!readings.length) return { peak: 0, avg: 0, loadFactor: 0, above90: 0 };
    const pcts = readings.map(r => Number(r.loadPercent) || 0);
    const peak = Math.max(...pcts);
    const avg  = pcts.reduce((s, v) => s + v, 0) / pcts.length;
    return {
      peak:        peak,
      avg:         avg,
      loadFactor:  peak > 0 ? avg / peak : 0,
      above90:     pcts.filter(p => p >= 90).length,
    };
  }

  /* ── Main render ─────────────────────────────────────────────────────── */
  function render(transformerId) {
    if (transformerId) {
      if (transformerId !== _transformerId) { _dateFrom = ''; _dateTo = ''; }
      _transformerId = transformerId;
      _renderTransformerView();
    } else {
      _dateFrom = '';
      _dateTo   = '';
      _transformerId = null;
      _renderPicker();
    }
  }

  /* ── Transformer picker ──────────────────────────────────────────────── */
  function _renderPicker() {
    setBreadcrumb([{ label: 'Load Profile' }]);
    const transformers = Transformers.all();
    const allRx = DB.all('loadReadings');

    const rows = transformers.length === 0
      ? `<tr><td colspan="6"><div class="empty-state"><p>No transformers found.</p></div></td></tr>`
      : transformers.map(tx => {
          const txRx   = allRx.filter(r => r.transformerId === tx.id);
          const sorted = txRx.slice().sort((a, b) => (b.recordedAt || '').localeCompare(a.recordedAt || ''));
          const latest = sorted[0];
          const pcts   = txRx.map(r => Number(r.loadPercent) || 0);
          const peak   = pcts.length ? Math.max(...pcts).toFixed(1) : '—';
          const avg    = pcts.length ? (pcts.reduce((s, v) => s + v, 0) / pcts.length).toFixed(1) : '—';
          return `<tr>
            <td>
              <strong>${tx.tagNumber || tx.serialNumber || tx.id}</strong>
              ${tx.kvPrimary ? `<div style="font-size:.75rem;color:var(--color-text-muted)">${tx.kvPrimary} kV · ${tx.mvaRating || '?'} MVA</div>` : ''}
            </td>
            <td style="font-size:.82rem;color:var(--color-text-muted)">${latest ? fmtDateTime(latest.recordedAt) : '—'}</td>
            <td style="text-align:right">${latest ? `<span style="color:${loadZoneColor(Number(latest.loadPercent))};">${Number(latest.loadPercent || 0).toFixed(1)}%</span>` : '—'}</td>
            <td style="text-align:right;color:#ef4444;font-weight:600">${peak}%</td>
            <td style="text-align:right">${avg}%</td>
            <td style="text-align:right">${txRx.length}</td>
            <td>
              <button class="btn btn-sm btn-primary" data-csp-onclick="ViewLoadProfile.render('${tx.id}')">View Profile</button>
            </td>
          </tr>`;
        }).join('');

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Load Profile Recorder</div>
          <div class="page-sub">Select a transformer to view its load data and charts</div>
        </div>
      </div>
      <div class="card" style="padding:0;overflow-x:auto">
        <div style="overflow-x:auto">
          <table class="data-table">
            <thead><tr>
              <th>Transformer</th>
              <th>Latest Reading</th>
              <th style="text-align:right">Current Load%</th>
              <th style="text-align:right">Peak Load%</th>
              <th style="text-align:right">Avg Load%</th>
              <th style="text-align:right">Readings</th>
              <th></th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `);
  }

  /* ── Per-transformer view ────────────────────────────────────────────── */
  function _renderTransformerView() {
    const tx = Transformers.find(_transformerId);
    if (!tx) { toast('Transformer not found', 'danger'); render(); return; }

    setBreadcrumb([
      { label: 'Load Profile', href: '/loadprofile' },
      { label: tx.tagNumber || tx.serialNumber || tx.id },
    ]);

    const readings = allReadings(_transformerId);
    const ana      = peakAnalysis(readings);
    const canEdit  = Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER']);
    const canDelete = Auth.can(['ADMIN', 'SERVICE_MANAGER']);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">${tx.tagNumber || tx.serialNumber || tx.id} — Load Profile</div>
          <div class="page-sub">${tx.kvPrimary ? tx.kvPrimary + ' kV · ' : ''}${tx.mvaRating ? tx.mvaRating + ' MVA rated · ' : ''}${readings.length} readings</div>
        </div>
        <div style="display:flex;gap:.5rem;flex-wrap:wrap">
          ${canEdit ? `<button class="btn btn-primary" data-csp-onclick="ViewLoadProfile.openAddModal('${tx.id}')">+ Add Reading</button>` : ''}
          <button class="btn btn-outline" data-csp-onclick="ViewLoadProfile._exportReport('${tx.id}')">Export Report</button>
          <button class="btn btn-outline" data-csp-onclick="ViewLoadProfile.render()">← All Transformers</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:1rem;margin-bottom:1.25rem">
        <div class="card" style="padding:.75rem 1rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Peak Load</div>
          <div style="font-size:1.4rem;font-weight:700;color:${loadZoneColor(ana.peak)}">${ana.peak.toFixed(1)}%</div>
        </div>
        <div class="card" style="padding:.75rem 1rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Avg Load</div>
          <div style="font-size:1.4rem;font-weight:700">${ana.avg.toFixed(1)}%</div>
        </div>
        <div class="card" style="padding:.75rem 1rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Load Factor</div>
          <div style="font-size:1.4rem;font-weight:700">${(ana.loadFactor * 100).toFixed(1)}%</div>
        </div>
        <div class="card" style="padding:.75rem 1rem;${ana.above90 > 0 ? 'border-color:#ef4444' : ''}">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Times &gt;90%</div>
          <div style="font-size:1.4rem;font-weight:700;color:${ana.above90 > 0 ? '#ef4444' : 'inherit'}">${ana.above90}</div>
        </div>
        <div class="card" style="padding:.75rem 1rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Total Readings</div>
          <div style="font-size:1.4rem;font-weight:700">${readings.length}</div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-bottom:1.25rem">
        <div class="card" style="padding:1rem">
          <div style="font-weight:600;margin-bottom:.75rem">Daily Load Trend (Last 24 Readings)</div>
          ${_renderBarChart(readings, tx)}
        </div>
        <div class="card" style="padding:1rem">
          <div style="font-weight:600;margin-bottom:.75rem">Load Duration Curve</div>
          ${_renderLoadDurationCurve(readings)}
        </div>
      </div>

      <div class="card" style="padding:1rem;margin-bottom:1.25rem">
        <div style="display:flex;align-items:center;gap:1rem;flex-wrap:wrap;margin-bottom:.75rem">
          <strong>Filter Readings</strong>
          <label style="font-size:.85rem">From: <input type="date" class="form-control" style="display:inline;width:auto" value="${_dateFrom}" data-csp-onchange="ViewLoadProfile._setDateFrom(this.value)"></label>
          <label style="font-size:.85rem">To: <input type="date" class="form-control" style="display:inline;width:auto" value="${_dateTo}" data-csp-onchange="ViewLoadProfile._setDateTo(this.value)"></label>
          ${(_dateFrom || _dateTo) ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewLoadProfile._clearDates()">Clear</button>` : ''}
        </div>
      </div>

      ${_renderReadingsTable(readings, tx, canEdit, canDelete)}
    `);
  }

  /* ── Daily bar chart (SVG) ───────────────────────────────────────────── */
  function _renderBarChart(readings, tx) {
    const slice = readings.slice(0, 24).reverse();
    if (!slice.length) return `<div style="text-align:center;color:var(--color-text-muted);padding:2rem">No readings to display.</div>`;

    const W = 480, H = 160, PAD = { t: 10, r: 10, b: 32, l: 36 };
    const chartW = W - PAD.l - PAD.r;
    const chartH = H - PAD.t - PAD.b;
    const barW   = Math.max(4, Math.floor(chartW / slice.length) - 2);
    const maxPct = 120;

    const bars = slice.map((r, i) => {
      const pct    = Math.min(maxPct, Number(r.loadPercent) || 0);
      const barH   = (pct / maxPct) * chartH;
      const x      = PAD.l + i * (chartW / slice.length) + (chartW / slice.length - barW) / 2;
      const y      = PAD.t + chartH - barH;
      const color  = loadZoneColor(pct);
      const label  = r.recordedAt ? r.recordedAt.slice(11, 16) || r.recordedAt.slice(0, 10) : '';
      return `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${Math.max(1, barH).toFixed(1)}" fill="${color}" rx="2" opacity="0.85">
          <title>${label} — ${pct.toFixed(1)}%</title>
        </rect>
        ${i % Math.ceil(slice.length / 8) === 0 ? `<text x="${(x + barW / 2).toFixed(1)}" y="${(H - PAD.b + 14).toFixed(1)}" text-anchor="middle" font-size="9" fill="#9ca3af">${label.slice(0,5)}</text>` : ''}
      `;
    }).join('');

    // Y-axis gridlines
    const grids = [0, 25, 50, 75, 100].map(pct => {
      const y = PAD.t + chartH - (pct / maxPct) * chartH;
      return `
        <line x1="${PAD.l}" y1="${y.toFixed(1)}" x2="${W - PAD.r}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-width="1"/>
        <text x="${(PAD.l - 4).toFixed(1)}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#9ca3af">${pct}</text>
      `;
    }).join('');

    // 90% danger line
    const y90 = PAD.t + chartH - (90 / maxPct) * chartH;

    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;max-height:160px">
      ${grids}
      <line x1="${PAD.l}" y1="${y90.toFixed(1)}" x2="${W - PAD.r}" y2="${y90.toFixed(1)}" stroke="#ef4444" stroke-width="1" stroke-dasharray="4,3" opacity="0.6"/>
      <text x="${(W - PAD.r + 2).toFixed(1)}" y="${(y90 + 3).toFixed(1)}" font-size="8" fill="#ef4444">90%</text>
      ${bars}
      <text x="${(PAD.l + chartW / 2).toFixed(1)}" y="${(H - 2).toFixed(1)}" text-anchor="middle" font-size="9" fill="#9ca3af">Last ${slice.length} readings · Load %</text>
    </svg>`;
  }

  /* ── Load duration curve (SVG area chart) ────────────────────────────── */
  function _renderLoadDurationCurve(readings) {
    if (!readings.length) return `<div style="text-align:center;color:var(--color-text-muted);padding:2rem">No readings to display.</div>`;

    const W = 480, H = 160, PAD = { t: 10, r: 16, b: 32, l: 36 };
    const chartW = W - PAD.l - PAD.r;
    const chartH = H - PAD.t - PAD.b;
    const maxPct = 120;

    // Sort descending to form the duration curve
    const sorted = readings
      .map(r => Math.min(maxPct, Number(r.loadPercent) || 0))
      .sort((a, b) => b - a);

    const n = sorted.length;
    const pts = sorted.map((pct, i) => {
      const x = PAD.l + (i / Math.max(1, n - 1)) * chartW;
      const y = PAD.t + chartH - (pct / maxPct) * chartH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    // Close the area polygon
    const areaBottom = `${(PAD.l + chartW).toFixed(1)},${(PAD.t + chartH).toFixed(1)} ${PAD.l},${(PAD.t + chartH).toFixed(1)}`;
    const polyPts    = pts.join(' ') + ' ' + areaBottom;

    // Y-axis gridlines
    const grids = [0, 25, 50, 75, 100].map(pct => {
      const y = PAD.t + chartH - (pct / maxPct) * chartH;
      return `
        <line x1="${PAD.l}" y1="${y.toFixed(1)}" x2="${W - PAD.r}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-width="1"/>
        <text x="${(PAD.l - 4).toFixed(1)}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#9ca3af">${pct}</text>
      `;
    }).join('');

    // X-axis labels (0%, 25%, 50%, 75%, 100% of time)
    const xLabels = [0, 25, 50, 75, 100].map(pctTime => {
      const x = PAD.l + (pctTime / 100) * chartW;
      return `<text x="${x.toFixed(1)}" y="${(H - PAD.b + 14).toFixed(1)}" text-anchor="middle" font-size="9" fill="#9ca3af">${pctTime}%</text>`;
    }).join('');

    const y90 = PAD.t + chartH - (90 / maxPct) * chartH;

    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;max-height:160px">
      ${grids}
      <polygon points="${polyPts}" fill="#3b82f620" stroke="none"/>
      <polyline points="${pts.join(' ')}" fill="none" stroke="#3b82f6" stroke-width="2"/>
      <line x1="${PAD.l}" y1="${y90.toFixed(1)}" x2="${W - PAD.r}" y2="${y90.toFixed(1)}" stroke="#ef4444" stroke-width="1" stroke-dasharray="4,3" opacity="0.6"/>
      ${xLabels}
      <text x="${(PAD.l + chartW / 2).toFixed(1)}" y="${(H - 2).toFixed(1)}" text-anchor="middle" font-size="9" fill="#9ca3af">Time at or above load level →</text>
    </svg>`;
  }

  /* ── Readings table ──────────────────────────────────────────────────── */
  function _renderReadingsTable(readings, tx, canEdit, canDelete) {
    const rows = readings.length === 0
      ? `<tr><td colspan="12"><div class="empty-state"><p>No readings recorded${_dateFrom || _dateTo ? ' for the selected date range' : ''}.</p>
           ${canEdit ? `<button class="btn btn-primary" style="margin-top:.75rem" data-csp-onclick="ViewLoadProfile.openAddModal('${tx.id}')">+ Add First Reading</button>` : ''}
         </div></td></tr>`
      : readings.map(r => {
          const pct   = Number(r.loadPercent) || 0;
          const color = loadZoneColor(pct);
          return `<tr>
            <td style="font-size:.82rem">${fmtDateTime(r.recordedAt)}</td>
            <td style="font-size:.78rem;color:var(--color-text-muted)">${r.periodType || '—'}</td>
            <td style="text-align:right">${r.mw != null ? Number(r.mw).toFixed(2) : '—'}</td>
            <td style="text-align:right">${r.mvar != null ? Number(r.mvar).toFixed(2) : '—'}</td>
            <td style="text-align:right">${r.mva != null ? Number(r.mva).toFixed(2) : '—'}</td>
            <td style="text-align:right">${r.powerFactor != null ? Number(r.powerFactor).toFixed(3) : '—'}</td>
            <td style="text-align:right;font-weight:600;color:${color}">${pct.toFixed(1)}%</td>
            <td style="text-align:right;font-size:.82rem">${r.hvVoltageKv != null ? Number(r.hvVoltageKv).toFixed(2) : '—'}</td>
            <td style="text-align:right;font-size:.82rem">${r.hvCurrentA != null ? Number(r.hvCurrentA).toFixed(0) : '—'}</td>
            <td style="text-align:right;font-size:.82rem">${r.oilTempC != null ? Number(r.oilTempC).toFixed(1) + '°C' : '—'}</td>
            <td style="text-align:right;font-size:.82rem">${r.windingTempC != null ? Number(r.windingTempC).toFixed(1) + '°C' : '—'}</td>
            <td>
              ${canDelete ? `<button class="btn btn-sm btn-danger" aria-label="Delete reading" data-csp-onclick="ViewLoadProfile.deleteReading('${r.id}')">✕</button>` : ''}
            </td>
          </tr>`;
        }).join('');

    return `
      <div class="card" style="padding:0;overflow-x:auto">
        <div style="overflow-x:auto">
          <table class="data-table">
            <thead><tr>
              <th>Recorded At</th><th>Period</th>
              <th style="text-align:right">MW</th>
              <th style="text-align:right">MVAR</th>
              <th style="text-align:right">MVA</th>
              <th style="text-align:right">PF</th>
              <th style="text-align:right">Load%</th>
              <th style="text-align:right">HV kV</th>
              <th style="text-align:right">HV A</th>
              <th style="text-align:right">Oil°C</th>
              <th style="text-align:right">Wdg°C</th>
              <th></th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;
  }

  /* ── Add Reading Modal ───────────────────────────────────────────────── */
  function openAddModal(transformerId) {
    const txId = transformerId || _transformerId;
    const tx   = Transformers.find(txId);
    if (!tx) { toast('Transformer not found', 'danger'); return; }

    const _d = new Date();
    const _pad = n => String(n).padStart(2, '0');
    const localNow = `${_d.getFullYear()}-${_pad(_d.getMonth() + 1)}-${_pad(_d.getDate())}T${_pad(_d.getHours())}:${_pad(_d.getMinutes())}`;
    const periodOpts = PERIOD_TYPES.map(p => `<option value="${p}" ${p === 'HOURLY' ? 'selected' : ''}>${p}</option>`).join('');
    const ratedMva   = tx.mvaRating || '';

    Modal.open(`Add Reading — ${tx.tagNumber || tx.serialNumber || tx.id}`, `
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.75rem">
        <div class="form-group">
          <label for="lr-date" class="form-label">Recorded At *</label>
          <input id="lr-date" class="form-control" type="datetime-local" value="${localNow}">
        </div>
        <div class="form-group">
          <label for="lr-period" class="form-label">Period Type *</label>
          <select id="lr-period" class="form-control">${periodOpts}</select>
        </div>
        <div class="form-group">
          <label for="lr-rated" class="form-label">Rated MVA <small style="color:var(--color-text-muted)">(for load%)</small></label>
          <input id="lr-rated" class="form-control" type="number" min="0" step="0.01" value="${ratedMva}" placeholder="${ratedMva || 'e.g. 31.5'}">
        </div>

        <div class="form-group">
          <label for="lr-mw" class="form-label">MW *</label>
          <input id="lr-mw" class="form-control" type="number" step="0.001" placeholder="0.000" data-csp-oninput="ViewLoadProfile._calcLive()">
        </div>
        <div class="form-group">
          <label for="lr-mvar" class="form-label">MVAR *</label>
          <input id="lr-mvar" class="form-control" type="number" step="0.001" placeholder="0.000" data-csp-oninput="ViewLoadProfile._calcLive()">
        </div>
        <div class="form-group">
          <label for="lr-mva" class="form-label">MVA <small style="color:#10b981">(auto)</small></label>
          <input id="lr-mva" class="form-control" type="number" step="0.001" placeholder="—" readonly style="background:var(--color-bg-secondary)">
        </div>

        <div class="form-group">
          <label for="lr-pf" class="form-label">Power Factor <small style="color:#10b981">(auto)</small></label>
          <input id="lr-pf" class="form-control" type="number" step="0.001" placeholder="—" readonly style="background:var(--color-bg-secondary)">
        </div>
        <div class="form-group" style="grid-column:2/4">
          <label for="lr-loadpct" class="form-label">Load% <small style="color:#10b981">(auto)</small></label>
          <div style="display:flex;align-items:center;gap:.75rem">
            <input id="lr-loadpct" class="form-control" type="number" step="0.01" placeholder="—" readonly style="background:var(--color-bg-secondary)">
            <div id="lr-loadzone" style="font-weight:700;font-size:1rem;min-width:60px"></div>
          </div>
        </div>

        <div class="form-group">
          <label for="lr-hvkv" class="form-label">HV Voltage (kV)</label>
          <input id="lr-hvkv" class="form-control" type="number" step="0.001" placeholder="e.g. 132.5">
        </div>
        <div class="form-group">
          <label for="lr-lvkv" class="form-label">LV Voltage (kV)</label>
          <input id="lr-lvkv" class="form-control" type="number" step="0.001" placeholder="e.g. 33.1">
        </div>
        <div class="form-group">
          <label for="lr-hva" class="form-label">HV Current (A)</label>
          <input id="lr-hva" class="form-control" type="number" step="0.1" placeholder="0">
        </div>
        <div class="form-group">
          <label for="lr-lva" class="form-label">LV Current (A)</label>
          <input id="lr-lva" class="form-control" type="number" step="0.1" placeholder="0">
        </div>
        <div class="form-group">
          <label for="lr-amb" class="form-label">Ambient Temp (°C)</label>
          <input id="lr-amb" class="form-control" type="number" step="0.1" placeholder="e.g. 38">
        </div>
        <div class="form-group">
          <label for="lr-oil" class="form-label">Oil Temp (°C)</label>
          <input id="lr-oil" class="form-control" type="number" step="0.1" placeholder="e.g. 65">
        </div>
        <div class="form-group">
          <label for="lr-wdg" class="form-label">Winding Temp (°C)</label>
          <input id="lr-wdg" class="form-control" type="number" step="0.1" placeholder="e.g. 75">
        </div>
        <div class="form-group" style="grid-column:1/-1">
          <label for="lr-notes" class="form-label">Notes</label>
          <textarea id="lr-notes" class="form-control" rows="2" placeholder="Any remarks or observations…"></textarea>
        </div>
      </div>
      <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewLoadProfile.createReading('${txId}')">Save Reading</button>
      </div>
    `, 'lg');
  }

  /* ── Live calculation ────────────────────────────────────────────────── */
  function _calcLive() {
    const mw   = parseFloat(document.getElementById('lr-mw')?.value) || 0;
    const mvar = parseFloat(document.getElementById('lr-mvar')?.value) || 0;
    const mva  = calcMva(mw, mvar);
    const pf   = calcPf(mw, mva);
    const rated = parseFloat(document.getElementById('lr-rated')?.value) || 0;
    const loadPct = rated > 0 ? calcLoadPct(mva, rated) : 0;

    const mvaEl   = document.getElementById('lr-mva');
    const pfEl    = document.getElementById('lr-pf');
    const pctEl   = document.getElementById('lr-loadpct');
    const zoneEl  = document.getElementById('lr-loadzone');

    if (mvaEl)  mvaEl.value  = mva.toFixed(3);
    if (pfEl)   pfEl.value   = pf.toFixed(3);
    if (pctEl)  pctEl.value  = loadPct.toFixed(2);
    if (zoneEl) {
      const col = loadZoneColor(loadPct);
      zoneEl.textContent = loadPct > 0 ? loadPct.toFixed(1) + '%' : '';
      zoneEl.style.color = col;
    }
  }

  /* ── Create Reading ──────────────────────────────────────────────────── */
  function createReading(transformerId) {
    const recordedAt = document.getElementById('lr-date')?.value;
    const period     = document.getElementById('lr-period')?.value;
    const mw         = document.getElementById('lr-mw')?.value;
    const mvar       = document.getElementById('lr-mvar')?.value;
    const ratedInput = document.getElementById('lr-rated')?.value;

    if (!recordedAt) { toast('Recorded date/time is required', 'danger'); return; }
    if (!period)     { toast('Period type is required', 'danger'); return; }
    if (mw === '' || mw == null) { toast('MW value is required', 'danger'); return; }

    const mwN   = Number(mw);
    const mvarN = Number(mvar) || 0;
    const mva   = calcMva(mwN, mvarN);
    const pf    = calcPf(mwN, mva);
    const tx    = Transformers.find(transformerId);
    const rated = ratedInput ? Number(ratedInput) : (tx ? Number(tx.mvaRating) : 0);
    const lpct  = calcLoadPct(mva, rated);

    const u = Auth.currentUser();
    const n = now();

    const rec = DB.insert('loadReadings', {
      transformerId,
      recordedAt:      recordedAt + (recordedAt.length === 16 ? ':00' : ''),
      periodType:      period,
      mw:              mwN,
      mvar:            mvarN,
      mva:             parseFloat(mva.toFixed(4)),
      powerFactor:     parseFloat(pf.toFixed(4)),
      hvVoltageKv:     _numOrNull('lr-hvkv'),
      lvVoltageKv:     _numOrNull('lr-lvkv'),
      hvCurrentA:      _numOrNull('lr-hva'),
      lvCurrentA:      _numOrNull('lr-lva'),
      loadPercent:     parseFloat(lpct.toFixed(3)),
      ambientTempC:    _numOrNull('lr-amb'),
      oilTempC:        _numOrNull('lr-oil'),
      windingTempC:    _numOrNull('lr-wdg'),
      recordedById:    u.id,
      notes:           document.getElementById('lr-notes')?.value?.trim() || null,
      createdAt:       n,
    });

    DB.audit(u.id, 'LoadReading', rec.id, 'CREATE', null, { transformerId, mwN, mvarN, mva, lpct });
    Modal.close();
    toast(`Reading recorded: ${mwN} MW · ${lpct.toFixed(1)}% load`, 'success');
    _transformerId = transformerId;
    _renderTransformerView();
  }

  function _numOrNull(elId) {
    const v = document.getElementById(elId)?.value;
    if (v === '' || v == null) return null;
    return parseFloat(v);
  }

  /* ── Delete Reading ──────────────────────────────────────────────────── */
  function deleteReading(readingId) {
    if (!Auth.can(['ADMIN', 'SERVICE_MANAGER'])) { toast('Insufficient permissions', 'danger'); return; }
    const r = DB.all('loadReadings').find(x => x.id === readingId);
    if (!r) return;
    Modal.confirmDanger('Delete Reading', 'Delete this reading? This cannot be undone.', () => {
      DB.audit(Auth.currentUser().id, 'LoadReading', readingId, 'DELETE', r, null);
      DB.delete('loadReadings', readingId);
      toast('Reading deleted', 'success');
      _renderTransformerView();
    });
  }

  /* ── Date filter helpers ─────────────────────────────────────────────── */
  function _setDateFrom(v) { _dateFrom = v; _renderTransformerView(); }
  function _setDateTo(v)   { _dateTo   = v; _renderTransformerView(); }
  function _clearDates()   { _dateFrom = ''; _dateTo = ''; _renderTransformerView(); }

  /* ── Export / Print ──────────────────────────────────────────────────── */
  function _exportReport(transformerId) {
    const tx  = Transformers.find(transformerId || _transformerId);
    if (!tx) return;
    const readings = allReadings(tx.id);
    const ana = peakAnalysis(readings);

    const w = window.open('', '_blank');
    // A blocked pop-up returned null and the next line threw, so the button
    // appeared to do nothing at all. Tell the user what happened.
    if (!w) { toast('Pop-up blocked — please allow pop-ups for this site and try again', 'warning'); return; }
    w.document.write(`<!DOCTYPE html><html><head><title>Load Profile — ${tx.tagNumber || tx.serialNumber || tx.id}</title>
    <style>
      body { font-family: Arial, sans-serif; font-size: 12px; margin: 2rem; color: #111; }
      h1   { font-size: 1.4rem; }
      h2   { font-size: 1rem; margin-top: 1.5rem; border-bottom: 1px solid #ccc; padding-bottom: .3rem; }
      table { border-collapse: collapse; width: 100%; margin-top: .75rem; }
      th, td { border: 1px solid #ddd; padding: 4px 8px; text-align: left; }
      th { background: #f3f4f6; }
      .kpi { display: inline-block; margin-right: 2rem; }
      .kpi span { font-size: 1.5rem; font-weight: 700; }
      @media print { button { display: none; } }
    </style></head><body>
    <h1>Load Profile Report — ${tx.tagNumber || tx.serialNumber || tx.id}</h1>
    <p>Rated: ${tx.mvaRating || '?'} MVA · ${tx.kvPrimary || '?'} kV &nbsp;|&nbsp; Readings: ${readings.length} &nbsp;|&nbsp; Generated: ${new Date().toLocaleString()}</p>
    <h2>Summary</h2>
    <div>
      <div class="kpi">Peak Load: <span>${ana.peak.toFixed(1)}%</span></div>
      <div class="kpi">Avg Load: <span>${ana.avg.toFixed(1)}%</span></div>
      <div class="kpi">Load Factor: <span>${(ana.loadFactor * 100).toFixed(1)}%</span></div>
      <div class="kpi">Times &gt;90%: <span>${ana.above90}</span></div>
    </div>
    <h2>Readings</h2>
    <table>
      <thead><tr><th>Recorded At</th><th>Period</th><th>MW</th><th>MVAR</th><th>MVA</th><th>PF</th><th>Load%</th><th>HV kV</th><th>HV A</th><th>Oil°C</th><th>Wdg°C</th></tr></thead>
      <tbody>${readings.map(r => `<tr>
        <td>${r.recordedAt || ''}</td>
        <td>${r.periodType || ''}</td>
        <td>${r.mw != null ? Number(r.mw).toFixed(2) : ''}</td>
        <td>${r.mvar != null ? Number(r.mvar).toFixed(2) : ''}</td>
        <td>${r.mva != null ? Number(r.mva).toFixed(2) : ''}</td>
        <td>${r.powerFactor != null ? Number(r.powerFactor).toFixed(3) : ''}</td>
        <td>${r.loadPercent != null ? Number(r.loadPercent).toFixed(1) + '%' : ''}</td>
        <td>${r.hvVoltageKv != null ? Number(r.hvVoltageKv).toFixed(2) : ''}</td>
        <td>${r.hvCurrentA != null ? Number(r.hvCurrentA).toFixed(0) : ''}</td>
        <td>${r.oilTempC != null ? Number(r.oilTempC).toFixed(1) : ''}</td>
        <td>${r.windingTempC != null ? Number(r.windingTempC).toFixed(1) : ''}</td>
      </tr>`).join('')}
      </tbody>
    </table>
    </body></html>`);
    w.onload = () => w.print();
    w.document.close();
  }

  /* ── Public API ──────────────────────────────────────────────────────── */
  return {
    render,
    openAddModal,
    createReading,
    deleteReading,
    _calcLive,
    _setDateFrom,
    _setDateTo,
    _clearDates,
    _exportReport,
  };
})();
