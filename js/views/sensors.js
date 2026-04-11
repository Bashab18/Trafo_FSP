/**
 * sensors.js — Simulated live sensor dashboard
 * Shows temperature, moisture, oil level, DGA gas readings per transformer.
 * Simulates real-time updates with setInterval.
 */

const ViewSensors = (() => {
  let _interval = null;
  let _transformerId = null;

  const SENSOR_DEFS = [
    { type: 'TEMPERATURE',   label: 'Oil Temperature',   unit: '°C',  min: 40,  max: 110, warn: 80,  crit: 95,  icon: '🌡️' },
    { type: 'MOISTURE_PPM',  label: 'Moisture (PPM)',    unit: 'ppm', min: 0,   max: 50,  warn: 20,  crit: 35,  icon: '💧' },
    { type: 'DEW_POINT',     label: 'Dew Point',         unit: '°C',  min: -20, max: 10,  warn: -5,  crit: 0,   icon: '❄️' },
    { type: 'OIL_LEVEL',     label: 'Oil Level',         unit: '%',   min: 60,  max: 100, warn: 70,  crit: 65,  icon: '🛢️' },
    { type: 'LOAD_CURRENT',  label: 'Load Current',      unit: 'A',   min: 0,   max: 1200,warn: 900, crit: 1100,icon: '⚡' },
    { type: 'VIBRATION',     label: 'Vibration',         unit: 'mm/s',min: 0,   max: 5,   warn: 2.5, crit: 4,   icon: '📳' },
  ];

  /* ── Generate a simulated reading ────────────────────────────────── */
  function simulate(def, prevVal) {
    // Random walk from previous value
    const range = def.max - def.min;
    const step  = range * 0.05 * (Math.random() - 0.5);
    let val = prevVal !== undefined ? prevVal + step : def.min + range * 0.4;
    val = Math.max(def.min, Math.min(def.max, val));
    return parseFloat(val.toFixed(1));
  }

  /* ── Store a simulated reading ───────────────────────────────────── */
  function pushReading(transformerId, sensorType, value, unit) {
    const readings = DB.all('sensorReadings');
    // Keep last 50 per sensor per transformer
    const key = `${transformerId}_${sensorType}`;
    const existing = readings.filter(r => r.transformerId === transformerId && r.sensorType === sensorType);
    if (existing.length >= 50) {
      const oldest = existing.sort((a,b) => a.recordedAt.localeCompare(b.recordedAt))[0];
      DB.delete('sensorReadings', oldest.id);
    }
    return DB.insert('sensorReadings', { transformerId, sensorType, value, unit, quality: 192, recordedAt: new Date().toISOString() });
  }

  /* ── Get latest reading for a sensor ─────────────────────────────── */
  function latestReading(transformerId, sensorType) {
    return DB.filter('sensorReadings', r => r.transformerId === transformerId && r.sensorType === sensorType)
      .sort((a,b) => b.recordedAt.localeCompare(a.recordedAt))[0] || null;
  }

  /* ── Get history for sparkline ───────────────────────────────────── */
  function history(transformerId, sensorType, n = 20) {
    return DB.filter('sensorReadings', r => r.transformerId === transformerId && r.sensorType === sensorType)
      .sort((a,b) => a.recordedAt.localeCompare(b.recordedAt))
      .slice(-n)
      .map(r => r.value);
  }

  /* ── SVG sparkline ───────────────────────────────────────────────── */
  function sparkline(values, color = '#3b82f6', w = 80, h = 28) {
    if (values.length < 2) return '';
    const min = Math.min(...values), max = Math.max(...values);
    const range = max - min || 1;
    const pts = values.map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - ((v - min) / range) * h;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <polyline fill="none" stroke="${color}" stroke-width="1.5" points="${pts}"/>
    </svg>`;
  }

  /* ── Render sensor cards ─────────────────────────────────────────── */
  function renderCards(transformerId) {
    const cards = SENSOR_DEFS.map(def => {
      const r     = latestReading(transformerId, def.type);
      const val   = r?.value;
      const hist  = history(transformerId, def.type);
      const alarm = val !== undefined && val >= def.crit;
      const warn  = val !== undefined && val >= def.warn && !alarm;
      const color = alarm ? '#ef4444' : warn ? '#f59e0b' : '#3b82f6';
      const cls   = alarm ? 'sensor-card alarm' : warn ? 'sensor-card warn' : 'sensor-card';

      return `
        <div class="${cls}">
          <div class="sensor-header">
            <span class="sensor-icon">${def.icon}</span>
            <span class="sensor-label">${def.label}</span>
          </div>
          <div class="sensor-value-row">
            <div class="sensor-value ${alarm?'alarm-text':warn?'warn-text':''}">
              ${val !== undefined ? val : '—'}
              <span class="sensor-unit">${def.unit}</span>
            </div>
            <div class="sensor-spark">${sparkline(hist, color)}</div>
          </div>
          ${alarm ? `<div class="sensor-badge alarm-badge">🔴 CRITICAL — exceeds ${def.crit} ${def.unit}</div>` :
            warn  ? `<div class="sensor-badge warn-badge">🟡 WARNING — above ${def.warn} ${def.unit}</div>` : ''}
          <div class="sensor-meta">
            Threshold: warn ≥ ${def.warn}, crit ≥ ${def.crit} ${def.unit}
            ${r ? ` · Updated ${new Date(r.recordedAt).toLocaleTimeString('en-IN')}` : ''}
          </div>
        </div>`;
    }).join('');

    const container = document.getElementById('sensor-grid');
    if (container) container.innerHTML = cards;
  }

  /* ── Simulate one tick ───────────────────────────────────────────── */
  function tick(transformerId) {
    SENSOR_DEFS.forEach(def => {
      const prev = latestReading(transformerId, def.type)?.value;
      const val  = simulate(def, prev);
      pushReading(transformerId, def.type, val, def.unit);
    });
    renderCards(transformerId);
  }

  /* ── Main render ─────────────────────────────────────────────────── */
  function render(transformerId) {
    _transformerId = transformerId;
    if (_interval) { clearInterval(_interval); _interval = null; }

    const transformers = Transformers.all();
    const t = transformerId ? Transformers.find(transformerId) : transformers[0];
    if (!t && transformers.length === 0) {
      renderMain(`<div class="empty-state"><p>No transformers found.</p></div>`);
      return;
    }
    const tid = t?.id ?? transformers[0]?.id;

    setBreadcrumb([{ label: 'Sensors' }]);

    const tOptions = transformers.map(tr =>
      `<option value="${tr.id}" ${tr.id === tid ? 'selected' : ''}>${tr.tagNumber} — ${tr.serialNumber}</option>`
    ).join('');

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Live Sensor Dashboard</h2>
          <p class="page-sub">Simulated readings refresh every 5 seconds</p>
        </div>
        <div style="display:flex; gap:.5rem; align-items:center">
          <select class="form-control" style="width:auto" onchange="ViewSensors.switchTransformer(this.value)">
            ${tOptions}
          </select>
          <div id="live-indicator" class="live-dot">● LIVE</div>
        </div>
      </div>
      <div id="sensor-grid" class="sensor-grid"></div>
    `);

    // Initial tick + start interval
    tick(tid);
    _interval = setInterval(() => tick(tid), 5000);
  }

  function switchTransformer(tid) {
    if (_interval) { clearInterval(_interval); _interval = null; }
    render(tid);
  }

  // Clean up interval on route change
  function destroy() {
    if (_interval) { clearInterval(_interval); _interval = null; }
  }

  return { render, switchTransformer, destroy };
})();
