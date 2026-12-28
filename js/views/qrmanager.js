/**
 * views/qrmanager.js — QR Asset Manager
 *
 * Generate, display, and print QR-like asset labels for transformer assets.
 * Works entirely from the existing transformers data — no new DB table needed.
 *
 * Each transformer's qrCodePayload field (e.g. "TRF:ABB-2025-TRF-001") is used
 * as the seed for the deterministic 21×21 QR-like SVG pattern.
 *
 * Public API:
 *   render()                       — card grid of all transformers
 *   printLabel(transformerId)      — opens print window for a single label
 *   copyPayload(transformerId)     — copies payload to clipboard, toasts
 *   filterByStatus(status)         — live-filters the card grid by status
 *   exportAllLabels()              — print window with all transformer labels
 *   _applySearch()                 — internal, exposed for inline oninput
 */

const ViewQRManager = (() => {

  /* ── QR payload resolver ─────────────────────────────────────────────── */
  function resolvePayload(t) {
    // Prefer the dedicated qrCodePayload field; fall back to a generated string
    if (t.qrCodePayload && t.qrCodePayload.trim()) return t.qrCodePayload.trim();
    const proj = t.projectId ? Projects.find(t.projectId) : null;
    const sub  = proj ? proj.substationName : 'UNKNOWN';
    return `TRF:${t.tagNumber}|S:${t.serialNumber}|MVA:${t.mvaRating}|${sub}`;
  }

  /* ── String → 32-bit hash (djb2 variant) ────────────────────────────── */
  function _hashStr(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) {
      h = ((h << 5) + h) ^ str.charCodeAt(i);
      h |= 0; // keep 32-bit
    }
    return h >>> 0; // unsigned
  }

  /* ── LCG PRNG seeded by hash ─────────────────────────────────────────── */
  function _makeLcg(seed) {
    let s = seed >>> 0;
    return function () {
      // Park-Miller LCG
      s = Math.imul(1664525, s) + 1013904223;
      s >>>= 0;
      return s / 0xFFFFFFFF;
    };
  }

  /* ── Build deterministic 21×21 bit matrix ────────────────────────────── */
  function _buildMatrix(payload, size) {
    size = size || 21;
    const seed = _hashStr(payload);
    const rand = _makeLcg(seed);
    const matrix = [];

    for (let r = 0; r < size; r++) {
      matrix[r] = [];
      for (let c = 0; c < size; c++) {
        matrix[r][c] = rand() > 0.5 ? 1 : 0;
      }
    }

    // Finder patterns — solid 7×7 outer, hollow 5×5, solid 3×3 core
    // Top-left corner
    _drawFinder(matrix, 0, 0, size);
    // Top-right corner
    _drawFinder(matrix, 0, size - 7, size);
    // Bottom-left corner
    _drawFinder(matrix, size - 7, 0, size);

    // Timing strips (alternating dark/light) between finder patterns
    for (let i = 8; i < size - 8; i++) {
      matrix[6][i] = i % 2 === 0 ? 1 : 0; // horizontal timing
      matrix[i][6] = i % 2 === 0 ? 1 : 0; // vertical timing
    }

    // Format module (single dark cell) at position used in real QR codes
    matrix[8][8] = 1;

    return matrix;
  }

  /* ── Draw a 7×7 finder pattern at (row, col) ─────────────────────────── */
  function _drawFinder(matrix, row, col, size) {
    for (let dr = 0; dr < 7; dr++) {
      for (let dc = 0; dc < 7; dc++) {
        const r = row + dr;
        const c = col + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        // Outer 7×7 border ring → dark
        if (dr === 0 || dr === 6 || dc === 0 || dc === 6) {
          matrix[r][c] = 1;
        // Inner 1-cell white separator ring
        } else if (dr === 1 || dr === 5 || dc === 1 || dc === 5) {
          matrix[r][c] = 0;
        // 3×3 core → dark
        } else {
          matrix[r][c] = 1;
        }
      }
    }
    // Quiet-zone separator row/column outside each finder (1 cell wide, white)
    // Right side of top-left and bottom-left
    if (col === 0) {
      for (let dr = 0; dr <= 7 && row + dr < size; dr++) {
        matrix[row + dr][7] = 0;
      }
      matrix[row + 7] && (matrix[row + 7][6] = 0);
    }
    // Left side of top-right
    if (col === size - 7) {
      for (let dr = 0; dr <= 7 && row + dr < size; dr++) {
        if (col - 1 >= 0) matrix[row + dr][col - 1] = 0;
      }
    }
  }

  /* ── Build SVG QR-like pattern (display or print) ────────────────────── */
  function buildQrSvg(payload, size, displayPx) {
    size      = size      || 21;
    displayPx = displayPx || 200;

    const matrix    = _buildMatrix(payload, size);
    const quiet     = 2;
    const totalCells = size + quiet * 2;
    const cellPx    = displayPx / totalCells;
    const totalPx   = displayPx;

    let cells = '';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (matrix[r][c]) {
          const x = ((c + quiet) * cellPx).toFixed(2);
          const y = ((r + quiet) * cellPx).toFixed(2);
          const w = (cellPx + 0.5).toFixed(2); // slight overlap prevents gaps at fractional sizes
          cells += `<rect x="${x}" y="${y}" width="${w}" height="${w}" fill="#111"/>`;
        }
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" ` +
      `width="${totalPx}" height="${totalPx}" ` +
      `viewBox="0 0 ${totalPx} ${totalPx}" ` +
      `style="display:block;shape-rendering:crispEdges;">` +
      `<rect width="${totalPx}" height="${totalPx}" fill="#fff"/>` +
      cells +
      `</svg>`;
  }

  /* ── Status badge ────────────────────────────────────────────────────── */
  function _statusBadge(status) {
    const map = {
      ENERGIZED:          'badge-success',
      COMMISSIONING:      'badge-info',
      PRE_COMMISSIONING:  'badge-info',
      ERECTION:           'badge-warning',
      RECEIVED:           'badge-warning',
      IN_TRANSIT:         'badge-outline',
      HANDED_OVER:        'badge-success',
    };
    const cls = map[status] || 'badge-outline';
    return `<span class="badge ${cls}">${(status || '—').replace(/_/g, ' ')}</span>`;
  }

  /* ── Render a single transformer card ───────────────────────────────── */
  function _renderCard(t) {
    const proj    = t.projectId ? Projects.find(t.projectId) : null;
    const sub     = proj ? proj.substationName : '—';
    const payload = resolvePayload(t);
    const qrSvg   = buildQrSvg(payload, 21, 200);

    return `
      <div class="card" id="qr-card-${t.id}"
           style="display:flex; flex-direction:column; padding:1.25rem; gap:.75rem;"
           data-tag="${(t.tagNumber || '').toLowerCase()}"
           data-serial="${(t.serialNumber || '').toLowerCase()}"
           data-sub="${sub.toLowerCase()}"
           data-proj="${(proj ? proj.projectCode : '').toLowerCase()}"
           data-status="${t.status || ''}">

        <!-- QR pattern -->
        <div style="display:flex; justify-content:center; padding:.5rem;
                    background:#fff; border:1px solid var(--color-border); border-radius:6px;">
          ${qrSvg}
        </div>

        <!-- Asset info -->
        <div>
          <div style="font-size:1.1rem; font-weight:700; color:var(--color-primary);
                      font-family:monospace; letter-spacing:.03em;">${t.tagNumber}</div>
          <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.15rem;"
               class="font-mono">${t.serialNumber}</div>
        </div>

        <div style="display:flex; flex-wrap:wrap; gap:.35rem; align-items:center;">
          ${_statusBadge(t.status)}
          <span class="badge badge-outline">${t.mvaRating} MVA</span>
          <span class="badge badge-outline">${t.kvPrimary || '—'}/${t.kvSecondary || '—'} kV</span>
        </div>

        <div style="font-size:.8125rem; color:var(--color-text-muted);">
          <span style="font-weight:500;">Substation:</span> ${sub}
          ${proj ? `<span style="margin-left:.4rem; opacity:.65;">· ${proj.projectCode}</span>` : ''}
        </div>

        <div style="font-size:.75rem; color:var(--color-text-muted); word-break:break-all;
                    background:var(--color-bg-alt,#f8f9fa); border-radius:4px; padding:.4rem .5rem;
                    font-family:monospace;">
          ${payload}
        </div>

        <!-- Actions -->
        <div style="display:flex; gap:.4rem; flex-wrap:wrap; margin-top:auto;
                    padding-top:.5rem; border-top:1px solid var(--color-border-light);">
          <button class="btn btn-sm btn-primary"
                  data-csp-onclick="ViewQRManager.printLabel('${t.id}')">Print Label</button>
          <button class="btn btn-sm btn-outline"
                  data-csp-onclick="ViewQRManager.copyPayload('${t.id}')">Copy Payload</button>
          <button class="btn btn-sm btn-outline"
                  data-csp-onclick="Router.navigate('/projects/${t.projectId}/transformers/${t.id}')">View Details</button>
        </div>
      </div>`;
  }

  /* ── Active filter state ─────────────────────────────────────────────── */
  let _activeStatus  = '';
  let _activeProject = '';

  /* ── Live filter / search ────────────────────────────────────────────── */
  function _applySearch() {
    const q    = (document.getElementById('qr-search')?.value || '').toLowerCase().trim();
    const stat = _activeStatus;
    const proj = _activeProject;

    let visible = 0;
    document.querySelectorAll('[id^="qr-card-"]').forEach(card => {
      const matchSearch = !q
        || card.dataset.tag.includes(q)
        || card.dataset.serial.includes(q)
        || card.dataset.sub.includes(q)
        || card.dataset.proj.includes(q);
      const matchStatus  = !stat || card.dataset.status === stat;
      const matchProject = !proj || card.dataset.proj === proj;
      const show = matchSearch && matchStatus && matchProject;
      card.style.display = show ? '' : 'none';
      if (show) visible++;
    });

    const countEl = document.getElementById('qr-visible-count');
    if (countEl) countEl.textContent = visible;
  }

  /* ── Status filter (public) ──────────────────────────────────────────── */
  function filterByStatus(status) {
    _activeStatus = status;
    document.querySelectorAll('[data-qr-status-filter]').forEach(btn => {
      const active = btn.dataset.qrStatusFilter === status;
      btn.style.background  = active ? 'var(--color-primary)' : '';
      btn.style.color       = active ? '#fff' : '';
      btn.style.borderColor = active ? 'var(--color-primary)' : '';
    });
    _applySearch();
  }

  /* ── Project filter (public) ─────────────────────────────────────────── */
  function filterByProject(projectCode) {
    _activeProject = projectCode.toLowerCase();
    _applySearch();
  }

  /* ── Main render ─────────────────────────────────────────────────────── */
  function render() {
    _activeStatus  = '';
    _activeProject = '';
    setBreadcrumb([{ label: 'QR Asset Manager' }]);

    const transformers = Transformers.all();

    if (transformers.length === 0) {
      renderMain(`
        <div class="page-header">
          <div>
            <h2 class="page-title">QR Asset Manager</h2>
            <p class="page-sub">Generate and print asset labels for transformers (the pattern is a visual identifier, not a scannable QR code; use the printed payload text for lookup)</p>
          </div>
        </div>
        <div class="empty-state">
          <p>No transformers found. Add transformers via a project to generate asset labels.</p>
        </div>
      `);
      return;
    }

    const statuses = [...new Set(transformers.map(t => t.status).filter(Boolean))].sort();
    const projects = Projects.all();

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">QR Asset Manager</h2>
          <p class="page-sub">
            <span id="qr-visible-count">${transformers.length}</span> of
            ${transformers.length} transformer labels
          </p>
        </div>
        <div style="display:flex; gap:.5rem; align-items:center; flex-wrap:wrap;">
          <button class="btn btn-outline" data-csp-onclick="ViewQRManager.exportAllLabels()">
            &#x1F5B6; Print All Labels
          </button>
        </div>
      </div>

      <!-- Search & filter bar -->
      <div class="card" style="padding:.75rem 1rem; margin-bottom:1.25rem;
                                display:flex; gap:.75rem; align-items:center; flex-wrap:wrap;">
        <input
          type="search"
          id="qr-search"
          class="form-control"
          placeholder="Search tag, serial, substation, project…"
          style="flex:1; min-width:200px;"
          data-csp-oninput="ViewQRManager._applySearch()"
        />

        <!-- Project filter -->
        ${projects.length > 1 ? `
          <select class="form-control" style="min-width:160px; flex:0 0 auto;"
                  data-csp-onchange="ViewQRManager.filterByProject(this.value)">
            <option value="">All Projects</option>
            ${projects.map(p => `<option value="${p.projectCode.toLowerCase()}">${p.projectCode}</option>`).join('')}
          </select>
        ` : ''}

        <!-- Status filter pills -->
        <div style="display:flex; gap:.375rem; flex-wrap:wrap;">
          <button class="btn btn-sm btn-outline" data-qr-status-filter=""
                  data-csp-onclick="ViewQRManager.filterByStatus('')"
                  style="background:var(--color-primary); color:#fff; border-color:var(--color-primary);">
            All
          </button>
          ${statuses.map(s => `
            <button class="btn btn-sm btn-outline" data-qr-status-filter="${s}"
                    data-csp-onclick="ViewQRManager.filterByStatus('${s}')">
              ${s.replace(/_/g, ' ')}
            </button>`).join('')}
        </div>
      </div>

      <!-- Card grid -->
      <div id="qr-card-grid"
           style="display:grid; grid-template-columns:repeat(auto-fill, minmax(240px, 1fr)); gap:1rem;">
        ${transformers.map(t => _renderCard(t)).join('')}
      </div>

      <!-- Print styles injected into head once -->
      <style id="qr-print-styles">
        @media print {
          .sidebar, .topbar, .page-header, #qr-search,
          [data-qr-status-filter], .btn { display: none !important; }
          #qr-card-grid { grid-template-columns: repeat(3, 1fr) !important; gap: 4mm !important; }
          .card { break-inside: avoid; border: 1px solid #ccc !important; }
        }
      </style>
    `);
  }

  /* ── Build label HTML block (shared by print functions) ─────────────── */
  function _buildLabelBlock(t) {
    const proj    = t.projectId ? Projects.find(t.projectId) : null;
    const sub     = proj ? proj.substationName : '—';
    const payload = resolvePayload(t);
    // Print size: 35mm × 35mm → at 96dpi, 35mm ≈ 132px; use explicit mm in SVG viewBox
    const qrSvg = buildQrSvg(payload, 21, 132);

    return `
      <div class="label">
        <div class="label-qr">${qrSvg}</div>
        <div class="label-body">
          <div class="label-tag">${t.tagNumber}</div>
          <div class="label-row"><span class="label-key">Serial:</span> ${t.serialNumber}</div>
          <div class="label-row"><span class="label-key">MVA:</span> ${t.mvaRating} | ${t.kvPrimary || '—'}/${t.kvSecondary || '—'} kV</div>
          <div class="label-row"><span class="label-key">Sub:</span> ${sub}</div>
          ${proj ? `<div class="label-row"><span class="label-key">Proj:</span> ${proj.projectCode}</div>` : ''}
          <div class="label-payload">${payload}</div>
          <div class="label-brand">&#9608;&#9608;&#9608; TRANSFORMER FSP &#9608;&#9608;&#9608;</div>
        </div>
      </div>`;
  }

  /* ── Print shell document ────────────────────────────────────────────── */
  function _printShell(bodyHtml) {
    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Transformer Asset Labels — TFSP</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, Arial, sans-serif; font-size: 11px;
           background: #fff; color: #111; }
    .page { display: flex; flex-wrap: wrap; gap: 6mm; padding: 10mm; }
    .label {
      width: 90mm; min-height: 45mm;
      border: 1.5px solid #333;
      border-radius: 3px;
      display: flex;
      align-items: stretch;
      overflow: hidden;
      page-break-inside: avoid;
    }
    .label-qr {
      padding: 3mm;
      background: #fff;
      border-right: 1px solid #ccc;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .label-qr svg { width: 35mm; height: 35mm; }
    .label-body {
      padding: 3mm 3.5mm 2.5mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      flex: 1;
      overflow: hidden;
    }
    .label-tag   { font-size: 13px; font-weight: 800; letter-spacing: .04em;
                   color: #000; margin-bottom: 2px; font-family: monospace; }
    .label-row   { font-size: 9px; line-height: 1.5; color: #333; }
    .label-key   { font-weight: 600; }
    .label-payload { font-size: 7.5px; color: #666; font-family: monospace;
                     word-break: break-all; margin-top: 2px; line-height: 1.3; }
    .label-brand { margin-top: 3px; font-size: 7.5px; font-weight: 700;
                   letter-spacing: .07em; color: #555; text-align: center;
                   border-top: 1px solid #ddd; padding-top: 2px; }
    @media print {
      body  { margin: 0; }
      .page { padding: 5mm; }
    }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;
  }

  /* ── Print label — single transformer ───────────────────────────────── */
  function printLabel(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const win = window.open('', '_blank', 'width=540,height=420');
    if (!win) { toast('Popup blocked — please allow popups for this site', 'danger'); return; }

    win.document.write(_printShell(`<div class="page">${_buildLabelBlock(t)}</div>`));
    win.document.close();
    win.focus();
    win.print();
  }

  /* ── Export all labels ───────────────────────────────────────────────── */
  function exportAllLabels() {
    const transformers = Transformers.all();
    if (transformers.length === 0) { toast('No transformers to print', 'danger'); return; }

    const labelsHtml = transformers.map(t => _buildLabelBlock(t)).join('');

    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) { toast('Popup blocked — please allow popups for this site', 'danger'); return; }

    win.document.write(_printShell(`<div class="page">${labelsHtml}</div>`));
    win.document.close();
    win.focus();
    win.print();
  }

  /* ── Copy payload to clipboard ───────────────────────────────────────── */
  function copyPayload(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }
    const payload = resolvePayload(t);

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(payload)
        .then(() => toast('Label payload copied to clipboard', 'success'))
        .catch(() => _fallbackCopy(payload));
    } else {
      _fallbackCopy(payload);
    }
  }

  function _fallbackCopy(text) {
    prompt('Copy this label payload:', text);
  }

  /* ── Public API ──────────────────────────────────────────────────────── */
  return {
    render,
    buildQrSvg,
    printLabel,
    copyPayload,
    filterByStatus,
    filterByProject,
    exportAllLabels,
    _applySearch,
  };
})();
