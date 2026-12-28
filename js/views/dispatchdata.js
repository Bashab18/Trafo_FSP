/**
 * views/dispatchdata.js — Factory Dispatch Data
 *
 * Captures transformer condition data recorded at the factory before dispatch:
 *   • Shock recorder (3-axis g-values) serial number and pre-dispatch reading
 *   • Factory test dates and dispatch reference
 *   • CFT (Cold-Frequency Test) Insulation Resistance readings with timestamps
 *   • Dry-air dew point and positive pressure at dispatch
 *   • Loading date/time and dispatch clearance
 *
 * DB table: factoryDispatchData
 * Write: ADMIN, SERVICE_MANAGER, QA_INSPECTOR
 * Read:  All other authenticated roles
 */

const ViewDispatchData = (() => {

  /* ─────────────────────────────────────────────────────────────────────
   * Domain helpers
   * ───────────────────────────────────────────────────────────────────── */
  const FDD = {
    all()          { return DB.all('factoryDispatchData').sort((a,b) => (b.dispatchDate||b.createdAt||'').localeCompare(a.dispatchDate||a.createdAt||'')); },
    find(id)       { return DB.find('factoryDispatchData', id); },
    forTx(tid)     { return FDD.all().filter(r => r.transformerId === tid); },
    latest(tid)    { return FDD.forTx(tid)[0] || null; },
    create(d, uid) {
      const r = DB.insert('factoryDispatchData', d);
      DB.audit(uid, 'FactoryDispatchData', r.id, 'CREATE', null, r);
      return r;
    },
    update(id, d, uid) {
      const prev = DB.find('factoryDispatchData', id);
      const r = DB.update('factoryDispatchData', id, d);
      DB.audit(uid, 'FactoryDispatchData', id, 'UPDATE', prev, r);
      return r;
    },
    remove(id, uid) {
      const prev = DB.find('factoryDispatchData', id);
      DB.audit(uid, 'FactoryDispatchData', id, 'DELETE', prev, null);
      return DB.delete('factoryDispatchData', id);
    },
  };

  function _canWrite() { return Auth.canDo('manageDispatchData'); }

  function _toLocalInput(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  /* ─────────────────────────────────────────────────────────────────────
   * Page render
   * ───────────────────────────────────────────────────────────────────── */
  function render(preselectedTid) {
    setBreadcrumb([{ label: 'Factory Dispatch Data' }]);

    const transformers = Transformers.all();
    const me = Auth.currentUser();
    const selTid = preselectedTid || '';

    const txOptions = transformers.map(t =>
      `<option value="${t.id}" ${t.id === selTid ? 'selected' : ''}>${t.tagNumber} — ${t.serialNumber}</option>`
    ).join('');

    const records = selTid ? FDD.forTx(selTid) : FDD.all();

    const rows = records.length === 0
      ? `<tr><td colspan="8" style="text-align:center;padding:2rem;color:var(--gray-500)">No dispatch records yet${selTid ? ' for this transformer' : ''}</td></tr>`
      : records.map(r => {
          const shockOk = _assessShock(r);
          const irOk    = _assessIR(r);
          const dptOk   = r.dryAirDewPointC !== null && r.dryAirDewPointC <= -25;
          const presOk  = r.dryAirPressureKpa !== null && r.dryAirPressureKpa > 0;
          return `
          <tr>
            <td>${Transformers.find(r.transformerId)?.tagNumber || '—'}</td>
            <td><span class="badge badge-outline" style="font-size:.7rem">${r.dispatchRefNo || '—'}</span></td>
            <td>${fmtDate(r.dispatchDate)}</td>
            <td>
              ${r.shockRecorderSerial || '—'}
              ${r.shockRecorderSerial ? `
                <div style="font-size:.7rem;color:var(--gray-500);margin-top:.1rem">
                  X:${r.shockMaxGX??'—'}g Y:${r.shockMaxGY??'—'}g Z:${r.shockMaxGZ??'—'}g
                  <span class="badge ${shockOk ? 'badge-success' : 'badge-danger'}" style="margin-left:.25rem">${shockOk ? 'OK' : 'EXCEEDED'}</span>
                </div>` : ''}
            </td>
            <td style="font-size:.75rem">
              HV-E: <strong>${r.cftIrHvE ?? '—'}</strong> GΩ&nbsp;
              LV-E: <strong>${r.cftIrLvE ?? '—'}</strong> GΩ&nbsp;
              HV-LV: <strong>${r.cftIrHvLv ?? '—'}</strong> GΩ
              <span class="badge ${irOk ? 'badge-success' : 'badge-danger'}" style="margin-left:.25rem">${irOk ? 'OK' : 'CHECK'}</span>
            </td>
            <td style="font-size:.75rem">
              DP: <strong>${r.dryAirDewPointC ?? '—'}°C</strong>&nbsp;
              <span class="badge ${dptOk ? 'badge-success' : 'badge-warning'}" style="font-size:.65rem">${dptOk ? '≤−25°C' : 'CHECK'}</span><br>
              Press: <strong>${r.dryAirPressureKpa ?? '—'} kPa</strong>
              <span class="badge ${presOk ? 'badge-success' : 'badge-warning'}" style="font-size:.65rem">${presOk ? '+ve' : 'CHECK'}</span>
            </td>
            <td>${fmtDateTime(r.loadingDatetime)}</td>
            <td>
              <button class="btn btn-xs btn-outline" data-csp-onclick="ViewDispatchData.openView('${r.id}')">👁 View</button>
              ${_canWrite() ? `
              <button class="btn btn-xs btn-outline" style="margin-left:.25rem" data-csp-onclick="ViewDispatchData.openEdit('${r.id}')">✏️ Edit</button>
              <button class="btn btn-xs btn-danger" style="margin-left:.25rem" data-csp-onclick="ViewDispatchData.confirmDelete('${r.id}')">🗑</button>` : ''}
            </td>
          </tr>`;
        }).join('');

    const stats = _calcStats(records);

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Factory Dispatch Data</h2>
          <p class="page-sub">Pre-dispatch factory condition record — shock recorder, CFT IR, dry-air pressure</p>
        </div>
        ${_canWrite() ? `<button class="btn btn-primary" data-csp-onclick="ViewDispatchData.openAdd()">+ Add Record</button>` : ''}
      </div>

      <!-- Transformer selector -->
      <div class="card" style="margin-bottom:1rem;padding:.75rem 1rem">
        <label style="font-size:.8rem;font-weight:600;color:var(--gray-600);margin-right:.5rem">Transformer</label>
        <select data-csp-onchange="Router.navigate('/dispatchdata/' + this.value)" style="min-width:300px" aria-label="Transformer">
          <option value="" ${!selTid ? 'selected' : ''}>— All Transformers —</option>
          ${txOptions}
        </select>
      </div>

      <!-- Summary stats (if transformer selected) -->
      ${selTid && records.length > 0 ? `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.75rem;margin-bottom:1.25rem">
        <div class="card kpi-card">
          <div class="kpi-label">Dispatch Records</div>
          <div class="kpi-value">${records.length}</div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-label">Shock Status</div>
          <div class="kpi-value" style="color:${stats.shockFail > 0 ? 'var(--color-danger)' : 'var(--color-success)'}">${stats.shockFail > 0 ? stats.shockFail + ' EXCEEDED' : 'ALL OK'}</div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-label">Latest Dew Point</div>
          <div class="kpi-value" style="color:${stats.latestDPOk ? 'var(--color-success)' : 'var(--color-warning)'}">${stats.latestDP !== null ? stats.latestDP + '°C' : '—'}</div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-label">Latest Pressure</div>
          <div class="kpi-value" style="color:${stats.latestPresOk ? 'var(--color-success)' : 'var(--color-warning)'}">${stats.latestPres !== null ? stats.latestPres + ' kPa' : '—'}</div>
        </div>
      </div>` : ''}

      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>Transformer</th>
            <th>Dispatch Ref</th>
            <th>Dispatch Date</th>
            <th>Shock Recorder</th>
            <th>CFT IR Values</th>
            <th>Dry-Air Condition</th>
            <th>Loading Date/Time</th>
            <th>Actions</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `);
  }

  /* ─────────────────────────────────────────────────────────────────────
   * Stats helpers
   * ───────────────────────────────────────────────────────────────────── */
  function _assessShock(r) {
    const lim = parseFloat(r.shockAlarmLimitG);
    const limit = (isFinite(lim) && lim > 0) ? lim : 3.0; // g — CIGRE default
    const x = parseFloat(r.shockMaxGX) || 0;
    const y = parseFloat(r.shockMaxGY) || 0;
    const z = parseFloat(r.shockMaxGZ) || 0;
    return x <= limit && y <= limit && z <= limit;
  }

  function _assessIR(r) {
    const minIR = 1.0; // GΩ minimum at factory (cold)
    return (r.cftIrHvE ?? 0) >= minIR && (r.cftIrLvE ?? 0) >= minIR;
  }

  function _calcStats(records) {
    const shockFail = records.filter(r => !_assessShock(r)).length;
    const latest = records[0];
    const latestDP  = latest?.dryAirDewPointC ?? null;
    const latestPres = latest?.dryAirPressureKpa ?? null;
    return {
      shockFail,
      latestDP, latestDPOk: latestDP !== null && latestDP <= -25,
      latestPres, latestPresOk: latestPres !== null && latestPres > 0,
    };
  }

  /* ─────────────────────────────────────────────────────────────────────
   * Add modal
   * ───────────────────────────────────────────────────────────────────── */
  function openAdd() {
    if (!_canWrite()) { toast('No permission to add dispatch records.', 'error'); return; }
    const transformers = Transformers.all();
    Modal.open('Add Factory Dispatch Record', _buildForm(null, transformers), 'lg');
  }

  function openEdit(id) {
    if (!_canWrite()) { toast('No permission to edit.', 'error'); return; }
    const r = FDD.find(id);
    if (!r) { toast('Record not found.', 'error'); return; }
    const transformers = Transformers.all();
    Modal.open('Edit Factory Dispatch Record', _buildForm(r, transformers), 'lg');
  }

  function openView(id) {
    const r = FDD.find(id);
    if (!r) { toast('Record not found.', 'error'); return; }
    const tx = Transformers.find(r.transformerId);
    Modal.open(`Dispatch Record — ${tx?.tagNumber ?? 'Unknown'}`, _buildViewModal(r, tx));
  }

  function _buildViewModal(r, tx) {
    const shockOk = _assessShock(r);
    const irOk    = _assessIR(r);
    const field = (label, value, highlight) =>
      `<div style="display:flex;gap:.5rem;padding:.4rem 0;border-bottom:1px solid var(--gray-100)">
        <span style="font-size:.78rem;color:var(--gray-500);min-width:180px;flex-shrink:0">${label}</span>
        <span style="font-size:.78rem;font-weight:500;color:${highlight || 'var(--gray-800)'}">${value || '—'}</span>
      </div>`;
    return `
      <div style="max-height:70vh;overflow-y:auto">
        <div class="card" style="margin-bottom:.75rem;padding:1rem">
          <div style="font-weight:600;margin-bottom:.5rem">Dispatch Details</div>
          ${field('Transformer', tx ? `${tx.tagNumber} — ${tx.serialNumber}` : 'Unknown')}
          ${field('Dispatch Ref No.', r.dispatchRefNo)}
          ${field('Dispatch Date', fmtDate(r.dispatchDate))}
          ${field('Loading Date/Time', fmtDateTime(r.loadingDatetime))}
          ${field('Dispatched By', r.dispatchedBy)}
          ${field('Notes', r.notes)}
        </div>

        <div class="card" style="margin-bottom:.75rem;padding:1rem">
          <div style="font-weight:600;margin-bottom:.5rem">Shock Recorder</div>
          ${field('Serial Number', r.shockRecorderSerial)}
          ${field('Max G — X-axis', r.shockMaxGX !== null ? r.shockMaxGX + ' g' : null)}
          ${field('Max G — Y-axis', r.shockMaxGY !== null ? r.shockMaxGY + ' g' : null)}
          ${field('Max G — Z-axis', r.shockMaxGZ !== null ? r.shockMaxGZ + ' g' : null)}
          ${field('Alarm Limit', (r.shockAlarmLimitG ?? 3.0) + ' g')}
          ${field('Overall Assessment', shockOk ? 'ACCEPTABLE ✅' : 'EXCEEDED — INVESTIGATE ❌',
            shockOk ? 'var(--color-success)' : 'var(--color-danger)')}
        </div>

        <div class="card" style="margin-bottom:.75rem;padding:1rem">
          <div style="font-weight:600;margin-bottom:.5rem">CFT Insulation Resistance (Factory Cold)</div>
          ${field('HV to Earth (GΩ)', r.cftIrHvE !== null ? r.cftIrHvE + ' GΩ' : null)}
          ${field('LV to Earth (GΩ)', r.cftIrLvE !== null ? r.cftIrLvE + ' GΩ' : null)}
          ${field('HV to LV (GΩ)', r.cftIrHvLv !== null ? r.cftIrHvLv + ' GΩ' : null)}
          ${field('Test Voltage', r.cftTestVoltageKv ? r.cftTestVoltageKv + ' kV' : null)}
          ${field('Test Duration', r.cftTestDurationSec ? r.cftTestDurationSec + ' s' : null)}
          ${field('Test Date/Time', fmtDateTime(r.cftTestDatetime))}
          ${field('Overall Assessment', irOk ? 'ACCEPTABLE ✅' : 'CHECK REQUIRED ❌',
            irOk ? 'var(--color-success)' : 'var(--color-danger)')}
        </div>

        <div class="card" style="padding:1rem">
          <div style="font-weight:600;margin-bottom:.5rem">Dry Air / Nitrogen Blanket at Dispatch</div>
          ${field('Dew Point (°C)', r.dryAirDewPointC !== null ? r.dryAirDewPointC + ' °C' : null,
            r.dryAirDewPointC !== null ? (r.dryAirDewPointC <= -25 ? 'var(--color-success)' : 'var(--color-warning)') : null)}
          ${field('Acceptance Criterion', '≤ −25 °C')}
          ${field('Positive Pressure (kPa)', r.dryAirPressureKpa !== null ? r.dryAirPressureKpa + ' kPa' : null,
            r.dryAirPressureKpa !== null ? (r.dryAirPressureKpa > 0 ? 'var(--color-success)' : 'var(--color-danger)') : null)}
          ${field('Medium', r.dryAirMedium || 'Dry Air')}
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;margin-top:1rem">
        <button class="btn btn-ghost" data-csp-onclick="Modal.close()">Close</button>
      </div>`;
  }

  function _buildForm(r, transformers) {
    const isEdit = !!r;
    return `
      <form id="fdd-form" data-csp-onsubmit="event.preventDefault(); ViewDispatchData.save()">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
          <!-- Transformer & Dispatch Info -->
          <div class="form-group" style="grid-column:1/-1">
            <label for="fdd-tx" class="form-label">Transformer *</label>
            <select id="fdd-tx" class="form-control" required>
              <option value="">— Select Transformer —</option>
              ${transformers.map(t => `<option value="${t.id}" ${r?.transformerId === t.id ? 'selected' : ''}>${t.tagNumber} — ${t.serialNumber} (${t.make||'—'})</option>`).join('')}
            </select>
          </div>

          <div class="form-group">
            <label for="fdd-refno" class="form-label">Dispatch Ref. No. *</label>
            <input id="fdd-refno" class="form-control" type="text" placeholder="e.g. ABB-DISP-2025-001" required value="${r?.dispatchRefNo||''}">
          </div>
          <div class="form-group">
            <label for="fdd-dispdate" class="form-label">Dispatch Date *</label>
            <input id="fdd-dispdate" class="form-control" type="date" required value="${(r?.dispatchDate||'').slice(0,10)}">
          </div>
          <div class="form-group">
            <label for="fdd-loaddt" class="form-label">Loading Date/Time</label>
            <input id="fdd-loaddt" class="form-control" type="datetime-local" value="${_toLocalInput(r?.loadingDatetime)}">
          </div>
          <div class="form-group">
            <label for="fdd-by" class="form-label">Dispatched By (Name)</label>
            <input id="fdd-by" class="form-control" type="text" value="${r?.dispatchedBy||''}">
          </div>
          <div class="form-group">
            <label for="fdd-group" class="form-label">Consignment / Group Ref.</label>
            <input id="fdd-group" class="form-control" type="text" placeholder="Links multiple equipment — same customer / site / project"
                   value="${r?.consignmentGroup||''}">
          </div>
        </div>

        <!-- Transportation (R1 review, Section 02) -->
        <div class="card" style="padding:1rem;margin:.75rem 0">
          <div style="font-weight:600;margin-bottom:.75rem;font-size:.85rem">🚚 Transportation</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
            <div class="form-group">
              <label for="fdd-transport-type" class="form-label">Type of Transportation</label>
              <select id="fdd-transport-type" class="form-control" data-csp-onchange="ViewDispatchData.toggleMultimodal()">
                <option value="SINGLE_MODE" ${(r?.transportType||'SINGLE_MODE')==='SINGLE_MODE'?'selected':''}>Single Mode (Road Direct)</option>
                <option value="MULTI_MODAL" ${r?.transportType==='MULTI_MODAL'?'selected':''}>Multi Modal</option>
              </select>
            </div>
            <div class="form-group" data-multimodal style="${(r?.transportType==='MULTI_MODAL')?'':'display:none'}">
              <label for="fdd-mode-chain" class="form-label">Mode Chain</label>
              <select id="fdd-mode-chain" class="form-control">
                <option value="">— Select —</option>
                <option ${r?.modeChain==='Road → Sea → Road → Destination'?'selected':''}>Road → Sea → Road → Destination</option>
                <option ${r?.modeChain==='Road → Sea → Rail → Road → Destination'?'selected':''}>Road → Sea → Rail → Road → Destination</option>
                <option ${r?.modeChain==='Road → Air → Road → Destination'?'selected':''}>Road → Air → Road → Destination</option>
                <option ${r?.modeChain==='Other'?'selected':''}>Other</option>
              </select>
            </div>
            <div class="form-group" data-multimodal style="${(r?.transportType==='MULTI_MODAL')?'':'display:none'}">
              <label for="fdd-sr-locs" class="form-label">No. of Shock Recorder Reading Locations</label>
              <input id="fdd-sr-locs" class="form-control" type="number" min="1" value="${r?.shockReadingLocations??''}">
            </div>
            <div class="form-group" data-multimodal style="${(r?.transportType==='MULTI_MODAL')?'':'display:none'}">
              <label for="fdd-sfra-locs" class="form-label">No. of SFRA Reading Locations</label>
              <input id="fdd-sfra-locs" class="form-control" type="number" min="1" value="${r?.sfraReadingLocations??''}">
            </div>
          </div>
          <p data-multimodal style="font-size:.72rem;color:var(--gray-500);margin:.25rem 0 0;${(r?.transportType==='MULTI_MODAL')?'':'display:none'}">
            Multi-modal handling requires shock recorder readings and an SFRA test at every mode-shift location —
            record pressure, dew point and humidity with date &amp; time at each.
          </p>
        </div>

        <!-- Shock Recorder -->
        <div class="card" style="padding:1rem;margin:.75rem 0">
          <div style="font-weight:600;margin-bottom:.75rem;font-size:.85rem">📦 Shock Recorder</div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:.75rem">
            <div class="form-group" style="grid-column:1/3">
              <label for="fdd-sr-serial" class="form-label">Serial Number</label>
              <input id="fdd-sr-serial" class="form-control" type="text" placeholder="e.g. SR-2025-0041" value="${r?.shockRecorderSerial||''}">
            </div>
            <div class="form-group" style="grid-column:3/-1">
              <label for="fdd-sr-start" class="form-label">Recorder Start Date &amp; Time</label>
              <input id="fdd-sr-start" class="form-control" type="datetime-local" value="${_toLocalInput(r?.shockRecorderStart)}">
            </div>
            <div class="form-group">
              <label for="fdd-sr-gx" class="form-label">Max G — X axis</label>
              <input id="fdd-sr-gx" class="form-control" type="number" step="0.01" placeholder="g" value="${r?.shockMaxGX??''}">
            </div>
            <div class="form-group">
              <label for="fdd-sr-gy" class="form-label">Max G — Y axis</label>
              <input id="fdd-sr-gy" class="form-control" type="number" step="0.01" placeholder="g" value="${r?.shockMaxGY??''}">
            </div>
            <div class="form-group">
              <label for="fdd-sr-gz" class="form-label">Max G — Z axis</label>
              <input id="fdd-sr-gz" class="form-control" type="number" step="0.01" placeholder="g" value="${r?.shockMaxGZ??''}">
            </div>
            <div class="form-group">
              <label for="fdd-sr-limit" class="form-label">Alarm Limit (g)</label>
              <input id="fdd-sr-limit" class="form-control" type="number" step="0.1" value="${r?.shockAlarmLimitG ?? 3.0}">
            </div>
          </div>
          <p style="font-size:.72rem;color:var(--gray-500);margin:.25rem 0 0">CIGRE TB 722 recommended limit: 3.0 g. Values above limit require engineering review.</p>
        </div>

        <!-- CFT IR Values -->
        <div class="card" style="padding:1rem;margin:.75rem 0">
          <div style="font-weight:600;margin-bottom:.75rem;font-size:.85rem">⚡ CFT Insulation Resistance (Factory Cold)</div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.75rem">
            <div class="form-group">
              <label for="fdd-ir-hve" class="form-label">HV to Earth (GΩ)</label>
              <input id="fdd-ir-hve" class="form-control" type="number" step="0.01" placeholder="GΩ" value="${r?.cftIrHvE??''}">
            </div>
            <div class="form-group">
              <label for="fdd-ir-lve" class="form-label">LV to Earth (GΩ)</label>
              <input id="fdd-ir-lve" class="form-control" type="number" step="0.01" placeholder="GΩ" value="${r?.cftIrLvE??''}">
            </div>
            <div class="form-group">
              <label for="fdd-ir-hvlv" class="form-label">HV to LV (GΩ)</label>
              <input id="fdd-ir-hvlv" class="form-control" type="number" step="0.01" placeholder="GΩ" value="${r?.cftIrHvLv??''}">
            </div>
            <div class="form-group">
              <label for="fdd-ir-kv" class="form-label">Test Voltage (kV)</label>
              <input id="fdd-ir-kv" class="form-control" type="number" step="0.1" value="${r?.cftTestVoltageKv??5}">
            </div>
            <div class="form-group">
              <label for="fdd-ir-dur" class="form-label">Duration (seconds)</label>
              <input id="fdd-ir-dur" class="form-control" type="number" value="${r?.cftTestDurationSec??60}">
            </div>
            <div class="form-group">
              <label for="fdd-ir-dt" class="form-label">Test Date/Time</label>
              <input id="fdd-ir-dt" class="form-control" type="datetime-local" value="${_toLocalInput(r?.cftTestDatetime)}">
            </div>
          </div>
        </div>

        <!-- Dry Air -->
        <div class="card" style="padding:1rem;margin:.75rem 0">
          <div style="font-weight:600;margin-bottom:.75rem;font-size:.85rem">💨 Dry Air / N₂ Condition at Dispatch</div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.75rem">
            <div class="form-group">
              <label for="fdd-dp" class="form-label">Dew Point (°C)</label>
              <input id="fdd-dp" class="form-control" type="number" step="0.1" placeholder="e.g. -35" value="${r?.dryAirDewPointC??''}">
              <span style="font-size:.7rem;color:var(--gray-500)">Criterion: ≤ −25 °C</span>
            </div>
            <div class="form-group">
              <label for="fdd-pres" class="form-label">Positive Pressure (kPa)</label>
              <input id="fdd-pres" class="form-control" type="number" step="0.1" placeholder="e.g. 5" value="${r?.dryAirPressureKpa??''}">
              <span style="font-size:.7rem;color:var(--gray-500)">Criterion: > 0 kPa (positive)</span>
            </div>
            <div class="form-group">
              <label for="fdd-medium" class="form-label">Medium</label>
              <select id="fdd-medium" class="form-control">
                <option value="DRY_AIR" ${(r?.dryAirMedium||'DRY_AIR')==='DRY_AIR'?'selected':''}>Dry Air</option>
                <option value="NITROGEN" ${r?.dryAirMedium==='NITROGEN'?'selected':''}>Nitrogen (N₂)</option>
                <option value="OIL" ${r?.dryAirMedium==='OIL'?'selected':''}>Oil (Main Tank Fill)</option>
              </select>
            </div>
          </div>
        </div>

        <!-- Enroute pressure readings (R1 review, Section 02) -->
        <div class="card" style="padding:1rem;margin:.75rem 0">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.5rem">
            <div style="font-weight:600;font-size:.85rem">🛣️ En-route Pressure Readings (Transporter Inputs)</div>
            <button type="button" class="btn btn-secondary btn-sm" data-csp-onclick="ViewDispatchData.addEnrouteRow()">+ Add Reading</button>
          </div>
          <p style="font-size:.72rem;color:var(--gray-500);margin:0 0 .5rem">
            During transit the transporter records distance travelled per day, cumulative distance and the pressure
            gauge value as a photographic record. The photo is taken with the valve open — the valve must be closed
            again immediately after.
          </p>
          <div id="fdd-enroute-rows">
            ${(r?.enrouteReadings || []).map(er => _enrouteRowHtml(er)).join('')}
          </div>
        </div>

        <div class="form-group">
          <label for="fdd-notes" class="form-label">Notes / Observations</label>
          <textarea id="fdd-notes" class="form-control" rows="2">${r?.notes||''}</textarea>
        </div>

        <input type="hidden" id="fdd-edit-id" value="${r?.id||''}">
        <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
          <button type="button" class="btn btn-ghost" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Save Record'}</button>
        </div>
      </form>`;
  }

  /* R1 review: one editable en-route reading row */
  function _enrouteRowHtml(er = {}) {
    return `
      <div class="fdd-er-row" style="display:grid;grid-template-columns:1.4fr .8fr .8fr .8fr 1fr auto;gap:.4rem;margin-bottom:.35rem;align-items:center">
        <input class="form-control er-dt"    type="datetime-local" title="Date & time" value="${_toLocalInput(er.datetime)}">
        <input class="form-control er-day"   type="number" step="any" min="0" placeholder="km today"      title="Distance travelled this day (km)" value="${er.distanceDayKm ?? ''}">
        <input class="form-control er-cum"   type="number" step="any" min="0" placeholder="km cumulative" title="Cumulative distance (km)"          value="${er.distanceCumKm ?? ''}">
        <input class="form-control er-press" type="number" step="any"          placeholder="kPa"          title="Pressure value (kPa)"              value="${er.pressureKpa ?? ''}">
        <input class="form-control er-photo" type="text"                       placeholder="Photo ref."   title="Photographic record reference"     value="${er.photoRef || ''}">
        <button type="button" class="btn btn-ghost btn-sm" title="Remove" data-csp-onclick="this.closest('.fdd-er-row').remove()">✕</button>
      </div>`;
  }

  function addEnrouteRow() {
    const wrap = document.getElementById('fdd-enroute-rows');
    if (wrap) wrap.insertAdjacentHTML('beforeend', _enrouteRowHtml());
  }

  function toggleMultimodal() {
    const isMulti = document.getElementById('fdd-transport-type')?.value === 'MULTI_MODAL';
    document.querySelectorAll('[data-multimodal]').forEach(el => { el.style.display = isMulti ? '' : 'none'; });
  }

  function save() {
    const me = Auth.currentUser();
    if (!me) return;

    const v = val => document.getElementById(val)?.value?.trim() || null;
    const n = id  => { const v2 = parseFloat(document.getElementById(id)?.value); return isNaN(v2) ? null : v2; };

    const tid = v('fdd-tx');
    const refno = v('fdd-refno');
    const dispDate = v('fdd-dispdate');
    if (!tid || !refno || !dispDate) { toast('Transformer, Dispatch Ref No., and Dispatch Date are required.', 'error'); return; }

    const data = {
      transformerId:      tid,
      dispatchRefNo:      refno,
      dispatchDate:       dispDate ? new Date(dispDate).toISOString() : null,
      loadingDatetime:    v('fdd-loaddt') ? new Date(v('fdd-loaddt')).toISOString() : null,
      dispatchedBy:       v('fdd-by'),
      consignmentGroup:   v('fdd-group'),
      // Transportation (R1 review)
      transportType:        v('fdd-transport-type') || 'SINGLE_MODE',
      modeChain:            v('fdd-mode-chain'),
      shockReadingLocations: n('fdd-sr-locs'),
      sfraReadingLocations:  n('fdd-sfra-locs'),
      // En-route pressure readings (R1 review)
      enrouteReadings: [...document.querySelectorAll('#fdd-enroute-rows .fdd-er-row')].map(row => {
        const num = sel => { const x = parseFloat(row.querySelector(sel).value); return isNaN(x) ? null : x; };
        return {
          datetime:      row.querySelector('.er-dt').value ? new Date(row.querySelector('.er-dt').value).toISOString() : null,
          distanceDayKm: num('.er-day'),
          distanceCumKm: num('.er-cum'),
          pressureKpa:   num('.er-press'),
          photoRef:      row.querySelector('.er-photo').value.trim() || null,
        };
      }).filter(er => er.datetime || er.distanceDayKm !== null || er.distanceCumKm !== null || er.pressureKpa !== null || er.photoRef),
      // Shock recorder
      shockRecorderSerial: v('fdd-sr-serial'),
      shockRecorderStart:  v('fdd-sr-start') ? new Date(v('fdd-sr-start')).toISOString() : null,
      shockMaxGX:          n('fdd-sr-gx'),
      shockMaxGY:          n('fdd-sr-gy'),
      shockMaxGZ:          n('fdd-sr-gz'),
      shockAlarmLimitG:    n('fdd-sr-limit') ?? 3.0,
      // CFT IR
      cftIrHvE:           n('fdd-ir-hve'),
      cftIrLvE:           n('fdd-ir-lve'),
      cftIrHvLv:          n('fdd-ir-hvlv'),
      cftTestVoltageKv:   n('fdd-ir-kv'),
      cftTestDurationSec: n('fdd-ir-dur'),
      cftTestDatetime:    v('fdd-ir-dt') ? new Date(v('fdd-ir-dt')).toISOString() : null,
      // Dry air
      dryAirDewPointC:    n('fdd-dp'),
      dryAirPressureKpa:  n('fdd-pres'),
      dryAirMedium:       v('fdd-medium') || 'DRY_AIR',
      notes:              v('fdd-notes'),
    };

    const editId = v('fdd-edit-id');
    if (editId) {
      FDD.update(editId, data, me.id);
      toast('Dispatch record updated.', 'success');
    } else {
      FDD.create(data, me.id);
      toast('Dispatch record saved.', 'success');
    }
    Modal.close();
    render(tid);
  }

  function confirmDelete(id) {
    const r = FDD.find(id);
    if (!r) return;
    Modal.confirmDanger(
      'Delete Dispatch Record',
      `Delete dispatch record "${r.dispatchRefNo}"? This cannot be undone.`,
      () => {
        const tid = r.transformerId;
        FDD.remove(id, Auth.currentUser()?.id);
        toast('Record deleted.', 'success');
        render(tid);
      }
    );
  }

  return { render, openAdd, openEdit, openView, save, confirmDelete, addEnrouteRow, toggleMultimodal };
})();
