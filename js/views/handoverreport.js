/**
 * views/handoverreport.js — Project Handover Report Builder
 *
 * Generates comprehensive project handover dossiers for customer sign-off.
 * Pulls all sections live from the database and renders a formal A4 preview.
 * Status FSM: DRAFT → FINAL → SIGNED
 *
 * Table: handoverReports
 * Fields: id, reportNo, projectId, generatedById, generatedDate, reportTitle,
 *         revision, status, customerName, customerRepName, customerSignDate,
 *         mfrRepName, mfrSignDate, tpiRepName, tpiSignDate,
 *         omManualChecklist (JSON), remarks
 */

const ViewHandoverReport = (() => {

  const REVISIONS  = ['A', 'B', 'C', 'D', 'E', 'F'];
  const STATUSES   = ['DRAFT', 'FINAL', 'SIGNED'];
  const STATUS_FSM = { DRAFT: 'FINAL', FINAL: 'SIGNED', SIGNED: null };

  /* ── Helpers ──────────────────────────────────────────────────────────── */

  function _fmtDate(str) {
    if (!str) return '—';
    return new Date(str).toLocaleDateString('en-ZA', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function todayStr() { return new Date().toISOString().slice(0, 10); }

  function canEditReports() { return Auth.can(['ADMIN', 'MANUFACTURER_ENGINEER', 'SERVICE_MANAGER']); }

  function reportsForProject(projectId) {
    return DB.all('handoverReports')
      .filter(r => r.projectId === projectId)
      .sort((a, b) => (b.generatedDate || '').localeCompare(a.generatedDate || ''));
  }

  function nextCode() {
    // Seeded reports use the HOR- prefix; the old generator looked for HDR-,
    // never matched, and restarted the sequence at 1 every time.
    return CodeSeq.next(DB.all('handoverReports'), 'reportNo', 'HOR');
  }

  function statusBadge(st) {
    const map = {
      DRAFT:  '<span class="badge badge-outline">DRAFT</span>',
      FINAL:  '<span class="badge badge-warning">FINAL</span>',
      SIGNED: '<span class="badge badge-success">SIGNED</span>',
    };
    return map[st] || `<span class="badge badge-outline">${st}</span>`;
  }

  function userName(id) {
    if (!id) return '—';
    const u = DB.find('users', id);
    return u ? (u.fullName || u.name || id) : id;
  }

  /* ── Live DB section data ─────────────────────────────────────────────── */

  function sectionData(projectId) {
    const project   = Projects.find(projectId);
    const txs       = Transformers.all().filter(t => t.projectId === projectId);
    const wos       = DB.all('workOrders').filter(w => w.projectId === projectId);
    const woIds     = new Set(wos.map(w => w.id));

    const allSteps  = DB.all('commissioningSteps').filter(s => woIds.has(s.workOrderId));
    const allTests  = DB.all('testRecords').filter(t => woIds.has(t.workOrderId));
    const punch     = DB.all('punchItems').filter(p => p.projectId === projectId && p.status !== 'CLOSED');
    const warranty  = DB.all('warrantyClaims').filter(w => w.projectId === projectId);
    const spares    = DB.all('spareParts').filter(s => s.projectId === projectId);
    const teamIds   = new Set([project && project.managerId, project && project.safetyOfficerId]
      .concat(wos.flatMap(w => [w.assignedToId, w.createdById])).filter(Boolean));
    const training  = DB.all('trainingRecords').filter(t => teamIds.has(t.userId));

    // commissioning step counts
    const stepCounts = { PASSED: 0, FAILED: 0, PENDING: 0, OTHER: 0 };
    allSteps.forEach(s => {
      if (s.status === 'PASSED')      stepCounts.PASSED++;
      else if (s.status === 'FAILED') stepCounts.FAILED++;
      else if (s.status === 'PENDING' || s.status === 'IN_PROGRESS') stepCounts.PENDING++;
      else                             stepCounts.OTHER++;
    });

    // test record counts
    const testCounts = { PASS: 0, FAIL: 0, PENDING: 0 };
    allTests.forEach(t => {
      if (t.resultStatus === 'PASS')      testCounts.PASS++;
      else if (t.resultStatus === 'FAIL') testCounts.FAIL++;
      else                                testCounts.PENDING++;
    });
    const bdvCount = allTests.filter(t => t.testType === 'BDV').length;
    const irCount  = allTests.filter(t => t.testType === 'IR').length;
    const dgaCount = allTests.filter(t => t.testType === 'DGA').length;

    return { project, txs, wos, allSteps, allTests, punch, warranty, spares, training,
             stepCounts, testCounts, bdvCount, irCount, dgaCount };
  }

  /* ── Render: picker ───────────────────────────────────────────────────── */

  function render(projectId) {
    if (projectId) { renderForProject(projectId); return; }
    renderPicker();
  }

  function renderPicker() {
    setBreadcrumb([{ label: 'Handover Reports' }]);
    const projects = Projects.all();

    const rows = projects.map(p => {
      const reports = reportsForProject(p.id);
      const latest  = reports[0];
      return `<tr>
        <td>
          <div style="font-weight:600;cursor:pointer;color:var(--color-primary)"
               data-csp-onclick="ViewHandoverReport.render('${p.id}')">${p.projectCode}</div>
          <div style="font-size:.8rem;color:var(--color-text-muted)">${p.title || ''}</div>
        </td>
        <td style="font-size:.85rem">${p.clientName || '—'}</td>
        <td style="font-size:.85rem">${p.substationName || '—'}</td>
        <td>${statusBadge(p.status)}</td>
        <td style="text-align:center;font-weight:600">${reports.length}</td>
        <td>${latest ? `Rev ${latest.revision}` : '—'}</td>
        <td>${latest ? statusBadge(latest.status) : '—'}</td>
        <td style="font-size:.85rem">${latest ? _fmtDate(latest.generatedDate) : '—'}</td>
        <td>
          <div style="display:flex;gap:.4rem">
            <button class="btn btn-sm btn-outline" data-csp-onclick="ViewHandoverReport.render('${p.id}')">Open →</button>
            ${canEditReports() ? `<button class="btn btn-sm btn-primary" data-csp-onclick="ViewHandoverReport.openCreateModal('${p.id}')">+ Report</button>` : ''}
          </div>
        </td>
      </tr>`;
    }).join('');

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Handover Report Builder</div>
          <div class="page-sub">Generate project handover dossiers for customer sign-off</div>
        </div>
      </div>

      ${!rows
        ? `<div class="empty-state"><p>No projects found. Create a project first.</p></div>`
        : `<div class="card" style="padding:0;overflow-x:auto">
            <table class="data-table">
              <thead><tr>
                <th>Project</th><th>Client</th><th>Substation</th><th>Status</th>
                <th style="text-align:center">Reports</th>
                <th>Latest Rev</th><th>Rev Status</th><th>Generated</th><th>Actions</th>
              </tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>`}
    `);
  }

  /* ── Render: per-project ──────────────────────────────────────────────── */

  function renderForProject(projectId) {
    const project = Projects.find(projectId);
    if (!project) { toast('Project not found', 'danger'); render(); return; }

    const reports  = reportsForProject(projectId);
    const canEdit  = canEditReports();
    const d        = sectionData(projectId);

    setBreadcrumb([
      { label: 'Handover Reports', href: '/handoverreport' },
      { label: project.projectCode },
    ]);

    const reportCards = reports.map(r => {
      const next = STATUS_FSM[r.status];
      const nextLabel = { FINAL: 'Mark as Final', SIGNED: 'Mark as Signed' }[next];
      return `<div class="card" style="padding:1rem;border-left:4px solid ${r.status === 'SIGNED' ? '#22c55e' : r.status === 'FINAL' ? '#f59e0b' : '#94a3b8'}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:.5rem">
          <div>
            <div style="display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;margin-bottom:.4rem">
              <span style="font-weight:700">${r.reportNo}</span>
              <span style="font-size:.8rem;color:var(--color-text-muted)">Rev ${r.revision}</span>
              ${statusBadge(r.status)}
            </div>
            <div style="font-size:.9rem;font-weight:600;margin-bottom:.25rem">${r.reportTitle || '—'}</div>
            <div style="font-size:.8rem;color:var(--color-text-muted)">
              Generated: ${_fmtDate(r.generatedDate)} by ${userName(r.generatedById)}
            </div>
            ${r.customerRepName ? `<div style="font-size:.8rem;color:var(--color-text-muted)">Customer Rep: ${r.customerRepName}${r.customerSignDate ? ' · Signed ' + _fmtDate(r.customerSignDate) : ''}</div>` : ''}
            ${r.remarks ? `<div style="font-size:.8rem;margin-top:.35rem;color:#374151">${r.remarks}</div>` : ''}
          </div>
          <div style="display:flex;flex-direction:column;gap:.4rem;align-items:flex-end">
            <button class="btn btn-sm btn-primary" data-csp-onclick="ViewHandoverReport.generatePreview('${r.id}','${projectId}')">Generate Preview</button>
            ${canEdit && next ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewHandoverReport.updateStatus('${r.id}','${next}','${projectId}')">${nextLabel}</button>` : ''}
            ${canEdit && r.status !== 'SIGNED' ? `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewHandoverReport.openEditModal('${r.id}','${projectId}')">Edit</button>` : ''}
            ${canEdit && r.status === 'DRAFT' ? `<button class="btn btn-sm btn-outline" style="color:#ef4444;border-color:#ef4444" data-csp-onclick="ViewHandoverReport.deleteReport('${r.id}','${projectId}')">Delete</button>` : ''}
          </div>
        </div>
      </div>`;
    }).join('');

    // Live summary stats for the section preview
    const txCount  = d.txs.length;
    const woCount  = d.wos.length;
    const openPunch = d.punch.length;

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Handover Reports — ${project.projectCode}</div>
          <div class="page-sub">${project.title || ''} · ${project.clientName || ''}</div>
        </div>
        <div style="display:flex;gap:.5rem;flex-wrap:wrap">
          <button class="btn btn-outline" data-csp-onclick="ViewHandoverReport.render()">← All Projects</button>
          ${canEdit ? `<button class="btn btn-primary" data-csp-onclick="ViewHandoverReport.openCreateModal('${projectId}')">+ New Report</button>` : ''}
        </div>
      </div>

      <!-- Live data snapshot -->
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:.75rem;margin-bottom:1.25rem">
        ${[
          ['Transformers', txCount, '#6366f1'],
          ['Work Orders',  woCount, '#f59e0b'],
          ['Steps Total',  d.allSteps.length, '#10b981'],
          ['Steps Passed', d.stepCounts.PASSED, '#22c55e'],
          ['Steps Failed', d.stepCounts.FAILED, '#ef4444'],
          ['Tests Total',  d.allTests.length, '#06b6d4'],
          ['Open Defects', openPunch, openPunch > 0 ? '#ef4444' : '#22c55e'],
          ['Training Recs', d.training.length, '#8b5cf6'],
        ].map(([label, val, col]) => `
          <div class="card" style="padding:.75rem;text-align:center">
            <div style="font-size:1.6rem;font-weight:800;color:${col}">${val}</div>
            <div style="font-size:.75rem;color:var(--color-text-muted);font-weight:600;text-transform:uppercase;letter-spacing:.03em">${label}</div>
          </div>`).join('')}
      </div>

      <!-- Report cards -->
      ${!reports.length
        ? `<div class="empty-state">
             <p>No handover reports yet for this project.</p>
             ${canEdit ? `<button class="btn btn-primary" style="margin-top:.75rem" data-csp-onclick="ViewHandoverReport.openCreateModal('${projectId}')">+ Create First Report</button>` : ''}
           </div>`
        : `<div style="display:flex;flex-direction:column;gap:.75rem">${reportCards}</div>`}
    `);
  }

  /* ── Modal: create ────────────────────────────────────────────────────── */

  function openCreateModal(projectId) {
    if (!canEditReports()) { toast('You do not have permission to change handover reports', 'danger'); return; }
    const project = Projects.find(projectId);
    Modal.open('Create Handover Report', `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
        <div style="grid-column:1/-1">
          <label for="hdr-title" class="form-label">Report Title *</label>
          <input type="text" id="hdr-title" class="form-input" placeholder="e.g. Project Completion Handover Report"
                 value="${project ? 'Handover Report — ' + project.projectCode : ''}">
        </div>
        <div>
          <label for="hdr-rev" class="form-label">Revision</label>
          <select id="hdr-rev" class="form-input">
            ${REVISIONS.map(r => `<option value="${r}">${r}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="hdr-gendate" class="form-label">Generated Date</label>
          <input type="date" id="hdr-gendate" class="form-input" value="${todayStr()}">
        </div>
        <div>
          <label for="hdr-custname" class="form-label">Customer Name</label>
          <input type="text" id="hdr-custname" class="form-input" value="${project?.clientName || ''}">
        </div>
        <div>
          <label for="hdr-custrep" class="form-label">Customer Rep Name</label>
          <input type="text" id="hdr-custrep" class="form-input">
        </div>
        <div>
          <label for="hdr-mfrrep" class="form-label">Manufacturer Rep Name</label>
          <input type="text" id="hdr-mfrrep" class="form-input">
        </div>
        <div>
          <label for="hdr-tpirep" class="form-label">3rd Party Inspector Name</label>
          <input type="text" id="hdr-tpirep" class="form-input">
        </div>
        <div style="grid-column:1/-1">
          <label for="hdr-remarks" class="form-label">Remarks / Notes</label>
          <textarea id="hdr-remarks" class="form-input" rows="3"></textarea>
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewHandoverReport.createReport('${projectId}')">Create Report</button>
      </div>
    `, 'lg');
  }

  /* ── Modal: edit ──────────────────────────────────────────────────────── */

  function openEditModal(reportId, projectId) {
    if (!canEditReports()) { toast('You do not have permission to change handover reports', 'danger'); return; }
    const r = DB.find('handoverReports', reportId);
    if (!r) { toast('Report not found', 'danger'); return; }
    if (r.status === 'SIGNED') { toast('Signed reports cannot be edited', 'danger'); return; }

    Modal.open('Edit Handover Report', `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
        <div style="grid-column:1/-1">
          <label for="hdr-title" class="form-label">Report Title *</label>
          <input type="text" id="hdr-title" class="form-input" value="${r.reportTitle || ''}">
        </div>
        <div>
          <label for="hdr-rev" class="form-label">Revision</label>
          <select id="hdr-rev" class="form-input">
            ${REVISIONS.map(rev => `<option value="${rev}" ${r.revision === rev ? 'selected' : ''}>${rev}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="hdr-gendate" class="form-label">Generated Date</label>
          <input type="date" id="hdr-gendate" class="form-input" value="${r.generatedDate || todayStr()}">
        </div>
        <div>
          <label for="hdr-custname" class="form-label">Customer Name</label>
          <input type="text" id="hdr-custname" class="form-input" value="${r.customerName || ''}">
        </div>
        <div>
          <label for="hdr-custrep" class="form-label">Customer Rep Name</label>
          <input type="text" id="hdr-custrep" class="form-input" value="${r.customerRepName || ''}">
        </div>
        <div>
          <label for="hdr-custsign" class="form-label">Customer Sign Date</label>
          <input type="date" id="hdr-custsign" class="form-input" value="${r.customerSignDate || ''}">
        </div>
        <div>
          <label for="hdr-mfrrep" class="form-label">Manufacturer Rep Name</label>
          <input type="text" id="hdr-mfrrep" class="form-input" value="${r.mfrRepName || ''}">
        </div>
        <div>
          <label for="hdr-mfrsign" class="form-label">Manufacturer Sign Date</label>
          <input type="date" id="hdr-mfrsign" class="form-input" value="${r.mfrSignDate || ''}">
        </div>
        <div>
          <label for="hdr-tpirep" class="form-label">3rd Party Inspector Name</label>
          <input type="text" id="hdr-tpirep" class="form-input" value="${r.tpiRepName || ''}">
        </div>
        <div>
          <label for="hdr-tpisign" class="form-label">3rd Party Sign Date</label>
          <input type="date" id="hdr-tpisign" class="form-input" value="${r.tpiSignDate || ''}">
        </div>
        <div style="grid-column:1/-1">
          <label for="hdr-remarks" class="form-label">Remarks / Notes</label>
          <textarea id="hdr-remarks" class="form-input" rows="3">${r.remarks || ''}</textarea>
        </div>
        <div style="grid-column:1/-1">
          <label class="form-label">O&amp;M Manual Checklist</label>
          <div id="hdr-om-list" style="display:flex;flex-direction:column;gap:.4rem;margin-bottom:.4rem">
            ${(r.omManualChecklist || []).map((item, idx) => `
              <label style="display:flex;align-items:center;gap:.5rem;font-size:.88rem">
                <input type="checkbox" ${item.checked ? 'checked' : ''} data-csp-onchange="ViewHandoverReport._toggleOmItem(${idx})"> ${item.item}
              </label>`).join('')}
          </div>
          <div style="display:flex;gap:.5rem">
            <input type="text" id="hdr-om-new" class="form-input" placeholder="Add checklist item..." style="flex:1">
            <button class="btn btn-sm btn-outline" data-csp-onclick="ViewHandoverReport._addOmItem('${reportId}','${projectId}')">Add</button>
          </div>
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewHandoverReport.updateReport('${reportId}','${projectId}')">Save Changes</button>
      </div>
    `, 'lg');
    // stash checklist in module state for editing
    _omChecklist = JSON.parse(JSON.stringify(r.omManualChecklist || []));
  }

  /* ── O&M checklist helpers ────────────────────────────────────────────── */

  let _omChecklist = [];

  function _toggleOmItem(idx) {
    if (_omChecklist[idx]) _omChecklist[idx].checked = !_omChecklist[idx].checked;
  }

  function _addOmItem(reportId, projectId) {
    const input = document.getElementById('hdr-om-new');
    const val   = input?.value?.trim();
    if (!val) return;
    _omChecklist.push({ item: val, checked: false });
    input.value = '';
    const list = document.getElementById('hdr-om-list');
    if (list) {
      const idx = _omChecklist.length - 1;
      const div = document.createElement('label');
      div.style.cssText = 'display:flex;align-items:center;gap:.5rem;font-size:.88rem';
      div.innerHTML = `<input type="checkbox" data-csp-onchange="ViewHandoverReport._toggleOmItem(${idx})"> ${val}`;
      list.appendChild(div);
    }
  }

  /* ── CRUD ─────────────────────────────────────────────────────────────── */

  function createReport(projectId) {
    if (!canEditReports()) { toast('You do not have permission to change handover reports', 'danger'); return; }
    const title = document.getElementById('hdr-title')?.value?.trim();
    if (!title) { toast('Report title is required', 'danger'); return; }

    const actor = Auth.currentUser();
    const id    = uid();
    const rec   = {
      id,
      reportNo:        nextCode(),
      projectId,
      generatedById:     actor?.id,
      generatedDate:     document.getElementById('hdr-gendate')?.value || todayStr(),
      reportTitle:       title,
      revision:          document.getElementById('hdr-rev')?.value || 'A',
      status:            'DRAFT',
      customerName:      document.getElementById('hdr-custname')?.value?.trim() || '',
      customerRepName:   document.getElementById('hdr-custrep')?.value?.trim() || '',
      customerSignDate:  null,
      mfrRepName:        document.getElementById('hdr-mfrrep')?.value?.trim() || '',
      mfrSignDate:       null,
      tpiRepName:        document.getElementById('hdr-tpirep')?.value?.trim() || '',
      tpiSignDate:       null,
      omManualChecklist: _getDefaultOmChecklist(),
      remarks:           document.getElementById('hdr-remarks')?.value?.trim() || '',
      createdAt:         now(),
      updatedAt:         now(),
    };

    DB.insert('handoverReports', rec);
    DB.audit(actor?.id, 'handoverReport', id, 'CREATE', null, rec);
    Modal.close();
    toast('Handover report created', 'success');
    renderForProject(projectId);
  }

  function _getDefaultOmChecklist() {
    return [
      { item: 'Transformer O&M Manual', checked: false },
      { item: 'OLTC Manual', checked: false },
      { item: 'Buchholz Relay Manual', checked: false },
      { item: 'Control Panel Wiring Diagram', checked: false },
      { item: 'Protection Relay Settings Sheet', checked: false },
      { item: 'Test & Commissioning Report', checked: false },
      { item: 'Factory Acceptance Test (FAT) Report', checked: false },
      { item: 'As-Built Drawings', checked: false },
      { item: 'Spare Parts List', checked: false },
    ];
  }

  function updateReport(reportId, projectId) {
    if (!canEditReports()) { toast('You do not have permission to change handover reports', 'danger'); return; }
    const title = document.getElementById('hdr-title')?.value?.trim();
    if (!title) { toast('Report title is required', 'danger'); return; }

    const actor = Auth.currentUser();
    const prev  = DB.find('handoverReports', reportId);
    if (!prev) { toast('Report not found', 'danger'); return; }
    if (prev.status === 'SIGNED') { toast('Signed reports cannot be edited', 'danger'); return; }
    const patch = {
      reportTitle:      title,
      revision:         document.getElementById('hdr-rev')?.value || prev.revision,
      generatedDate:    document.getElementById('hdr-gendate')?.value || prev.generatedDate,
      customerName:     document.getElementById('hdr-custname')?.value?.trim() || '',
      customerRepName:  document.getElementById('hdr-custrep')?.value?.trim() || '',
      customerSignDate: document.getElementById('hdr-custsign')?.value || null,
      mfrRepName:       document.getElementById('hdr-mfrrep')?.value?.trim() || '',
      mfrSignDate:      document.getElementById('hdr-mfrsign')?.value || null,
      tpiRepName:       document.getElementById('hdr-tpirep')?.value?.trim() || '',
      tpiSignDate:      document.getElementById('hdr-tpisign')?.value || null,
      omManualChecklist: _omChecklist,
      remarks:          document.getElementById('hdr-remarks')?.value?.trim() || '',
      updatedAt:        now(),
    };

    DB.update('handoverReports', reportId, patch);
    DB.audit(actor?.id, 'handoverReport', reportId, 'UPDATE', prev, patch);
    Modal.close();
    toast('Report updated', 'success');
    renderForProject(projectId);
  }

  function updateStatus(reportId, newStatus, projectId) {
    if (!canEditReports()) { toast('You do not have permission to change handover reports', 'danger'); return; }
    const labels = { FINAL: 'Mark this report as FINAL?', SIGNED: 'Mark this report as SIGNED? This is the final state.' };
    Modal.confirmDanger('Confirm Status Change', labels[newStatus] || `Set status to ${newStatus}?`, () => {
      const actor = Auth.currentUser();
      const prev  = DB.find('handoverReports', reportId);
      DB.update('handoverReports', reportId, { status: newStatus, updatedAt: now() });
      DB.audit(actor?.id, 'handoverReport', reportId, 'STATUS_CHANGE', { status: prev.status }, { status: newStatus });
      toast(`Report marked as ${newStatus}`, 'success');
      renderForProject(projectId);
    }, 'Confirm');
  }

  function deleteReport(reportId, projectId) {
    if (!canEditReports()) { toast('You do not have permission to change handover reports', 'danger'); return; }
    Modal.confirmDanger('Delete Handover Report', 'Delete this handover report? This cannot be undone.', () => {
      const actor = Auth.currentUser();
      const prev  = DB.find('handoverReports', reportId);
      DB.delete('handoverReports', reportId);
      DB.audit(actor?.id, 'handoverReport', reportId, 'DELETE', prev, null);
      toast('Report deleted', 'success');
      renderForProject(projectId);
    });
  }

  /* ── Generate Preview ─────────────────────────────────────────────────── */

  function generatePreview(reportId, projectId) {
    const r = DB.find('handoverReports', reportId);
    if (!r) { toast('Report not found', 'danger'); return; }
    const project = Projects.find(projectId || r.projectId);
    if (!project) { toast('Project not found', 'danger'); return; }

    const d = sectionData(project.id);

    /* Section 2 — Transformer register */
    const txRows = d.txs.map(t => `<tr>
      <td>${t.serialNumber || '—'}</td>
      <td>${t.manufacturer || t.make || '—'}</td>
      <td>${t.mvaRating ? t.mvaRating + ' MVA' : '—'}</td>
      <td>${(t.kvPrimary && t.kvSecondary) ? t.kvPrimary + '/' + t.kvSecondary + ' kV' : '—'}</td>
      <td>${t.vectorGroup || '—'}</td>
      <td>${t.coolingType || '—'}</td>
      <td>${t.manufactureYear || t.yearOfMfr || '—'}</td>
    </tr>`).join('') || '<tr><td colspan="7">No transformers registered</td></tr>';

    /* Section 3 — Work orders */
    const woRows = d.wos.map(w => `<tr>
      <td>${w.workOrderCode || '—'}</td>
      <td>${w.woType || w.type || '—'}</td>
      <td>${statusCellText(w.status)}</td>
      <td>${_fmtDate(w.plannedStartDate || w.scheduledDate)}</td>
      <td>${_fmtDate(w.completedDate)}</td>
    </tr>`).join('') || '<tr><td colspan="5">No work orders</td></tr>';

    /* Section 4 — Commissioning steps per WO */
    const csWoRows = d.wos.map(w => {
      const steps = d.allSteps.filter(s => s.workOrderId === w.id);
      const pass  = steps.filter(s => s.status === 'PASSED').length;
      const fail  = steps.filter(s => s.status === 'FAILED').length;
      const pend  = steps.length - pass - fail;
      return `<tr><td>${w.workOrderCode}</td><td>${steps.length}</td>
        <td style="color:#22c55e;font-weight:600">${pass}</td>
        <td style="color:#ef4444;font-weight:600">${fail}</td>
        <td style="color:#f59e0b;font-weight:600">${pend}</td></tr>`;
    }).join('') || '<tr><td colspan="5">No work orders</td></tr>';

    /* Section 5 — Test records */
    const testSummaryRows = [
      ['BDV (Breakdown Voltage)', d.bdvCount, d.allTests.filter(t => t.testType === 'BDV' && t.resultStatus === 'PASS').length],
      ['IR (Insulation Resistance)', d.irCount, d.allTests.filter(t => t.testType === 'IR' && t.resultStatus === 'PASS').length],
      ['DGA (Dissolved Gas Analysis)', d.dgaCount, d.allTests.filter(t => t.testType === 'DGA' && t.resultStatus === 'PASS').length],
      ['All Other Tests', d.allTests.length - d.bdvCount - d.irCount - d.dgaCount,
        d.allTests.filter(t => !['BDV','IR','DGA'].includes(t.testType) && t.resultStatus === 'PASS').length],
    ].map(([type, total, pass]) => `<tr><td>${type}</td><td>${total}</td>
      <td style="color:#22c55e;font-weight:600">${pass}</td>
      <td style="color:#ef4444;font-weight:600">${total - pass}</td></tr>`).join('');

    /* Section 6 — Punch items */
    const punchRows = d.punch.map(p => `<tr>
      <td>${p.punchCode || p.id}</td>
      <td>${p.description || '—'}</td>
      <td>${p.priority || p.severity || '—'}</td>
      <td>${p.raisedByName || userName(p.raisedById) || '—'}</td>
      <td>${_fmtDate(p.targetDate)}</td>
    </tr>`).join('') || '<tr><td colspan="5" style="color:#22c55e">No open defects / punch items</td></tr>';

    /* Section 7 — Warranty */
    const dlpByTx = {};
    d.warranty.forEach(w => {
      if (w.transformerId && w.dlpEndDate && (!dlpByTx[w.transformerId] || w.dlpEndDate < dlpByTx[w.transformerId])) dlpByTx[w.transformerId] = w.dlpEndDate;
    });
    const txWarrantyRows = d.txs.map(t => `<tr>
      <td>${t.serialNumber || t.id}</td>
      <td>${_fmtDate(t.warrantyExpiry || t.warrantyExpiryDate)}</td>
      <td>${_fmtDate(dlpByTx[t.id])}</td>
    </tr>`).join('') || '<tr><td colspan="3">—</td></tr>';

    const warrantyClaimRows = d.warranty.map(w => `<tr>
      <td>${w.claimCode || w.id}</td>
      <td>${w.defectDescription || w.description || '—'}</td>
      <td>${w.status || '—'}</td>
      <td>${_fmtDate(w.raisedDate || w.submittedDate)}</td>
    </tr>`).join('') || '<tr><td colspan="4">No warranty claims on record</td></tr>';

    /* Section 8 — Spare parts */
    const spareRows = d.spares.map(s => `<tr>
      <td>${s.partCode || '—'}</td>
      <td>${s.partName || s.description || '—'}</td>
      <td>${s.category || '—'}</td>
      <td style="text-align:right">${s.stockQty ?? s.currentStock ?? s.quantity ?? 0}</td>
      <td>${s.unit || 'nos'}</td>
    </tr>`).join('') || '<tr><td colspan="5">No spare parts recorded for this project</td></tr>';

    /* Section 9 — O&M manuals */
    const omRows = (r.omManualChecklist || []).map(item => `<tr>
      <td style="text-align:center">${item.checked ? '&#10003;' : '&#9633;'}</td>
      <td>${item.item}</td>
      <td>${item.checked ? 'Handed Over' : 'Pending'}</td>
    </tr>`).join('') || '<tr><td colspan="3">No checklist items defined</td></tr>';

    /* Section 10 — Training */
    const trainingRows = d.training.map(t => {
      const course = DB.find('trainingCourses', t.courseId) || {};
      return `<tr>
      <td>${course.courseCode || t.certificateRef || t.certificateNo || t.id}</td>
      <td>${course.title || course.name || '—'}</td>
      <td>${userName(t.userId)}</td>
      <td>${_fmtDate(t.completedAt || t.trainingDate)}</td>
      <td>${t.status || '—'}</td>
    </tr>`;
    }).join('') || '<tr><td colspan="5">No training records for this project team</td></tr>';

    /* Signature block */
    const sigBlock = (label, name, date) => `
      <td style="padding:16px;text-align:center;border:1px solid #d1d5db;width:33.3%">
        <div style="font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:.05em;margin-bottom:32px">${label}</div>
        <div style="border-top:1px solid #374151;margin:0 16px;padding-top:6px">
          <div style="font-size:11px;font-weight:600">${name || '___________________________'}</div>
          <div style="font-size:10px;color:#6b7280;margin-top:4px">Date: ${date ? _fmtDate(date) : '_______________'}</div>
        </div>
      </td>`;

    const win = window.open('', '_blank');
    // A blocked pop-up returned null and the next line threw, so the button
    // appeared to do nothing at all. Tell the user what happened.
    if (!win) { toast('Pop-up blocked — please allow pop-ups for this site and try again', 'warning'); return; }
    win.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8">
      <title>${r.reportNo} — ${r.reportTitle}</title>
      <style>
        *{box-sizing:border-box;margin:0;padding:0}
        body{font-family:Arial,sans-serif;font-size:11px;color:#1a1a1a;background:#fff;padding:0}
        .page{width:210mm;min-height:297mm;margin:0 auto;padding:18mm 18mm 14mm;background:#fff}
        h1{font-size:18px;font-weight:800;margin-bottom:4px}
        h2{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:#1a1a1a;
           margin:20px 0 6px;padding:4px 0 4px 8px;border-left:4px solid #1a1a1a;background:#f8fafc}
        h3{font-size:11px;font-weight:700;margin:12px 0 4px}
        table{width:100%;border-collapse:collapse;margin-bottom:10px;font-size:10px}
        th{background:#1a1a1a;color:#fff;padding:5px 8px;text-align:left;font-size:10px;font-weight:700}
        td{padding:4px 8px;border-bottom:1px solid #e5e7eb;vertical-align:top}
        tr:nth-child(even) td{background:#f9fafb}
        .header-bar{border-bottom:3px double #1a1a1a;margin-bottom:16px;padding-bottom:12px;display:flex;justify-content:space-between;align-items:flex-end}
        .header-left{flex:1}
        .header-right{text-align:right;font-size:10px;color:#6b7280}
        .cover-meta{display:flex;gap:24px;margin:12px 0 18px;flex-wrap:wrap}
        .cover-meta-item{font-size:10px;color:#4b5563}
        .cover-meta-item strong{color:#1a1a1a;font-size:11px}
        .status-badge{display:inline-block;padding:3px 10px;border-radius:99px;font-size:10px;font-weight:700}
        .badge-draft{background:#f1f5f9;color:#475569;border:1px solid #cbd5e1}
        .badge-final{background:#fef3c7;color:#92400e;border:1px solid #fcd34d}
        .badge-signed{background:#dcfce7;color:#166534;border:1px solid #86efac}
        .section-num{display:inline-block;background:#1a1a1a;color:#fff;font-size:9px;font-weight:800;
                     border-radius:3px;padding:1px 5px;margin-right:5px}
        .sig-table{width:100%;border-collapse:collapse;margin-top:24px}
        .no-issues{color:#166534;font-weight:600}
        @media print{
          body{padding:0}
          .page{padding:14mm 14mm 12mm;width:100%;min-height:auto}
          .no-print{display:none}
        }
      </style>
    </head><body>
    <div class="page">

      <!-- Letterhead -->
      <div class="header-bar">
        <div class="header-left">
          <div style="font-size:22px;font-weight:900;letter-spacing:-.5px;color:#1a1a1a">TRANSFORMER FSP</div>
          <div style="font-size:10px;color:#6b7280;margin-top:2px">Field Service Platform · Engineering Handover Document</div>
        </div>
        <div class="header-right">
          <div><strong>${r.reportNo}</strong> &nbsp;Rev ${r.revision}</div>
          <div>Generated: ${_fmtDate(r.generatedDate)}</div>
          <div>
            <span class="status-badge ${r.status === 'SIGNED' ? 'badge-signed' : r.status === 'FINAL' ? 'badge-final' : 'badge-draft'}">${r.status}</span>
          </div>
        </div>
      </div>

      <!-- Title -->
      <h1>${r.reportTitle || 'Project Handover Report'}</h1>
      <div class="cover-meta">
        <div class="cover-meta-item"><div>Project Code</div><strong>${project.projectCode}</strong></div>
        <div class="cover-meta-item"><div>Project Title</div><strong>${project.title || '—'}</strong></div>
        <div class="cover-meta-item"><div>Client / Customer</div><strong>${r.customerName || project.clientName || '—'}</strong></div>
        <div class="cover-meta-item"><div>Substation</div><strong>${project.substationName || '—'}</strong></div>
        <div class="cover-meta-item"><div>Voltage Level</div><strong>${project.voltageClass || project.voltageLevel || '—'}</strong></div>
        <div class="cover-meta-item"><div>Contract Ref</div><strong>${project.contractRef || project.contractNumber || '—'}</strong></div>
      </div>

      <!-- Section 1 -->
      <h2><span class="section-num">1</span> Project Summary</h2>
      <table>
        <tbody>
          <tr><td style="font-weight:600;width:200px">Project Status</td><td>${project.status || '—'}</td>
              <td style="font-weight:600;width:200px">Start Date</td><td>${_fmtDate(project.mobilisationDate || project.contractedDate || project.startDate)}</td></tr>
          <tr><td style="font-weight:600">Planned End Date</td><td>${_fmtDate(project.targetDate || project.plannedEndDate || project.endDate)}</td>
              <td style="font-weight:600">Actual End Date</td><td>${_fmtDate(project.completionDate || project.actualEndDate)}</td></tr>
          <tr><td style="font-weight:600">Project Manager</td><td>${userName(project.managerId || project.projectManagerId)}</td>
              <td style="font-weight:600">Safety Officer</td><td>${userName(project.safetyOfficerId)}</td></tr>
          <tr><td style="font-weight:600" colspan="1">Description</td><td colspan="3">${project.description || '—'}</td></tr>
        </tbody>
      </table>

      <!-- Section 2 -->
      <h2><span class="section-num">2</span> Transformer Register</h2>
      <table>
        <thead><tr>
          <th>Serial Number</th><th>Manufacturer</th><th>Rating</th>
          <th>Voltage</th><th>Vector Group</th><th>Cooling</th><th>Mfr Date</th>
        </tr></thead>
        <tbody>${txRows}</tbody>
      </table>

      <!-- Section 3 -->
      <h2><span class="section-num">3</span> Work Orders Summary</h2>
      <table>
        <thead><tr><th>WO Code</th><th>Type</th><th>Status</th><th>Start Date</th><th>Completion Date</th></tr></thead>
        <tbody>${woRows}</tbody>
      </table>

      <!-- Section 4 -->
      <h2><span class="section-num">4</span> Commissioning Steps Summary</h2>
      <table>
        <thead><tr><th>Work Order</th><th>Total Steps</th><th>Passed</th><th>Failed</th><th>Pending</th></tr></thead>
        <tbody>${csWoRows}</tbody>
      </table>

      <!-- Section 5 -->
      <h2><span class="section-num">5</span> Test Records Summary</h2>
      <table>
        <thead><tr><th>Test Type</th><th>Total</th><th>Pass</th><th>Fail</th></tr></thead>
        <tbody>${testSummaryRows}</tbody>
      </table>

      <!-- Section 6 -->
      <h2><span class="section-num">6</span> Open Defects / Punch Items</h2>
      ${d.punch.length === 0
        ? `<p class="no-issues" style="font-size:11px;margin-bottom:10px">&#10003; No open defects or punch items — all items closed.</p>`
        : `<table>
            <thead><tr><th>Punch Code</th><th>Description</th><th>Severity</th><th>Raised By</th><th>Target Date</th></tr></thead>
            <tbody>${punchRows}</tbody>
          </table>`}

      <!-- Section 7 -->
      <h2><span class="section-num">7</span> Warranty &amp; Defects Liability Period</h2>
      <h3>Transformer Warranty &amp; DLP Dates</h3>
      <table>
        <thead><tr><th>Serial Number</th><th>Warranty Expiry</th><th>DLP Expiry</th></tr></thead>
        <tbody>${txWarrantyRows}</tbody>
      </table>
      <h3>Warranty Claims on Record</h3>
      <table>
        <thead><tr><th>Claim Code</th><th>Description</th><th>Status</th><th>Submitted</th></tr></thead>
        <tbody>${warrantyClaimRows}</tbody>
      </table>

      <!-- Section 8 -->
      <h2><span class="section-num">8</span> Spare Parts Handed Over</h2>
      <table>
        <thead><tr><th>Part Code</th><th>Part Name</th><th>Category</th><th style="text-align:right">Qty</th><th>Unit</th></tr></thead>
        <tbody>${spareRows}</tbody>
      </table>

      <!-- Section 9 -->
      <h2><span class="section-num">9</span> O&amp;M Manuals Checklist</h2>
      <table>
        <thead><tr><th style="width:40px;text-align:center">&#10003;</th><th>Document / Manual</th><th>Status</th></tr></thead>
        <tbody>${omRows}</tbody>
      </table>

      <!-- Section 10 -->
      <h2><span class="section-num">10</span> Training Completion</h2>
      <table>
        <thead><tr><th>Code</th><th>Topic</th><th>Attendee</th><th>Date</th><th>Status</th></tr></thead>
        <tbody>${trainingRows}</tbody>
      </table>

      <!-- Section 11 — Signatories -->
      <h2><span class="section-num">11</span> Signatories &amp; Acceptance</h2>
      <p style="font-size:10px;color:#4b5563;margin-bottom:12px">
        By signing below, the parties confirm that the project has been completed to the agreed scope and specification,
        all outstanding items have been resolved or formally documented, and the asset is hereby handed over for operation.
      </p>
      <table class="sig-table">
        <tbody><tr>
          ${sigBlock('Manufacturer / Contractor', r.mfrRepName, r.mfrSignDate)}
          ${sigBlock('Customer Representative', r.customerRepName, r.customerSignDate)}
          ${sigBlock('Third Party Inspector (TPI)', r.tpiRepName, r.tpiSignDate)}
        </tr></tbody>
      </table>

      ${r.remarks ? `<div style="margin-top:16px;padding:10px;border:1px solid #e2e8f0;border-radius:4px;font-size:10px;color:#374151">
        <strong>Remarks:</strong> ${r.remarks}
      </div>` : ''}

      <div style="margin-top:24px;border-top:1px solid #e2e8f0;padding-top:8px;font-size:9px;color:#9ca3af;display:flex;justify-content:space-between">
        <span>${r.reportNo} Rev ${r.revision} — ${r.reportTitle}</span>
        <span>Generated by Transformer FSP · ${_fmtDate(r.generatedDate)}</span>
      </div>
    </div>

    <div class="no-print" style="text-align:center;padding:16px;background:#f8fafc">
      <button data-csp-onclick="window.print()"
        style="padding:10px 24px;background:#1a1a1a;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:13px;font-weight:600;margin-right:8px">
        Print / Save as PDF
      </button>
      <button data-csp-onclick="window.close()"
        style="padding:10px 24px;background:#e2e8f0;color:#374151;border:none;border-radius:6px;cursor:pointer;font-size:13px">
        Close
      </button>
    </div>
    </body></html>`);
    win.document.close();
  }

  function statusCellText(st) { return st || '—'; }

  /* ── Public API ───────────────────────────────────────────────────────── */

  return {
    render,
    openCreateModal,
    openEditModal,
    createReport,
    updateReport,
    generatePreview,
    updateStatus,
    deleteReport,
    _toggleOmItem,
    _addOmItem,
  };

})();
