/**
 * utils.js — Shared utilities: Paginator, Validate, SortTable, Fmt
 * Loaded after db.js/auth.js, before views.
 */

/* ══════════════════════════════════════════════════════════════════════════
   esc — HTML-escape helper (v4)
   Use for ANY user-supplied string interpolated into innerHTML. Views should
   migrate to this incrementally; new code must use it.
   ══════════════════════════════════════════════════════════════════════════ */
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ══════════════════════════════════════════════════════════════════════════
   PAGINATOR — reusable pagination helper
   ══════════════════════════════════════════════════════════════════════════ */
const Paginator = (() => {
  const PAGE_KEY = 'tfsp_page_';

  function getPage(viewKey) {
    return parseInt(sessionStorage.getItem(PAGE_KEY + viewKey) || '1', 10);
  }

  function setPage(viewKey, page) {
    sessionStorage.setItem(PAGE_KEY + viewKey, String(page));
  }

  function resetPage(viewKey) {
    sessionStorage.removeItem(PAGE_KEY + viewKey);
  }

  /**
   * Paginate an array.
   * @param {Array}  items     Full dataset
   * @param {string} viewKey   Unique key per view (stored in sessionStorage)
   * @param {number} pageSize  Records per page (default 20)
   * @returns {{ page, totalPages, totalItems, items, start, end }}
   */
  function paginate(items, viewKey, pageSize = 20) {
    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    let page = getPage(viewKey);
    if (page > totalPages) { page = totalPages; setPage(viewKey, page); }
    const start = (page - 1) * pageSize;
    const end   = Math.min(start + pageSize, total);
    return {
      page,
      totalPages,
      totalItems: total,
      items: items.slice(start, end),
      start: start + 1,
      end,
    };
  }

  /**
   * Render a pagination bar HTML string.
   * @param {{ page, totalPages, totalItems, start, end }} state  Result from paginate()
   * @param {string} viewKey     Same key used in paginate()
   * @param {string} onChangeFn  Global JS function name called with (viewKey, page)
   * @returns {string} HTML
   */
  function renderBar(state, viewKey, onChangeFn = 'Paginator.go') {
    if (state.totalPages <= 1) {
      return `<div class="pagination-info">${state.totalItems} record${state.totalItems !== 1 ? 's' : ''}</div>`;
    }
    const { page, totalPages, totalItems, start, end } = state;
    const btn = (p, label, disabled = false, active = false) =>
      `<button class="pg-btn${active ? ' pg-active' : ''}" onclick="${onChangeFn}('${viewKey}',${p})" ${disabled ? 'disabled' : ''}>${label}</button>`;

    // Build page number range (±2 from current)
    const pages = [];
    for (let i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || (i >= page - 2 && i <= page + 2)) {
        pages.push(i);
      } else if (pages[pages.length - 1] !== '…') {
        pages.push('…');
      }
    }

    const pageBtns = pages.map(p =>
      p === '…' ? `<span class="pg-ellipsis">…</span>` : btn(p, p, false, p === page)
    ).join('');

    return `
      <div class="pagination-bar">
        <span class="pagination-info">Showing ${start}–${end} of ${totalItems}</span>
        <div class="pg-controls">
          ${btn(1, '«', page === 1)}
          ${btn(page - 1, '‹', page === 1)}
          ${pageBtns}
          ${btn(page + 1, '›', page === totalPages)}
          ${btn(totalPages, '»', page === totalPages)}
        </div>
      </div>`;
  }

  /** Called from onclick — updates page and re-renders the view. */
  function go(viewKey, page) {
    setPage(viewKey, page);
    if (typeof _pageHandlers[viewKey] === 'function') _pageHandlers[viewKey](viewKey, page);
    else Router.dispatch();
  }

  const _pageHandlers = {};
  function onPage(viewKey, fn) { _pageHandlers[viewKey] = fn; }

  return { paginate, renderBar, getPage, setPage, resetPage, go, onPage };
})();

/* ══════════════════════════════════════════════════════════════════════════
   VALIDATE — lightweight form validation helper
   ══════════════════════════════════════════════════════════════════════════ */
