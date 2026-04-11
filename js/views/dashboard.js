/**
 * views/dashboard.js — Modern dashboard overview
 */

const ViewDashboard = (() => {

  /* ── Helpers ──────────────────────────────────────────────────────────── */
  function greeting() {
    const h = new Date().getHours();
    return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
  }

  function greetIcon() {
    const h = new Date().getHours();
    return h < 12 ? '🌤️' : h < 17 ? '☀️' : '🌙';
  }

  /* ── Mini donut SVG ───────────────────────────────────────────────────── */
  function donut(pct, color, size = 56, stroke = 8) {
    const r = (size - stroke) / 2;
    const circ = 2 * Math.PI * r;
    const dash = Math.min(pct / 100, 1) * circ;
    const cx = size / 2, cy = size / 2;
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg)">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--gray-100)" stroke-width="${stroke}"/>
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
          stroke-dasharray="${dash} ${circ}" stroke-linecap="round"
          style="transition:stroke-dasharray .6s cubic-bezier(.4,0,.2,1)"/>
      </svg>`;
  }

  /* ── Sparkline SVG ────────────────────────────────────────────────────── */
  function sparkline(values, color = 'var(--brand-500)', w = 80, h = 32) {
    if (values.length < 2) return '';
    const min = Math.min(...values), max = Math.max(...values);
    const range = max - min || 1;
    const pts = values.map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - ((v - min) / range) * (h - 4) - 2;
      return `${x},${y}`;
    }).join(' ');
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
      <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }

  /* ── Activity icon ────────────────────────────────────────────────────── */
  function activityIcon(action, entityType) {
    const map = {
      CREATE: { icon: '✦', bg: '#f0fdf4', color: '#16a34a' },
      UPDATE: { icon: '✎', bg: '#eff6ff', color: '#2563eb' },
      DELETE: { icon: '✕', bg: '#fff1f2', color: '#dc2626' },
      APPROVE: { icon: '✔', bg: '#f0fdf4', color: '#16a34a' },
      REJECT:  { icon: '✕', bg: '#fff1f2', color: '#dc2626' },
      SIGN:    { icon: '✍', bg: '#faf5ff', color: '#9333ea' },
      APPLY_TEMPLATE: { icon: '⊞', bg: '#fef9c3', color: '#ca8a04' },
    };
    const m = map[action] || { icon: '●', bg: '#f1f5f9', color: '#64748b' };
    return `<div style="width:30px;height:30px;border-radius:50%;background:${m.bg};
      display:flex;align-items:center;justify-content:center;
      font-size:.75rem;color:${m.color};flex-shrink:0;font-weight:700;">${m.icon}</div>`;
  }

  /* ── Step trend (last 6 months) ──────────────────────────────────────── */
  function buildStepTrend(steps) {
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        label: d.toLocaleDateString(undefined, { month: 'short' }),
        key:   `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        count: 0,
      });
    }
    steps.filter(s => s.status === 'PASSED').forEach(s => {
      const m = (s.updatedAt || s.createdAt || '').slice(0, 7);
      const bucket = months.find(b => b.key === m);
      if (bucket) bucket.count++;
    });
    return months;
  }

  /* ── Chart.js initialiser ─────────────────────────────────────────────── */
  function _initCharts(woStatuses, woCounts, tStatuses, tCounts, stepTrend) {
    const isDark = document.documentElement.classList.contains('dark');
    const gridColor  = isDark ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.06)';
    const textColor  = isDark ? '#94a3b8' : '#64748b';

    Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
    Chart.defaults.font.size   = 11;
    Chart.defaults.color       = textColor;

    // — Work Order Doughnut
    const ctxWO = document.getElementById('chart-wo-donut');
    if (ctxWO) {
      new Chart(ctxWO, {
        type: 'doughnut',
        data: {
          labels: woStatuses.map(s => s.replace(/_/g, ' ')),
          datasets: [{ data: woStatuses.map(s => woCounts[s]),
            backgroundColor: ['#94a3b8','#3b82f6','#f59e0b','#a855f7','#22c55e','#475569'],
            borderWidth: 2,
            borderColor: isDark ? '#1e293b' : '#fff',
          }],
        },
        options: {
          cutout: '70%', plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, padding: 8 } } },
          responsive: true, maintainAspectRatio: false,
        },
      });
    }

    // — Transformer Fleet Bar
    const ctxFleet = document.getElementById('chart-fleet-bar');
    if (ctxFleet) {
      const fleetColors = ['#64748b','#3b82f6','#f59e0b','#a855f7','#22c55e','#06b6d4','#16a34a'];
      new Chart(ctxFleet, {
        type: 'bar',
        data: {
          labels: tStatuses.map(s => s.replace(/_/g, ' ')),
          datasets: [{ label: 'Count', data: tStatuses.map(s => tCounts[s]),
            backgroundColor: fleetColors, borderRadius: 4, borderSkipped: false,
          }],
        },
        options: {
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { display: false }, ticks: { font: { size: 9 } } },
            y: { grid: { color: gridColor }, ticks: { precision: 0 } },
          },
          responsive: true, maintainAspectRatio: false,
        },
      });
    }

    // — Step Trend Line
    const ctxTrend = document.getElementById('chart-step-trend');
    if (ctxTrend) {
      new Chart(ctxTrend, {
        type: 'line',
        data: {
          labels: stepTrend.map(m => m.label),
          datasets: [{ label: 'Steps Passed', data: stepTrend.map(m => m.count),
            borderColor: '#6366f1', backgroundColor: 'rgba(99,102,241,.12)',
            fill: true, tension: 0.4, pointRadius: 4, pointBackgroundColor: '#6366f1',
          }],
        },
        options: {
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { display: false } },
            y: { grid: { color: gridColor }, ticks: { precision: 0 }, beginAtZero: true },
          },
          responsive: true, maintainAspectRatio: false,
        },
      });
    }
  }

  /* ── Status color ─────────────────────────────────────────────────────── */
  function statusColor(status) {
    const m = {
      PASSED: 'var(--green-500)', ACTIVE: 'var(--brand-500)',
      ENERGIZED: 'var(--green-500)', COMMISSIONING: 'var(--brand-500)',
      IN_PROGRESS: 'var(--blue-500)', DRAFT: 'var(--gray-400)',
      PENDING: 'var(--gray-300)', FAILED: 'var(--red-500)',
    };
    return m[status] || 'var(--gray-300)';
  }

  /* ── Main render ──────────────────────────────────────────────────────── */
  function render() {
    setBreadcrumb([{ label: 'Dashboard' }]);

    const projects     = Projects.all();
    const transformers = Transformers.all();
    const workOrders   = WorkOrders.all();
    const steps        = CommissioningSteps.all();
    const u            = Auth.currentUser();

    const activeProj   = projects.filter(p => p.status === 'ACTIVE').length;
    const activeWO     = workOrders.filter(w => ['ASSIGNED','IN_PROGRESS'].includes(w.status)).length;
    const passedSteps  = steps.filter(s => s.status === 'PASSED').length;
    const failedSteps  = steps.filter(s => s.status === 'FAILED').length;
    const pendingSteps = steps.filter(s => s.status === 'PENDING').length;
    const totalSteps   = steps.length || 1;
    const stepPct      = Math.round((passedSteps / totalSteps) * 100);

    // WO status counts
    const woStatuses = ['DRAFT','ASSIGNED','IN_PROGRESS','PENDING_APPROVAL','APPROVED','CLOSED'];
    const woCounts   = {};
    woStatuses.forEach(s => { woCounts[s] = workOrders.filter(w => w.status === s).length; });
    const woMax = Math.max(...Object.values(woCounts), 1);

    // Transformer status breakdown
    const tStatuses = ['IN_TRANSIT','RECEIVED','ERECTION','PRE_COMMISSIONING','COMMISSIONING','ENERGIZED','HANDED_OVER'];
    const tCounts   = {};
    tStatuses.forEach(s => { tCounts[s] = transformers.filter(t => t.status === s).length; });
    const tMax = Math.max(...Object.values(tCounts), 1);

    // Recent audit
    const recentAudit = AuditTrail.all().slice(0, 8);

    // Recent work orders (last 5 active)
    const recentWOs = workOrders
      .filter(w => ['ASSIGNED','IN_PROGRESS'].includes(w.status))
      .slice(0, 5);

    // System health checks
    const openAlarms      = DB.filter('alarms', a => a.status === 'ACTIVE' || a.status === 'OPEN').length;
    const overdueWOs      = workOrders.filter(w => w.dueDate && new Date(w.dueDate) < new Date() && !['CLOSED','APPROVED'].includes(w.status)).length;
    const openPTWs        = DB.filter('permitsToWork', p => p.status === 'PENDING').length;
    const pendingPTWs     = PermitsToWork.all().filter(p => p.status === 'PENDING' || p.status === 'ISSUED').length;
    const highDGA         = DGAReadings.all().filter(r => r.tdcg > 1000).length;
    const unreadNotifs    = Notifications.unread().length;
    const overdueSteps    = steps.filter(s => s.status === 'FAILED').length;
    const syncPending     = DB.filter('actionQueue', a => a.status === 'PENDING').length;

    // Recent incidents & defects
    const openDefects     = DB.filter('defects', d => d.status !== 'CLOSED' && d.status !== 'RESOLVED').length;
    const openIncidents   = DB.filter('incidents', i => i.status !== 'CLOSED').length;
    const stepTrend       = buildStepTrend(steps);

    const initials = u.fullName.split(' ').map(n => n[0]).slice(0,2).join('').toUpperCase();

    renderMain(`

    <!-- ── Hero Welcome ─────────────────────────────────────────────── -->
    <div class="dash-hero">
      <div class="dash-hero-left">
        <div class="dash-hero-avatar">${initials}</div>
        <div>
          <div class="dash-hero-greeting">Good ${greeting()}, ${u.fullName.split(' ')[0]} ${greetIcon()}</div>
          <div class="dash-hero-sub">${new Date().toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'long', year:'numeric' })} · ${roleLabel(u.role)}</div>
        </div>
      </div>
      <div class="dash-hero-right">
        <div class="dash-hero-stat">
          <div class="dash-hero-stat-val">${activeProj}</div>
          <div class="dash-hero-stat-lbl">Active Projects</div>
        </div>
        <div class="dash-hero-divider"></div>
        <div class="dash-hero-stat">
          <div class="dash-hero-stat-val">${transformers.length}</div>
          <div class="dash-hero-stat-lbl">Transformers</div>
        </div>
        <div class="dash-hero-divider"></div>
        <div class="dash-hero-stat">
          <div class="dash-hero-stat-val">${activeWO}</div>
          <div class="dash-hero-stat-lbl">Active WOs</div>
        </div>
      </div>
    </div>

    <!-- ── Quick Actions ────────────────────────────────────────────── -->
    <div class="quick-actions">
      ${Auth.canDo('createWorkOrder') ? `<button class="quick-action-btn" onclick="Router.navigate('/workorders')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
        New Work Order</button>` : ''}
      <button class="quick-action-btn" onclick="Router.navigate('/dga')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12h18M3 6h18M3 18h18"/></svg>
        DGA Reading</button>
      <button class="quick-action-btn" onclick="Router.navigate('/attendance')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
        Site Check-In</button>
      <button class="quick-action-btn" onclick="Router.navigate('/ptw')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
        New PTW</button>
      <button class="quick-action-btn" onclick="Router.navigate('/defects')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
        Log Defect</button>
      <button class="quick-action-btn" onclick="Router.navigate('/reports')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
        Reports</button>
    </div>

    <!-- ── KPI Cards ────────────────────────────────────────────────── -->
    <div class="dash-kpi-grid">
      ${kpiCard('Total Projects', projects.length, `${activeProj} active`, stepPct, 'var(--brand-600)', '📁')}
      ${kpiCard('Transformers', transformers.length, `${transformers.filter(t=>t.status==='ENERGIZED').length} energized`, Math.round(transformers.filter(t=>t.status==='ENERGIZED').length / (transformers.length||1) * 100), 'var(--cyan-600)', '⚡')}
      ${kpiCard('Work Orders', workOrders.length, `${activeWO} in progress`, Math.round(activeWO/(workOrders.length||1)*100), 'var(--orange-600)', '📋')}
      ${kpiCard('Steps Passed', passedSteps, `${failedSteps} failed · ${pendingSteps} pending`, stepPct, failedSteps > 0 ? 'var(--red-500)' : 'var(--green-600)', '✅')}
    </div>

    <!-- ── System Health ─────────────────────────────────────────────── -->
    <div class="card" style="margin-bottom:1.25rem">
      <div class="card-header">
        <h3>System Health</h3>
        <div style="display:flex;gap:.5rem">
          <button class="btn btn-ghost btn-sm" onclick="Router.navigate('/notifications')">🔔 ${unreadNotifs > 0 ? `<span class="badge badge-red" style="font-size:.65rem">${unreadNotifs}</span>` : 'Notifications'}</button>
          ${Auth.canDo('createWorkOrder') ? `<button class="btn btn-primary btn-sm" onclick="Router.navigate('/workorders')">+ New Work Order</button>` : ''}
        </div>
      </div>
      <div class="card-body">
        <div class="health-grid">
          ${healthItem('Active Alarms',    openAlarms,   openAlarms > 0 ? 'danger' : 'ok',  '/alarmmanager')}
          ${healthItem('Overdue WOs',      overdueWOs,   overdueWOs > 0 ? 'warn' : 'ok',    '/workorders')}
          ${healthItem('Failed Steps',     overdueSteps, overdueSteps > 0 ? 'danger' : 'ok','/workorders')}
          ${healthItem('Pending PTWs',     pendingPTWs,  pendingPTWs > 0 ? 'warn' : 'ok',   '/ptw')}
          ${healthItem('High DGA Alerts',  highDGA,      highDGA > 0 ? 'danger' : 'ok',     '/dga')}
          ${healthItem('Open Defects',     openDefects,  openDefects > 0 ? 'warn' : 'ok',   '/defects')}
          ${healthItem('Open Incidents',   openIncidents,openIncidents > 0 ? 'warn' : 'ok', '/incidents')}
          ${healthItem('Sync Queue',       syncPending,  syncPending > 5 ? 'warn' : 'ok',   '/sync')}
        </div>
      </div>
    </div>

    <!-- ── Chart Row ─────────────────────────────────────────────────── -->
    <div class="chart-grid">
      <div class="chart-card">
        <div class="chart-card-title">Work Orders by Status</div>
        <div class="chart-canvas-wrap"><canvas id="chart-wo-donut"></canvas></div>
      </div>
      <div class="chart-card">
        <div class="chart-card-title">Transformer Fleet</div>
        <div class="chart-canvas-wrap"><canvas id="chart-fleet-bar"></canvas></div>
      </div>
      <div class="chart-card">
        <div class="chart-card-title">Steps Passed — Last 6 Months</div>
        <div class="chart-canvas-wrap"><canvas id="chart-step-trend"></canvas></div>
      </div>
    </div>

    <!-- ── Two column: WO breakdown + Commissioning progress ────────── -->
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:1.25rem;margin-bottom:1.25rem">

      <!-- WO Status bars -->
      <div class="card">
        <div class="card-header">
          <h3>Work Order Status</h3>
          <button class="btn btn-ghost btn-sm" onclick="Router.navigate('/workorders')">View all →</button>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:.6rem">
          ${woStatuses.map(s => {
            const cnt = woCounts[s];
            const pct = Math.round((cnt / woMax) * 100);
            return `
            <div>
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.2rem">
                ${badge(s)}
                <span style="font-size:.8125rem;font-weight:700;color:var(--gray-700)">${cnt}</span>
              </div>
              <div class="progress-bar-wrap" style="height:5px">
                <div class="progress-bar" style="width:${pct}%;background:${statusColor(s)}"></div>
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>

      <!-- Commissioning donut + breakdown -->
      <div class="card">
        <div class="card-header"><h3>Commissioning Progress</h3></div>
        <div class="card-body">
          <div style="display:flex;align-items:center;gap:1.5rem;margin-bottom:1.25rem">
            <div style="position:relative;flex-shrink:0">
              ${donut(stepPct, stepPct >= 80 ? 'var(--green-500)' : stepPct >= 50 ? 'var(--brand-500)' : 'var(--orange-500)', 72, 9)}
              <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
                font-size:.9375rem;font-weight:800;color:var(--gray-900);letter-spacing:-.03em">${stepPct}%</div>
            </div>
            <div style="flex:1">
              <div style="font-size:1.5rem;font-weight:800;color:var(--gray-900);letter-spacing:-.04em;line-height:1">${passedSteps}<span style="font-size:.9rem;font-weight:500;color:var(--gray-400)"> / ${steps.length}</span></div>
              <div style="font-size:.8125rem;color:var(--gray-400);margin-top:.2rem">steps completed</div>
              ${failedSteps > 0 ? `<div style="font-size:.78rem;color:var(--red-600);font-weight:600;margin-top:.35rem">⚠ ${failedSteps} step${failedSteps>1?'s':''} failed</div>` : ''}
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:.35rem">
            ${['PENDING','IN_PROGRESS','PASSED','FAILED','WAIVED'].map(s => {
              const cnt = steps.filter(st => st.status === s).length;
              return `<div style="display:flex;align-items:center;justify-content:space-between">
                ${badge(s)}
                <span style="font-size:.8125rem;font-weight:600;color:var(--gray-700)">${cnt}</span>
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>
    </div>

    <!-- ── Transformer Fleet Status ──────────────────────────────────── -->
    <div class="card" style="margin-bottom:1.25rem">
      <div class="card-header">
        <h3>Transformer Fleet</h3>
        <button class="btn btn-ghost btn-sm" onclick="Router.navigate('/transformers')">View all →</button>
      </div>
      <div class="card-body">
        <div style="display:flex;flex-wrap:wrap;gap:.5rem;margin-bottom:1rem">
          ${tStatuses.map(s => {
            const cnt = tCounts[s];
            if (!cnt) return '';
            return `<div style="display:flex;align-items:center;gap:.4rem;background:var(--gray-50);
              border:1px solid var(--gray-200);border-radius:var(--radius-full);
              padding:.2rem .625rem .2rem .375rem">
              <div style="width:8px;height:8px;border-radius:50%;background:${statusColor(s)};flex-shrink:0"></div>
              <span style="font-size:.78rem;font-weight:600;color:var(--gray-600)">${s.replace(/_/g,' ')}</span>
              <span style="font-size:.78rem;font-weight:800;color:var(--gray-800)">${cnt}</span>
            </div>`;
          }).join('')}
        </div>
        <!-- Fleet bar chart -->
        <div style="display:flex;align-items:flex-end;gap:.375rem;height:48px">
          ${tStatuses.map(s => {
            const cnt = tCounts[s];
            const pct = Math.round((cnt / tMax) * 100);
            return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:.2rem">
              <div style="width:100%;border-radius:3px 3px 0 0;background:${statusColor(s)};
                height:${Math.max(pct * .44, cnt > 0 ? 4 : 0)}px;opacity:${cnt > 0 ? 1 : 0.2};
                transition:height .5s cubic-bezier(.4,0,.2,1);min-height:${cnt>0?3:0}px"></div>
            </div>`;
          }).join('')}
        </div>
      </div>
    </div>

    <!-- ── Two column: Active WOs + Recent Activity ───────────────────── -->
    <div style="display:grid;grid-template-columns:1fr 1.4fr;gap:1.25rem">

      <!-- Active Work Orders -->
      <div class="card">
        <div class="card-header">
          <h3>Active Work Orders</h3>
          <span class="count-badge info">${activeWO}</span>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:.625rem;padding-top:.875rem">
          ${recentWOs.length === 0
            ? `<div class="empty-state" style="padding:1.5rem"><p>No active work orders</p></div>`
            : recentWOs.map(w => {
                const t = Transformers.find(w.transformerId);
                const p = Projects.find(w.projectId);
                const stepsForWO = CommissioningSteps.byWorkOrder(w.id);
                const woPassed   = stepsForWO.filter(s => s.status === 'PASSED').length;
                const woTotal    = stepsForWO.length || 1;
                const woPct      = Math.round(woPassed / woTotal * 100);
                return `<div style="padding:.75rem;background:var(--gray-50);border:1px solid var(--gray-200);
                  border-radius:var(--radius-md);cursor:pointer;transition:all .15s"
                  onclick="Router.navigate('/workorders/${w.id}')"
                  onmouseenter="this.style.background='var(--brand-50)';this.style.borderColor='var(--brand-200)'"
                  onmouseleave="this.style.background='var(--gray-50)';this.style.borderColor='var(--gray-200)'">
                  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.35rem">
                    <span style="font-size:.8125rem;font-weight:700;color:var(--gray-800)">${w.workOrderCode}</span>
                    ${badge(w.status)}
                  </div>
                  <div style="font-size:.75rem;color:var(--gray-400);margin-bottom:.5rem">${t ? t.tagNumber : '—'} · ${p ? p.projectCode : '—'}</div>
                  <div class="progress-bar-wrap" style="height:4px">
                    <div class="progress-bar" style="width:${woPct}%"></div>
                  </div>
                  <div style="font-size:.71875rem;color:var(--gray-400);margin-top:.25rem">${woPassed}/${woTotal} steps</div>
                </div>`;
              }).join('')}
        </div>
      </div>

      <!-- Recent Activity -->
      <div class="card">
        <div class="card-header">
          <h3>Recent Activity</h3>
          <button class="btn btn-ghost btn-sm" onclick="Router.navigate('/audit')">View all →</button>
        </div>
        <div style="padding:.625rem 1.25rem;display:flex;flex-direction:column;gap:0">
          ${recentAudit.length === 0
            ? `<div class="empty-state" style="padding:1.5rem"><p>No activity yet</p></div>`
            : recentAudit.map((a, i) => {
                const actor = Users.find(a.actorId);
                const isLast = i === recentAudit.length - 1;
                return `
                <div style="display:flex;gap:.75rem;padding:.625rem 0;
                  ${!isLast ? 'border-bottom:1px solid var(--gray-100)' : ''}">
                  <div style="display:flex;flex-direction:column;align-items:center;gap:0;flex-shrink:0">
                    ${activityIcon(a.action, a.entityType)}
                    ${!isLast ? `<div style="width:1px;flex:1;background:var(--gray-100);margin-top:3px;min-height:8px"></div>` : ''}
                  </div>
                  <div style="flex:1;min-width:0;padding-bottom:${!isLast ? '.25rem' : '0'}">
                    <div style="font-size:.84375rem;color:var(--gray-800);font-weight:500;line-height:1.3">
                      <span style="font-weight:700">${actor ? actor.fullName.split(' ')[0] : 'System'}</span>
                      <span style="color:var(--gray-500)"> ${a.action.toLowerCase().replace(/_/g,' ')} </span>
                      <span style="color:var(--gray-700)">${a.entityType}</span>
                    </div>
                    <div style="font-size:.71875rem;color:var(--gray-400);margin-top:.15rem">${fmtDateTime(a.occurredAt)}</div>
                  </div>
                </div>`;
              }).join('')}
        </div>
      </div>
    </div>
    `);

    // Initialise Chart.js after DOM is painted
    setTimeout(() => _initCharts(woStatuses, woCounts, tStatuses, tCounts, stepTrend), 50);
  }

  /* ── Health Item ──────────────────────────────────────────────────────── */
  function healthItem(label, count, status, href) {
    const dotClass = status === 'danger' ? 'danger' : status === 'warn' ? 'warn' : 'ok';
    const valColor = status === 'danger' ? 'var(--red-600)' : status === 'warn' ? 'var(--yellow-600)' : 'var(--green-600)';
    return `<div class="health-item" style="cursor:pointer" onclick="Router.navigate('${href}')"
      onmouseenter="this.style.borderColor='var(--brand-300)'"
      onmouseleave="this.style.borderColor='var(--color-border)'">
      <div class="health-dot ${dotClass}"></div>
      <span class="health-label">${label}</span>
      <span class="health-value" style="color:${valColor}">${count}</span>
    </div>`;
  }

  /* ── KPI Card ─────────────────────────────────────────────────────────── */
  function kpiCard(label, value, sub, pct, color, emoji) {
    return `
    <div class="dash-kpi-card">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:.75rem">
        <div style="font-size:1.5rem;line-height:1">${emoji}</div>
        ${donut(pct, color, 44, 6)}
      </div>
      <div style="font-size:2rem;font-weight:800;color:var(--gray-900);letter-spacing:-.05em;line-height:1">${value}</div>
      <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase;letter-spacing:.05em;margin-top:.3rem">${label}</div>
      <div style="font-size:.78125rem;color:var(--gray-400);margin-top:.2rem">${sub}</div>
    </div>`;
  }

  return { render };
})();
