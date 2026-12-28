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
      CREATE: { icon: '✦', bg: 'var(--green-50)', color: 'var(--green-600)' },
      UPDATE: { icon: '✎', bg: 'var(--blue-50)', color: 'var(--blue-600)' },
      DELETE: { icon: '✕', bg: 'var(--red-50)', color: 'var(--red-600)' },
      APPROVE: { icon: '✔', bg: 'var(--green-50)', color: 'var(--green-600)' },
      REJECT:  { icon: '✕', bg: 'var(--red-50)', color: 'var(--red-600)' },
      SIGN:    { icon: '✍', bg: 'var(--purple-50)', color: 'var(--purple-600)' },
      APPLY_TEMPLATE: { icon: '⊞', bg: 'var(--yellow-100)', color: 'var(--yellow-600)' },
    };
    const m = map[action] || { icon: '●', bg: 'var(--gray-100)', color: 'var(--gray-500)' };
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

    // A <canvas> cannot resolve CSS custom properties: fillStyle = 'var(--x)' is
    // an invalid colour and is silently ignored, so every series drew in the
    // default fill. Resolve each token to a real colour at draw time (which also
    // means the charts follow the active template and dark mode).
    const rootCs = getComputedStyle(document.documentElement);
    const css = (name, fallback) => rootCs.getPropertyValue(name).trim() || fallback;
    const textColor = css('--color-text-muted', isDark ? '#94a3b8' : '#64748b');

    // Chart.js is loaded from a CDN. If that fetch was blocked or the device was
    // offline on first load, `Chart` is an undeclared identifier and the next
    // line threw inside a setTimeout — three empty rectangles and no explanation.
    if (typeof Chart === 'undefined') {
      const rows = (pairs) => pairs.map(([k, v]) =>
        `<div style="display:flex;justify-content:space-between;gap:1rem;padding:.25rem 0;border-bottom:1px solid var(--color-border)"><span>${k}</span><strong>${v}</strong></div>`).join('');
      const fill = (id, title, pairs) => {
        const c = document.getElementById(id);
        const wrap = c && c.parentElement;
        if (wrap) wrap.innerHTML = `<div role="note" style="font-size:.8rem;color:var(--color-text-muted);padding:.25rem 0">
          <div style="margin-bottom:.5rem">Chart unavailable — the chart library could not be loaded. Figures:</div>${rows(pairs)}</div>`;
      };
      fill('chart-wo-donut',  'Work orders',  woStatuses.map(s => [s.replace(/_/g, ' '), woCounts[s]]));
      fill('chart-fleet-bar', 'Fleet',        tStatuses.map(s => [s.replace(/_/g, ' '), tCounts[s]]));
      fill('chart-step-trend','Steps passed', stepTrend.map(m => [m.label, m.count]));
      return;
    }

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
            backgroundColor: [css('--gray-400','#94a3b8'), css('--blue-500','#3b82f6'), css('--amber-500','#f59e0b'), css('--purple-500','#a855f7'), css('--green-500','#22c55e'), css('--gray-600','#475569')],
            borderWidth: 2,
            borderColor: css('--color-surface', isDark ? '#1e293b' : '#ffffff'),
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
      const fleetColors = [css('--gray-500','#64748b'), css('--blue-500','#3b82f6'), css('--amber-500','#f59e0b'), css('--purple-500','#a855f7'), css('--green-500','#22c55e'), css('--cyan-500','#06b6d4'), css('--green-600','#16a34a')];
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
            borderColor: css('--brand-500','#6366f1'), backgroundColor: 'rgba(99,102,241,.12)',
            fill: true, tension: 0.4, pointRadius: 4, pointBackgroundColor: css('--brand-500','#6366f1'),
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
      // Work order & step statuses
      PASSED:            'var(--green-500)',
      ACTIVE:            'var(--brand-500)',
      IN_PROGRESS:       'var(--blue-500)',
      DRAFT:             'var(--gray-400)',
      PENDING:           'var(--yellow-500)',
      FAILED:            'var(--red-500)',
      CLOSED:            'var(--gray-400)',
      APPROVED:          'var(--green-600)',
      WAIVED:            'var(--purple-500)',
      // Transformer commissioning stages
      IN_TRANSIT:        'var(--blue-500)',
      RECEIVED:          'var(--orange-500)',
      PRE_ERECTION:      'var(--amber-600)',
      ERECTION:          'var(--orange-600)',
      PRE_COMMISSIONING: 'var(--yellow-500)',
      COMMISSIONING:     'var(--brand-500)',
      ENERGIZED:         'var(--green-500)',
      HANDED_OVER:       'var(--teal-600)',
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

    // My Tasks — WOs assigned to the current user. The filter compared against
    // assignedTo / createdBy / assignedUserId, none of which exist on a work
    // order (the field is assignedToId), so the widget could never match one.
    const myTasks = workOrders.filter(w =>
      w.assignedToId === u.id &&
      !['CLOSED','APPROVED'].includes(w.status)
    ).slice(0, 5);

    // Overdue action items
    const overdueWOList = workOrders.filter(w =>
      w.dueDate && new Date(w.dueDate) < new Date() &&
      !['COMPLETED','APPROVED','CLOSED'].includes(w.status)
    ).sort((a,b) => new Date(a.dueDate) - new Date(b.dueDate)).slice(0, 6);

    const expiredPTWList = PermitsToWork.all().filter(p =>
      p.validTo && new Date(p.validTo) < new Date() && !['CLOSED'].includes(p.status)
    ).slice(0, 4);

    const isOpenDefect = d => !['CLOSED', 'RESOLVED'].includes(d.status);
    const critDefectList = (() => {
      try { return DB.filter('defects', d => d.severity === 'CRITICAL' && isOpenDefect(d)).slice(0,4); }
      catch { return []; }
    })();

    // DGA Alerts — readings with TDCG at concerning levels
    const dgaAlerts = (() => {
      try {
        const latest = {};
        DGAReadings.all().forEach(r => {
          const cur = latest[r.transformerId];
          if (!cur || (r.sampledAt || '') > (cur.sampledAt || '')) latest[r.transformerId] = r;
        });
        return Object.values(latest)
          .map(r => {
            const std = TransformerStandards.classifyDGA(r);
            return { ...r, tdcg: std.tdcg, level: std.condition };
          })
          .filter(r => r.level >= 2)
          .sort((a, b) => b.level - a.level || b.tdcg - a.tdcg)
          .slice(0, 4)
          .map(r => ({ ...r, transformer: Transformers.find(r.transformerId) }));
      } catch(e) { return []; }
    })();

    const msDue  = m => m.plannedDate || m.dueDate;
    const msDone = m => !!(m.actualDate || m.completedAt || m.completedDate || m.ragStatus === 'COMPLETED' || m.status === 'COMPLETED');

    // Upcoming Milestones — due within next 7 days
    const upcomingMilestones = (() => {
      try {
        const now   = new Date();
        const soon  = new Date(now.getTime() + 7 * 86400000);
        return DB.all('milestones')
          .filter(m => msDue(m) && !msDone(m) && new Date(msDue(m)) <= soon && new Date(msDue(m)) >= now)
          .sort((a, b) => new Date(msDue(a)) - new Date(msDue(b)))
          .slice(0, 5);
      } catch(e) { return []; }
    })();

    // Overdue milestones count
    const overdueMilestones = (() => {
      try {
        const now = new Date();
        return DB.all('milestones').filter(m => msDue(m) && !msDone(m) && new Date(msDue(m)) < now).length;
      } catch(e) { return 0; }
    })();

    // Open defects count
    const openDefects = (() => {
      try { return DB.filter('defects', isOpenDefect).length; }
      catch(e) { return 0; }
    })();
    const criticalDefects = (() => {
      try { return DB.filter('defects', d => d.severity === 'CRITICAL' && isOpenDefect(d)).length; }
      catch(e) { return 0; }
    })();

    // Completed WOs (APPROVED + CLOSED)
    const completedWOs   = workOrders.filter(w => ['APPROVED','CLOSED'].includes(w.status)).length;
    const approvedWOs    = workOrders.filter(w => w.status === 'APPROVED').length;
    const closedWOs      = workOrders.filter(w => w.status === 'CLOSED').length;

    // WO status counts
    const woStatuses = ['DRAFT','ASSIGNED','IN_PROGRESS','PENDING_APPROVAL','APPROVED','CLOSED'];
    const woCounts   = {};
    woStatuses.forEach(s => { woCounts[s] = workOrders.filter(w => w.status === s).length; });
    const woMax = Math.max(...Object.values(woCounts), 1);

    // Warranty expiry alerts (expiring within 90 days or already expired)
    const now90 = new Date(Date.now() + 90 * 86400000);
    const warrantyAlerts = transformers.filter(t => {
      if (!t.warrantyExpiryDate) return false;
      return new Date(t.warrantyExpiryDate) <= now90;
    }).sort((a,b) => new Date(a.warrantyExpiryDate) - new Date(b.warrantyExpiryDate)).slice(0, 6);

    // Long-duration storage flag: RECEIVED status for >90 days since arrival
    const nowMs = Date.now();
    const longStorageTransformers = transformers.filter(t => {
      if (!['RECEIVED','IN_TRANSIT'].includes(t.status)) return false;
      if (!t.arrivalDate) return false;
      return (nowMs - new Date(t.arrivalDate).getTime()) > 90 * 86400000;
    }).sort((a,b) => new Date(a.arrivalDate) - new Date(b.arrivalDate));

    // Transformer status breakdown (matches transformers.js STATUS_ORDER)
    const tStatuses = ['IN_TRANSIT','RECEIVED','PRE_ERECTION','ERECTION','PRE_COMMISSIONING','COMMISSIONING','ENERGIZED','HANDED_OVER'];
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
    const overdueWOs      = workOrders.filter(w => w.dueDate && new Date(w.dueDate) < new Date() && !['CLOSED','APPROVED'].includes(w.status)).length;
    const openPTWs        = DB.filter('permitsToWork', p => p.status === 'PENDING').length;
    const pendingPTWs     = PermitsToWork.all().filter(p => p.status === 'PENDING' || p.status === 'ISSUED').length;
    const unreadNotifs    = Notifications.unread().length;
    const syncPending     = (() => { try { return DB.filter('actionQueue', a => a.status === 'PENDING').length; } catch(e) { return 0; } })();

    // Recent incidents & defects
    const openIncidents   = DB.filter('incidents', i => i.status !== 'CLOSED').length;
    const stepTrend       = buildStepTrend(steps);

    const initials = u.fullName.split(' ').map(n => n[0]).slice(0,2).join('').toUpperCase();

    renderMain(`

    <!-- ── Hero Welcome ─────────────────────────────────────────────── -->
    <div class="dash-hero">
      <div class="dash-hero-left">
        <div class="dash-hero-avatar">${initials}
          <svg class="dash-holiday-hat" aria-hidden="true" viewBox="0 0 50 30" focusable="false">
            <path d="M7 21 C12 14 23 4 32 2 C35 8 39 14 45 20 Z" fill="#dc2626"/>
            <path d="M6 20 Q25 16 45 20 L46 25 Q25 22 5 25 Z" fill="#fff"/>
            <circle cx="32" cy="3" r="3" fill="#fff"/>
          </svg>
        </div>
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
      ${Auth.canDo('createWorkOrder') ? `<button class="quick-action-btn" data-csp-onclick="Router.navigate('/workorders')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
        New Work Order</button>` : ''}
      <button class="quick-action-btn" data-csp-onclick="Router.navigate('/dga')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12h18M3 6h18M3 18h18"/></svg>
        DGA Reading</button>
      <button class="quick-action-btn" data-csp-onclick="Router.navigate('/attendance')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
        Site Check-In</button>
      <button class="quick-action-btn" data-csp-onclick="Router.navigate('/ptw')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
        New PTW</button>
      <button class="quick-action-btn" data-csp-onclick="Router.navigate('/defects')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
        Log Defect</button>
      <button class="quick-action-btn" data-csp-onclick="Router.navigate('/reports')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
        Reports</button>
    </div>

    <!-- ── KPI Cards ────────────────────────────────────────────────── -->
    <div class="dash-kpi-grid">
      ${kpiCard('Total Projects', projects.length, `${activeProj} active`, Math.round(activeProj/(projects.length||1)*100), 'var(--brand-600)', '🏗️')}
      ${kpiCard('Transformers', transformers.length, `${transformers.filter(t=>t.status==='ENERGIZED').length} energized`, Math.round(transformers.filter(t=>t.status==='ENERGIZED').length / (transformers.length||1) * 100), 'var(--cyan-600)', '⚡')}
      ${kpiCard('Open Work Orders', activeWO, `${woCounts['PENDING_APPROVAL']||0} pending approval`, Math.round(activeWO/(workOrders.length||1)*100), 'var(--orange-600)', '📋')}
      ${kpiCard('Completed WOs', completedWOs, `${approvedWOs} approved · ${closedWOs} closed`, Math.round(completedWOs/(workOrders.length||1)*100), 'var(--green-600)', '✅')}
      ${kpiCard('Commissioning Steps', passedSteps, `${failedSteps} failed · ${pendingSteps} pending`, stepPct, failedSteps > 0 ? 'var(--red-500)' : 'var(--green-600)', '🔄')}
      ${kpiCard('Open Defects', openDefects, `${criticalDefects} critical`, criticalDefects > 0 ? Math.min(100, Math.round(criticalDefects/Math.max(openDefects,1)*100)) : 0, criticalDefects > 0 ? 'var(--red-500)' : 'var(--gray-400)', '⚠️')}
    </div>

    <!-- ── System Health ─────────────────────────────────────────────── -->
    <div class="card" style="margin-bottom:1.25rem">
      <div class="card-header">
        <h3>System Health</h3>
        <div style="display:flex;gap:.5rem">
          <button class="btn btn-ghost btn-sm" data-csp-onclick="Router.navigate('/notifications')">🔔 ${unreadNotifs > 0 ? `<span class="badge badge-red" style="font-size:.65rem">${unreadNotifs}</span>` : 'Notifications'}</button>
          ${Auth.canDo('createWorkOrder') ? `<button class="btn btn-primary btn-sm" data-csp-onclick="Router.navigate('/workorders')">+ New Work Order</button>` : ''}
        </div>
      </div>
      <div class="card-body">
        <div class="health-grid">
          ${healthItem('Overdue WOs',        overdueWOs,       overdueWOs > 0 ? 'warn' : 'ok',         '/workorders')}
          ${healthItem('Pending PTWs',       pendingPTWs,      pendingPTWs > 0 ? 'warn' : 'ok',        '/ptw')}
          ${healthItem('Open Incidents',     openIncidents,    openIncidents > 0 ? 'warn' : 'ok',      '/incidents')}
          ${healthItem('Critical Defects',   criticalDefects,  criticalDefects > 0 ? 'danger' : 'ok',  '/defects')}
          ${healthItem('Overdue Milestones', overdueMilestones,overdueMilestones > 0 ? 'warn' : 'ok',  '/schedule')}
          ${healthItem('Sync Queue',         syncPending,      syncPending > 5 ? 'warn' : 'ok',        '/sync')}
        </div>
      </div>
    </div>

    <!-- ── v5: Fleet Health Index (evidence-computed) ────────────────── -->
    ${(() => {
      const scored = transformers
        .map(t => ({ t, h: TransformerStandards.computeHealthIndex(t.id) }))
        .filter(x => x.h)
        .sort((a, b) => a.h.hi - b.h.hi);          // worst first
      if (!scored.length) return '';
      const BAND_COLOR = { VERY_GOOD: 'var(--green-600)', GOOD: 'var(--lime-600)',
                           CAUTION: 'var(--amber-700)', POOR: 'var(--orange-600)', CRITICAL: 'var(--red-600)' };
      return `
    <div class="card" style="margin-bottom:1.25rem">
      <div class="card-header">
        <h3>Fleet Health Index</h3>
        <span style="font-size:.72rem;color:var(--gray-500)">Computed from DGA (C57.104) · oil (IEC 60422) · tests · defects · age — worst first</span>
      </div>
      <div class="card-body">
        ${scored.slice(0, 8).map(({ t, h }) => `
          <div style="display:flex;align-items:center;gap:.75rem;padding:.4rem 0;border-bottom:1px solid var(--gray-100);cursor:pointer"
               data-csp-onclick="Router.navigate('/healthindex/${t.id}')"
               title="${h.factors.map(f => `${f.label}: ${f.score} (${f.evidence})`).join(' · ')}">
            <div style="min-width:110px;font-weight:600;font-size:.8rem">${t.tagNumber || t.serialNumber}</div>
            <div style="flex:1;height:8px;background:var(--gray-100);border-radius:99px;overflow:hidden">
              <div style="height:100%;width:${h.hi}%;background:${BAND_COLOR[h.band]};border-radius:99px"></div>
            </div>
            <div style="min-width:34px;text-align:right;font-weight:800;font-size:.85rem;color:${BAND_COLOR[h.band]}">${h.hi}</div>
            <div style="min-width:150px;font-size:.72rem;color:var(--gray-500)">${h.bandLabel.split(' — ')[0]} · ${h.confidence}% evidence</div>
          </div>`).join('')}
      </div>
    </div>`;
    })()}

    <!-- ── Overdue / Critical Action Items ─────────────────────────── -->
    ${(overdueWOList.length > 0 || expiredPTWList.length > 0 || critDefectList.length > 0) ? `
    <div class="card" style="margin-bottom:1.25rem;border-color:var(--red-200);background:var(--red-50)">
      <div class="card-header" style="border-bottom-color:var(--red-200)">
        <h3 style="color:var(--red-700)">🚨 Action Required</h3>
        <span style="font-size:.78rem;color:var(--red-600)">${overdueWOList.length + expiredPTWList.length + critDefectList.length} item${overdueWOList.length + expiredPTWList.length + critDefectList.length > 1 ? 's' : ''} need attention</span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:1rem;padding:1rem 1.25rem">

        ${overdueWOList.length > 0 ? `
        <div>
          <div style="font-size:.75rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--red-700);margin-bottom:.5rem">⏰ Overdue Work Orders</div>
          ${overdueWOList.map(w => {
            const t    = Transformers.find(w.transformerId);
            const days = Math.ceil((new Date() - new Date(w.dueDate)) / 86400000);
            return `<div style="display:flex;align-items:center;justify-content:space-between;
              padding:.45rem .6rem;background:white;border:1px solid var(--red-200);
              border-radius:6px;margin-bottom:.3rem;cursor:pointer"
              data-csp-onclick="Router.navigate('/workorders/${w.id}')">
              <div>
                <span style="font-weight:700;font-size:.84375rem;color:var(--gray-800)">${w.workOrderCode}</span>
                <span style="font-size:.75rem;color:var(--gray-500);margin-left:.35rem">${t?.tagNumber||'—'}</span>
              </div>
              <span class="badge badge-red" style="font-size:.68rem">${days}d overdue</span>
            </div>`;
          }).join('')}
        </div>` : ''}

        ${critDefectList.length > 0 ? `
        <div>
          <div style="font-size:.75rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--red-700);margin-bottom:.5rem">🔴 Critical Open Defects</div>
          ${critDefectList.map(d => {
            const wo = WorkOrders.find(d.workOrderId);
            return `<div style="display:flex;align-items:center;justify-content:space-between;
              padding:.45rem .6rem;background:white;border:1px solid var(--red-200);
              border-radius:6px;margin-bottom:.3rem;cursor:pointer"
              data-csp-onclick="Router.navigate('/defects/${d.workOrderId}')">
              <div>
                <span class="font-medium text-sm font-mono" style="color:var(--gray-800)">${d.defectCode}</span>
                <span style="font-size:.75rem;color:var(--gray-600);margin-left:.35rem">${(d.title||'').slice(0,30)}${d.title?.length>30?'…':''}</span>
              </div>
              <span class="badge badge-red" style="font-size:.68rem">CRITICAL</span>
            </div>`;
          }).join('')}
        </div>` : ''}

        ${expiredPTWList.length > 0 ? `
        <div>
          <div style="font-size:.75rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--red-700);margin-bottom:.5rem">🦺 Expired Permits</div>
          ${expiredPTWList.map(p => {
            const wo = WorkOrders.find(p.workOrderId);
            const days = Math.ceil((new Date() - new Date(p.validTo)) / 86400000);
            return `<div style="display:flex;align-items:center;justify-content:space-between;
              padding:.45rem .6rem;background:white;border:1px solid var(--red-200);
              border-radius:6px;margin-bottom:.3rem;cursor:pointer"
              data-csp-onclick="Router.navigate('/ptw/${p.workOrderId}')">
              <div>
                <span style="font-weight:700;font-size:.84375rem;color:var(--gray-800)">${p.permitNumber}</span>
                <span style="font-size:.75rem;color:var(--gray-500);margin-left:.35rem">${wo?.workOrderCode||'—'}</span>
              </div>
              <span class="badge badge-red" style="font-size:.68rem">${days}d expired</span>
            </div>`;
          }).join('')}
        </div>` : ''}

      </div>
    </div>` : ''}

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

    <!-- ── My Tasks ─────────────────────────────────────────────────── -->
    ${myTasks.length > 0 ? `
    <div class="card" style="margin-bottom:1.25rem">
      <div class="card-header">
        <h3>My Tasks</h3>
        <button class="btn btn-ghost btn-sm" data-csp-onclick="Router.navigate('/workorders')">View all →</button>
      </div>
      <div style="overflow-x:auto">
        <table class="data-table" style="margin:0">
          <thead><tr>
            <th>Work Order</th><th>Type</th><th>Transformer</th><th>Due</th><th>Status</th>
          </tr></thead>
          <tbody>
            ${myTasks.map(w => {
              const t   = Transformers.find(w.transformerId);
              const due = w.dueDate ? new Date(w.dueDate) : null;
              const overdue = due && due < new Date() && !['CLOSED','APPROVED'].includes(w.status);
              return `<tr style="cursor:pointer" data-csp-onclick="Router.navigate('/workorders/${w.id}')">
                <td><span style="font-weight:700;color:var(--brand-600)">${w.workOrderCode}</span></td>
                <td style="font-size:.8rem">${(w.type||'—').replace(/_/g,' ')}</td>
                <td style="font-size:.8rem;color:var(--gray-500)">${t ? t.tagNumber : '—'}</td>
                <td style="font-size:.8rem;color:${overdue ? 'var(--red-600)' : 'var(--gray-600)'}">
                  ${due ? (overdue ? '⚠ ' : '') + Fmt.date(w.dueDate) : '—'}
                </td>
                <td>${badge(w.status)}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>` : ''}

    <!-- ── DGA Alerts + Upcoming Milestones ──────────────────────────── -->
    ${(dgaAlerts.length > 0 || upcomingMilestones.length > 0) ? `
    <div style="display:grid;grid-template-columns:${dgaAlerts.length > 0 && upcomingMilestones.length > 0 ? '1fr 1fr' : '1fr'};gap:1.25rem;margin-bottom:1.25rem">

      ${dgaAlerts.length > 0 ? `
      <div class="card card-accent-red">
        <div class="card-header">
          <h3 style="color:var(--red-700)">⚡ DGA Alerts</h3>
          <button class="btn btn-ghost btn-sm" data-csp-onclick="Router.navigate('/dga')">View all →</button>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:.5rem;padding-top:.75rem">
          ${dgaAlerts.map(r => {
            const lvlColor = r.level >= 4 ? 'var(--red-600)' : r.level >= 3 ? 'var(--orange-600)' : 'var(--yellow-600)';
            const lvlLabel = r.level >= 4 ? 'CRITICAL' : r.level >= 3 ? 'HIGH' : 'ELEVATED';
            return `<div style="display:flex;align-items:center;justify-content:space-between;padding:.5rem .625rem;
              background:var(--red-50);border:1px solid var(--red-200);border-radius:var(--radius-md);cursor:pointer"
              data-csp-onclick="Router.navigate('/dga/${r.transformerId}')">
              <div>
                <div style="font-size:.84375rem;font-weight:700;color:var(--gray-800)">${r.transformer ? r.transformer.tagNumber : '—'}</div>
                <div style="font-size:.75rem;color:var(--gray-500)">${Fmt.date(r.sampledAt)} · TDCG ${r.tdcg} ppm</div>
              </div>
              <span class="badge" style="background:${lvlColor};color:#fff;font-size:.65rem">${lvlLabel}</span>
            </div>`;
          }).join('')}
        </div>
      </div>` : ''}

      ${upcomingMilestones.length > 0 ? `
      <div class="card card-accent-yellow">
        <div class="card-header">
          <h3>🎯 Upcoming Milestones</h3>
          <button class="btn btn-ghost btn-sm" data-csp-onclick="Router.navigate('/milestones')">View all →</button>
        </div>
        <div class="card-body" style="padding-top:.75rem">
          <div class="timeline" style="--tl-gap:.625rem">
            ${upcomingMilestones.map(m => {
              const due      = new Date(msDue(m));
              const today    = new Date();
              const daysLeft = Math.ceil((due - today) / 86400000);
              const isToday  = daysLeft <= 0;
              const isSoon   = daysLeft <= 2;
              return `<div class="timeline-item">
                <div class="timeline-dot ${isToday ? 'active' : isSoon ? 'warning' : 'pending'}"></div>
                <div class="timeline-body" style="padding-bottom:.5rem">
                  <div style="font-size:.84375rem;font-weight:700;color:var(--gray-800)">${m.title || 'Milestone'}</div>
                  <div style="font-size:.75rem;color:${isSoon ? 'var(--orange-600)' : 'var(--gray-400)'}">
                    ${isToday ? 'Due today' : `Due in ${daysLeft} day${daysLeft !== 1 ? 's' : ''}`} · ${Fmt.date(msDue(m))}
                  </div>
                </div>
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>` : ''}
    </div>` : ''}

    <!-- ── Two column: WO breakdown + Commissioning progress ────────── -->
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:1.25rem;margin-bottom:1.25rem">

      <!-- WO Status bars -->
      <div class="card">
        <div class="card-header">
          <h3>Work Order Status</h3>
          <button class="btn btn-ghost btn-sm" data-csp-onclick="Router.navigate('/workorders')">View all →</button>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:.5rem">
          <!-- Key operational highlights -->
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.5rem;margin-bottom:.25rem">
            ${[['ASSIGNED','Assigned','var(--blue-500)'],['IN_PROGRESS','In Progress','var(--brand-500)'],['PENDING_APPROVAL','Pending Approval','var(--yellow-600)']].map(([s,lbl,col]) => `
            <div style="text-align:center;padding:.5rem .25rem;background:var(--gray-50);border:1px solid var(--gray-200);border-radius:6px;border-top:3px solid ${col}">
              <div style="font-size:1.375rem;font-weight:800;color:var(--gray-900)">${woCounts[s]||0}</div>
              <div style="font-size:.68rem;font-weight:600;color:var(--gray-500);text-transform:uppercase;letter-spacing:.03em">${lbl}</div>
            </div>`).join('')}
          </div>
          <!-- Full status breakdown bars -->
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
              <div style="font-size:1.5rem;font-weight:800;color:var(--gray-900);letter-spacing:-.04em;line-height:1">${passedSteps}<span style="font-size:.9rem;font-weight:500;color:var(--gray-500)"> / ${steps.length}</span></div>
              <div style="font-size:.8125rem;color:var(--gray-500);margin-top:.2rem">steps completed</div>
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
        <button class="btn btn-ghost btn-sm" data-csp-onclick="Router.navigate('/transformers')">View all →</button>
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

    <!-- ── Warranty & Long-Storage Alerts ───────────────────────────── -->
    ${(warrantyAlerts.length > 0 || longStorageTransformers.length > 0) ? `
    <div style="display:grid;grid-template-columns:${warrantyAlerts.length > 0 && longStorageTransformers.length > 0 ? '1fr 1fr' : '1fr'};gap:1.25rem;margin-bottom:1.25rem">

      ${warrantyAlerts.length > 0 ? `
      <div class="card">
        <div class="card-header">
          <h3>🛡️ Warranty Status</h3>
          <button class="btn btn-ghost btn-sm" data-csp-onclick="Router.navigate('/warranty')">View all →</button>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:.4rem;padding-top:.75rem">
          ${warrantyAlerts.map(t => {
            const exp  = new Date(t.warrantyExpiryDate);
            const todayD = new Date();
            const daysLeft = Math.ceil((exp - todayD) / 86400000);
            const isExpired = daysLeft < 0;
            const isSoon    = !isExpired && daysLeft <= 30;
            const color     = isExpired ? 'var(--red-600)' : isSoon ? 'var(--orange-500)' : 'var(--yellow-600)';
            const label     = isExpired ? `Expired ${Math.abs(daysLeft)}d ago` : `Expires in ${daysLeft}d`;
            return `<div style="display:flex;align-items:center;justify-content:space-between;
              padding:.4rem .6rem;background:var(--gray-50);border:1px solid var(--gray-200);
              border-left:3px solid ${color};border-radius:6px;cursor:pointer"
              data-csp-onclick="Router.navigate('/transformers/${t.id}')">
              <div>
                <span style="font-weight:700;font-size:.84rem;color:var(--gray-800)">${t.tagNumber}</span>
                <span style="font-size:.75rem;color:var(--gray-500);margin-left:.35rem">${t.serialNumber||''}</span>
              </div>
              <span style="font-size:.75rem;font-weight:600;color:${color}">${label}</span>
            </div>`;
          }).join('')}
        </div>
      </div>` : ''}

      ${longStorageTransformers.length > 0 ? `
      <div class="card">
        <div class="card-header">
          <h3>⏳ Long-Duration Storage</h3>
          <span style="font-size:.75rem;color:var(--gray-500)">&gt; 90 days at site</span>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:.4rem;padding-top:.75rem">
          ${longStorageTransformers.map(t => {
            const daysSince = Math.floor((nowMs - new Date(t.arrivalDate).getTime()) / 86400000);
            const color     = daysSince > 180 ? 'var(--red-600)' : daysSince > 120 ? 'var(--orange-500)' : 'var(--yellow-600)';
            return `<div style="display:flex;align-items:center;justify-content:space-between;
              padding:.4rem .6rem;background:var(--amber-50);border:1px solid var(--amber-200);
              border-left:3px solid ${color};border-radius:6px;cursor:pointer"
              data-csp-onclick="Router.navigate('/transformers/${t.id}')">
              <div>
                <span style="font-weight:700;font-size:.84rem;color:var(--gray-800)">${t.tagNumber}</span>
                <span style="font-size:.75rem;color:var(--gray-500);margin-left:.35rem">${t.status?.replace(/_/g,' ')||''}</span>
              </div>
              <div style="text-align:right">
                <div style="font-size:.78rem;font-weight:700;color:${color}">${daysSince} days</div>
                <div style="font-size:.68rem;color:var(--gray-500)">since ${Fmt.date(t.arrivalDate)}</div>
              </div>
            </div>`;
          }).join('')}
          <div style="font-size:.75rem;color:var(--gray-500);padding:.2rem .2rem 0;margin-top:.15rem">
            Consider N₂/dry-air pressure checks &amp; moisture monitoring for stored units.
          </div>
        </div>
      </div>` : ''}

    </div>` : ''}

    <!-- ── Project Summary ──────────────────────────────────────────── -->
    ${projects.length > 0 ? `
    <div class="card" style="margin-bottom:1.25rem">
      <div class="card-header">
        <h3>Project Progress Summary</h3>
        <button class="btn btn-ghost btn-sm" data-csp-onclick="Router.navigate('/reports')">Full Report →</button>
      </div>
      <div class="card-body" style="display:flex;flex-direction:column;gap:.65rem;padding-top:.875rem">
        ${projects.slice(0,6).map(p => {
          const pTrans = transformers.filter(t => t.projectId === p.id);
          const pWOs   = workOrders.filter(w => pTrans.some(t => t.id === w.transformerId));
          const pSteps = steps.filter(s => pWOs.some(w => w.id === s.workOrderId));
          const pPass  = pSteps.filter(s => s.status === 'PASSED').length;
          const prog   = pSteps.length > 0 ? Math.round((pPass / pSteps.length) * 100) : 0;
          const pColor = prog === 100 ? 'var(--green-500)' : prog >= 60 ? 'var(--brand-500)' : prog >= 30 ? 'var(--orange-500)' : 'var(--gray-400)';
          return `
          <div style="cursor:pointer" data-csp-onclick="Router.navigate('/projects/${p.id}')">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.2rem">
              <div style="display:flex;align-items:center;gap:.5rem">
                ${badge(p.status)}
                <span style="font-size:.84375rem;font-weight:600;color:var(--gray-800)">${p.title}</span>
                <span style="font-size:.75rem;color:var(--gray-500)">${p.clientName}</span>
              </div>
              <span style="font-size:.8125rem;font-weight:700;color:${pColor}">${prog}%</span>
            </div>
            <div style="height:5px;background:var(--gray-100);border-radius:99px;overflow:hidden">
              <div style="height:100%;background:${pColor};border-radius:99px;width:${prog}%;transition:width .5s"></div>
            </div>
            <div style="font-size:.71875rem;color:var(--gray-500);margin-top:.15rem">${pPass} / ${pSteps.length} steps · ${pTrans.length} transformers</div>
          </div>`;
        }).join('')}
      </div>
    </div>` : ''}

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
                  data-csp-onclick="Router.navigate('/workorders/${w.id}')"
                  data-csp-onmouseenter="this.style.background='var(--brand-50)';this.style.borderColor='var(--brand-200)'"
                  data-csp-onmouseleave="this.style.background='var(--gray-50)';this.style.borderColor='var(--gray-200)'">
                  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.35rem">
                    <span style="font-size:.8125rem;font-weight:700;color:var(--gray-800)">${w.workOrderCode}</span>
                    ${badge(w.status)}
                  </div>
                  <div style="font-size:.75rem;color:var(--gray-500);margin-bottom:.5rem">${t ? t.tagNumber : '—'} · ${p ? p.projectCode : '—'}</div>
                  <div class="progress-bar-wrap" style="height:4px">
                    <div class="progress-bar" style="width:${woPct}%"></div>
                  </div>
                  <div style="font-size:.71875rem;color:var(--gray-500);margin-top:.25rem">${woPassed}/${woTotal} steps</div>
                </div>`;
              }).join('')}
        </div>
      </div>

      <!-- Recent Activity -->
      <div class="card">
        <div class="card-header">
          <h3>Recent Activity</h3>
          <button class="btn btn-ghost btn-sm" data-csp-onclick="Router.navigate('/audit')">View all →</button>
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
                    <div style="font-size:.71875rem;color:var(--gray-500);margin-top:.15rem">${fmtDateTime(a.occurredAt)}</div>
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
    return `<div class="health-item" style="cursor:pointer" data-csp-onclick="Router.navigate('${href}')"
      data-csp-onmouseenter="this.style.borderColor='var(--brand-300)'"
      data-csp-onmouseleave="this.style.borderColor='var(--color-border)'">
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
      <div style="font-size:.78125rem;color:var(--gray-500);margin-top:.2rem">${sub}</div>
    </div>`;
  }

  return { render };
})();
