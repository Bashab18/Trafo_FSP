/**
 * search.js — Global search (Ctrl+K)
 * Features: grouped results · recent searches · quick links · keyboard nav · scoring
 */

const GlobalSearch = globalThis.GlobalSearch = (() => {
  let open  = false;
  let _debounceTimer = null;
  const RECENT_KEY  = 'tfsp_recent_searches';
  const RECENT_MAX  = 6;

  /* ── Recent searches ──────────────────────────────────────────────────── */
  function getRecent() {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; }
  }
  function addRecent(query) {
    if (!query || query.length < 2) return;
    let r = getRecent().filter(q => q !== query);
    r.unshift(query);
    r = r.slice(0, RECENT_MAX);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(r)); } catch {}
  }
  function clearRecent() {
    try { localStorage.removeItem(RECENT_KEY); } catch {}
    renderResults('');
  }

  /* ── Init ─────────────────────────────────────────────────────────────── */
  function init() {
    const overlay = document.createElement('div');
    overlay.id        = 'search-overlay';
    overlay.className = 'search-overlay hidden';
    overlay.innerHTML = `
      <div class="search-box">
        <div class="search-input-wrap">
          <svg class="csp-style-757905a349" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input type="text" id="search-input" placeholder="Search projects, transformers, work orders…" autocomplete="off" spellcheck="false" />
          <kbd class="search-esc">Esc</kbd>
        </div>
        <div id="search-results" class="search-results"></div>
        <div class="search-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
          <span><kbd>↵</kbd> Open</span>
          <span><kbd>Esc</kbd> Close</span>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });

    const resultsEl = document.getElementById('search-results');
    resultsEl.addEventListener('click', e => {
      const item = e.target.closest('.search-result-item, .search-quick-item');
      if (item && resultsEl.contains(item)) _activate(item);
    });
    resultsEl.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      const item = e.target.closest('.search-result-item, .search-quick-item');
      if (item && resultsEl.contains(item)) _activate(item);
    });

    const inp = document.getElementById('search-input');
    inp.addEventListener('input', e => {
      clearTimeout(_debounceTimer);
      _debounceTimer = setTimeout(() => renderResults(e.target.value), 120);
    });
    inp.addEventListener('keydown', handleKey);

    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); toggle(); }
      if (e.key === 'Escape' && open) close();
    });
  }

  /* ── Open / Close ────────────────────────────────────────────────────── */
  function toggle()     { open ? close() : openSearch(); }
  function openSearch() {
    document.getElementById('search-overlay').classList.remove('hidden');
    setTimeout(() => { document.getElementById('search-input')?.focus(); }, 40);
    open = true;
    renderResults('');
  }
  function close() {
    document.getElementById('search-overlay').classList.add('hidden');
    const inp = document.getElementById('search-input');
    if (inp) inp.value = '';
    open = false;
  }

  /* ── Score a result (higher = better match) ──────────────────────────── */
  function score(text, query) {
    if (!query) return 0;
    const t = text.toLowerCase(), q = query.toLowerCase();
    if (t === q)           return 100;
    if (t.startsWith(q))   return 80;
    if (t.includes(q))     return 60;
    return 0;
  }

  /* ── Highlight query in text ─────────────────────────────────────────── */
  function hl(text, query) {
    if (!query || !text) return esc(text || '');
    text = String(text);
    const i = text.toLowerCase().indexOf(query.toLowerCase());
    if (i === -1) return esc(text);
    return `${esc(text.slice(0, i))}<mark class="search-hl">${esc(text.slice(i, i + query.length))}</mark>${esc(text.slice(i + query.length))}`;
  }

  /* ── Build result set ────────────────────────────────────────────────── */
  function buildResults(q) {
    const results = [];
    const qq = q.toLowerCase().trim();
    const addIf = (cond, item) => { if (cond) results.push(item); };

    /* Projects */
    Projects.all().forEach(p => {
      const s = score(p.title, qq) || score(p.projectCode, qq) || (qq && [p.clientName||'',p.location||''].some(f=>f.toLowerCase().includes(qq)) ? 40 : 0);
      if (!qq || s > 0) results.push({
        group: 'Projects', icon: '🏗️', label: p.title,
        sub: `${p.projectCode} · ${p.clientName||'—'} · ${p.location||'—'}`,
        href: `/projects/${p.id}`, score: s,
      });
    });

    /* Transformers */
    Transformers.all().forEach(t => {
      const s = score(t.tagNumber, qq) || score(t.serialNumber||'', qq) ||
        (qq && [t.manufacturer||'',String(t.mvaRating||'')].some(f=>f.toLowerCase().includes(qq)) ? 40 : 0);
      if (!qq || s > 0) {
        const p = Projects.find(t.projectId);
        results.push({
          group: 'Transformers', icon: '⚡', label: t.tagNumber,
          sub: `${t.serialNumber||'—'} · ${t.manufacturer||'—'} · ${p?.title||'—'}`,
          href: `/transformers/${t.id}`, score: s,
        });
      }
    });

    /* Work Orders */
    WorkOrders.all().forEach(w => {
      const s = score(w.workOrderCode, qq) ||
        (qq && [w.type||'',w.description||'',w.status||''].some(f=>f.toLowerCase().includes(qq)) ? 40 : 0);
      if (!qq || s > 0) results.push({
        group: 'Work Orders', icon: '📋', label: w.workOrderCode,
        sub: `${(w.type||'').replace(/_/g,' ')} · ${w.status} · ${w.dueDate ? Fmt.date(w.dueDate) : '—'}`,
        href: `/workorders/${w.id}`, score: s,
      });
    });

    /* Commissioning Steps — only when searching */
    if (qq) CommissioningSteps.all().forEach(s => {
      if ([s.title||'',s.stepCode||'',s.description||''].some(f=>f.toLowerCase().includes(qq))) {
        const wo = WorkOrders.find(s.workOrderId);
        results.push({
          group: 'Steps', icon: '🔧', label: s.title,
          sub: `${s.stepCode} · ${wo?.workOrderCode||'—'} · ${s.status}`,
          href: `/workorders/${s.workOrderId}`, score: 40,
        });
      }
    });

    /* Defects */
    if (qq && Auth.canDo('manageDefects')) DB.all('defects').forEach(d => {
      if ([d.title||'',d.description||'',d.defectCode||''].some(f=>f.toLowerCase().includes(qq)))
        results.push({ group: 'Defects', icon: '⚠️', label: d.title||d.defectCode||'Defect',
          sub: `${d.severity||'—'} · ${d.status||'—'}`, href: `/defects`, score: 40 });
    });

    /* Incidents */
    if (qq && Auth.canDo('accessSafety')) DB.all('incidents').forEach(i => {
      if ([i.title||'',i.description||'',i.incidentNo||''].some(f=>f.toLowerCase().includes(qq)))
        results.push({ group: 'Incidents', icon: '🚨', label: i.title||i.incidentNo||'Incident',
          sub: `${i.severity||'—'} · ${i.status||'—'}`, href: `/incidents`, score: 40 });
    });

    /* Permits to Work */
    if (qq && Auth.canDo('accessPTW')) PermitsToWork.all().forEach(p => {
      if ([p.ptwNumber||'',p.status||'',p.workType||''].some(f=>f.toLowerCase().includes(qq)))
        results.push({ group: 'PTW', icon: '🦺', label: p.ptwNumber||'PTW',
          sub: `${p.status} · ${p.workType||'—'}`, href: `/ptw/${p.workOrderId}`, score: 40 });
    });

    /* DGA Readings */
    if (qq) DGAReadings.all().forEach(r => {
      const t = Transformers.find(r.transformerId);
      if (t && [t.tagNumber||'', r.sampledAt||''].some(f=>String(f).toLowerCase().includes(qq)))
        results.push({ group: 'DGA', icon: '🔬', label: `DGA – ${t.tagNumber}`,
          sub: `${Fmt.date(r.sampledAt)} · TDCG ${r.tdcg ?? '—'} ppm`, href: `/dga/${r.transformerId}`, score: 40 });
    });

    /* Documents */
    if (qq) DB.all('documents').forEach(d => {
      const tags = Array.isArray(d.tags) ? d.tags.join(' ') : String(d.tags||'');
      if ([d.title||'',d.docCode||'',tags].some(f=>String(f).toLowerCase().includes(qq)))
        results.push({ group: 'Documents', icon: '📄', label: d.title||d.docCode||'Document',
          sub: `${d.category||'—'} · ${d.status||'—'}`, href: `/documents`, score: 40 });
    });

    /* Contacts */
    if (qq) DB.all('contacts').forEach(c => {
      if ([c.name||'',c.email||'',c.company||'',c.phone||''].some(f=>f.toLowerCase().includes(qq)))
        results.push({ group: 'Contacts', icon: '📇', label: c.name||'Contact',
          sub: `${c.company||'—'} · ${c.email||'—'}`, href: `/contacts`, score: 40 });
    });

    /* Users */
    if (qq && Auth.canDo('manageUsers')) Users.all().forEach(u => {
      if ([u.fullName||'',u.email||'',u.role||''].some(f=>f.toLowerCase().includes(qq)))
        results.push({ group: 'Users', icon: '👤', label: u.fullName,
          sub: `${u.email} · ${roleLabel(u.role)}`, href: `/users`, score: 40 });
    });

    /* Sort within each group: by score descending, then alpha */
    results.sort((a, b) => (b.score - a.score) || String(a.label || '').localeCompare(String(b.label || '')));
    return results;
  }

  /* ── Render ──────────────────────────────────────────────────────────── */
  function renderResults(query) {
    const q   = (query || '').trim();
    const el  = document.getElementById('search-results');
    if (!el) return;

    /* Empty query: show recent searches + quick links */
    if (!q) {
      const recent = getRecent();
      let html = '';

      if (recent.length > 0) {
        html += `<div class="search-section-header">
          <span>Recent</span>
          <button class="search-clear-recent" data-csp-onclick="${sealDelegatedAction`GlobalSearch.clearRecent()`}">Clear</button>
        </div>`;
        html += recent.map(r => `
          <div class="search-result-item search-recent-item" data-href="" data-recent="${esc(r)}" tabindex="0">
            <span class="search-result-icon csp-style-4c4d78553a">🕐</span>
            <div class="search-result-body">
              <div class="search-result-label">${esc(r)}</div>
            </div>
          </div>`).join('');
      }

      html += `<div class="search-section-header" data-csp-style="margin-top:${recent.length?'.5rem':'0'}">Quick Links</div>`;
      const quickLinks = [
        { icon:'📊', label:'Dashboard',    href:'/dashboard' },
        { icon:'🏗️', label:'Projects',     href:'/projects' },
        { icon:'⚡', label:'Transformers', href:'/transformers' },
        { icon:'📋', label:'Work Orders',  href:'/workorders' },
        { icon:'🔬', label:'DGA',          href:'/dga' },
        { icon:'🦺', label:'PTW',          href:'/ptw',     perm:'accessPTW' },
        { icon:'⚠️', label:'Defects',      href:'/defects', perm:'manageDefects' },
        { icon:'📄', label:'Reports',      href:'/reports' },
      ];
      html += `<div class="search-quick-grid">` +
        quickLinks.filter(l => !l.perm || Auth.canDo(l.perm)).map(l => `
          <div class="search-quick-item" data-href="${esc(l.href)}" tabindex="0">
            <span>${l.icon}</span><span>${l.label}</span>
          </div>`).join('') +
        `</div>`;

      el.innerHTML = html;
      return;
    }

    const allResults = buildResults(q);
    if (allResults.length === 0) {
      el.innerHTML = `<div class="search-empty">No results for <strong>"${esc(q)}"</strong></div>`;
      return;
    }

    /* Group by type and cap total at 24 */
    const grouped = {};
    allResults.slice(0, 24).forEach(r => {
      if (!grouped[r.group]) grouped[r.group] = [];
      grouped[r.group].push(r);
    });

    let html = '';
    let idx  = 0;
    Object.entries(grouped).forEach(([group, items]) => {
      html += `<div class="search-section-header">${group} <span class="search-section-count">${items.length}</span></div>`;
      items.slice(0, 5).forEach(r => {
        html += `
        <div class="search-result-item" data-href="${esc(r.href)}" data-q="${esc(q)}" tabindex="0"
             data-idx="${idx++}"
        >
          <span class="search-result-icon">${r.icon}</span>
          <div class="search-result-body">
            <div class="search-result-label">${hl(r.label, q)}</div>
            <div class="search-result-sub">${esc(r.sub)}</div>
          </div>
          <span class="search-result-type">${group}</span>
        </div>`;
      });
    });

    el.innerHTML = html;
  }

  function _triggerSearch(q) {
    clearTimeout(_debounceTimer);
    renderResults(q);
  }

  function _activate(item) {
    if (item.hasAttribute('data-recent')) {
      const r = item.getAttribute('data-recent');
      const inp = document.getElementById('search-input');
      if (inp) inp.value = r;
      _triggerSearch(r);
      return;
    }
    if (item.dataset.href) navigate(item.dataset.href, item.dataset.q);
  }

  /* ── Navigate ────────────────────────────────────────────────────────── */
  function navigate(href, query) {
    if (query) addRecent(query);
    close();
    Router.navigate(href);
  }

  /* ── Keyboard navigation ─────────────────────────────────────────────── */
  function handleKey(e) {
    const items   = document.querySelectorAll('.search-result-item');
    const active  = document.querySelector('.search-result-item.active');
    let   idx     = active ? Array.from(items).indexOf(active) : -1;
    if (e.key === 'ArrowDown')  { e.preventDefault(); idx = Math.min(idx + 1, items.length - 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(idx - 1, 0); }
    else if (e.key === 'Enter' && active) {
      _activate(active);
      return;
    } else { return; }
    items.forEach(el => el.classList.remove('active'));
    if (items[idx]) { items[idx].classList.add('active'); items[idx].scrollIntoView({ block: 'nearest' }); }
  }

  return { init, toggle, openSearch, close, navigate, clearRecent, _triggerSearch };
})();
