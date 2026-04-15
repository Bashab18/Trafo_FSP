/**
 * app.js — Main application bootstrap for Transformer FSP
 */

/* ── Toast ────────────────────────────────────────────────────────────── */
function toast(msg, type = 'default', duration = 3200) {
  const tc = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  const icons = { success: '✓', error: '✕', danger: '✕', warning: '⚠', default: '●' };
  el.innerHTML = `<em class="toast-icon-pill">${icons[type] || '●'}</em><span style="flex:1">${msg}</span><button onclick="this.parentElement.remove()" style="background:none;border:none;cursor:pointer;opacity:.4;font-size:.875rem;padding:0;color:inherit;flex-shrink:0;transition:opacity .15s" onmouseenter="this.style.opacity='.8'" onmouseleave="this.style.opacity='.4'">✕</button>`;
  el.style.cursor = 'default';
  tc.appendChild(el);
  const timer = setTimeout(() => {
    el.style.animation = 'toastOut .28s ease forwards';
    setTimeout(() => el.remove(), 280);
  }, duration);
  el.addEventListener('click', () => { clearTimeout(timer); el.remove(); });
}

/* ── Modal ────────────────────────────────────────────────────────────── */
const Modal = {
  open(title, bodyHtml, size = '') {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-overlay').classList.remove('hidden');
    if (size === 'lg') document.getElementById('modal-box').classList.add('modal-lg');
    else document.getElementById('modal-box').classList.remove('modal-lg');
  },
  close() { document.getElementById('modal-overlay').classList.add('hidden'); },
  setBody(html) { document.getElementById('modal-body').innerHTML = html; },
};

/* ── Breadcrumb ───────────────────────────────────────────────────────── */
function setBreadcrumb(crumbs) {
  // crumbs: [{label, href?}]
  const bc = document.getElementById('breadcrumb');
  bc.innerHTML = crumbs.map((c, i) => {
    const last = i === crumbs.length - 1;
    if (last) return `<span class="bc-active">${c.label}</span>`;
    const click = c.href ? `Router.navigate('${c.href}')` : '';
    return `<span class="bc-link" onclick="${click}">${c.label}</span><span class="bc-sep">›</span>`;
  }).join('');
}

