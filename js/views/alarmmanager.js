/**
 * views/alarmmanager.js — Alarm & Alert Manager
 *
 * Configure alarm thresholds per transformer and view/acknowledge alarm events.
 *
 * Tables:
 *   alarmConfigs  — threshold configuration per transformer / alarm type
 *   alarmEvents   — triggered alarm events
 *
 * alarmEvents fields:
 *   id, transformerId, alarmType, severity, value, threshold, unit, message,
 *   status (ACTIVE|ACKNOWLEDGED|RESOLVED), raisedAt, acknowledgedById,
 *   acknowledgedAt, resolvedAt, notes
 *
 * alarmConfigs fields:
 *   id, transformerId, alarmType, threshold, unit, isEnabled, notifyRoles[]
 *
 * Alarm types:
 *   DGA_HIGH | TEMP_HIGH | TEMP_CRITICAL | MOISTURE_HIGH | VIBRATION_HIGH |
 *   OIL_LEVEL_LOW | OLTC_FAULT | PROTECTION_TRIP | SENSOR_FAULT
 *
 * Severity:
 *   INFO | WARNING | CRITICAL
 *
 * Public API:
 *   render(transformerId?)           — fleet overview or per-transformer tabs
 *   switchTab(tab, transformerId)    — swap active tab without full re-render
 *   acknowledge(eventId)             — mark ACTIVE → ACKNOWLEDGED
 *   resolve(eventId)                 — mark ACKNOWLEDGED → RESOLVED
 *   openConfigModal(transformerId, configId?)  — add or edit a config
 *   deleteConfig(configId)           — ADMIN only
 *   toggleConfig(configId)           — flip isEnabled
 *   seedDemoAlarms()                 — insert demo alarm events (idempotent)
 */