const Validate = (() => {
  /** Run rules against a plain object. Returns { valid, errors } */
  function check(data, rules) {
    const errors = {};
    for (const [field, fns] of Object.entries(rules)) {
      for (const fn of fns) {
        const msg = fn(data[field], data);
        if (msg) { errors[field] = msg; break; }
      }
    }
    return { valid: Object.keys(errors).length === 0, errors };
  }

  /* ── Built-in rule factories ────────────────────────────────────── */
  const required = (label = 'This field') => v =>
    (!v && v !== 0) || (typeof v === 'string' && !v.trim()) ? `${label} is required.` : null;

  const minLen = (n, label = 'Value') => v =>
    v && v.length < n ? `${label} must be at least ${n} characters.` : null;

  const maxLen = (n, label = 'Value') => v =>
    v && v.length > n ? `${label} must be ${n} characters or fewer.` : null;

  const email = (label = 'Email') => v =>
    v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? `${label} must be a valid email address.` : null;

  const numeric = (label = 'Value') => v =>
    v !== '' && v !== null && v !== undefined && isNaN(Number(v)) ? `${label} must be a number.` : null;

  const min = (n, label = 'Value') => v =>
    v !== '' && v !== null && Number(v) < n ? `${label} must be ≥ ${n}.` : null;

  const max = (n, label = 'Value') => v =>
    v !== '' && v !== null && Number(v) > n ? `${label} must be ≤ ${n}.` : null;

  const oneOf = (choices, label = 'Value') => v =>
    v && !choices.includes(v) ? `${label} must be one of: ${choices.join(', ')}.` : null;

  /**
   * Display errors next to form fields.
   * Expects elements with data-field="fieldName" or id matching fieldName.
   * Adds/removes .field-error class and sibling .field-error-msg span.
   */
  function showErrors(errors, formEl) {
    // Clear previous
    (formEl || document).querySelectorAll('.field-error-msg').forEach(el => el.remove());
    (formEl || document).querySelectorAll('.field-error').forEach(el => el.classList.remove('field-error'));

    let unmatched = null;
    for (const [field, msg] of Object.entries(errors)) {
      const scope = formEl || document;
      const input = scope.querySelector(`[data-field="${field}"], #${field}, [name="${field}"]`)
        || scope.querySelector(`[id$="-${field}"]`);
      if (!input) { if (unmatched === null) unmatched = msg; continue; }
      input.classList.add('field-error');
      const span = document.createElement('span');
      span.className = 'field-error-msg';
      span.textContent = msg;
      input.parentNode.insertBefore(span, input.nextSibling);
    }

    // Focus first errored field
    const first = (formEl || document).querySelector('.field-error');
    if (first) first.focus();
    if (unmatched !== null) toast(unmatched, 'error');
  }

  return { check, showErrors, required, minLen, maxLen, email, numeric, min, max, oneOf };
})();

/* ══════════════════════════════════════════════════════════════════════════
   SORT TABLE — sortable column state manager
   ══════════════════════════════════════════════════════════════════════════ */
const SortTable = (() => {
  const state = {};  // { [viewKey]: { col, dir } }

  function getSort(viewKey) {
    return state[viewKey] || { col: null, dir: 'asc' };
  }

  function setSort(viewKey, col) {
    const cur = getSort(viewKey);
    if (cur.col === col) {
      state[viewKey] = { col, dir: cur.dir === 'asc' ? 'desc' : 'asc' };
    } else {
      state[viewKey] = { col, dir: 'asc' };
    }
    Router.dispatch();
  }

  /** Sort an array by a key, respecting current sort state. */
  function sort(items, viewKey, defaultCol = null) {
    const { col, dir } = getSort(viewKey);
    const activeCol = col || defaultCol;
    if (!activeCol) return items;
    return [...items].sort((a, b) => {
      const av = a[activeCol] ?? '';
      const bv = b[activeCol] ?? '';
      const cmp = typeof av === 'number' && typeof bv === 'number'
        ? av - bv
        : String(av).localeCompare(String(bv), undefined, { numeric: true });
      return dir === 'asc' ? cmp : -cmp;
    });
  }

  /** Render a sortable <th> header cell. */
  function th(viewKey, col, label, onSortFn = 'SortTable.setSort') {
    const { col: cur, dir } = getSort(viewKey);
    const active = cur === col;
    const arrow  = active ? (dir === 'asc' ? ' ↑' : ' ↓') : '';
    return `<th class="sort-th${active ? ' sort-active' : ''}"
      onclick="${onSortFn}('${viewKey}','${col}')"
      title="Sort by ${label}">${label}${arrow}</th>`;
  }

  return { getSort, setSort, sort, th };
})();

/* ══════════════════════════════════════════════════════════════════════════
   FMT — formatting helpers
   ══════════════════════════════════════════════════════════════════════════ */
