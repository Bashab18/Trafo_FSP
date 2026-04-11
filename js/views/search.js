/**
 * search.js — Global search across all entities (Ctrl+K to open)
 */

const GlobalSearch = (() => {
  let open = false;

  function init() {
    // Create overlay DOM
    const overlay = document.createElement('div');
    overlay.id = 'search-overlay';
    overlay.className = 'search-overlay hidden';
    overlay.innerHTML = `
      <div class="search-box">
        <div class="search-input-wrap">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--gray-400);flex-shrink:0">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input type="text" id="search-input" placeholder="Search projects, transformers, work orders…" autocomplete="off" />
          <kbd class="search-esc">Esc</kbd>
        </div>
        <div id="search-results" class="search-results"></div>
        <div class="search-footer">
          <span>↑↓ Navigate</span><span>↵ Open</span><span>Esc Close</span>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    document.getElementById('search-input').addEventListener('input', e => search(e.target.value));
    document.getElementById('search-input').addEventListener('keydown', handleKey);

    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); toggle(); }
      if (e.key === 'Escape' && open) close();
    });
  }

  function toggle() { open ? close() : openSearch(); }

  function openSearch() {
    document.getElementById('search-overlay').classList.remove('hidden');
    setTimeout(() => document.getElementById('search-input')?.focus(), 50);
    open = true;
    search('');
  }

  function close() {
    document.getElementById('search-overlay').classList.add('hidden');
    open = false;
  }

  function search(query) {
    const q = query.toLowerCase().trim();
    const results = [];

    Projects.all().forEach(p => {
      const match = !q || [p.title, p.projectCode, p.clientName, p.location || ''].some(f => f.toLowerCase().includes(q));
      if (match) results.push({ icon: '🏗️', label: p.title, sub: `Project · ${p.projectCode} · ${p.clientName}`, href: `/projects/${p.id}`, type: 'Project' });
    });
    Transformers.all().forEach(t => {
      const match = !q || [t.tagNumber, t.serialNumber, t.manufacturer || '', t.rating || ''].some(f => String(f).toLowerCase().includes(q));
      if (match) {
        const p = Projects.find(t.projectId);
        results.push({ icon: '⚡', label: t.tagNumber, sub: `Transformer · ${t.serialNumber} · ${p?.title??''}`, href: `/transformers/${t.id}`, type: 'Transformer' });
      }
    });
    WorkOrders.all().forEach(w => {
      const match = !q || [w.workOrderCode, w.type, w.description || ''].some(f => f.toLowerCase().includes(q));
      if (match) results.push({ icon: '📋', label: w.workOrderCode, sub: `Work Order · ${w.type.replace(/_/g,' ')} · ${w.status}`, href: `/workorders/${w.id}`, type: 'Work Order' });
    });
    CommissioningSteps.all().forEach(s => {
      if (q && [s.title, s.stepCode, s.description || ''].some(f => f.toLowerCase().includes(q))) {
        const wo = WorkOrders.find(s.workOrderId);
        results.push({ icon: '🔧', label: s.title, sub: `Step · ${s.stepCode} · ${wo?.workOrderCode??''}`, href: `/workorders/${s.workOrderId}/steps/${s.id}`, type: 'Step' });
      }
    });
    Users.all().forEach(u => {
      if (q && [u.fullName, u.email, u.role || ''].some(f => f.toLowerCase().includes(q))) {
        results.push({ icon: '👤', label: u.fullName, sub: `User · ${u.email} · ${roleLabel(u.role)}`, href: `/users`, type: 'User' });
      }
    });
    // Permits to Work
    if (q) PermitsToWork.all().forEach(p => {
      if ([p.ptwNumber || '', p.status, p.workType || ''].some(f => f.toLowerCase().includes(q))) {
        results.push({ icon: '🦺', label: p.ptwNumber || 'PTW', sub: `Permit · ${p.status} · ${p.workType||''}`, href: `/ptw/${p.workOrderId}`, type: 'PTW' });
      }
    });
    // Incidents
    if (q) DB.all('incidents').forEach(i => {
      if ([i.title || '', i.description || '', i.incidentNumber || ''].some(f => f.toLowerCase().includes(q))) {
        results.push({ icon: '🚨', label: i.title || i.incidentNumber || 'Incident', sub: `Incident · ${i.severity || ''} · ${i.status || ''}`, href: `/incidents`, type: 'Incident' });
      }
    });
    // DGA Readings
    if (q) DGAReadings.all().forEach(r => {
      const t = Transformers.find(r.transformerId);
      if (t && [t.tagNumber, r.sampleDate || ''].some(f => f.toLowerCase().includes(q))) {
        results.push({ icon: '🔬', label: `DGA – ${t.tagNumber}`, sub: `DGA · ${Fmt.date(r.sampleDate)} · TDCG ${r.tdcg ?? '—'} ppm`, href: `/dga/${r.transformerId}`, type: 'DGA' });
      }
    });
    // Defects
    if (q) DB.all('defects').forEach(d => {
      if ([d.title || '', d.description || '', d.defectCode || ''].some(f => f.toLowerCase().includes(q))) {
        results.push({ icon: '⚠️', label: d.title || d.defectCode || 'Defect', sub: `Defect · ${d.severity || ''} · ${d.status || ''}`, href: `/defects`, type: 'Defect' });
      }
    });
    // Contacts
    if (q) DB.all('contacts').forEach(c => {
      if ([c.name || '', c.email || '', c.company || '', c.phone || ''].some(f => f.toLowerCase().includes(q))) {
        results.push({ icon: '📇', label: c.name || 'Contact', sub: `Contact · ${c.company || ''} · ${c.email || ''}`, href: `/contacts`, type: 'Contact' });
      }
    });
    // Documents
    if (q) DB.all('documents').forEach(d => {
      if ([d.title || '', d.documentNumber || '', d.tags || ''].some(f => f.toLowerCase().includes(q))) {
        results.push({ icon: '📄', label: d.title || d.documentNumber || 'Document', sub: `Document · ${d.category || ''} · ${d.status || ''}`, href: `/documents`, type: 'Document' });
      }
    });

    const limited = results.slice(0, 12);
    const container = document.getElementById('search-results');
    if (!container) return;

    if (limited.length === 0) {
      container.innerHTML = `<div class="search-empty">${q ? `No results for "${q}"` : 'Start typing to search…'}</div>`;
      return;
    }

    container.innerHTML = limited.map((r, i) => `
      <div class="search-result-item" data-href="${r.href}" tabindex="0" onclick="GlobalSearch.navigate('${r.href}')">
        <span class="search-result-icon">${r.icon}</span>
        <div class="search-result-body">
          <div class="search-result-label">${highlight(r.label, q)}</div>
          <div class="search-result-sub">${r.sub}</div>
        </div>
        <span class="search-result-type">${r.type}</span>
      </div>`).join('');
  }

  function highlight(text, query) {
    if (!query) return text;
    const idx = text.toLowerCase().indexOf(query.toLowerCase());
    if (idx === -1) return text;
    return text.slice(0, idx) + `<mark style="background:#fef08a;border-radius:2px">${text.slice(idx, idx + query.length)}</mark>` + text.slice(idx + query.length);
  }

  function navigate(href) {
    close();
    Router.navigate(href);
  }

  function handleKey(e) {
    const items = document.querySelectorAll('.search-result-item');
    const active = document.querySelector('.search-result-item.active');
    let idx = active ? Array.from(items).indexOf(active) : -1;
    if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(idx + 1, items.length - 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(idx - 1, 0); }
    else if (e.key === 'Enter' && active) { navigate(active.dataset.href); return; }
    else return;
    items.forEach(el => el.classList.remove('active'));
    if (items[idx]) { items[idx].classList.add('active'); items[idx].scrollIntoView({ block: 'nearest' }); }
  }

  return { init, toggle, openSearch, close, navigate, search };
})();
