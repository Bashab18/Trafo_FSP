/**
 * views/substation.js — Substation Bay & Equipment Register
 *
 * Registers all bays, switchgear, and primary equipment in the substation
 * for each project. Includes a text-based SVG single-line diagram showing
 * bays as vertical columns with bus bars, breaker symbols, and transformer
 * symbols, colour-coded by status.
 *
 * Table: substationBays
 * Fields: id, bayId, projectId, bayType, voltageLevel_kV, bayName,
 *   busbarSystem, status, linkedTransformerId, equipmentList (JSON),
 *   installationDate, notes, createdAt, updatedAt
 */

const ViewSubstation = (() => {

  /* ── Constants ──────────────────────────────────────────────────────── */

  const BAY_TYPES = [
    'TRANSFORMER_BAY', 'LINE_BAY', 'BUS_COUPLER', 'CAPACITOR_BANK',
    'REACTOR_BAY', 'CONTROL_ROOM', 'METERING',
  ];

  const BAY_TYPE_LABELS = {
    TRANSFORMER_BAY: 'Transformer Bay',
    LINE_BAY:        'Line Bay',
    BUS_COUPLER:     'Bus Coupler',
    CAPACITOR_BANK:  'Capacitor Bank',
    REACTOR_BAY:     'Reactor Bay',
    CONTROL_ROOM:    'Control Room',
    METERING:        'Metering',
  };

  const BAY_STATUSES = ['ENERGIZED', 'DE_ENERGIZED', 'UNDER_CONSTRUCTION', 'PLANNED'];

  const STATUS_COLOR = {
    ENERGIZED:          '#22c55e',
    DE_ENERGIZED:       '#9ca3af',
    UNDER_CONSTRUCTION: '#f59e0b',
    PLANNED:            '#3b82f6',
  };

  const STATUS_BADGE_CLS = {
    ENERGIZED:          'badge-success',
    DE_ENERGIZED:       'badge-outline',
    UNDER_CONSTRUCTION: 'badge-warning',
    PLANNED:            'badge-info',
  };

  const BUSBAR_SYSTEMS = ['SINGLE', 'DOUBLE', '1.5_BREAKER'];

  const EQUIPMENT_TYPES = [
    'CIRCUIT_BREAKER', 'DISCONNECTOR', 'EARTH_SWITCH', 'CURRENT_TRANSFORMER',
    'VOLTAGE_TRANSFORMER', 'SURGE_ARRESTER', 'BUSBAR', 'CABLE', 'INSTRUMENT_PANEL',
  ];

  const EQUIP_LABELS = {
    CIRCUIT_BREAKER:      'Circuit Breaker',
    DISCONNECTOR:         'Disconnector',
    EARTH_SWITCH:         'Earth Switch',
    CURRENT_TRANSFORMER:  'Current Transformer',
    VOLTAGE_TRANSFORMER:  'Voltage Transformer',
    SURGE_ARRESTER:       'Surge Arrester',
    BUSBAR:               'Busbar',
    CABLE:                'Cable',
    INSTRUMENT_PANEL:     'Instrument Panel',
  };

  /* ── Pure helpers ────────────────────────────────────────────────────── */

  function _fmtDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    return isNaN(d) ? dateStr : d.toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  function _today() {
    return new Date().toISOString().slice(0, 10);
  }

  function _nextCode() {
    const all  = DB.all('substationBays');
    const nums = all
      .map(b => parseInt((b.bayId || '').replace('BAY-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'BAY-' + String(next).padStart(3, '0');
  }

  const _SEED_BAY_TYPES    = { TRANSFORMER: 'TRANSFORMER_BAY' };
  const _SEED_BAY_STATUSES = { COMMISSIONED: 'ENERGIZED', COMMISSIONING: 'UNDER_CONSTRUCTION' };
  const _SEED_BAY_EQUIP    = [['cbTag', 'CIRCUIT_BREAKER'], ['ds1Tag', 'DISCONNECTOR'], ['ds2Tag', 'DISCONNECTOR'], ['earthSwitchTag', 'EARTH_SWITCH']];

  function _normaliseBays() {
    DB.all('substationBays').forEach(b => {
      const patch = {};
      if (b.bayType && !BAY_TYPES.includes(b.bayType) && _SEED_BAY_TYPES[b.bayType]) patch.bayType = _SEED_BAY_TYPES[b.bayType];
      if (b.status && !BAY_STATUSES.includes(b.status) && _SEED_BAY_STATUSES[b.status]) patch.status = _SEED_BAY_STATUSES[b.status];
      if (b.voltageLevel_kV == null && b.voltageKV != null) patch.voltageLevel_kV = b.voltageKV;
      if (!b.linkedTransformerId && b.transformerId) patch.linkedTransformerId = b.transformerId;
      if (!b.equipmentList && _SEED_BAY_EQUIP.some(([k]) => b[k])) {
        patch.equipmentList = _SEED_BAY_EQUIP.filter(([k]) => b[k])
          .map(([k, type]) => ({ tag: b[k], type, make: '', rating: '', status: '' }));
      }
      if (Object.keys(patch).length) DB.update('substationBays', b.id, patch);
    });
  }

  function _allBays() {
    _normaliseBays();
    return DB.all('substationBays')
      .sort((a, b) => (a.bayId || '').localeCompare(b.bayId || ''));
  }

  function _baysByProject(pid) {
    return _allBays().filter(b => b.projectId === pid);
  }

  function _parseEquipment(bay) {
    if (!bay.equipmentList) return [];
    if (Array.isArray(bay.equipmentList)) return bay.equipmentList;
    try { return JSON.parse(bay.equipmentList); } catch { return []; }
  }

  function _statusBadge(status) {
    const cls = STATUS_BADGE_CLS[status] || 'badge-outline';
    return `<span class="badge ${cls}">${(status || '').replace(/_/g, ' ')}</span>`;
  }

  function _userName(userId) {
    if (!userId) return '—';
    const u = DB.all('users').find(u => u.id === userId);
    return u ? u.fullName : '—';
  }

  /* ── SVG Single-Line Diagram ─────────────────────────────────────────── */

  function _buildSingleLineDiagram(bays) {
    if (bays.length === 0) {
      return `<div style="color:var(--color-text-muted);font-size:.85rem;padding:1rem">
        No bays registered. Add bays to generate diagram.
      </div>`;
    }

    const COL_W   = 90;
    const SVG_H   = 260;
    const BUS_Y   = 60;         // main busbar Y position
    const BUS2_Y  = 90;         // second busbar (double bus)
    const BRK_H   = 14;
    const BRK_W   = 20;
    const TF_SIZE = 22;

    const svgW = Math.max(bays.length * COL_W + 60, 400);

    // Column positions
    const cols = bays.map((b, i) => ({ bay: b, cx: 50 + i * COL_W + COL_W / 2 }));

    // Determine if any bay uses double bus
    const hasDouble = bays.some(b => b.busbarSystem === 'DOUBLE' || b.busbarSystem === '1.5_BREAKER');

    let elements = '';

    // --- Bus bar horizontal lines ---
    const busX1 = 40;
    const busX2 = svgW - 20;

    elements += `
      <!-- Main busbar -->
      <line x1="${busX1}" y1="${BUS_Y}" x2="${busX2}" y2="${BUS_Y}"
        stroke="#1e3a5f" stroke-width="4" stroke-linecap="round"/>
      <text x="${busX1 - 4}" y="${BUS_Y + 4}" text-anchor="end" font-size="9"
        fill="var(--color-text-muted)">BB1</text>
    `;
    if (hasDouble) {
      elements += `
        <!-- Second busbar -->
        <line x1="${busX1}" y1="${BUS2_Y}" x2="${busX2}" y2="${BUS2_Y}"
          stroke="#1e3a5f" stroke-width="3" stroke-dasharray="8,4" stroke-linecap="round"/>
        <text x="${busX1 - 4}" y="${BUS2_Y + 4}" text-anchor="end" font-size="9"
          fill="var(--color-text-muted)">BB2</text>
      `;
    }

    // --- Per-bay column elements ---
    cols.forEach(({ bay, cx }) => {
      const color     = STATUS_COLOR[bay.status] || '#9ca3af';
      const isTf      = bay.bayType === 'TRANSFORMER_BAY';
      const isCoupler = bay.bayType === 'BUS_COUPLER';
      const busY      = bay.busbarSystem === 'DOUBLE' ? BUS2_Y : BUS_Y;

      // Vertical feeder line from bus down
      const lineTop  = busY;
      const lineBot  = SVG_H - 50;
      elements += `
        <line x1="${cx}" y1="${lineTop}" x2="${cx}" y2="${lineBot}"
          stroke="${color}" stroke-width="2"/>
      `;

      // Disconnector symbol (short horizontal stub) just below bus
      const discY = busY + 16;
      elements += `
        <line x1="${cx - 10}" y1="${discY}" x2="${cx + 10}" y2="${discY}"
          stroke="${color}" stroke-width="2"/>
        <line x1="${cx}" y1="${discY}" x2="${cx + 14}" y2="${discY - 8}"
          stroke="${color}" stroke-width="1.5"/>
      `;

      // Circuit breaker rectangle
      const brkY = discY + 22;
      elements += `
        <rect x="${cx - BRK_W / 2}" y="${brkY}" width="${BRK_W}" height="${BRK_H}"
          fill="${bay.status === 'ENERGIZED' ? color : 'none'}"
          stroke="${color}" stroke-width="1.5" rx="2"/>
      `;

      // Transformer symbol (two concentric circles) or capacitor or reactor
      const symY = brkY + BRK_H + 28;
      if (isTf) {
        // Primary circle
        elements += `
          <circle cx="${cx}" cy="${symY}" r="${TF_SIZE / 2 + 2}"
            fill="none" stroke="${color}" stroke-width="2"/>
          <!-- T label -->
          <text x="${cx}" y="${symY + 4}" text-anchor="middle"
            font-size="10" font-weight="700" fill="${color}">T</text>
        `;
      } else if (bay.bayType === 'CAPACITOR_BANK') {
        // Capacitor symbol (two parallel lines)
        elements += `
          <line x1="${cx - 10}" y1="${symY - 4}" x2="${cx + 10}" y2="${symY - 4}"
            stroke="${color}" stroke-width="3"/>
          <line x1="${cx - 10}" y1="${symY + 4}" x2="${cx + 10}" y2="${symY + 4}"
            stroke="${color}" stroke-width="3"/>
        `;
      } else if (bay.bayType === 'REACTOR_BAY') {
        // Inductor symbol (3 bumps)
        const ry = symY;
        elements += `
          <path d="M${cx - 14},${ry} a7,7 0 1,1 14,0 a7,7 0 1,1 14,0"
            fill="none" stroke="${color}" stroke-width="2"/>
        `;
      } else if (isCoupler) {
        // Bus coupler — just a vertical double line
        elements += `
          <line x1="${cx - 3}" y1="${symY - 12}" x2="${cx - 3}" y2="${symY + 12}"
            stroke="${color}" stroke-width="3"/>
          <line x1="${cx + 3}" y1="${symY - 12}" x2="${cx + 3}" y2="${symY + 12}"
            stroke="${color}" stroke-width="3"/>
        `;
      } else {
        // Generic feeder arrow (triangle)
        elements += `
          <polygon points="${cx},${symY + 10} ${cx - 8},${symY - 8} ${cx + 8},${symY - 8}"
            fill="none" stroke="${color}" stroke-width="1.5"/>
        `;
      }

      // Bay label
      elements += `
        <text x="${cx}" y="${SVG_H - 28}" text-anchor="middle"
          font-size="9" font-weight="600" fill="var(--color-text)">${bay.bayId}</text>
        <text x="${cx}" y="${SVG_H - 16}" text-anchor="middle"
          font-size="8" fill="var(--color-text-muted)"
          >${(bay.bayName || '').slice(0, 10)}${(bay.bayName || '').length > 10 ? '…' : ''}</text>
        <text x="${cx}" y="${SVG_H - 5}" text-anchor="middle"
          font-size="8" fill="${color}">${bay.voltageLevel_kV ? bay.voltageLevel_kV + ' kV' : ''}</text>
      `;
    });

    // Legend
    const lgX = svgW - 180;
    const lgY = 8;
    const legendItems = [
      { color: STATUS_COLOR.ENERGIZED,          label: 'Energized' },
      { color: STATUS_COLOR.PLANNED,            label: 'Planned' },
      { color: STATUS_COLOR.UNDER_CONSTRUCTION, label: 'Under Construction' },
      { color: STATUS_COLOR.DE_ENERGIZED,       label: 'De-Energized' },
    ];
    const legendSvg = legendItems.map((li, i) => `
      <rect x="${lgX}" y="${lgY + i * 14}" width="10" height="8"
        fill="${li.color}" rx="2"/>
      <text x="${lgX + 14}" y="${lgY + i * 14 + 7.5}" font-size="8.5"
        fill="var(--color-text-muted)">${li.label}</text>
    `).join('');

    return `
      <svg viewBox="0 0 ${svgW} ${SVG_H}" width="${svgW}" height="${SVG_H}"
        style="max-width:100%;overflow:visible;display:block">
        <!-- Background -->
        <rect width="${svgW}" height="${SVG_H}" fill="var(--color-bg-secondary)" rx="6"/>
        ${elements}
        ${legendSvg}
        <!-- Title -->
        <text x="14" y="20" font-size="10" font-weight="700"
          fill="var(--color-text)">SUBSTATION SINGLE-LINE DIAGRAM</text>
      </svg>
    `;
  }

  /* ── Equipment summary ───────────────────────────────────────────────── */

  function _buildEquipmentSummary(bays) {
    let total = 0, energized = 0, deenergized = 0;
    bays.forEach(b => {
      const equip = _parseEquipment(b);
      total       += equip.length;
      energized   += equip.filter(e => e.status === 'ENERGIZED').length;
      deenergized += equip.filter(e => e.status === 'DE_ENERGIZED').length;
    });
    const other = total - energized - deenergized;
    return `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));
        gap:.75rem;margin-bottom:1.5rem">
        <div class="card" style="padding:.9rem;text-align:center">
          <div style="font-size:1.6rem;font-weight:700;color:var(--color-text)">${total}</div>
          <div style="font-size:.78rem;color:var(--color-text-muted);margin-top:.2rem">Total Equipment</div>
        </div>
        <div class="card" style="padding:.9rem;text-align:center">
          <div style="font-size:1.6rem;font-weight:700;color:var(--color-success)">${energized}</div>
          <div style="font-size:.78rem;color:var(--color-text-muted);margin-top:.2rem">Energized</div>
        </div>
        <div class="card" style="padding:.9rem;text-align:center">
          <div style="font-size:1.6rem;font-weight:700;color:var(--color-text-muted)">${deenergized}</div>
          <div style="font-size:.78rem;color:var(--color-text-muted);margin-top:.2rem">De-Energized</div>
        </div>
        <div class="card" style="padding:.9rem;text-align:center">
          <div style="font-size:1.6rem;font-weight:700;color:var(--color-warning)">${other}</div>
          <div style="font-size:.78rem;color:var(--color-text-muted);margin-top:.2rem">Other Status</div>
        </div>
        <div class="card" style="padding:.9rem;text-align:center">
          <div style="font-size:1.6rem;font-weight:700;color:var(--color-success)">
            ${bays.filter(b => b.status === 'ENERGIZED').length}
          </div>
          <div style="font-size:.78rem;color:var(--color-text-muted);margin-top:.2rem">Energized Bays</div>
        </div>
        <div class="card" style="padding:.9rem;text-align:center">
          <div style="font-size:1.6rem;font-weight:700;color:var(--color-primary)">${bays.length}</div>
          <div style="font-size:.78rem;color:var(--color-text-muted);margin-top:.2rem">Total Bays</div>
        </div>
      </div>
    `;
  }

  /* ── Equipment register (expandable per bay) ────────────────────────── */

  function _buildEquipmentRegister(bays) {
    if (bays.length === 0) return '';
    return `
      <div class="card" style="margin-bottom:1.5rem">
        <div class="card-header"><h3>Equipment Register</h3></div>
        <div class="card-body" style="padding:0">
          ${bays.map(b => {
            const equip = _parseEquipment(b);
            const eRows = equip.length === 0
              ? '<tr><td colspan="5" style="text-align:center;color:var(--color-text-muted);font-size:.82rem">No equipment listed</td></tr>'
              : equip.map(e => `
                <tr>
                  <td class="font-mono" style="font-size:.8rem">${e.tag || '—'}</td>
                  <td style="font-size:.82rem">${EQUIP_LABELS[e.type] || e.type || '—'}</td>
                  <td style="font-size:.82rem">${e.make || '—'}</td>
                  <td style="font-size:.82rem">${e.rating || '—'}</td>
                  <td>${_statusBadge(e.status || '')}</td>
                </tr>
              `).join('');
            return `
              <details style="border-bottom:1px solid var(--color-border)">
                <summary style="padding:.8rem 1rem;cursor:pointer;display:flex;
                  align-items:center;gap:.75rem;list-style:none;user-select:none;
                  background:var(--color-bg-secondary)">
                  <span style="font-weight:600">${b.bayId}</span>
                  <span style="color:var(--color-text-muted);font-size:.85rem">
                    ${b.bayName || BAY_TYPE_LABELS[b.bayType] || b.bayType}
                  </span>
                  ${_statusBadge(b.status)}
                  <span style="margin-left:auto;font-size:.78rem;color:var(--color-text-muted)">
                    ${equip.length} item${equip.length !== 1 ? 's' : ''}
                  </span>
                </summary>
                <div style="overflow-x:auto">
                  <table class="data-table" style="margin:0">
                    <thead><tr>
                      <th>Tag</th><th>Type</th><th>Make</th><th>Rating</th><th>Status</th>
                    </tr></thead>
                    <tbody>${eRows}</tbody>
                  </table>
                </div>
              </details>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  /* ── Render entry point ──────────────────────────────────────────────── */

  function render(projectId) {
    if (projectId) {
      _renderForProject(projectId);
    } else {
      _renderPicker();
    }
  }

  /* ── Picker ──────────────────────────────────────────────────────────── */

  function _renderPicker() {
    setBreadcrumb([{ label: 'Substation Register' }]);

    const projects = Projects.all();
    const allBays  = _allBays();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Substation Bay &amp; Equipment Register</div>
          <div class="page-sub">Bay register, single-line diagram, and equipment inventory per project</div>
        </div>
      </div>

      ${projects.length === 0
        ? `<div class="card"><div class="card-body">
            <div class="empty-state"><p>No projects found. Create a project first.</p></div>
           </div></div>`
        : `<div class="card" style="padding:0;overflow-x:auto">
            <table class="data-table">
              <thead><tr>
                <th>Project</th>
                <th>Code</th>
                <th>Bays</th>
                <th>Energized</th>
                <th>Under Construction</th>
                <th>Planned</th>
                <th>Last Updated</th>
                <th>Actions</th>
              </tr></thead>
              <tbody>
                ${projects.map(p => {
                  const bays       = allBays.filter(b => b.projectId === p.id);
                  const energized  = bays.filter(b => b.status === 'ENERGIZED').length;
                  const underConst = bays.filter(b => b.status === 'UNDER_CONSTRUCTION').length;
                  const planned    = bays.filter(b => b.status === 'PLANNED').length;
                  const latest     = bays.sort((a, b) =>
                    (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0] || null;
                  return `<tr>
                    <td class="font-medium" style="cursor:pointer;color:var(--color-primary)"
                        data-csp-onclick="ViewSubstation.render('${p.id}')">${(p.title || p.projectCode || "Project")}</td>
                    <td class="font-mono" style="font-size:.82rem">${p.projectCode || '—'}</td>
                    <td style="text-align:center">
                      ${bays.length > 0
                        ? `<span class="font-medium">${bays.length}</span>`
                        : `<span style="color:var(--color-text-muted)">0</span>`}
                    </td>
                    <td style="text-align:center">
                      ${energized > 0
                        ? `<span class="badge badge-success">${energized}</span>`
                        : `<span style="color:var(--color-text-muted)">—</span>`}
                    </td>
                    <td style="text-align:center">
                      ${underConst > 0
                        ? `<span class="badge badge-warning">${underConst}</span>`
                        : `<span style="color:var(--color-text-muted)">—</span>`}
                    </td>
                    <td style="text-align:center">
                      ${planned > 0
                        ? `<span class="badge badge-info">${planned}</span>`
                        : `<span style="color:var(--color-text-muted)">—</span>`}
                    </td>
                    <td style="font-size:.85rem">
                      ${latest ? _fmtDate(latest.updatedAt) : '<span style="color:var(--color-text-muted)">—</span>'}
                    </td>
                    <td>
                      <div style="display:flex;gap:.4rem;flex-wrap:wrap">
                        <button class="btn btn-sm btn-outline"
                          data-csp-onclick="ViewSubstation.render('${p.id}')">View</button>
                        <button class="btn btn-sm btn-primary"
                          data-csp-onclick="ViewSubstation.openAddModal('${p.id}')">+ Add Bay</button>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`}
    `);
  }

  /* ── Detail view for a single project ───────────────────────────────── */

  function _renderForProject(projectId) {
    const p = Projects.all().find(p => p.id === projectId);
    if (!p) { toast('Project not found', 'danger'); return; }

    const bays    = _baysByProject(projectId);
    const isAdmin = Auth.can(['ADMIN']);

    setBreadcrumb([
      { label: 'Substation Register', href: '/substation' },
      { label: (p.title || p.projectCode || "Project") },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Substation — ${(p.title || p.projectCode || "Project")}</div>
          <div class="page-sub">${p.projectCode || ''} · ${bays.length} bay${bays.length !== 1 ? 's' : ''} registered</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-outline" data-csp-onclick="ViewSubstation.render()">← All Projects</button>
          <button class="btn btn-outline" data-csp-onclick="ViewSubstation.printRegister('${p.id}')">Print Register</button>
          <button class="btn btn-primary" data-csp-onclick="ViewSubstation.openAddModal('${p.id}')">+ Add Bay</button>
        </div>
      </div>

      ${_buildEquipmentSummary(bays)}

      <!-- Single-line diagram -->
      <div class="card" style="margin-bottom:1.5rem">
        <div class="card-header">
          <h3>Single-Line Diagram</h3>
          <span style="font-size:.8rem;color:var(--color-text-muted)">Schematic — not to scale</span>
        </div>
        <div class="card-body" style="padding:1rem;overflow-x:auto">
          ${_buildSingleLineDiagram(bays)}
        </div>
      </div>

      <!-- Bay list table -->
      <div class="card" style="margin-bottom:1.5rem">
        <div class="card-header"><h3>Bay List (${bays.length})</h3></div>
        ${bays.length === 0
          ? `<div class="card-body">
              <div class="empty-state">
                <p>No bays registered for this project yet.</p>
                <button class="btn btn-primary" style="margin-top:1rem"
                  data-csp-onclick="ViewSubstation.openAddModal('${p.id}')">+ Add First Bay</button>
              </div>
             </div>`
          : `<div style="overflow-x:auto">
              <table class="data-table">
                <thead><tr>
                  <th>Bay Code</th><th>Name</th><th>Type</th>
                  <th>Voltage (kV)</th><th>Busbar</th><th>Status</th>
                  <th>Linked Transformer</th><th>Equipment</th>
                  <th>Install Date</th><th>Actions</th>
                </tr></thead>
                <tbody>
                  ${bays.map(b => {
                    const equip  = _parseEquipment(b);
                    const linked = b.linkedTransformerId ? Transformers.find(b.linkedTransformerId) : null;
                    return `<tr>
                      <td class="font-mono font-medium">${b.bayId}</td>
                      <td>${b.bayName || '—'}</td>
                      <td style="font-size:.82rem">${BAY_TYPE_LABELS[b.bayType] || b.bayType}</td>
                      <td style="text-align:center">${b.voltageLevel_kV != null ? b.voltageLevel_kV : '—'}</td>
                      <td style="font-size:.8rem">${(b.busbarSystem || '').replace(/_/g, ' ')}</td>
                      <td>${_statusBadge(b.status)}</td>
                      <td style="font-size:.82rem">
                        ${linked
                          ? `<a href="#" data-csp-onclick="Router.navigate('/projects/${linked.projectId}/transformers/${linked.id}');return false"
                               style="color:var(--color-primary)">${linked.tagNumber}</a>`
                          : '<span style="color:var(--color-text-muted)">—</span>'}
                      </td>
                      <td style="text-align:center">
                        ${equip.length > 0
                          ? `<span class="badge badge-outline">${equip.length}</span>`
                          : `<span style="color:var(--color-text-muted)">0</span>`}
                      </td>
                      <td style="font-size:.85rem">${_fmtDate(b.installationDate)}</td>
                      <td>
                        <div style="display:flex;gap:.35rem;flex-wrap:wrap">
                          <button class="btn btn-sm btn-outline"
                            data-csp-onclick="ViewSubstation.openEditModal('${b.id}')">Edit</button>
                          ${isAdmin
                            ? `<button class="btn btn-sm btn-danger"
                                 data-csp-onclick="ViewSubstation.deleteBay('${b.id}','${p.id}')">Del</button>`
                            : ''}
                        </div>
                      </td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
             </div>`}
      </div>

      ${_buildEquipmentRegister(bays)}
    `);
  }

  /* ── Bay form helpers ────────────────────────────────────────────────── */

  function _equipmentRowHtml(e, idx) {
    return `
      <tr id="eq-row-${idx}" style="font-size:.82rem">
        <td><input type="text" name="eq_tag_${idx}" value="${e.tag || ''}"
          placeholder="e.g. CB-01" style="width:90px"></td>
        <td>
          <select name="eq_type_${idx}">
            ${EQUIPMENT_TYPES.map(t =>
              `<option value="${t}" ${e.type === t ? 'selected' : ''}>${EQUIP_LABELS[t]}</option>`
            ).join('')}
          </select>
        </td>
        <td><input type="text" name="eq_make_${idx}" value="${e.make || ''}"
          placeholder="e.g. ABB" style="width:90px"></td>
        <td><input type="text" name="eq_rating_${idx}" value="${e.rating || ''}"
          placeholder="e.g. 245kV" style="width:90px"></td>
        <td>
          <select name="eq_status_${idx}">
            ${['ENERGIZED','DE_ENERGIZED','UNDER_CONSTRUCTION','PLANNED','DECOMMISSIONED'].map(s =>
              `<option ${e.status === s ? 'selected' : ''}>${s}</option>`
            ).join('')}
          </select>
        </td>
        <td>
          <button type="button" class="btn btn-sm btn-danger"
            data-csp-onclick="document.getElementById('eq-row-${idx}').remove()">✕</button>
        </td>
      </tr>
    `;
  }

  function _addEquipmentRow() {
    const tbody = document.getElementById('eq-tbody');
    if (!tbody) return;
    const idx = Date.now();
    const tr  = document.createElement('tr');
    tr.id     = `eq-row-${idx}`;
    tr.style.fontSize = '.82rem';
    tr.innerHTML = `
      <td><input type="text" name="eq_tag_${idx}" placeholder="e.g. CB-01" style="width:90px"></td>
      <td>
        <select name="eq_type_${idx}">
          ${EQUIPMENT_TYPES.map(t => `<option value="${t}">${EQUIP_LABELS[t]}</option>`).join('')}
        </select>
      </td>
      <td><input type="text" name="eq_make_${idx}" placeholder="e.g. ABB" style="width:90px"></td>
      <td><input type="text" name="eq_rating_${idx}" placeholder="e.g. 245kV" style="width:90px"></td>
      <td>
        <select name="eq_status_${idx}">
          <option>PLANNED</option>
          <option>UNDER_CONSTRUCTION</option>
          <option>ENERGIZED</option>
          <option>DE_ENERGIZED</option>
          <option>DECOMMISSIONED</option>
        </select>
      </td>
      <td>
        <button type="button" class="btn btn-sm btn-danger"
          data-csp-onclick="document.getElementById('eq-row-${idx}').remove()">✕</button>
      </td>
    `;
    tbody.appendChild(tr);
  }

  function _collectEquipmentFromForm() {
    const tbody = document.getElementById('eq-tbody');
    if (!tbody) return [];
    const rows = tbody.querySelectorAll('tr[id^="eq-row-"]');
    const items = [];
    rows.forEach(row => {
      const id = row.id.replace('eq-row-', '');
      const tag    = (row.querySelector(`[name="eq_tag_${id}"]`)?.value || '').trim();
      const type   = row.querySelector(`[name="eq_type_${id}"]`)?.value || '';
      const make   = (row.querySelector(`[name="eq_make_${id}"]`)?.value || '').trim();
      const rating = (row.querySelector(`[name="eq_rating_${id}"]`)?.value || '').trim();
      const status = row.querySelector(`[name="eq_status_${id}"]`)?.value || '';
      if (tag || type) items.push({ tag, type, make, rating, status });
    });
    return items;
  }

  function _bayFormHtml(bay, projectId, transformers) {
    const equip = bay ? _parseEquipment(bay) : [];
    return `
      <form id="sub-bay-form" style="max-height:78vh;overflow-y:auto;padding-right:.5rem">
        <div class="form-row">
          <div class="form-group">
            <label for="substation-bayName-1">Bay Name *</label>
            <input type="text" name="bayName" required
              value="${bay ? bay.bayName || '' : ''}" placeholder="e.g. TR-1 Bay" id="substation-bayName-1">
          </div>
          <div class="form-group">
            <label for="substation-bayType-2">Bay Type *</label>
            <select name="bayType" required id="substation-bayType-2">
              ${bay && bay.bayType && !BAY_TYPES.includes(bay.bayType) ? `<option value="${bay.bayType}" selected>${bay.bayType}</option>` : ''}
              ${BAY_TYPES.map(t =>
                `<option value="${t}" ${bay && bay.bayType === t ? 'selected' : ''}>
                  ${BAY_TYPE_LABELS[t]}
                </option>`
              ).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="substation-voltageLevel_kV-3">Voltage Level (kV) *</label>
            <input type="number" name="voltageLevel_kV" required step="any"
              value="${bay ? bay.voltageLevel_kV || '' : ''}" placeholder="e.g. 132" id="substation-voltageLevel_kV-3">
          </div>
          <div class="form-group">
            <label for="substation-busbarSystem-4">Busbar System</label>
            <select name="busbarSystem" id="substation-busbarSystem-4">
              ${BUSBAR_SYSTEMS.map(s =>
                `<option ${bay && bay.busbarSystem === s ? 'selected' : ''}>${s}</option>`
              ).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="substation-status-5">Status *</label>
            <select name="status" required id="substation-status-5">
              ${bay && bay.status && !BAY_STATUSES.includes(bay.status) ? `<option selected>${bay.status}</option>` : ''}
              ${BAY_STATUSES.map(s =>
                `<option ${bay && bay.status === s ? 'selected' : ''}>${s}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="substation-installationDate-6">Installation Date</label>
            <input type="date" name="installationDate"
              value="${bay ? bay.installationDate || '' : ''}" id="substation-installationDate-6">
          </div>
        </div>
        <div class="form-group">
          <label for="substation-linkedTransformerId-7">Link to Transformer</label>
          <select name="linkedTransformerId" id="substation-linkedTransformerId-7">
            <option value="">None</option>
            ${transformers.map(t =>
              `<option value="${t.id}" ${bay && bay.linkedTransformerId === t.id ? 'selected' : ''}>
                ${t.tagNumber} (${t.serialNumber})
              </option>`
            ).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="substation-notes-8">Notes</label>
          <textarea name="notes" rows="2"
            placeholder="Protection, earthing, metering details…" id="substation-notes-8">${bay ? bay.notes || '' : ''}</textarea>
        </div>

        <hr style="margin:1rem 0;border-color:var(--color-border)">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.5rem">
          <span style="font-size:.82rem;font-weight:600;color:var(--color-text-muted);
            text-transform:uppercase;letter-spacing:.05em">Equipment List</span>
          <button type="button" class="btn btn-sm btn-outline"
            data-csp-onclick="ViewSubstation._addEquipmentRow()">+ Add Equipment</button>
        </div>
        <div style="overflow-x:auto">
          <table class="data-table" style="min-width:500px">
            <thead><tr>
              <th>Tag</th><th>Type</th><th>Make</th><th>Rating</th><th>Status</th><th></th>
            </tr></thead>
            <tbody id="eq-tbody">
              ${equip.map((e, i) => _equipmentRowHtml(e, i)).join('')}
            </tbody>
          </table>
        </div>

        <div class="form-actions" style="margin-top:1rem">
          <button type="button" class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">
            ${bay ? 'Save Changes' : 'Add Bay'}
          </button>
        </div>
      </form>
    `;
  }

  /* ── Add modal ───────────────────────────────────────────────────────── */

  function openAddModal(projectId) {
    const transformers = Transformers.all();
    Modal.open('Add Substation Bay', _bayFormHtml(null, projectId, transformers), 'lg');
    document.getElementById('sub-bay-form').addEventListener('submit', e => {
      e.preventDefault();
      createBay(new FormData(e.target), projectId);
    });
  }

  /* ── Edit modal ──────────────────────────────────────────────────────── */

  function openEditModal(bayId) {
    const bay          = _allBays().find(b => b.id === bayId);
    if (!bay) { toast('Bay not found', 'danger'); return; }
    const transformers = Transformers.all();
    Modal.open(`Edit Bay — ${bay.bayId}`, _bayFormHtml(bay, bay.projectId, transformers), 'lg');
    document.getElementById('sub-bay-form').addEventListener('submit', e => {
      e.preventDefault();
      updateBay(bayId, new FormData(e.target), bay.projectId);
    });
  }

  /* ── Create ──────────────────────────────────────────────────────────── */

  function createBay(formData, projectId) {
    const u         = Auth.currentUser();
    const equipment = _collectEquipmentFromForm();

    const record = {
      id:                  uid(),
      bayId:             _nextCode(),
      projectId,
      bayName:             formData.get('bayName'),
      bayType:             formData.get('bayType'),
      voltageLevel_kV:     parseFloat(formData.get('voltageLevel_kV')) || null,
      busbarSystem:        formData.get('busbarSystem'),
      status:              formData.get('status'),
      linkedTransformerId: formData.get('linkedTransformerId') || null,
      installationDate:    formData.get('installationDate') || null,
      equipmentList:       equipment,
      notes:               formData.get('notes') || null,
      createdAt:           now(),
      updatedAt:           now(),
    };

    DB.insert('substationBays', record);
    DB.audit(u.id, 'substationBays', record.id, 'CREATE', null, record);

    Modal.close();
    toast(`${record.bayId} added`, 'success');
    render(projectId);
  }

  /* ── Update ──────────────────────────────────────────────────────────── */

  function updateBay(bayId, formData, projectId) {
    const u         = Auth.currentUser();
    const prev      = _allBays().find(b => b.id === bayId);
    const equipment = _collectEquipmentFromForm();

    const patch = {
      bayName:             formData.get('bayName'),
      bayType:             formData.get('bayType'),
      voltageLevel_kV:     parseFloat(formData.get('voltageLevel_kV')) || null,
      busbarSystem:        formData.get('busbarSystem'),
      status:              formData.get('status'),
      linkedTransformerId: formData.get('linkedTransformerId') || null,
      installationDate:    formData.get('installationDate') || null,
      equipmentList:       equipment,
      notes:               formData.get('notes') || null,
      updatedAt:           now(),
    };

    DB.update('substationBays', bayId, patch);
    DB.audit(u.id, 'substationBays', bayId, 'UPDATE', prev, patch);

    Modal.close();
    toast('Bay updated', 'success');
    render(projectId);
  }

  /* ── Delete ──────────────────────────────────────────────────────────── */

  function deleteBay(bayId, projectId) {
    if (!Auth.can(['ADMIN'])) { toast('Admin only', 'danger'); return; }
    Modal.confirmDanger('Delete Bay', 'Delete this bay and all its equipment data? This cannot be undone.', () => {
      const u    = Auth.currentUser();
      const prev = _allBays().find(b => b.id === bayId);
      DB.delete('substationBays', bayId);
      DB.audit(u.id, 'substationBays', bayId, 'DELETE', prev, null);
      toast('Bay deleted', 'success');
      render(projectId);
    });
  }

  /* ── Print register ──────────────────────────────────────────────────── */

  function printRegister(projectId) {
    const p = Projects.all().find(p => p.id === projectId);
    if (!p) { toast('Project not found', 'danger'); return; }
    const bays = _baysByProject(projectId);

    const bayRows = bays.map(b => {
      const equip = _parseEquipment(b);
      const linked = b.linkedTransformerId ? Transformers.find(b.linkedTransformerId) : null;
      return `
        <tr>
          <td>${b.bayId}</td>
          <td>${b.bayName || '—'}</td>
          <td>${BAY_TYPE_LABELS[b.bayType] || b.bayType}</td>
          <td>${b.voltageLevel_kV != null ? b.voltageLevel_kV + ' kV' : '—'}</td>
          <td>${(b.busbarSystem || '').replace(/_/g, ' ')}</td>
          <td>${(b.status || '').replace(/_/g, ' ')}</td>
          <td>${linked ? linked.tagNumber : '—'}</td>
          <td>${equip.length}</td>
          <td>${_fmtDate(b.installationDate)}</td>
        </tr>
        ${equip.length > 0 ? `
        <tr style="background:#fafafa">
          <td colspan="9" style="padding:4px 12px 8px 24px">
            <table style="width:100%;border-collapse:collapse;font-size:8.5pt">
              <thead>
                <tr style="background:#f0f0f0">
                  <th style="padding:2px 6px;border:1px solid #ddd">Tag</th>
                  <th style="padding:2px 6px;border:1px solid #ddd">Type</th>
                  <th style="padding:2px 6px;border:1px solid #ddd">Make</th>
                  <th style="padding:2px 6px;border:1px solid #ddd">Rating</th>
                  <th style="padding:2px 6px;border:1px solid #ddd">Status</th>
                </tr>
              </thead>
              <tbody>
                ${equip.map(e => `
                  <tr>
                    <td style="padding:2px 6px;border:1px solid #ddd">${e.tag || '—'}</td>
                    <td style="padding:2px 6px;border:1px solid #ddd">${EQUIP_LABELS[e.type] || e.type || '—'}</td>
                    <td style="padding:2px 6px;border:1px solid #ddd">${e.make || '—'}</td>
                    <td style="padding:2px 6px;border:1px solid #ddd">${e.rating || '—'}</td>
                    <td style="padding:2px 6px;border:1px solid #ddd">${(e.status || '').replace(/_/g,' ')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </td>
        </tr>` : ''}
      `;
    }).join('');

    const win = window.open('', '_blank');
    // A blocked pop-up returned null and the next line threw, so the button
    // appeared to do nothing at all. Tell the user what happened.
    if (!win) { toast('Pop-up blocked — please allow pop-ups for this site and try again', 'warning'); return; }
    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Substation Equipment Register — ${(p.title || p.projectCode || "Project")}</title>
        <style>
          body  { font-family: Arial, sans-serif; font-size: 10pt; margin: 1.5cm; color: #111; }
          h1    { font-size: 13pt; margin-bottom: .2em; }
          h2    { font-size: 11pt; border-bottom: 1px solid #999; padding-bottom: .3em; margin-top: 1.5em; }
          .meta { display: grid; grid-template-columns: 1fr 1fr; gap: .4em 2em; margin: .8em 0; font-size: 9.5pt; }
          .meta span { color: #555; }
          table { border-collapse: collapse; width: 100%; margin-top: .5em; font-size: 9pt; }
          th, td { border: 1px solid #ccc; padding: 4px 8px; }
          th { background: #f0f0f0; font-weight: 600; }
          .footer { margin-top: 2em; font-size: 8.5pt; color: #777; border-top: 1px solid #ddd; padding-top: .5em; }
          @page { size: A4 portrait; margin: 1.5cm; }
        </style>
      </head>
      <body>
        <h1>Substation Equipment Register</h1>
        <div class="meta">
          <div><span>Project:</span> <strong>${(p.title || p.projectCode || "Project")}</strong></div>
          <div><span>Code:</span> ${p.projectCode || '—'}</div>
          <div><span>Total Bays:</span> ${bays.length}</div>
          <div><span>Energized:</span> ${bays.filter(b => b.status === 'ENERGIZED').length}</div>
          <div><span>Print Date:</span> ${new Date().toLocaleDateString('en-IN', { dateStyle: 'long' })}</div>
        </div>
        <h2>Bay Register &amp; Equipment</h2>
        <table>
          <thead><tr>
            <th>Bay Code</th><th>Name</th><th>Type</th><th>Voltage</th>
            <th>Busbar</th><th>Status</th><th>Transformer</th><th>Equip.</th><th>Install Date</th>
          </tr></thead>
          <tbody>${bayRows || '<tr><td colspan="9" style="text-align:center">No bays registered</td></tr>'}</tbody>
        </table>
        <div class="footer">
          Printed from Transformer FSP · ${new Date().toISOString().slice(0,19).replace('T',' ')}
        </div>
      </body>
      </html>
    `);
    win.document.close();
    win.print();
  }

  /* ── Public API ──────────────────────────────────────────────────────── */

  return {
    render,
    openAddModal,
    createBay,
    openEditModal,
    updateBay,
    deleteBay,
    printRegister,
    _addEquipmentRow,
  };

})();
