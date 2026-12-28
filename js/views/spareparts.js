/**
 * views/spareparts.js — Spare Parts Inventory
 * Tracks spare parts stock, transactions (receipt/issue/return/adjustment/write-off),
 * low-stock alerts, and compatibility with specific transformers.
 * Tables: `spareParts`, `sparePartsTransactions`
 */

const ViewSpareParts = (() => {

  const CATEGORIES = [
    'BUSHING', 'GASKET', 'COOLER', 'OLTC_PARTS', 'OIL',
    'RELAY', 'BREAKER', 'BUSBAR', 'CABLE', 'TOOL', 'CONSUMABLE', 'OTHER',
  ];

  const CATEGORY_ICONS = {
    BUSHING:    '⚡',
    GASKET:     '🔩',
    COOLER:     '❄️',
    OLTC_PARTS: '⚙️',
    OIL:        '🛢',
    RELAY:      '🔁',
    BREAKER:    '⛔',
    BUSBAR:     '🔋',
    CABLE:      '🔌',
    TOOL:       '🪛',
    CONSUMABLE: '📦',
    OTHER:      '📋',
  };

  const CATEGORY_COLORS = {
    BUSHING:    '#f59e0b',
    GASKET:     '#8b5cf6',
    COOLER:     '#06b6d4',
    OLTC_PARTS: '#3b82f6',
    OIL:        '#78716c',
    RELAY:      '#ec4899',
    BREAKER:    '#ef4444',
    BUSBAR:     '#f97316',
    CABLE:      '#10b981',
    TOOL:       '#6366f1',
    CONSUMABLE: '#84cc16',
    OTHER:      '#6b7280',
  };

  const TX_TYPES = ['RECEIPT', 'ISSUE', 'RETURN', 'ADJUSTMENT', 'WRITE_OFF'];
  const LOCATIONS = ['store', 'site', 'vendor'];
  const UNITS = ['nos', 'litres', 'kg', 'metres', 'sets', 'pairs', 'rolls'];

  /* ── State ───────────────────────────────────────────────────────────── */
  let _activeTab = 'catalog';
  let _filterTransformerId = null;
  let _txRefOpts = { WorkOrder: '', Project: '' };

  /* ── Domain helpers ──────────────────────────────────────────────────── */
  function allParts() {
    const parts = DB.all('spareParts').sort((a, b) => (a.partCode || '').localeCompare(b.partCode || ''));
    if (_filterTransformerId) {
      return parts.filter(p =>
        Array.isArray(p.transformerCompatibility) && p.transformerCompatibility.includes(_filterTransformerId)
      );
    }
    return parts;
  }

  function allTx() {
    return DB.all('sparePartsTransactions').sort((a, b) => (b.transactionDate || '').localeCompare(a.transactionDate || ''));
  }

  function isLowStock(p) {
    return Number(p.minStock) > 0 && Number(p.stockQty) <= Number(p.minStock);
  }

  function stockValue(p) {
    return Number(p.stockQty) * Number(p.unitCost || 0);
  }

  function fmtINR(amount) {
    return '₹' + Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function nextPartCode() {
    const nums = DB.all('spareParts')
      .map(p => parseInt(String(p.partCode || '').replace(/^SPR-/, ''), 10))
      .filter(n => !isNaN(n));
    const num = nums.length ? Math.max(...nums) + 1 : 1;
    return `SPR-${String(num).padStart(3, '0')}`;
  }

  function txThisMonth() {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return allTx().filter(t => (t.transactionDate || '').startsWith(ym));
  }

  /* ── Main render ─────────────────────────────────────────────────────── */
  function render(transformerId) {
    _filterTransformerId = transformerId || null;
    _activeTab = _activeTab || 'catalog';

    const transformer = _filterTransformerId ? Transformers.find(_filterTransformerId) : null;
    const parts = allParts();
    const lowCount = parts.filter(isLowStock).length;
    const totalValue = parts.reduce((s, p) => s + stockValue(p), 0);
    const txMonthCount = txThisMonth().length;

    const canManage = Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER']);

    setBreadcrumb(transformer
      ? [{ label: 'Spare Parts', href: '/spareparts' }, { label: transformer.tagNumber || transformer.serialNumber || transformer.id }]
      : [{ label: 'Spare Parts Inventory' }]
    );

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Spare Parts Inventory</div>
          <div class="page-sub">
            ${transformer ? `Filtered for transformer: <strong>${transformer.tagNumber || transformer.serialNumber || transformer.id}</strong>` : 'Parts catalog, stock transactions, and low-stock alerts'}
            ${_filterTransformerId ? `<button class="btn btn-sm btn-outline" style="margin-left:.5rem" data-csp-onclick="ViewSpareParts.render()">Clear Filter</button>` : ''}
          </div>
        </div>
        <div style="display:flex;gap:.5rem;flex-wrap:wrap">
          ${canManage ? `<button class="btn btn-outline" data-csp-onclick="ViewSpareParts.openTransactionModal()">+ Transaction</button>` : ''}
          ${canManage ? `<button class="btn btn-primary" data-csp-onclick="ViewSpareParts.openAddModal()">+ Add Part</button>` : ''}
          <button class="btn btn-outline" data-csp-onclick="window.print()">Print</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:1rem;margin-bottom:1.25rem">
        <div class="card" style="padding:.75rem 1rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Total Parts</div>
          <div style="font-size:1.5rem;font-weight:700">${parts.length}</div>
        </div>
        <div class="card" style="padding:.75rem 1rem;${lowCount > 0 ? 'border-color:#ef4444' : ''}">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Low Stock</div>
          <div style="font-size:1.5rem;font-weight:700;color:${lowCount > 0 ? '#ef4444' : 'inherit'}">${lowCount}</div>
        </div>
        <div class="card" style="padding:.75rem 1rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Stock Value</div>
          <div style="font-size:1.25rem;font-weight:700">${fmtINR(totalValue)}</div>
        </div>
        <div class="card" style="padding:.75rem 1rem">
          <div style="font-size:.75rem;color:var(--color-text-muted)">Txns This Month</div>
          <div style="font-size:1.5rem;font-weight:700">${txMonthCount}</div>
        </div>
      </div>

      <div style="display:flex;gap:0;border-bottom:2px solid var(--color-border);margin-bottom:1.25rem">
        ${['catalog','transactions','lowstock'].map(t => `
          <button data-csp-onclick="ViewSpareParts.switchTab('${t}')"
            id="sptab-${t}"
            style="padding:.5rem 1.25rem;border:none;background:none;cursor:pointer;font-weight:600;font-size:.9rem;
                   border-bottom:${_activeTab === t ? '2px solid var(--color-primary);color:var(--color-primary);margin-bottom:-2px' : '2px solid transparent;color:var(--color-text-muted)'}">
            ${t === 'catalog' ? 'Parts Catalog' : t === 'transactions' ? 'Stock Transactions' : `Low Stock Alerts${lowCount > 0 ? ` <span style="background:#ef4444;color:#fff;border-radius:9999px;padding:0 .4rem;font-size:.7rem;margin-left:.25rem">${lowCount}</span>` : ''}`}
          </button>`).join('')}
      </div>

      <div id="spareparts-content">
        ${_renderTabContent(parts, canManage)}
      </div>
    `);
  }

  function _renderTabContent(parts, canManage) {
    if (_activeTab === 'catalog')      return _renderCatalog(parts, canManage);
    if (_activeTab === 'transactions') return _renderTransactions();
    if (_activeTab === 'lowstock')     return _renderLowStock(parts, canManage);
    return '';
  }

  function switchTab(tab) {
    _activeTab = tab;
    const el = document.getElementById('spareparts-content');
    if (!el) { render(_filterTransformerId); return; }
    const parts = allParts();
    const canManage = Auth.can(['ADMIN', 'SERVICE_MANAGER', 'MANUFACTURER_ENGINEER']);
    document.querySelectorAll('[id^="sptab-"]').forEach(btn => {
      const t = btn.id.replace('sptab-', '');
      btn.style.borderBottom = t === tab ? '2px solid var(--color-primary)' : '2px solid transparent';
      btn.style.color        = t === tab ? 'var(--color-primary)' : 'var(--color-text-muted)';
      btn.style.marginBottom = t === tab ? '-2px' : '0';
    });
    el.innerHTML = _renderTabContent(parts, canManage);
  }

  /* ── Catalog tab ─────────────────────────────────────────────────────── */
  function _renderCatalog(parts, canManage) {
    const rows = parts.length === 0
      ? `<tr><td colspan="11"><div class="empty-state"><p>No spare parts found.</p>
           ${canManage ? `<button class="btn btn-primary" style="margin-top:.75rem" data-csp-onclick="ViewSpareParts.openAddModal()">+ Add First Part</button>` : ''}
         </div></td></tr>`
      : parts.map(p => {
          const low = isLowStock(p);
          const color = CATEGORY_COLORS[p.category] || '#6b7280';
          const compat = Array.isArray(p.transformerCompatibility) ? p.transformerCompatibility.length : 0;
          return `<tr style="${low ? 'background:rgba(239,68,68,0.06)' : ''}">
            <td class="font-mono" style="font-size:.78rem">${p.partCode || ''}</td>
            <td>
              <span style="display:inline-block;background:${color}20;color:${color};border-radius:4px;padding:1px 6px;font-size:.72rem;margin-right:.3rem">${CATEGORY_ICONS[p.category] || '📋'} ${(p.category || '').replace(/_/g, ' ')}</span>
              <strong>${p.name}</strong>
              ${p.make ? `<div style="font-size:.75rem;color:var(--color-text-muted)">${p.make}${p.partNumber ? ' · ' + p.partNumber : ''}</div>` : ''}
            </td>
            <td style="text-align:right;font-weight:600;color:${low ? '#ef4444' : 'inherit'}">${Number(p.stockQty).toLocaleString()}</td>
            <td style="text-align:right;color:var(--color-text-muted);font-size:.85rem">${Number(p.minStock).toLocaleString()}</td>
            <td style="text-align:right;color:var(--color-text-muted);font-size:.85rem">${p.maxStock != null ? Number(p.maxStock).toLocaleString() : '—'}</td>
            <td>${low
              ? `<span class="badge" style="background:#ef444420;color:#ef4444;border:1px solid #ef4444;font-size:.7rem">Low Stock</span>`
              : `<span class="badge" style="background:#10b98120;color:#10b981;border:1px solid #10b981;font-size:.7rem">OK</span>`}
            </td>
            <td style="font-size:.82rem">${p.unit || ''}</td>
            <td style="text-align:right;font-size:.85rem">${p.unitCost != null ? fmtINR(p.unitCost) : '—'}</td>
            <td style="text-align:right;font-size:.82rem;font-weight:500">${p.unitCost != null ? fmtINR(stockValue(p)) : '—'}</td>
            <td style="font-size:.8rem;color:var(--color-text-muted)">${p.location || '—'}</td>
            <td>
              <div style="display:flex;gap:.3rem;flex-wrap:wrap">
                ${canManage ? `<button class="btn btn-sm btn-primary" data-csp-onclick="ViewSpareParts.openTransactionModal('${p.id}','ISSUE')">Issue</button>` : ''}
                ${canManage ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewSpareParts.openTransactionModal('${p.id}','RECEIPT')">Receipt</button>` : ''}
                ${canManage ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewSpareParts.openEditModal('${p.id}')">Edit</button>` : ''}
                ${Auth.can(['ADMIN']) ? `<button class="btn btn-sm btn-danger" data-csp-onclick="ViewSpareParts.deletePart('${p.id}')">✕</button>` : ''}
              </div>
            </td>
          </tr>`;
        }).join('');

    return `
      <div class="card" style="padding:0;overflow-x:auto">
        <div style="overflow-x:auto">
          <table class="data-table">
            <thead><tr>
              <th>Code</th><th>Part / Category</th>
              <th style="text-align:right">Stock</th>
              <th style="text-align:right">Min</th>
              <th style="text-align:right">Max</th>
              <th>Status</th><th>Unit</th>
              <th style="text-align:right">Unit Cost</th>
              <th style="text-align:right">Stock Value</th>
              <th>Location</th>
              <th></th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;
  }

  /* ── Transactions tab ────────────────────────────────────────────────── */
  function _renderTransactions() {
    const txs   = allTx();
    const parts = DB.all('spareParts');
    const wos   = WorkOrders.all();

    const typeColors = { RECEIPT:'#10b981', ISSUE:'#3b82f6', RETURN:'#8b5cf6', ADJUSTMENT:'#f59e0b', WRITE_OFF:'#ef4444' };

    const rows = txs.length === 0
      ? `<tr><td colspan="8"><div class="empty-state"><p>No transactions recorded.</p></div></td></tr>`
      : txs.map(tx => {
          const part = parts.find(p => p.id === tx.partId);
          const wo   = ['WorkOrder', 'WORK_ORDER'].includes(tx.referenceType) ? wos.find(w => w.id === tx.referenceId) : null;
          const col  = typeColors[tx.transactionType] || '#6b7280';
          return `<tr>
            <td style="font-size:.8rem;color:var(--color-text-muted)">${fmtDate(tx.transactionDate)}</td>
            <td>
              <span style="display:inline-block;background:${col}20;color:${col};border-radius:4px;padding:1px 7px;font-size:.75rem;font-weight:600">${tx.transactionType}</span>
            </td>
            <td>
              ${part ? `<strong>${part.name}</strong><div class="font-mono" style="font-size:.73rem;color:var(--color-text-muted)">${part.partCode || ''}</div>` : '—'}
            </td>
            <td style="text-align:right;font-weight:600">${tx.transactionType === 'ADJUSTMENT' && tx.newQty != null ? (Number(tx.quantity) > 0 ? '+' : '') : ''}${Number(tx.quantity).toLocaleString()} ${part ? part.unit : ''}</td>
            <td style="font-size:.82rem">
              ${tx.referenceType ? `<span style="color:var(--color-text-muted)">${tx.referenceType}:</span> ` : ''}
              ${wo ? wo.workOrderCode : (tx.referenceId || '—')}
            </td>
            <td style="font-size:.8rem;max-width:160px;color:var(--color-text-muted)">${tx.notes || '—'}</td>
          </tr>`;
        }).join('');

    return `
      <div class="card" style="padding:0;overflow-x:auto">
        <div style="overflow-x:auto">
          <table class="data-table">
            <thead><tr>
              <th>Date</th><th>Type</th><th>Part</th>
              <th style="text-align:right">Qty</th>
              <th>Reference</th><th>Notes</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;
  }

  /* ── Low Stock tab ───────────────────────────────────────────────────── */
  function _renderLowStock(parts, canManage) {
    const low = parts.filter(isLowStock);
    if (low.length === 0) {
      return `<div class="card"><div class="empty-state" style="padding:2rem"><p style="color:#10b981;font-size:1.1rem;font-weight:600">All parts are adequately stocked.</p></div></div>`;
    }

    const rows = low.map(p => {
      const deficit = Number(p.minStock) - Number(p.stockQty);
      const toMax   = p.maxStock != null ? Math.max(0, Number(p.maxStock) - Number(p.stockQty)) : '—';
      return `<tr style="background:rgba(239,68,68,0.06)">
        <td class="font-mono" style="font-size:.78rem">${p.partCode || ''}</td>
        <td>
          <strong>${p.name}</strong>
          ${p.make ? `<div style="font-size:.75rem;color:var(--color-text-muted)">${p.make}</div>` : ''}
        </td>
        <td style="color:${CATEGORY_COLORS[p.category] || '#6b7280'};font-size:.82rem">${CATEGORY_ICONS[p.category] || ''} ${(p.category || '').replace(/_/g, ' ')}</td>
        <td style="text-align:right;color:#ef4444;font-weight:700">${Number(p.stockQty).toLocaleString()}</td>
        <td style="text-align:right">${Number(p.minStock).toLocaleString()}</td>
        <td style="text-align:right;color:#f59e0b;font-weight:600">${deficit > 0 ? deficit.toLocaleString() + ' short' : 'At minimum'}</td>
        <td style="text-align:right;font-size:.85rem">${typeof toMax === 'number' ? toMax.toLocaleString() : toMax}</td>
        <td style="font-size:.82rem">${p.location || '—'}</td>
        <td>${p.lastRestockedDate ? fmtDate(p.lastRestockedDate) : '—'}</td>
        <td>
          ${canManage ? `<button class="btn btn-sm btn-primary" data-csp-onclick="ViewSpareParts.openTransactionModal('${p.id}','RECEIPT')">Restock</button>` : ''}
        </td>
      </tr>`;
    }).join('');

    return `
      <div class="card" style="padding:.75rem 1rem;border-color:#ef4444;margin-bottom:1rem">
        <strong style="color:#ef4444">⚠️ ${low.length} part${low.length > 1 ? 's' : ''} at or below reorder level</strong>
        <p style="font-size:.85rem;margin:.25rem 0 0;color:var(--color-text-muted)">Review and restock these items to prevent maintenance delays.</p>
      </div>
      <div class="card" style="padding:0;overflow-x:auto">
        <div style="overflow-x:auto">
          <table class="data-table">
            <thead><tr>
              <th>Code</th><th>Part</th><th>Category</th>
              <th style="text-align:right">Current</th>
              <th style="text-align:right">Minimum</th>
              <th style="text-align:right">Deficit</th>
              <th style="text-align:right">To Max</th>
              <th>Location</th><th>Last Restock</th><th></th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;
  }

  /* ── Add Part Modal ──────────────────────────────────────────────────── */
  function openAddModal() {
    const catOpts  = CATEGORIES.map(c => `<option value="${c}">${CATEGORY_ICONS[c] || ''} ${c.replace(/_/g, ' ')}</option>`).join('');
    const unitOpts = UNITS.map(u => `<option value="${u}">${u}</option>`).join('');
    const locOpts  = LOCATIONS.map(l => `<option value="${l}">${l}</option>`).join('');
    const txOpts   = Transformers.all().map(t => `<option value="${t.id}">${t.tagNumber || t.serialNumber || t.id}</option>`).join('');

    Modal.open('Add Spare Part', `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
        <div class="form-group" style="grid-column:1/-1">
          <label for="sp-name" class="form-label">Part Name *</label>
          <input id="sp-name" class="form-control" placeholder="e.g. 33kV Bushing (1250A)">
        </div>
        <div class="form-group">
          <label for="sp-cat" class="form-label">Category *</label>
          <select id="sp-cat" class="form-control">${catOpts}</select>
        </div>
        <div class="form-group">
          <label for="sp-make" class="form-label">Make / Brand</label>
          <input id="sp-make" class="form-control" placeholder="e.g. Crompton">
        </div>
        <div class="form-group">
          <label for="sp-pn" class="form-label">Part Number</label>
          <input id="sp-pn" class="form-control" placeholder="Manufacturer part no.">
        </div>
        <div class="form-group">
          <label for="sp-unit" class="form-label">Unit *</label>
          <select id="sp-unit" class="form-control">${unitOpts}</select>
        </div>
        <div class="form-group">
          <label for="sp-curr" class="form-label">Current Stock *</label>
          <input id="sp-curr" class="form-control" type="number" min="0" step="0.001" value="0">
        </div>
        <div class="form-group">
          <label for="sp-min" class="form-label">Min Stock *</label>
          <input id="sp-min" class="form-control" type="number" min="0" step="0.001" value="0">
        </div>
        <div class="form-group">
          <label for="sp-max" class="form-label">Max Stock</label>
          <input id="sp-max" class="form-control" type="number" min="0" step="0.001" placeholder="Optional">
        </div>
        <div class="form-group">
          <label for="sp-cost" class="form-label">Unit Cost (₹)</label>
          <input id="sp-cost" class="form-control" type="number" min="0" step="0.01" placeholder="0.00">
        </div>
        <div class="form-group">
          <label for="sp-loc" class="form-label">Location</label>
          <select id="sp-loc" class="form-control">${locOpts}</select>
        </div>
        <div class="form-group" style="grid-column:1/-1">
          <label for="sp-compat" class="form-label">Transformer Compatibility</label>
          <select id="sp-compat" class="form-control" multiple style="height:90px">
            ${txOpts}
          </select>
          <div style="font-size:.75rem;color:var(--color-text-muted);margin-top:.25rem">Hold Ctrl/Cmd to select multiple</div>
        </div>
        <div class="form-group" style="grid-column:1/-1">
          <label for="sp-notes" class="form-label">Notes</label>
          <textarea id="sp-notes" class="form-control" rows="2" placeholder="Storage instructions, supplier details, etc."></textarea>
        </div>
      </div>
      <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewSpareParts.createPart()">Add Part</button>
      </div>
    `, 'lg');
  }

  function createPart() {
    const name = document.getElementById('sp-name')?.value?.trim();
    const cat  = document.getElementById('sp-cat')?.value;
    const unit = document.getElementById('sp-unit')?.value;
    const curr = document.getElementById('sp-curr')?.value;
    const min  = document.getElementById('sp-min')?.value;
    const max  = document.getElementById('sp-max')?.value;
    const cost = document.getElementById('sp-cost')?.value;
    const loc  = document.getElementById('sp-loc')?.value;
    const make = document.getElementById('sp-make')?.value?.trim();
    const pn   = document.getElementById('sp-pn')?.value?.trim();
    const notesVal = document.getElementById('sp-notes')?.value?.trim();
    const compatSel = document.getElementById('sp-compat');
    const compat = compatSel ? Array.from(compatSel.selectedOptions).map(o => o.value) : [];

    if (!name) { toast('Part name is required', 'danger'); return; }
    if (!cat || !unit) { toast('Category and unit are required', 'danger'); return; }
    const nCurr = Number(curr || 0), nMin = Number(min || 0);
    const nMax  = max !== '' && max != null ? Number(max) : null;
    const nCost = cost !== '' && cost != null ? Number(cost) : null;
    if (!Number.isFinite(nCurr) || nCurr < 0) { toast('Current stock cannot be negative', 'danger'); return; }
    if (!Number.isFinite(nMin) || nMin < 0) { toast('Min stock cannot be negative', 'danger'); return; }
    if (nCost != null && (!Number.isFinite(nCost) || nCost < 0)) { toast('Unit cost cannot be negative', 'danger'); return; }
    if (nMax != null && (!Number.isFinite(nMax) || nMax < nMin)) { toast('Max stock must be a number not below min stock', 'danger'); return; }

    const u   = Auth.currentUser();
    const n   = now();
    const created = DB.insert('spareParts', {
      partCode:                nextPartCode(),
      name,
      category:                cat,
      make:                    make || null,
      partNumber:              pn || null,
      unit,
      stockQty:            Number(curr) || 0,
      minStock:                Number(min) || 0,
      maxStock:                max !== '' && max != null ? Number(max) : null,
      unitCost:             cost !== '' && cost != null ? Number(cost) : null,
      location:                loc || 'store',
      transformerCompatibility: compat,
      lastRestockedDate:       null,
      notes:                   notesVal || null,
      createdAt:               n,
      updatedAt:               n,
    });

    DB.audit(u.id, 'SparePart', created.id, 'CREATE', null, { name, cat });
    Modal.close();
    toast(`Part "${name}" added to inventory`, 'success');
    render(_filterTransformerId);
  }

  /* ── Edit Part Modal ─────────────────────────────────────────────────── */
  function openEditModal(partId) {
    const p = DB.all('spareParts').find(x => x.id === partId);
    if (!p) { toast('Part not found', 'danger'); return; }

    const catOpts  = (p.category && !CATEGORIES.includes(p.category) ? `<option value="${esc(p.category)}" selected>${esc(String(p.category).replace(/_/g, ' '))}</option>` : '') +
      CATEGORIES.map(c => `<option value="${c}" ${p.category === c ? 'selected' : ''}>${CATEGORY_ICONS[c] || ''} ${c.replace(/_/g, ' ')}</option>`).join('');
    const unitOpts = UNITS.map(u => `<option value="${u}" ${p.unit === u ? 'selected' : ''}>${u}</option>`).join('');
    const locOpts  = (p.location && !LOCATIONS.includes(p.location) ? `<option value="${esc(p.location)}" selected>${esc(p.location)}</option>` : '') +
      LOCATIONS.map(l => `<option value="${l}" ${p.location === l ? 'selected' : ''}>${l}</option>`).join('');
    const compat   = Array.isArray(p.transformerCompatibility) ? p.transformerCompatibility : [];
    const txOpts   = Transformers.all().map(t => `<option value="${t.id}" ${compat.includes(t.id) ? 'selected' : ''}>${t.tagNumber || t.serialNumber || t.id}</option>`).join('');

    Modal.open(`Edit: ${p.name}`, `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
        <div class="form-group" style="grid-column:1/-1">
          <label for="ep-name" class="form-label">Part Name *</label>
          <input id="ep-name" class="form-control" value="${p.name}">
        </div>
        <div class="form-group">
          <label for="ep-cat" class="form-label">Category *</label>
          <select id="ep-cat" class="form-control">${catOpts}</select>
        </div>
        <div class="form-group">
          <label for="ep-make" class="form-label">Make / Brand</label>
          <input id="ep-make" class="form-control" value="${p.make || ''}">
        </div>
        <div class="form-group">
          <label for="ep-pn" class="form-label">Part Number</label>
          <input id="ep-pn" class="form-control" value="${p.partNumber || ''}">
        </div>
        <div class="form-group">
          <label for="ep-unit" class="form-label">Unit *</label>
          <select id="ep-unit" class="form-control">${unitOpts}</select>
        </div>
        <div class="form-group">
          <label for="ep-min" class="form-label">Min Stock *</label>
          <input id="ep-min" class="form-control" type="number" min="0" step="0.001" value="${p.minStock}">
        </div>
        <div class="form-group">
          <label for="ep-max" class="form-label">Max Stock</label>
          <input id="ep-max" class="form-control" type="number" min="0" step="0.001" value="${p.maxStock != null ? p.maxStock : ''}">
        </div>
        <div class="form-group">
          <label for="ep-cost" class="form-label">Unit Cost (₹)</label>
          <input id="ep-cost" class="form-control" type="number" min="0" step="0.01" value="${p.unitCost != null ? p.unitCost : ''}">
        </div>
        <div class="form-group">
          <label for="ep-loc" class="form-label">Location</label>
          <select id="ep-loc" class="form-control">${locOpts}</select>
        </div>
        <div class="form-group" style="grid-column:1/-1">
          <label for="ep-compat" class="form-label">Transformer Compatibility</label>
          <select id="ep-compat" class="form-control" multiple style="height:90px">${txOpts}</select>
          <div style="font-size:.75rem;color:var(--color-text-muted);margin-top:.25rem">Hold Ctrl/Cmd to select multiple</div>
        </div>
        <div class="form-group" style="grid-column:1/-1">
          <label for="ep-notes" class="form-label">Notes</label>
          <textarea id="ep-notes" class="form-control" rows="2">${p.notes || ''}</textarea>
        </div>
      </div>
      <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewSpareParts.updatePart('${partId}')">Save Changes</button>
      </div>
    `, 'lg');
  }

  function updatePart(partId) {
    const p = DB.all('spareParts').find(x => x.id === partId);
    if (!p) { toast('Part not found', 'danger'); return; }

    const name = document.getElementById('ep-name')?.value?.trim();
    const cat  = document.getElementById('ep-cat')?.value;
    const unit = document.getElementById('ep-unit')?.value;
    const min  = document.getElementById('ep-min')?.value;
    const max  = document.getElementById('ep-max')?.value;
    const cost = document.getElementById('ep-cost')?.value;
    const loc  = document.getElementById('ep-loc')?.value;
    const make = document.getElementById('ep-make')?.value?.trim();
    const pn   = document.getElementById('ep-pn')?.value?.trim();
    const notesVal = document.getElementById('ep-notes')?.value?.trim();
    const compatSel = document.getElementById('ep-compat');
    const compat = compatSel ? Array.from(compatSel.selectedOptions).map(o => o.value) : [];

    if (!name) { toast('Part name is required', 'danger'); return; }
    const nMin  = Number(min || 0);
    const nMax  = max !== '' && max != null ? Number(max) : null;
    const nCost = cost !== '' && cost != null ? Number(cost) : null;
    if (!Number.isFinite(nMin) || nMin < 0) { toast('Min stock cannot be negative', 'danger'); return; }
    if (nCost != null && (!Number.isFinite(nCost) || nCost < 0)) { toast('Unit cost cannot be negative', 'danger'); return; }
    if (nMax != null && (!Number.isFinite(nMax) || nMax < nMin)) { toast('Max stock must be a number not below min stock', 'danger'); return; }

    const patch = {
      name,
      category:                cat,
      make:                    make || null,
      partNumber:              pn || null,
      unit,
      minStock:                Number(min) || 0,
      maxStock:                max !== '' && max != null ? Number(max) : null,
      unitCost:             cost !== '' && cost != null ? Number(cost) : null,
      location:                loc || 'store',
      transformerCompatibility: compat,
      notes:                   notesVal || null,
      updatedAt:               now(),
    };

    DB.audit(Auth.currentUser().id, 'SparePart', partId, 'UPDATE', p, patch);
    DB.update('spareParts', partId, patch);
    Modal.close();
    toast(`Part "${name}" updated`, 'success');
    render(_filterTransformerId);
  }

  /* ── Transaction Modal (Issue / Receipt / Return / Adjustment / Write-off) */
  function openTransactionModal(partId, defaultType) {
    const parts  = DB.all('spareParts').sort((a, b) => (a.partCode || '').localeCompare(b.partCode || ''));
    const wos    = WorkOrders.all().filter(w => ['ASSIGNED', 'IN_PROGRESS', 'PENDING_APPROVAL'].includes(w.status));
    const partOpts = parts.map(p =>
      `<option value="${p.id}" ${p.id === partId ? 'selected' : ''}>${p.partCode ? p.partCode + ' — ' : ''}${p.name}</option>`
    ).join('');
    const typeOpts = TX_TYPES.map(t => `<option value="${t}" ${t === (defaultType || 'RECEIPT') ? 'selected' : ''}>${t}</option>`).join('');
    const woOpts   = wos.map(w => `<option value="${w.id}">${w.workOrderCode}</option>`).join('');
    const projOpts = Projects.all().map(p => `<option value="${p.id}">${p.projectCode ? p.projectCode + ' — ' + (p.title || '') : (p.title || p.id)}</option>`).join('');

    _txRefOpts = { WorkOrder: woOpts, Project: projOpts };

    Modal.open('Stock Transaction', `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
        <div class="form-group" style="grid-column:1/-1">
          <label for="tx-part" class="form-label">Part *</label>
          <select id="tx-part" class="form-control" data-csp-onchange="ViewSpareParts._txUpdateStock()">${partOpts}</select>
          <div id="tx-stockinfo" style="font-size:.8rem;margin-top:.3rem;color:var(--color-text-muted)"></div>
        </div>
        <div class="form-group">
          <label for="tx-type" class="form-label">Transaction Type *</label>
          <select id="tx-type" class="form-control">${typeOpts}</select>
        </div>
        <div class="form-group">
          <label for="tx-qty" class="form-label">Quantity *</label>
          <input id="tx-qty" class="form-control" type="number" min="0" step="0.001" placeholder="0">
        </div>
        <div class="form-group">
          <label for="tx-date" class="form-label">Date *</label>
          <input id="tx-date" class="form-control" type="date" value="${new Date().toISOString().slice(0,10)}">
        </div>
        <div class="form-group">
          <label for="tx-reftype" class="form-label">Reference Type</label>
          <select id="tx-reftype" class="form-control" data-csp-onchange="ViewSpareParts._txToggleRef()">
            <option value="">None / Manual</option>
            <option value="WorkOrder">Work Order</option>
            <option value="Project">Project</option>
          </select>
        </div>
        <div class="form-group" id="tx-ref-wrap" style="display:none">
          <label for="tx-refid" class="form-label">Reference</label>
          <select id="tx-refid" class="form-control"></select>
        </div>
        <div class="form-group" style="grid-column:1/-1">
          <label for="tx-notes" class="form-label">Notes</label>
          <textarea id="tx-notes" class="form-control" rows="2" placeholder="Reason, supplier, voucher number, etc."></textarea>
        </div>
      </div>
      <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewSpareParts.createTransaction()">Record Transaction</button>
      </div>
    `, 'lg');

    setTimeout(() => ViewSpareParts._txUpdateStock(), 50);
  }

  function _txUpdateStock() {
    const sel  = document.getElementById('tx-part');
    const info = document.getElementById('tx-stockinfo');
    if (!sel || !info) return;
    const p = DB.all('spareParts').find(x => x.id === sel.value);
    if (!p) { info.textContent = ''; return; }
    info.innerHTML = `Current stock: <strong>${Number(p.stockQty).toLocaleString()} ${p.unit}</strong>${isLowStock(p) ? ' <span style="color:#ef4444">— Low Stock</span>' : ''}`;
  }

  function _txToggleRef() {
    const rt   = document.getElementById('tx-reftype')?.value;
    const wrap = document.getElementById('tx-ref-wrap');
    if (wrap) wrap.style.display = rt ? '' : 'none';
    const sel = document.getElementById('tx-refid');
    if (sel) sel.innerHTML = rt ? '<option value="">— Select —</option>' + (_txRefOpts[rt] || '') : '';
  }

  function createTransaction() {
    const partId  = document.getElementById('tx-part')?.value;
    const txType  = document.getElementById('tx-type')?.value;
    const qtyRaw  = document.getElementById('tx-qty')?.value;
    const qty     = Number(qtyRaw || 0);
    const date    = document.getElementById('tx-date')?.value;
    const refType = document.getElementById('tx-reftype')?.value;
    const refId   = document.getElementById('tx-refid')?.value;
    const notesVal = document.getElementById('tx-notes')?.value?.trim();

    if (!partId) { toast('Select a part', 'danger'); return; }
    if (!txType) { toast('Select a transaction type', 'danger'); return; }
    if (txType === 'ADJUSTMENT') {
      if (qtyRaw === '' || qtyRaw == null || !Number.isFinite(qty) || qty < 0) { toast('Enter a valid stock level (0 or more)', 'danger'); return; }
    } else if (!qty || qty <= 0) { toast('Enter a valid quantity', 'danger'); return; }
    if (!date) { toast('Date is required', 'danger'); return; }
    if (refType && !refId) { toast('Select a reference or set Reference Type to None', 'danger'); return; }

    const part = DB.all('spareParts').find(x => x.id === partId);
    if (!part) { toast('Part not found', 'danger'); return; }

    const prevStock = Number(part.stockQty);
    let newStock = prevStock;

    if (txType === 'RECEIPT' || txType === 'RETURN') newStock = prevStock + qty;
    else if (txType === 'ISSUE' || txType === 'WRITE_OFF') {
      if (qty > prevStock) { toast(`Insufficient stock (available: ${prevStock} ${part.unit})`, 'danger'); return; }
      newStock = prevStock - qty;
    } else if (txType === 'ADJUSTMENT') {
      newStock = qty; // ADJUSTMENT sets absolute stock level
    }

    const u = Auth.currentUser();
    const n = now();

    const txRec = DB.insert('sparePartsTransactions', {
      partId,
      transactionType:  txType,
      quantity:         txType === 'ADJUSTMENT' ? newStock - prevStock : qty,
      prevQty:          txType === 'ADJUSTMENT' ? prevStock : null,
      newQty:           txType === 'ADJUSTMENT' ? newStock : null,
      transactionDate:  date,
      referenceType:    refType || null,
      referenceId:      refType && refId ? refId : null,
      byId:             u.id,
      notes:            notesVal || null,
      createdAt:        n,
    });

    const patch = {
      stockQty:      newStock,
      updatedAt:         n,
    };
    if (txType === 'RECEIPT') patch.lastRestockedDate = date;
    DB.update('spareParts', partId, patch);

    DB.audit(u.id, 'SparePart', partId, txType,
      { stockQty: prevStock },
      { stockQty: newStock, txId: txRec.id }
    );

    Modal.close();
    toast(`${txType} of ${qty} ${part.unit} recorded for ${part.name}`, 'success');
    render(_filterTransformerId);
  }

  /* ── Delete Part ─────────────────────────────────────────────────────── */
  function deletePart(partId) {
    if (!Auth.can(['ADMIN'])) { toast('Insufficient permissions', 'danger'); return; }
    const p = DB.all('spareParts').find(x => x.id === partId);
    if (!p) return;
    Modal.confirmDanger('Delete Spare Part', `Delete "${p.name}" (${p.partCode || p.id})? This cannot be undone.`, () => {
      DB.audit(Auth.currentUser().id, 'SparePart', partId, 'DELETE', p, null);
      DB.delete('spareParts', partId);
      toast(`Deleted ${p.partCode || ''} — ${p.name}`, 'success');
      render(_filterTransformerId);
    });
  }

  /* ── Public API ──────────────────────────────────────────────────────── */
  return {
    render,
    switchTab,
    openAddModal,
    createPart,
    openEditModal,
    updatePart,
    openTransactionModal,
    createTransaction,
    deletePart,
    _txUpdateStock,
    _txToggleRef,
  };
})();