const Fmt = (() => {
  function date(iso) {
    if (!iso) return '—';
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
    const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
  }
  function datetime(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function currency(n, symbol = '$') {
    if (n === null || n === undefined) return '—';
    return symbol + Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function number(n, decimals = 0) {
    if (n === null || n === undefined) return '—';
    return Number(n).toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }
  function pct(n) {
    if (n === null || n === undefined) return '—';
    return Number(n).toFixed(1) + '%';
  }
  function relative(iso) {
    if (!iso) return '—';
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 30) return `${days}d ago`;
    return date(iso);
  }
  return { date, datetime, currency, number, pct, relative };
})();

/* ══════════════════════════════════════════════════════════════════════════
   EXPORT UTILS — CSV / JSON download helpers
   ══════════════════════════════════════════════════════════════════════════ */
const ExportUtils = (() => {
  /**
   * Download an array of objects as a CSV file.
   * @param {Array<Object>} rows     Data rows
   * @param {string[]}      headers  Column keys (also used as header row labels)
   * @param {string}        filename Output filename
   */
  function csv(rows, headers, filename = 'export.csv') {
    const escape = v => {
      if (v === null || v === undefined) return '';
      let s = String(v);
      if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !(s.trim() !== '' && isFinite(Number(s)))) s = "'" + s;
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? '"' + s.replace(/"/g, '""') + '"'
        : s;
    };
    const lines = [
      headers.join(','),
      ...rows.map(r => headers.map(h => escape(r[h])).join(',')),
    ];
    const BOM = '\uFEFF';
    const blob = new Blob([BOM + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    _download(blob, filename);
  }

  /**
   * Download a value as a JSON file.
   * @param {*}      data     Anything JSON-serialisable
   * @param {string} filename Output filename
   */
  function json(data, filename = 'export.json') {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    _download(blob, filename);
  }

  function _download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a   = document.createElement('a');
    a.href     = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }

  return { csv, json };
})();

/* ══════════════════════════════════════════════════════════════════════════
   FORM DRAFT — session-storage autosave for long forms
   ══════════════════════════════════════════════════════════════════════════ */
const FormDraft = (() => {
  const PREFIX = 'tfsp_draft_';

  /** Serialise all named/id'd inputs in formEl and save to sessionStorage. */
  function save(key, formEl) {
    if (!formEl) return;
    const data = {};
    formEl.querySelectorAll('[name],[id]').forEach(el => {
      const k = el.name || el.id;
      if (!k || el.tagName === 'BUTTON') return;
      data[k] = el.type === 'checkbox' ? el.checked : el.value;
    });
    sessionStorage.setItem(PREFIX + key, JSON.stringify(data));
  }

  /** Restore previously saved draft into form inputs. */
  function restore(key, formEl) {
    if (!formEl) return false;
    const raw = sessionStorage.getItem(PREFIX + key);
    if (!raw) return false;
    try {
      const data = JSON.parse(raw);
      Object.entries(data).forEach(([k, v]) => {
        const el = formEl.querySelector(`[name="${k}"],[id="${k}"]`);
        if (!el) return;
        if (el.type === 'checkbox') el.checked = v;
        else el.value = v;
      });
      return true;
    } catch { return false; }
  }

  /** Remove a single draft. */
  function clear(key) {
    sessionStorage.removeItem(PREFIX + key);
  }

  /** Remove all drafts. */
  function clearAll() {
    Object.keys(sessionStorage)
      .filter(k => k.startsWith(PREFIX))
      .forEach(k => sessionStorage.removeItem(k));
  }

  return { save, restore, clear, clearAll };
})();

/* ══════════════════════════════════════════════════════════════════════════
   DEBOUNCE — delay repeated calls (e.g. search inputs)
   ══════════════════════════════════════════════════════════════════════════ */
function debounce(fn, delay = 300) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   STORAGE INFO — localStorage usage estimator
   ══════════════════════════════════════════════════════════════════════════ */
const StorageInfo = (() => {
  /** Estimated bytes used (string length × 2 for UTF-16). */
  function usedBytes() {
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      total += (k.length + (localStorage.getItem(k) || '').length) * 2;
    }
    return total;
  }

  function usedKB() { return Math.round(usedBytes() / 1024 * 10) / 10; }
  function usedMB() { return Math.round(usedBytes() / 1048576 * 100) / 100; }

  /** Rough percentage of the typical 5 MB quota. */
  function capacityPct() { return Math.min(100, Math.round(usedBytes() / 5242880 * 1000) / 10); }

  return { usedKB, usedMB, capacityPct };
})();

/* ── Sequence codes ───────────────────────────────────────────────────────
   Several modules generate their own record codes with
   `parseInt(code.replace(PREFIX, ''))`. That reads the *year* as the sequence
   whenever codes are formatted PREFIX-YYYY-NNN, so INC-2025-001 produced a
   next code of INC-2026. This reads the last numeric group instead and keeps
   whatever format the existing records already use. */
const CodeSeq = (() => {
  /** @param {Array} records @param {string} field @param {string} prefix */
  function next(records, field, prefix) {
    const codes = (records || []).map(r => String(r && r[field] || '')).filter(Boolean);
    const year  = new Date().getFullYear();
    // Year-scoped when existing codes carry a 4-digit year segment.
    const yearly = codes.some(c => /^[A-Za-z]+-\d{4}-\d+$/.test(c));
    const pool   = yearly ? codes.filter(c => c.includes('-' + year + '-')) : codes;
    const nums   = pool
      .map(c => { const m = c.match(/(\d+)(?!.*\d)/); return m ? parseInt(m[1], 10) : NaN; })
      .filter(n => !isNaN(n));
    const seq = (nums.length ? Math.max(...nums) : 0) + 1;
    return yearly
      ? `${prefix}-${year}-${String(seq).padStart(3, '0')}`
      : `${prefix}-${String(seq).padStart(3, '0')}`;
  }
  return { next };
})();