/* ── Screen toggling ──────────────────────────────────────────────────── */
const App = {
  showLogin() {
    document.getElementById('login-screen').classList.remove('hidden');
    document.getElementById('app-shell').classList.add('hidden');
  },
  showShell() {
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    App.renderSidebar();
    App.renderUserChip();
    Notifications.seedFromState();
    Notifications.updateBadge();
  },

  /* ── Sidebar ──────────────────────────────────────────────────────── */
  renderSidebar() {
    const u = Auth.currentUser();
    const hash = location.hash || '#/dashboard';

    const navItems = [
      // ── OVERVIEW ─────────────────────────────────────────────────────
      { section: 'Overview' },
      { label: 'Dashboard',    href: '/dashboard',   icon: iconDashboard(),  roles: null },
      { label: 'Projects',     href: '/projects',    icon: iconFolder(),     roles: null },
      { label: 'Transformers', href: '/transformers',icon: iconTransformer(),roles: null },
      { label: 'Work Orders',  href: '/workorders',  icon: iconWorkOrder(),  roles: null },

      // ── 1. TRANSPORT LOG ────────────────────────────────────────────────
      { section: 'Transport Log' },
      { label: 'Transport Log',    href: '/transportationlog',    icon: iconTransportLog(), roles: null },

      // ── 2. MAIN TANK RECEIPT INSPECTION ─────────────────────────────────
      { section: 'Main Tank Receipt Inspection' },
      { label: 'Receipt Insp.',    href: '/receiptinspection',    icon: iconReceiptInsp(),  roles: null },

      // ── 3. OIL RECEIPT AT SITE ──────────────────────────────────────────
      { section: 'Oil Receipt at Site' },
      { label: 'Oil Log',          href: '/oillog',               icon: iconOil(),          roles: null },
      { label: 'Oil Quality',      href: '/oilquality',           icon: iconOilQuality(),   roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR','THIRD_PARTY_INSPECTOR'] },
      { label: 'DGA Analysis',     href: '/dga',                  icon: iconChart(),        roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR','THIRD_PARTY_INSPECTOR'] },

      // ── 4. FOUNDATION CHECKS ────────────────────────────────────────────
      { section: 'Foundation Checks' },
      { label: 'Foundation Chk',   href: '/foundation-checks',    icon: iconFoundation(),   roles: null },

      // ── 5. MAIN TANK INTERNAL CHECKS ────────────────────────────────────
      { section: 'Main Tank Internal Checks' },
      { label: 'Tank Checks',      href: '/tank-checks',          icon: iconTankCheck(),    roles: null },

      // ── 6. PRE-ERECTION TESTS & CHECKS ──────────────────────────────────
      { section: 'Pre-Erection Tests & Checks' },
      { label: 'Bushing Tests',    href: '/bushingtest',          icon: iconBushing(),      roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR','THIRD_PARTY_INSPECTOR'] },
      { label: 'Cable Tests',      href: '/cabletests',           icon: iconCableTest(),    roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR','THIRD_PARTY_INSPECTOR'] },
      { label: 'Relay Tests',      href: '/relaytest',            icon: iconRelayTest(),    roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR','THIRD_PARTY_INSPECTOR'] },
      { label: 'Noise/Vib',        href: '/noisevib',             icon: iconNoiseVib(),     roles: null },

      // ── 7. ERECTION LOG ─────────────────────────────────────────────────
      { section: 'Erection Log' },
      { label: 'Erection Log',     href: '/erectionlog',          icon: iconErection(),     roles: null },

      // ── 8. PROTECTIVE DEVICE IR CHECKS ──────────────────────────────────
      { section: 'Protective Device IR Checks' },
      { label: 'Device IR Chk',    href: '/erectiondevicechecks', icon: iconDeviceIR(),     roles: null },

      // ── 9. T&P CHECKS FOR OIL ───────────────────────────────────────────
      { section: 'T&P Checks for Oil' },
      { label: 'T&P Checks',       href: '/tpchecks',             icon: iconTPCheck(),      roles: null },
      { label: 'T&P Inventory',    href: '/tandp-inventory',      icon: iconTools(),        roles: null },
      { label: 'Oil Treatment',    href: '/oiltreatment',         icon: iconOilTreat(),     roles: null },

      // ── 10. VACUUM PROCESSING ───────────────────────────────────────────
      { section: 'Vacuum Processing' },
      { label: 'Vacuum Proc.',     href: '/vacuumprocessing',     icon: iconVacuumProc(),   roles: null },

      // ── 11. VACUUM OIL FILLING & CIRCULATION ────────────────────────────
      { section: 'Vacuum Oil Filling & Circulation' },
      { label: 'Short Circuit',    href: '/shortcircuit',         icon: iconShortCircuit(), roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR','THIRD_PARTY_INSPECTOR'] },
      { label: 'Partial Discharge',href: '/pdtest',               icon: iconPD(),           roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR','THIRD_PARTY_INSPECTOR'] },
      { label: 'Dielectric Tests', href: '/dielectrictest',       icon: iconDielectric(),   roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR','THIRD_PARTY_INSPECTOR'] },

      // ── 12. PRE-COMMISSIONING TESTS ─────────────────────────────────────
      { section: 'Pre-Commissioning Tests' },
      { label: 'Pre-Comm Tests',   href: '/precommtests',          icon: iconPreCommTest(), roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR','THIRD_PARTY_INSPECTOR'] },
      { label: 'Protection Stgs.', href: '/protectionsettings',    icon: iconProtection(),  roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR','THIRD_PARTY_INSPECTOR'] },
      { label: 'Loading Guide',    href: '/loadingguide',          icon: iconLoadingGuide(),roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR'] },
      { label: 'Efficiency Calc',  href: '/efficiencycalc',        icon: iconEfficiency(),  roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR'] },
      { label: 'Calibration',      href: '/calibration',           icon: iconCalib(),       roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR'] },

      // ── 13. COMMISSIONING CHECKLIST ─────────────────────────────────────
      { section: 'Commissioning Checklist' },
      { label: 'Comm Checklist',   href: '/commissioningchecklist',icon: iconCommCheck(),   roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR'] },

      // ── 14. CHARGING CLEARANCE ───────────────────────────────────────────
      { section: 'Charging Clearance' },
      { label: 'Charging Gate',    href: '/charging-clearances',  icon: iconCharging(),     roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR'] },

      // ── 15. POST-CHARGING CHECKS & OIL TESTS ────────────────────────────
      { section: 'Post-Charging Checks & Oil Tests' },
      { label: 'Post-Charging',    href: '/post-charging',        icon: iconPostCharge(),   roles: null },
      { label: 'Health Index',     href: '/healthindex',          icon: iconHealth(),       roles: null },
      { label: 'Insulation Life',  href: '/insulationaging',      icon: iconInsulation(),   roles: null },
      { label: 'Tap Changer',      href: '/tapchanger',           icon: iconTapChanger(),   roles: null },

      // ── 16. POST-COMMISSIONING LOG ───────────────────────────────────────
      { section: 'Post-Commissioning Log' },
      { label: 'Post-Comm Log',    href: '/postcommissioninglog', icon: iconPostComm(),     roles: null },
      { label: 'Load Profile',     href: '/loadprofile',          icon: iconLoadProfile(),  roles: null },
      { label: 'Energy Meter',     href: '/energymeter',          icon: iconEnergy(),       roles: null },
      { label: 'Thermal Img',      href: '/thermal',              icon: iconThermal(),      roles: null },
      { label: 'Sensors',          href: '/sensors',              icon: iconSensor(),       roles: null },
      { label: 'Weather Log',      href: '/weatherlog',           icon: iconWeather(),      roles: null },
      { label: 'Performance',      href: '/performancereport',    icon: iconPerformance(),  roles: null },
      { label: 'Handover Rpt',     href: '/handoverreport',       icon: iconHandover(),     roles: ['ADMIN','HQ_MANAGER'] },

      // ── SAFETY & PERMITS ─────────────────────────────────────────────
      { section: 'Safety & Permits' },
      { label: 'Permits (PTW)', href: '/ptw',            icon: iconShield(),    roles: ['ADMIN','SAFETY_OFFICER','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR'] },
      { label: 'Risk Assess.',  href: '/riskassessment', icon: iconRisk(),      roles: ['ADMIN','SAFETY_OFFICER','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR'] },
      { label: 'Hot Work',      href: '/hotwork',        icon: iconHotWork(),   roles: ['ADMIN','SAFETY_OFFICER','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR'] },
      { label: 'LOTO',          href: '/loto',           icon: iconLock(),      roles: ['ADMIN','SAFETY_OFFICER','MANUFACTURER_ENGINEER','QA_INSPECTOR'] },
      { label: 'Incidents',     href: '/incidents',      icon: iconIncident(),  roles: ['ADMIN','SAFETY_OFFICER','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR'] },
      { label: 'Toolbox Talk',  href: '/toolboxtalk',    icon: iconTBT(),       roles: ['ADMIN','SAFETY_OFFICER','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR'] },
      { label: 'Env Gates',     href: '/envgates',       icon: iconGate(),      roles: null },

      // ── SITE OPERATIONS ───────────────────────────────────────────────
      { section: 'Site Operations' },
      { label: 'Signatures',    href: '/signatures',     icon: iconSign(),      roles: null },
      { label: 'Defects',       href: '/defects',        icon: iconDefect(),    roles: null },
      { label: 'Punch List',    href: '/punchlist',      icon: iconPunch(),     roles: null },
      { label: 'Photo Log',     href: '/photolog',       icon: iconPhoto(),     roles: null },
      { label: 'Shift Handover',href: '/shifthandover',  icon: iconShift(),     roles: null },
      { label: 'Visitors',      href: '/visitors',       icon: iconVisitor(),   roles: null },
      { label: 'Attendance',    href: '/attendance',     icon: iconAttend(),    roles: null },
      { label: 'Deviations',    href: '/deviations',     icon: iconDeviation(), roles: null },
      { label: 'Alarms',        href: '/alarmmanager',   icon: iconAlarm(),     roles: null },

      // ── ASSETS & RESOURCES ───────────────────────────────────────────
      { section: 'Assets & Resources' },
      { label: 'Spare Parts',    href: '/spareparts',      icon: iconSpares(),      roles: null },
      { label: 'Materials',      href: '/materials',       icon: iconMaterial(),    roles: null },
      { label: 'Procurement',    href: '/procurement',     icon: iconProcurement(), roles: ['ADMIN','HQ_MANAGER'] },
      { label: 'Equipment',      href: '/equipment',       icon: iconEquipment(),   roles: null },
      { label: 'QR Manager',     href: '/qrmanager',       icon: iconQR(),          roles: null },
      { label: 'Warranty',       href: '/warranty',        icon: iconWarranty(),    roles: null },
      { label: 'Substation',     href: '/substation',      icon: iconSubstation(),  roles: null },

      // ── REPORTING & ANALYTICS ─────────────────────────────────────────
      { section: 'Reporting & Analytics' },
      { label: 'Reports',       href: '/reports',          icon: iconReport(),     roles: null },
      { label: 'Daily Reports', href: '/dailyreport',      icon: iconDiary(),      roles: null },
      { label: 'Milestones',    href: '/milestones',       icon: iconMilestone(),  roles: null },
      { label: 'WCC',           href: '/workcertificate',  icon: iconCertificate(),roles: null },
      { label: 'Cost Tracker',  href: '/costtracker',      icon: iconCost(),       roles: ['ADMIN','HQ_MANAGER'] },
      { label: 'Failure RCA',   href: '/failureanalysis',  icon: iconRCA(),        roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR'] },

      // ── ADMINISTRATION ────────────────────────────────────────────────
      { section: 'Administration' },
      { label: 'Users',         href: '/users',           icon: iconUsers(),       roles: ['ADMIN', 'HQ_MANAGER'] },
      { label: 'Audit Trail',   href: '/audit',           icon: iconAudit(),       roles: ['ADMIN','HQ_MANAGER','SAFETY_OFFICER'] },
      { label: 'Templates',     href: '/templates',       icon: iconTemplate(),    roles: ['ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER'] },
      { label: 'Documents',     href: '/documents',       icon: iconDocument(),    roles: null },
      { label: 'Training',      href: '/training',        icon: iconTraining(),    roles: ['ADMIN','HQ_MANAGER','SAFETY_OFFICER'] },
      { label: 'Contacts',      href: '/contacts',        icon: iconContact(),     roles: null },
      { label: 'Schedule',      href: '/schedule',        icon: iconSchedule(),    roles: null },
      { label: 'Notifications', href: '/notifications',   icon: iconBell(),        roles: null },
      { label: 'Sync Queue',    href: '/sync',            icon: iconSync(),        roles: null },
      { label: 'Settings',      href: '/settings',        icon: iconSettings(),    roles: null },
    ];

    // Build section groups (filter by role)
    const sections = [];
    let sec = null;
    navItems.forEach(item => {
      if (item.section) {
        sec = { label: item.section, key: item.section.replace(/[\s&/]+/g,'_').toLowerCase(), items: [] };
        sections.push(sec);
      } else if (sec) {
        if (!item.roles || Auth.can(item.roles)) sec.items.push(item);
      }
    });

    const collapsed = JSON.parse(localStorage.getItem('tfsp_nav_collapsed') || '{}');
    const chevron = (open) => `<svg class="nav-chevron${open?' open':''}" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;

    // Workflow step metadata — step number + accent colour
    const SECTION_META = {
      'transport_log':                        { step: 1,  color: '#38bdf8' },
      'main_tank_receipt_inspection':         { step: 2,  color: '#34d399' },
      'oil_receipt_at_site':                  { step: 3,  color: '#fbbf24' },
      'foundation_checks':                    { step: 4,  color: '#fb923c' },
      'main_tank_internal_checks':            { step: 5,  color: '#f87171' },
      'pre-erection_tests_checks':            { step: 6,  color: '#a78bfa' },
      'erection_log':                         { step: 7,  color: '#c084fc' },
      'protective_device_ir_checks':          { step: 8,  color: '#f472b6' },
      't_p_checks_for_oil':                   { step: 9,  color: '#60a5fa' },
      'vacuum_processing':                    { step: 10, color: '#2dd4bf' },
      'vacuum_oil_filling_circulation':       { step: 11, color: '#4ade80' },
      'pre-commissioning_tests':              { step: 12, color: '#818cf8' },
      'commissioning_checklist':              { step: 13, color: '#22d3ee' },
      'charging_clearance':                   { step: 14, color: '#e879f9' },
      'post-charging_checks_oil_tests':       { step: 15, color: '#facc15' },
      'post-commissioning_log':               { step: 16, color: '#86efac' },
    };

    const nav = document.getElementById('sidebar-nav');
    nav.innerHTML = `
      <div class="nav-search-wrap">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input type="text" class="nav-search" id="nav-search-input" placeholder="Search menu…" autocomplete="off" spellcheck="false">
      </div>
      ${sections.map(s => {
        if (!s.items.length) return '';
        const isOpen = !collapsed[s.key];
        const meta = SECTION_META[s.key];
        const stepClass = meta ? ' nav-section-step' : '';
        const colorAttr = meta ? ` style="--sec-color:${meta.color}"` : '';
        const badge = meta
          ? `<span class="nav-step-badge" style="background:${meta.color}">${meta.step}</span>`
          : '';
        const divider = s.key === 'safety_permits' ? '<div class="nav-divider"></div>' : '';
        return `${divider}
          <div class="nav-section-toggle${stepClass}" onclick="App.toggleNavSection('${s.key}')"${colorAttr}>
            <span class="nav-section-label">${badge}${s.label}</span>
            ${chevron(isOpen)}
          </div>
          <div class="nav-section-items${isOpen ? '' : ' nav-section-closed'}${meta ? ' nav-section-items-step' : ''}"${colorAttr}>
            ${s.items.map(item => {
              const active = hash === '#' + item.href ? ' active' : '';
              return `<div class="nav-item${active}" onclick="Router.navigate('${item.href}')">
                <span class="nav-icon">${item.icon}</span>
                <span class="nav-label">${item.label}</span>
              </div>`;
            }).join('')}
          </div>`;
      }).join('')}`;

    const inp = document.getElementById('nav-search-input');
    if (inp) inp.addEventListener('input', e => App.filterNav(e.target.value.trim().toLowerCase()));
  },

  updateNavActive() {
    const hash = location.hash || '#/dashboard';
    document.querySelectorAll('#sidebar-nav .nav-item').forEach(el => {
      const m = el.getAttribute('onclick')?.match(/Router\.navigate\('([^']+)'\)/);
      if (m) el.classList.toggle('active', hash === '#' + m[1]);
    });
    // Auto-expand section containing the active item
    document.querySelectorAll('#sidebar-nav .nav-section-items').forEach(sec => {
      if (sec.querySelector('.nav-item.active')) sec.classList.remove('nav-section-closed');
    });
  },

  toggleNavSection(key) {
    const collapsed = JSON.parse(localStorage.getItem('tfsp_nav_collapsed') || '{}');
    collapsed[key] = !collapsed[key];
    localStorage.setItem('tfsp_nav_collapsed', JSON.stringify(collapsed));
    App.renderSidebar();
  },

  filterNav(q) {
    if (!q) { App.renderSidebar(); return; }
    // When filtering: expand all sections, show matching items only
    document.querySelectorAll('#sidebar-nav .nav-section-items').forEach(s => s.classList.remove('nav-section-closed'));
    document.querySelectorAll('#sidebar-nav .nav-item').forEach(el => {
      const label = (el.querySelector('.nav-label')?.textContent || '').toLowerCase();
      el.style.display = label.includes(q) ? '' : 'none';
    });
    // Hide empty section headers
    document.querySelectorAll('#sidebar-nav .nav-section-toggle').forEach(toggle => {
      const body = toggle.nextElementSibling;
      const hasVisible = body && [...body.querySelectorAll('.nav-item')].some(el => el.style.display !== 'none');
      toggle.style.display = hasVisible ? '' : 'none';
    });
  },

  renderUserChip() {
    const u = Auth.currentUser();
    if (!u) return;
    const initials = u.fullName.split(' ').map(n => n[0]).slice(0,2).join('').toUpperCase();
    document.getElementById('user-chip').innerHTML = `
      <div class="user-avatar">${initials}</div>
      <div class="user-info">
        <div class="user-name">${u.fullName}</div>
        <div class="user-role">${roleLabel(u.role)}</div>
      </div>`;
    // Topbar avatar
    const ta = document.getElementById('topbar-avatar');
    if (ta) {
      ta.textContent = initials;
      ta.title = `${u.fullName} — ${roleLabel(u.role)}`;
    }
  },
};

/* ── SVG Icons ────────────────────────────────────────────────────────── */
const svgAttr = 'width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
function iconDashboard()   { return `<svg ${svgAttr}><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>`; }
function iconFolder()      { return `<svg ${svgAttr}><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/></svg>`; }
function iconTransformer() { return `<svg ${svgAttr}><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2"/><line x1="12" y1="12" x2="12" y2="16"/><line x1="10" y1="14" x2="14" y2="14"/></svg>`; }
function iconWorkOrder()   { return `<svg ${svgAttr}><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`; }
function iconShield()      { return `<svg ${svgAttr}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`; }
function iconChart()       { return `<svg ${svgAttr}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`; }
function iconUsers()       { return `<svg ${svgAttr}><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>`; }
function iconAudit()       { return `<svg ${svgAttr}><path d="M12 22s-8-4.5-8-11.8A8 8 0 0112 2a8 8 0 018 8.2c0 7.3-8 11.8-8 11.8z"/><circle cx="12" cy="10" r="3"/></svg>`; }
function iconPlus()        { return `<svg ${svgAttr}><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`; }
function iconEdit()        { return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`; }
function iconTrash()       { return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a1 1 0 011-1h4a1 1 0 011 1v2"/></svg>`; }
function iconEye()         { return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`; }
function iconCheck()       { return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>`; }
function iconSign()        { return `<svg ${svgAttr}><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`; }
function iconSensor()      { return `<svg ${svgAttr}><path d="M3.27 6.96A10 10 0 0113 2c5.52 0 10 4.48 10 10s-4.48 10-10 10c-3.69 0-6.92-2-8.73-5"/><circle cx="13" cy="12" r="2"/></svg>`; }
function iconSync()        { return `<svg ${svgAttr}><polyline points="1 4 1 10 7 10"/><polyline points="23 20 23 14 17 14"/><path d="M20.49 9A9 9 0 005.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 013.51 15"/></svg>`; }
function iconSettings()    { return `<svg ${svgAttr}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>`; }
function iconGate()      { return `<svg ${svgAttr}><path d="M12 22s-8-4.5-8-11.8A8 8 0 0112 2a8 8 0 018 8.2c0 7.3-8 11.8-8 11.8z"/><circle cx="12" cy="10" r="3"/></svg>`; }
function iconLock()      { return `<svg ${svgAttr}><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>`; }
function iconReport()    { return `<svg ${svgAttr}><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/></svg>`; }
function iconTemplate()  { return `<svg ${svgAttr}><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="3" y1="9" x2="21" y2="9"/></svg>`; }
function iconBell()      { return `<svg ${svgAttr}><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>`; }
function iconDefect()    { return `<svg ${svgAttr}><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`; }
function iconIncident()  { return `<svg ${svgAttr}><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`; }
function iconOil()       { return `<svg ${svgAttr}><path d="M12 2v6l3 3-3 3v4a7 7 0 01-7-7c0-3.87 3.13-7 7-7z"/><path d="M12 2v6l-3 3 3 3v4a7 7 0 007-7c0-3.87-3.13-7-7-7z"/></svg>`; }
function iconCalib()     { return `<svg ${svgAttr}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/><circle cx="22" cy="5" r="3" fill="currentColor" stroke="none" opacity=".4"/></svg>`; }
function iconContact()   { return `<svg ${svgAttr}><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="23" y1="11" x2="17" y2="11"/><line x1="20" y1="8" x2="20" y2="14"/></svg>`; }
function iconSchedule()  { return `<svg ${svgAttr}><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="8" y1="14" x2="16" y2="14"/></svg>`; }
function iconRisk()      { return `<svg ${svgAttr}><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><circle cx="12" cy="17" r=".5" fill="currentColor"/></svg>`; }
function iconPunch()     { return `<svg ${svgAttr}><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>`; }
function iconMaterial()  { return `<svg ${svgAttr}><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/></svg>`; }
function iconDiary()     { return `<svg ${svgAttr}><path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z"/></svg>`; }
function iconDocument()  { return `<svg ${svgAttr}><path d="M13 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V9z"/><polyline points="13 2 13 9 20 9"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="12" y2="17"/></svg>`; }
function iconTraining()  { return `<svg ${svgAttr}><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`; }
function iconHotWork()   { return `<svg ${svgAttr}><path d="M8.5 14.5A2.5 2.5 0 0011 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 01-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 002.5 2.5z"/></svg>`; }
function iconTBT()       { return `<svg ${svgAttr}><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>`; }
function iconShift()     { return `<svg ${svgAttr}><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/></svg>`; }
function iconVisitor()   { return `<svg ${svgAttr}><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/></svg>`; }
function iconMilestone() { return `<svg ${svgAttr}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`; }
function iconCost()        { return `<svg ${svgAttr}><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>`; }
function iconTapChanger()  { return `<svg ${svgAttr}><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg>`; }
function iconThermal()     { return `<svg ${svgAttr}><path d="M14 14.76V3.5a2.5 2.5 0 00-5 0v11.26a4.5 4.5 0 105 0z"/></svg>`; }
function iconEnergy()      { return `<svg ${svgAttr}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`; }
function iconHealth()      { return `<svg ${svgAttr}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`; }
function iconPhoto()       { return `<svg ${svgAttr}><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`; }
function iconCertificate() { return `<svg ${svgAttr}><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/></svg>`; }
function iconRelayTest()  { return `<svg ${svgAttr}><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M2 12h3M19 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12"/></svg>`; }
function iconNoiseVib()   { return `<svg ${svgAttr}><path d="M2 12h2l3-8 4 16 3-8 2 4h6"/></svg>`; }
function iconEquipment()  { return `<svg ${svgAttr}><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>`; }
function iconProcurement(){ return `<svg ${svgAttr}><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 01-8 0"/></svg>`; }
function iconQR()         { return `<svg ${svgAttr}><rect x="3" y="3" width="5" height="5" rx="1"/><rect x="16" y="3" width="5" height="5" rx="1"/><rect x="3" y="16" width="5" height="5" rx="1"/><path d="M21 16h-3v3m0-6h-3v3M16 21h2m-8-2v2m0-5v-1m5 0v1"/></svg>`; }
function iconAlarm()      { return `<svg ${svgAttr}><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/><line x1="12" y1="2" x2="12" y2="4"/></svg>`; }
function iconRCA()        { return `<svg ${svgAttr}><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/><path d="M9 9l6 6M15 9l-6 6"/></svg>`; }
function iconInsulation() { return `<svg ${svgAttr}><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>`; }
function iconSpares()     { return `<svg ${svgAttr}><circle cx="12" cy="12" r="3"/><path d="M19.07 4.93l-2.83 2.83M4.93 4.93l2.83 2.83M19.07 19.07l-2.83-2.83M4.93 19.07l2.83-2.83M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>`; }
function iconLoadProfile(){ return `<svg ${svgAttr}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/><line x1="6" y1="20" x2="18" y2="20"/></svg>`; }
function iconWeather()    { return `<svg ${svgAttr}><path d="M17.5 19H9a7 7 0 113.75-12.97A5.5 5.5 0 1117.5 19z"/></svg>`; }
function iconWarranty()    { return `<svg ${svgAttr}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>`; }
function iconCableTest()   { return `<svg ${svgAttr}><path d="M13 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V9z"/><polyline points="13 2 13 9 20 9"/><path d="M9 15l2 2 4-4"/></svg>`; }
function iconOilTreat()    { return `<svg ${svgAttr}><path d="M12 2v6l3 3-3 3v4"/><path d="M9 5H5v14h14V5h-4"/><circle cx="12" cy="14" r="2"/></svg>`; }
function iconErection()    { return `<svg ${svgAttr}><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="3" y1="20" x2="21" y2="20"/></svg>`; }
function iconTransportLog(){ return `<svg ${svgAttr}><rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`; }
function iconReceiptInsp() { return `<svg ${svgAttr}><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>`; }
function iconVacuumProc()  { return `<svg ${svgAttr}><circle cx="12" cy="12" r="10"/><path d="M8 12h8M12 8v8"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>`; }
function iconTPCheck()     { return `<svg ${svgAttr}><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>`; }
function iconDeviceIR()    { return `<svg ${svgAttr}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`; }
function iconPreCommTest() { return `<svg ${svgAttr}><path d="M9 3H5a2 2 0 00-2 2v4m6-6h10a2 2 0 012 2v4M9 3v11m0 0h10m-10 0a2 2 0 002 2h6a2 2 0 002-2M9 14H5a2 2 0 01-2-2V5"/><polyline points="17 8 12 13 9.5 10.5"/></svg>`; }
function iconCommCheck()   { return `<svg ${svgAttr}><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`; }
function iconPostComm()    { return `<svg ${svgAttr}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/><path d="M16 12a4 4 0 11-8 0"/></svg>`; }
function iconHandover()    { return `<svg ${svgAttr}><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 15h6M9 11h6M9 18h4"/></svg>`; }
function iconPerformance() { return `<svg ${svgAttr}><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>`; }
function iconSubstation()  { return `<svg ${svgAttr}><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/><line x1="7" y1="8" x2="7" y2="13"/><line x1="12" y1="6" x2="12" y2="13"/><line x1="17" y1="8" x2="17" y2="13"/></svg>`; }
function iconTankCheck()   { return `<svg ${svgAttr}><path d="M2 7h20v13a2 2 0 01-2 2H4a2 2 0 01-2-2V7z"/><path d="M6 7V4a2 2 0 012-2h8a2 2 0 012 2v3"/><polyline points="9 12 11 14 15 10"/></svg>`; }
function iconFoundation()  { return `<svg ${svgAttr}><rect x="2" y="16" width="20" height="4" rx="1"/><line x1="6" y1="16" x2="6" y2="10"/><line x1="12" y1="16" x2="12" y2="8"/><line x1="18" y1="16" x2="18" y2="10"/><line x1="4" y1="10" x2="8" y2="10"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="16" y1="10" x2="20" y2="10"/></svg>`; }
function iconCharging()    { return `<svg ${svgAttr}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/><polyline points="9 12 11 14 15 10" stroke-width="1.5"/></svg>`; }
function iconPostCharge()  { return `<svg ${svgAttr}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/><line x1="2" y1="20" x2="22" y2="20" opacity=".5"/></svg>`; }
function iconTools()       { return `<svg ${svgAttr}><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>`; }
function iconDeviation()   { return `<svg ${svgAttr}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/><line x1="6" y1="2" x2="18" y2="22" stroke-width="1.5" opacity=".5"/></svg>`; }
function iconAttend()      { return `<svg ${svgAttr}><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/><line x1="20" y1="16" x2="20" y2="21"/><line x1="23" y1="18.5" x2="17" y2="18.5"/></svg>`; }
// Standards Testing icons
function iconPD()          { return `<svg ${svgAttr}><circle cx="12" cy="12" r="2"/><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4"/><path d="M8 12a4 4 0 004-4"/></svg>`; }
function iconDielectric()  { return `<svg ${svgAttr}><path d="M13 2l-2 6h6l-7 14"/><path d="M5 12h3M16 12h3"/></svg>`; }
function iconBushing()     { return `<svg ${svgAttr}><rect x="9" y="2" width="6" height="10" rx="1"/><path d="M9 8h6M12 12v10M9 22h6"/><circle cx="12" cy="18" r="2" fill="none"/></svg>`; }
function iconShortCircuit(){ return `<svg ${svgAttr}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/><line x1="3" y1="3" x2="21" y2="21" stroke-width="1.5" opacity=".4"/></svg>`; }
function iconLoadingGuide(){ return `<svg ${svgAttr}><path d="M14 14.76V3.5a2.5 2.5 0 00-5 0v11.26a4.5 4.5 0 105 0z"/><line x1="5" y1="8" x2="8" y2="8"/><line x1="5" y1="12" x2="8" y2="12"/></svg>`; }
function iconOilQuality()  { return `<svg ${svgAttr}><path d="M12 2C6.48 2 4 7 4 12c0 4.42 3.58 8 8 8s8-3.58 8-8c0-5-2.48-10-8-10z"/><polyline points="9 12 11 14 15 10"/></svg>`; }
function iconProtection()  { return `<svg ${svgAttr}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`; }
function iconEfficiency()  { return `<svg ${svgAttr}><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><line x1="7" y1="21" x2="7" y2="18"/><line x1="12" y1="21" x2="12" y2="15"/><line x1="17" y1="21" x2="17" y2="12"/></svg>`; }

/* ── Render main content ──────────────────────────────────────────────── */
function renderMain(html) {
  const mc = document.getElementById('main-content');
  // Show top progress bar
  const pp = document.getElementById('page-progress');
  if (pp) { pp.classList.add('running'); setTimeout(() => pp.classList.remove('running'), 400); }
  mc.innerHTML = html;
  // Trigger page-enter animation
  mc.classList.remove('page-entering');
  void mc.offsetWidth; // force reflow
  mc.classList.add('page-entering');
  App.updateNavActive();
  // Scroll to top on navigation
  mc.scrollTop = 0;
}

/* ── Loading skeleton helper ───────────────────────────────────────────── */
function renderSkeleton(rows = 5, cols = 4) {
  const headerCols = Array.from({ length: cols }, () =>
    `<th><div class="skeleton skeleton-text" style="width:${50 + Math.random()*40}%"></div></th>`
  ).join('');
  const bodyRows = Array.from({ length: rows }, () => {
    const cells = Array.from({ length: cols }, () =>
      `<td><div class="skeleton skeleton-text" style="width:${40 + Math.random()*50}%"></div></td>`
    ).join('');
    return `<tr>${cells}</tr>`;
  }).join('');
  return `
    <div class="page-header" style="margin-bottom:1.25rem">
      <div><div class="skeleton skeleton-title"></div></div>
      <div class="skeleton skeleton-btn"></div>
    </div>
    <div class="table-wrap">
      <table><thead><tr>${headerCols}</tr></thead><tbody>${bodyRows}</tbody></table>
    </div>`;
}

/* ── Routes ───────────────────────────────────────────────────────────── */
Router.register('dashboard',                    ()          => ViewDashboard.render());
Router.register('projects',                     ()          => ViewProjects.render());
Router.register('projects/:id',                 ({id})      => ViewProjects.renderDetail(id));
Router.register('transformers',                 ()          => ViewTransformers.renderAll());
Router.register('projects/:pid/transformers/:id', ({pid,id})=> ViewTransformers.renderDetail(id, pid));
Router.register('workorders',                   ()          => ViewWorkOrders.renderAll());
Router.register('workorders/:id',               ({id})      => ViewWorkOrders.renderDetail(id));
Router.register('workorders/:id/steps/:sid',    ({id,sid})  => ViewCommissioning.renderStep(id, sid));
Router.register('users',                        ()          => ViewUsers.render());
Router.register('audit',                        ()          => ViewAudit.render());
Router.register('dga',                          ()          => ViewDGA.render());
Router.register('dga/:tid',                     ({tid})     => ViewDGA.render(tid));
Router.register('ptw',                          ()          => ViewPTW.render());
Router.register('ptw/:woid',                    ({woid})    => ViewPTW.renderForWorkOrder(woid));
Router.register('signatures',                   ()          => ViewSignatures.render(null));
Router.register('signatures/:woid',             ({woid})    => ViewSignatures.render(woid));
Router.register('sensors',                      ()          => ViewSensors.render());
Router.register('sensors/:tid',                 ({tid})     => ViewSensors.render(tid));
Router.register('sync',                         ()          => ViewSync.render());
Router.register('settings',                     ()          => ViewSettings.render());
Router.register('envgates',   ()          => ViewEnvGates.render());
Router.register('loto',       ()          => ViewLOTO.render());
Router.register('loto/:pid',  ({pid})     => ViewLOTO.render(pid));
Router.register('reports',    ()          => ViewReports.render());
Router.register('templates',  ()          => ViewTemplates.render());
Router.register('notifications',            ()          => ViewNotifications.render());
Router.register('defects',                  ()          => ViewDefects.render());
Router.register('defects/:woid',            ({woid})    => ViewDefects.render(woid));
Router.register('incidents',                ()          => ViewIncidents.render());
Router.register('oillog',                   ()          => ViewOilLog.render());
Router.register('oillog/:tid',              ({tid})     => ViewOilLog.render(tid));
Router.register('calibration',              ()          => ViewCalibration.render());
Router.register('contacts',                 ()          => ViewContacts.render());
Router.register('contacts/:pid',            ({pid})     => ViewContacts.render(pid));
Router.register('schedule',                 ()          => ViewSchedule.render());
Router.register('schedule/:pid',            ({pid})     => ViewSchedule.render(pid));
Router.register('riskassessment',           ()          => ViewRiskAssessment.render());
Router.register('riskassessment/:woid',     ({woid})    => ViewRiskAssessment.render(woid));
Router.register('riskassessment/detail/:id',({id})      => ViewRiskAssessment.renderDetail(id));
Router.register('punchlist',                ()          => ViewPunchList.render());
Router.register('punchlist/:woid',          ({woid})    => ViewPunchList.render(woid));
Router.register('materials',                ()          => ViewMaterials.render());
Router.register('dailyreport',              ()          => ViewDailyReport.render());
Router.register('dailyreport/:pid',         ({pid})     => ViewDailyReport.render(pid));
Router.register('dailyreport/view/:id',     ({id})      => ViewDailyReport.renderDetail(id));
Router.register('documents',                ()          => ViewDocuments.render());
Router.register('training',                 ()          => ViewTraining.render());
Router.register('shifthandover',            ()          => ViewShiftHandover.render());
Router.register('shifthandover/:pid',       ({pid})     => ViewShiftHandover.render(pid));
Router.register('shifthandover/view/:id',   ({id})      => ViewShiftHandover.renderDetail(id));
Router.register('costtracker',              ()          => ViewCostTracker.render());
Router.register('costtracker/:pid',         ({pid})     => ViewCostTracker.render(pid));
Router.register('milestones',               ()          => ViewMilestones.render());
Router.register('milestones/:pid',          ({pid})     => ViewMilestones.render(pid));
Router.register('hotwork',                  ()          => ViewHotWork.render());
Router.register('hotwork/:pid',             ({pid})     => ViewHotWork.render(pid));
Router.register('visitors',                 ()          => ViewVisitors.render());
Router.register('visitors/:pid',            ({pid})     => ViewVisitors.render(pid));
Router.register('toolboxtalk',              ()          => ViewToolboxTalk.render());
Router.register('toolboxtalk/:pid',         ({pid})     => ViewToolboxTalk.render(pid));
Router.register('toolboxtalk/view/:id',     ({id})      => ViewToolboxTalk.renderDetail(id));
Router.register('healthindex',              ()          => ViewHealthIndex.render());
Router.register('healthindex/:tid',         ({tid})     => ViewHealthIndex.render(tid));
Router.register('energymeter',              ()          => ViewEnergyMeter.render());
Router.register('energymeter/:tid',         ({tid})     => ViewEnergyMeter.render(tid));
Router.register('thermal',                  ()          => ViewThermal.render());
Router.register('thermal/:tid',             ({tid})     => ViewThermal.render(tid));
Router.register('tapchanger',               ()          => ViewTapChanger.render());
Router.register('tapchanger/:tid',          ({tid})     => ViewTapChanger.render(tid));
Router.register('workcertificate',          ()          => ViewWorkCertificate.render());
Router.register('workcertificate/:woid',    ({woid})    => ViewWorkCertificate.render(woid));
Router.register('photolog',                 ()          => ViewPhotoLog.render());
Router.register('photolog/:pid',            ({pid})     => ViewPhotoLog.render(pid));
Router.register('relaytest',               ()          => ViewRelayTest.render());
Router.register('relaytest/:woid',         ({woid})    => ViewRelayTest.render(woid));
Router.register('noisevib',               ()          => ViewNoiseVib.render());
Router.register('noisevib/:tid',           ({tid})     => ViewNoiseVib.render(tid));
Router.register('equipment',              ()          => ViewEquipment.render());
Router.register('procurement',            ()          => ViewProcurement.render());
Router.register('procurement/:pid',       ({pid})     => ViewProcurement.render(pid));
Router.register('qrmanager',              ()          => ViewQRManager.render());
Router.register('alarmmanager',           ()          => ViewAlarmManager.render());
Router.register('alarmmanager/:tid',      ({tid})     => ViewAlarmManager.render(tid));
Router.register('failureanalysis',        ()          => ViewFailureAnalysis.render());
Router.register('failureanalysis/:tid',   ({tid})     => ViewFailureAnalysis.render(tid));
Router.register('insulationaging',        ()          => ViewInsulationAging.render());
Router.register('insulationaging/:tid',   ({tid})     => ViewInsulationAging.render(tid));
Router.register('spareparts',             ()          => ViewSpareParts.render());
Router.register('spareparts/:tid',        ({tid})     => ViewSpareParts.render(tid));
Router.register('loadprofile',            ()          => ViewLoadProfile.render());
Router.register('loadprofile/:tid',       ({tid})     => ViewLoadProfile.render(tid));
Router.register('weatherlog',             ()          => ViewWeatherLog.render());
Router.register('weatherlog/:pid',        ({pid})     => ViewWeatherLog.render(pid));
Router.register('warranty',               ()          => ViewWarranty.render());
Router.register('warranty/:tid',          ({tid})     => ViewWarranty.render(tid));
Router.register('cabletests',             ()          => ViewCableTests.render());
Router.register('cabletests/:tid',        ({tid})     => ViewCableTests.render(tid));
Router.register('oiltreatment',           ()          => ViewOilTreatment.render());
Router.register('oiltreatment/:tid',      ({tid})     => ViewOilTreatment.render(tid));
Router.register('erectionlog',            ()          => ViewErectionLog.render());
Router.register('erectionlog/:tid',       ({tid})     => ViewErectionLog.render(tid));
Router.register('transportationlog',           ()      => ViewTransportationLog.render());
Router.register('transportationlog/:tid',      ({tid})=> ViewTransportationLog.render(tid));
Router.register('receiptinspection',           ()      => ViewReceiptInspection.render());
Router.register('receiptinspection/:tid',      ({tid})=> ViewReceiptInspection.render(tid));
Router.register('vacuumprocessing',            ()      => ViewVacuumProcessing.render());
Router.register('vacuumprocessing/:tid',       ({tid})=> ViewVacuumProcessing.render(tid));
Router.register('tpchecks',                    ()      => ViewTPChecks.render());
Router.register('tpchecks/:tid',               ({tid})=> ViewTPChecks.render(tid));
Router.register('erectiondevicechecks',        ()      => ViewErectionDeviceChecks.render());
Router.register('erectiondevicechecks/:tid',   ({tid})=> ViewErectionDeviceChecks.render(tid));
Router.register('precommtests',                ()      => ViewPreCommTests.render());
Router.register('precommtests/:tid',           ({tid})=> ViewPreCommTests.render(tid));
Router.register('commissioningchecklist',      ()      => ViewCommissioningChecklist.render());
Router.register('commissioningchecklist/:tid', ({tid})=> ViewCommissioningChecklist.render(tid));
Router.register('postcommissioninglog',        ()      => ViewPostCommissioningLog.render());
Router.register('postcommissioninglog/:tid',   ({tid})=> ViewPostCommissioningLog.render(tid));
Router.register('handoverreport',         ()          => ViewHandoverReport.render());
Router.register('handoverreport/:pid',    ({pid})     => ViewHandoverReport.render(pid));
Router.register('performancereport',      ()          => ViewPerformanceReport.render());
Router.register('performancereport/:tid', ({tid})     => ViewPerformanceReport.render(tid));
Router.register('substation',             ()          => ViewSubstation.render());
Router.register('substation/:pid',        ({pid})     => ViewSubstation.render(pid));
Router.register('tank-checks',            ()          => ViewTankCheck.render());
Router.register('tank-checks/:tid',       ({tid})     => ViewTankCheck.render(tid));
Router.register('foundation-checks',      ()          => ViewFoundationCheck.render());
Router.register('foundation-checks/:tid', ({tid})     => ViewFoundationCheck.renderForTransformer(tid));
Router.register('charging-clearances',    ()          => ViewChargingClearance.render());
Router.register('charging-clearances/:tid',({tid})    => ViewChargingClearance.renderForTransformer(tid));
Router.register('post-charging',          ()          => ViewPostCharging.render());
Router.register('post-charging/:tid',     ({tid})     => ViewPostCharging.renderForTransformer(tid));
Router.register('tandp-inventory',        ()          => ViewTandPInventory.render());
Router.register('deviations',             ()          => ViewDeviation.render());
Router.register('deviations/:woid',       ({woid})    => ViewDeviation.renderForWorkOrder(woid));
Router.register('attendance',             ()          => ViewAttendance.render());

/* ── Login form ───────────────────────────────────────────────────────── */
document.getElementById('login-form').addEventListener('submit', e => {
  e.preventDefault();
  const email    = document.getElementById('login-email').value;
  const pass     = document.getElementById('login-password').value;
  const remember = document.getElementById('login-remember')?.checked ?? false;
  const err      = document.getElementById('login-error');
  const btn      = e.target.querySelector('button[type="submit"]');
  btn.disabled = true; btn.textContent = 'Signing in…';
  const result = Auth.login(email, pass, remember);
  btn.disabled = false; btn.textContent = 'Sign In';
  if (result.ok) {
    err.classList.add('hidden');
    Router.navigate('/dashboard', true);
    Router.dispatch();
  } else {
    err.textContent = result.error;
    err.classList.remove('hidden');
    document.getElementById('login-password').focus();
  }
});

// Demo account buttons — fill credentials and auto-submit
document.querySelectorAll('.demo-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.getElementById('login-email').value    = btn.dataset.email;
    document.getElementById('login-password').value = btn.dataset.pass;
    document.getElementById('login-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );
  });
});

// Logout
document.getElementById('logout-btn').addEventListener('click', () => {
  Auth.logout();
  location.hash = '';
  App.showLogin();
});

// Modal close
document.getElementById('modal-close').addEventListener('click', Modal.close);
document.getElementById('modal-overlay').addEventListener('click', e => {
  if (e.target.id === 'modal-overlay') Modal.close();
});

// Sidebar toggle — desktop: icon-only collapse | mobile: overlay
document.getElementById('sidebar-toggle').addEventListener('click', () => {
  const sidebar = document.getElementById('sidebar');
  const isMobile = window.innerWidth <= 768;
  if (isMobile) {
    sidebar.classList.toggle('mobile-open');
    // Create / remove backdrop
    let bd = document.getElementById('sidebar-backdrop');
    if (sidebar.classList.contains('mobile-open')) {
      if (!bd) {
        bd = document.createElement('div');
        bd.id = 'sidebar-backdrop';
        bd.className = 'sidebar-backdrop active';
        bd.addEventListener('click', () => {
          sidebar.classList.remove('mobile-open');
          bd.remove();
        });
        document.body.appendChild(bd);
      }
    } else {
      bd?.remove();
    }
  } else {
    sidebar.classList.toggle('collapsed');
  }
});
// Close mobile sidebar on navigation
const _origNavigate = Router.navigate.bind(Router);
Router.navigate = function(path, replace) {
  _origNavigate(path, replace);
  const sidebar = document.getElementById('sidebar');
  if (window.innerWidth <= 768) {
    sidebar.classList.remove('mobile-open');
    document.getElementById('sidebar-backdrop')?.remove();
  }
};

// Keyboard shortcuts
document.addEventListener('keydown', e => {
  const inInput = ['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName);

  // Ctrl+/ or Ctrl+B → focus nav search
  if ((e.ctrlKey || e.metaKey) && (e.key === '/' || e.key === 'b')) {
    e.preventDefault();
    const inp = document.getElementById('nav-search-input');
    if (inp) { inp.focus(); inp.select(); }
  }
  // Escape → clear nav search or close modal
  if (e.key === 'Escape') {
    const inp = document.getElementById('nav-search-input');
    if (inp && inp.value) { inp.value = ''; App.renderSidebar(); return; }
    Modal.close();
  }
  // ? → keyboard shortcuts help (not in input fields)
  if (e.key === '?' && !inInput && !e.ctrlKey && !e.metaKey) {
    App.showShortcuts();
  }
  // Alt+D/W/T/P → quick navigation
  if (e.altKey && !inInput) {
    const navMap = { d: '/dashboard', w: '/workorders', t: '/transformers', p: '/projects' };
    const dest = navMap[e.key.toLowerCase()];
    if (dest) { e.preventDefault(); Router.navigate(dest); }
  }
});

/* ── Network online / offline status bar ─────────────────────────────── */
function _setNetwork(online) {
  const bar = document.getElementById('network-bar');
  if (!bar) return;
  if (online) {
    bar.textContent = '✓ Back online — all changes will sync.';
    bar.className = 'network-bar online';
    bar.style.display = '';
    clearTimeout(bar._hideTimer);
    bar._hideTimer = setTimeout(() => { bar.style.display = 'none'; }, 3000);
  } else {
    bar.textContent = '⚠ You are offline — changes are saved locally.';
    bar.className = 'network-bar offline';
    bar.style.display = '';
    clearTimeout(bar._hideTimer);
  }
}
window.addEventListener('online',  () => _setNetwork(true));
window.addEventListener('offline', () => _setNetwork(false));
if (!navigator.onLine) _setNetwork(false);

/* ── PWA Install prompt ───────────────────────────────────────────────── */
let _installPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  _installPrompt = e;
  const bar = document.getElementById('pwa-install-bar');
  if (bar) bar.style.display = 'flex';
});
App.installPWA = function() {
  if (!_installPrompt) return;
  _installPrompt.prompt();
  _installPrompt.userChoice.then(() => {
    _installPrompt = null;
    const bar = document.getElementById('pwa-install-bar');
    if (bar) bar.style.display = 'none';
  });
};

/* ── Keyboard shortcuts dialog ────────────────────────────────────────── */
App.showShortcuts = function() {
  Modal.open('Keyboard Shortcuts', `
    <table class="shortcuts-table">
      <tbody>
        <tr class="shortcuts-section-head"><td colspan="2">Navigation</td></tr>
        <tr><td><kbd>Alt</kbd>+<kbd>D</kbd></td><td>Dashboard</td></tr>
        <tr><td><kbd>Alt</kbd>+<kbd>W</kbd></td><td>Work Orders</td></tr>
        <tr><td><kbd>Alt</kbd>+<kbd>T</kbd></td><td>Transformers</td></tr>
        <tr><td><kbd>Alt</kbd>+<kbd>P</kbd></td><td>Projects</td></tr>
        <tr class="shortcuts-section-head"><td colspan="2">Search</td></tr>
        <tr><td><kbd>Ctrl</kbd>+<kbd>K</kbd></td><td>Open global search</td></tr>
        <tr><td><kbd>Ctrl</kbd>+<kbd>B</kbd></td><td>Focus sidebar search</td></tr>
        <tr class="shortcuts-section-head"><td colspan="2">General</td></tr>
        <tr><td><kbd>Esc</kbd></td><td>Close modal / clear search</td></tr>
        <tr><td><kbd>?</kbd></td><td>Show this shortcuts dialog</td></tr>
      </tbody>
    </table>`);
};

/* ── Wire sync queue to DB mutations ──────────────────────────────────── */
onMutation((op, table, id, data) => {
  try {
    ViewSync.enqueue(table, op, data ? { id, ...data } : { id });
  } catch(e) {}
});

/* ── Sync indicator pulse when saving ────────────────────────────────── */
(function patchDBforIndicator() {
  const origSave = saveStore;
  // We can't easily patch saveStore from here, so we use the mutation hook
  onMutation(() => {
    const ind = document.getElementById('sync-indicator');
    if (!ind) return;
    ind.classList.add('syncing');
    clearTimeout(ind._t);
    ind._t = setTimeout(() => ind.classList.remove('syncing'), 800);
  });
})();

/* ── Button ripple effect (event delegation) ─────────────────────────── */
document.addEventListener('click', e => {
  const btn = e.target.closest('.btn');
  if (!btn || btn.disabled) return;
  const rect = btn.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height) * 1.5;
  const ripple = document.createElement('span');
  ripple.className = 'btn-ripple';
  ripple.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - rect.left - size / 2}px;top:${e.clientY - rect.top - size / 2}px`;
  btn.appendChild(ripple);
  ripple.addEventListener('animationend', () => ripple.remove());
});

/* ── Init ─────────────────────────────────────────────────────────────── */
(function init() {
  if (Auth.isAuthenticated()) {
    App.showShell();
    if (!location.hash || location.hash === '#') {
      Router.navigate('/dashboard', true);
    }
    Router.dispatch();
  } else {
    App.showLogin();
  }
})();
