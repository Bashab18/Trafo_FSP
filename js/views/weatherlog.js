/**
 * views/weatherlog.js — Site Weather Conditions Log
 *
 * Tracks weather observations at project sites. Commissioning energisation
 * must not occur during rain, storm, or high-humidity conditions.
 *
 * Table: weatherLogs
 * Fields: id, logCode, projectId, recordedById, recordedAt, tempC, humidity,
 *         windSpeedKmh, windDirection, rainfall, visibility, conditions,
 *         suitableForWork, suitableForEnergization, notes, createdAt, updatedAt
 */

const ViewWeatherLog = (() => {

  const CONDITIONS = [
    'CLEAR', 'PARTLY_CLOUDY', 'OVERCAST', 'FOG',
    'DRIZZLE', 'RAIN', 'HEAVY_RAIN', 'THUNDERSTORM', 'HAZE',
  ];

  const WIND_DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

  const CONDITION_ICONS = {
    CLEAR:         '☀️',
    PARTLY_CLOUDY: '🌤️',
    OVERCAST:      '☁️',
    FOG:           '🌫️',
    HAZE:          '🌫️',
    DRIZZLE:       '🌦️',
    RAIN:          '🌧️',
    HEAVY_RAIN:    '🌧️',
    THUNDERSTORM:  '⛈️',
  };

  const CONDITION_LABEL = {
    CLEAR:         'Clear',
    PARTLY_CLOUDY: 'Partly Cloudy',
    OVERCAST:      'Overcast',
    FOG:           'Fog',
    HAZE:          'Haze',
    DRIZZLE:       'Drizzle',
    RAIN:          'Rain',
    HEAVY_RAIN:    'Heavy Rain',
    THUNDERSTORM:  'Thunderstorm',
  };

  /* ── Suitability derivation ──────────────────────────────────────────── */
  function deriveWork(conditions) {
    return !['HEAVY_RAIN', 'THUNDERSTORM'].includes(conditions);
  }

  const MIN_VISIBILITY_KM = 1;

  function deriveEnergization(conditions, windSpeedKmh, humidity, rainfall, visibility) {
    if (!['CLEAR', 'PARTLY_CLOUDY'].includes(conditions)) return false;
    if (parseFloat(rainfall)    >  0) return false;
    if (parseFloat(visibility)  <  MIN_VISIBILITY_KM) return false;
    if (parseFloat(windSpeedKmh) >= 40) return false;
    if (parseFloat(humidity)    >= 85) return false;
    return true;
  }

  /* ── Row colour class ────────────────────────────────────────────────── */
  function rowStyle(conditions) {
    if (['THUNDERSTORM', 'HEAVY_RAIN'].includes(conditions)) return 'background:rgba(239,68,68,.08)';
    if (conditions === 'RAIN')    return 'background:rgba(245,158,11,.07)';
    if (conditions === 'FOG')     return 'background:rgba(234,179,8,.07)';
    return '';
  }

  /* ── Badge helpers ───────────────────────────────────────────────────── */
  function suitBadge(ok) {
    return ok
      ? `<span class="badge badge-green">Suitable</span>`
      : `<span class="badge badge-red">Unsuitable</span>`;
  }

  function condBadge(cond) {
    const cls = ['THUNDERSTORM', 'HEAVY_RAIN'].includes(cond) ? 'badge-red'
              : ['RAIN', 'DRIZZLE'].includes(cond)            ? 'badge-yellow'
              : ['FOG', 'HAZE', 'OVERCAST'].includes(cond)    ? 'badge-gray'
              :                                                  'badge-green';
    return `<span class="badge ${cls}">${CONDITION_ICONS[cond] || ''} ${CONDITION_LABEL[cond] || cond}</span>`;
  }

  /* ── Data helpers ────────────────────────────────────────────────────── */
  function normCond(c) {
    if (CONDITIONS.includes(c)) return c;
    const s = String(c || '').toLowerCase();
    if (s.includes('thunder'))  return 'THUNDERSTORM';
    if (s.includes('heavy'))    return 'HEAVY_RAIN';
    if (s.includes('drizzle'))  return 'DRIZZLE';
    if (s.includes('rain'))     return 'RAIN';
    if (s.includes('fog'))      return 'FOG';
    if (s.includes('haze'))     return 'HAZE';
    if (s.includes('partly'))   return 'PARTLY_CLOUDY';
    if (s.includes('overcast') || s.includes('cloud')) return 'OVERCAST';
    if (s.includes('sunny') || s.includes('clear'))    return 'CLEAR';
    return c;
  }

  function normLog(l) {
    const conditions = normCond(l.conditions);
    return {
      ...l,
      conditions,
      suitableForWork:         l.suitableForWork ?? deriveWork(conditions),
      suitableForEnergization: l.suitableForEnergization ?? deriveEnergization(conditions, l.windSpeedKmh, l.humidity, l.rainfall, l.visibility),
    };
  }

  function byProject(pid)     { return DB.filter('weatherLogs', l => l.projectId === pid).map(normLog).sort((a, b) => (b.recordedAt || '').localeCompare(a.recordedAt || '')); }

  function nextLogCode() {
    const max = DB.all('weatherLogs').reduce((m, l) => Math.max(m, parseInt(String(l.logCode || '').replace(/\D/g, ''), 10) || 0), 0);
    return `WTH-${String(max + 1).padStart(3, '0')}`;
  }

  /* ── Render entry point ──────────────────────────────────────────────── */
  function render(projectId) {
    if (projectId) { renderForProject(projectId); return; }
    renderPicker();
  }

  /* ── Picker: all projects + latest weather ───────────────────────────── */
  function renderPicker() {
    setBreadcrumb([
      { label: 'Projects', href: '/projects' },
      { label: 'Weather Log' },
    ]);

    const projects = Projects.all();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Site Weather Log</div>
          <div class="page-sub">Weather observations across all project sites — energisation readiness tracking</div>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>Project</th><th>Site</th><th>Latest Conditions</th>
            <th>Temp (°C)</th><th>Humidity (%)</th>
            <th>Work</th><th>Energisation</th>
            <th style="text-align:center">Readings</th><th>Actions</th>
          </tr></thead>
          <tbody>
            ${projects.length === 0
              ? `<tr><td colspan="9"><div class="empty-state"><p>No projects found</p></div></td></tr>`
              : projects.map(p => {
                  const logs   = byProject(p.id);
                  const latest = logs[0] || null;
                  return `<tr>
                    <td class="font-medium" style="cursor:pointer;color:var(--color-primary)"
                        data-csp-onclick="ViewWeatherLog.render('${p.id}')">${p.projectCode}</td>
                    <td class="text-sm">${p.substationName || p.title || '—'}</td>
                    <td>
                      ${latest
                        ? condBadge(latest.conditions)
                        : `<span style="color:var(--color-text-muted)">No data</span>`}
                    </td>
                    <td>${latest ? `${latest.tempC} °C` : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                    <td>${latest ? `${latest.humidity}%` : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                    <td>${latest ? suitBadge(latest.suitableForWork) : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                    <td>${latest ? suitBadge(latest.suitableForEnergization) : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                    <td style="text-align:center">
                      ${logs.length > 0
                        ? `<span class="font-medium">${logs.length}</span>`
                        : `<span style="color:var(--color-text-muted)">0</span>`}
                    </td>
                    <td>
                      <div class="table-action-cell">
                        <button class="btn btn-secondary btn-sm" data-csp-onclick="ViewWeatherLog.render('${p.id}')">${iconEye()} View</button>
                        <button class="btn btn-primary btn-sm"   data-csp-onclick="ViewWeatherLog.openAddModal('${p.id}')">${iconPlus()} Log</button>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  /* ── Weather log for a single project ───────────────────────────────── */
  function renderForProject(projectId) {
    const p = Projects.find(projectId);
    if (!p) { toast('Project not found', 'danger'); Router.navigate('/projects'); return; }

    const logs    = byProject(projectId);
    const latest  = logs[0] || null;
    const isAdmin = Auth.can(['ADMIN']);

    setBreadcrumb([
      { label: 'Projects', href: '/projects' },
      { label: p.projectCode, href: `/projects/${p.id}` },
      { label: 'Weather Log' },
    ]);

    // Monthly stats (current month from logs)
    const monthlyStats = calcMonthlyStats(logs);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Weather Log — ${p.projectCode}</div>
          <div class="page-sub">${p.substationName || p.title || ''} · Site weather observations &amp; commissioning readiness</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" data-csp-onclick="ViewWeatherLog.openAddModal('${p.id}')">${iconPlus()} Log Reading</button>
        </div>
      </div>

      <!-- Commission readiness banner -->
      ${latest ? commissionBanner(latest) : ''}

      <!-- KPI row -->
      <div class="stats-row" style="margin-bottom:1.25rem">
        <div class="stat-card">
          <div class="stat-value">${latest ? `${latest.tempC} °C` : '—'}</div>
          <div class="stat-label">Latest Temp</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${latest ? `${latest.humidity}%` : '—'}</div>
          <div class="stat-label">Latest Humidity</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${latest ? `${latest.windSpeedKmh} km/h` : '—'}</div>
          <div class="stat-label">Wind Speed</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${logs.length}</div>
          <div class="stat-label">Total Readings</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${latest ? fmtDateTime(latest.recordedAt) : '—'}</div>
          <div class="stat-label">Last Reading</div>
        </div>
      </div>

      <!-- Monthly statistics card -->
      <div class="card mb-4">
        <div class="card-header"><h3>Monthly Statistics (Last 30 Days)</h3></div>
        <div class="card-body">
          <div class="info-grid">
            <div class="info-item"><div class="info-label">Avg Temperature</div><div class="info-value">${monthlyStats.avgTemp !== null ? `${monthlyStats.avgTemp} °C` : '—'}</div></div>
            <div class="info-item"><div class="info-label">Avg Humidity</div><div class="info-value">${monthlyStats.avgHumidity !== null ? `${monthlyStats.avgHumidity}%` : '—'}</div></div>
            <div class="info-item"><div class="info-label">Rain Days</div><div class="info-value">${monthlyStats.rainDays}</div></div>
            <div class="info-item"><div class="info-label">Unsuitable Days (Energisation)</div><div class="info-value" style="color:${monthlyStats.unsuitableDays > 0 ? 'var(--color-danger)' : 'inherit'}">${monthlyStats.unsuitableDays}</div></div>
            <div class="info-item"><div class="info-label">Total Rainfall</div><div class="info-value">${monthlyStats.totalRainfall} mm</div></div>
            <div class="info-item"><div class="info-label">Readings This Period</div><div class="info-value">${monthlyStats.count}</div></div>
          </div>
        </div>
      </div>

      <!-- Condition badge timeline + temperature sparkline -->
      ${logs.length >= 2 ? `
      <div class="card mb-4">
        <div class="card-header"><h3>7-Day Temperature Trend</h3></div>
        <div class="card-body">
          ${buildTempSparkline(logs)}
        </div>
      </div>

      <div class="card mb-4">
        <div class="card-header"><h3>Recent Condition Timeline</h3></div>
        <div class="card-body">
          ${buildConditionTimeline(logs.slice(0, 14))}
        </div>
      </div>
      ` : ''}

      <!-- Full log table -->
      <div class="card">
        <div class="card-header"><h3>Log Entries (${logs.length})</h3></div>
        ${logs.length === 0
          ? `<div class="card-body"><div class="empty-state"><p>No weather readings yet for this site</p><button class="btn btn-primary mt-3" data-csp-onclick="ViewWeatherLog.openAddModal('${p.id}')">${iconPlus()} Log First Reading</button></div></div>`
          : `<div class="table-wrap"><table>
               <thead><tr>
                 <th>Code</th><th>Date / Time</th><th>Conditions</th>
                 <th>Temp (°C)</th><th>Humidity (%)</th><th>Wind (km/h)</th>
                 <th>Dir</th><th>Rainfall (mm)</th><th>Visibility (km)</th>
                 <th>Work</th><th>Energisation</th><th>Recorded By</th>
                 ${isAdmin ? '<th></th>' : ''}
               </tr></thead>
               <tbody>
                 ${logs.map(l => {
                   const recorder = l.recordedById ? Users.find(l.recordedById) : null;
                   return `<tr style="${rowStyle(l.conditions)}">
                     <td class="font-mono text-sm font-medium">${l.logCode}</td>
                     <td class="text-sm">${fmtDateTime(l.recordedAt)}</td>
                     <td>${condBadge(l.conditions)}</td>
                     <td class="font-medium">${l.tempC} °C</td>
                     <td>${l.humidity}%</td>
                     <td>${l.windSpeedKmh}</td>
                     <td class="text-sm">${l.windDirection || '—'}</td>
                     <td>${l.rainfall != null ? l.rainfall : '<span style="color:var(--color-text-muted)">0</span>'}</td>
                     <td>${l.visibility != null ? l.visibility : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                     <td>${suitBadge(l.suitableForWork)}</td>
                     <td>${suitBadge(l.suitableForEnergization)}</td>
                     <td class="text-sm">${recorder ? recorder.fullName : '—'}</td>
                     ${isAdmin ? `<td><button class="btn btn-danger btn-sm" data-csp-onclick="ViewWeatherLog.deleteLog('${l.id}','${p.id}')">${iconTrash()}</button></td>` : ''}
                   </tr>`;
                 }).join('')}
               </tbody>
             </table></div>`}
      </div>
    `);
  }

  /* ── Commission readiness banner ─────────────────────────────────────── */
  function commissionBanner(log) {
    if (log.suitableForEnergization) {
      return `<div style="margin-bottom:1.25rem;padding:.85rem 1.1rem;border-radius:8px;
                           background:rgba(34,197,94,.12);border:1.5px solid rgba(34,197,94,.4);
                           color:var(--color-success);font-weight:600;font-size:.95rem;display:flex;align-items:center;gap:.6rem">
        ✓ Site conditions suitable for commissioning
        <span style="font-weight:400;font-size:.82rem;margin-left:auto;color:var(--color-text-muted)">
          Last reading: ${fmtDateTime(log.recordedAt)}
        </span>
      </div>`;
    }
    return `<div style="margin-bottom:1.25rem;padding:.85rem 1.1rem;border-radius:8px;
                         background:rgba(239,68,68,.1);border:1.5px solid rgba(239,68,68,.4);
                         color:var(--color-danger);font-weight:600;font-size:.95rem;display:flex;align-items:center;gap:.6rem">
      ✗ Do not energise — weather conditions hazardous
      <span style="font-weight:400;font-size:.82rem;margin-left:auto;color:var(--color-text-muted)">
        ${CONDITION_ICONS[log.conditions] || ''} ${CONDITION_LABEL[log.conditions] || log.conditions} ·
        Humidity ${log.humidity}% · Wind ${log.windSpeedKmh} km/h ·
        Last reading: ${fmtDateTime(log.recordedAt)}
      </span>
    </div>`;
  }

  /* ── Monthly stats (last 30 days) ────────────────────────────────────── */
  function calcMonthlyStats(logs) {
    const cutoff = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
    const recent = logs.filter(l => l.recordedAt >= cutoff);

    if (recent.length === 0) {
      return { avgTemp: null, avgHumidity: null, rainDays: 0, unsuitableDays: 0, totalRainfall: 0, count: 0 };
    }

    const temps = recent.map(l => parseFloat(l.tempC)).filter(v => !isNaN(v));
    const hums  = recent.map(l => parseFloat(l.humidity)).filter(v => !isNaN(v));

    // Count distinct days
    const rainDaySet  = new Set();
    const unsuitSet   = new Set();
    let totalRainfall = 0;

    for (const l of recent) {
      const day = l.recordedAt.slice(0, 10);
      if (['RAIN', 'HEAVY_RAIN', 'THUNDERSTORM', 'DRIZZLE'].includes(l.conditions)) rainDaySet.add(day);
      if (!l.suitableForEnergization) unsuitSet.add(day);
      totalRainfall += parseFloat(l.rainfall) || 0;
    }

    return {
      avgTemp:      temps.length ? (temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(1) : null,
      avgHumidity:  hums.length  ? (hums.reduce((a, b) => a + b, 0)  / hums.length).toFixed(0)  : null,
      rainDays:     rainDaySet.size,
      unsuitableDays: unsuitSet.size,
      totalRainfall: totalRainfall.toFixed(1),
      count:        recent.length,
    };
  }

  /* ── 7-day temperature sparkline SVG ─────────────────────────────────── */
  function buildTempSparkline(logs) {
    const cutoff = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
    const data   = logs.filter(l => l.recordedAt >= cutoff).reverse(); // oldest first

    if (data.length < 2) {
      return `<div style="color:var(--color-text-muted);font-size:.88rem;text-align:center;padding:1rem">
        Not enough data — fewer than 2 readings in the last 7 days
      </div>`;
    }

    const W = 520, H = 80;
    const padL = 36, padR = 12, padT = 8, padB = 20;
    const chartW = W - padL - padR;
    const chartH = H - padT - padB;

    const vals   = data.map(l => parseFloat(l.tempC));
    const minVal = Math.floor(Math.min(...vals) - 2);
    const maxVal = Math.ceil(Math.max(...vals)  + 2);

    const xPt = i => padL + (i / (data.length - 1)) * chartW;
    const yPt = v => padT + chartH - ((v - minVal) / (maxVal - minVal)) * chartH;

    const points = data.map((l, i) => `${xPt(i).toFixed(1)},${yPt(parseFloat(l.tempC)).toFixed(1)}`).join(' ');

    const dots = data.map((l, i) => {
      const cx = xPt(i).toFixed(1);
      const cy = yPt(parseFloat(l.tempC)).toFixed(1);
      return `<circle cx="${cx}" cy="${cy}" r="3.5" fill="#3b82f6" stroke="#fff" stroke-width="1.5">
        <title>${fmtDateTime(l.recordedAt)}: ${l.tempC} °C — ${CONDITION_LABEL[l.conditions]}</title>
      </circle>`;
    }).join('');

    const yLabels = [minVal, Math.round((minVal + maxVal) / 2), maxVal];

    return `<div style="overflow-x:auto">
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="font-family:inherit;display:block">
        <rect x="${padL}" y="${padT}" width="${chartW}" height="${chartH}" fill="rgba(59,130,246,.04)" rx="2"/>
        ${yLabels.map(v => {
          const y = yPt(v).toFixed(1);
          return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}"
                        stroke="var(--color-border-light)" stroke-width="1"/>
                  <text x="${padL - 3}" y="${y}" text-anchor="end" font-size="8"
                        fill="var(--color-text-muted)" dominant-baseline="middle">${v}°</text>`;
        }).join('')}
        ${data.map((l, i) => {
          if (data.length > 8 && i % 2 !== 0 && i !== data.length - 1) return '';
          const lbl = new Date(l.recordedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
          return `<text x="${xPt(i).toFixed(1)}" y="${H - 4}" text-anchor="middle"
                        font-size="7.5" fill="var(--color-text-muted)">${lbl}</text>`;
        }).join('')}
        <polyline points="${points}" fill="none" stroke="#3b82f6" stroke-width="2"
                  stroke-linejoin="round" stroke-linecap="round"/>
        ${dots}
        <text x="9" y="${(H / 2).toFixed(1)}" text-anchor="middle" font-size="8"
              fill="var(--color-text-muted)" transform="rotate(-90,9,${(H / 2).toFixed(1)})">°C</text>
      </svg>
    </div>`;
  }

  /* ── Condition badge timeline ─────────────────────────────────────────── */
  function buildConditionTimeline(logs) {
    if (logs.length === 0) return `<p style="color:var(--color-text-muted);font-size:.88rem">No recent readings</p>`;
    return `<div style="display:flex;flex-wrap:wrap;gap:.45rem;align-items:center">
      ${logs.map(l => `
        <div title="${fmtDateTime(l.recordedAt)}\n${CONDITION_LABEL[l.conditions]}\nTemp: ${l.tempC}°C · Humidity: ${l.humidity}%"
             style="display:flex;flex-direction:column;align-items:center;gap:.15rem;cursor:default">
          <span style="font-size:1.2rem">${CONDITION_ICONS[l.conditions] || '?'}</span>
          <span style="font-size:.68rem;color:var(--color-text-muted)">
            ${new Date(l.recordedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
          </span>
          <span style="width:8px;height:8px;border-radius:50%;background:${l.suitableForEnergization ? 'var(--color-success)' : 'var(--color-danger)'}"
                title="${l.suitableForEnergization ? 'Energisation OK' : 'Energisation blocked'}"></span>
        </div>
      `).join('')}
      <div style="font-size:.75rem;color:var(--color-text-muted);margin-left:.5rem">
        <span style="display:inline-flex;align-items:center;gap:.3rem">
          <span style="width:8px;height:8px;border-radius:50%;background:var(--color-success);display:inline-block"></span> Energisation OK
        </span>
        &nbsp;
        <span style="display:inline-flex;align-items:center;gap:.3rem">
          <span style="width:8px;height:8px;border-radius:50%;background:var(--color-danger);display:inline-block"></span> Blocked
        </span>
      </div>
    </div>`;
  }

  /* ── Add log entry modal ─────────────────────────────────────────────── */
  function openAddModal(projectId) {
    const p = Projects.find(projectId);
    if (!p) { toast('Project not found', 'danger'); return; }

    const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
                       .toISOString().slice(0, 16);

    Modal.open('Log Weather Reading', `
      <form id="weather-add-form">
        <div class="form-row">
          <div class="form-group">
            <label for="weatherlog-conditions-1">Conditions *</label>
            <select name="conditions" required id="weatherlog-conditions-1">
              ${CONDITIONS.map(c => `<option value="${c}">${CONDITION_ICONS[c]} ${CONDITION_LABEL[c]}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="weatherlog-recordedAt-2">Recorded At *</label>
            <input name="recordedAt" type="datetime-local" required value="${nowLocal}" id="weatherlog-recordedAt-2">
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="weatherlog-tempC-3">Temperature (°C) *</label>
            <input name="tempC" type="number" step="0.1" required placeholder="e.g. 32.5" id="weatherlog-tempC-3">
          </div>
          <div class="form-group">
            <label for="weatherlog-humidity-4">Humidity (%) *</label>
            <input name="humidity" type="number" step="1" min="0" max="100" required placeholder="e.g. 75" id="weatherlog-humidity-4">
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="weatherlog-windSpeedKmh-5">Wind Speed (km/h) *</label>
            <input name="windSpeedKmh" type="number" step="1" min="0" required placeholder="e.g. 15" id="weatherlog-windSpeedKmh-5">
          </div>
          <div class="form-group">
            <label for="weatherlog-windDirection-6">Wind Direction</label>
            <select name="windDirection" id="weatherlog-windDirection-6">
              <option value="">— Unknown —</option>
              ${WIND_DIRECTIONS.map(d => `<option value="${d}">${d}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="weatherlog-rainfall-7">Rainfall (mm)</label>
            <input name="rainfall" type="number" step="0.1" min="0" placeholder="e.g. 0" id="weatherlog-rainfall-7">
          </div>
          <div class="form-group">
            <label for="weatherlog-visibility-8">Visibility (km)</label>
            <input name="visibility" type="number" step="0.1" min="0" placeholder="e.g. 10" id="weatherlog-visibility-8">
          </div>
        </div>

        <div class="form-group">
          <label for="weatherlog-notes-9">Notes</label>
          <textarea name="notes" placeholder="Observations, remarks, site-specific conditions…" id="weatherlog-notes-9"></textarea>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Reading</button>
        </div>
      </form>
    `);

    document.getElementById('weather-add-form').addEventListener('submit', e => {
      e.preventDefault();
      createLog(projectId, new FormData(e.target));
    });
  }

  /* ── Create log entry ────────────────────────────────────────────────── */
  function createLog(projectId, fd) {
    const u          = Auth.currentUser();
    const conditions = fd.get('conditions');
    const windSpeed  = parseFloat(fd.get('windSpeedKmh')) || 0;
    const humidity   = parseFloat(fd.get('humidity'))     || 0;
    const rainfall   = fd.get('rainfall')   ? parseFloat(fd.get('rainfall'))   : 0;
    const visibility = fd.get('visibility') ? parseFloat(fd.get('visibility')) : null;

    const rec = DB.insert('weatherLogs', {
      logCode:                nextLogCode(),
      projectId,
      recordedById:           u.id,
      recordedAt:             fd.get('recordedAt') ? new Date(fd.get('recordedAt')).toISOString() : now(),
      tempC:                  parseFloat(fd.get('tempC')),
      humidity,
      windSpeedKmh:           windSpeed,
      windDirection:          fd.get('windDirection') || null,
      rainfall,
      visibility,
      conditions,
      suitableForWork:        deriveWork(conditions),
      suitableForEnergization: deriveEnergization(conditions, windSpeed, humidity, rainfall, visibility),
      notes:                  fd.get('notes') || null,
    });

    DB.audit(u.id, 'WeatherLog', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast('Weather reading logged ✓', 'success');
    renderForProject(projectId);
  }

  /* ── Delete log entry ────────────────────────────────────────────────── */
  function deleteLog(logId, projectId) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete weather log entries', 'danger'); return; }
    const l = DB.find('weatherLogs', logId);
    if (!l) { toast('Log entry not found', 'danger'); return; }

    Modal.confirmDanger('Delete Weather Log', `Delete weather reading ${l.logCode} from ${fmtDate(l.recordedAt)}? This cannot be undone.`, () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'WeatherLog', logId, 'DELETE', l, null);
      DB.delete('weatherLogs', logId);
      toast('Entry deleted', 'success');
      renderForProject(projectId || l.projectId);
    });
  }

  return {
    render,
    openAddModal,
    createLog,
    deleteLog,
  };
})();
