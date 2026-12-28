/**
 * views/energymeter.js — Energy Meter Log
 *
 * Tracks kWh / kVAR / MDI readings per transformer across reading types:
 * PRE_COMMISSIONING, POST_COMMISSIONING, PERIODIC, FINAL.
 * Provides a PRE vs POST comparison card and a voltage unbalance check.
 *
 * Table: meterReadings
 * Fields: id, transformerId, workOrderId, readingType, meterNumber,
 *         readingDate, activeEnergyKwh, reactiveEnergyKvar, maxDemandKw,
 *         voltageR, voltageY, voltageB, currentR, currentY, currentB,
 *         powerFactor, frequency, recordedById, notes, createdAt, updatedAt
 */

const ViewEnergyMeter = (() => {

  /* ── Reading type meta ───────────────────────────────────────────────── */
  const READING_TYPES = ['PRE_COMMISSIONING', 'POST_COMMISSIONING', 'PERIODIC', 'FINAL'];

  const TYPE_META = {
    PRE_COMMISSIONING:  { icon: '📋', label: 'Pre-Commissioning',  cls: 'badge-info'    },
    POST_COMMISSIONING: { icon: '✅', label: 'Post-Commissioning', cls: 'badge-success' },
    PERIODIC:           { icon: '🔄', label: 'Periodic',           cls: 'badge-outline' },
    FINAL:              { icon: '🏁', label: 'Final',              cls: 'badge-warning' },
  };

  function typeBadge(readingType) {
    const m = TYPE_META[readingType] || { icon: '', label: readingType || 'Unclassified', cls: 'badge-outline' };
    return `<span class="badge ${m.cls}">${m.icon} ${m.label}</span>`;
  }

  /* ── Date helpers ────────────────────────────────────────────────────── */
  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  function fmtD(dateStr) {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  /* ── Data helpers ────────────────────────────────────────────────────── */
  function allReadings() {
    return DB.all('meterReadings').sort((a, b) => String(b.readingDate || '').localeCompare(String(a.readingDate || '')));
  }

  function readingsByTransformer(tid) {
    return DB.filter('meterReadings', r => r.transformerId === tid)
      .sort((a, b) => String(b.readingDate || '').localeCompare(String(a.readingDate || '')));
  }

  function latestOfType(tid, type) {
    return readingsByTransformer(tid).find(r => r.readingType === type) || null;
  }

  /* ── Render entry point ──────────────────────────────────────────────── */
  function render(transformerId) {
    if (transformerId) { renderForTransformer(transformerId); return; }
    renderPicker();
  }

  /* ── Picker: transformer table with reading counts ───────────────────── */
  function renderPicker() {
    setBreadcrumb([{ label: 'Energy Meter Log' }]);
    const transformers = Transformers.all();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Energy Meter Log</div>
          <div class="page-sub">kWh / kVAR / MDI readings across all transformers</div>
        </div>
      </div>

      <div class="card" style="padding:0;overflow-x:auto">
        <table class="data-table">
          <thead>
            <tr>
              <th>Tag Number</th>
              <th>Serial No.</th>
              <th>MVA</th>
              <th>Total Readings</th>
              <th>Latest kWh</th>
              <th>Latest Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${transformers.length === 0
              ? `<tr><td colspan="7"><div class="empty-state"><p>No transformers found</p></div></td></tr>`
              : transformers.map(t => {
                  const readings = readingsByTransformer(t.id);
                  const latest   = readings[0] || null;
                  return `<tr>
                    <td class="font-medium" style="cursor:pointer;color:var(--color-primary)"
                        data-csp-onclick="ViewEnergyMeter.render('${t.id}')">${t.tagNumber}</td>
                    <td class="font-mono" style="font-size:.82rem">${t.serialNumber}</td>
                    <td>${t.mvaRating} MVA</td>
                    <td style="text-align:center">
                      ${readings.length > 0
                        ? `<span class="font-medium">${readings.length}</span>`
                        : `<span style="color:var(--color-text-muted)">0</span>`}
                    </td>
                    <td class="font-medium">
                      ${latest && latest.activeEnergyKwh != null
                        ? `${Number(latest.activeEnergyKwh).toLocaleString()} kWh`
                        : `<span style="color:var(--color-text-muted)">—</span>`}
                    </td>
                    <td style="font-size:.85rem">
                      ${latest ? fmtD(latest.readingDate) : `<span style="color:var(--color-text-muted)">—</span>`}
                    </td>
                    <td>
                      <div style="display:flex;gap:.4rem;flex-wrap:wrap">
                        <button class="btn btn-sm btn-outline" data-csp-onclick="ViewEnergyMeter.render('${t.id}')">View</button>
                        <button class="btn btn-sm btn-primary" data-csp-onclick="ViewEnergyMeter.openAddModal('${t.id}')">+ Log</button>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  /* ── Single transformer meter log ─────────────────────────────────────── */
  function renderForTransformer(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const readings  = readingsByTransformer(transformerId);
    const latest    = readings[0] || null;
    const pre       = latestOfType(transformerId, 'PRE_COMMISSIONING');
    const post      = latestOfType(transformerId, 'POST_COMMISSIONING');
    const isAdmin   = Auth.can(['ADMIN']);

    setBreadcrumb([
      { label: 'Energy Meter Log', href: '/energymeter' },
      { label: t.tagNumber },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Energy Meter Log — ${t.tagNumber}</div>
          <div class="page-sub">${t.serialNumber} · ${t.mvaRating} MVA · ${t.kvPrimary}/${t.kvSecondary} kV</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" data-csp-onclick="ViewEnergyMeter.openAddModal('${t.id}')">+ Log Reading</button>
        </div>
      </div>

      <!-- KPI row -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:1rem;margin-bottom:1.25rem">
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.6rem;font-weight:700;color:var(--color-primary)">${readings.length}</div>
          <div style="font-size:.78rem;color:var(--color-text-muted);margin-top:.2rem">Total Readings</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.2rem;font-weight:700">
            ${latest && latest.activeEnergyKwh != null ? `${Number(latest.activeEnergyKwh).toLocaleString()}` : '—'}
          </div>
          <div style="font-size:.78rem;color:var(--color-text-muted);margin-top:.2rem">Latest Active Energy (kWh)</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.2rem;font-weight:700">
            ${latest && latest.powerFactor != null ? Number(latest.powerFactor).toFixed(3) : '—'}
          </div>
          <div style="font-size:.78rem;color:var(--color-text-muted);margin-top:.2rem">Latest Power Factor</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.2rem;font-weight:700">
            ${latest && latest.maxDemandKw != null ? `${Number(latest.maxDemandKw).toLocaleString()}` : '—'}
          </div>
          <div style="font-size:.78rem;color:var(--color-text-muted);margin-top:.2rem">Latest Max Demand (kW)</div>
        </div>
      </div>

      <!-- PRE vs POST comparison card -->
      ${buildPrePostCard(pre, post)}

      <!-- Full readings table -->
      <div class="card" style="padding:0;overflow-x:auto">
        <div style="padding:.85rem 1rem;border-bottom:1px solid var(--color-border)">
          <h3 style="font-size:.9rem;margin:0;font-weight:600">All Readings (${readings.length})</h3>
        </div>
        ${readings.length === 0
          ? `<div style="padding:2rem"><div class="empty-state"><p>No meter readings logged yet for this transformer</p><button class="btn btn-primary" style="margin-top:.75rem" data-csp-onclick="ViewEnergyMeter.openAddModal('${t.id}')">+ Log First Reading</button></div></div>`
          : `<div style="overflow-x:auto">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Date</th>
                    <th>Meter No.</th>
                    <th>Active Energy (kWh)</th>
                    <th>Reactive (kVAR)</th>
                    <th>Max Demand (kW)</th>
                    <th>PF</th>
                    <th>Freq (Hz)</th>
                    <th>Voltage R/Y/B (kV)</th>
                    <th>Current R/Y/B (A)</th>
                    <th>Notes</th>
                    ${isAdmin ? '<th></th>' : ''}
                  </tr>
                </thead>
                <tbody>
                  ${readings.map(r => `
                    <tr>
                      <td style="white-space:nowrap">${typeBadge(r.readingType)}</td>
                      <td style="font-size:.85rem">${fmtD(r.readingDate)}</td>
                      <td class="font-mono" style="font-size:.82rem">${r.meterNumber || `<span style="color:var(--color-text-muted)">—</span>`}</td>
                      <td class="font-medium">${r.activeEnergyKwh != null ? Number(r.activeEnergyKwh).toLocaleString() : `<span style="color:var(--color-text-muted)">—</span>`}</td>
                      <td>${r.reactiveEnergyKvar != null ? Number(r.reactiveEnergyKvar).toLocaleString() : `<span style="color:var(--color-text-muted)">—</span>`}</td>
                      <td>${r.maxDemandKw != null ? Number(r.maxDemandKw).toLocaleString() : `<span style="color:var(--color-text-muted)">—</span>`}</td>
                      <td>${r.powerFactor != null ? Number(r.powerFactor).toFixed(3) : `<span style="color:var(--color-text-muted)">—</span>`}</td>
                      <td>${r.frequency != null ? r.frequency : `<span style="color:var(--color-text-muted)">—</span>`}</td>
                      <td style="font-size:.82rem;white-space:nowrap">
                        ${(r.voltageR != null || r.voltageY != null || r.voltageB != null)
                          ? `${r.voltageR ?? '—'} / ${r.voltageY ?? '—'} / ${r.voltageB ?? '—'}`
                          : `<span style="color:var(--color-text-muted)">—</span>`}
                      </td>
                      <td style="font-size:.82rem;white-space:nowrap">
                        ${(r.currentR != null || r.currentY != null || r.currentB != null)
                          ? `${r.currentR ?? '—'} / ${r.currentY ?? '—'} / ${r.currentB ?? '—'}`
                          : `<span style="color:var(--color-text-muted)">—</span>`}
                      </td>
                      <td style="font-size:.82rem;max-width:160px;white-space:normal">
                        ${r.notes ? esc(r.notes) : `<span style="color:var(--color-text-muted)">—</span>`}
                      </td>
                      ${isAdmin ? `<td><button class="btn btn-sm btn-danger" data-csp-onclick="ViewEnergyMeter.deleteReading('${r.id}','${t.id}')">Delete</button></td>` : ''}
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>`}
      </div>
    `);
  }

  /* ── PRE vs POST comparison card ─────────────────────────────────────── */
  function buildPrePostCard(pre, post) {
    if (!pre && !post) return '';

    if (!pre || !post) {
      const which = pre ? 'Pre-Commissioning' : 'Post-Commissioning';
      const missing = pre ? 'Post-Commissioning' : 'Pre-Commissioning';
      return `
        <div class="alert alert-info" style="margin-bottom:1.25rem">
          <strong>${which}</strong> reading exists. Log a <strong>${missing}</strong> reading to enable comparison.
        </div>`;
    }

    // Both exist — build comparison
    function cmpCell(preVal, postVal, unit, higherIsBetter) {
      if (preVal == null && postVal == null) return ['—', '—', ''];
      const fmt = v => v != null ? `${Number(v).toLocaleString()} ${unit}` : '—';
      if (preVal == null || postVal == null) return [fmt(preVal), fmt(postVal), ''];
      const improved = higherIsBetter ? (postVal > preVal) : (postVal < preVal);
      const worsened = higherIsBetter ? (postVal < preVal) : (postVal > preVal);
      const color    = improved ? 'var(--color-success)' : worsened ? 'var(--color-danger)' : 'inherit';
      return [fmt(preVal), `<span style="color:${color};font-weight:600">${fmt(postVal)}</span>`, color];
    }

    const [preKwh,  postKwh  ] = cmpCell(pre.activeEnergyKwh,  post.activeEnergyKwh,  'kWh', true);
    const [preMd,   postMd   ] = cmpCell(pre.maxDemandKw,       post.maxDemandKw,       'kW',  true);
    const [prePf,   postPf   ] = cmpCell(pre.powerFactor,       post.powerFactor,       '',    true);
    const [preKvar, postKvar ] = cmpCell(pre.reactiveEnergyKvar, post.reactiveEnergyKvar, 'kVAR', false);

    const rows = [
      ['Active Energy', preKwh,  postKwh ],
      ['Max Demand',    preMd,   postMd  ],
      ['Power Factor',  prePf,   postPf  ],
      ['Reactive Energy', preKvar, postKvar],
    ];

    return `
      <div class="card" style="margin-bottom:1.25rem">
        <div style="padding:.85rem 1rem;border-bottom:1px solid var(--color-border)">
          <h3 style="font-size:.9rem;margin:0;font-weight:600">Pre vs Post Commissioning Comparison</h3>
        </div>
        <div style="padding:1rem;overflow-x:auto">
          <table style="width:100%;border-collapse:collapse">
            <thead>
              <tr>
                <th style="text-align:left;font-size:.78rem;color:var(--color-text-muted);font-weight:500;padding:.4rem .6rem;border-bottom:1px solid var(--color-border-light)">Parameter</th>
                <th style="text-align:center;font-size:.78rem;color:var(--color-text-muted);font-weight:500;padding:.4rem .6rem;border-bottom:1px solid var(--color-border-light)">📋 Pre-Commissioning<br><span style="font-weight:400;color:var(--color-text-muted)">${fmtD(pre.readingDate)}</span></th>
                <th style="text-align:center;font-size:.8rem;color:var(--color-text-muted);padding:.4rem;border-bottom:1px solid var(--color-border-light)">→</th>
                <th style="text-align:center;font-size:.78rem;color:var(--color-text-muted);font-weight:500;padding:.4rem .6rem;border-bottom:1px solid var(--color-border-light)">✅ Post-Commissioning<br><span style="font-weight:400;color:var(--color-text-muted)">${fmtD(post.readingDate)}</span></th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(([label, preV, postV]) => `
                <tr>
                  <td style="font-size:.85rem;font-weight:500;padding:.5rem .6rem;border-bottom:1px solid var(--color-border-light)">${label}</td>
                  <td style="text-align:center;font-size:.85rem;padding:.5rem .6rem;border-bottom:1px solid var(--color-border-light)">${preV}</td>
                  <td style="text-align:center;color:var(--color-text-muted);padding:.5rem .4rem;border-bottom:1px solid var(--color-border-light)">→</td>
                  <td style="text-align:center;font-size:.85rem;padding:.5rem .6rem;border-bottom:1px solid var(--color-border-light)">${postV}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  /* ── Add reading modal ───────────────────────────────────────────────── */
  function openAddModal(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const workOrders = WorkOrders.all().filter(wo => wo.transformerId === transformerId);

    Modal.open(`Log Meter Reading — ${t.tagNumber}`, `
      <form id="em-add-form">

        <!-- Reading type + date -->
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="em-type" class="form-label">Reading Type *</label>
            <select id="em-type" name="readingType" class="form-control" required>
              ${READING_TYPES.map(type => {
                const m = TYPE_META[type];
                return `<option value="${type}">${m.icon} ${m.label}</option>`;
              }).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="em-date" class="form-label">Reading Date *</label>
            <input id="em-date" name="readingDate" class="form-control" type="date" value="${today()}" required>
          </div>
        </div>

        <!-- Meter number + work order -->
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="em-meter" class="form-label">Meter Number</label>
            <input id="em-meter" name="meterNumber" class="form-control" type="text" placeholder="e.g. MTR-001">
          </div>
          <div class="form-group">
            <label for="em-wo" class="form-label">Work Order (optional)</label>
            <select id="em-wo" name="workOrderId" class="form-control">
              <option value="">— Not linked —</option>
              ${workOrders.map(wo => `<option value="${wo.id}">${wo.workOrderCode} (${wo.type.replace(/_/g, ' ')})</option>`).join('')}
            </select>
          </div>
        </div>

        <!-- Energy fieldset -->
        <fieldset style="border:1px solid var(--color-border);border-radius:8px;padding:.85rem 1rem;margin-bottom:1rem">
          <legend style="font-size:.78rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:.04em;padding:0 .4rem">Energy</legend>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.85rem">
            <div class="form-group">
              <label for="em-kwh" class="form-label">Active Energy (kWh) *</label>
              <input id="em-kwh" name="activeEnergyKwh" class="form-control" type="number" step="any" min="0" required placeholder="e.g. 12540">
            </div>
            <div class="form-group">
              <label for="em-kvar" class="form-label">Reactive Energy (kVAR)</label>
              <input id="em-kvar" name="reactiveEnergyKvar" class="form-control" type="number" step="any" min="0" placeholder="e.g. 4200">
            </div>
            <div class="form-group">
              <label for="em-md" class="form-label">Max Demand (kW)</label>
              <input id="em-md" name="maxDemandKw" class="form-control" type="number" step="any" min="0" placeholder="e.g. 850">
            </div>
          </div>
        </fieldset>

        <!-- Voltage fieldset -->
        <fieldset style="border:1px solid var(--color-border);border-radius:8px;padding:.85rem 1rem;margin-bottom:1rem">
          <legend style="font-size:.78rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:.04em;padding:0 .4rem">Voltage (kV)</legend>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.85rem">
            <div class="form-group">
              <label for="em-vr" class="form-label">Phase R</label>
              <input id="em-vr" name="voltageR" class="form-control" type="number" step="0.001" min="0" placeholder="e.g. 11.0">
            </div>
            <div class="form-group">
              <label for="em-vy" class="form-label">Phase Y</label>
              <input id="em-vy" name="voltageY" class="form-control" type="number" step="0.001" min="0" placeholder="e.g. 11.0">
            </div>
            <div class="form-group">
              <label for="em-vb" class="form-label">Phase B</label>
              <input id="em-vb" name="voltageB" class="form-control" type="number" step="0.001" min="0" placeholder="e.g. 11.0">
            </div>
          </div>
        </fieldset>

        <!-- Current fieldset -->
        <fieldset style="border:1px solid var(--color-border);border-radius:8px;padding:.85rem 1rem;margin-bottom:1rem">
          <legend style="font-size:.78rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:.04em;padding:0 .4rem">Current (A)</legend>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.85rem">
            <div class="form-group">
              <label for="em-ir" class="form-label">Phase R</label>
              <input id="em-ir" name="currentR" class="form-control" type="number" step="0.1" min="0" placeholder="e.g. 420">
            </div>
            <div class="form-group">
              <label for="em-iy" class="form-label">Phase Y</label>
              <input id="em-iy" name="currentY" class="form-control" type="number" step="0.1" min="0" placeholder="e.g. 420">
            </div>
            <div class="form-group">
              <label for="em-ib" class="form-label">Phase B</label>
              <input id="em-ib" name="currentB" class="form-control" type="number" step="0.1" min="0" placeholder="e.g. 420">
            </div>
          </div>
        </fieldset>

        <!-- Power Quality fieldset -->
        <fieldset style="border:1px solid var(--color-border);border-radius:8px;padding:.85rem 1rem;margin-bottom:1rem">
          <legend style="font-size:.78rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:.04em;padding:0 .4rem">Power Quality</legend>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:.85rem">
            <div class="form-group">
              <label for="em-pf" class="form-label">Power Factor (0–1)</label>
              <input id="em-pf" name="powerFactor" class="form-control" type="number" step="0.001" min="0" max="1" placeholder="e.g. 0.92">
            </div>
            <div class="form-group">
              <label for="em-freq" class="form-label">Frequency (Hz)</label>
              <input id="em-freq" name="frequency" class="form-control" type="number" step="0.1" min="45" max="65" value="50">
            </div>
          </div>
        </fieldset>

        <div class="form-group">
          <label for="em-notes" class="form-label">Notes</label>
          <textarea id="em-notes" name="notes" class="form-control" rows="3" placeholder="Observations, conditions, remarks…"></textarea>
        </div>

        <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Reading</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('em-add-form').addEventListener('submit', e => {
      e.preventDefault();
      createReading(transformerId);
    });
  }

  /* ── Create reading ──────────────────────────────────────────────────── */
  function createReading(transformerId) {
    const g   = id => document.getElementById(id)?.value?.trim() ?? '';
    const gN  = id => { const v = g(id); return v !== '' ? parseFloat(v) : null; };

    const readingType     = g('em-type');
    const readingDate     = g('em-date');
    const meterNumber     = g('em-meter') || null;
    const workOrderId     = g('em-wo')   || null;
    const activeEnergyKwh = gN('em-kwh');
    const reactiveEnergyKvar = gN('em-kvar');
    const maxDemandKw     = gN('em-md');
    const voltageR        = gN('em-vr');
    const voltageY        = gN('em-vy');
    const voltageB        = gN('em-vb');
    const currentR        = gN('em-ir');
    const currentY        = gN('em-iy');
    const currentB        = gN('em-ib');
    const powerFactor     = gN('em-pf');
    const frequency       = gN('em-freq');
    const notes           = g('em-notes') || null;

    // Validation
    if (!readingDate) { toast('Reading date is required', 'error'); return; }
    if (activeEnergyKwh == null) { toast('Active energy (kWh) is required', 'error'); return; }
    if (powerFactor != null && (powerFactor < 0 || powerFactor > 1)) {
      toast('Power factor must be between 0 and 1', 'error');
      return;
    }
    if (frequency != null && (frequency < 45 || frequency > 65)) {
      toast('Frequency must be between 45 and 65 Hz', 'error');
      return;
    }

    const u   = Auth.currentUser();
    const now = new Date().toISOString();

    const rec = DB.insert('meterReadings', {
      transformerId,
      workOrderId,
      readingType,
      meterNumber,
      readingDate,
      activeEnergyKwh,
      reactiveEnergyKvar,
      maxDemandKw,
      voltageR,
      voltageY,
      voltageB,
      currentR,
      currentY,
      currentB,
      powerFactor,
      frequency,
      recordedById: u.id,
      notes,
      createdAt: now,
      updatedAt: now,
    });

    DB.audit(u.id, 'MeterReading', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast('Reading logged ✓', 'success');

    // Voltage unbalance check
    if (voltageR != null && voltageY != null && voltageB != null) {
      const avg = (voltageR + voltageY + voltageB) / 3;
      if (avg > 0) {
        const maxDev = Math.max(
          Math.abs(voltageR - avg),
          Math.abs(voltageY - avg),
          Math.abs(voltageB - avg)
        );
        const unbalancePct = (maxDev / avg) * 100;
        if (unbalancePct > 2) {
          toast(`⚠️ Voltage unbalance detected (${unbalancePct.toFixed(1)}% > 2%)`, 'warning');
        }
      }
    }

    renderForTransformer(transformerId);
  }

  /* ── Delete reading ──────────────────────────────────────────────────── */
  function deleteReading(readingId, transformerId) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete meter readings', 'danger'); return; }
    const r = DB.find('meterReadings', readingId);
    if (!r) { toast('Reading not found', 'danger'); return; }

    Modal.confirmDanger('Delete Meter Reading', `Delete ${TYPE_META[r.readingType]?.label || r.readingType} reading from ${fmtD(r.readingDate)}? This cannot be undone.`, () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'MeterReading', readingId, 'DELETE', r, null);
      DB.delete('meterReadings', readingId);
      toast('Reading deleted', 'success');
      renderForTransformer(transformerId || r.transformerId);
    });
  }

  return {
    render,
    openAddModal,
    createReading,
    deleteReading,
  };
})();