const ViewAlarmManager = (() => {

  /* ── Alarm type metadata ─────────────────────────────────────────────── */
  const ALARM_META = {
    DGA_HIGH:        { label: 'DGA High',          unit: 'ppm',  icon: '&#x1F9EA;', defaultThreshold: 720,   severity: 'WARNING'  },
    TEMP_HIGH:       { label: 'Temperature High',  unit: '°C',   icon: '&#x1F321;', defaultThreshold: 85,    severity: 'WARNING'  },
    TEMP_CRITICAL:   { label: 'Temperature Critical','unit': '°C', icon: '&#x1F321;', defaultThreshold: 105,   severity: 'CRITICAL' },
    MOISTURE_HIGH:   { label: 'Moisture High',     unit: 'ppm',  icon: '&#x1F4A7;', defaultThreshold: 30,    severity: 'WARNING'  },
    VIBRATION_HIGH:  { label: 'Vibration High',    unit: 'mm/s', icon: '&#x1F4F3;', defaultThreshold: 4,     severity: 'WARNING'  },
    OIL_LEVEL_LOW:   { label: 'Oil Level Low',     unit: '%',    icon: '&#x1F6E2;', defaultThreshold: 65,    severity: 'WARNING'  },
    OLTC_FAULT:      { label: 'OLTC Fault',        unit: '',     icon: '&#x26A0;',  defaultThreshold: 1,     severity: 'CRITICAL' },
    PROTECTION_TRIP: { label: 'Protection Trip',   unit: '',     icon: '&#x26A1;',  defaultThreshold: 1,     severity: 'CRITICAL' },
    SENSOR_FAULT:    { label: 'Sensor Fault',      unit: '',     icon: '&#x1F527;', defaultThreshold: 1,     severity: 'INFO'     },
  };

  const ALARM_TYPES = Object.keys(ALARM_META);

  /* ── Severity styling ────────────────────────────────────────────────── */
  const SEV_BORDER = { INFO: '#3b82f6', WARNING: '#f59e0b', CRITICAL: '#ef4444' };
  const SEV_BADGE  = { INFO: 'badge-info', WARNING: 'badge-warning', CRITICAL: 'badge-danger' };
  const SEV_BG     = { INFO: 'rgba(59,130,246,.07)', WARNING: 'rgba(245,158,11,.07)', CRITICAL: 'rgba(239,68,68,.07)' };

  /* ── Status badge text ───────────────────────────────────────────────── */
  const STATUS_BADGE = {
    ACTIVE:       '<span class="badge badge-danger">ACTIVE</span>',
    ACKNOWLEDGED: '<span class="badge badge-warning">ACKNOWLEDGED</span>',
    RESOLVED:     '<span class="badge badge-success">RESOLVED</span>',
  };

  /* ── Tab state ───────────────────────────────────────────────────────── */
  let _currentTab  = 'active';
  let _historyPage = 1;
  const PAGE_SIZE  = 25;

  /* ── Data helpers ────────────────────────────────────────────────────── */
  function _eventsFor(tid) {
    const all = DB.all('alarmEvents');
    return (tid ? all.filter(e => e.transformerId === tid) : all)
      .sort((a, b) => (b.triggeredAt || b.createdAt || '').localeCompare(a.triggeredAt || a.createdAt || ''));
  }

  function _activeFor(tid) {
    return _eventsFor(tid).filter(e => e.status === 'ACTIVE');
  }

  function _configsFor(tid) {
    return DB.all('alarmConfigs').filter(c => c.transformerId === tid)
      .sort((a, b) => String(a.alarmType || '').localeCompare(String(b.alarmType || '')));
  }

  /* ── Seed demo alarms (idempotent — only inserts if none exist) ────── */
  function seedDemoAlarms() {
    const existing = DB.all('alarmEvents');
    if (existing.length > 0) return; // already seeded

    const transformers = Transformers.all();
    if (transformers.length === 0) return;

    const ts = now;
    const seeds = [
      {
        alarmType: 'DGA_HIGH',
        severity:  'WARNING',
        value:     843,
        threshold: 720,
        unit:      'ppm',
        message:   'Total dissolved gas concentration exceeded warning threshold.',
        status:    'ACTIVE',
      },
      {
        alarmType: 'TEMP_CRITICAL',
        severity:  'CRITICAL',
        value:     108.4,
        threshold: 105,
        unit:      '°C',
        message:   'Winding temperature exceeded critical limit. Immediate inspection required.',
        status:    'ACTIVE',
      },
      {
        alarmType: 'MOISTURE_HIGH',
        severity:  'WARNING',
        value:     34.2,
        threshold: 30,
        unit:      'ppm',
        message:   'Oil moisture content above threshold. Schedule oil treatment.',
        status:    'ACKNOWLEDGED',
        acknowledgedAt: new Date(Date.now() - 3600000).toISOString(),
        notes:     'Noted by maintenance team. Oil filtration scheduled.',
      },
      {
        alarmType: 'PROTECTION_TRIP',
        severity:  'CRITICAL',
        value:     1,
        threshold: 1,
        unit:      '',
        message:   'Buchholz relay tripped. Gas accumulation detected in conservator.',
        status:    'RESOLVED',
        acknowledgedAt: new Date(Date.now() - 86400000 * 2).toISOString(),
        resolvedAt:     new Date(Date.now() - 86400000).toISOString(),
        notes:     'Relay reset after inspection. False trip due to oil topping up.',
      },
    ];

    seeds.forEach((seed, i) => {
      const t = transformers[i % transformers.length];
      const raisedAt = new Date(Date.now() - (seeds.length - i) * 3600000 * 4).toISOString();
      DB.insert('alarmEvents', {
        transformerId:    t.id,
        alarmType:        seed.alarmType,
        severity:         seed.severity,
        value:            seed.value,
        threshold:        seed.threshold,
        unit:             seed.unit,
        message:          seed.message,
        status:           seed.status,
        raisedAt,
        acknowledgedById: null,
        acknowledgedAt:   seed.acknowledgedAt || null,
        resolvedAt:       seed.resolvedAt     || null,
        notes:            seed.notes          || null,
      });
    });
  }

  /* ── Inject bell-pulse CSS (once) ───────────────────────────────────── */
  function _injectBellCss() {
    if (document.getElementById('alarm-bell-css')) return;
    const style = document.createElement('style');
    style.id = 'alarm-bell-css';
    style.textContent = `
      @keyframes bell-pulse {
        0%   { transform: rotate(0deg);   opacity: 1;    }
        10%  { transform: rotate(15deg);  }
        20%  { transform: rotate(-12deg); }
        30%  { transform: rotate(10deg);  }
        40%  { transform: rotate(-8deg);  }
        50%  { transform: rotate(6deg);   }
        60%  { transform: rotate(0deg);   opacity: 1;    }
        80%  { opacity: .45; }
        100% { transform: rotate(0deg);   opacity: 1;    }
      }
      .alarm-bell-pulse {
        display: inline-block;
        animation: bell-pulse 1.8s ease-in-out infinite;
        transform-origin: 50% 0%;
        font-size: 1.4rem;
        margin-right: .35rem;
        color: #ef4444;
        filter: drop-shadow(0 0 4px rgba(239,68,68,.6));
      }
      .alarm-bell-idle {
        display: inline-block;
        font-size: 1.4rem;
        margin-right: .35rem;
        color: var(--color-text-muted);
        opacity: .5;
      }
    `;
    document.head.appendChild(style);
  }

  /* ── Stats bar HTML ──────────────────────────────────────────────────── */
  function _statsBar(transformerId) {
    const all        = _eventsFor(transformerId);
    const active     = all.filter(e => e.status === 'ACTIVE');
    const criticals  = active.filter(e => e.severity === 'CRITICAL');
    const acked      = all.filter(e => e.status === 'ACKNOWLEDGED');
    const hasCrit    = criticals.length > 0;

    return `
      <div style="display:flex; gap:.75rem; flex-wrap:wrap; margin-bottom:1.25rem;">
        <div class="card" style="flex:1; min-width:140px; padding:.875rem 1.125rem;
                                  display:flex; align-items:center; gap:.75rem;">
          <span class="${hasCrit ? 'alarm-bell-pulse' : 'alarm-bell-idle'}">&#x1F514;</span>
          <div>
            <div style="font-size:1.625rem; font-weight:800; line-height:1;
                        color:${hasCrit ? '#ef4444' : active.length ? '#f59e0b' : 'var(--color-text)'};">
              ${active.length}
            </div>
            <div style="font-size:.78rem; color:var(--color-text-muted); margin-top:.2rem;">Active Alarms</div>
          </div>
        </div>
        <div class="card" style="flex:1; min-width:140px; padding:.875rem 1.125rem;
                                  display:flex; align-items:center; gap:.75rem;">
          <span style="font-size:1.4rem;">&#x26A0;</span>
          <div>
            <div style="font-size:1.625rem; font-weight:800; line-height:1;
                        color:${criticals.length > 0 ? '#ef4444' : 'var(--color-text)'};">
              ${criticals.length}
            </div>
            <div style="font-size:.78rem; color:var(--color-text-muted); margin-top:.2rem;">Critical</div>
          </div>
        </div>
        <div class="card" style="flex:1; min-width:140px; padding:.875rem 1.125rem;
                                  display:flex; align-items:center; gap:.75rem;">
          <span style="font-size:1.4rem;">&#x2713;</span>
          <div>
            <div style="font-size:1.625rem; font-weight:800; line-height:1;">${acked.length}</div>
            <div style="font-size:.78rem; color:var(--color-text-muted); margin-top:.2rem;">Acknowledged</div>
          </div>
        </div>
        <div class="card" style="flex:1; min-width:140px; padding:.875rem 1.125rem;
                                  display:flex; align-items:center; gap:.75rem;">
          <span style="font-size:1.4rem;">&#x1F4CA;</span>
          <div>
            <div style="font-size:1.625rem; font-weight:800; line-height:1;">${all.length}</div>
            <div style="font-size:.78rem; color:var(--color-text-muted); margin-top:.2rem;">Total Events</div>
          </div>
        </div>
      </div>`;
  }

  /* ── Tab button HTML ─────────────────────────────────────────────────── */
  function _tabBtn(tab, labelHtml, transformerId) {
    const active = _currentTab === tab;
    return `<button
      style="padding:.5rem 1.125rem; font-size:.875rem;
             font-weight:${active ? '600' : '500'};
             background: none; border: none; cursor: pointer;
             border-bottom: ${active ? '2px solid var(--color-primary)' : '2px solid transparent'};
             color: ${active ? 'var(--color-primary)' : 'var(--color-text-muted)'};
             margin-bottom: -2px;"
      data-csp-onclick="ViewAlarmManager.switchTab('${tab}','${transformerId}')"
    >${labelHtml}</button>`;
  }

  /* ════════════════════════════════════════════════════════════════════════
     RENDER ENTRY POINTS
  ════════════════════════════════════════════════════════════════════════ */

  function render(transformerId) {
    _injectBellCss();

    if (transformerId) {
      _currentTab  = 'active';
      _historyPage = 1;
      _renderForTransformer(transformerId);
    } else {
      _renderFleetOverview();
    }
  }

  /* ── Fleet overview ──────────────────────────────────────────────────── */
  function _renderFleetOverview() {
    setBreadcrumb([{ label: 'Alarm Manager' }]);
    const transformers = Transformers.all();

    if (transformers.length === 0) {
      renderMain(`
        <div class="page-header">
          <div>
            <h2 class="page-title">Alarm Manager</h2>
            <p class="page-sub">Alarm threshold configuration and event management</p>
          </div>
        </div>
        <div class="empty-state"><p>No transformers found.</p></div>
      `);
      return;
    }

    const allActive = DB.all('alarmEvents').filter(e => e.status === 'ACTIVE');
    const hasCrit   = allActive.some(e => e.severity === 'CRITICAL');

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title" style="display:flex; align-items:center; gap:.4rem;">
            <span class="${hasCrit ? 'alarm-bell-pulse' : 'alarm-bell-idle'}">&#x1F514;</span>
            Alarm Manager
          </h2>
          <p class="page-sub">Fleet-wide alarm events and configuration</p>
        </div>
      </div>

      ${_statsBar(null)}

      <div class="card" style="padding:0; overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Transformer</th>
              <th>Project / Substation</th>
              <th style="text-align:center;">Active</th>
              <th style="text-align:center;">Acked</th>
              <th>Worst Severity</th>
              <th>Last Raised</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${transformers.map(t => {
              const proj    = t.projectId ? Projects.find(t.projectId) : null;
              const sub     = proj ? proj.substationName : '—';
              const active  = _activeFor(t.id);
              const acked   = _eventsFor(t.id).filter(e => e.status === 'ACKNOWLEDGED');
              const recent  = _eventsFor(t.id)[0] || null;
              const hasCritT = active.some(e => e.severity === 'CRITICAL');
              const hasWarnT = active.some(e => e.severity === 'WARNING');
              const worstSev = hasCritT ? 'CRITICAL' : hasWarnT ? 'WARNING' : null;

              return `<tr>
                <td>
                  <div style="font-weight:600; color:var(--color-primary); cursor:pointer;"
                       data-csp-onclick="ViewAlarmManager.render('${t.id}')">
                    ${t.tagNumber}
                  </div>
                  <div style="font-size:.78rem; color:var(--color-text-muted);"
                       class="font-mono">${t.serialNumber}</div>
                </td>
                <td style="font-size:.85rem;">
                  ${sub}${proj ? ` <span style="opacity:.6;">· ${proj.projectCode}</span>` : ''}
                </td>
                <td style="text-align:center;">
                  ${active.length > 0
                    ? `<span class="badge badge-danger">${active.length}</span>`
                    : `<span style="color:var(--color-text-muted)">0</span>`}
                </td>
                <td style="text-align:center;">
                  ${acked.length > 0
                    ? `<span class="badge badge-warning">${acked.length}</span>`
                    : `<span style="color:var(--color-text-muted)">0</span>`}
                </td>
                <td>
                  ${worstSev
                    ? `<span class="badge ${SEV_BADGE[worstSev]}">${worstSev}</span>`
                    : `<span style="color:var(--color-text-muted)">—</span>`}
                </td>
                <td style="font-size:.82rem;">
                  ${recent ? fmtDateTime(recent.raisedAt) : `<span style="color:var(--color-text-muted)">—</span>`}
                </td>
                <td>
                  <button class="btn btn-sm btn-outline"
                          data-csp-onclick="ViewAlarmManager.render('${t.id}')">View</button>
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  /* ── Per-transformer tabbed view ─────────────────────────────────────── */
  function _renderForTransformer(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); _renderFleetOverview(); return; }

    const proj   = t.projectId ? Projects.find(t.projectId) : null;
    const active = _activeFor(transformerId);

    setBreadcrumb([
      { label: 'Alarm Manager', href: '/alarmmanager' },
      { label: t.tagNumber },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Alarms — ${t.tagNumber}</h2>
          <p class="page-sub">
            ${t.serialNumber} · ${t.mvaRating} MVA${proj ? ` · ${proj.substationName}` : ''}
          </p>
        </div>
        <div style="display:flex; gap:.5rem; flex-wrap:wrap; align-items:center;">
          <button class="btn btn-outline" data-csp-onclick="ViewAlarmManager.render()">
            &#8592; Fleet View
          </button>
          <button class="btn btn-outline"
                  data-csp-onclick="ViewAlarmManager.openConfigModal('${transformerId}')">
            + Add Config
          </button>
          ${active.length > 0 ? `
            <button class="btn btn-danger"
                    data-csp-onclick="ViewAlarmManager._promptAckAll('${transformerId}')">
              Acknowledge All (${active.length})
            </button>` : ''}
        </div>
      </div>

      ${_statsBar(transformerId)}

      <!-- Tabs -->
      <div style="display:flex; gap:0; border-bottom:2px solid var(--color-border); margin-bottom:1.25rem;">
        ${_tabBtn('active',
          `Active Alarms${active.length > 0
            ? ` <span class="badge badge-danger" style="margin-left:.25rem;">${active.length}</span>`
            : ''}`,
          transformerId)}
        ${_tabBtn('history', 'Alarm History', transformerId)}
        ${_tabBtn('config',  'Alarm Config',  transformerId)}
      </div>

      <div id="alarm-tab-content">
        ${_renderTab(_currentTab, transformerId)}
      </div>
    `);
  }

  /* ── Tab switcher (public) ───────────────────────────────────────────── */
  function switchTab(tab, transformerId) {
    _currentTab  = tab;
    _historyPage = 1;
    _renderForTransformer(transformerId);
  }

  /* ── Tab content dispatcher ──────────────────────────────────────────── */
  function _renderTab(tab, transformerId) {
    if (tab === 'active')  return _renderActiveTab(transformerId);
    if (tab === 'history') return _renderHistoryTab(transformerId);
    if (tab === 'config')  return _renderConfigTab(transformerId);
    return '';
  }

  /* ════════════════════════════════════════════════════════════════════════
     TAB: ACTIVE ALARMS
  ════════════════════════════════════════════════════════════════════════ */

  function _renderActiveTab(transformerId) {
    const alarms = _activeFor(transformerId);

    if (alarms.length === 0) {
      return `<div class="empty-state">
        <p>No active alarms for this transformer.</p>
        <p style="font-size:.82rem; color:var(--color-text-muted); margin-top:.5rem;">
          All alarms are acknowledged or resolved, or no thresholds have been breached.
        </p>
      </div>`;
    }

    return alarms.map(e => {
      const meta     = ALARM_META[e.alarmType] || { label: e.alarmType, icon: '&#x26A0;', unit: '' };
      const border   = SEV_BORDER[e.severity]  || '#888';
      const bg       = SEV_BG[e.severity]      || 'var(--color-bg-alt)';
      const unit     = e.unit !== undefined ? e.unit : (meta.unit || '');

      return `
        <div style="border-left:4px solid ${border}; border-radius:6px;
                    background:${bg}; padding:1rem; margin-bottom:.75rem;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:.5rem;">
            <div style="display:flex; align-items:center; gap:.4rem; flex-wrap:wrap;">
              <span style="font-size:1.2rem;">${meta.icon}</span>
              <strong>${meta.label}</strong>
              <span class="badge ${SEV_BADGE[e.severity] || 'badge-outline'}" style="margin-left:.25rem;">
                ${e.severity}
              </span>
              ${STATUS_BADGE.ACTIVE}
            </div>
            <span style="font-size:.75rem; color:var(--color-text-muted); white-space:nowrap;">
              ${fmtDateTime(e.raisedAt)}
            </span>
          </div>

          ${e.message ? `
            <div style="margin-top:.5rem; font-size:.875rem; color:var(--color-text);">
              ${e.message}
            </div>` : ''}

          ${(e.value !== null && e.value !== undefined && e.threshold) ? `
            <div style="margin-top:.35rem; font-size:.8125rem; color:var(--color-text-muted);">
              Measured: <strong style="color:${border};">${e.value}${unit ? ' ' + unit : ''}</strong>
              — Threshold: <strong>${e.threshold}${unit ? ' ' + unit : ''}</strong>
            </div>` : ''}

          <div style="margin-top:.875rem; display:flex; gap:.5rem; align-items:center; flex-wrap:wrap;">
            <input type="text"
                   id="ack-note-${e.id}"
                   placeholder="Acknowledgement note (optional)"
                   style="flex:1; min-width:160px; padding:.375rem .5rem;
                          border:1px solid var(--color-border); border-radius:4px;
                          font-size:.8125rem; background:var(--color-bg,#fff);"/>
            <button class="btn btn-sm btn-primary"
                    data-csp-onclick="ViewAlarmManager.acknowledge('${e.id}')">
              &#10003; Acknowledge
            </button>
            <button class="btn btn-sm btn-outline"
                    data-csp-onclick="ViewAlarmManager.resolve('${e.id}')">
              &#10003;&#10003; Resolve
            </button>
          </div>
        </div>`;
    }).join('');
  }

  /* ════════════════════════════════════════════════════════════════════════
     TAB: ALARM HISTORY
  ════════════════════════════════════════════════════════════════════════ */

  function _renderHistoryTab(transformerId) {
    const all    = _eventsFor(transformerId);
    const closed = all.filter(e => e.status === 'ACKNOWLEDGED' || e.status === 'RESOLVED');

    if (closed.length === 0) {
      return `<div class="empty-state"><p>No historical alarm events yet.</p></div>`;
    }

    const totalPages = Math.max(1, Math.ceil(closed.length / PAGE_SIZE));
    _historyPage     = Math.min(_historyPage, totalPages);
    const offset     = (_historyPage - 1) * PAGE_SIZE;
    const page       = closed.slice(offset, offset + PAGE_SIZE);

    const pager = totalPages > 1 ? `
      <div style="display:flex; gap:.5rem; justify-content:center; margin-top:1rem; align-items:center;">
        <button class="btn btn-sm btn-outline"
                ${_historyPage <= 1 ? 'disabled' : ''}
                data-csp-onclick="ViewAlarmManager._histPage('${transformerId}', ${_historyPage - 1})">
          &larr; Prev
        </button>
        <span style="font-size:.82rem; color:var(--color-text-muted);">
          Page ${_historyPage} of ${totalPages}
        </span>
        <button class="btn btn-sm btn-outline"
                ${_historyPage >= totalPages ? 'disabled' : ''}
                data-csp-onclick="ViewAlarmManager._histPage('${transformerId}', ${_historyPage + 1})">
          Next &rarr;
        </button>
      </div>` : '';

    return `
      <div class="card" style="padding:0; overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Alarm Type</th>
              <th>Severity</th>
              <th>Status</th>
              <th>Value / Threshold</th>
              <th>Raised</th>
              <th>Acknowledged</th>
              <th>Resolved</th>
              <th>Notes</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${page.map(e => {
              const meta = ALARM_META[e.alarmType] || { label: e.alarmType, icon: '&#x26A0;', unit: '' };
              const unit = e.unit !== undefined ? e.unit : (meta.unit || '');

              return `<tr>
                <td>
                  <span style="margin-right:.3rem;">${meta.icon}</span>
                  <span style="font-size:.85rem; font-weight:500;">${meta.label}</span>
                </td>
                <td>
                  <span class="badge ${SEV_BADGE[e.severity] || 'badge-outline'}">${e.severity}</span>
                </td>
                <td>${STATUS_BADGE[e.status] || e.status}</td>
                <td style="font-size:.82rem;">
                  ${e.value !== null && e.value !== undefined
                    ? `<strong>${e.value}</strong>${unit ? ' ' + unit : ''} / ${e.threshold}${unit ? ' ' + unit : ''}`
                    : '<span style="color:var(--color-text-muted)">—</span>'}
                </td>
                <td style="font-size:.82rem;">${fmtDateTime(e.raisedAt)}</td>
                <td style="font-size:.82rem;">
                  ${e.acknowledgedAt ? fmtDateTime(e.acknowledgedAt) : '<span style="color:var(--color-text-muted)">—</span>'}
                </td>
                <td style="font-size:.82rem;">
                  ${e.resolvedAt ? fmtDateTime(e.resolvedAt) : '<span style="color:var(--color-text-muted)">—</span>'}
                </td>
                <td style="font-size:.78rem; max-width:160px; white-space:normal;
                           color:var(--color-text-muted);">
                  ${esc(e.notes || '—')}
                </td>
                <td>
                  ${e.status === 'ACKNOWLEDGED' ? `<button class="btn btn-sm btn-outline"
                          data-csp-onclick="ViewAlarmManager.resolve('${e.id}')">&#10003;&#10003; Resolve</button>` : ''}
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      ${pager}`;
  }

  /* ── History pager (public, called from inline onclick) ──────────────── */
  function _histPage(transformerId, page) {
    _historyPage = page;
    const el = document.getElementById('alarm-tab-content');
    if (el) el.innerHTML = _renderHistoryTab(transformerId);
  }

  /* ════════════════════════════════════════════════════════════════════════
     TAB: ALARM CONFIG
  ════════════════════════════════════════════════════════════════════════ */

  function _renderConfigTab(transformerId) {
    const configs  = _configsFor(transformerId);
    const canAdmin = Auth.can(['ADMIN']);

    return `
      <div style="display:flex; justify-content:flex-end; margin-bottom:.75rem;">
        <button class="btn btn-sm btn-primary"
                data-csp-onclick="ViewAlarmManager.openConfigModal('${transformerId}')">
          + Add Config
        </button>
      </div>

      ${configs.length === 0
        ? `<div class="empty-state">
             <p>No alarm configurations for this transformer.</p>
             <button class="btn btn-primary" style="margin-top:.75rem;"
                     data-csp-onclick="ViewAlarmManager.openConfigModal('${transformerId}')">
               + Add First Config
             </button>
           </div>`
        : `<div class="card" style="padding:0; overflow-x:auto;">
             <table class="data-table">
               <thead>
                 <tr>
                   <th>Alarm Type</th>
                   <th>Threshold</th>
                   <th>Unit</th>
                   <th>Default Severity</th>
                   <th>Notify Roles</th>
                   <th>Enabled</th>
                   <th>Actions</th>
                 </tr>
               </thead>
               <tbody>
                 ${configs.map(c => {
                   const meta = ALARM_META[c.alarmType] || { label: c.alarmType, icon: '&#x26A0;', severity: 'WARNING' };
                   return `<tr>
                     <td>
                       <span style="margin-right:.3rem;">${meta.icon}</span>
                       <span style="font-weight:500;">${meta.label}</span>
                     </td>
                     <td style="font-weight:600;">${c.threshold}</td>
                     <td style="font-size:.82rem;">${esc(c.unit || '—')}</td>
                     <td>
                       <span class="badge ${SEV_BADGE[meta.severity] || 'badge-outline'}">
                         ${meta.severity}
                       </span>
                     </td>
                     <td style="font-size:.8rem;">
                       ${(c.notifyRoles || []).length > 0
                         ? c.notifyRoles.join(', ')
                         : '<span style="color:var(--color-text-muted)">—</span>'}
                     </td>
                     <td>
                       <label style="display:flex; align-items:center; gap:.4rem; cursor:pointer;">
                         <input type="checkbox"
                                ${c.isEnabled ? 'checked' : ''}
                                data-csp-onchange="ViewAlarmManager.toggleConfig('${c.id}')"
                                style="cursor:pointer;"/>
                         <span style="font-size:.82rem;">${c.isEnabled ? 'Active' : 'Paused'}</span>
                       </label>
                     </td>
                     <td>
                       <div style="display:flex; gap:.375rem; flex-wrap:wrap;">
                         <button class="btn btn-sm btn-outline"
                                 data-csp-onclick="ViewAlarmManager.openConfigModal('${transformerId}','${c.id}')">
                           Edit
                         </button>
                         ${canAdmin ? `
                           <button class="btn btn-sm btn-danger"
                                   data-csp-onclick="ViewAlarmManager.deleteConfig('${c.id}')">
                             Delete
                           </button>` : ''}
                       </div>
                     </td>
                   </tr>`;
                 }).join('')}
               </tbody>
             </table>
           </div>`}
    `;
  }

  /* ════════════════════════════════════════════════════════════════════════
     CONFIG MODAL
  ════════════════════════════════════════════════════════════════════════ */

  function openConfigModal(transformerId, configId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const existing = configId ? DB.find('alarmConfigs', configId) : null;
    const v        = existing || {};
    const isEdit   = !!existing;
    const firstType = ALARM_TYPES[0];
    const firstMeta = ALARM_META[v.alarmType || firstType];

    const typeOptions = ALARM_TYPES.map(type => {
      const m = ALARM_META[type];
      return `<option value="${type}" ${(v.alarmType === type) ? 'selected' : ''}>
        ${m.icon} ${m.label}
      </option>`;
    }).join('');

    const roleOptions = ['ADMIN', 'SERVICE_MANAGER', 'PLANT_HEAD', 'MANUFACTURER_ENGINEER', 'QA_INSPECTOR', 'SAFETY_OFFICER'].map(role => `
      <label style="display:flex; align-items:center; gap:.35rem; cursor:pointer; font-size:.85rem;">
        <input type="checkbox" value="${role}"
               ${(v.notifyRoles || []).includes(role) ? 'checked' : ''}
               name="notifyRole" style="cursor:pointer;"/>
        ${role}
      </label>`).join('');

    Modal.open(
      `${isEdit ? 'Edit' : 'Add'} Alarm Config — ${t.tagNumber}`,
      `
        <form id="alarm-config-form" data-csp-onsubmit="ViewAlarmManager._saveConfig(event,'${transformerId}',${configId ? `'${configId}'` : 'null'})">
          <div class="form-group">
            <label for="ac-type" class="form-label">Alarm Type *</label>
            <select id="ac-type" name="alarmType" class="form-control" required
                    data-csp-onchange="ViewAlarmManager._fillConfigDefaults()">
              ${typeOptions}
            </select>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem;">
            <div class="form-group">
              <label for="ac-threshold" class="form-label">Threshold *</label>
              <input id="ac-threshold" name="threshold" type="number" step="any"
                     class="form-control" required
                     value="${v.threshold !== undefined ? v.threshold : firstMeta.defaultThreshold}"
                     placeholder="${firstMeta.defaultThreshold}"/>
            </div>
            <div class="form-group">
              <label for="ac-unit" class="form-label">Unit</label>
              <input id="ac-unit" name="unit" class="form-control"
                     value="${v.unit !== undefined ? v.unit : firstMeta.unit}"
                     placeholder="e.g. °C, ppm"/>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Notify Roles</label>
            <div style="display:flex; gap:1rem; flex-wrap:wrap; margin-top:.35rem;">
              ${roleOptions}
            </div>
          </div>

          <div class="form-group">
            <label style="display:flex; align-items:center; gap:.5rem; cursor:pointer; font-size:.875rem;">
              <input id="ac-enabled" type="checkbox"
                     ${v.isEnabled !== false ? 'checked' : ''} style="cursor:pointer;"/>
              Enable this alarm config immediately
            </label>
          </div>

          <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem;">
            <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
            <button type="submit" class="btn btn-primary">
              ${isEdit ? 'Save Changes' : 'Add Config'}
            </button>
          </div>
        </form>`,
      'lg'
    );
  }

  /* ── Fill config defaults when alarm type changes ────────────────────── */
  function _fillConfigDefaults() {
    const type = document.getElementById('ac-type')?.value;
    if (!type) return;
    const meta = ALARM_META[type];
    if (!meta) return;
    const tEl = document.getElementById('ac-threshold');
    const uEl = document.getElementById('ac-unit');
    if (tEl) tEl.value = meta.defaultThreshold;
    if (uEl) uEl.value = meta.unit;
  }

  /* ── Save config (add or edit) ───────────────────────────────────────── */
  function _saveConfig(event, transformerId, configId) {
    event.preventDefault();
    const u = Auth.currentUser();

    const alarmType = document.getElementById('ac-type')?.value;
    if (!alarmType) { toast('Select an alarm type', 'danger'); return; }

    const threshold   = parseFloat(document.getElementById('ac-threshold')?.value) || 0;
    const unit        = (document.getElementById('ac-unit')?.value || '').trim();
    const isEnabled   = document.getElementById('ac-enabled')?.checked !== false;
    const notifyRoles = Array.from(
      document.querySelectorAll('input[name="notifyRole"]:checked')
    ).map(el => el.value);

    const ts = now();

    if (configId) {
      const prev = DB.find('alarmConfigs', configId);
      if (!prev) { toast('Config not found', 'danger'); return; }
      const patch = { alarmType, threshold, unit, isEnabled, notifyRoles, updatedAt: ts };
      DB.update('alarmConfigs', configId, patch);
      DB.audit(u.id, 'AlarmConfig', configId, 'UPDATE', prev, { ...prev, ...patch });
      toast('Alarm config updated', 'success');
    } else {
      const rec = DB.insert('alarmConfigs', {
        transformerId, alarmType, threshold, unit, isEnabled, notifyRoles,
        createdAt: ts, updatedAt: ts,
      });
      DB.audit(u.id, 'AlarmConfig', rec.id, 'CREATE', null, rec);
      toast('Alarm config added', 'success');
    }

    Modal.close();
    _currentTab = 'config';
    _renderForTransformer(transformerId);
  }

  /* ── Toggle config enabled ───────────────────────────────────────────── */
  function toggleConfig(configId) {
    const c = DB.find('alarmConfigs', configId);
    if (!c) { toast('Config not found', 'danger'); return; }
    const u       = Auth.currentUser();
    const prev    = { ...c };
    const updated = DB.update('alarmConfigs', configId, { isEnabled: !c.isEnabled });
    DB.audit(u.id, 'AlarmConfig', configId, 'TOGGLE', prev, updated);
    toast(updated.isEnabled ? 'Alarm config enabled' : 'Alarm config paused', 'success');
    _currentTab = 'config';
    _renderForTransformer(c.transformerId);
  }

  /* ── Delete config ───────────────────────────────────────────────────── */
  function deleteConfig(configId) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete alarm configs', 'danger'); return; }
    const c = DB.find('alarmConfigs', configId);
    if (!c) { toast('Config not found', 'danger'); return; }
    const meta = ALARM_META[c.alarmType] || { label: c.alarmType };
    Modal.confirmDanger('Delete Alarm Config', `Delete "${meta.label}" alarm config? This cannot be undone.`, () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'AlarmConfig', configId, 'DELETE', c, null);
      DB.delete('alarmConfigs', configId);
      toast('Alarm config deleted', 'success');
      _currentTab = 'config';
      _renderForTransformer(c.transformerId);
    });
  }

  /* ════════════════════════════════════════════════════════════════════════
     ACKNOWLEDGE / RESOLVE
  ════════════════════════════════════════════════════════════════════════ */

  function acknowledge(eventId) {
    const e = DB.find('alarmEvents', eventId);
    if (!e) { toast('Alarm event not found', 'danger'); return; }
    if (e.status !== 'ACTIVE') { toast('Alarm is not active', 'danger'); return; }

    const note = (document.getElementById(`ack-note-${eventId}`)?.value || '').trim() || null;
    const u    = Auth.currentUser();
    const ts   = now();
    const prev = { ...e };

    const updated = DB.update('alarmEvents', eventId, {
      status:           'ACKNOWLEDGED',
      acknowledgedById: u.id,
      acknowledgedAt:   ts,
      notes:            note,
    });

    DB.audit(u.id, 'AlarmEvent', eventId, 'ACKNOWLEDGE', prev, updated);
    toast('Alarm acknowledged', 'success');
    _renderForTransformer(e.transformerId);
  }

  function resolve(eventId) {
    const e = DB.find('alarmEvents', eventId);
    if (!e) { toast('Alarm event not found', 'danger'); return; }
    if (e.status === 'RESOLVED') { toast('Alarm already resolved', 'danger'); return; }

    const note = (document.getElementById(`ack-note-${eventId}`)?.value || '').trim() || null;
    const u    = Auth.currentUser();
    const ts   = now();
    const prev = { ...e };

    const updated = DB.update('alarmEvents', eventId, {
      status:           'RESOLVED',
      acknowledgedById: e.acknowledgedById || u.id,
      acknowledgedAt:   e.acknowledgedAt   || ts,
      resolvedAt:       ts,
      notes:            note || e.notes,
    });

    DB.audit(u.id, 'AlarmEvent', eventId, 'RESOLVE', prev, updated);
    toast('Alarm resolved', 'success');
    _renderForTransformer(e.transformerId);
  }

  /* ── Bulk acknowledge — prompt modal ─────────────────────────────────── */
  function _promptAckAll(transformerId) {
    const active = _activeFor(transformerId);
    if (active.length === 0) { toast('No active alarms to acknowledge', 'danger'); return; }

    Modal.open('Acknowledge All Active Alarms', `
      <p style="margin-bottom:.75rem; font-size:.875rem;">
        Acknowledging <strong>${active.length}</strong>
        active alarm${active.length !== 1 ? 's' : ''}.
        Add an optional note:
      </p>
      <div class="form-group">
        <label for="ack-all-note" class="form-label">Note (optional)</label>
        <textarea id="ack-all-note" class="form-control" rows="3"
                  placeholder="Reason for bulk acknowledgement…"></textarea>
      </div>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem;">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger"
                data-csp-onclick="ViewAlarmManager._doAckAll('${transformerId}')">
          Acknowledge All
        </button>
      </div>
    `);
  }

  function _doAckAll(transformerId) {
    const note   = (document.getElementById('ack-all-note')?.value || '').trim() || null;
    const u      = Auth.currentUser();
    const ts     = now();
    const active = _activeFor(transformerId);

    active.forEach(e => {
      const prev    = { ...e };
      const updated = DB.update('alarmEvents', e.id, {
        status:           'ACKNOWLEDGED',
        acknowledgedById: u.id,
        acknowledgedAt:   ts,
        notes:            note,
      });
      DB.audit(u.id, 'AlarmEvent', e.id, 'ACKNOWLEDGE', prev, updated);
    });

    Modal.close();
    toast(`${active.length} alarm${active.length !== 1 ? 's' : ''} acknowledged`, 'success');
    _renderForTransformer(transformerId);
  }

  /* ── Public API ──────────────────────────────────────────────────────── */
  return {
    render,
    switchTab,
    acknowledge,
    resolve,
    openConfigModal,
    deleteConfig,
    toggleConfig,
    seedDemoAlarms,
    // internal helpers exposed for inline onclick
    _fillConfigDefaults,
    _saveConfig,
    _doAckAll,
    _promptAckAll,
    _histPage,
  };
})();
