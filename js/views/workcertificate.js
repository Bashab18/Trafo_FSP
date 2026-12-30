/**
 * views/workcertificate.js — Work Completion Certificate (WCC)
 *
 * Formal certificate generator for completed work orders.
 * Supports ERECTION, PRE-COMMISSIONING, COMMISSIONING,
 * ENERGISATION and FINAL HANDOVER certificate types with full
 * DRAFT → ISSUED → ACCEPTED / REJECTED lifecycle.
 *
 * Table: workCertificates
 * Fields: id, certCode, workOrderId, certType, issueDate,
 *         issuerName, issuerDesignation, issuerOrganisation,
 *         receiverName, receiverDesignation, receiverOrganisation,
 *         scopeSummary, exceptionsNoted, conditionsOfAcceptance,
 *         status, acceptedAt, rejectedAt, rejectionReason,
 *         createdAt, updatedAt
 */

const ViewWorkCertificate = globalThis.ViewWorkCertificate = (() => {

  /* ── Constants ──────────────────────────────────────────────────────── */

  const CERT_TYPES = [
    'ERECTION_COMPLETION',
    'PRE_COMMISSIONING_COMPLETION',
    'COMMISSIONING_COMPLETION',
    'ENERGIZATION_ACCEPTANCE',
    'FINAL_HANDOVER',
  ];

  const CERT_TYPE_LABELS = {
    ERECTION_COMPLETION:          'Installation Completion Certificate',
    PRE_COMMISSIONING_COMPLETION: 'Pre-Commissioning Completion Certificate',
    COMMISSIONING_COMPLETION:     'Commissioning Completion Certificate',
    ENERGIZATION_ACCEPTANCE:      'Energisation Acceptance Certificate',
    FINAL_HANDOVER:               'Final Handover Certificate',
  };

  const STATUS_BADGE = {
    DRAFT:    'badge-outline',
    ISSUED:   'badge-info',
    ACCEPTED: 'badge-success',
    REJECTED: 'badge-danger',
  };

  /* ── Helpers ────────────────────────────────────────────────────────── */

  function nowIso() { return new Date().toISOString(); }

  const canManage  = () => Auth.can(['ADMIN', 'SERVICE_MANAGER', 'PLANT_HEAD']);
  const canRespond = () => Auth.can(['ADMIN', 'CUSTOMER_REP']);

  const WO_COMPLETION_STATUSES = ['APPROVED', 'CLOSED'];
  const WO_TYPE_CERT_TYPES = {
    ERECTION:          ['ERECTION_COMPLETION'],
    PRE_COMMISSIONING: ['PRE_COMMISSIONING_COMPLETION'],
    COMMISSIONING:     ['COMMISSIONING_COMPLETION', 'ENERGIZATION_ACCEPTANCE', 'FINAL_HANDOVER'],
  };
  function allowedCertTypesForWO(wo) { return WO_TYPE_CERT_TYPES[wo.type] || []; }

  function fmtDate(str) {
    if (!str) return '—';
    return new Date(str).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  function fmtDateTime(str) {
    if (!str) return '—';
    return new Date(str).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  }

  function todayValue() {
    return new Date().toISOString().slice(0, 10);
  }

  function certBadge(status) {
    const cls = STATUS_BADGE[status] || 'badge-outline';
    return `<span class="badge ${cls}">${status}</span>`;
  }

  function nextCertCode() {
    const all = DB.all('workCertificates');
    const nums = all
      .map(c => parseInt((c.certCode || '').replace('WCC-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'WCC-' + String(next).padStart(3, '0');
  }

  function stepsForWO(woId) {
    try { return CommissioningSteps.byWorkOrder(woId) || []; }
    catch (_) { return []; }
  }

  function stepsSummary(woId) {
    const steps = stepsForWO(woId);
    if (steps.length === 0) return 'No commissioning steps recorded.';
    const pass   = steps.filter(s => s.status === 'PASSED').length;
    const fail   = steps.filter(s => s.status === 'FAILED').length;
    const waived = steps.filter(s => s.status === 'WAIVED').length;
    const total  = steps.length;
    const done   = pass + waived;
    return `${done} of ${total} commissioning steps completed (PASSED: ${pass}, FAILED: ${fail}${waived ? ', WAIVED: ' + waived : ''}).`;
  }

  function certsForWO(woId) {
    return DB.filter('workCertificates', c => c.workOrderId === woId)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  /* ── Render entry point ─────────────────────────────────────────────── */

  function render(woId) {
    if (woId) { renderForWorkOrder(woId); return; }
    renderPicker();
  }

  /* ── WO picker ──────────────────────────────────────────────────────── */

  function renderPicker() {
    setBreadcrumb([{ label: 'Work Certificates' }]);

    const workOrders = WorkOrders.all().sort((a, b) => String(a.workOrderCode || '').localeCompare(String(b.workOrderCode || '')));

    const rows = workOrders.length === 0
      ? `<tr><td colspan="6"><div class="empty-state"><p>No work orders found. Create a work order first.</p></div></td></tr>`
      : workOrders.map(wo => {
          const certs    = certsForWO(wo.id);
          const issued   = certs.filter(c => c.status === 'ISSUED').length;
          const accepted = certs.filter(c => c.status === 'ACCEPTED').length;
          const t        = Transformers.find(wo.transformerId);
          return `<tr>
            <td>
              <div class="csp-style-1e5fd36772"
                   data-csp-onclick="${sealDelegatedAction`ViewWorkCertificate.render('${wo.id}')`}">${wo.workOrderCode}</div>
            </td>
            <td class="csp-style-9bcd21d223">${wo.type.replace(/_/g, ' ')}</td>
            <td class="csp-style-9bcd21d223">${t ? t.tagNumber : '<span class="csp-style-e5242a0e2c">—</span>'}</td>
            <td><span class="badge badge-info">${wo.status.replace(/_/g, ' ')}</span></td>
            <td class="csp-style-0ee3f89e5b">${certs.length}</td>
            <td class="csp-style-1fe8667280">
              ${accepted > 0 ? `<span class="badge badge-success">${accepted} Accepted</span> ` : ''}
              ${issued   > 0 ? `<span class="badge badge-info">${issued} Issued</span> ` : ''}
              ${certs.length === 0 ? '<span class="csp-style-e5242a0e2c">—</span>' : ''}
            </td>
            <td>
              <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewWorkCertificate.render('${wo.id}')`}">Open →</button>
            </td>
          </tr>`;
        }).join('');

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Work Completion Certificates</div>
          <div class="page-sub">Formal acceptance certificates for field work orders</div>
        </div>
      </div>
      <div class="card csp-style-811b697b85">
        <table class="data-table">
          <thead><tr>
            <th>Work Order</th>
            <th>Type</th>
            <th>Transformer Tag</th>
            <th>WO Status</th>
            <th class="csp-style-91a87015f4">Certificates</th>
            <th>Certificate Status</th>
            <th></th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `);
  }

  /* ── Per-WO view ────────────────────────────────────────────────────── */

  function renderForWorkOrder(woId) {
    const wo = WorkOrders.find(woId);
    if (!wo) { toast('Work order not found', 'danger'); render(); return; }

    const t     = Transformers.find(wo.transformerId);
    const certs = certsForWO(woId);

    setBreadcrumb([
      { label: 'Work Certificates', href: '/workcertificate' },
      { label: wo.workOrderCode },
    ]);

    const certsHtml = certs.length === 0
      ? `<div class="empty-state">
           <p>No certificates issued for this work order yet.</p>
           ${canManage() ? `<button class="btn btn-primary csp-style-8c40c9a553"
                   data-csp-onclick="${sealDelegatedAction`ViewWorkCertificate.openCreateModal('${woId}')`}">+ Create First Certificate</button>` : ''}
         </div>`
      : certs.map(c => renderCertCard(c, woId)).join('');

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Certificates — ${wo.workOrderCode}</div>
          <div class="page-sub">${t ? `${t.tagNumber} · ${t.mvaRating} MVA` : 'Work order certificates'}</div>
        </div>
        <div class="csp-style-e3065d76ff">
          <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`ViewWorkCertificate.render()`}">← All Work Orders</button>
          ${canManage() ? `<button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewWorkCertificate.openCreateModal('${woId}')`}">+ Create Certificate</button>` : ''}
        </div>
      </div>

      <!-- WO summary card -->
      <div class="card csp-style-5f3520db1e">
        <div class="csp-style-7bdc3d6cfb">
          <div><div class="csp-style-a1c5d14bea">Work Order</div>
               <div class="font-mono csp-style-eed0f8fb89">${wo.workOrderCode}</div></div>
          <div><div class="csp-style-a1c5d14bea">Type</div>
               <div>${wo.type.replace(/_/g, ' ')}</div></div>
          <div><div class="csp-style-a1c5d14bea">Status</div>
               <div><span class="badge badge-info">${wo.status.replace(/_/g, ' ')}</span></div></div>
          ${t ? `
          <div><div class="csp-style-a1c5d14bea">Tag Number</div>
               <div class="csp-style-eed0f8fb89">${t.tagNumber}</div></div>
          <div><div class="csp-style-a1c5d14bea">Serial No.</div>
               <div class="font-mono">${t.serialNumber}</div></div>
          <div><div class="csp-style-a1c5d14bea">MVA / kV</div>
               <div>${t.mvaRating} MVA · ${t.kvPrimary}/${t.kvSecondary} kV</div></div>
          ` : ''}
        </div>
      </div>

      <div id="wcc-cards-container">
        ${certsHtml}
      </div>
    `);
  }

  // Whoever wrote or issued a certificate cannot also accept it.
  const _isOwn = c => Auth.wrote(c)
    || DB.filter('auditTrail', a => a.entityId === c.id && a.action === 'ISSUE').some(a => a.actorId === Auth.currentUser()?.id);

  /* ── Single certificate card ────────────────────────────────────────── */

  function renderCertCard(c, woId) {
    const canDelete = Auth.can(['ADMIN']) && c.status === 'DRAFT';
    const canIssue  = c.status === 'DRAFT' && canManage();
    const canAccept = c.status === 'ISSUED' && canRespond() && !_isOwn(c);
    const canReject = c.status === 'ISSUED' && canRespond();

    return `
      <div class="card" data-csp-style="margin-bottom:1rem; border-left:3px solid var(--color-${c.status === 'ACCEPTED' ? 'success' : c.status === 'REJECTED' ? 'danger' : c.status === 'ISSUED' ? 'primary' : 'border'})">
        <div class="csp-style-c2fac2af32">
          <div>
            <div class="csp-style-cc65d97f5b">
              <span class="font-mono csp-style-6c6ece5e79">${c.certCode}</span>
              ${certBadge(c.status)}
            </div>
            <div class="csp-style-7dcdafba65">${CERT_TYPE_LABELS[c.certType] || c.certType}</div>
            <div class="csp-style-588cd7e8b0">Issued: ${fmtDate(c.issueDate)}</div>
          </div>
          <div class="csp-style-ca9b90511d">
            <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewWorkCertificate.printCertificate('${c.id}')`}">🖨 Print</button>
            ${canIssue   ? `<button class="btn btn-sm btn-primary" data-csp-onclick="${sealDelegatedAction`ViewWorkCertificate.issueCertificate('${c.id}')`}">Issue</button>` : ''}
            ${canAccept  ? `<button class="btn btn-sm btn-success" data-csp-onclick="${sealDelegatedAction`ViewWorkCertificate.acceptCertificate('${c.id}')`}">Accept</button>` : ''}
            ${canReject  ? `<button class="btn btn-sm btn-danger"  data-csp-onclick="${sealDelegatedAction`ViewWorkCertificate.rejectCertificate('${c.id}')`}">Reject</button>` : ''}
            ${canDelete  ? `<button class="btn btn-sm btn-danger"  data-csp-onclick="${sealDelegatedAction`ViewWorkCertificate.deleteCertificate('${c.id}')`}">Delete</button>` : ''}
          </div>
        </div>
        <div class="csp-style-eb315e50b9">
          <div>
            <div class="csp-style-eb245e43f0">Issued By</div>
            <div class="csp-style-a200995594">${c.issuerName || '—'}</div>
            <div class="csp-style-bddea8f8d1">${c.issuerDesignation || ''}</div>
            <div class="csp-style-bddea8f8d1">${c.issuerOrganisation || ''}</div>
          </div>
          <div>
            <div class="csp-style-eb245e43f0">Received By</div>
            <div class="csp-style-a200995594">${c.receiverName || '—'}</div>
            <div class="csp-style-bddea8f8d1">${c.receiverDesignation || ''}</div>
            <div class="csp-style-bddea8f8d1">${c.receiverOrganisation || ''}</div>
          </div>
        </div>
        ${c.scopeSummary ? `
        <div class="csp-style-bb888afcce">
          <span class="csp-style-92c1d1a7c9">Scope: </span>${c.scopeSummary}
        </div>` : ''}
        ${c.exceptionsNoted ? `
        <div class="csp-style-76ad63dd51">
          <div class="alert alert-warning csp-style-1283ca8869">
            <strong>Exceptions Noted:</strong> ${c.exceptionsNoted}
          </div>
        </div>` : ''}
        ${c.rejectionReason ? `
        <div class="csp-style-76ad63dd51">
          <div class="alert csp-style-1eb959e043">
            <strong>Rejected:</strong> ${c.rejectionReason}
            ${c.rejectedAt ? ` · ${fmtDateTime(c.rejectedAt)}` : ''}
          </div>
        </div>` : ''}
        ${c.acceptedAt ? `
        <div class="csp-style-604b040fde">
          ✓ Accepted on ${fmtDateTime(c.acceptedAt)}
        </div>` : ''}
      </div>
    `;
  }

  /* ── Create certificate modal ───────────────────────────────────────── */

  function openCreateModal(woId) {
    if (!canManage()) { toast('Not permitted', 'danger'); return; }
    const wo = WorkOrders.find(woId);
    if (!wo) { toast('Work order not found', 'danger'); return; }
    if (!WO_COMPLETION_STATUSES.includes(wo.status)) {
      toast('Certificates can only be created for approved or closed work orders', 'danger');
      return;
    }
    const allowedCertTypes = allowedCertTypesForWO(wo);

    const autoScope = stepsSummary(woId);
    const u = Auth.currentUser();

    Modal.open('Create Work Completion Certificate', `
      <form id="wcc-create-form">
        <div class="csp-style-cdbe4cf058">
          <div class="form-group">
            <label for="wcc-cert-type" class="form-label">Certificate Type *</label>
            <select id="wcc-cert-type" class="form-control" required>
              <option value="">Select type…</option>
              ${allowedCertTypes.map(t => `<option value="${t}">${CERT_TYPE_LABELS[t]}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="wcc-issue-date" class="form-label">Issue Date *</label>
            <input id="wcc-issue-date" class="form-control" type="date" required value="${todayValue()}">
          </div>
        </div>

        <div class="csp-style-2b2927db47">
          <div class="csp-style-0b5de4d16e">Issued By</div>
          <div class="csp-style-25ef63ed56">
            <div class="form-group">
              <label for="wcc-issuer-name" class="form-label">Full Name *</label>
              <input id="wcc-issuer-name" class="form-control" type="text" placeholder="Name of issuing authority" required value="${u ? u.fullName : ''}">
            </div>
            <div class="form-group">
              <label for="wcc-issuer-desig" class="form-label">Designation</label>
              <input id="wcc-issuer-desig" class="form-control" type="text" placeholder="e.g. Project Manager">
            </div>
            <div class="form-group">
              <label for="wcc-issuer-org" class="form-label">Organisation</label>
              <input id="wcc-issuer-org" class="form-control" type="text" placeholder="e.g. ABB Ltd.">
            </div>
          </div>
        </div>

        <div class="csp-style-2b2927db47">
          <div class="csp-style-0b5de4d16e">Received By (Customer Representative)</div>
          <div class="csp-style-25ef63ed56">
            <div class="form-group">
              <label for="wcc-receiver-name" class="form-label">Full Name *</label>
              <input id="wcc-receiver-name" class="form-control" type="text" placeholder="Customer representative name" required>
            </div>
            <div class="form-group">
              <label for="wcc-receiver-desig" class="form-label">Designation</label>
              <input id="wcc-receiver-desig" class="form-control" type="text" placeholder="e.g. Site Engineer">
            </div>
            <div class="form-group">
              <label for="wcc-receiver-org" class="form-label">Organisation</label>
              <input id="wcc-receiver-org" class="form-control" type="text" placeholder="e.g. State Electricity Board">
            </div>
          </div>
        </div>

        <div class="form-group">
          <label for="wcc-scope" class="form-label">Scope Summary *</label>
          <textarea id="wcc-scope" class="form-control" rows="3" required>${autoScope}</textarea>
        </div>
        <div class="form-group">
          <label for="wcc-exceptions" class="form-label">Exceptions Noted <span class="csp-style-321119be3d">(leave blank if none)</span></label>
          <textarea id="wcc-exceptions" class="form-control" rows="2" placeholder="List any deviations, exceptions or outstanding items…"></textarea>
        </div>
        <div class="form-group">
          <label for="wcc-conditions" class="form-label">Conditions of Acceptance <span class="csp-style-321119be3d">(optional)</span></label>
          <textarea id="wcc-conditions" class="form-control" rows="2" placeholder="Any conditions attached to this acceptance…"></textarea>
        </div>

        <div class="csp-style-93cad0d4e3">
          <button type="button" class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
          <button type="submit" class="btn btn-primary">Create Certificate</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('wcc-create-form').addEventListener('submit', e => {
      e.preventDefault();
      createCertificate(woId);
    });
  }

  /* ── Create certificate ─────────────────────────────────────────────── */

  function createCertificate(woId) {
    if (!canManage()) { toast('Not permitted', 'danger'); return; }
    const wo = WorkOrders.find(woId);
    if (!wo) { toast('Work order not found', 'danger'); return; }
    if (!WO_COMPLETION_STATUSES.includes(wo.status)) {
      toast('Certificates can only be created for approved or closed work orders', 'danger');
      return;
    }
    const certType   = document.getElementById('wcc-cert-type')?.value;
    const issueDate  = document.getElementById('wcc-issue-date')?.value;
    const issuerName = document.getElementById('wcc-issuer-name')?.value?.trim();
    const receiverName = document.getElementById('wcc-receiver-name')?.value?.trim();
    const scope      = document.getElementById('wcc-scope')?.value?.trim();

    if (!certType || !issueDate || !issuerName || !receiverName || !scope) {
      toast('Please fill all required fields', 'danger');
      return;
    }
    if (!allowedCertTypesForWO(wo).includes(certType)) {
      toast('Certificate type not valid for this work order type', 'danger');
      return;
    }

    const u   = Auth.currentUser();
    const iso = nowIso();

    const rec = DB.insert('workCertificates', {
      certCode:                nextCertCode(),
      workOrderId:             woId,
      certType,
      issueDate,
      issuerName,
      issuerDesignation:       document.getElementById('wcc-issuer-desig')?.value?.trim()   || null,
      issuerOrganisation:      document.getElementById('wcc-issuer-org')?.value?.trim()     || null,
      receiverName,
      receiverDesignation:     document.getElementById('wcc-receiver-desig')?.value?.trim() || null,
      receiverOrganisation:    document.getElementById('wcc-receiver-org')?.value?.trim()   || null,
      scopeSummary:            scope,
      exceptionsNoted:         document.getElementById('wcc-exceptions')?.value?.trim()     || null,
      conditionsOfAcceptance:  document.getElementById('wcc-conditions')?.value?.trim()     || null,
      status:                  'DRAFT',
      acceptedAt:              null,
      rejectedAt:              null,
      rejectionReason:         null,
      createdAt:               iso,
      updatedAt:               iso,
    });

    DB.audit(u.id, 'WorkCertificate', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast('Certificate created ✓', 'success');
    renderForWorkOrder(woId);
  }

  /* ── Issue certificate ──────────────────────────────────────────────── */

  function issueCertificate(id) {
    if (!canManage()) { toast('Not permitted', 'danger'); return; }
    const c = DB.find('workCertificates', id);
    if (!c) { toast('Certificate not found', 'danger'); return; }
    if (c.status !== 'DRAFT') { toast('Only DRAFT certificates can be issued', 'danger'); return; }

    const u    = Auth.currentUser();
    const prev = { ...c };
    DB.update('workCertificates', id, { status: 'ISSUED', updatedAt: nowIso() });
    DB.audit(u.id, 'WorkCertificate', id, 'ISSUE', prev, { ...c, status: 'ISSUED' });
    toast('Certificate issued ✓', 'success');
    renderForWorkOrder(c.workOrderId);
  }

  /* ── Accept certificate ─────────────────────────────────────────────── */

  function acceptCertificate(id) {
    if (!canRespond()) { toast('Not permitted', 'danger'); return; }
    const c = DB.find('workCertificates', id);
    if (!c) { toast('Certificate not found', 'danger'); return; }
    if (c.status !== 'ISSUED') { toast('Only ISSUED certificates can be accepted', 'danger'); return; }
    if (_isOwn(c)) { toast('Someone other than the issuer must accept this certificate', 'danger'); return; }

    const u    = Auth.currentUser();
    const iso  = nowIso();
    const prev = { ...c };
    DB.update('workCertificates', id, { status: 'ACCEPTED', acceptedAt: iso, updatedAt: iso });
    DB.audit(u.id, 'WorkCertificate', id, 'ACCEPT', prev, { ...c, status: 'ACCEPTED', acceptedAt: iso });
    toast('Certificate accepted ✓', 'success');
    renderForWorkOrder(c.workOrderId);
  }

  /* ── Reject certificate ─────────────────────────────────────────────── */

  function rejectCertificate(id) {
    if (!canRespond()) { toast('Not permitted', 'danger'); return; }
    const c = DB.find('workCertificates', id);
    if (!c) { toast('Certificate not found', 'danger'); return; }
    if (c.status !== 'ISSUED') { toast('Only ISSUED certificates can be rejected', 'danger'); return; }

    Modal.open('Reject Certificate', `
      <div class="csp-style-335731346f">
        Certificate: <strong>${c.certCode}</strong> — ${CERT_TYPE_LABELS[c.certType] || c.certType}
      </div>
      <div class="form-group">
        <label for="wcc-reject-reason" class="form-label">Reason for Rejection *</label>
        <textarea id="wcc-reject-reason" class="form-control" rows="4"
                  placeholder="Describe why this certificate is being rejected…" required></textarea>
      </div>
      <div class="csp-style-93cad0d4e3">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-danger"  data-csp-onclick="${sealDelegatedAction`ViewWorkCertificate._confirmReject('${id}')`}">Confirm Rejection</button>
      </div>
    `, 'sm');
  }

  function _confirmReject(id) {
    if (!canRespond()) { toast('Not permitted', 'danger'); return; }
    const reason = document.getElementById('wcc-reject-reason')?.value?.trim();
    if (!reason) { toast('Rejection reason is required', 'danger'); return; }

    const c    = DB.find('workCertificates', id);
    if (!c) { toast('Certificate not found', 'danger'); return; }

    const u    = Auth.currentUser();
    const iso  = nowIso();
    const prev = { ...c };
    DB.update('workCertificates', id, { status: 'REJECTED', rejectedAt: iso, rejectionReason: reason, updatedAt: iso });
    DB.audit(u.id, 'WorkCertificate', id, 'REJECT', prev, { ...c, status: 'REJECTED', rejectionReason: reason });
    Modal.close();
    toast('Certificate rejected', 'danger');
    renderForWorkOrder(c.workOrderId);
  }

  /* ── Delete certificate ─────────────────────────────────────────────── */

  function deleteCertificate(id) {
    if (!Auth.can(['ADMIN'])) { toast('Only Admin can delete certificates', 'danger'); return; }
    const c = DB.find('workCertificates', id);
    if (!c) { toast('Certificate not found', 'danger'); return; }
    if (c.status !== 'DRAFT') { toast('Only DRAFT certificates can be deleted', 'danger'); return; }
    Modal.confirmDanger('Delete Certificate', `Delete certificate ${c.certCode}? This cannot be undone.`, () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'WorkCertificate', id, 'DELETE', c, null);
      DB.delete('workCertificates', id);
      toast('Certificate deleted', 'success');
      renderForWorkOrder(c.workOrderId);
    });
  }

  /* ── Print certificate ──────────────────────────────────────────────── */

  function printCertificate(id) {
    const c = DB.find('workCertificates', id);
    if (!c) { toast('Certificate not found', 'danger'); return; }

    const wo   = WorkOrders.find(c.workOrderId);
    const t    = wo ? Transformers.find(wo.transformerId) : null;
    const steps = wo ? stepsForWO(wo.id) : [];

    const sig  = DB.filter('signatures', s => s.workOrderId === (wo ? wo.id : null))[0];

    /* ── Step rows ── */
    const stepRows = steps.length === 0
      ? `<tr><td class="csp-style-2feee3e1c4" colspan="5">No commissioning steps recorded</td></tr>`
      : steps.map(s => `
          <tr>
            <td class="csp-style-cd75c8a12b">${s.stepCode || '—'}</td>
            <td>${esc(s.title || '—')}</td>
            <td data-csp-style="font-weight:700; color:${s.status === 'PASSED' ? '#16a34a' : s.status === 'FAILED' ? '#dc2626' : s.status === 'WAIVED' ? '#b45309' : '#6b7280'}">${s.status || 'PENDING'}</td>
            <td>${s.completedAt ? new Date(s.completedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—'}</td>
            <td class="csp-style-11a508128d">${s.standardRef || '—'}</td>
          </tr>`).join('');

    /* ── Signature rows ── */
    const sigChain = sig?.signingChain || [];
    const sigRows = sigChain.filter(s => s.status === 'SIGNED').length === 0
      ? `<tr><td class="csp-style-2feee3e1c4" colspan="4">No digital signatures recorded</td></tr>`
      : sigChain.filter(s => s.status === 'SIGNED').map(s => {
          const signer = DB.find('users', s.signedById);
          return `<tr>
            <td>${s.label || s.role}</td>
            <td>${signer ? signer.fullName : '—'}</td>
            <td>${s.method || '—'}</td>
            <td>${s.signedAt ? new Date(s.signedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</td>
          </tr>`;
        }).join('');

    /* ── Transformer details ── */
    const tRows = t
      ? `<tr><th>Tag Number</th><td>${t.tagNumber}</td><th>Serial Number</th><td>${t.serialNumber}</td></tr>
         <tr><th>MVA Rating</th><td>${t.mvaRating} MVA</td><th>Voltage (kV)</th><td>${t.kvPrimary} / ${t.kvSecondary} kV</td></tr>
         <tr><th>Vector Group</th><td>${t.vectorGroup || '—'}</td><th>Cooling Type</th><td>${t.coolingType || '—'}</td></tr>`
      : `<tr><td class="csp-style-8b490eb614" colspan="4">Transformer details not available</td></tr>`;

    const statusStr = c.status === 'ACCEPTED'
      ? `<span class="csp-style-28e03f8ba1">ACCEPTED</span>${c.acceptedAt ? ` · ${new Date(c.acceptedAt).toLocaleString('en-IN')}` : ''}`
      : c.status === 'REJECTED'
      ? `<span class="csp-style-ede65d356b">REJECTED</span>${c.rejectedAt ? ` · ${new Date(c.rejectedAt).toLocaleString('en-IN')}` : ''}`
      : `<span class="csp-style-af83d2cf49">${c.status}</span>`;

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${CERT_TYPE_LABELS[c.certType] || c.certType} — ${c.certCode}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 12px; color: #111; }
    .letterhead {
      background: linear-gradient(135deg, #1e3a8a 0%, #1e40af 100%);
      color: #fff;
      padding: 24px 32px 20px;
    }
    .letterhead-title { font-size: 11px; text-transform: uppercase; letter-spacing: .12em; opacity: .8; margin-bottom: 6px; }
    .letterhead-platform { font-size: 22px; font-weight: 700; letter-spacing: .02em; margin-bottom: 8px; }
    .letterhead-sub { font-size: 12px; opacity: .75; }
    .body { padding: 24px 32px; }
    .cert-type-heading {
      font-size: 20px; font-weight: 700; color: #1e3a8a;
      border-bottom: 3px solid #1e3a8a; padding-bottom: 8px; margin-bottom: 16px;
    }
    .meta-row { display: flex; gap: 24px; margin-bottom: 14px; flex-wrap: wrap; }
    .meta-item { min-width: 120px; }
    .meta-label { font-size: 10px; text-transform: uppercase; letter-spacing: .06em; color: #888; margin-bottom: 3px; }
    .meta-value { font-size: 13px; font-weight: 700; }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 18px; }
    .party-box { border: 1px solid #dde; border-radius: 6px; padding: 12px 14px; background: #f9fafb; }
    .party-role { font-size: 10px; text-transform: uppercase; letter-spacing: .07em; color: #888; margin-bottom: 6px; font-weight: 600; }
    .party-name { font-size: 14px; font-weight: 700; margin-bottom: 2px; }
    .party-desig { font-size: 11px; color: #555; }
    .party-org   { font-size: 11px; color: #555; }
    h2 { font-size: 13px; color: #1e3a8a; margin: 18px 0 8px; border-bottom: 1px solid #dde; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { background: #eff6ff; text-align: left; padding: 5px 8px; border-bottom: 2px solid #bcd; font-size: 10px; text-transform: uppercase; letter-spacing: .04em; }
    td { padding: 5px 8px; border-bottom: 1px solid #eee; vertical-align: top; }
    tr:nth-child(even) td { background: #f8fafc; }
    .prose-section { margin-bottom: 14px; }
    .prose-label { font-size: 10px; text-transform: uppercase; letter-spacing: .06em; color: #888; margin-bottom: 5px; font-weight: 600; }
    .prose-body { font-size: 12px; line-height: 1.6; background: #f9fafb; padding: 10px 12px; border-radius: 4px; border: 1px solid #e2e8f0; }
    .status-badge {
      display: inline-block; font-size: 11px; font-weight: 700; padding: 3px 10px;
      border-radius: 99px; border: 1.5px solid #1e3a8a; color: #1e3a8a; background: #eff6ff;
    }
    .footer {
      margin-top: 28px; border-top: 2px solid #1e3a8a; padding-top: 10px;
      font-size: 10px; color: #888; text-align: center; line-height: 1.6;
    }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="letterhead">
    <div class="letterhead-title">Field Service Documentation</div>
    <div class="letterhead-platform">TRANSFORMER FIELD SERVICE PLATFORM</div>
    <div class="letterhead-sub">Work Completion Certificate · ${c.certCode} · ${new Date(c.issueDate).toLocaleDateString('en-IN', { dateStyle: 'long' })}</div>
  </div>

  <div class="body">
    <div class="cert-type-heading">${CERT_TYPE_LABELS[c.certType] || c.certType}</div>

    <div class="meta-row">
      <div class="meta-item">
        <div class="meta-label">Certificate No.</div>
        <div class="meta-value">${c.certCode}</div>
      </div>
      <div class="meta-item">
        <div class="meta-label">Work Order</div>
        <div class="meta-value">${wo ? wo.workOrderCode : '—'}</div>
      </div>
      <div class="meta-item">
        <div class="meta-label">Issue Date</div>
        <div class="meta-value">${new Date(c.issueDate).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</div>
      </div>
      <div class="meta-item">
        <div class="meta-label">Status</div>
        <div class="meta-value">${statusStr}</div>
      </div>
    </div>

    <div class="two-col">
      <div class="party-box">
        <div class="party-role">Issued By</div>
        <div class="party-name">${c.issuerName || '—'}</div>
        <div class="party-desig">${c.issuerDesignation || ''}</div>
        <div class="party-org">${c.issuerOrganisation || ''}</div>
      </div>
      <div class="party-box">
        <div class="party-role">Received By (Customer Representative)</div>
        <div class="party-name">${c.receiverName || '—'}</div>
        <div class="party-desig">${c.receiverDesignation || ''}</div>
        <div class="party-org">${c.receiverOrganisation || ''}</div>
      </div>
    </div>

    <h2>Transformer Details</h2>
    <table>
      <tbody>${tRows}</tbody>
    </table>

    <h2>Commissioning Steps Summary</h2>
    <table>
      <thead><tr>
        <th>Step Code</th>
        <th>Title</th>
        <th>Status</th>
        <th>Completed Date</th>
        <th>Standard Ref.</th>
      </tr></thead>
      <tbody>${stepRows}</tbody>
    </table>

    <h2>Digital Signatures</h2>
    <table>
      <thead><tr>
        <th>Role</th>
        <th>Signatory</th>
        <th>Method</th>
        <th>Signed At</th>
      </tr></thead>
      <tbody>${sigRows}</tbody>
    </table>

    <h2>Scope of Work</h2>
    <div class="prose-section">
      <div class="prose-body">${c.scopeSummary || '—'}</div>
    </div>

    ${c.exceptionsNoted ? `
    <h2>Exceptions Noted</h2>
    <div class="prose-section">
      <div class="prose-body csp-style-e77e2cf93d">${c.exceptionsNoted}</div>
    </div>` : ''}

    ${c.conditionsOfAcceptance ? `
    <h2>Conditions of Acceptance</h2>
    <div class="prose-section">
      <div class="prose-body">${c.conditionsOfAcceptance}</div>
    </div>` : ''}

    ${c.rejectionReason ? `
    <h2>Rejection Reason</h2>
    <div class="prose-section">
      <div class="prose-body csp-style-e41b9ed488">${c.rejectionReason}</div>
    </div>` : ''}

    <div class="footer">
      This certificate is issued under <strong>IEC 60076 / IS 2026 standards</strong><br>
      Generated: ${new Date().toLocaleString('en-IN')} · Transformer Field Service Platform
    </div>
  </div>
</body>
</html>`;

    const win = window.open('', '_blank');
    if (!win) { toast('Popup blocked — please allow popups for this site', 'danger'); return; }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 600);
  }

  /* ── Public API ─────────────────────────────────────────────────────── */

  return {
    render,
    openCreateModal,
    createCertificate,
    issueCertificate,
    acceptCertificate,
    rejectCertificate,
    _confirmReject,
    deleteCertificate,
    printCertificate,
  };

})();
