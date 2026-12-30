/**
 * views/thermal.js — Thermal Imaging (Thermography) Log
 *
 * Records infrared inspection findings per transformer component.
 * Severity is derived from delta-temperature (hotspot − ambient) per
 * IEC/IEEE guidelines. Supports full CRUD with admin-only delete,
 * live deltaT + severity feedback in the add form, and a component
 * summary grid.
 *
 * Table: thermalRecords
 * Fields: id, recCode, transformerId, workOrderId, inspectionDate,
 *         inspectedById, component, hotspotTempC, ambientTempC,
 *         deltaTempC, emissivity, loadAtTimePercent, severity,
 *         imageReference, finding, recommendation, actionRequired,
 *         actionTaken, status, createdAt, updatedAt
 */

const ViewThermal = globalThis.ViewThermal = (() => {

  /* ── Constants ──────────────────────────────────────────────────────── */

  const COMPONENTS = [
    'BUSHING_HV', 'BUSHING_LV', 'BUSHING_NEUTRAL', 'CABLE_TERMINATION',
    'TANK_BODY', 'RADIATOR', 'OLTC', 'CONSERVATOR', 'CONTROL_PANEL',
    'BUSBAR', 'OTHER',
  ];

  const COMPONENT_ICONS = {
    BUSHING_HV:        '⚡',
    BUSHING_LV:        '🔌',
    BUSHING_NEUTRAL:   '🔋',
    CABLE_TERMINATION: '🔗',
    TANK_BODY:         '🛢',
    RADIATOR:          '♨️',
    OLTC:              '⚙️',
    CONSERVATOR:       '🫙',
    CONTROL_PANEL:     '🖥',
    BUSBAR:            '📏',
    OTHER:             '🔍',
  };

  const SEVERITY_ORDER = ['NORMAL', 'MINOR', 'MODERATE', 'SEVERE', 'CRITICAL'];

  /* ── Pure helpers ────────────────────────────────────────────────────── */

  function _getSeverity(deltaT) {
    const d = parseFloat(deltaT);
    if (!Number.isFinite(d)) return null;
    if (d < 5)              return 'NORMAL';
    if (d < 15)             return 'MINOR';
    if (d < 40)             return 'MODERATE';
    if (d <= 70)            return 'SEVERE';
    return 'CRITICAL';
  }

  function _severityBadge(severity) {
    const map = {
      NORMAL:   '<span class="badge badge-success">NORMAL</span>',
      MINOR:    '<span class="badge badge-info">MINOR</span>',
      MODERATE: '<span class="badge badge-warning">MODERATE</span>',
      SEVERE:   `<span class="badge csp-style-3e19d3b759">SEVERE</span>`,
      CRITICAL: '<span class="badge badge-danger">CRITICAL</span>',
    };
    return map[severity] || `<span class="badge badge-outline">${severity || '—'}</span>`;
  }

  function _worstSeverity(severities) {
    let worst = -1;
    severities.forEach(s => {
      const idx = SEVERITY_ORDER.indexOf(s);
      if (idx > worst) worst = idx;
    });
    return worst >= 0 ? SEVERITY_ORDER[worst] : null;
  }

  function _fmtDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    return isNaN(d) ? dateStr : d.toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  function _today() {
    return new Date().toISOString().slice(0, 10);
  }

  function _nextCode() {
    const all = DB.all('thermalRecords');
    const nums = all
      .map(r => parseInt((r.recCode || '').replace('THR-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'THR-' + String(next).padStart(3, '0');
  }

  function _norm(r) {
    if (!r) return r;
    const d = r.deltaTempC != null ? r.deltaTempC : r.deltaT;
    return { ...r, severity: _getSeverity(d), status: r.status || 'OPEN' };
  }

  function _allRecords() {
    return DB.all('thermalRecords').map(_norm).sort((a, b) =>
      (b.inspectionDate || '').localeCompare(a.inspectionDate || ''));
  }

  function _recordsByTransformer(tid) {
    return DB.filter('thermalRecords', r => r.transformerId === tid).map(_norm)
      .sort((a, b) => (b.inspectionDate || '').localeCompare(a.inspectionDate || ''));
  }

  /* ── Render entry point ──────────────────────────────────────────────── */

  function render(transformerId) {
    if (transformerId) {
      _renderForTransformer(transformerId);
    } else {
      _renderPicker();
    }
  }

  /* ── Picker: all transformers ────────────────────────────────────────── */

  function _renderPicker() {
    setBreadcrumb([{ label: 'Thermal Imaging Log' }]);

    const transformers = Transformers.all();
    const allRecs      = _allRecords();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Thermal Imaging Log</div>
          <div class="page-sub">Infrared thermography inspection records across all transformers</div>
        </div>
      </div>

      ${transformers.length === 0
        ? `<div class="card"><div class="card-body"><div class="empty-state"><p>No transformers found. Add transformers first.</p></div></div></div>`
        : `<div class="card csp-style-b9e7e46305">
            <table class="data-table">
              <thead><tr>
                <th>Tag</th>
                <th>Serial No.</th>
                <th>MVA</th>
                <th>Inspections</th>
                <th>Open Actions</th>
                <th>Last Inspection</th>
                <th>Worst Severity</th>
                <th>Actions</th>
              </tr></thead>
              <tbody>
                ${transformers.map(t => {
                  const recs       = allRecs.filter(r => r.transformerId === t.id);
                  const openCount  = recs.filter(r => r.status === 'OPEN').length;
                  const lastRec    = recs[0] || null;
                  const worst      = _worstSeverity(recs.map(r => r.severity));
                  return `<tr>
                    <td class="font-medium csp-style-d760798ee1"
                        data-csp-onclick="${sealDelegatedAction`ViewThermal.render('${t.id}')`}">${t.tagNumber}</td>
                    <td class="font-mono csp-style-1fe8667280">${t.serialNumber}</td>
                    <td>${t.mvaRating} MVA</td>
                    <td class="csp-style-91a87015f4">
                      ${recs.length > 0
                        ? `<span class="font-medium">${recs.length}</span>`
                        : `<span class="csp-style-e5242a0e2c">0</span>`}
                    </td>
                    <td class="csp-style-91a87015f4">
                      ${openCount > 0
                        ? `<span class="badge badge-warning">${openCount}</span>`
                        : `<span class="csp-style-e5242a0e2c">—</span>`}
                    </td>
                    <td class="csp-style-9bcd21d223">${lastRec ? _fmtDate(lastRec.inspectionDate) : '<span class="csp-style-e5242a0e2c">Never</span>'}</td>
                    <td>${worst ? _severityBadge(worst) : '<span class="csp-style-e5242a0e2c">—</span>'}</td>
                    <td>
                      <div class="csp-style-5600189ee1">
                        <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewThermal.render('${t.id}')`}">View</button>
                        <button class="btn btn-sm btn-primary" data-csp-onclick="${sealDelegatedAction`ViewThermal.openAddModal('${t.id}')`}">+ Inspect</button>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`}
    `);
  }

  /* ── Detail view for a single transformer ────────────────────────────── */

  function _renderForTransformer(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const recs       = _recordsByTransformer(transformerId);
    const openCount  = recs.filter(r => r.status === 'OPEN').length;
    const critSevere = recs.filter(r => r.severity === 'CRITICAL' || r.severity === 'SEVERE').length;
    const lastRec    = recs[0] || null;
    const isAdmin    = Auth.can(['ADMIN']);

    setBreadcrumb([
      { label: 'Thermal Imaging Log', href: '/thermal' },
      { label: t.tagNumber },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Thermal Log — ${t.tagNumber}</div>
          <div class="page-sub">${t.serialNumber} · ${t.mvaRating} MVA · ${t.kvPrimary} kV primary</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`ViewThermal.render()`}">← All Transformers</button>
          <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewThermal.openAddModal('${t.id}')`}">+ New Inspection</button>
        </div>
      </div>

      <!-- Transformer info card -->
      <div class="card mb-4">
        <div class="card-header">
          <h3>Transformer Details</h3>
          <span class="badge badge-outline">${t.status || '—'}</span>
        </div>
        <div class="card-body">
          <div class="csp-style-e9f9234b40">
            <div><div class="csp-style-5d1d9d66ee">Tag Number</div><div class="csp-style-c4288c8602">${t.tagNumber}</div></div>
            <div><div class="csp-style-5d1d9d66ee">Serial Number</div><div class="csp-style-9facb9da2a">${t.serialNumber}</div></div>
            <div><div class="csp-style-5d1d9d66ee">MVA Rating</div><div class="csp-style-c4288c8602">${t.mvaRating} MVA</div></div>
            <div><div class="csp-style-5d1d9d66ee">Primary Voltage</div><div class="csp-style-c4288c8602">${t.kvPrimary} kV</div></div>
          </div>
        </div>
      </div>

      <!-- KPI bar -->
      <div class="csp-style-c47046c73e">
        <div class="card csp-style-860db85bee">
          <div class="csp-style-f23931c491">${recs.length}</div>
          <div class="csp-style-a9bfe6ffca">Total Inspections</div>
        </div>
        <div class="card csp-style-860db85bee">
          <div data-csp-style="font-size:1.75rem;font-weight:700;color:${openCount > 0 ? '#f59e0b' : 'var(--color-success)'}">${openCount}</div>
          <div class="csp-style-a9bfe6ffca">Open Actions</div>
        </div>
        <div class="card csp-style-860db85bee">
          <div data-csp-style="font-size:1.75rem;font-weight:700;color:${critSevere > 0 ? 'var(--color-danger)' : 'var(--color-text-muted)'}">${critSevere}</div>
          <div class="csp-style-a9bfe6ffca">Critical / Severe</div>
        </div>
        <div class="card csp-style-860db85bee">
          <div class="csp-style-fceae1886a">${lastRec ? _fmtDate(lastRec.inspectionDate) : '—'}</div>
          <div class="csp-style-a9bfe6ffca">Last Inspection</div>
        </div>
      </div>

      <!-- Component summary -->
      ${_buildComponentSummary(recs)}

      <!-- Full records table -->
      <div class="card csp-style-fc511f0ce0">
        <div class="card-header"><h3>Inspection Records (${recs.length})</h3></div>
        ${recs.length === 0
          ? `<div class="card-body"><div class="empty-state">
               <p>No thermal inspections recorded yet for this transformer.</p>
               <button class="btn btn-primary csp-style-2239d6d55d" data-csp-onclick="${sealDelegatedAction`ViewThermal.openAddModal('${t.id}')`}">+ Record First Inspection</button>
             </div></div>`
          : `<div class="csp-style-0ddf068bfb">
               <table class="data-table">
                 <thead><tr>
                   <th>Code</th><th>Date</th><th>Component</th>
                   <th>Hotspot (°C)</th><th>Ambient (°C)</th><th>ΔT (°C)</th>
                   <th>Load %</th><th>Severity</th><th>Status</th>
                   <th>Inspector</th><th>Image Ref.</th><th>Actions</th>
                 </tr></thead>
                 <tbody>
                   ${recs.map(r => {
                     const users = DB.all('users');
                     const inspector = users.find(u => u.id === r.inspectedById);
                     return `<tr>
                       <td class="font-mono csp-style-1fe8667280">${r.recCode}</td>
                       <td class="csp-style-c96b3499cc">${_fmtDate(r.inspectionDate)}</td>
                       <td class="csp-style-86abdab991">
                         <span class="csp-style-c53eff106c">${COMPONENT_ICONS[r.component] || ''}</span>
                         <span class="csp-style-1fe8667280">${(r.component || '').replace(/_/g, ' ')}</span>
                       </td>
                       <td class="csp-style-54c2afb7ba">${r.hotspotTempC != null ? r.hotspotTempC : '—'}</td>
                       <td class="csp-style-54c2afb7ba">${r.ambientTempC != null ? r.ambientTempC : '—'}</td>
                       <td class="csp-style-f3535dcd0c">${r.deltaTempC != null ? r.deltaTempC.toFixed(1) : '—'}</td>
                       <td class="csp-style-54c2afb7ba">${r.loadAtTimePercent != null ? r.loadAtTimePercent + '%' : '—'}</td>
                       <td>${_severityBadge(r.severity)}</td>
                       <td>
                         ${r.status === 'OPEN'
                           ? `<span class="badge badge-warning">OPEN</span>`
                           : r.status === 'ACTION_TAKEN'
                             ? `<span class="badge badge-info">ACTION TAKEN</span>`
                             : `<span class="badge badge-success">CLOSED</span>`}
                       </td>
                       <td class="csp-style-9bcd21d223">${inspector ? inspector.fullName : '—'}</td>
                       <td class="csp-style-a5495b60b2" title="${r.imageReference || ''}">${r.imageReference || '—'}</td>
                       <td>
                         <div class="csp-style-7555b7c290">
                           <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewThermal.openUpdateModal('${r.id}')`}">Update</button>
                           ${isAdmin ? `<button class="btn btn-sm btn-danger" data-csp-onclick="${sealDelegatedAction`ViewThermal.deleteRecord('${r.id}')`}">Delete</button>` : ''}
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

  /* ── Component summary grid ──────────────────────────────────────────── */

  function _buildComponentSummary(recs) {
    if (recs.length === 0) return '';

    const byComponent = {};
    recs.forEach(r => {
      if (!byComponent[r.component]) byComponent[r.component] = [];
      byComponent[r.component].push(r);
    });

    const entries = Object.keys(byComponent).sort();
    if (entries.length === 0) return '';

    return `
      <div class="card">
        <div class="card-header"><h3>Summary by Component</h3></div>
        <div class="card-body">
          <div class="csp-style-66ed3f6cf2">
            ${entries.map(comp => {
              const cRecs   = byComponent[comp];
              const worst   = _worstSeverity(cRecs.map(r => r.severity));
              const lastRec = cRecs[0];
              return `
                <div class="csp-style-47f02db2f9">
                  <div class="csp-style-34fd36b04a">
                    <span class="csp-style-f15bdb61bd">${COMPONENT_ICONS[comp] || '🔍'}</span>
                    <span class="csp-style-9ad44ab960">${comp.replace(/_/g, ' ')}</span>
                  </div>
                  <div class="csp-style-cf26bba269">${cRecs.length} inspection${cRecs.length !== 1 ? 's' : ''}</div>
                  <div class="csp-style-495e1c8674">${worst ? _severityBadge(worst) : ''}</div>
                  <div class="csp-style-bf74c10e48">Last: ${_fmtDate(lastRec.inspectionDate)}</div>
                </div>`;
            }).join('')}
          </div>
        </div>
      </div>`;
  }

  /* ── Add inspection modal ────────────────────────────────────────────── */

  function openAddModal(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const workOrders = DB.filter('workOrders', wo => wo.transformerId === transformerId);
    const users      = DB.all('users').filter(u => u.isActive);

    Modal.open(`New Thermal Inspection — ${t.tagNumber}`, `
      <form id="thr-add-form">
        <div class="csp-style-f1117a4a4f">
          <div class="form-group">
            <label for="thr-date" class="form-label">Inspection Date *</label>
            <input id="thr-date" class="form-control" type="date" required value="${_today()}">
          </div>
          <div class="form-group">
            <label for="thr-inspector" class="form-label">Inspector *</label>
            <select id="thr-inspector" class="form-control" required>
              <option value="">Select inspector</option>
              ${users.map(u => `<option value="${u.id}">${esc(u.fullName)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="csp-style-f1117a4a4f">
          <div class="form-group">
            <label for="thr-component" class="form-label">Component *</label>
            <select id="thr-component" class="form-control" required>
              <option value="">Select component</option>
              ${COMPONENTS.map(c => `<option value="${c}">${COMPONENT_ICONS[c]} ${c.replace(/_/g, ' ')}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="thr-load" class="form-label">Load at Time of Inspection (%)</label>
            <input id="thr-load" class="form-control" type="number" min="0" max="100" step="1" placeholder="e.g. 75">
          </div>
        </div>

        <div class="csp-style-0e4615afa6">
          <div class="form-group">
            <label for="thr-hotspot" class="form-label">Hotspot Temp (°C) *</label>
            <input id="thr-hotspot" class="form-control" type="number" step="0.1" required placeholder="e.g. 85.5"
                   data-csp-oninput="${sealDelegatedAction`ViewThermal._updateDeltaLive()`}">
          </div>
          <div class="form-group">
            <label for="thr-ambient" class="form-label">Ambient Temp (°C) *</label>
            <input id="thr-ambient" class="form-control" type="number" step="0.1" required placeholder="e.g. 32.0"
                   data-csp-oninput="${sealDelegatedAction`ViewThermal._updateDeltaLive()`}">
          </div>
          <div class="form-group">
            <label class="form-label">ΔT (°C)</label>
            <div class="csp-style-ff92dd3a0b">
              <span class="csp-style-6343e6fbba" id="thr-delta-val">—</span>
              <span class="csp-style-33b583b65a" id="thr-delta-badge"></span>
            </div>
          </div>
        </div>

        <div class="csp-style-f1117a4a4f">
          <div class="form-group">
            <label for="thr-emissivity" class="form-label">Emissivity (0.1–1.0)</label>
            <input id="thr-emissivity" class="form-control" type="number" min="0.1" max="1.0" step="0.01" value="0.95">
          </div>
          <div class="form-group">
            <label for="thr-imgref" class="form-label">Image Reference</label>
            <input id="thr-imgref" class="form-control" type="text" placeholder="e.g. IR_2026-03-28_001.jpg">
          </div>
        </div>

        <div class="form-group">
          <label for="thr-finding" class="form-label">Finding</label>
          <textarea id="thr-finding" class="form-control" rows="3" placeholder="Describe observed hotspot, condition, any anomalies…"></textarea>
        </div>

        <div class="form-group">
          <label for="thr-recommendation" class="form-label">Recommendation</label>
          <textarea id="thr-recommendation" class="form-control" rows="2" placeholder="Recommended corrective or monitoring action…"></textarea>
        </div>

        <div class="form-group">
          <label class="form-label csp-style-79731a164c">
            <input type="checkbox" id="thr-action-required" data-csp-onchange="${sealDelegatedAction`ViewThermal._toggleActionTaken()`}">
            <span>Action Required</span>
          </label>
        </div>

        <div class="csp-style-6b99de8b69" id="thr-action-taken-wrap">
          <div class="form-group">
            <label for="thr-action-taken" class="form-label">Action Taken</label>
            <textarea id="thr-action-taken" class="form-control" rows="2" placeholder="Describe action already taken, if any…"></textarea>
          </div>
        </div>

        <div class="form-group">
          <label for="thr-wo" class="form-label">Work Order (optional)</label>
          <select id="thr-wo" class="form-control">
            <option value="">— Not linked —</option>
            ${workOrders.map(wo => `<option value="${wo.id}">${wo.workOrderCode}${wo.type ? ' — ' + wo.type.replace(/_/g, ' ') : ''}</option>`).join('')}
          </select>
        </div>

        <div class="csp-style-10b611db3c">
          <button type="button" class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Inspection</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('thr-add-form').addEventListener('submit', e => {
      e.preventDefault();
      createRecord(transformerId);
    });
  }

  /* ── Live deltaT update (called via oninput on temp fields) ─────────── */

  function _updateDeltaLive() {
    const h = parseFloat(document.getElementById('thr-hotspot')?.value);
    const a = parseFloat(document.getElementById('thr-ambient')?.value);
    const deltaEl  = document.getElementById('thr-delta-val');
    const badgeEl  = document.getElementById('thr-delta-badge');
    if (!deltaEl || !badgeEl) return;
    if (isNaN(h) || isNaN(a)) {
      deltaEl.textContent = '—';
      badgeEl.innerHTML   = '';
      return;
    }
    const delta = h - a;
    deltaEl.textContent = delta.toFixed(1) + ' °C';
    badgeEl.innerHTML   = _severityBadge(_getSeverity(delta));
  }

  /* ── Toggle action-taken textarea ───────────────────────────────────── */

  function _toggleActionTaken() {
    const cb   = document.getElementById('thr-action-required');
    const wrap = document.getElementById('thr-action-taken-wrap');
    if (!cb || !wrap) return;
    wrap.style.display = cb.checked ? '' : 'none';
  }

  /* ── Create record ───────────────────────────────────────────────────── */

  function createRecord(transformerId) {
    const u = Auth.currentUser();

    const hotspot = parseFloat(document.getElementById('thr-hotspot')?.value);
    const ambient = parseFloat(document.getElementById('thr-ambient')?.value);
    const component = document.getElementById('thr-component')?.value;
    const inspectedById = document.getElementById('thr-inspector')?.value;

    if (!component)                     { toast('Select a component', 'warning'); return; }
    if (!inspectedById)                 { toast('Select an inspector', 'warning'); return; }
    if (!Number.isFinite(hotspot) || !Number.isFinite(ambient) || !Number.isFinite(hotspot - ambient)) { toast('Enter valid temperature values', 'warning'); return; }

    const delta    = hotspot - ambient;
    const severity = _getSeverity(delta);
    const actionRequired = document.getElementById('thr-action-required')?.checked || false;

    const rec = DB.insert('thermalRecords', {
      recCode:           _nextCode(),
      transformerId,
      workOrderId:       document.getElementById('thr-wo')?.value || null,
      inspectionDate:    document.getElementById('thr-date')?.value || _today(),
      inspectedById,
      component,
      hotspotTempC:      hotspot,
      ambientTempC:      ambient,
      deltaTempC:        parseFloat(delta.toFixed(2)),
      emissivity:        parseFloat(document.getElementById('thr-emissivity')?.value) || 0.95,
      loadAtTimePercent: parseFloat(document.getElementById('thr-load')?.value) || null,
      severity,
      imageReference:    document.getElementById('thr-imgref')?.value?.trim() || null,
      finding:           document.getElementById('thr-finding')?.value?.trim() || null,
      recommendation:    document.getElementById('thr-recommendation')?.value?.trim() || null,
      actionRequired,
      actionTaken:       actionRequired ? (document.getElementById('thr-action-taken')?.value?.trim() || null) : null,
      status:            'OPEN',
      createdAt:         new Date().toISOString(),
      updatedAt:         new Date().toISOString(),
    });

    DB.audit(u.id, 'ThermalRecord', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast(`Thermal record ${rec.recCode} saved (${severity})`, 'success');
    _renderForTransformer(transformerId);
  }

  /* ── Update modal (status / action taken / recommendation) ──────────── */

  function openUpdateModal(id) {
    const r = _norm(DB.find('thermalRecords', id));
    if (!r) { toast('Record not found', 'danger'); return; }

    Modal.open(`Update Record — ${r.recCode}`, `
      <form id="thr-update-form">
        <div class="alert alert-info csp-style-363cdaa22c">
          <strong>${(r.component || '').replace(/_/g, ' ')}</strong> —
          ΔT ${r.deltaTempC != null ? r.deltaTempC.toFixed(1) : '—'} °C — ${_severityBadge(r.severity)}
          <br><span class="csp-style-7165d4467e">Inspection date: ${_fmtDate(r.inspectionDate)}</span>
        </div>

        <div class="form-group">
          <label for="thr-upd-status" class="form-label">Status *</label>
          <select id="thr-upd-status" class="form-control" required>
            <option value="OPEN"        ${r.status === 'OPEN'         ? 'selected' : ''}>OPEN</option>
            <option value="ACTION_TAKEN" ${r.status === 'ACTION_TAKEN' ? 'selected' : ''}>ACTION TAKEN</option>
            <option value="CLOSED"      ${r.status === 'CLOSED'       ? 'selected' : ''}>CLOSED</option>
          </select>
        </div>

        <div class="form-group">
          <label for="thr-upd-recommendation" class="form-label">Recommendation</label>
          <textarea id="thr-upd-recommendation" class="form-control" rows="2">${esc(r.recommendation || '')}</textarea>
        </div>

        <div class="form-group">
          <label for="thr-upd-action-taken" class="form-label">Action Taken</label>
          <textarea id="thr-upd-action-taken" class="form-control" rows="3" placeholder="Describe corrective actions taken…">${r.actionTaken || ''}</textarea>
        </div>

        <div class="csp-style-10b611db3c">
          <button type="button" class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    `);

    document.getElementById('thr-update-form').addEventListener('submit', e => {
      e.preventDefault();
      updateRecord(id);
    });
  }

  /* ── Update record ───────────────────────────────────────────────────── */

  function updateRecord(id) {
    const r = DB.find('thermalRecords', id);
    if (!r) { toast('Record not found', 'danger'); return; }

    const u     = Auth.currentUser();
    const patch = {
      status:         document.getElementById('thr-upd-status')?.value || r.status,
      recommendation: document.getElementById('thr-upd-recommendation')?.value?.trim() || null,
      actionTaken:    document.getElementById('thr-upd-action-taken')?.value?.trim() || null,
      updatedAt:      new Date().toISOString(),
    };

    DB.update('thermalRecords', id, patch);
    DB.audit(u.id, 'ThermalRecord', id, 'UPDATE', r, { ...r, ...patch });
    Modal.close();
    toast('Thermal record updated', 'success');
    _renderForTransformer(r.transformerId);
  }

  /* ── Delete record (ADMIN only) ──────────────────────────────────────── */

  function deleteRecord(id) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete thermal records', 'danger'); return; }

    const r = DB.find('thermalRecords', id);
    if (!r) { toast('Record not found', 'danger'); return; }

    Modal.confirmDanger('Delete Thermal Record', `Delete thermal record ${r.recCode} (${_fmtDate(r.inspectionDate)})? This cannot be undone.`, () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'ThermalRecord', id, 'DELETE', r, null);
      DB.delete('thermalRecords', id);
      toast('Thermal record deleted', 'success');
      _renderForTransformer(r.transformerId);
    });
  }

  /* ── Public API ──────────────────────────────────────────────────────── */

  return {
    render,
    openAddModal,
    createRecord,
    openUpdateModal,
    updateRecord,
    deleteRecord,
    _getSeverity,
    _severityBadge,
    _updateDeltaLive,
    _toggleActionTaken,
  };

})();
