/**
 * views/incidents.js — Safety Incident / Near-Miss Log
 * Record and track safety incidents and corrective actions.
 */

const ViewIncidents = (() => {

  const INCIDENT_TYPES = [
    'NEAR_MISS', 'FIRST_AID', 'MEDICAL_TREATMENT', 'LOST_TIME',
    'PROPERTY_DAMAGE', 'ENVIRONMENTAL', 'HAZARD_OBSERVATION',
  ];

  const INCIDENT_TYPE_ICONS = {
    NEAR_MISS:            '⚠️',
    FIRST_AID:            '🩹',
    MEDICAL_TREATMENT:    '🏥',
    LOST_TIME:            '🕐',
    PROPERTY_DAMAGE:      '🔨',
    ENVIRONMENTAL:        '🌿',
    HAZARD_OBSERVATION:   '👁',
  };

  const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
  const STATUSES   = ['OPEN', 'UNDER_INVESTIGATION', 'CORRECTIVE_ACTION', 'CLOSED'];

  const INJURED_TYPES = ['FIRST_AID', 'MEDICAL_TREATMENT', 'LOST_TIME'];

  /* ── Badge helpers ──────────────────────────────────────────────────── */
  function severityBadge(sev) {
    const map = {
      CRITICAL: '<span class="badge badge-danger">CRITICAL</span>',
      HIGH:     '<span class="badge badge-warning" style="background:rgba(239,68,68,0.15);color:#b91c1c">HIGH</span>',
      MEDIUM:   '<span class="badge badge-warning">MEDIUM</span>',
      LOW:      '<span class="badge badge-info">LOW</span>',
    };
    return map[sev] || `<span class="badge badge-outline">${sev}</span>`;
  }

  function statusBadge(st) {
    const map = {
      OPEN:                 '<span class="badge badge-danger">OPEN</span>',
      UNDER_INVESTIGATION:  '<span class="badge badge-warning">INVESTIGATING</span>',
      CORRECTIVE_ACTION:    '<span class="badge badge-info">CORRECTIVE ACTION</span>',
      CLOSED:               '<span class="badge badge-success">CLOSED</span>',
    };
    return map[st] || `<span class="badge badge-outline">${st}</span>`;
  }

  function typeLbl(t) {
    return (INCIDENT_TYPE_ICONS[t] || '') + ' ' + String(t || '—').replace(/_/g, ' ');
  }

  /* ── Data helpers ───────────────────────────────────────────────────── */
  function allIncidents() {
    return DB.all('incidents').sort((a, b) => String(b.reportedAt || '').localeCompare(String(a.reportedAt || '')));
  }

  function nextCode() {
    return CodeSeq.next(DB.all('incidents'), 'incidentNo', 'INC');
  }

  function fmtD(dateStr) {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  /* ── KPI summary ────────────────────────────────────────────────────── */
  function renderKPIs(incidents) {
    const now         = new Date();
    const monthStart  = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    const total       = incidents.length;
    const open        = incidents.filter(i => i.status === 'OPEN').length;
    const critical    = incidents.filter(i => i.severity === 'CRITICAL').length;
    const closedMonth = incidents.filter(i =>
      i.status === 'CLOSED' && i.closedAt && i.closedAt.slice(0, 10) >= monthStart
    ).length;

    return `
      <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:1rem; margin-bottom:1.5rem">
        <div class="card" style="padding:1rem; text-align:center">
          <div style="font-size:1.75rem; font-weight:700; color:var(--color-primary)">${total}</div>
          <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.2rem">Total Incidents</div>
        </div>
        <div class="card card-accent-red" style="padding:1rem; text-align:center">
          <div style="font-size:1.75rem; font-weight:700; color:var(--color-danger)">${open}</div>
          <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.2rem">Open</div>
        </div>
        <div class="card card-accent-red" style="padding:1rem; text-align:center">
          <div style="font-size:1.75rem; font-weight:700; color:#b91c1c">${critical}</div>
          <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.2rem">Critical</div>
        </div>
        <div class="card card-accent-green" style="padding:1rem; text-align:center">
          <div style="font-size:1.75rem; font-weight:700; color:var(--color-success)">${closedMonth}</div>
          <div style="font-size:.8rem; color:var(--color-text-muted); margin-top:.2rem">Closed This Month</div>
        </div>
      </div>`;
  }

  /* ── Safety stats banner ────────────────────────────────────────────── */
  function renderStatsBanner(incidents) {
    const lostTime   = incidents.filter(i => i.type === 'LOST_TIME').length;
    const nearMiss   = incidents.filter(i => i.type === 'NEAR_MISS').length;
    const hazardObs  = incidents.filter(i => i.type === 'HAZARD_OBSERVATION').length;
    return `
      <div class="alert alert-info" style="margin-bottom:1.25rem; display:flex; flex-wrap:wrap; gap:1.25rem; align-items:center">
        <span style="font-weight:600">Safety Stats:</span>
        <span>🕐 <strong>${lostTime}</strong> Lost-Time Incident${lostTime !== 1 ? 's' : ''}</span>
        <span style="color:var(--color-border)">·</span>
        <span>⚠️ <strong>${nearMiss}</strong> Near Miss${nearMiss !== 1 ? 'es' : ''}</span>
        <span style="color:var(--color-border)">·</span>
        <span>👁 <strong>${hazardObs}</strong> Hazard Observation${hazardObs !== 1 ? 's' : ''}</span>
      </div>`;
  }

  /* ── Table rows ─────────────────────────────────────────────────────── */
  function renderRows(list) {
    if (list.length === 0) {
      return `<tr><td colspan="7"><div class="empty-state"><p>No incidents found matching the selected filters.</p></div></td></tr>`;
    }
    const canDelete = Auth.can(['ADMIN']);
    return list.map(inc => `
      <tr>
        <td><span class="font-mono" style="font-size:.82rem">${inc.incidentNo}</span></td>
        <td style="font-size:.85rem; white-space:nowrap">${typeLbl(inc.type)}</td>
        <td style="font-weight:500; max-width:220px">${esc(inc.title)}</td>
        <td>${severityBadge(inc.severity)}</td>
        <td style="font-size:.85rem">${fmtD(inc.reportedAt)}</td>
        <td>${statusBadge(inc.status)}</td>
        <td>
          <div style="display:flex; gap:.4rem; flex-wrap:wrap">
            <button class="btn btn-sm btn-outline" data-csp-onclick="ViewIncidents.openUpdateModal('${inc.id}')">Update</button>
            ${canDelete ? `<button class="btn btn-sm btn-danger" data-csp-onclick="ViewIncidents.deleteIncident('${inc.id}')">Delete</button>` : ''}
          </div>
        </td>
      </tr>`).join('');
  }

  /* ── Filter function ────────────────────────────────────────────────── */
  function filterIncidents() {
    const sev = document.getElementById('inc-filter-sev')?.value || '';
    const st  = document.getElementById('inc-filter-st')?.value  || '';
    let list  = allIncidents();
    if (sev) list = list.filter(i => i.severity === sev);
    if (st)  list = list.filter(i => i.status   === st);
    const tbody = document.getElementById('inc-tbody');
    if (tbody) tbody.innerHTML = renderRows(list);
  }

  /* ── Main render ────────────────────────────────────────────────────── */
  function render() {
    setBreadcrumb([{ label: 'Incident Log' }]);
    const incidents = allIncidents();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Safety Incident Log</div>
          <div class="page-sub">Safety incidents, near-misses and hazard observations</div>
        </div>
        <div>
          <button class="btn btn-primary" data-csp-onclick="ViewIncidents.openAddModal()">+ Log Incident</button>
        </div>
      </div>

      ${renderStatsBanner(incidents)}
      ${renderKPIs(incidents)}

      <div class="card" style="padding:0; overflow:hidden">
        <div style="padding:.75rem 1rem; border-bottom:1px solid var(--color-border); display:flex; gap:.75rem; flex-wrap:wrap; align-items:center; background:var(--color-bg-alt)">
          <span style="font-size:.85rem; color:var(--color-text-muted); font-weight:500">Filter:</span>
          <select id="inc-filter-sev" class="form-control" style="width:auto; padding:.3rem .6rem; font-size:.85rem" data-csp-onchange="ViewIncidents.filterIncidents()">
            <option value="">All Severities</option>
            ${SEVERITIES.map(s => `<option value="${s}">${s}</option>`).join('')}
          </select>
          <select id="inc-filter-st" class="form-control" style="width:auto; padding:.3rem .6rem; font-size:.85rem" data-csp-onchange="ViewIncidents.filterIncidents()">
            <option value="">All Statuses</option>
            ${STATUSES.map(s => `<option value="${s}">${s.replace(/_/g, ' ')}</option>`).join('')}
          </select>
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Type</th>
              <th>Title</th>
              <th>Severity</th>
              <th>Date</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="inc-tbody">${renderRows(incidents)}</tbody>
        </table>
      </div>
    `);
  }

  /* ── Injured field toggle helper ────────────────────────────────────── */
  function toggleInjuredField() {
    const typeEl    = document.getElementById('inc-type');
    const injGroup  = document.getElementById('inc-injured-group');
    if (!typeEl || !injGroup) return;
    const show = INJURED_TYPES.includes(typeEl.value);
    injGroup.style.display = show ? '' : 'none';
  }

  /* ── Add modal ──────────────────────────────────────────────────────── */
  function openAddModal() {
    const workOrders = WorkOrders.all();
    const projects   = DB.all('projects');
    const today      = new Date().toISOString().slice(0, 10);

    const woOptions = workOrders.map(w =>
      `<option value="${w.id}">${w.workOrderCode}</option>`
    ).join('');

    const projOptions = projects.map(p =>
      `<option value="${p.id}">${p.projectCode || p.name || p.id}</option>`
    ).join('');

    Modal.open('Log Safety Incident', `
      <form id="inc-add-form">
        <div class="form-group">
          <label for="inc-type" class="form-label">Incident Type *</label>
          <select id="inc-type" class="form-control" required data-csp-onchange="ViewIncidents._toggleInjured()">
            <option value="">Select type</option>
            ${INCIDENT_TYPES.map(t => `<option value="${t}">${typeLbl(t)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="inc-title" class="form-label">Title *</label>
          <input id="inc-title" class="form-control" type="text" placeholder="Brief description of the incident" required>
        </div>
        <div class="form-group">
          <label for="inc-desc" class="form-label">Description *</label>
          <textarea id="inc-desc" class="form-control" rows="3" placeholder="Detailed account of what happened…" required></textarea>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="inc-severity" class="form-label">Severity *</label>
            <select id="inc-severity" class="form-control" required>
              <option value="">Select severity</option>
              ${SEVERITIES.map(s => `<option value="${s}">${s}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="inc-date" class="form-label">Incident Date *</label>
            <input id="inc-date" class="form-control" type="date" value="${today}" required>
          </div>
        </div>
        <div class="form-group">
          <label for="inc-location" class="form-label">Location</label>
          <input id="inc-location" class="form-control" type="text" placeholder="Site area or location description">
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="inc-wo" class="form-label">Work Order (optional)</label>
            <select id="inc-wo" class="form-control">
              <option value="">— None —</option>
              ${woOptions}
            </select>
          </div>
          <div class="form-group">
            <label for="inc-proj" class="form-label">Project (optional)</label>
            <select id="inc-proj" class="form-control">
              <option value="">— None —</option>
              ${projOptions}
            </select>
          </div>
        </div>
        <div class="form-group" id="inc-injured-group" style="display:none">
          <label for="inc-injured" class="form-label">Injured Person Name</label>
          <input id="inc-injured" class="form-control" type="text" placeholder="Full name of injured person">
        </div>
        <div class="form-group">
          <label for="inc-immediate" class="form-label">Immediate Action Taken</label>
          <textarea id="inc-immediate" class="form-control" rows="2" placeholder="First response actions, evacuation, first aid administered…"></textarea>
        </div>
        <div class="form-group">
          <label for="inc-rootcause" class="form-label">Root Cause (Preliminary)</label>
          <textarea id="inc-rootcause" class="form-control" rows="2" placeholder="Initial assessment of root cause…"></textarea>
        </div>
        <div class="form-group">
          <label for="inc-corrective" class="form-label">Corrective Actions Required</label>
          <textarea id="inc-corrective" class="form-control" rows="2" placeholder="Actions to prevent recurrence…"></textarea>
        </div>
        <div class="form-group">
          <label for="inc-witnesses" class="form-label">Witnesses (names)</label>
          <input id="inc-witnesses" class="form-control" type="text" placeholder="Comma-separated list of witness names">
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="inc-inv-date" class="form-label">Investigation Target Date</label>
            <input id="inc-inv-date" class="form-control" type="date">
          </div>
          <div class="form-group">
            <label for="inc-losttime" class="form-label">Lost Time (days)</label>
            <input id="inc-losttime" class="form-control" type="number" min="0" step="0.5" placeholder="0">
          </div>
        </div>
        <div style="display:flex; gap:1.5rem; margin-bottom:.75rem">
          <label style="display:flex;align-items:center;gap:.4rem;cursor:pointer;font-size:.85rem;font-weight:normal">
            <input type="checkbox" id="inc-firstaid" style="width:auto"> First Aid Administered
          </label>
          <label style="display:flex;align-items:center;gap:.4rem;cursor:pointer;font-size:.85rem;font-weight:normal">
            <input type="checkbox" id="inc-propdamage" style="width:auto"> Property Damage
          </label>
        </div>
        <div class="form-group" id="inc-propdamage-val" style="display:none">
          <label for="inc-damage-val" class="form-label">Property Damage Estimate (₹)</label>
          <input id="inc-damage-val" class="form-control" type="number" min="0" placeholder="e.g. 50000">
        </div>
        <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Log Incident</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('inc-add-form').addEventListener('submit', e => {
      e.preventDefault();
      createIncident();
    });
    document.getElementById('inc-propdamage')?.addEventListener('change', e => {
      document.getElementById('inc-propdamage-val').style.display = e.target.checked ? '' : 'none';
    });
  }

  function _toggleInjured() {
    toggleInjuredField();
  }

  function createIncident() {
    const type     = document.getElementById('inc-type')?.value;
    const title    = document.getElementById('inc-title')?.value?.trim();
    const desc     = document.getElementById('inc-desc')?.value?.trim();
    const severity = document.getElementById('inc-severity')?.value;
    const date     = document.getElementById('inc-date')?.value;
    const location = document.getElementById('inc-location')?.value?.trim();
    const woId     = document.getElementById('inc-wo')?.value    || null;
    const projId   = document.getElementById('inc-proj')?.value  || null;
    const injured  = document.getElementById('inc-injured')?.value?.trim() || null;

    if (!type || !title || !desc || !severity || !date) {
      toast('Fill all required fields', 'error');
      return;
    }

    const u   = Auth.currentUser();
    const now = new Date().toISOString();
    const data = {
      incidentNo:        nextCode(),
      type:        type,
      title,
      description:         desc,
      projectId:           projId,
      workOrderId:         woId,
      location:            location || null,
      reportedAt:        new Date(date).toISOString(),
      reportedById:        u.id,
      injuredPersonName:   INJURED_TYPES.includes(type) ? injured : null,
      severity,
      status:              'OPEN',
      rootCause:    null,
      correctionAction:   null,
      closedAt:            null,
      createdAt:           now,
      updatedAt:           now,
      immediateAction:         document.getElementById('inc-immediate')?.value?.trim() || null,
      rootCausePreliminary:    document.getElementById('inc-rootcause')?.value?.trim() || null,
      correctiveActionsRequired: document.getElementById('inc-corrective')?.value?.trim() || null,
      witnesses:               document.getElementById('inc-witnesses')?.value?.trim() || null,
      firstAidAdministered:    document.getElementById('inc-firstaid')?.checked || false,
      propertyDamage:          document.getElementById('inc-propdamage')?.checked || false,
      propertyDamageValue:     parseFloat(document.getElementById('inc-damage-val')?.value) || null,
      investigationTargetDate: document.getElementById('inc-inv-date')?.value ? new Date(document.getElementById('inc-inv-date').value).toISOString() : null,
      lostTimeDays:            parseFloat(document.getElementById('inc-losttime')?.value) || null,
    };

    const inserted = DB.insert('incidents', data);
    DB.audit(u.id, 'Incident', inserted.id, 'CREATE', null, data);
    toast('Incident logged ✓', 'success');
    Modal.close();
    render();
  }

  /* ── Update modal ───────────────────────────────────────────────────── */
  function openUpdateModal(id) {
    const inc = DB.find('incidents', id);
    if (!inc) { toast('Incident not found', 'error'); return; }

    Modal.open(`Update Incident — ${inc.incidentNo}`, `
      <div class="alert alert-info" style="margin-bottom:1rem">
        <strong>${typeLbl(inc.type)}</strong> — ${esc(inc.title)}
      </div>
      ${(() => {
        const items = [
          ['Immediate action', inc.immediateAction],
          ['Witnesses', inc.witnesses],
          ['First aid administered', inc.firstAidAdministered ? 'Yes' : null],
          ['Lost time (days)', inc.lostTimeDays],
          ['Property damage', inc.propertyDamage ? (inc.propertyDamageValue ? `Yes — ${inc.propertyDamageValue}` : 'Yes') : null],
          ['Investigation target date', inc.investigationTargetDate ? fmtDate(inc.investigationTargetDate) : null],
        ].filter(([, v]) => v !== null && v !== undefined && v !== '');
        return items.length
          ? `<div style="margin-bottom:1rem;font-size:.8125rem;display:grid;grid-template-columns:1fr 1fr;gap:.35rem .75rem">
              ${items.map(([k, v]) => `<div><span style="color:var(--color-text-muted)">${k}:</span> ${esc(String(v))}</div>`).join('')}
            </div>`
          : '';
      })()}
      <form id="inc-update-form">
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem">
          <div class="form-group">
            <label for="upd-status" class="form-label">Status *</label>
            <select id="upd-status" class="form-control" required>
              ${STATUSES.map(s => `<option value="${s}" ${inc.status === s ? 'selected' : ''}>${s.replace(/_/g, ' ')}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="upd-severity" class="form-label">Severity *</label>
            <select id="upd-severity" class="form-control" required>
              ${SEVERITIES.map(s => `<option value="${s}" ${inc.severity === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="upd-root" class="form-label">Root Cause Summary</label>
          <textarea id="upd-root" class="form-control" rows="3" placeholder="Root cause analysis findings…">${esc(inc.rootCause || inc.rootCausePreliminary || '')}</textarea>
        </div>
        <div class="form-group">
          <label for="upd-actions" class="form-label">Corrective Actions</label>
          <textarea id="upd-actions" class="form-control" rows="4" placeholder="Corrective and preventive actions taken or planned…">${esc(inc.correctionAction || inc.correctiveActionsRequired || '')}</textarea>
        </div>
        <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Update</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('inc-update-form').addEventListener('submit', e => {
      e.preventDefault();
      updateIncident(id);
    });
  }

  function updateIncident(id) {
    const inc = DB.find('incidents', id);
    if (!inc) { toast('Incident not found', 'error'); return; }

    const status   = document.getElementById('upd-status')?.value;
    const severity = document.getElementById('upd-severity')?.value;
    const root     = document.getElementById('upd-root')?.value?.trim();
    const actions  = document.getElementById('upd-actions')?.value?.trim();

    const now   = new Date().toISOString();
    const patch = {
      status,
      severity,
      rootCause:  root    || null,
      correctionAction: actions || null,
      closedAt:          status === 'CLOSED' ? (inc.closedAt || now) : null,
      updatedAt:         now,
    };

    const u = Auth.currentUser();
    DB.update('incidents', id, patch);
    DB.audit(u.id, 'Incident', id, 'UPDATE', inc, patch);
    toast('Incident updated', 'success');
    Modal.close();
    render();
  }

  /* ── Delete ─────────────────────────────────────────────────────────── */
  function deleteIncident(id) {
    if (!Auth.can(['ADMIN'])) {
      toast('Only Admin can delete incidents', 'error');
      return;
    }
    const inc = DB.find('incidents', id);
    if (!inc) return;
    Modal.open('Delete Incident', `
      <div class="alert alert-danger" style="margin-bottom:1rem">
        <strong>Warning:</strong> This action cannot be undone.
      </div>
      <p>Delete incident <strong>${inc.incidentNo} — ${esc(inc.title)}</strong>?</p>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1.25rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger" data-csp-onclick="ViewIncidents._confirmDelete('${id}')">Delete</button>
      </div>
    `, 'sm');
  }

  function _confirmDelete(id) {
    const inc = DB.find('incidents', id);
    if (!inc) return;
    const u = Auth.currentUser();
    DB.delete('incidents', id);
    DB.audit(u.id, 'Incident', id, 'DELETE', inc, null);
    toast('Incident deleted', 'success');
    Modal.close();
    render();
  }

  return {
    render,
    openAddModal,
    createIncident,
    openUpdateModal,
    updateIncident,
    deleteIncident,
    filterIncidents,
    _confirmDelete,
    _toggleInjured,
  };
})();
