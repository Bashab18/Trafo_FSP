/**
 * views/dielectrictest.js — Dielectric / HV Test Records
 *
 * Records high-voltage dielectric and withstand tests per IEC 60076-3 and
 * IEC 60060-1. Supports ACWT, IVWT, LI (full & chopped), SI, and PD during
 * IVWT test types with conditional field sets, colour-coded results, and
 * IEC 60076-3 insulation level reference table.
 *
 * Table: dielectricTests
 * Fields: id, testCode, transformerId, workOrderId, testType, testDate,
 *         standard, instrument, ambientTemp_C, oilTemp_C,
 *         -- ACWT/IVWT --
 *         testVoltage_kVrms, frequency_Hz, duration_s,
 *         pdAtVm_pC, pdAt13Vm_pC,
 *         -- LI/SI --
 *         crestVoltage_kVp, frontTime_us, tailTime_us, shots, choppedWave,
 *         choppingTime_us, oscillations,
 *         -- common --
 *         result, conductedById, notes, createdAt, updatedAt
 */

const ViewDielectricTest = (() => {

  /* ── Constants ───────────────────────────────────────────────────────── */

  const TEST_TYPES = ['ACWT', 'IVWT', 'LI_FULL', 'LI_CHOP', 'SI', 'PD_IVWT'];

  const TYPE_LABELS = {
    ACWT:    'ACWT — Applied Voltage Withstand',
    IVWT:    'IVWT — Induced Voltage Withstand',
    LI_FULL: 'LI — Lightning Impulse (Full Wave)',
    LI_CHOP: 'LI — Lightning Impulse (Chopped)',
    SI:      'SI — Switching Impulse',
    PD_IVWT: 'PD during IVWT',
  };

  const TYPE_SHORT = {
    ACWT:    'ACWT',
    IVWT:    'IVWT',
    LI_FULL: 'LI',
    LI_CHOP: 'LI Chop',
    SI:      'SI',
    PD_IVWT: 'PD/IVWT',
  };

  const TYPE_BADGE_CLS = {
    ACWT:    'badge-blue',
    IVWT:    'badge-purple',
    LI_FULL: 'badge-orange',
    LI_CHOP: 'badge-orange',
    SI:      'badge-teal',
    PD_IVWT: 'badge-cyan',
  };

  const STANDARDS = ['IEC 60076-3', 'IEC 60060-1', 'IEEE C57.12.90'];

  // IEC 60076-3 standard insulation levels
  const IEC_LEVELS = [
    { um: 12,  acwt: '28',      li: '75',        si: '—'        },
    { um: 24,  acwt: '50',      li: '125',       si: '—'        },
    { um: 36,  acwt: '70',      li: '170',       si: '—'        },
    { um: 72.5,acwt: '140',     li: '325',       si: '—'        },
    { um: 145, acwt: '275',     li: '650',       si: '—'        },
    { um: 245, acwt: '395/460', li: '950/1050',  si: '750/850'  },
    { um: 420, acwt: '570/630', li: '1300/1425', si: '950/1050' },
  ];

  /* ── Data helpers ────────────────────────────────────────────────────── */

  function _allTests() {
    return DB.all('dielectricTests').sort((a, b) =>
      (b.testDate || '').localeCompare(a.testDate || ''));
  }

  function _nextCode() {
    const all  = DB.all('dielectricTests');
    const nums = all
      .map(r => parseInt((r.testCode || '').replace('HVT-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'HVT-' + String(next).padStart(3, '0');
  }

  function _levelFor(kv) {
    const max = IEC_LEVELS[IEC_LEVELS.length - 1].um;
    return kv && kv <= max ? IEC_LEVELS.find(l => l.um >= kv) : null;
  }

  function _today() {
    return new Date().toISOString().slice(0, 10);
  }

  function _userName(userId) {
    if (!userId) return '—';
    const u = DB.all('users').find(u => u.id === userId);
    return u ? u.fullName : '—';
  }

  function _workOrderCode(woid) {
    if (!woid) return '—';
    const wo = DB.find('workOrders', woid);
    return wo ? wo.workOrderCode || wo.code || wo.id : woid;
  }

  function _thisMonthCount(tests) {
    const now = new Date();
    const pfx = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return tests.filter(t => (t.testDate || '').startsWith(pfx)).length;
  }

  /* ── Badge helpers ───────────────────────────────────────────────────── */

  function _resultBadge(result) {
    if (result === 'PASS' || result === 'WITHSTAND')
      return '<span class="badge badge-green">PASS</span>';
    if (result === 'FAIL' || result === 'FAILURE' || result === 'FLASHOVER' || result === 'BREAKDOWN')
      return '<span class="badge badge-red">FAIL</span>';
    return `<span class="badge badge-gray">${result || '—'}</span>`;
  }

  function _typeBadge(type) {
    const cls = TYPE_BADGE_CLS[type] || 'badge-gray';
    return `<span class="badge ${cls}">${TYPE_SHORT[type] || type}</span>`;
  }

  function _normaliseResult(raw) {
    if (!raw) return null;
    if (['WITHSTAND', 'PASS'].includes(raw))             return 'PASS';
    if (['FLASHOVER', 'BREAKDOWN', 'FAILURE', 'FAIL'].includes(raw)) return 'FAIL';
    return raw;
  }

  /* ── List view ───────────────────────────────────────────────────────── */

  function _renderList(filterType, filterTid, filterResult) {
    setBreadcrumb([{ label: 'Tests' }, { label: 'Dielectric / HV Tests' }]);

    let tests        = _allTests();
    const transformers = DB.all('transformers').sort((a, b) => (a.tagNumber || '').localeCompare(b.tagNumber || ''));
    const canAdd     = Auth.canDo('addTestRecord');
    const canManage  = Auth.can(['ADMIN', 'SERVICE_MANAGER']);

    if (filterType)   tests = tests.filter(t => t.testType   === filterType);
    if (filterTid)    tests = tests.filter(t => t.transformerId === filterTid);
    if (filterResult) tests = tests.filter(t => _normaliseResult(t.result) === filterResult);

    const total  = tests.length;
    const pass   = tests.filter(t => _normaliseResult(t.result) === 'PASS').length;
    const fail   = tests.filter(t => _normaliseResult(t.result) === 'FAIL').length;
    const acwt   = tests.filter(t => t.testType === 'ACWT').length;
    const ivwt   = tests.filter(t => t.testType === 'IVWT' || t.testType === 'PD_IVWT').length;
    const liSi   = tests.filter(t => ['LI_FULL','LI_CHOP','SI'].includes(t.testType)).length;

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Dielectric / HV Tests</div>
          <div class="page-sub">IEC 60076-3 / IEC 60060-1 — ACWT, IVWT, LI and SI withstand tests</div>
        </div>
        <div class="page-actions">
          ${canAdd ? `<button class="btn btn-primary" data-csp-onclick="ViewDielectricTest.openAddModal()">+ New HV Test</button>` : ''}
        </div>
      </div>

      <!-- KPI bar -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:1rem;margin-bottom:1.5rem">
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-primary)">${total}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">Total</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-success)">${pass}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">PASS</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-danger)">${fail}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">FAIL</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-primary)">${acwt}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">ACWT</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-primary)">${ivwt}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">IVWT</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-primary)">${liSi}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted);margin-top:.2rem">LI / SI</div>
        </div>
      </div>

      <!-- Filter bar -->
      <div class="filter-bar" style="margin-bottom:1.25rem">
        <select id="hvt-filter-type" data-csp-onchange="ViewDielectricTest.applyFilters()">
          <option value="">All Test Types</option>
          ${TEST_TYPES.map(tp =>
            `<option value="${tp}" ${filterType === tp ? 'selected' : ''}>${TYPE_SHORT[tp]}</option>`
          ).join('')}
        </select>
        <select id="hvt-filter-tf" data-csp-onchange="ViewDielectricTest.applyFilters()">
          <option value="">All Transformers</option>
          ${transformers.map(t =>
            `<option value="${t.id}" ${filterTid === t.id ? 'selected' : ''}>${t.tagNumber}</option>`
          ).join('')}
        </select>
        <select id="hvt-filter-result" data-csp-onchange="ViewDielectricTest.applyFilters()">
          <option value="">All Results</option>
          <option value="PASS" ${filterResult === 'PASS' ? 'selected' : ''}>PASS</option>
          <option value="FAIL" ${filterResult === 'FAIL' ? 'selected' : ''}>FAIL</option>
        </select>
      </div>

      <!-- Table -->
      <div class="card" style="padding:0;overflow-x:auto">
        ${tests.length === 0
          ? `<div class="card-body">
               <div class="empty-state">
                 <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--color-text-muted)" stroke-width="1.5">
                   <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
                 </svg>
                 <p>No dielectric test records found.</p>
                 ${canAdd ? `<button class="btn btn-primary" style="margin-top:.75rem" data-csp-onclick="ViewDielectricTest.openAddModal()">+ New HV Test</button>` : ''}
               </div>
             </div>`
          : `<div style="overflow-x:auto">
               <table class="table table-zebra">
                 <thead>
                   <tr>
                     <th>Date</th>
                     <th>Transformer</th>
                     <th>Test Type</th>
                     <th>Test Voltage</th>
                     <th>Duration / Shots</th>
                     <th>Result</th>
                     <th>Standard</th>
                     <th>Actions</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${tests.map(t => {
                     const tf = DB.find('transformers', t.transformerId);
                     const isImpulse = ['LI_FULL','LI_CHOP','SI'].includes(t.testType);
                     const voltageCol = isImpulse
                       ? (t.crestVoltage_kVp != null ? t.crestVoltage_kVp + ' kVp' : '—')
                       : (t.testVoltage_kVrms != null ? t.testVoltage_kVrms + ' kVrms' : '—');
                     const durCol = isImpulse
                       ? (t.shots != null ? t.shots + ' shots' : '—')
                       : (t.duration_s != null ? t.duration_s + ' s' : '—');
                     return `<tr style="cursor:pointer" data-csp-onclick="Router.navigate('/dielectrictest/${t.id}')">
                       <td style="white-space:nowrap;font-size:.85rem">${fmtDate(t.testDate)}</td>
                       <td class="font-medium">${tf ? tf.tagNumber : '—'}</td>
                       <td>${_typeBadge(t.testType)}</td>
                       <td style="text-align:right;font-size:.9rem">${voltageCol}</td>
                       <td style="font-size:.85rem">${durCol}</td>
                       <td>${_resultBadge(t.result)}</td>
                       <td style="font-size:.82rem">${t.standard || '—'}</td>
                       <td data-csp-onclick="event.stopPropagation()">
                         <div style="display:flex;gap:.3rem">
                           <button class="btn btn-sm btn-secondary" data-csp-onclick="Router.navigate('/dielectrictest/${t.id}')">View</button>
                           ${canManage ? `<button class="btn btn-sm btn-danger" data-csp-onclick="ViewDielectricTest.confirmDelete('${t.id}')">Delete</button>` : ''}
                         </div>
                       </td>
                     </tr>`;
                   }).join('')}
                 </tbody>
               </table>
             </div>`}
      </div>
    `);
  }

  /* ── Detail view ─────────────────────────────────────────────────────── */

  function _renderDetail(id) {
    const t = DB.find('dielectricTests', id);
    if (!t) { toast('Test record not found', 'error'); Router.navigate('/dielectrictest'); return; }

    const tf  = DB.find('transformers', t.transformerId);
    const kvP = tf ? (tf.kvPrimary || tf.voltageRating_kV || tf.hvVoltage_kV || 0) : 0;
    const canManage = Auth.can(['ADMIN', 'SERVICE_MANAGER']);

    setBreadcrumb([
      { label: 'Tests', href: '/dielectrictest' },
      { label: 'Dielectric / HV', href: '/dielectrictest' },
      { label: t.testCode || id },
    ]);

    const insLevel = _levelFor(kvP);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">${t.testCode || 'HV Test'}</div>
          <div class="page-sub">${TYPE_LABELS[t.testType] || t.testType} · ${tf ? tf.tagNumber : '—'} · ${fmtDate(t.testDate)}</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" data-csp-onclick="Router.navigate('/dielectrictest')">← Back to List</button>
          ${canManage ? `<button class="btn btn-danger btn-sm" data-csp-onclick="ViewDielectricTest.confirmDelete('${t.id}')">Delete</button>` : ''}
        </div>
      </div>

      <!-- IEC insulation level banner -->
      ${insLevel ? `
        <div class="info-banner" style="margin-bottom:1.25rem">
          <strong>IEC 60076-3 Reference for Um = ${insLevel.um} kV:</strong>
          &nbsp; ACWT = ${insLevel.acwt} kVrms
          &nbsp;|&nbsp; LI = ${insLevel.li} kVp
          ${insLevel.si !== '—' ? `&nbsp;|&nbsp; SI = ${insLevel.si} kVp` : ''}
        </div>` : ''}

      <!-- Spec grid -->
      <div class="card" style="margin-bottom:1.25rem">
        <div class="card-header">
          <h3>Test Summary</h3>
          <span>${_resultBadge(t.result)}</span>
        </div>
        <div class="card-body">
          <div class="spec-grid">
            <span class="spec-label">Transformer</span>
            <span class="spec-value">${tf ? tf.tagNumber + (tf.serialNumber ? ' — ' + tf.serialNumber : '') : '—'}</span>
            <span class="spec-label">Test Type</span>
            <span class="spec-value">${_typeBadge(t.testType)} ${TYPE_LABELS[t.testType] || t.testType}</span>
            <span class="spec-label">Work Order</span>
            <span class="spec-value">${_workOrderCode(t.workOrderId)}</span>
            <span class="spec-label">Test Date</span>
            <span class="spec-value">${fmtDate(t.testDate)}</span>
            <span class="spec-label">Standard</span>
            <span class="spec-value">${t.standard || '—'}</span>
            <span class="spec-label">Instrument</span>
            <span class="spec-value">${t.instrument || '—'}</span>
            <span class="spec-label">Conducted By</span>
            <span class="spec-value">${_userName(t.conductedById)}</span>
            <span class="spec-label">Ambient Temp</span>
            <span class="spec-value">${t.ambientTemp_C != null ? t.ambientTemp_C + ' °C' : '—'}</span>
            <span class="spec-label">Oil Temp</span>
            <span class="spec-value">${t.oilTemp_C != null ? t.oilTemp_C + ' °C' : '—'}</span>
          </div>
        </div>
      </div>

      <!-- Tab bar -->
      <div class="card" style="padding:0;overflow:hidden">
        <div style="display:flex;border-bottom:1px solid var(--gray-200)">
          ${['params','waveform','levels','cert'].map((tab, i) => {
            const labels = {
              params:   'Test Parameters',
              waveform: 'Waveform Data',
              levels:   'IEC 60076-3 Insulation Levels',
              cert:     'Certificate',
            };
            return `<button id="hvt-tab-${tab}"
              class="btn btn-ghost"
              style="border-radius:0;border-bottom:2px solid ${i === 0 ? 'var(--brand-600)' : 'transparent'};
                font-weight:${i === 0 ? '600' : '400'};color:${i === 0 ? 'var(--brand-600)' : 'var(--gray-500)'};
                padding:.75rem 1.25rem;font-size:.9rem"
              data-csp-onclick="ViewDielectricTest._switchTab('${id}','${tab}')">
              ${labels[tab]}
            </button>`;
          }).join('')}
        </div>
        <div id="hvt-tab-body" style="padding:0">
          ${_tabParams(t)}
        </div>
      </div>
    `);
  }

  function _switchTab(id, tab) {
    ['params','waveform','levels','cert'].forEach(t => {
      const btn = document.getElementById(`hvt-tab-${t}`);
      if (!btn) return;
      if (t === tab) {
        btn.style.borderBottomColor = 'var(--brand-600)';
        btn.style.fontWeight = '600';
        btn.style.color = 'var(--brand-600)';
      } else {
        btn.style.borderBottomColor = 'transparent';
        btn.style.fontWeight = '400';
        btn.style.color = 'var(--gray-500)';
      }
    });
    const body = document.getElementById('hvt-tab-body');
    if (!body) return;
    const t = DB.find('dielectricTests', id);
    if (!t) return;
    if (tab === 'params')   body.innerHTML = _tabParams(t);
    if (tab === 'waveform') body.innerHTML = _tabWaveform(t);
    if (tab === 'levels')   body.innerHTML = _tabLevels(t);
    if (tab === 'cert')     body.innerHTML = _tabCert(t);
  }

  function _tabParams(t) {
    const isImpulse = ['LI_FULL','LI_CHOP','SI'].includes(t.testType);
    const isPD      = t.testType === 'PD_IVWT';
    const isAcIvwt  = ['ACWT','IVWT','PD_IVWT'].includes(t.testType);
    return `
      <div style="padding:1.25rem;overflow-x:auto">
        <table class="table" style="max-width:640px">
          <tbody>
            <tr><td class="spec-label">Test Type</td>
                <td>${TYPE_LABELS[t.testType] || t.testType}</td></tr>
            <tr><td class="spec-label">Standard</td>
                <td>${t.standard || '—'}</td></tr>
            ${isAcIvwt ? `
            <tr><td class="spec-label">Test Voltage (kVrms)</td>
                <td>${t.testVoltage_kVrms != null ? t.testVoltage_kVrms + ' kVrms' : '—'}</td></tr>
            <tr><td class="spec-label">Test Frequency</td>
                <td>${t.frequency_Hz != null ? t.frequency_Hz + ' Hz' : '—'}</td></tr>
            <tr><td class="spec-label">Duration</td>
                <td>${t.duration_s != null ? t.duration_s + ' s' : '—'}</td></tr>
            ${isPD ? `
            <tr><td class="spec-label">PD Level at Vm (pC)</td>
                <td>${t.pdAtVm_pC != null ? t.pdAtVm_pC + ' pC' : '—'}</td></tr>
            <tr><td class="spec-label">PD Level at 1.3×Vm (pC)</td>
                <td>${t.pdAt13Vm_pC != null ? t.pdAt13Vm_pC + ' pC' : '—'}</td></tr>
            ` : ''}
            ` : ''}
            ${isImpulse ? `
            <tr><td class="spec-label">Crest Voltage</td>
                <td>${t.crestVoltage_kVp != null ? t.crestVoltage_kVp + ' kVp' : '—'}</td></tr>
            <tr><td class="spec-label">Front Time T1</td>
                <td>${t.frontTime_us != null ? t.frontTime_us + ' μs' : '—'}</td></tr>
            <tr><td class="spec-label">Tail Time T2</td>
                <td>${t.tailTime_us != null ? t.tailTime_us + ' μs' : '—'}</td></tr>
            <tr><td class="spec-label">Number of Shots</td>
                <td>${t.shots != null ? t.shots : '—'}</td></tr>
            ` : ''}
            <tr><td class="spec-label">Overall Result</td>
                <td>${_resultBadge(t.result)}</td></tr>
            <tr><td class="spec-label">Notes</td>
                <td style="font-size:.88rem;white-space:pre-wrap">${t.notes || '—'}</td></tr>
          </tbody>
        </table>
      </div>`;
  }

  function _tabWaveform(t) {
    const isImpulse = ['LI_FULL','LI_CHOP','SI'].includes(t.testType);
    const isAcIvwt  = ['ACWT','IVWT','PD_IVWT'].includes(t.testType);
    return `
      <div style="padding:1.25rem">
        <h4 class="section-heading">Waveform / Signal Data</h4>
        ${isImpulse ? `
          <table class="table" style="max-width:600px">
            <tbody>
              <tr><td class="spec-label">Wave Shape</td>
                  <td>${t.testType === 'SI' ? '250/2500 μs (standard)' : '1.2/50 μs (standard)'}</td></tr>
              <tr><td class="spec-label">Crest Voltage</td>
                  <td>${t.crestVoltage_kVp != null ? t.crestVoltage_kVp + ' kVp' : '—'}</td></tr>
              <tr><td class="spec-label">Front Time T1 (μs)</td>
                  <td>${t.frontTime_us != null ? t.frontTime_us + ' μs' : '—'}
                    <span style="color:var(--color-text-muted);font-size:.8rem">
                      (std: ${t.testType === 'SI' ? '250' : '1.2'} μs)
                    </span></td></tr>
              <tr><td class="spec-label">Tail Time T2 (μs)</td>
                  <td>${t.tailTime_us != null ? t.tailTime_us + ' μs' : '—'}
                    <span style="color:var(--color-text-muted);font-size:.8rem">
                      (std: ${t.testType === 'SI' ? '2500' : '50'} μs)
                    </span></td></tr>
              <tr><td class="spec-label">Number of Shots</td>
                  <td>${t.shots != null ? t.shots : '—'}</td></tr>
              ${['LI_FULL','LI_CHOP'].includes(t.testType) ? `
              <tr><td class="spec-label">Chopped Wave</td>
                  <td>${t.choppedWave ? 'Yes' : 'No'}</td></tr>
              ${t.choppedWave ? `
              <tr><td class="spec-label">Chopping Time (μs)</td>
                  <td>${t.choppingTime_us != null ? t.choppingTime_us + ' μs' : '—'}</td></tr>
              ` : ''}
              <tr><td class="spec-label">Oscillations</td>
                  <td>${t.oscillations ? 'Yes' : 'No'}</td></tr>
              ` : ''}
            </tbody>
          </table>` : ''}
        ${isAcIvwt ? `
          <table class="table" style="max-width:600px">
            <tbody>
              <tr><td class="spec-label">Test Voltage</td>
                  <td>${t.testVoltage_kVrms != null ? t.testVoltage_kVrms + ' kVrms' : '—'}</td></tr>
              <tr><td class="spec-label">Test Frequency</td>
                  <td>${t.frequency_Hz != null ? t.frequency_Hz + ' Hz' : '—'}
                    ${t.testType === 'IVWT' ? '<span style="color:var(--color-text-muted);font-size:.8rem">(typically 100–120 Hz)</span>' : ''}
                  </td></tr>
              <tr><td class="spec-label">Duration</td>
                  <td>${t.duration_s != null ? t.duration_s + ' s' : '—'}
                    <span style="color:var(--color-text-muted);font-size:.8rem">(standard: 60 s)</span>
                  </td></tr>
              ${(t.testType === 'IVWT' || t.testType === 'PD_IVWT') ? `
              <tr><td class="spec-label">PD Level at Vm</td>
                  <td>${t.pdAtVm_pC != null ? t.pdAtVm_pC + ' pC' : '—'}</td></tr>
              <tr><td class="spec-label">PD Level at 1.3×Vm</td>
                  <td>${t.pdAt13Vm_pC != null ? t.pdAt13Vm_pC + ' pC' : '—'}</td></tr>
              ` : ''}
            </tbody>
          </table>` : ''}
      </div>`;
  }

  function _tabLevels(t) {
    const tf  = t.transformerId ? DB.find('transformers', t.transformerId) : null;
    const kvP = tf ? (tf.kvPrimary || tf.voltageRating_kV || tf.hvVoltage_kV || 0) : 0;
    const matchRow = _levelFor(kvP);

    return `
      <div style="padding:1.25rem">
        <h4 class="section-heading">IEC 60076-3 — Standard Insulation Levels</h4>
        ${matchRow ? `
          <div class="info-banner" style="margin-bottom:1rem">
            <strong>Applicable row for ${tf ? tf.tagNumber : ''} (Um = ${matchRow.um} kV):</strong>
            ACWT = ${matchRow.acwt} kVrms &nbsp;|&nbsp;
            LI = ${matchRow.li} kVp
            ${matchRow.si !== '—' ? `&nbsp;|&nbsp; SI = ${matchRow.si} kVp` : ''}
          </div>` : ''}
        <div style="overflow-x:auto">
          <table class="table">
            <thead>
              <tr>
                <th>Highest Voltage Um (kV)</th>
                <th>ACWT (kVrms)</th>
                <th>LI Full Wave (kVp)</th>
                <th>SI (kVp)</th>
              </tr>
            </thead>
            <tbody>
              ${IEC_LEVELS.map(row => `
                <tr style="${matchRow && row.um === matchRow.um ? 'background:rgba(99,102,241,.09);font-weight:600' : ''}">
                  <td>${row.um}</td>
                  <td>${row.acwt}</td>
                  <td>${row.li}</td>
                  <td>${row.si}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
        <div style="margin-top:1rem;font-size:.82rem;color:var(--color-text-muted)">
          Source: IEC 60076-3:2013, Table 2 — Insulation levels for transformers.
          Values shown are standard BIL/SIL/LIWL levels; consult the standard for the full list of alternative values.
        </div>
      </div>`;
  }

  function _tabCert(t) {
    const tf  = t.transformerId ? DB.find('transformers', t.transformerId) : null;
    return `
      <div style="padding:1.5rem;max-width:760px;margin:0 auto" id="hvt-cert-body">
        <div style="text-align:center;margin-bottom:1.5rem">
          <div style="font-size:1.1rem;font-weight:700;letter-spacing:.03em;text-transform:uppercase">
            High Voltage Test Certificate
          </div>
          <div style="color:var(--color-text-muted);font-size:.85rem;margin-top:.25rem">
            ${TYPE_LABELS[t.testType] || t.testType} · ${t.standard || 'IEC 60076-3'}
          </div>
        </div>
        <div class="spec-grid" style="margin-bottom:1.25rem">
          <span class="spec-label">Test Code</span>
          <span class="spec-value font-mono">${t.testCode || '—'}</span>
          <span class="spec-label">Transformer</span>
          <span class="spec-value">${tf ? tf.tagNumber + (tf.serialNumber ? ' · ' + tf.serialNumber : '') : '—'}</span>
          <span class="spec-label">Work Order</span>
          <span class="spec-value">${_workOrderCode(t.workOrderId)}</span>
          <span class="spec-label">Test Date</span>
          <span class="spec-value">${fmtDate(t.testDate)}</span>
          <span class="spec-label">Instrument</span>
          <span class="spec-value">${t.instrument || '—'}</span>
          <span class="spec-label">Conducted By</span>
          <span class="spec-value">${_userName(t.conductedById)}</span>
          <span class="spec-label">Ambient Temp</span>
          <span class="spec-value">${t.ambientTemp_C != null ? t.ambientTemp_C + ' °C' : '—'}</span>
          <span class="spec-label">Oil Temp</span>
          <span class="spec-value">${t.oilTemp_C != null ? t.oilTemp_C + ' °C' : '—'}</span>
        </div>
        <div style="text-align:center;padding:1.5rem;background:var(--gray-50);border-radius:8px;margin-bottom:1.25rem">
          <div style="font-size:.8rem;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:var(--color-text-muted);margin-bottom:.5rem">
            Test Result
          </div>
          <div style="font-size:2rem;font-weight:800;color:${_normaliseResult(t.result) === 'PASS' ? 'var(--color-success)' : 'var(--color-danger)'}">
            ${_normaliseResult(t.result) || t.result || '—'}
          </div>
        </div>
        ${t.notes ? `
          <div style="margin-bottom:1.25rem">
            <div style="font-weight:600;font-size:.85rem;margin-bottom:.4rem">Notes / Observations</div>
            <div style="font-size:.88rem;white-space:pre-wrap;background:var(--gray-50);border-radius:6px;padding:.75rem">${t.notes}</div>
          </div>` : ''}
        <div style="display:flex;gap:.75rem;justify-content:flex-end;margin-top:1rem">
          <button class="btn btn-secondary" data-csp-onclick="window.print()">Print</button>
        </div>
      </div>`;
  }

  /* ── New test modal ───────────────────────────────────────────────────── */

  function openAddModal() {
    if (!Auth.canDo('addTestRecord')) { toast('Permission denied', 'error'); return; }

    const transformers = DB.all('transformers').sort((a, b) => (a.tagNumber || '').localeCompare(b.tagNumber || ''));
    const users        = DB.all('users').sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''));
    const cu           = Auth.currentUser();
    const firstTf      = transformers[0];

    Modal.open('New Dielectric / HV Test', `
      <form id="hvt-add-form" data-csp-onsubmit="ViewDielectricTest.createTest(event)">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">

          <div class="form-group" style="grid-column:1/-1">
            <label for="hvt-tf-sel">Transformer *</label>
            <select name="transformerId" id="hvt-tf-sel" required
              data-csp-onchange="ViewDielectricTest._onTfChange(this.value)">
              ${transformers.map(t =>
                `<option value="${t.id}">${t.tagNumber}${t.serialNumber ? ' — ' + t.serialNumber : ''}</option>`
              ).join('')}
            </select>
          </div>

          <div class="form-group" style="grid-column:1/-1">
            <label for="hvt-wo-sel">Work Order</label>
            <select name="workOrderId" id="hvt-wo-sel">
              <option value="">— Select Work Order —</option>
              ${firstTf ? (DB.filter('workOrders', w => w.transformerId === firstTf.id) || []).map(wo =>
                `<option value="${wo.id}">${wo.workOrderCode || wo.id}</option>`
              ).join('') : ''}
            </select>
          </div>

          <div class="form-group" style="grid-column:1/-1">
            <label for="hvt-type-sel">Test Type *</label>
            <select name="testType" id="hvt-type-sel" required
              data-csp-onchange="ViewDielectricTest._onTypeChange(this.value)">
              ${TEST_TYPES.map(tp =>
                `<option value="${tp}">${TYPE_LABELS[tp]}</option>`
              ).join('')}
            </select>
          </div>

          <div class="form-group">
            <label for="dielectrictest-testDate-1">Test Date *</label>
            <input name="testDate" type="date" required value="${_today()}" id="dielectrictest-testDate-1">
          </div>

          <div class="form-group">
            <label for="dielectrictest-standard-2">Standard</label>
            <select name="standard" id="dielectrictest-standard-2">
              ${STANDARDS.map(s => `<option value="${s}">${s}</option>`).join('')}
            </select>
          </div>

          <div class="form-group" style="grid-column:1/-1">
            <label for="dielectrictest-instrument-3">Instrument</label>
            <input name="instrument" type="text" placeholder="e.g. HAEFELY PSURGE 2000" id="dielectrictest-instrument-3">
          </div>

          <div class="form-group">
            <label for="dielectrictest-ambientTemp_C-4">Ambient Temp (°C)</label>
            <input name="ambientTemp_C" type="number" step="0.1" placeholder="e.g. 30" id="dielectrictest-ambientTemp_C-4">
          </div>

          <div class="form-group">
            <label for="dielectrictest-oilTemp_C-5">Oil Temp (°C)</label>
            <input name="oilTemp_C" type="number" step="0.1" placeholder="e.g. 45" id="dielectrictest-oilTemp_C-5">
          </div>

          <!-- ACWT / IVWT fields -->
          <div id="hvt-acwt-fields" style="display:contents">
            <div class="form-group">
              <label for="dielectrictest-testVoltage_kVrms-6">Applied / Test Voltage (kVrms)</label>
              <input name="testVoltage_kVrms" type="number" step="0.01" placeholder="e.g. 140" id="dielectrictest-testVoltage_kVrms-6">
            </div>
            <div class="form-group">
              <label for="dielectrictest-duration_s-7">Test Duration (s) <span style="color:var(--color-text-muted)">(standard: 60 s)</span></label>
              <input name="duration_s" type="number" step="1" placeholder="60" value="60" id="dielectrictest-duration_s-7">
            </div>
          </div>

          <!-- IVWT / PD_IVWT extra fields -->
          <div id="hvt-ivwt-fields" style="display:none;grid-column:1/-1">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
              <div class="form-group">
                <label for="dielectrictest-frequency_Hz-8">Frequency (Hz) <span style="color:var(--color-text-muted)">(typically 100–120 Hz)</span></label>
                <input name="frequency_Hz" type="number" step="1" placeholder="100" id="dielectrictest-frequency_Hz-8">
              </div>
              <div class="form-group">
                <label for="dielectrictest-pdAtVm_pC-9">PD Level at Vm (pC)</label>
                <input name="pdAtVm_pC" type="number" step="0.1" placeholder="e.g. 80" id="dielectrictest-pdAtVm_pC-9">
              </div>
              <div class="form-group" style="grid-column:2">
                <label for="dielectrictest-pdAt13Vm_pC-10">PD Level at 1.3×Vm (pC)</label>
                <input name="pdAt13Vm_pC" type="number" step="0.1" placeholder="e.g. 150" id="dielectrictest-pdAt13Vm_pC-10">
              </div>
            </div>
          </div>

          <!-- LI fields -->
          <div id="hvt-li-fields" style="display:none;grid-column:1/-1">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
              <div class="form-group">
                <label for="dielectrictest-crestVoltage_kVp-11">Crest Voltage (kVp)</label>
                <input name="crestVoltage_kVp" type="number" step="0.1" placeholder="e.g. 650" id="dielectrictest-crestVoltage_kVp-11">
              </div>
              <div class="form-group">
                <label for="dielectrictest-frontTime_us-12">Front Time T1 (μs) <span style="color:var(--color-text-muted)">(std: 1.2 μs)</span></label>
                <input name="frontTime_us" type="number" step="0.01" placeholder="1.2" value="1.2" id="dielectrictest-frontTime_us-12">
              </div>
              <div class="form-group">
                <label for="dielectrictest-tailTime_us-13">Tail Time T2 (μs) <span style="color:var(--color-text-muted)">(std: 50 μs)</span></label>
                <input name="tailTime_us" type="number" step="0.1" placeholder="50" value="50" id="dielectrictest-tailTime_us-13">
              </div>
              <div class="form-group">
                <label for="dielectrictest-shots-14">Number of Shots <span style="color:var(--color-text-muted)">(typically 3+3)</span></label>
                <input name="shots" type="number" step="1" placeholder="6" value="6" id="dielectrictest-shots-14">
              </div>
              <div class="form-group">
                <label for="dielectrictest-choppedWave-15">Chopped Wave</label>
                <select name="choppedWave" id="dielectrictest-choppedWave-15">
                  <option value="false">No</option>
                  <option value="true">Yes</option>
                </select>
              </div>
              <div class="form-group">
                <label for="dielectrictest-choppingTime_us-16">Chopping Time (μs)</label>
                <input name="choppingTime_us" type="number" step="0.01" placeholder="e.g. 3" id="dielectrictest-choppingTime_us-16">
              </div>
              <div class="form-group">
                <label for="dielectrictest-oscillations-17">Oscillations</label>
                <select name="oscillations" id="dielectrictest-oscillations-17">
                  <option value="false">No</option>
                  <option value="true">Yes</option>
                </select>
              </div>
            </div>
          </div>

          <!-- SI fields -->
          <div id="hvt-si-fields" style="display:none;grid-column:1/-1">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
              <div class="form-group">
                <label for="dielectrictest-si_crestVoltage_kVp-18">Crest Voltage (kVp)</label>
                <input name="si_crestVoltage_kVp" type="number" step="0.1" placeholder="e.g. 950" id="dielectrictest-si_crestVoltage_kVp-18">
              </div>
              <div class="form-group">
                <label for="dielectrictest-si_frontTime_us-19">Front Time T1 (μs) <span style="color:var(--color-text-muted)">(std: 250 μs)</span></label>
                <input name="si_frontTime_us" type="number" step="1" placeholder="250" value="250" id="dielectrictest-si_frontTime_us-19">
              </div>
              <div class="form-group">
                <label for="dielectrictest-si_tailTime_us-20">Tail Time T2 (μs) <span style="color:var(--color-text-muted)">(std: 2500 μs)</span></label>
                <input name="si_tailTime_us" type="number" step="1" placeholder="2500" value="2500" id="dielectrictest-si_tailTime_us-20">
              </div>
              <div class="form-group">
                <label for="dielectrictest-si_shots-21">Number of Shots</label>
                <input name="si_shots" type="number" step="1" placeholder="3" value="3" id="dielectrictest-si_shots-21">
              </div>
            </div>
          </div>

          <!-- Result -->
          <div class="form-group" style="grid-column:1/-1">
            <label for="hvt-result-sel">Result *</label>
            <select name="result" id="hvt-result-sel" required>
              <option value="WITHSTAND">WITHSTAND (PASS)</option>
              <option value="FLASHOVER">FLASHOVER (FAIL)</option>
              <option value="BREAKDOWN">BREAKDOWN (FAIL)</option>
              <option value="FAILURE">FAILURE (FAIL)</option>
            </select>
          </div>

          <div class="form-group">
            <label for="dielectrictest-conductedById-22">Conducted By</label>
            <select name="conductedById" id="dielectrictest-conductedById-22">
              <option value="${cu.id}" selected>${cu.fullName}</option>
              ${users.filter(u => u.id !== cu.id).map(u =>
                `<option value="${u.id}">${u.fullName}</option>`
              ).join('')}
            </select>
          </div>

          <div class="form-group" style="grid-column:1/-1">
            <label for="dielectrictest-notes-23">Notes / Observations</label>
            <textarea name="notes" rows="3" placeholder="Test conditions, anomalies, findings…" id="dielectrictest-notes-23"></textarea>
          </div>

        </div>
        <div style="display:flex;justify-content:flex-end;gap:.75rem;margin-top:1.25rem">
          <button type="button" class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save HV Test</button>
        </div>
      </form>
    `);

    // Trigger field visibility for default test type
    _onTypeChange('ACWT');
  }

  function _onTfChange(tid) {
    const woSel = document.getElementById('hvt-wo-sel');
    if (woSel) {
      const wos = DB.filter('workOrders', w => w.transformerId === tid) || [];
      woSel.innerHTML = `<option value="">— Select Work Order —</option>` +
        wos.map(wo => `<option value="${wo.id}">${wo.workOrderCode || wo.id}</option>`).join('');
    }
  }

  function _onTypeChange(type) {
    const acwt  = document.getElementById('hvt-acwt-fields');
    const ivwt  = document.getElementById('hvt-ivwt-fields');
    const li    = document.getElementById('hvt-li-fields');
    const si    = document.getElementById('hvt-si-fields');
    if (!acwt) return;

    const isLi   = ['LI_FULL','LI_CHOP'].includes(type);
    const isSi   = type === 'SI';
    const isAcwt = type === 'ACWT';
    const isIvwt = ['IVWT','PD_IVWT'].includes(type);

    acwt.style.display = (isAcwt || isIvwt) ? 'contents' : 'none';
    ivwt.style.display = isIvwt ? 'grid' : 'none';
    li.style.display   = isLi   ? 'grid' : 'none';
    si.style.display   = isSi   ? 'grid' : 'none';

    const chopSel = document.getElementById('dielectrictest-choppedWave-15');
    if (chopSel && isLi) chopSel.value = type === 'LI_CHOP' ? 'true' : 'false';

    // Adjust result options
    const resSel = document.getElementById('hvt-result-sel');
    if (!resSel) return;
    resSel.innerHTML = isLi || isSi
      ? `<option value="WITHSTAND">WITHSTAND (PASS)</option>
         <option value="FAILURE">FAILURE (FAIL)</option>`
      : `<option value="WITHSTAND">WITHSTAND (PASS)</option>
         <option value="FLASHOVER">FLASHOVER (FAIL)</option>
         <option value="BREAKDOWN">BREAKDOWN (FAIL)</option>
         <option value="FAILURE">FAILURE (FAIL)</option>`;
  }

  function createTest(event) {
    event.preventDefault();
    const form = event.target;
    const fd   = new FormData(form);
    const get  = k => fd.get(k);
    const u    = Auth.currentUser();
    const type = get('testType');
    const isLi = ['LI_FULL','LI_CHOP'].includes(type);
    const isSi = type === 'SI';
    const isAc = ['ACWT','IVWT','PD_IVWT'].includes(type);
    const isIv = ['IVWT','PD_IVWT'].includes(type);

    const rawResult = get('result');
    const normResult = _normaliseResult(rawResult) || rawResult;

    const rec = {
      testCode:        _nextCode(),
      transformerId:   get('transformerId'),
      workOrderId:     get('workOrderId') || null,
      testType:        type,
      testDate:        get('testDate'),
      standard:        get('standard'),
      instrument:      get('instrument') || null,
      ambientTemp_C:   parseFloat(get('ambientTemp_C'))  || null,
      oilTemp_C:       parseFloat(get('oilTemp_C'))      || null,

      // ACWT / IVWT
      testVoltage_kVrms: isAc ? parseFloat(get('testVoltage_kVrms')) || null : null,
      frequency_Hz:      isIv ? parseFloat(get('frequency_Hz'))      || null : null,
      duration_s:        isAc ? parseFloat(get('duration_s'))        || null : null,
      pdAtVm_pC:         isIv ? parseFloat(get('pdAtVm_pC'))         || null : null,
      pdAt13Vm_pC:       isIv ? parseFloat(get('pdAt13Vm_pC'))       || null : null,

      // LI
      crestVoltage_kVp: isSi
        ? parseFloat(get('si_crestVoltage_kVp')) || null
        : isLi ? parseFloat(get('crestVoltage_kVp')) || null : null,
      frontTime_us:     isSi
        ? parseFloat(get('si_frontTime_us')) || null
        : isLi ? parseFloat(get('frontTime_us')) || null : null,
      tailTime_us:      isSi
        ? parseFloat(get('si_tailTime_us')) || null
        : isLi ? parseFloat(get('tailTime_us')) || null : null,
      shots:            isSi
        ? parseFloat(get('si_shots')) || null
        : isLi ? parseFloat(get('shots')) || null : null,
      choppedWave:      isLi ? type === 'LI_CHOP' : null,
      choppingTime_us:  type === 'LI_CHOP' ? parseFloat(get('choppingTime_us')) || null : null,
      oscillations:     isLi || isSi ? get('oscillations') === 'true' : null,

      result:           rawResult,
      conductedById:    get('conductedById') || u.id,
      notes:            get('notes') || null,
      createdAt:        new Date().toISOString(),
      updatedAt:        new Date().toISOString(),
    };

    const saved = DB.insert('dielectricTests', rec);
    DB.audit(u.id, 'DielectricTest', saved.id, 'CREATE', null, saved);
    Modal.close();
    toast(`${TYPE_SHORT[type]} Test ${saved.testCode} saved — ${normResult}`,
      normResult === 'PASS' ? 'success' : 'error');
    render();
  }

  function confirmDelete(id) {
    if (!Auth.can(['ADMIN', 'SERVICE_MANAGER'])) { toast('Permission denied', 'error'); return; }
    const t = DB.find('dielectricTests', id);
    if (!t) return;
    Modal.open('Confirm Delete', `
      <p>Delete test <strong>${t.testCode || '—'}</strong> (${TYPE_SHORT[t.testType]} · ${fmtDate(t.testDate)})? This cannot be undone.</p>
      <div style="display:flex;justify-content:flex-end;gap:.75rem;margin-top:1.25rem">
        <button class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger" data-csp-onclick="ViewDielectricTest._doDelete('${id}')">Delete</button>
      </div>
    `);
  }

  function _doDelete(id) {
    if (!Auth.can(['ADMIN', 'SERVICE_MANAGER'])) { toast('Permission denied', 'error'); return; }
    const t = DB.find('dielectricTests', id);
    if (!t) return;
    const u = Auth.currentUser();
    DB.delete('dielectricTests', id);
    DB.audit(u.id, 'DielectricTest', id, 'DELETE', t, null);
    Modal.close();
    toast('Test deleted', 'success');
    Router.navigate('/dielectrictest');
  }

  /* ── Filter handler ──────────────────────────────────────────────────── */

  function applyFilters() {
    const type   = document.getElementById('hvt-filter-type')?.value   || '';
    const tid    = document.getElementById('hvt-filter-tf')?.value     || '';
    const result = document.getElementById('hvt-filter-result')?.value || '';
    _renderList(type || null, tid || null, result || null);
  }

  /* ── Render entry point ──────────────────────────────────────────────── */

  function render(params) {
    if (params && params.id) {
      _renderDetail(params.id);
    } else {
      _renderList(null, null, null);
    }
  }

  return {
    render,
    openAddModal,
    createTest,
    confirmDelete,
    _doDelete,
    applyFilters,
    _switchTab,
    _onTfChange,
    _onTypeChange,
  };
})();

Router.register('/dielectrictest',     ()  => ViewDielectricTest.render());
Router.register('/dielectrictest/:id', p   => ViewDielectricTest.render(p));
