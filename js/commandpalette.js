/**
 * commandpalette.js — Ctrl+Shift+P fast navigator / action runner.
 * Loaded after utils.js and after all view modules so it can scan the
 * Router registry for navigable destinations.
 */

const CommandPalette = globalThis.CommandPalette = (() => {
  let open = false;
  let cursor = 0;
  let lastList = [];

  /* ── Built-in command registry ─────────────────────────────────────── */
  // External views can call CommandPalette.register(...) to add actions.
  const customCommands = [];
  function register(cmd) {
    // cmd: { id, label, group?, hint?, run, roles? }
    if (cmd && cmd.label && typeof cmd.run === 'function') customCommands.push(cmd);
  }

  /* ── Built-in actions ──────────────────────────────────────────────── */
  function builtins() {
    const out = [
      { id: 'toggle-dark',    group: 'View',      label: 'Toggle dark mode',                hint: 'D',    run: () => DarkMode.toggle() },
      { id: 'open-search',    group: 'View',      label: 'Open global search',              hint: '⌘K',   run: () => GlobalSearch.openSearch() },
      { id: 'goto-dashboard', group: 'Navigate',  label: 'Go to Dashboard',                 hint: 'G D',  run: () => Router.navigate('/dashboard') },
      { id: 'goto-projects',  group: 'Navigate',  label: 'Go to Projects',                  hint: 'G P',  run: () => Router.navigate('/projects') },
      { id: 'goto-tx',        group: 'Navigate',  label: 'Go to Transformers',              hint: 'G T',  run: () => Router.navigate('/transformers') },
      { id: 'goto-wo',        group: 'Navigate',  label: 'Go to Work Orders',               hint: 'G W',  run: () => Router.navigate('/workorders') },
      { id: 'goto-defects',   group: 'Navigate',  label: 'Go to Defects',                   hint: '',     run: () => Router.navigate('/defects') },
      { id: 'goto-reports',   group: 'Navigate',  label: 'Go to Reports',                   hint: 'G R',  run: () => Router.navigate('/reports') },
      { id: 'goto-sync',      group: 'Navigate',  label: 'Go to Sync Queue',                hint: '',     run: () => Router.navigate('/sync') },
      { id: 'goto-settings',  group: 'Navigate',  label: 'Go to Settings',                  hint: 'G S',  run: () => Router.navigate('/settings') },
      { id: 'print-page',     group: 'Actions',   label: 'Print current page',              hint: '⌘P',   run: () => Print.current(document.title) },
      { id: 'export-json',    group: 'Actions',   label: 'Export all local data as JSON',   hint: '',     run: exportAll },
      { id: 'clear-drafts',   group: 'Actions',   label: 'Clear all form drafts',           hint: '',     run: clearDrafts },
      { id: 'show-shortcuts', group: 'Help',      label: 'Show keyboard shortcuts',         hint: '?',    run: showShortcuts },
      { id: 'sign-out',       group: 'Account',   label: 'Sign out',                        hint: '',     run: signOut },
    ];
    return out;
  }

  /* ── Mount overlay ─────────────────────────────────────────────────── */
  function init() {
    if (document.getElementById('cmdp-overlay')) return;
    const overlay = document.createElement('div');
    overlay.id = 'cmdp-overlay';
    overlay.className = 'cmdp-overlay hidden';
    overlay.innerHTML = `
      <div class="cmdp-box" role="dialog" aria-label="Command palette">
        <div class="cmdp-input-wrap">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>
          </svg>
          <input id="cmdp-input" type="text" autocomplete="off" spellcheck="false"
            placeholder="Type a command or page…" />
          <kbd>Esc</kbd>
        </div>
        <div id="cmdp-list" class="cmdp-list"></div>
        <div class="cmdp-footer">
          <span>↑↓ Navigate</span><span>↵ Run</span><span>Esc Close</span>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    document.getElementById('cmdp-input').addEventListener('input', render);
    document.getElementById('cmdp-input').addEventListener('keydown', onKey);

    // Global hotkeys (Ctrl+Shift+P, and chord "g <key>")
    KeyShortcut.bind('ctrl+shift+p', () => toggle(), 'Open command palette');
    KeyShortcut.bind('shift+?',      () => showShortcuts(), 'Show keyboard shortcuts');

    // "G then X" chord shortcuts
    let chord = null;
    document.addEventListener('keydown', e => {
      if (/^(input|textarea|select)$/i.test(e.target.tagName) || e.target.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (chord === 'g') {
        chord = null;
        const map = {
          d: '/dashboard', p: '/projects', t: '/transformers',
          w: '/workorders', r: '/reports', s: '/settings',
        };
        if (map[k]) { e.preventDefault(); Router.navigate(map[k]); }
        return;
      }
      if (k === 'g') { chord = 'g'; setTimeout(() => chord = null, 1200); }
    });
  }

  /* ── Open / close ──────────────────────────────────────────────────── */
  function toggle() { open ? close() : openPalette(); }
  function openPalette() {
    init();
    document.getElementById('cmdp-overlay').classList.remove('hidden');
    const inp = document.getElementById('cmdp-input');
    inp.value = '';
    setTimeout(() => inp.focus(), 30);
    open = true;
    cursor = 0;
    render();
  }
  function close() {
    const ov = document.getElementById('cmdp-overlay');
    if (ov) ov.classList.add('hidden');
    open = false;
  }

  /* ── Render filtered list ──────────────────────────────────────────── */
  function commands() {
    const all = [...builtins(), ...customCommands];
    // Filter by role where defined
    return all.filter(c => !c.roles || (typeof Auth !== 'undefined' && Auth.can && Auth.can(c.roles)));
  }
  function render() {
    const q = (document.getElementById('cmdp-input').value || '').toLowerCase().trim();
    const list = commands().filter(c => {
      if (!q) return true;
      return (c.label + ' ' + (c.group || '') + ' ' + (c.hint || '')).toLowerCase().includes(q);
    });
    lastList = list;
    if (cursor >= list.length) cursor = Math.max(0, list.length - 1);

    const container = document.getElementById('cmdp-list');
    if (!list.length) {
      container.innerHTML = `<div class="cmdp-empty">No matches.</div>`;
      return;
    }
    // Group items
    const groups = {};
    list.forEach((c, i) => { (groups[c.group || 'Other'] ||= []).push({ c, i }); });
    container.innerHTML = Object.entries(groups).map(([g, items]) => `
      <div class="cmdp-group">${g}</div>
      ${items.map(({ c, i }) => `
        <div class="cmdp-item ${i === cursor ? 'cmdp-active' : ''}" data-i="${i}"
             data-csp-onmousemove="${sealDelegatedAction`CommandPalette._setCursor(${i})`}"
             data-csp-onclick="${sealDelegatedAction`CommandPalette._runIdx(${i})`}">
          <span class="cmdp-label">${c.label}</span>
          ${c.hint ? `<kbd class="cmdp-hint">${c.hint}</kbd>` : ''}
        </div>`).join('')}
    `).join('');
  }
  function _setCursor(i) {
    cursor = i;
    document.querySelectorAll('#cmdp-list .cmdp-item').forEach(el => {
      el.classList.toggle('cmdp-active', Number(el.dataset.i) === cursor);
    });
  }
  function _runIdx(i) {
    const cmd = lastList[i];
    if (!cmd) return;
    close();
    setTimeout(() => { try { cmd.run(); } catch (e) { toast(e.message || 'Action failed', 'danger'); } }, 30);
  }
  function onKey(e) {
    if (e.key === 'Escape') { close(); return; }
    if (e.key === 'ArrowDown') { cursor = Math.min(lastList.length - 1, cursor + 1); render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { cursor = Math.max(0, cursor - 1); render(); e.preventDefault(); }
    else if (e.key === 'Enter') { _runIdx(cursor); e.preventDefault(); }
  }

  /* ── Built-in action implementations ───────────────────────────────── */
  function exportAll() {
    try {
      const tables = ['projects','transformers','workOrders','defects','oilLog','users','auditTrail','notifications','documents'];
      const dump = {};
      tables.forEach(t => { try { dump[t] = DB.all(t); } catch {} });
      ExportUtils.json(dump, `tfsp_export_${new Date().toISOString().slice(0,10)}.json`);
      toast('Export started', 'success');
    } catch (e) { toast('Export failed: ' + e.message, 'danger'); }
  }
  function clearDrafts() {
    FormDraft.clearAll();
    toast('All form drafts cleared', 'success');
  }
  async function signOut() {
    if (typeof Auth !== 'undefined' && Auth.logout) await Auth.logout();
    location.reload();
  }
  function showShortcuts() {
    const rows = [
      ['Ctrl + K',         'Open global search'],
      ['Ctrl + Shift + P', 'Open command palette'],
      ['G then D',         'Go to Dashboard'],
      ['G then P',         'Go to Projects'],
      ['G then T',         'Go to Transformers'],
      ['G then W',         'Go to Work Orders'],
      ['G then R',         'Go to Reports'],
      ['G then S',         'Go to Settings'],
      ['Shift + ?',        'Show this help'],
    ];
    const body = `
      <div class="shortcut-list">
        ${rows.map(([k, d]) => `<div class="shortcut-row"><kbd>${k}</kbd><span>${d}</span></div>`).join('')}
      </div>
      <p class="text-sm text-gray-500 mt-2">Shortcuts are disabled while typing in a form field.</p>`;
    Modal.open('Keyboard shortcuts', body);
  }

  return { init, toggle, openPalette, close, register, _setCursor, _runIdx };
})();
