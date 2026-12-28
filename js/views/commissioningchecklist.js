/**
 * views/commissioningchecklist.js — Commissioning Readiness Checklist
 *
 * Covers Procedure Rev 3 — Post-oil-filling through Charging Clearance:
 *   • Post oil filling & circulation checks (~30 items)
 *   • Marshaling box & RTCC panel checks
 *   • Alarm & tripping checks (WTI/OTI, Buchholz, PRD, MOG, OFI)
 *   • Relay operation checks (Differential, REF, overcurrent, overflux)
 *   • Pre-charging clearance checks (COPS, valves, CT shorting, online monitoring)
 *
 * Table: commissioningChecklists
 */

const ViewCommissioningChecklist = (() => {

  /* ── Checklist sections & items ─────────────────────────────────────── */
  const SECTIONS = [
    {
      id: 'post_oil',
      label: 'Post Oil Filling & Circulation Checks',
      items: [
        { id: 'air_release',        label: 'Air release done from all air release plugs (main tank, cooler bank, Buchholz relay) — bottom to top, repeated 3 times at 15-min intervals' },
        { id: 'tank_clean',         label: 'Main tank and cooler bank cleaned with cotton cloth — no oil traces anywhere on transformer' },
        { id: 'mog_level',          label: 'Oil level in main and OLTC conservator MOG at marked level after oil filling and filtration — monitored for 72 hours' },
        { id: 'cops_commissioned',  label: 'Air cell (COPS) commissioned and plain oil gauge of main conservator filled with oil — monitored for 72 hours' },
        { id: 'cooler_valves_open', label: 'Valves of cooler bank, radiator and Buchholz relay pipeline are open' },
        { id: 'gate_valves_blanked',label: 'All gate valves are blanked (dummy fitted)' },
        { id: 'breathers_ok',       label: 'Breather locking removed and oil pot in breather bottom filled with oil to recommended level' },
        { id: 'rollers_locked',     label: 'All rollers locked and tack welded with rails (as applicable)' },
        { id: 'pressure_test_1psi', label: 'Pressure test — dry air at 1 PSI in air cell (COPS), monitored 3–4 hours, no leakage (≤ 1.5 PSI)' },
        { id: 'shorting_link',      label: 'Shorting link between CC, CL & G connected and tight' },
        { id: 'neutral_earthed',    label: 'Neutral earthed through grounding bar assembly or per customer specification' },
        { id: 'tank_earthed',       label: 'Main tank, Marshaling box, Motor Drive Unit & bushings are earthed' },
        { id: 'bushings_physical',  label: 'Physical condition of all bushings checked — no damage, no oil leakage; oil level in HV/IV/LT/Tertiary & neutral condenser bushings verified' },
        { id: 'test_taps_tight',    label: 'Test tap of condenser bushings properly fitted and tightened' },
        { id: 'oltc_shaft_done',    label: 'OLTC shaft connection done, alignment checked and lead-lag done at middle tap position' },
        { id: 'oltc_tap_match',     label: 'OLTC tap number at top of each OLTC matching tap number in Motor Drive Unit' },
        { id: 'oltc_manual_check',  label: 'OLTC operation checked manually at all taps — forward and reverse direction' },
        { id: 'oltc_elec_check',    label: 'OLTC operation checked electrically at all taps — forward and reverse direction' },
        { id: 'ct_shorted',         label: 'CT terminals shorted and earthed where not in use' },
        { id: 'br_no_leak',         label: 'No leakage in Buchholz relay to GCD pipe connection' },
        { id: 'cable_termination',  label: 'Cable laying, routing and termination from CTs and instruments to marshaling box completed' },
        { id: 'mb_to_rtcc',         label: 'Cable laying, routing and termination from M/Box to CMB and CMB to RTCC completed' },
        { id: 'wti_oti_probes',     label: 'WTI & OTI sensor probes fitted in oil-filled pockets on tank top; WTI & OTI readings similar' },
        { id: 'rtd_probes',         label: 'RTD sensor probes fitted in pockets on top of tank as per drawing (pockets oil-filled)' },
        { id: 'fots_installed',     label: 'Fiber optic sensor cables routed through conduit pipes and connected to terminal board at tank' },
        { id: 'fots_commissioned',  label: 'Functionality of fiber optic sensors and cables checked through ITM — all ports working with correct temperature' },
        { id: 'online_dga_installed',label: 'Online DGA instrument assembled and connected to transformer — power supply checked' },
        { id: 'online_dga_comm',    label: 'Online DGA commissioned and readings satisfactory' },
        { id: 'online_drying',      label: 'Online drying system assembled, connected, commissioned and readings satisfactory' },
        { id: 'bushing_tanD_kit',   label: 'Bushing tan delta kit assembled, connected to bushings and commissioned' },
        { id: 'ofi_pump_check',     label: 'Operation of OFIs checked by operating the pumps' },
        { id: 'silica_gel_ok',      label: 'Discolouration of silica gel NOT observed in mounted breathers' },
        { id: 'oltc_eq_valve_closed',label: 'OLTC equalizing valve tightly closed after oil filtration completion' },
        { id: 'nifps_erected',      label: 'Nitrogen firefighting system (CTR) erection and commissioning done' },
      ],
    },
    {
      id: 'mb_rtcc',
      label: 'Marshaling Box & RTCC Panel Checks',
      items: [
        { id: 'mb_continuity',      label: 'Cable termination from Transformer instruments/CTs to M/Box and M/Box to RTCC checked by continuity — all cables tagged and identified' },
        { id: 'mb_indications',     label: 'All indications at Marshaling Box and RTCC panel checked for proper indication' },
        { id: 'wti_oti_rtcc_match', label: 'Analog WTI & OTI readings match remote digital WTI & OTI at RTCC and customer SCADA' },
        { id: 'oltc_rtcc',          label: 'OLTC operation checked electrically at all taps from local and remote RTCC panel' },
        { id: 'avr_parallel',       label: 'Parallel operation of 3-phase bank checked through AVR/OLTC control system (REG DA, REG D, TAPCON) in RTCC' },
        { id: 'tap_pos_scada',      label: 'Tap position in Motor Drive Unit matches remote digital tap position at RTCC/SCADA — checked for all taps' },
        { id: 'avr_functions',      label: 'AVR/Transformer monitoring system in RTCC panel checked — all indications, alarm/tripping and OLTC tap change controls' },
        { id: 'fan_pump_auto',      label: 'Fan and pump operation checked in auto and manual mode at local and remote' },
        { id: 'fan_by_wti',         label: 'Actual operation of fans checked by WTI and OTI at settings given in schematic drawing' },
        { id: 'pump_by_wti',        label: 'Actual operation of pumps checked by WTI and OTI at settings given in schematic drawing' },
        { id: 'dga_scada',          label: 'Online DGA connected to SCADA — readings of parameters satisfactory per available provisions of GMS' },
        { id: 'timer_programmed',   label: 'One-week timer programmed and checked for set timings by fan and pump operation' },
        { id: 'cable_functions',    label: 'Cable size, power & control supply and functions checked as per schematic drawing' },
      ],
    },
    {
      id: 'alarm_trip',
      label: 'Alarm & Tripping Checks',
      items: [
        { id: 'alarm_wti_oti',      label: 'Alarm operation in RTCC and SCADA checked by WTI and OTI manual operation' },
        { id: 'trip_wti_oti',       label: 'Tripping of circuit breaker by WTI and OTI verified' },
        { id: 'br_alarm',           label: 'Buchholz relay alarm checked in RTCC and SCADA' },
        { id: 'br_trip',            label: 'Tripping of circuit breaker by Buchholz relay verified' },
        { id: 'rprr_trip',          label: 'Tripping of circuit breaker by RPRR relay verified' },
        { id: 'prd_trip',           label: 'Tripping of circuit breaker by PRD verified' },
        { id: 'mog_low_alarm',      label: 'Low level alarm of MOG checked in RTCC and SCADA' },
        { id: 'ofi_alarm',          label: 'Alarm through OFI (pump failure & pump jam condition) checked' },
        { id: 'earth_pit_resist',   label: 'Earthing pit resistance for neutral earthing measured and recorded' },
        { id: 'grid_earth_resist',  label: 'Grid earthing resistance for transformer components earthing measured and recorded' },
      ],
    },
    {
      id: 'relay_ops',
      label: 'Relay Operation Checks',
      items: [
        { id: 'diff_relay',         label: 'DIFFERENTIAL RELAY setting < 1% — verified' },
        { id: 'overload_relay',     label: 'OVERLOAD RELAY protection provided and functional' },
        { id: 'ref_relay',          label: 'EARTH FAULT RELAY (REF) protection provided and functional' },
        { id: 'oc_relay',           label: 'OVERCURRENT RELAY protection provided and functional' },
        { id: 'backup_oc',          label: 'BACKUP OVERCURRENT protection provided and functional' },
        { id: 'overflux',           label: 'OVERFLUX protection provided and functional' },
        { id: 'stability_test',     label: 'STABILITY TEST of Differential & REF protection completed' },
      ],
    },
    {
      id: 'pre_charging',
      label: 'Pre-Charging Clearance Checks',
      items: [
        { id: 'pc_bdv_ppm',         label: 'Oil BDV & PPM values ensured for main tank before energization' },
        { id: 'pc_air_release',     label: 'Air releasing through all points in correct sequence (bottom to top) — repeated at 15-min intervals 3 times; for each pump in operation 15 min each' },
        { id: 'pc_br_gcd',          label: 'Valve connections from BR to GCD open at both ends; no oil leak; air released from BR, GCD etc. — no air trapping in GCD' },
        { id: 'pc_cops',            label: 'Final COPS operation done — no air trap in the conservator' },
        { id: 'pc_cable_sealing',   label: 'Sealing of gaps in all cable conduit pipes at both ends; cable glands tight before charging' },
        { id: 'pc_ods',             label: 'ODS (Online Drying System) mounted and operational' },
        { id: 'pc_gms',             label: 'GMS (Gas Monitoring System) mounted and operational' },
        { id: 'pc_bms',             label: 'BMS mounted and operational' },
        { id: 'pc_fots',            label: 'FOTS (Fiber Optic Temperature System) mounted and operational' },
        { id: 'pc_cms',             label: 'CMS (Condition Monitoring System) mounted and operational' },
        { id: 'pc_nifps',           label: 'NIFPS (Nitrogen Firefighting System) mounted and operational' },
        { id: 'pc_itm',             label: 'ITM mounted and operational' },
        { id: 'pc_tapchanger',      label: 'TAPCHANGER control system mounted and operational' },
        { id: 'pc_regen_breather',  label: 'Regenerating Breather mounted and operational' },
        { id: 'pc_monitoring_on',   label: 'All online monitoring devices powered ON with measurement recording ON' },
        { id: 'pc_protection_wired',label: 'All protection circuits wired; protection devices connected and checked for operation' },
        { id: 'pc_relay_settings',  label: 'All protective instruments checked for actual operation of protective relays; relay settings confirmed at control room' },
        { id: 'pc_relay_noted',     label: 'Proper settings of relays confirmed and noted in tabular format on record' },
        { id: 'pc_valve_schedule',  label: 'Position of all valves checked and confirmed with valve schedule plate; all non-used valves blanked' },
        { id: 'pc_bushing_caps',    label: 'All OIP and RIP bushing test caps properly fitted and tightened' },
        { id: 'pc_ct_polarity',     label: 'All CTs checked — connected with proper polarities; confirmed shorted through relays or shorting links; no CT open-circuited' },
        { id: 'pc_breaker_trip',    label: 'Isolating breaker operation checked by actual tripping for all protective signals (Buchholz, PRD, OSR, SPR, WTI)' },
        { id: 'pc_no_oil_leak',     label: 'No oil leakage in transformer confirmed before charging' },
        { id: 'pc_om_manual',       label: "OEM O&M manual checklist followed and documented for all work done" },
        { id: 'pc_oltc_position',   label: 'OLTC position at time of charging of transformer recorded' },
        { id: 'pc_oltc_counter',    label: 'OLTC operation counter reading on MDU at time of charging recorded' },
      ],
    },
  ];

  const STATUS_OPTIONS = [
    { value: 'OK',        label: 'OK',              cls: 'badge-success' },
    { value: 'NOT_OK',    label: 'Not OK',           cls: 'badge-danger'  },
    { value: 'NA',        label: 'N/A',              cls: 'badge-default' },
    { value: 'PENDING',   label: 'Pending',          cls: 'badge-warning' },
  ];

  /* ── Domain helpers ─────────────────────────────────────────────────── */
  const CCL = {
    all()       { return DB.all('commissioningChecklists').sort((a,b) => (b.startDate||b.createdAt||'').localeCompare(a.startDate||a.createdAt||'')); },
    find(id)    { return DB.find('commissioningChecklists', id); },
    forTx(tid)  { return CCL.all().filter(c => c.transformerId === tid); },
    create(d)   { return DB.insert('commissioningChecklists', d); },
    update(id,d){ return DB.update('commissioningChecklists', id, d); },
    remove(id)  { return DB.delete('commissioningChecklists', id); },
  };

  function _txName(id) {
    const t = DB.find('transformers', id);
    return t ? (t.serialNumber || id) : id;
  }

  function _fmtDate(s) {
    if (!s) return '—';
    return new Date(s).toLocaleDateString('en-ZA', { day:'2-digit', month:'short', year:'numeric' });
  }

  function _completionPct(checklist) {
    let total = 0, done = 0;
    SECTIONS.forEach(sec => sec.items.forEach(item => {
      total++;
      const status = (checklist.checks || {})[item.id];
      if (status === 'OK' || status === 'NA') done++;
    }));
    return total ? Math.round(done / total * 100) : 0;
  }

  /* ════════════════════════════════════════════════════════════════════
   *  RENDER
   * ════════════════════════════════════════════════════════════════════ */
  function render(transformerId) {
    const all = DB.all('transformers').sort((a,b) => (a.serialNumber||'').localeCompare(b.serialNumber||''));
    if (!transformerId) return _renderOverview(all);
    const tx = DB.find('transformers', transformerId);
    if (!tx) return _renderOverview(all);
    return _renderTransformer(tx);
  }

  function _renderOverview(all) {
    setBreadcrumb([{ label: 'Commissioning Checklist' }]);
    const allChecklists = CCL.all();

    const cards = all.map(tx => {
      const txChecklists = allChecklists.filter(c => c.transformerId === tx.id);
      const latest = txChecklists[0];
      const pct = latest ? _completionPct(latest) : 0;
      const barColor = pct === 100 ? '#10b981' : pct > 50 ? '#f59e0b' : '#6366f1';
      return `
        <div class="card card-hover" data-csp-onclick="Router.navigate('/commissioningchecklist/${tx.id}')" style="cursor:pointer">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:.75rem">
            <div>
              <div style="font-weight:600;color:var(--gray-900)">${tx.serialNumber||'(no SN)'}</div>
              <div style="font-size:.8125rem;color:var(--gray-500);margin-top:.15rem">${tx.tagNumber||''} · ${(tx.kvPrimary ? tx.kvPrimary + (tx.kvSecondary ? '/' + tx.kvSecondary : '') + ' kV' : '')}</div>
            </div>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-size:1.1rem;font-weight:700;color:${barColor}">${pct}%</div>
              <div style="font-size:.75rem;color:var(--gray-500)">${txChecklists.length} checklist${txChecklists.length!==1?'s':''}</div>
            </div>
          </div>
          <div style="margin-top:.75rem;background:var(--gray-100);border-radius:4px;height:6px;overflow:hidden">
            <div style="height:100%;width:${pct}%;background:${barColor};transition:width .4s"></div>
          </div>
        </div>`;
    }).join('');

    document.getElementById('main-content').innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Commissioning Checklist</h1>
          <p class="page-subtitle">Post oil filling · Alarm/relay checks · Pre-charging clearance</p>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:1rem">
        ${cards || '<div class="alert alert-info">No transformers found.</div>'}
      </div>`;
  }

  function _renderTransformer(tx) {
    setBreadcrumb([
      { label: 'Commissioning Checklist', href: '/commissioningchecklist' },
      { label: tx.serialNumber || tx.id },
    ]);
    const checklists = CCL.forTx(tx.id);
    const latest = checklists[0];
    const pct = latest ? _completionPct(latest) : 0;

    const tableRows = checklists.map(c => `
      <tr>
        <td>${_fmtDate(c.startDate)}</td>
        <td>${_completionPct(c)}%${c.finalised ? ' <span class="badge badge-success">Finalised</span>' : ''}</td>
        <td>${esc(c.completedBy) || '—'}</td>
        <td>${esc(c.reviewedBy) || '—'}</td>
        <td>
          <button class="btn btn-sm btn-primary" data-csp-onclick="ViewCommissioningChecklist.openChecklist('${tx.id}','${c.id}')">Open</button>
          <button class="btn btn-sm btn-danger" data-csp-onclick="ViewCommissioningChecklist.confirmDelete('${c.id}')">Del</button>
        </td>
      </tr>`).join('');

    document.getElementById('main-content').innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">${tx.serialNumber||'Transformer'} — Commissioning Checklist</h1>
          <p class="page-subtitle">${tx.tagNumber||''} · ${(tx.kvPrimary ? tx.kvPrimary + (tx.kvSecondary ? '/' + tx.kvSecondary : '') + ' kV' : '')} · ${tx.mvaRating||''} MVA</p>
        </div>
        <div style="display:flex;gap:.5rem;flex-wrap:wrap">
          <button class="btn btn-secondary" data-csp-onclick="Router.navigate('/commissioningchecklist')">← All</button>
          <button class="btn btn-primary" data-csp-onclick="ViewCommissioningChecklist.openChecklist('${tx.id}')">+ New Checklist</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:.75rem;margin-bottom:1.5rem">
        <div class="card" style="text-align:center;padding:.75rem">
          <div style="font-size:1.5rem;font-weight:700;color:${pct===100?'#10b981':'#f59e0b'}">${pct}%</div>
          <div style="font-size:.78rem;color:var(--gray-500)">Latest Completion</div>
        </div>
        <div class="card" style="text-align:center;padding:.75rem">
          <div style="font-size:1.5rem;font-weight:700;color:#6366f1">${checklists.length}</div>
          <div style="font-size:.78rem;color:var(--gray-500)">Checklists</div>
        </div>
        <div class="card" style="text-align:center;padding:.75rem">
          <div style="font-size:1.5rem;font-weight:700;color:#10b981">${SECTIONS.reduce((a,s)=>a+s.items.length,0)}</div>
          <div style="font-size:.78rem;color:var(--gray-500)">Total Items</div>
        </div>
        <div class="card" style="text-align:center;padding:.75rem">
          <div style="font-size:1.5rem;font-weight:700;color:#6366f1">${SECTIONS.length}</div>
          <div style="font-size:.78rem;color:var(--gray-500)">Sections</div>
        </div>
      </div>

      <div class="card" style="overflow-x:auto">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Completion</th><th>Completed By</th><th>Reviewed By</th><th></th></tr></thead>
          <tbody>${tableRows || '<tr><td colspan="5" style="text-align:center;color:var(--gray-500)">No checklists yet</td></tr>'}</tbody>
        </table>
      </div>`;
  }

  /* ════════════════════════════════════════════════════════════════════
   *  CHECKLIST FORM (full-screen modal-style)
   * ════════════════════════════════════════════════════════════════════ */
  function openChecklist(transformerId, existingId) {
    const existing = existingId ? CCL.find(existingId) : null;
    const checks = existing?.checks || {};
    const locked = !!existing?.finalised && !Auth.can(_PRIV);

    const statusOptHtml = STATUS_OPTIONS.map(o =>
      `<option value="${o.value}">${o.label}</option>`).join('');

    const sectionsHtml = SECTIONS.map(sec => `
      <div style="margin-bottom:2rem">
        <div class="form-section-title" style="margin-bottom:1rem">${sec.label}</div>
        <div style="display:grid;gap:.4rem">
          ${sec.items.map((item, idx) => {
            const curStatus = checks[item.id] || 'PENDING';
            const curRemark = checks[`${item.id}_remark`] || '';
            const statusCls = STATUS_OPTIONS.find(o => o.value === curStatus)?.cls || 'badge-warning';
            return `
              <div class="cc-item" id="cc-wrap-${item.id}" style="display:flex;align-items:flex-start;gap:.75rem;padding:.6rem .75rem;background:var(--gray-50);border-radius:6px;border:1px solid var(--gray-200)">
                <div style="width:22px;text-align:center;font-size:.8125rem;color:var(--gray-500);flex-shrink:0;padding-top:.1rem">${idx+1}</div>
                <div style="flex:1;min-width:0">
                  <div style="font-size:.875rem;color:var(--gray-800);margin-bottom:.3rem">${esc(item.label)}</div>
                  <input type="text" id="cc-remark-${item.id}" value="${esc(curRemark)}" placeholder="Remarks (optional)" style="font-size:.78rem;padding:.25rem .5rem;width:100%;max-width:400px" />
                </div>
                <select id="cc-status-${item.id}" class="cc-status-sel" data-csp-onchange="ViewCommissioningChecklist._onStatusChange('${item.id}',this.value)"
                  style="flex-shrink:0;font-size:.8125rem;padding:.25rem .4rem;min-width:90px">
                  ${STATUS_OPTIONS.map(o => `<option value="${o.value}" ${o.value===curStatus?'selected':''}>${o.label}</option>`).join('')}
                </select>
              </div>`;
          }).join('')}
        </div>
      </div>`).join('');

    const allTx = DB.all('transformers').sort((a,b) => (a.serialNumber||'').localeCompare(b.serialNumber||''));
    const txOpts = allTx.map(t => `<option value="${t.id}" ${t.id===transformerId?'selected':''}>${esc(t.serialNumber)} — ${esc(t.tagNumber||'')}</option>`).join('');

    Modal.open(
      existingId ? 'Edit Commissioning Checklist' : 'New Commissioning Checklist',
      `
      <div class="form-section-title">Checklist Header</div>
      <div class="form-row">
        <div class="form-group">
          <label for="ccl-tx">Transformer *</label>
          <select id="ccl-tx">${txOpts}</select>
        </div>
        <div class="form-group">
          <label for="ccl-date">Checklist Date *</label>
          <input type="date" id="ccl-date" value="${existing?.startDate || new Date().toISOString().slice(0,10)}" required />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="ccl-completed-by">Completed By</label>
          <input type="text" id="ccl-completed-by" value="${esc(existing?.completedBy)}" placeholder="Engineer / Technician name" />
        </div>
        <div class="form-group">
          <label for="ccl-reviewed-by">Reviewed By (OEM)</label>
          <input type="text" id="ccl-reviewed-by" value="${esc(existing?.reviewedBy)}" placeholder="OEM representative" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="ccl-earth-pit">Earth Pit Resistance (Ω)</label>
          <input type="number" id="ccl-earth-pit" value="${existing?.earthPitResistance ?? ''}" step="0.01" placeholder="Neutral earthing pit" />
        </div>
        <div class="form-group">
          <label for="ccl-grid-earth">Grid Earth Resistance (Ω)</label>
          <input type="number" id="ccl-grid-earth" value="${existing?.gridEarthResistance ?? ''}" step="0.01" placeholder="Transformer components" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="ccl-oltc-pos">OLTC Position at Charging</label>
          <input type="text" id="ccl-oltc-pos" value="${esc(existing?.oltcPositionAtCharging)}" placeholder="e.g. 9 (Middle)" />
        </div>
        <div class="form-group">
          <label for="ccl-oltc-counter">OLTC Counter at Charging</label>
          <input type="number" id="ccl-oltc-counter" value="${existing?.oltcCounterAtCharging ?? ''}" placeholder="Operation counter reading" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="ccl-bdv">Oil BDV before Charging (kV)</label>
          <input type="number" id="ccl-bdv" value="${existing?.oilBdvBeforeCharging ?? ''}" step="0.1" placeholder="≥ 60 kV acceptable" />
        </div>
        <div class="form-group">
          <label for="ccl-ppm">Oil Moisture before Charging (PPM)</label>
          <input type="number" id="ccl-ppm" value="${existing?.oilPpmBeforeCharging ?? ''}" step="0.1" placeholder="≤ 5 PPM acceptable" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="ccl-remarks">General Remarks</label>
          <textarea id="ccl-remarks" rows="2">${esc(existing?.remarks)}</textarea>
        </div>
      </div>

      <div style="margin-top:1.5rem">${sectionsHtml}</div>

      <div style="display:flex;gap:.75rem;justify-content:flex-end;margin-top:1.5rem;padding-top:1rem;border-top:1px solid var(--gray-200)">
        <button class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
        ${locked ? '' : `<button class="btn btn-warning" data-csp-onclick="ViewCommissioningChecklist._saveChecklist(${existingId?`'${existingId}'`:'null'},false)">Save Draft</button>
        <button class="btn btn-primary" data-csp-onclick="ViewCommissioningChecklist._saveChecklist(${existingId?`'${existingId}'`:'null'},true)">Save & Finalise</button>`}
      </div>`,
      'lg'
    );

    // Apply background colors based on current status
    setTimeout(() => {
      SECTIONS.forEach(sec => sec.items.forEach(item => {
        _onStatusChange(item.id, checks[item.id] || 'PENDING');
      }));
      if (locked) document.querySelectorAll('#modal-body input, #modal-body select, #modal-body textarea').forEach(el => { el.disabled = true; });
    }, 50);
  }

  function _onStatusChange(itemId, val) {
    const wrap = document.getElementById(`cc-wrap-${itemId}`);
    if (!wrap) return;
    const colors = { OK:'#f0fdf4', NOT_OK:'#fef2f2', NA:'#f8fafc', PENDING:'#fffbeb' };
    const borders = { OK:'#86efac', NOT_OK:'#fca5a5', NA:'#e2e8f0', PENDING:'#fde68a' };
    wrap.style.background = colors[val] || '#fffbeb';
    wrap.style.borderColor = borders[val] || '#fde68a';
  }

  function _num(id) {
    const v = document.getElementById(id)?.value;
    return (v === '' || v == null || Number.isNaN(parseFloat(v))) ? null : parseFloat(v);
  }

  const _PRIV = ['ADMIN', 'SERVICE_MANAGER'];

  function _saveChecklist(editId, finalise) {
    if (editId && CCL.find(editId)?.finalised && !Auth.can(_PRIV)) { toast('Finalised checklists can only be changed by an Admin or Service Manager', 'error'); return; }
    const tx   = document.getElementById('ccl-tx')?.value;
    const date = document.getElementById('ccl-date')?.value;
    if (!tx || !date) { toast('Transformer and date are required', 'error'); return; }

    const checks = {};
    SECTIONS.forEach(sec => sec.items.forEach(item => {
      checks[item.id] = document.getElementById(`cc-status-${item.id}`)?.value || 'PENDING';
      const rem = document.getElementById(`cc-remark-${item.id}`)?.value.trim();
      if (rem) checks[`${item.id}_remark`] = rem;
    }));

    if (finalise) {
      const open = [];
      SECTIONS.forEach(sec => sec.items.forEach(item => {
        if (checks[item.id] !== 'OK' && checks[item.id] !== 'NA') open.push(item.label);
      }));
      if (open.length) {
        toast(`Cannot finalise: ${open.length} item${open.length !== 1 ? 's are' : ' is'} not OK / N/A (${open.slice(0, 3).join('; ')}${open.length > 3 ? '; …' : ''})`, 'error');
        return;
      }
    }

    const data = {
      transformerId:       tx,
      startDate:           date,
      completedBy:         document.getElementById('ccl-completed-by')?.value.trim() || null,
      reviewedBy:          document.getElementById('ccl-reviewed-by')?.value.trim() || null,
      earthPitResistance:  _num('ccl-earth-pit'),
      gridEarthResistance: _num('ccl-grid-earth'),
      oltcPositionAtCharging: document.getElementById('ccl-oltc-pos')?.value.trim() || null,
      oltcCounterAtCharging:  _num('ccl-oltc-counter'),
      oilBdvBeforeCharging:   _num('ccl-bdv'),
      oilPpmBeforeCharging:   _num('ccl-ppm'),
      remarks:             document.getElementById('ccl-remarks')?.value.trim() || null,
      checks,
      finalised:           finalise,
    };

    if (editId) {
      CCL.update(editId, data);
      toast('Checklist updated', 'success');
    } else {
      CCL.create(data);
      toast('Checklist saved', 'success');
    }
    Modal.close();
    render(tx);
  }

  function confirmDelete(id) {
    const c = CCL.find(id);
    if (!c) return;
    if (c.finalised && !Auth.can(_PRIV)) { toast('Finalised checklists can only be deleted by an Admin or Service Manager', 'error'); return; }
    const tid = c.transformerId;
    Modal.confirmDanger('Delete Checklist', 'Delete this checklist? This cannot be undone.', () => _doDelete(id, tid));
  }

  function _doDelete(id, tid) {
    CCL.remove(id);
    toast('Checklist deleted', 'success');
    render(tid);
  }

  return {
    render,
    openChecklist,
    confirmDelete,
    _saveChecklist,
    _doDelete,
    _onStatusChange,
  };
})();
