/**
 * views/contacts.js — Site Contact Directory (per-project contact book)
 */

const ViewContacts = globalThis.ViewContacts = (() => {

  const ROLES = [
    'CLIENT_ENGINEER',
    'UTILITY_ENGINEER',
    'SAFETY_OFFICER',
    'PROJECT_MANAGER',
    'QA_REPRESENTATIVE',
    'THIRD_PARTY_INSPECTOR',
    'SITE_SUPERVISOR',
    'CONTRACTOR',
    'OTHER',
  ];

  const ROLE_META = {
    CLIENT_ENGINEER:       { icon: '🏢', label: 'Client Engineer' },
    UTILITY_ENGINEER:      { icon: '⚡', label: 'Utility Engineer' },
    SAFETY_OFFICER:        { icon: '🦺', label: 'Safety Officer' },
    PROJECT_MANAGER:       { icon: '📋', label: 'Project Manager' },
    QA_REPRESENTATIVE:     { icon: '🔍', label: 'QA Representative' },
    THIRD_PARTY_INSPECTOR: { icon: '⚖️', label: 'Third-Party Inspector' },
    SITE_SUPERVISOR:       { icon: '👷', label: 'Site Supervisor' },
    CONTRACTOR:            { icon: '🔧', label: 'Contractor' },
    OTHER:                 { icon: '👤', label: 'Other' },
  };

  /* ── Helpers ──────────────────────────────────────────────────────── */
  function allContacts()            { return DB.all('contacts'); }
  function contactsByProject(pid)   { return DB.filter('contacts', c => c.projectId === pid); }
  function roleLabel(r)             { return (ROLE_META[r] || ROLE_META.OTHER).label; }
  function roleIcon(r)              { return (ROLE_META[r] || ROLE_META.OTHER).icon; }

  const LEGACY_ROLES = { CUSTOMER_EIC: 'CLIENT_ENGINEER', TPI: 'THIRD_PARTY_INSPECTOR', MANUFACTURER_REP: 'OTHER' };
  const WRITE_ROLES  = ['ADMIN', 'SERVICE_MANAGER', 'PLANT_HEAD', 'MANUFACTURER_ENGINEER', 'QA_INSPECTOR', 'SAFETY_OFFICER', 'THIRD_PARTY_INSPECTOR'];
  const DELETE_ROLES = ['ADMIN', 'SERVICE_MANAGER', 'PLANT_HEAD'];
  function contactName(c)  { return c.name || c.fullName || ''; }
  function contactRole(c)  { return LEGACY_ROLES[c.role] || c.role; }
  function canWrite()      { return Auth.can(WRITE_ROLES); }
  function canDelete()     { return Auth.can(DELETE_ROLES); }

  let _printHtml = '';
  let _emails = '';

  /* ── Main entry point ─────────────────────────────────────────────── */
  function render(projectId) {
    if (projectId) {
      renderForProject(projectId);
    } else {
      renderProjectPicker();
    }
  }

  /* ── Project picker ───────────────────────────────────────────────── */
  function renderProjectPicker() {
    setBreadcrumb([{ label: 'Contacts' }]);

    const projects = Projects.all();

    const cards = projects.length === 0
      ? `<div class="empty-state"><p>No projects found</p></div>`
      : `<div class="csp-style-bb85568578">
          ${projects.map(p => {
            const count = contactsByProject(p.id).length;
            return `<div class="card csp-style-29502a6f67">
              <div>
                <div class="csp-style-d433c2e6e1">${esc(p.title)}</div>
                <div class="csp-style-728711384f">${esc(p.clientName || '—')}</div>
                <div class="csp-style-d8717c1a21">
                  <span class="badge badge-info">${p.projectCode}</span>
                  &nbsp;${count} contact${count !== 1 ? 's' : ''}
                </div>
              </div>
              <button class="btn btn-primary btn-sm" data-csp-onclick="${sealDelegatedAction`ViewContacts.render('${p.id}')`}">View Contacts</button>
            </div>`;
          }).join('')}
        </div>`;

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Contact Directory</div>
          <div class="page-sub">Site contacts organised by project</div>
        </div>
      </div>
      ${cards}
    `);
  }

  /* ── Per-project contact list ─────────────────────────────────────── */
  function renderForProject(projectId) {
    const project = Projects.find(projectId);
    if (!project) {
      toast('Project not found', 'danger');
      renderProjectPicker();
      return;
    }

    setBreadcrumb([
      { label: 'Contacts', href: '/contacts' },
      { label: project.title },
    ]);

    const all      = contactsByProject(projectId);
    const emergency = all.filter(c => c.isEmergencyContact);
    const regular   = all.filter(c => !c.isEmergencyContact);
    const ordered   = [...emergency, ...regular];

    const grid = ordered.length === 0
      ? `<div class="empty-state"><p>No contacts yet for this project</p>
           ${canWrite() ? `<button class="btn btn-primary csp-style-8c40c9a553" data-csp-onclick="${sealDelegatedAction`ViewContacts.openAddModal('${projectId}')`}">+ Add First Contact</button>` : ''}
         </div>`
      : `<div class="csp-style-bb85568578">
          ${ordered.map(c => contactCardHtml(c)).join('')}
        </div>`;

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">${esc(project.title)}</div>
          <div class="page-sub">Site Contact Directory · ${all.length} contact${all.length !== 1 ? 's' : ''}</div>
        </div>
        <div class="csp-style-0b44c8adb4">
          <button class="btn btn-outline btn-sm" data-csp-onclick="${sealDelegatedAction`ViewContacts.exportContacts('${projectId}')`}">Export / Email</button>
          ${canWrite() ? `<button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewContacts.openAddModal('${projectId}')`}">+ Add Contact</button>` : ''}
        </div>
      </div>
      ${grid}
    `);
  }

  /* ── Contact card HTML ────────────────────────────────────────────── */
  function contactCardHtml(c) {
    const meta   = ROLE_META[contactRole(c)] || ROLE_META.OTHER;
    const emergBadge = c.isEmergencyContact
      ? `<span class="badge badge-danger csp-style-bf17975318">🚨 Emergency</span>`
      : '';

    const phoneHtml = c.phone
      ? `<div class="csp-style-7962ce13f7"><a href="tel:${c.phone}">${c.phone}</a></div>`
      : `<div class="csp-style-728711384f">No phone</div>`;

    const emailHtml = c.email
      ? `<div class="csp-style-7962ce13f7"><a href="mailto:${c.email}">${c.email}</a></div>`
      : `<div class="csp-style-728711384f">No email</div>`;

    const orgHtml = c.organisation
      ? `<div class="csp-style-7962ce13f7">${c.organisation}</div>`
      : '';

    return `<div class="card csp-style-406a1bc750">
      <div class="csp-style-3395e2db3b">
        <div>
          <div class="csp-style-d433c2e6e1">${esc(contactName(c))}</div>
          <div class="csp-style-728711384f">${meta.icon} ${meta.label}</div>
        </div>
        ${emergBadge}
      </div>
      ${orgHtml}
      ${phoneHtml}
      ${emailHtml}
      ${c.notes ? `<div class="csp-style-d393dd7480">${esc(c.notes)}</div>` : ''}
      ${canWrite() ? `<div class="csp-style-74271ebe60">
        <button class="btn btn-outline btn-sm" data-csp-onclick="${sealDelegatedAction`ViewContacts.openEditModal('${c.id}')`}">Edit</button>
        ${canDelete() && Auth.canDelete(c) ? `<button class="btn btn-danger btn-sm" data-csp-onclick="${sealDelegatedAction`ViewContacts.deleteContact('${c.id}')`}">Delete</button>` : ''}
      </div>` : ''}
    </div>`;
  }

  /* ── Add modal ────────────────────────────────────────────────────── */
  function openAddModal(projectId) {
    if (!canWrite()) { toast('You do not have permission to add contacts', 'danger'); return; }
    Modal.open('Add Contact', contactFormHtml(null, projectId), 'md');
    document.getElementById('contact-form').addEventListener('submit', e => {
      e.preventDefault();
      createContact(projectId);
    });
  }

  /* ── Edit modal ───────────────────────────────────────────────────── */
  function openEditModal(contactId) {
    if (!canWrite()) { toast('You do not have permission to edit contacts', 'danger'); return; }
    const c =DB.find('contacts', contactId);
    if (!c) { toast('Contact not found', 'danger'); return; }
    Modal.open('Edit Contact', contactFormHtml(c, c.projectId), 'md');
    document.getElementById('contact-form').addEventListener('submit', e => {
      e.preventDefault();
      updateContact(contactId);
    });
  }

  /* ── Form HTML (shared add/edit) ──────────────────────────────────── */
  function contactFormHtml(c, projectId) {
    const v = c ? { ...c, name: contactName(c), role: contactRole(c) } : {};
    const roleOptions = ROLES.map(r =>
      `<option value="${r}" ${v.role === r ? 'selected' : ''}>${roleIcon(r)} ${roleLabel(r)}</option>`
    ).join('');
    const AVAILABILITY = ['','AVAILABLE_24_7','BUSINESS_HOURS','ON_CALL','SITE_VISITS_ONLY'];

    return `<form id="contact-form">
      <div class="form-section-title">Personal Details</div>
      <div class="form-row">
        <div class="form-group">
          <label for="c-name" class="form-label">Name *</label>
          <input type="text" id="c-name" class="form-control" value="${esc(v.name || '')}" required placeholder="Full name" />
        </div>
        <div class="form-group">
          <label for="c-designation" class="form-label">Designation</label>
          <input type="text" id="c-designation" class="form-control" value="${v.designation || ''}" placeholder="e.g. Senior Engineer" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="c-org" class="form-label">Organisation</label>
          <input type="text" id="c-org" class="form-control" value="${v.organisation || ''}" placeholder="Company or department" />
        </div>
        <div class="form-group">
          <label for="c-dept" class="form-label">Department</label>
          <input type="text" id="c-dept" class="form-control" value="${v.department || ''}" placeholder="e.g. Projects, O&amp;M, Procurement" />
        </div>
      </div>
      <div class="form-group">
        <label for="c-role" class="form-label">Role *</label>
        <select id="c-role" class="form-control" required>
          ${roleOptions}
        </select>
      </div>

      <div class="form-section-title">Contact Details</div>
      <div class="form-row">
        <div class="form-group">
          <label for="c-phone" class="form-label">Phone</label>
          <input type="tel" id="c-phone" class="form-control" value="${v.phone || ''}" placeholder="+91 98765 43210" />
        </div>
        <div class="form-group">
          <label for="c-mobile" class="form-label">Mobile</label>
          <input type="tel" id="c-mobile" class="form-control" value="${v.mobile || ''}" placeholder="+91 98765 43210" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="c-email" class="form-label">Email</label>
          <input type="email" id="c-email" class="form-control" value="${v.email || ''}" placeholder="name@example.com" />
        </div>
        <div class="form-group">
          <label for="c-altphone" class="form-label">Alternate Phone</label>
          <input type="tel" id="c-altphone" class="form-control" value="${v.alternatePhone || ''}" placeholder="Office / landline" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="c-availability" class="form-label">Availability</label>
          <select id="c-availability" class="form-control">
            ${AVAILABILITY.map(a => `<option value="${a}" ${v.availability === a ? 'selected' : ''}>${a ? a.replace(/_/g,' ') : '— Not specified —'}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label for="c-certs" class="form-label">Certifications / Qualifications</label>
          <input type="text" id="c-certs" class="form-control" value="${v.certifications || ''}" placeholder="e.g. B.E. EE, CEng, Safety Officer" />
        </div>
      </div>
      <div class="form-group">
        <label for="c-address" class="form-label">Address</label>
        <textarea id="c-address" class="form-control" rows="2" placeholder="Mailing or site address…">${esc(v.address || '')}</textarea>
      </div>

      <div class="form-section-title">Emergency Contact</div>
      <div class="form-group csp-style-687c5ec762">
        <input class="csp-style-2f8e8ab1f2" type="checkbox" id="c-emergency" ${v.isEmergencyContact ? 'checked' : ''} />
        <label class="form-label csp-style-eb2e87276b" for="c-emergency">🚨 Mark as Emergency Contact</label>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="c-emname" class="form-label">Emergency Contact Name</label>
          <input type="text" id="c-emname" class="form-control" value="${v.emergencyContactName || ''}" placeholder="Next of kin / alternate emergency contact" />
        </div>
        <div class="form-group">
          <label for="c-emphone" class="form-label">Emergency Contact Phone</label>
          <input type="tel" id="c-emphone" class="form-control" value="${v.emergencyContactPhone || ''}" placeholder="+91 XXXXX XXXXX" />
        </div>
      </div>

      <div class="form-section-title">Notes</div>
      <div class="form-group">
        <label for="c-notes" class="form-label">Notes</label>
        <textarea id="c-notes" class="form-control" rows="2" placeholder="Additional notes, access requirements, expertise areas…">${esc(v.notes || '')}</textarea>
      </div>
      <div class="csp-style-a515b617fa">
        <button type="button" class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button type="submit" class="btn btn-primary">${c ? 'Save Changes' : 'Add Contact'}</button>
      </div>
    </form>`;
  }

  /* ── Collect form values ──────────────────────────────────────────── */
  function collectForm() {
    return {
      name:                  document.getElementById('c-name')?.value?.trim() || '',
      designation:           document.getElementById('c-designation')?.value?.trim() || '',
      organisation:          document.getElementById('c-org')?.value?.trim() || '',
      department:            document.getElementById('c-dept')?.value?.trim() || '',
      role:                  document.getElementById('c-role')?.value || 'OTHER',
      phone:                 document.getElementById('c-phone')?.value?.trim() || '',
      mobile:                document.getElementById('c-mobile')?.value?.trim() || '',
      email:                 document.getElementById('c-email')?.value?.trim() || '',
      alternatePhone:        document.getElementById('c-altphone')?.value?.trim() || '',
      availability:          document.getElementById('c-availability')?.value || null,
      certifications:        document.getElementById('c-certs')?.value?.trim() || '',
      address:               document.getElementById('c-address')?.value?.trim() || '',
      isEmergencyContact:    document.getElementById('c-emergency')?.checked || false,
      emergencyContactName:  document.getElementById('c-emname')?.value?.trim() || '',
      emergencyContactPhone: document.getElementById('c-emphone')?.value?.trim() || '',
      notes:                 document.getElementById('c-notes')?.value?.trim() || '',
    };
  }

  /* ── Create ───────────────────────────────────────────────────────── */
  function createContact(projectId) {
    if (!canWrite()) { toast('You do not have permission to add contacts', 'danger'); return; }
    const u    = Auth.currentUser();
    const data = collectForm();
    if (!data.name) { toast('Name is required', 'danger'); return; }
    data.projectId  = projectId;
    data.createdAt  = new Date().toISOString();
    data.updatedAt  = new Date().toISOString();
    const record = DB.insert('contacts', data);
    DB.audit(u.id, 'Contact', record.id, 'CREATE', null, data);
    toast(`${data.name} added`, 'success');
    Modal.close();
    renderForProject(projectId);
  }

  /* ── Update ───────────────────────────────────────────────────────── */
  function updateContact(contactId) {
    if (!canWrite()) { toast('You do not have permission to edit contacts', 'danger'); return; }
    const u    = Auth.currentUser();
    const prev = DB.find('contacts', contactId);
    if (!prev) { toast('Contact not found', 'danger'); return; }
    const patch = collectForm();
    if (!patch.name) { toast('Name is required', 'danger'); return; }
    patch.updatedAt = new Date().toISOString();
    DB.update('contacts', contactId, patch);
    DB.audit(u.id, 'Contact', contactId, 'UPDATE', prev, patch);
    toast(`${patch.name} updated`, 'success');
    Modal.close();
    renderForProject(prev.projectId);
  }

  /* ── Delete ───────────────────────────────────────────────────────── */
  function deleteContact(contactId) {
    if (!canDelete()) { toast('You do not have permission to delete contacts', 'danger'); return; }
    const c = DB.find('contacts', contactId);
    if (!c) { toast('Contact not found', 'danger'); return; }
    if (Auth.refuseDelete(c)) return;
    Modal.open('Delete Contact', `
      <p>Are you sure you want to delete <strong>${esc(contactName(c))}</strong>?</p>
      <p class="csp-style-5ca265cc6e">This action cannot be undone.</p>
      <div class="csp-style-785c8aced2">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-danger" data-csp-onclick="${sealDelegatedAction`ViewContacts._confirmDelete('${contactId}')`}">Delete</button>
      </div>
    `, 'sm');
  }

  function _confirmDelete(contactId) {
    if (!canDelete()) { toast('You do not have permission to delete contacts', 'danger'); return; }
    const u = Auth.currentUser();
    const c = DB.find('contacts', contactId);
    if (!c) { Modal.close(); return; }
    DB.delete('contacts', contactId);
    DB.audit(u.id, 'Contact', contactId, 'DELETE', c, null);
    toast(`${contactName(c)} deleted`, 'success');
    Modal.close();
    renderForProject(c.projectId);
  }

  /* ── Export / Email ───────────────────────────────────────────────── */
  function exportContacts(projectId) {
    const project  = Projects.find(projectId);
    const contacts = contactsByProject(projectId);

    if (contacts.length === 0) {
      toast('No contacts to export', 'warning');
      return;
    }

    const emails  = contacts.filter(c => c.email).map(c => c.email);
    const subject = encodeURIComponent(`Site Contacts — ${project ? project.title : 'Project'}`);
    const mailto  = `mailto:?bcc=${encodeURIComponent(emails.join(','))}&subject=${subject}`;

    // Print-friendly HTML
    const printRows = contacts.map(c => {
      const meta = ROLE_META[contactRole(c)] || ROLE_META.OTHER;
      return `<tr>
        <td>${esc(contactName(c))}${c.isEmergencyContact ? ' 🚨' : ''}</td>
        <td>${meta.icon} ${meta.label}</td>
        <td>${esc(c.organisation || '—')}</td>
        <td>${esc(c.phone || '—')}</td>
        <td>${esc(c.email || '—')}</td>
      </tr>`;
    }).join('');

    const printHtml = `<!DOCTYPE html><html><head><meta charset="utf-8">
      <title>Contact Directory — ${project ? esc(project.title) : ''}</title>
      <style>
        body { font-family: sans-serif; padding: 2rem; font-size: 13px; }
        h1   { font-size: 1.25rem; margin-bottom: .5rem; }
        p    { color: #666; margin-bottom: 1rem; }
        table{ border-collapse: collapse; width: 100%; }
        th,td{ border: 1px solid #ddd; padding: .4rem .65rem; text-align: left; }
        th   { background: #f5f5f5; font-weight: 600; }
      </style></head><body>
      <h1>Site Contact Directory</h1>
      <p>${project ? `${esc(project.title)} · ${esc(project.clientName || '')}` : ''} — Exported ${new Date().toLocaleDateString()}</p>
      <table>
        <thead><tr><th>Name</th><th>Role</th><th>Organisation</th><th>Phone</th><th>Email</th></tr></thead>
        <tbody>${printRows}</tbody>
      </table>
    </body></html>`;

    _printHtml = printHtml;
    _emails = emails.join(',');

    Modal.open('Export Contacts', `
      <p class="csp-style-16884469a8">
        <strong>${contacts.length}</strong> contact${contacts.length !== 1 ? 's' : ''} ·
        <strong>${emails.length}</strong> with email address${emails.length !== 1 ? 'es' : ''}
      </p>
      <div class="csp-style-4903128cb0">
        ${mailto.length < 2048
          ? `<a href="${mailto}" class="btn btn-primary">📧 Open in Email Client (BCC all)</a>`
          : `<button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewContacts._copyEmails()`}">📋 Copy All Emails</button>`
        }
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`ViewContacts._printContacts()`}">🖨 Print Contact List</button>
      </div>
      <div class="csp-style-1bc8a3f224">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Close</button>
      </div>
    `, 'sm');
  }

  function _printContacts() {
    const w = window.open('', '_blank', 'width=800,height=600');
    if (w) { w.document.write(_printHtml); w.document.close(); w.print(); }
  }

  function _copyEmails() {
    navigator.clipboard.writeText(_emails).then(() => toast('Emails copied to clipboard', 'success'));
  }

  /* ── Public API ───────────────────────────────────────────────────── */
  return {
    render,
    openAddModal,
    openEditModal,
    createContact,
    updateContact,
    deleteContact,
    exportContacts,
    _confirmDelete,
    _printContacts,
    _copyEmails,
  };
})();
