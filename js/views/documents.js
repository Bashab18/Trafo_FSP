/**
 * views/documents.js — Document Register
 *
 * Metadata register for drawings, datasheets, certificates, and all
 * project documentation with revision control. No actual file storage —
 * metadata and file references only.
 *
 * Table: documents
 * Fields: id, docCode, title, docType, projectId, workOrderId,
 *         revision, status, preparedById, reviewedById, approvedById,
 *         issueDate, description, fileReference, tags,
 *         createdAt, updatedAt
 */

const ViewDocuments = (() => {

  /* ── Constants ────────────────────────────────────────────────────────── */
  const DOC_TYPES = [
    'DRAWING', 'DATASHEET', 'TEST_CERTIFICATE', 'MANUAL',
    'PROCEDURE', 'STANDARD', 'REPORT', 'CONTRACT', 'CORRESPONDENCE', 'OTHER',
  ];

  const DOC_STATUSES = ['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'SUPERSEDED', 'OBSOLETE'];

  const TYPE_META = {
    DRAWING:          { icon: '📐', label: 'Drawing' },
    DATASHEET:        { icon: '📊', label: 'Datasheet' },
    TEST_CERTIFICATE: { icon: '🏆', label: 'Test Certificate' },
    MANUAL:           { icon: '📖', label: 'Manual' },
    PROCEDURE:        { icon: '📋', label: 'Procedure' },
    STANDARD:         { icon: '⚖️', label: 'Standard' },
    REPORT:           { icon: '📄', label: 'Report' },
    CONTRACT:         { icon: '🤝', label: 'Contract' },
    CORRESPONDENCE:   { icon: '✉️', label: 'Correspondence' },
    OTHER:            { icon: '📁', label: 'Other' },
  };

  /* ── Current tab state ────────────────────────────────────────────────── */
  let _activeTab = 'all';

  /* ── Data helpers ─────────────────────────────────────────────────────── */
  function allDocs() {
    return DB.all('documents').sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  function nextDocNumber() {
    const docs  = DB.all('documents');
    const codes = new Set(docs.map(d => d.docCode));
    let num = docs.reduce((max, d) => {
      const m = /(\d+)$/.exec(String(d.docCode || ''));
      return m ? Math.max(max, parseInt(m[1], 10)) : max;
    }, 0) + 1;
    while (codes.has(`DOC-${String(num).padStart(3, '0')}`)) num++;
    return `DOC-${String(num).padStart(3, '0')}`;
  }

  function tagsText(d) {
    return Array.isArray(d.tags) ? d.tags.join(', ') : String(d.tags || '');
  }

  const WRITE_ROLES    = ['ADMIN', 'SERVICE_MANAGER', 'PLANT_HEAD', 'MANUFACTURER_ENGINEER', 'QA_INSPECTOR', 'SAFETY_OFFICER', 'THIRD_PARTY_INSPECTOR'];
  const APPROVER_ROLES = ['ADMIN', 'SERVICE_MANAGER', 'PLANT_HEAD'];
  function canWrite()    { return Auth.can(WRITE_ROLES); }
  function isApprover()  { return Auth.can(APPROVER_ROLES); }

  function userName(id) {
    if (!id) return '—';
    const u = DB.find('users', id);
    return u ? u.fullName : '—';
  }

  /* ── Status badge ─────────────────────────────────────────────────────── */
  function statusBadge(status) {
    const map = {
      DRAFT:        'badge-outline',
      UNDER_REVIEW: 'badge-warning',
      APPROVED:     'badge-success',
      SUPERSEDED:   'badge-info',
      OBSOLETE:     'badge-outline',
    };
    const cls   = map[status] || 'badge-outline';
    const style = status === 'OBSOLETE' ? ' style="text-decoration:line-through;color:var(--color-text-muted)"' : '';
    return `<span class="badge ${cls}"${style}>${status.replace('_', ' ')}</span>`;
  }

  /* ── Type icon + label ────────────────────────────────────────────────── */
  function typeCell(docType) {
    const m = TYPE_META[docType] || TYPE_META.OTHER;
    return `${m.icon} <span style="font-size:.8125rem">${m.label}</span>`;
  }

  /* ── KPI row ──────────────────────────────────────────────────────────── */
  function kpiRow(docs) {
    const total       = docs.length;
    const approved    = docs.filter(d => d.status === 'APPROVED').length;
    const draft       = docs.filter(d => d.status === 'DRAFT').length;
    const underReview = docs.filter(d => d.status === 'UNDER_REVIEW').length;

    return `
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin-bottom:1.25rem">
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700">${total}</div>
          <div style="font-size:.8125rem;color:var(--color-text-muted)">Total Documents</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-success)">${approved}</div>
          <div style="font-size:.8125rem;color:var(--color-text-muted)">Approved</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-text-muted)">${draft}</div>
          <div style="font-size:.8125rem;color:var(--color-text-muted)">Draft</div>
        </div>
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.75rem;font-weight:700;color:var(--color-warning)">${underReview}</div>
          <div style="font-size:.8125rem;color:var(--color-text-muted)">Under Review</div>
        </div>
      </div>`;
  }

  /* ── Full document table rows ─────────────────────────────────────────── */
  function docTableRows(docs) {
    if (docs.length === 0) {
      return `<tr><td colspan="9">
        <div class="empty-state"><p>No documents found</p></div>
      </td></tr>`;
    }
    return docs.map(d => {
      const proj   = d.projectId   ? Projects.find(d.projectId)       : null;
      const fileRef = d.fileReference
        ? `<span class="font-mono" style="font-size:.75rem;color:var(--color-text-muted)">${d.fileReference}</span>`
        : '<span style="color:var(--color-text-muted)">—</span>';

      return `<tr>
        <td class="font-mono" style="white-space:nowrap;font-size:.8rem">${d.docCode}</td>
        <td style="white-space:nowrap">${typeCell(d.docType)}</td>
        <td>
          <div style="font-weight:600">${d.title}</div>
          ${tagsText(d) ? `<div style="font-size:.75rem;color:var(--color-text-muted);margin-top:.15rem">${tagsText(d)}</div>` : ''}
        </td>
        <td style="text-align:center;font-weight:700">${d.revision || '—'}</td>
        <td style="font-size:.8125rem">${proj ? proj.title : '<span style="color:var(--color-text-muted)">—</span>'}</td>
        <td>${statusBadge(d.status)}</td>
        <td style="font-size:.8125rem;white-space:nowrap">${fmtDate(d.issueDate)}</td>
        <td>${fileRef}</td>
        <td>
          ${canWrite() ? `<div style="display:flex;gap:.35rem;flex-wrap:nowrap">
            <button class="btn btn-outline btn-sm" data-csp-onclick="ViewDocuments.openEditModal('${d.id}')">${iconEdit()} Edit</button>
            <button class="btn btn-danger btn-sm" data-csp-onclick="ViewDocuments.deleteDocument('${d.id}')">${iconTrash()}</button>
          </div>` : ''}
        </td>
      </tr>`;
    }).join('');
  }

  /* ── Mini table for grouped views ────────────────────────────────────── */
  function miniTable(docs) {
    if (docs.length === 0) {
      return `<div style="padding:.75rem 1rem;color:var(--color-text-muted);font-size:.8125rem">No documents</div>`;
    }
    return `<table class="data-table" style="margin:0">
      <thead><tr>
        <th>Doc #</th><th>Type</th><th>Title</th><th>Rev</th><th>Status</th><th>Issue Date</th>
      </tr></thead>
      <tbody>
        ${docs.map(d => `<tr>
          <td class="font-mono" style="font-size:.8rem">${d.docCode}</td>
          <td style="white-space:nowrap">${typeCell(d.docType)}</td>
          <td style="font-weight:600">${d.title}</td>
          <td style="text-align:center;font-weight:700">${d.revision || '—'}</td>
          <td>${statusBadge(d.status)}</td>
          <td style="font-size:.8125rem;white-space:nowrap">${fmtDate(d.issueDate)}</td>
        </tr>`).join('')}
      </tbody>
    </table>`;
  }

  /* ── Tab HTML ─────────────────────────────────────────────────────────── */
  function tabBarHtml(active) {
    const tabs = [
      { key: 'all',     label: 'All Documents' },
      { key: 'project', label: 'By Project' },
      { key: 'type',    label: 'By Type' },
    ];
    return `<div class="tab-bar" style="margin-bottom:1.25rem">
      ${tabs.map(t =>
        `<div class="tab-item${active === t.key ? ' active' : ''}"
              data-csp-onclick="ViewDocuments.switchTab('${t.key}')">${t.label}</div>`
      ).join('')}
    </div>`;
  }

  /* ── Tab content: All Documents ──────────────────────────────────────── */
  function contentAll() {
    const docs = allDocs();
    return `
      ${kpiRow(docs)}
      <div style="margin-bottom:.75rem">
        <input id="doc-search" class="form-control" style="max-width:360px"
               placeholder="Search title, number, tags…"
               data-csp-oninput="ViewDocuments.filterDocuments(this.value)">
      </div>
      <div class="table-wrap">
        <table class="data-table" id="doc-table">
          <thead><tr>
            <th>Doc #</th><th>Type</th><th>Title</th><th style="text-align:center">Rev</th>
            <th>Project</th><th>Status</th><th>Issue Date</th><th>File Reference</th><th>Actions</th>
          </tr></thead>
          <tbody id="doc-tbody">
            ${docTableRows(docs)}
          </tbody>
        </table>
      </div>`;
  }

  /* ── Tab content: By Project ──────────────────────────────────────────── */
  function contentByProject() {
    const projects = Projects.all();
    const docs     = allDocs();
    const unlinked = docs.filter(d => !d.projectId);

    const groups = projects.map(p => {
      const pdocs = docs.filter(d => d.projectId === p.id);
      return { label: `${p.projectCode} — ${p.title}`, docs: pdocs };
    });
    if (unlinked.length > 0) {
      groups.push({ label: 'Not linked to a project', docs: unlinked });
    }

    if (groups.every(g => g.docs.length === 0)) {
      return `<div class="empty-state"><p>No documents in the register yet.</p>
        ${canWrite() ? `<button class="btn btn-primary" style="margin-top:.75rem"
          data-csp-onclick="ViewDocuments.openAddModal()">+ Add First Document</button>` : ''}
      </div>`;
    }

    return groups.map((g, i) => {
      if (g.docs.length === 0) return '';
      const panelId = `doc-proj-panel-${i}`;
      return `
        <div class="card" style="margin-bottom:.75rem;overflow:hidden">
          <div style="display:flex;align-items:center;justify-content:space-between;
                      padding:.85rem 1rem;cursor:pointer;user-select:none"
               data-csp-onclick="(function(el){el.classList.toggle('hidden');})(document.getElementById('${panelId}'))">
            <span style="font-weight:600">${g.label}</span>
            <span class="badge badge-info">${g.docs.length} doc${g.docs.length !== 1 ? 's' : ''}</span>
          </div>
          <div id="${panelId}">
            ${miniTable(g.docs)}
          </div>
        </div>`;
    }).join('');
  }

  /* ── Tab content: By Type ─────────────────────────────────────────────── */
  function contentByType() {
    const docs = allDocs();
    if (docs.length === 0) {
      return `<div class="empty-state"><p>No documents in the register yet.</p></div>`;
    }

    return DOC_TYPES.map((type, i) => {
      const tdocs = docs.filter(d => d.docType === type || (type === 'OTHER' && !DOC_TYPES.includes(d.docType)));
      if (tdocs.length === 0) return '';
      const m       = TYPE_META[type] || TYPE_META.OTHER;
      const panelId = `doc-type-panel-${i}`;
      return `
        <div class="card" style="margin-bottom:.75rem;overflow:hidden">
          <div style="display:flex;align-items:center;justify-content:space-between;
                      padding:.85rem 1rem;cursor:pointer;user-select:none"
               data-csp-onclick="(function(el){el.classList.toggle('hidden');})(document.getElementById('${panelId}'))">
            <span style="font-weight:600">${m.icon} ${m.label}</span>
            <span class="badge badge-info">${tdocs.length} doc${tdocs.length !== 1 ? 's' : ''}</span>
          </div>
          <div id="${panelId}">
            ${miniTable(tdocs)}
          </div>
        </div>`;
    }).join('');
  }

  /* ── Main render ──────────────────────────────────────────────────────── */
  function render(tab) {
    _activeTab = tab || 'all';
    setBreadcrumb([{ label: 'Document Register' }]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Document Register</div>
          <div class="page-sub">Drawings, datasheets, certificates and all project documentation</div>
        </div>
        <div style="display:flex;gap:.5rem">
          <button class="btn btn-outline" data-csp-onclick="ViewDocuments.exportRegister()">Export / Print</button>
          ${canWrite() ? `<button class="btn btn-primary" data-csp-onclick="ViewDocuments.openAddModal()">${iconPlus()} Add Document</button>` : ''}
        </div>
      </div>

      ${tabBarHtml(_activeTab)}
      <div id="doc-tab-content">
        ${_tabContent(_activeTab)}
      </div>
    `);
  }

  function _tabContent(tab) {
    if (tab === 'project') return contentByProject();
    if (tab === 'type')    return contentByType();
    return contentAll();
  }

  /* ── Switch tab ───────────────────────────────────────────────────────── */
  function switchTab(tab) {
    _activeTab = tab;
    // Update tab-bar active state
    document.querySelectorAll('.tab-item').forEach(el => {
      const key = el.getAttribute('onclick').match(/'([^']+)'/)?.[1];
      el.classList.toggle('active', key === tab);
    });
    const content = document.getElementById('doc-tab-content');
    if (content) content.innerHTML = _tabContent(tab);
  }

  /* ── Live filter (All Documents tab) ─────────────────────────────────── */
  function filterDocuments(query) {
    const q    = (query || '').toLowerCase().trim();
    const docs = q
      ? allDocs().filter(d =>
          (d.title       || '').toLowerCase().includes(q) ||
          (d.docCode   || '').toLowerCase().includes(q) ||
          tagsText(d).toLowerCase().includes(q)
        )
      : allDocs();

    const tbody = document.getElementById('doc-tbody');
    if (tbody) tbody.innerHTML = docTableRows(docs);
  }

  /* ── Document form HTML (shared add/edit) ─────────────────────────────── */
  function docFormHtml(d) {
    const v        = d || {};
    const users    = DB.all('users').filter(u => u.isActive !== false);
    const projects = Projects.all();
    const workOrders = WorkOrders.all();

    const userOpts = users.map(u =>
      `<option value="${u.id}" ${(v.preparedById || v.uploadedById) === u.id ? 'selected' : ''}>${u.fullName} (${roleLabel(u.role)})</option>`
    ).join('');

    const reviewerOpts = `<option value="">— None —</option>` + users.map(u =>
      `<option value="${u.id}" ${v.reviewedById === u.id ? 'selected' : ''}>${u.fullName}</option>`
    ).join('');

    const approverOpts = `<option value="">— None —</option>` + users.map(u =>
      `<option value="${u.id}" ${v.approvedById === u.id ? 'selected' : ''}>${u.fullName}</option>`
    ).join('');

    const projOpts = `<option value="">— Not linked —</option>` + projects.map(p =>
      `<option value="${p.id}" ${v.projectId === p.id ? 'selected' : ''}>${p.projectCode} — ${p.title}</option>`
    ).join('');

    const woOpts = `<option value="">— Not linked —</option>` + workOrders.map(w =>
      `<option value="${w.id}" ${v.workOrderId === w.id ? 'selected' : ''}>${w.workOrderCode}</option>`
    ).join('');

    const typeOpts = DOC_TYPES.map(t => {
      const m = TYPE_META[t] || TYPE_META.OTHER;
      const cur = DOC_TYPES.includes(v.docType) ? v.docType : 'OTHER';
      return `<option value="${t}" ${cur === t ? 'selected' : ''}>${m.icon} ${m.label}</option>`;
    }).join('');

    const statusOpts = DOC_STATUSES.map(s =>
      `<option value="${s}" ${v.status === s ? 'selected' : ''}>${s.replace('_', ' ')}</option>`
    ).join('');

    return `<form id="doc-form">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
        <div class="form-group">
          <label for="doc-f-number" class="form-label">Document Number</label>
          <input class="form-control" id="doc-f-number"
                 value="${v.docCode || nextDocNumber()}"
                 ${d ? '' : 'readonly style="color:var(--color-text-muted);background:var(--color-bg-alt)"'}>
        </div>
        <div class="form-group">
          <label for="doc-f-revision" class="form-label">Revision *</label>
          <input class="form-control" id="doc-f-revision" required
                 value="${v.revision || 'A'}" placeholder="e.g. A, B, 1, R0">
        </div>
      </div>
      <div class="form-group">
        <label for="doc-f-title" class="form-label">Title *</label>
        <input class="form-control" id="doc-f-title" required
               value="${v.title || ''}" placeholder="Document title">
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
        <div class="form-group">
          <label for="doc-f-type" class="form-label">Document Type *</label>
          <select class="form-control" id="doc-f-type" required>${typeOpts}</select>
        </div>
        <div class="form-group">
          <label for="doc-f-status" class="form-label">Status *</label>
          <select class="form-control" id="doc-f-status" required>${statusOpts}</select>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem">
        <div class="form-group">
          <label for="doc-f-project" class="form-label">Linked Project</label>
          <select class="form-control" id="doc-f-project">${projOpts}</select>
        </div>
        <div class="form-group">
          <label for="doc-f-workorder" class="form-label">Linked Work Order</label>
          <select class="form-control" id="doc-f-workorder">${woOpts}</select>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.75rem">
        <div class="form-group">
          <label for="doc-f-preparer" class="form-label">Prepared By *</label>
          <select class="form-control" id="doc-f-preparer" required>${userOpts}</select>
        </div>
        <div class="form-group">
          <label for="doc-f-reviewer" class="form-label">Reviewed By</label>
          <select class="form-control" id="doc-f-reviewer">${reviewerOpts}</select>
        </div>
        <div class="form-group">
          <label for="doc-f-approver" class="form-label">Approved By</label>
          <select class="form-control" id="doc-f-approver">${approverOpts}</select>
        </div>
      </div>
      <div class="form-group">
        <label for="doc-f-issuedate" class="form-label">Issue Date</label>
        <input class="form-control" type="date" id="doc-f-issuedate"
               value="${v.issueDate ? v.issueDate.slice(0, 10) : new Date().toISOString().slice(0, 10)}">
      </div>
      <div class="form-group">
        <label for="doc-f-fileref" class="form-label">File Reference</label>
        <input class="form-control" id="doc-f-fileref"
               value="${v.fileReference || ''}"
               placeholder="Filename or share path, e.g. \\\\server\\docs\\drawing.pdf">
      </div>
      <div class="form-group">
        <label for="doc-f-tags" class="form-label">Tags</label>
        <input class="form-control" id="doc-f-tags"
               value="${tagsText(v)}"
               placeholder="Comma-separated tags, e.g. transformer,HV,protection">
      </div>
      <div class="form-group">
        <label for="doc-f-desc" class="form-label">Description</label>
        <textarea class="form-control" id="doc-f-desc" rows="3"
                  placeholder="Brief description of document content and purpose">${v.description || ''}</textarea>
      </div>
      <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
        <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button type="submit" class="btn btn-primary">${d ? 'Save Changes' : 'Register Document'}</button>
      </div>
    </form>`;
  }

  /* ── Collect form values ──────────────────────────────────────────────── */
  function collectForm() {
    return {
      docCode:     document.getElementById('doc-f-number')?.value?.trim()   || '',
      title:         document.getElementById('doc-f-title')?.value?.trim()    || '',
      docType:       document.getElementById('doc-f-type')?.value             || 'OTHER',
      status:        document.getElementById('doc-f-status')?.value           || 'DRAFT',
      revision:      document.getElementById('doc-f-revision')?.value?.trim() || 'A',
      projectId:     document.getElementById('doc-f-project')?.value          || null,
      workOrderId:   document.getElementById('doc-f-workorder')?.value        || null,
      preparedById:  document.getElementById('doc-f-preparer')?.value         || null,
      reviewedById:  document.getElementById('doc-f-reviewer')?.value         || null,
      approvedById:  document.getElementById('doc-f-approver')?.value         || null,
      issueDate:     document.getElementById('doc-f-issuedate')?.value        || null,
      fileReference: document.getElementById('doc-f-fileref')?.value?.trim()  || null,
      tags:          document.getElementById('doc-f-tags')?.value?.trim()     || null,
      description:   document.getElementById('doc-f-desc')?.value?.trim()     || null,
    };
  }

  /* ── Add modal ────────────────────────────────────────────────────────── */
  function openAddModal() {
    if (!canWrite()) { toast('You do not have permission to add documents', 'danger'); return; }
    Modal.open('Register New Document', docFormHtml(null), 'lg');
    document.getElementById('doc-form').addEventListener('submit', e => {
      e.preventDefault();
      createDocument();
    });
  }

  /* ── Create document ──────────────────────────────────────────────────── */
  function createDocument() {
    if (!canWrite()) { toast('You do not have permission to add documents', 'danger'); return; }
    const u    = Auth.currentUser();
    const data = collectForm();
    if (!data.title)       { toast('Title is required', 'danger'); return; }
    if (!data.preparedById){ toast('Prepared By is required', 'danger'); return; }
    if (!isApprover() && (data.status === 'APPROVED' || data.approvedById)) {
      toast('Only approvers can approve documents', 'danger'); return;
    }

    data.docCode = nextDocNumber();
    const rec = DB.insert('documents', data);
    DB.audit(u.id, 'Document', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast('Document registered ✓', 'success');
    render(_activeTab);
  }

  /* ── Edit modal ───────────────────────────────────────────────────────── */
  function openEditModal(id) {
    if (!canWrite()) { toast('You do not have permission to edit documents', 'danger'); return; }
    const d =DB.find('documents', id);
    if (!d) { toast('Document not found', 'danger'); return; }

    Modal.open(`Edit — ${d.docCode}`, docFormHtml(d), 'lg');
    document.getElementById('doc-form').addEventListener('submit', e => {
      e.preventDefault();
      updateDocument(id);
    });
  }

  /* ── Update document ──────────────────────────────────────────────────── */
  function updateDocument(id) {
    if (!canWrite()) { toast('You do not have permission to edit documents', 'danger'); return; }
    const u    = Auth.currentUser();
    const prev = DB.find('documents', id);
    if (!prev) { toast('Document not found', 'danger'); return; }

    const patch = collectForm();
    if (!patch.title) { toast('Title is required', 'danger'); return; }
    if (!isApprover() && ((patch.status === 'APPROVED' && prev.status !== 'APPROVED') ||
                          (patch.approvedById || null) !== (prev.approvedById || null))) {
      toast('Only approvers can approve documents', 'danger'); return;
    }

    // Supersede flow: if revision changed, mark old as SUPERSEDED and create new
    if (patch.revision && patch.revision !== prev.revision) {
      const prevData = { ...prev };
      DB.update('documents', id, { status: 'SUPERSEDED', updatedAt: now() });
      DB.audit(u.id, 'Document', id, 'UPDATE', prevData, { ...prevData, status: 'SUPERSEDED' });

      const newDoc = DB.insert('documents', {
        ...patch,
        docCode: prev.docCode,
        status:    patch.status === 'SUPERSEDED' ? 'DRAFT' : patch.status,
      });
      DB.audit(u.id, 'Document', newDoc.id, 'CREATE', null, newDoc);
      Modal.close();
      toast(`New revision ${patch.revision} registered; previous revision superseded ✓`, 'success');
    } else {
      DB.update('documents', id, patch);
      DB.audit(u.id, 'Document', id, 'UPDATE', prev, { ...prev, ...patch });
      Modal.close();
      toast('Document updated ✓', 'success');
    }
    render(_activeTab);
  }

  /* ── Delete document ──────────────────────────────────────────────────── */
  function deleteDocument(id) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete documents', 'danger'); return; }
    const d = DB.find('documents', id);
    if (!d) { toast('Document not found', 'danger'); return; }
    if (d.status !== 'DRAFT' && d.status !== 'OBSOLETE') {
      toast('Only DRAFT or OBSOLETE documents can be deleted', 'warning');
      return;
    }
    Modal.confirmDanger('Delete Document', `Delete document ${d.docCode} — "${d.title}"?\nThis cannot be undone.`, () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'Document', id, 'DELETE', d, null);
      DB.delete('documents', id);
      toast('Document deleted', 'success');
      render(_activeTab);
    });
  }

  /* ── Export / Print ───────────────────────────────────────────────────── */
  function exportRegister() {
    const docs = allDocs();
    if (docs.length === 0) { toast('No documents to export', 'warning'); return; }

    const rows = docs.map(d => {
      const proj = d.projectId ? Projects.find(d.projectId) : null;
      const m    = TYPE_META[d.docType] || TYPE_META.OTHER;
      return `<tr>
        <td>${d.docCode}</td>
        <td>${m.icon} ${m.label}</td>
        <td>${d.title}</td>
        <td style="text-align:center">${d.revision || '—'}</td>
        <td>${proj ? proj.title : '—'}</td>
        <td>${d.status.replace('_', ' ')}</td>
        <td>${d.issueDate ? new Date(d.issueDate).toLocaleDateString() : '—'}</td>
        <td>${d.fileReference || '—'}</td>
        <td>${userName(d.preparedById)}</td>
      </tr>`;
    }).join('');

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
      <title>Document Register</title>
      <style>
        body  { font-family:sans-serif;padding:2rem;font-size:12px; }
        h1    { font-size:1.2rem;margin-bottom:.4rem; }
        p     { color:#666;margin-bottom:1rem; }
        table { border-collapse:collapse;width:100%; }
        th,td { border:1px solid #ccc;padding:.35rem .6rem;text-align:left;vertical-align:top; }
        th    { background:#f0f0f0;font-weight:600; }
        @media print { button { display:none; } }
      </style></head><body>
      <h1>Document Register</h1>
      <p>Exported ${new Date().toLocaleString()} · ${docs.length} document${docs.length !== 1 ? 's' : ''}</p>
      <button data-csp-onclick="window.print()" style="margin-bottom:1rem;padding:.4rem .9rem;cursor:pointer">Print</button>
      <table>
        <thead><tr>
          <th>Doc #</th><th>Type</th><th>Title</th><th>Rev</th>
          <th>Project</th><th>Status</th><th>Issue Date</th><th>File Reference</th><th>Prepared By</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </body></html>`;

    const w = window.open('', '_blank', 'width=1100,height=700');
    if (w) { w.document.write(html); w.document.close(); }
    else toast('Pop-up blocked — please allow pop-ups and try again', 'warning');
  }

  /* ── Public API ───────────────────────────────────────────────────────── */
  return {
    render,
    switchTab,
    filterDocuments,
    openAddModal,
    createDocument,
    openEditModal,
    updateDocument,
    deleteDocument,
    exportRegister,
  };
})();
