/**
 * views/toolboxtalk.js — Toolbox Talk / Safety Briefing Records
 *
 * Record daily safety briefings per project with topic categories,
 * key points, action items, and a full attendee log.
 *
 * Table: toolboxTalks
 * Fields: id, tbtCode, projectId, workOrderId, talkDate, conductedById,
 *         topic, topicCategory, duration, location, keyPoints, actionItems,
 *         attendees (JSON array of {name, organisation, signature}),
 *         attachmentRef, createdAt, updatedAt
 */

const ViewToolboxTalk = (() => {

  const CATEGORY_ICONS = {
    ELECTRICAL_SAFETY:    '⚡',
    FIRE_SAFETY:          '🔥',
    WORKING_AT_HEIGHTS:   '🧗',
    MANUAL_HANDLING:      '💪',
    PPE_USAGE:            '🦺',
    HEAT_STRESS:          '🌡',
    LOCKOUT_TAGOUT:       '🔒',
    CHEMICAL_HANDLING:    '⚗️',
    HOUSEKEEPING:         '🧹',
    EMERGENCY_PROCEDURES: '🚨',
    NEAR_MISS_REPORTING:  '⚠️',
    TRANSFORMER_SAFETY:   '🔌',
    OTHER:                '📋',
  };

  const CATEGORIES = Object.keys(CATEGORY_ICONS);

  const TOPIC_SUGGESTIONS = [
    'Pre-work electrical hazard briefing',
    'Safe isolation and LOTO procedure',
    'PPE inspection and correct usage',
    'Emergency evacuation procedure',
    'Heat stress prevention and hydration',
    'Slip trip and fall prevention',
    'Manual handling and lifting techniques',
    'Fire prevention near transformer oil',
  ];

  /* ── Module-level attendee buffer (used during modal editing) ─────────── */
  let _tempAttendees = [];

  /* ── Helpers ──────────────────────────────────────────────────────────── */

  function nowIso() { return new Date().toISOString(); }

  function todayStr() { return new Date().toISOString().slice(0, 10); }

  function weekStart() {
    const d = new Date();
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    return new Date(d.setDate(diff)).toISOString().slice(0, 10);
  }

  function fmtDate(str) {
    if (!str) return '—';
    return new Date(str).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  function fmtDT(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  }

  function userName(userId) {
    if (!userId) return '—';
    const u = DB.find('users', userId);
    return u ? u.fullName : '—';
  }

  const toLines = v => Array.isArray(v) ? v.map(String) : String(v || '').split('\n');

  const normAttendees = arr => (Array.isArray(arr) ? arr : []).map(a =>
    typeof a === 'string' ? { name: userName(a), organisation: '', signature: 'SIGNED' } : a);

  function categoryLabel(cat) {
    return (CATEGORY_ICONS[cat] || '') + ' ' + (cat || '').replace(/_/g, ' ');
  }

  function tbtForProject(projectId) {
    return DB.filter('toolboxTalks', t => t.projectId === projectId)
      .sort((a, b) => String(b.talkDate || '').localeCompare(String(a.talkDate || '')));
  }

  function nextTbtCode() {
    const all  = DB.all('toolboxTalks');
    const nums = all
      .map(t => parseInt((t.tbtCode || '').replace('TBT-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'TBT-' + String(next).padStart(3, '0');
  }

  function activeUsers() {
    return DB.all('users').filter(u => u.isActive !== false);
  }

  function escHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ── Category badge ───────────────────────────────────────────────────── */

  function categoryBadge(cat) {
    const labelMap = {
      ELECTRICAL_SAFETY:    'badge-warning',
      FIRE_SAFETY:          'badge-danger',
      WORKING_AT_HEIGHTS:   'badge-warning',
      LOCKOUT_TAGOUT:       'badge-info',
      TRANSFORMER_SAFETY:   'badge-info',
      EMERGENCY_PROCEDURES: 'badge-danger',
      NEAR_MISS_REPORTING:  'badge-warning',
    };
    const cls = labelMap[cat] || 'badge-outline';
    return `<span class="badge ${cls}">${categoryLabel(cat)}</span>`;
  }

  /* ── TBT table rows ───────────────────────────────────────────────────── */

  function renderTbtRows(list) {
    if (list.length === 0) {
      return `<tr><td colspan="7"><div class="empty-state"><p>No toolbox talks recorded for this project.</p></div></td></tr>`;
    }
    const canDelete = Auth.can(['ADMIN']);
    return list.map(t => {
      const attendeeCount = Array.isArray(t.attendees) ? t.attendees.length : 0;
      return `<tr>
        <td><span class="font-mono" style="font-size:.82rem">${escHtml(t.tbtCode)}</span></td>
        <td style="font-size:.85rem; white-space:nowrap">${fmtDate(t.talkDate)}</td>
        <td style="max-width:240px">
          <span style="font-size:.82rem; margin-right:.35rem">${CATEGORY_ICONS[t.topicCategory] || '📋'}</span>
          <span style="font-weight:500; font-size:.9rem">${escHtml(t.topic)}</span>
        </td>
        <td style="font-size:.85rem">${escHtml(userName(t.conductedById))}</td>
        <td style="font-size:.85rem">${t.duration ? t.duration + ' min' : '—'}</td>
        <td style="text-align:center">
          <span class="badge badge-info">${attendeeCount}</span>
        </td>
        <td>
          <div style="display:flex; gap:.35rem; flex-wrap:wrap">
            <button class="btn btn-sm btn-outline" data-csp-onclick="ViewToolboxTalk.renderDetail('${t.id}')">View</button>
            <button class="btn btn-sm btn-outline" data-csp-onclick="ViewToolboxTalk.printTBT('${t.id}')">🖨</button>
            ${canDelete ? `<button class="btn btn-sm btn-danger" data-csp-onclick="ViewToolboxTalk.deleteTBT('${t.id}')">Delete</button>` : ''}
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  /* ── KPI this-week summary ────────────────────────────────────────────── */

  function renderWeekKPIs(projectId) {
    const ws   = weekStart();
    const list = tbtForProject(projectId);
    const thisWeek = list.filter(t => t.talkDate >= ws);
    const totalAttendees = thisWeek.reduce((acc, t) =>
      acc + (Array.isArray(t.attendees) ? t.attendees.length : 0), 0);

    return `<div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); gap:1rem; margin-bottom:1.5rem">
      <div class="card" style="padding:1rem; text-align:center">
        <div style="font-size:1.75rem; font-weight:700; color:var(--color-primary)">${list.length}</div>
        <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.2rem">Total TBTs</div>
      </div>
      <div class="card" style="padding:1rem; text-align:center">
        <div style="font-size:1.75rem; font-weight:700; color:var(--color-success)">${thisWeek.length}</div>
        <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.2rem">This Week</div>
      </div>
      <div class="card" style="padding:1rem; text-align:center">
        <div style="font-size:1.75rem; font-weight:700; color:var(--color-primary)">
          ${list.reduce((acc, t) => acc + (Array.isArray(t.attendees) ? t.attendees.length : 0), 0)}
        </div>
        <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.2rem">Total Attendees</div>
      </div>
      <div class="card" style="padding:1rem; text-align:center">
        <div style="font-size:1.75rem; font-weight:700; color:var(--color-success)">${totalAttendees}</div>
        <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.2rem">Attendees This Week</div>
      </div>
    </div>`;
  }

  /* ── Project picker ───────────────────────────────────────────────────── */

  function renderPicker() {
    setBreadcrumb([{ label: 'Toolbox Talks' }]);
    const projects = Projects.all();
    const allTBTs  = DB.all('toolboxTalks');
    const ws       = weekStart();

    if (projects.length === 0) {
      renderMain(`
        <div class="page-header">
          <div>
            <div class="page-title">Toolbox Talk Records</div>
            <div class="page-sub">Daily safety briefings — select a project</div>
          </div>
        </div>
        <div class="empty-state"><p>No projects found. Create a project first.</p></div>
      `);
      return;
    }

    const rows = projects.map(p => {
      const tbts     = allTBTs.filter(t => t.projectId === p.id);
      const thisWeek = tbts.filter(t => t.talkDate >= ws);
      const totalAtt = tbts.reduce((acc, t) =>
        acc + (Array.isArray(t.attendees) ? t.attendees.length : 0), 0);
      return `<tr style="cursor:pointer" data-csp-onclick="ViewToolboxTalk.render('${p.id}')">
        <td><span class="font-mono" style="font-size:.82rem">${escHtml(p.projectCode || '—')}</span></td>
        <td style="font-weight:500">${escHtml(p.title)}</td>
        <td style="font-size:.85rem">${escHtml(p.clientName || '—')}</td>
        <td style="text-align:center"><span class="badge badge-outline">${tbts.length}</span></td>
        <td style="text-align:center">
          ${thisWeek.length > 0
            ? `<span class="badge badge-success">${thisWeek.length}</span>`
            : `<span class="badge badge-outline" style="color:var(--color-text-muted)">0</span>`}
        </td>
        <td style="text-align:center"><span class="badge badge-info">${totalAtt}</span></td>
        <td><button class="btn btn-sm btn-primary">View TBTs</button></td>
      </tr>`;
    }).join('');

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Toolbox Talk Records</div>
          <div class="page-sub">Daily safety briefings — select a project to view or add</div>
        </div>
      </div>
      <div class="card" style="padding:0; overflow-x:auto">
        <table class="data-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Project</th>
              <th>Client</th>
              <th style="text-align:center">Total TBTs</th>
              <th style="text-align:center">This Week</th>
              <th style="text-align:center">Total Attendees</th>
              <th></th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `);
  }

  /* ── Project TBT list ─────────────────────────────────────────────────── */

  function renderForProject(projectId) {
    const project = Projects.find(projectId);
    if (!project) { toast('Project not found', 'error'); renderPicker(); return; }

    setBreadcrumb([
      { label: 'Toolbox Talks', href: '#toolboxtalk' },
      { label: project.projectCode || project.title },
    ]);

    const list = tbtForProject(projectId);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Toolbox Talks — ${escHtml(project.projectCode || project.title)}</div>
          <div class="page-sub">${escHtml(project.clientName || '')}${project.substationName ? ' · ' + escHtml(project.substationName) : ''}</div>
        </div>
        <div>
          <button class="btn btn-primary" data-csp-onclick="ViewToolboxTalk.openAddModal('${projectId}')">+ New Toolbox Talk</button>
        </div>
      </div>

      ${renderWeekKPIs(projectId)}

      <div class="card" style="padding:0; overflow-x:auto">
        <table class="data-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Date</th>
              <th>Topic</th>
              <th>Conducted By</th>
              <th>Duration</th>
              <th style="text-align:center">Attendees</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>${renderTbtRows(list)}</tbody>
        </table>
      </div>
    `);
  }

  /* ── Main render (public) ─────────────────────────────────────────────── */

  function render(projectId) {
    if (projectId) { renderForProject(projectId); return; }
    renderPicker();
  }

  /* ── Detail view ──────────────────────────────────────────────────────── */

  function renderDetail(tbtId) {
    const tbt = DB.find('toolboxTalks', tbtId);
    if (!tbt) { toast('Toolbox talk not found', 'error'); return; }

    const project = Projects.find(tbt.projectId);
    const wo      = tbt.workOrderId ? WorkOrders.find(tbt.workOrderId) : null;

    setBreadcrumb([
      { label: 'Toolbox Talks', href: '#toolboxtalk' },
      { label: project ? (project.projectCode || project.title) : '—', href: `#toolboxtalk/${tbt.projectId}` },
      { label: tbt.tbtCode },
    ]);

    const attendees = normAttendees(tbt.attendees);
    const attendeeRows = attendees.length === 0
      ? `<tr><td colspan="3"><div class="empty-state" style="padding:.75rem"><p style="margin:0;font-size:.85rem">No attendees recorded.</p></div></td></tr>`
      : attendees.map((a, i) => `<tr>
          <td style="text-align:center; font-size:.85rem">${i + 1}</td>
          <td style="font-weight:500">${escHtml(a.name || '—')}</td>
          <td style="font-size:.85rem">${escHtml(a.organisation || '—')}</td>
          <td>
            ${a.signature === 'SIGNED'
              ? '<span class="badge badge-success">SIGNED</span>'
              : '<span class="badge badge-outline">ABSENT</span>'}
          </td>
        </tr>`).join('');

    const keyPointLines = toLines(tbt.keyPoints).filter(Boolean);
    const keyPointsHtml = keyPointLines.length
      ? keyPointLines.map(l => `<li>${escHtml(l)}</li>`).join('')
      : '<li style="color:var(--color-text-muted)">None recorded.</li>';

    const actionItemLines = toLines(tbt.actionItems).filter(Boolean);
    const actionItemsHtml = actionItemLines.length
      ? actionItemLines.map(l => `<li>${escHtml(l)}</li>`).join('')
      : '<li style="color:var(--color-text-muted)">No action items.</li>';

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">${escHtml(tbt.tbtCode)} — Toolbox Talk</div>
          <div class="page-sub">${fmtDate(tbt.talkDate)} · ${escHtml(tbt.location || '—')} · Conducted by ${escHtml(userName(tbt.conductedById))}</div>
        </div>
        <div style="display:flex; gap:.5rem">
          <button class="btn btn-outline" data-csp-onclick="ViewToolboxTalk.printTBT('${tbtId}')">🖨 Print Certificate</button>
          <button class="btn btn-outline" data-csp-onclick="ViewToolboxTalk.render('${tbt.projectId}')">← Back</button>
        </div>
      </div>

      <div class="card" style="padding:1.25rem; margin-bottom:1.25rem">
        <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:1rem; margin-bottom:1rem">
          <div>
            <div style="font-size:.75rem; color:var(--color-text-muted); text-transform:uppercase; letter-spacing:.04em">Code</div>
            <div class="font-mono" style="font-weight:600">${escHtml(tbt.tbtCode)}</div>
          </div>
          <div>
            <div style="font-size:.75rem; color:var(--color-text-muted); text-transform:uppercase; letter-spacing:.04em">Date</div>
            <div style="font-weight:500">${fmtDate(tbt.talkDate)}</div>
          </div>
          <div>
            <div style="font-size:.75rem; color:var(--color-text-muted); text-transform:uppercase; letter-spacing:.04em">Location</div>
            <div>${escHtml(tbt.location || '—')}</div>
          </div>
          <div>
            <div style="font-size:.75rem; color:var(--color-text-muted); text-transform:uppercase; letter-spacing:.04em">Duration</div>
            <div>${tbt.duration ? tbt.duration + ' minutes' : '—'}</div>
          </div>
          <div>
            <div style="font-size:.75rem; color:var(--color-text-muted); text-transform:uppercase; letter-spacing:.04em">Conducted By</div>
            <div style="font-weight:500">${escHtml(userName(tbt.conductedById))}</div>
          </div>
          <div>
            <div style="font-size:.75rem; color:var(--color-text-muted); text-transform:uppercase; letter-spacing:.04em">Work Order</div>
            <div>${wo ? escHtml(wo.workOrderCode) : '—'}</div>
          </div>
        </div>
        <div style="margin-bottom:.75rem">
          <div style="font-size:.75rem; color:var(--color-text-muted); text-transform:uppercase; letter-spacing:.04em; margin-bottom:.35rem">Category</div>
          ${categoryBadge(tbt.topicCategory)}
        </div>
        <div>
          <div style="font-size:.75rem; color:var(--color-text-muted); text-transform:uppercase; letter-spacing:.04em; margin-bottom:.35rem">Topic</div>
          <div style="font-weight:600; font-size:1rem">${escHtml(tbt.topic)}</div>
        </div>
        ${tbt.attachmentRef ? `<div style="margin-top:.75rem; font-size:.85rem; color:var(--color-text-muted)">Attachment ref: ${escHtml(tbt.attachmentRef)}</div>` : ''}
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:1.25rem; margin-bottom:1.25rem">
        <div class="card" style="padding:1.25rem">
          <div style="font-weight:600; margin-bottom:.75rem">Key Points Covered</div>
          <ul style="margin:0; padding-left:1.25rem; line-height:1.7">${keyPointsHtml}</ul>
        </div>
        <div class="card" style="padding:1.25rem">
          <div style="font-weight:600; margin-bottom:.75rem">Action Items</div>
          <ul style="margin:0; padding-left:1.25rem; line-height:1.7">${actionItemsHtml}</ul>
        </div>
      </div>

      <div class="card" style="padding:0; overflow-x:auto">
        <div style="padding:.75rem 1rem; border-bottom:1px solid var(--color-border); background:var(--color-bg-alt); font-weight:600">
          Attendees — ${attendees.length} person(s)
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th style="text-align:center">#</th>
              <th>Name</th>
              <th>Organisation</th>
              <th>Signature</th>
            </tr>
          </thead>
          <tbody>${attendeeRows}</tbody>
        </table>
      </div>
    `);
  }

  /* ── Add modal ────────────────────────────────────────────────────────── */

  function openAddModal(projectId) {
    const project = Projects.find(projectId);
    if (!project) { toast('Project not found', 'error'); return; }

    const users = activeUsers();
    const wos   = DB.filter('workOrders', w => w.projectId === projectId);

    _tempAttendees = [];

    const userOptions = users.map(u =>
      `<option value="${u.id}">${escHtml(u.fullName)}</option>`
    ).join('');

    const woOptions = `<option value="">— None —</option>` +
      wos.map(w => `<option value="${w.id}">${escHtml(w.workOrderCode)}</option>`).join('');

    const chipHtml = TOPIC_SUGGESTIONS.map(s =>
      `<span data-csp-onclick="ViewToolboxTalk._pickTopic(this)" style="
        display:inline-block; cursor:pointer; border:1px solid var(--color-border);
        border-radius:99px; padding:.2rem .65rem; font-size:.78rem; margin:.2rem;
        background:var(--color-bg-alt); transition:background .15s;
        user-select:none;">${escHtml(s)}</span>`
    ).join('');

    Modal.open(`New Toolbox Talk — ${escHtml(project.projectCode || project.title)}`, `
      <form id="tbt-add-form">
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="tbt-date" class="form-label">Talk Date *</label>
            <input id="tbt-date" class="form-control" type="date" value="${todayStr()}" required>
          </div>
          <div class="form-group">
            <label for="tbt-duration" class="form-label">Duration (minutes) *</label>
            <input id="tbt-duration" class="form-control" type="number" min="1" max="480" placeholder="e.g. 15" required>
          </div>
        </div>
        <div class="form-group">
          <label for="tbt-category" class="form-label">Topic Category *</label>
          <select id="tbt-category" class="form-control" required>
            <option value="">Select category</option>
            ${CATEGORIES.map(c => `<option value="${c}">${categoryLabel(c)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Topic *</label>
          <div style="margin-bottom:.4rem; line-height:1.8">${chipHtml}</div>
          <input id="tbt-topic" class="form-control" type="text" placeholder="Describe the talk topic" required>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="tbt-location" class="form-label">Location *</label>
            <input id="tbt-location" class="form-control" type="text" placeholder="e.g. Site gate / Main yard" required>
          </div>
          <div class="form-group">
            <label for="tbt-conductor" class="form-label">Conducted By *</label>
            <select id="tbt-conductor" class="form-control" required>
              <option value="">Select person</option>
              ${userOptions}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="tbt-wo" class="form-label">Work Order (optional)</label>
          <select id="tbt-wo" class="form-control">${woOptions}</select>
        </div>
        <div class="form-group">
          <label for="tbt-keypoints" class="form-label">Key Points Covered</label>
          <textarea id="tbt-keypoints" class="form-control" rows="4" placeholder="One point per line…"></textarea>
        </div>
        <div class="form-group">
          <label for="tbt-actions" class="form-label">Action Items / Follow-up</label>
          <textarea id="tbt-actions" class="form-control" rows="3" placeholder="One action per line…"></textarea>
        </div>
        <div class="form-group">
          <label for="tbt-attachment" class="form-label">Attachment Reference</label>
          <input id="tbt-attachment" class="form-control" type="text" placeholder="Document name, drawing ref, etc.">
        </div>

        <div class="form-group">
          <label class="form-label">Attendees</label>
          <div id="tbt-attendees-list" style="border:1px solid var(--color-border); border-radius:6px; padding:.5rem; min-height:3rem; margin-bottom:.5rem;"></div>
          <div style="display:flex; gap:.5rem;">
            <input id="tbt-att-name" class="form-control" placeholder="Full name" style="flex:1;"/>
            <input id="tbt-att-org" class="form-control" placeholder="Organisation" style="flex:1;"/>
            <button type="button" class="btn btn-sm btn-outline" data-csp-onclick="ViewToolboxTalk._addAttendee()">+ Add</button>
          </div>
        </div>

        <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Record Toolbox Talk</button>
        </div>
      </form>
    `, 'lg');

    _refreshAttendeeList();

    ['tbt-att-name', 'tbt-att-org'].forEach(id => {
      document.getElementById(id)?.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); _addAttendee(); }
      });
    });

    document.getElementById('tbt-add-form').addEventListener('submit', e => {
      e.preventDefault();
      createTBT(projectId);
    });
  }

  /* ── Topic chip picker ────────────────────────────────────────────────── */

  function _pickTopic(el) {
    const input = document.getElementById('tbt-topic');
    if (input) input.value = el.textContent;
  }

  /* ── Attendee helpers ─────────────────────────────────────────────────── */

  function _refreshAttendeeList() {
    const container = document.getElementById('tbt-attendees-list');
    if (!container) return;
    if (_tempAttendees.length === 0) {
      container.innerHTML = `<p style="margin:0; font-size:.82rem; color:var(--color-text-muted); padding:.25rem .25rem">No attendees added yet. Use the fields below to add.</p>`;
      return;
    }
    container.innerHTML = _tempAttendees.map((a, i) => `
      <div style="display:flex; align-items:center; justify-content:space-between; padding:.3rem .4rem; border-bottom:1px solid var(--color-border-light);">
        <div style="font-size:.85rem">
          <span style="font-weight:500">${escHtml(a.name)}</span>
          ${a.organisation ? `<span style="color:var(--color-text-muted); margin-left:.4rem">${escHtml(a.organisation)}</span>` : ''}
        </div>
        <button type="button" class="btn btn-sm" style="color:var(--color-danger); border:none; background:none; cursor:pointer; font-size:.8rem; padding:.1rem .3rem" data-csp-onclick="ViewToolboxTalk._removeAttendee(${i})">✕</button>
      </div>`).join('');
  }

  function _addAttendee() {
    const nameEl = document.getElementById('tbt-att-name');
    const orgEl  = document.getElementById('tbt-att-org');
    const name   = nameEl?.value?.trim();
    const org    = orgEl?.value?.trim() || '';
    if (!name) { toast('Enter attendee name', 'error'); return; }
    _tempAttendees.push({ name, organisation: org, signature: 'SIGNED' });
    if (nameEl) nameEl.value = '';
    if (orgEl)  orgEl.value  = '';
    _refreshAttendeeList();
    nameEl?.focus();
  }

  function _removeAttendee(index) {
    _tempAttendees.splice(index, 1);
    _refreshAttendeeList();
  }

  /* ── Create TBT ───────────────────────────────────────────────────────── */

  function createTBT(projectId) {
    const talkDate   = document.getElementById('tbt-date')?.value;
    const category   = document.getElementById('tbt-category')?.value;
    const topic      = document.getElementById('tbt-topic')?.value?.trim();
    const duration   = parseInt(document.getElementById('tbt-duration')?.value || '0', 10);
    const location   = document.getElementById('tbt-location')?.value?.trim();
    const conductor  = document.getElementById('tbt-conductor')?.value;
    const woId       = document.getElementById('tbt-wo')?.value || null;
    const keyPoints  = document.getElementById('tbt-keypoints')?.value?.trim() || null;
    const actionItems = document.getElementById('tbt-actions')?.value?.trim() || null;
    const attachment = document.getElementById('tbt-attachment')?.value?.trim() || null;

    if (!talkDate || !category || !topic || !duration || !location || !conductor) {
      toast('Fill all required fields', 'error');
      return;
    }

    const u   = Auth.currentUser();
    const now = nowIso();
    const data = {
      tbtCode:       nextTbtCode(),
      projectId,
      workOrderId:   woId,
      talkDate,
      conductedById: conductor,
      topic,
      topicCategory: category,
      duration,
      location,
      keyPoints,
      actionItems,
      attendees:     [..._tempAttendees],
      attachmentRef: attachment,
      createdAt:     now,
      updatedAt:     now,
    };

    const inserted = DB.insert('toolboxTalks', data);
    DB.audit(u.id, 'ToolboxTalk', inserted.id, 'CREATE', null, data);
    toast('Toolbox talk recorded ✓', 'success');
    Modal.close();
    _tempAttendees = [];
    renderForProject(projectId);
  }

  /* ── Delete ───────────────────────────────────────────────────────────── */

  function deleteTBT(id) {
    if (!Auth.can(['ADMIN'])) {
      toast('Only Admin can delete toolbox talk records', 'error');
      return;
    }
    const tbt = DB.find('toolboxTalks', id);
    if (!tbt) return;
    Modal.open('Delete Toolbox Talk', `
      <div class="alert alert-warning" style="margin-bottom:1rem">
        <strong>Warning:</strong> This action cannot be undone.
      </div>
      <p>Delete toolbox talk <strong>${escHtml(tbt.tbtCode)} — ${escHtml(tbt.topic)}</strong>?</p>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1.25rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger" data-csp-onclick="ViewToolboxTalk._confirmDelete('${id}')">Delete</button>
      </div>
    `, 'sm');
  }

  function _confirmDelete(id) {
    const tbt = DB.find('toolboxTalks', id);
    if (!tbt) return;
    const projectId = tbt.projectId;
    const u = Auth.currentUser();
    DB.delete('toolboxTalks', id);
    DB.audit(u.id, 'ToolboxTalk', id, 'DELETE', tbt, null);
    toast('Toolbox talk deleted', 'success');
    Modal.close();
    renderForProject(projectId);
  }

  /* ── Print TBT certificate ────────────────────────────────────────────── */

  function printTBT(tbtId) {
    const tbt     = DB.find('toolboxTalks', tbtId);
    if (!tbt) { toast('Toolbox talk not found', 'error'); return; }
    const project = Projects.find(tbt.projectId);
    const wo      = tbt.workOrderId ? WorkOrders.find(tbt.workOrderId) : null;
    const conductor = userName(tbt.conductedById);
    const attendees = normAttendees(tbt.attendees);

    const attendeeRows = attendees.length === 0
      ? `<tr><td colspan="4" style="text-align:center;padding:10px;color:#888">No attendees recorded.</td></tr>`
      : attendees.map((a, i) => `<tr>
          <td style="text-align:center">${i + 1}</td>
          <td>${escHtml(a.name || '—')}</td>
          <td>${escHtml(a.organisation || '—')}</td>
          <td style="width:120px">&nbsp;</td>
        </tr>`).join('');

    const kpItems = toLines(tbt.keyPoints).filter(Boolean);
    const kpLines = kpItems.length
      ? kpItems.map(l => `<li>${escHtml(l)}</li>`).join('')
      : '<li>—</li>';

    const aiItems = toLines(tbt.actionItems).filter(Boolean);
    const aiLines = aiItems.length
      ? aiItems.map(l => `<li>${escHtml(l)}</li>`).join('')
      : '<li>—</li>';

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>TBT Certificate — ${escHtml(tbt.tbtCode)}</title>
  <style>
    body { font-family: Arial, sans-serif; font-size: 10pt; margin: 15mm; color: #111; }
    .header { border-bottom: 3px solid #1e3a5f; padding-bottom: 8px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: flex-end; }
    h1 { font-size: 16pt; margin: 0 0 2px; color: #1e3a5f; }
    h2 { font-size: 11pt; margin: 0; color: #555; font-weight: normal; }
    .code { font-family: monospace; font-size: 11pt; font-weight: bold; color: #1e3a5f; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 2rem; margin-bottom: 10px; }
    .field { margin-bottom: 6px; }
    .field-label { font-size: 7.5pt; text-transform: uppercase; letter-spacing: .05em; color: #777; }
    .field-value { font-weight: 600; font-size: 10pt; }
    .section-title { font-weight: 700; font-size: 10pt; background: #f0f4f8; padding: 4px 8px; border-left: 3px solid #1e3a5f; margin: 10px 0 6px; }
    ul { margin: 0 0 8px; padding-left: 1.4em; line-height: 1.7; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 9pt; }
    th { background: #1e3a5f; color: #fff; padding: 5px 7px; text-align: left; }
    td { padding: 5px 7px; border-bottom: 1px solid #ddd; }
    tr:nth-child(even) td { background: #f7f9fc; }
    .footer { margin-top: 14px; padding-top: 8px; border-top: 1px solid #ccc; display: flex; justify-content: space-between; font-size: 8pt; color: #888; }
    .sig-block { margin-top: 24px; display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; }
    .sig-line { border-top: 1px solid #333; padding-top: 4px; font-size: 8.5pt; }
    @media print { @page { size: A4; margin: 12mm; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>Toolbox Talk Record</h1>
      <h2>${escHtml(project ? project.title : '—')}${project && project.substationName ? ' — ' + escHtml(project.substationName) : ''}</h2>
    </div>
    <div class="code">${escHtml(tbt.tbtCode)}</div>
  </div>

  <div class="grid">
    <div class="field"><div class="field-label">Date</div><div class="field-value">${fmtDate(tbt.talkDate)}</div></div>
    <div class="field"><div class="field-label">Location</div><div class="field-value">${escHtml(tbt.location || '—')}</div></div>
    <div class="field"><div class="field-label">Conducted By</div><div class="field-value">${escHtml(conductor)}</div></div>
    <div class="field"><div class="field-label">Duration</div><div class="field-value">${tbt.duration ? tbt.duration + ' minutes' : '—'}</div></div>
    <div class="field"><div class="field-label">Project</div><div class="field-value">${escHtml(project ? (project.projectCode || project.title) : '—')}</div></div>
    <div class="field"><div class="field-label">Work Order</div><div class="field-value">${wo ? escHtml(wo.workOrderCode) : '—'}</div></div>
  </div>
  <div class="field" style="margin-bottom:6px">
    <div class="field-label">Category</div>
    <div class="field-value">${categoryLabel(tbt.topicCategory)}</div>
  </div>
  <div class="field">
    <div class="field-label">Topic</div>
    <div class="field-value" style="font-size:12pt">${escHtml(tbt.topic)}</div>
  </div>

  <div class="section-title">Key Points Covered</div>
  <ul>${kpLines}</ul>

  <div class="section-title">Action Items / Follow-up</div>
  <ul>${aiLines}</ul>

  ${tbt.attachmentRef ? `<div style="margin-bottom:8px; font-size:8.5pt; color:#555">Attachment: ${escHtml(tbt.attachmentRef)}</div>` : ''}

  <div class="section-title">Attendees — ${attendees.length} Person(s)</div>
  <table>
    <thead>
      <tr>
        <th style="width:36px">#</th>
        <th>Full Name</th>
        <th>Organisation</th>
        <th style="width:130px">Signature</th>
      </tr>
    </thead>
    <tbody>${attendeeRows}</tbody>
  </table>

  <div class="sig-block">
    <div>
      <div style="height:36px"></div>
      <div class="sig-line">Conducted by: ${escHtml(conductor)}</div>
    </div>
    <div>
      <div style="height:36px"></div>
      <div class="sig-line">Site Supervisor / Witness</div>
    </div>
  </div>

  <div class="footer">
    <span>Printed: ${new Date().toLocaleString('en-IN')}</span>
    <span>${escHtml(tbt.tbtCode)} — Toolbox Talk Certificate</span>
  </div>
</body>
</html>`;

    const win = window.open('', '_blank');
    if (!win) { toast('Popup blocked — please allow popups for this site', 'error'); return; }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 400);
  }

  /* ── Public API ───────────────────────────────────────────────────────── */

  return {
    render,
    renderDetail,
    openAddModal,
    createTBT,
    deleteTBT,
    printTBT,
    _addAttendee,
    _removeAttendee,
    _pickTopic,
    _confirmDelete,
  };

})();
