/**
 * views/training.js — Training & Competency Matrix
 *
 * Tracks staff certifications, course records, and skill expiry.
 * Presents a 2D competency matrix (users × courses) with colour-coded
 * status cells and a course register management tab.
 *
 * Tables:
 *   trainingCourses — course catalogue with expiry validity
 *   trainingRecords — per-user completion records with computed expiry
 */

const ViewTraining = globalThis.ViewTraining = (() => {

  /* ── Constants ────────────────────────────────────────────────────────── */
  const CATEGORIES = [
    'ELECTRICAL_SAFETY', 'IEC_STANDARDS', 'FIRST_AID', 'FIRE_FIGHTING',
    'HEIGHTS', 'CONFINED_SPACE', 'RIGGING', 'DGA_ANALYSIS',
    'PTW_SYSTEM', 'TRANSFORMER_TECH', 'OTHER',
  ];

  const CATEGORY_LABEL = {
    ELECTRICAL_SAFETY: 'Electrical Safety',
    IEC_STANDARDS:     'IEC Standards',
    FIRST_AID:         'First Aid',
    FIRE_FIGHTING:     'Fire Fighting',
    HEIGHTS:           'Working at Heights',
    CONFINED_SPACE:    'Confined Space',
    RIGGING:           'Rigging',
    DGA_ANALYSIS:      'DGA Analysis',
    PTW_SYSTEM:        'PTW System',
    TRANSFORMER_TECH:  'Transformer Tech',
    OTHER:             'Other',
  };

  /* ── Current tab state ────────────────────────────────────────────────── */
  let _activeTab = 'matrix';

  /* ── Date helpers ─────────────────────────────────────────────────────── */
  function today()    { return new Date(); }
  function todayIso() { return today().toISOString().slice(0, 10); }

  function addMonths(dateStr, months) {
    if (!dateStr || !months) return null;
    const d = new Date(dateStr);
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + months);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return d.toISOString().slice(0, 10);
  }

  function daysDiff(iso) {
    if (!iso) return Infinity;
    const end = String(iso).length === 10 ? new Date(iso + 'T23:59:59') : new Date(iso);
    return Math.floor((end - today()) / 86400000);
  }

  function canManage() { return Auth.can(['ADMIN', 'SERVICE_MANAGER', 'SAFETY_OFFICER']); }

  /* ── Data helpers ─────────────────────────────────────────────────────── */
  function allCourses()  { return DB.all('trainingCourses').sort((a, b) => String(a.courseCode || '').localeCompare(String(b.courseCode || ''))); }
  function allRecords()  { return DB.all('trainingRecords'); }
  function activeUsers() { return DB.all('users').filter(u => u.isActive !== false); }

  function nextCourseCode() {
    const all = DB.all('trainingCourses');
    return `CRS-${String(all.length + 1).padStart(3, '0')}`;
  }

  function recordFor(userId, courseId) {
    // Return most recent non-superseded record for this user+course pair
    const recs = DB.filter('trainingRecords', r => r.userId === userId && r.courseId === courseId)
                   .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
    return recs[0] || null;
  }

  /* ── Status computation ───────────────────────────────────────────────── */
  function computeStatus(record, course) {
    if (!record)                    return 'NOT_DONE';
    if (!record.expiresAt)          return 'VALID';         // no expiry
    const days = daysDiff(record.expiresAt);
    if (days < 0)                   return 'EXPIRED';
    if (days <= 60)                 return 'EXPIRING_SOON';
    return 'VALID';
  }

  /* ── Status badge ─────────────────────────────────────────────────────── */
  function statusBadge(status) {
    const map = {
      VALID:         { cls: 'badge-success',  icon: '✓', label: 'Valid' },
      EXPIRING_SOON: { cls: 'badge-warning',  icon: '⚠', label: 'Expiring' },
      EXPIRED:       { cls: 'badge-danger',   icon: '✗', label: 'Expired' },
      NOT_DONE:      { cls: 'badge-outline',  icon: '—', label: '—' },
    };
    const m = map[status] || map.NOT_DONE;
    return `<span class="badge ${m.cls}">${m.icon}</span>`;
  }

  /* ── Expiry warnings ──────────────────────────────────────────────────── */
  function getExpiryWarnings() {
    const courses = allCourses();
    const users   = activeUsers();
    const results = [];

    users.forEach(u => {
      courses.forEach(c => {
        const rec    = recordFor(u.id, c.id);
        const status = computeStatus(rec, c);
        if (status === 'EXPIRING_SOON' || status === 'EXPIRED') {
          results.push({
            userName:   u.fullName,
            courseName: c.name,
            expiresAt:  rec ? rec.expiresAt : null,
            status,
            userId:     u.id,
            courseId:   c.id,
          });
        }
      });
    });

    return results;
  }

  /* ── Tab bar ──────────────────────────────────────────────────────────── */
  function tabBarHtml(active) {
    const tabs = [
      { key: 'matrix',  label: 'Competency Matrix' },
      { key: 'courses', label: 'Course Register' },
    ];
    return `<div class="tab-bar csp-style-3ffdc92604">
      ${tabs.map(t =>
        `<div class="tab-item${active === t.key ? ' active' : ''}"
              data-csp-onclick="${sealDelegatedAction`ViewTraining.switchTab('${t.key}')`}">${t.label}</div>`
      ).join('')}
    </div>`;
  }

  /* ── Matrix tab content ───────────────────────────────────────────────── */
  function contentMatrix() {
    const users   = activeUsers();
    const courses = allCourses();

    if (users.length === 0) {
      return `<div class="empty-state"><p>No active users found.</p></div>`;
    }
    if (courses.length === 0) {
      return `<div class="empty-state">
        <p>No training courses defined yet.</p>
        <button class="btn btn-primary csp-style-8c40c9a553"
          data-csp-onclick="${sealDelegatedAction`ViewTraining.switchTab('courses')`}">Go to Course Register</button>
      </div>`;
    }

    // Warning banner
    const warnings    = getExpiryWarnings();
    const warnExpiring = warnings.filter(w => w.status === 'EXPIRING_SOON').length;
    const warnExpired  = warnings.filter(w => w.status === 'EXPIRED').length;

    let bannerHtml = '';
    if (warnExpired > 0) {
      bannerHtml += `<div class="alert alert-warning csp-style-c5b093a5ac">
        ✗ <strong>${warnExpired}</strong> certification${warnExpired !== 1 ? 's' : ''} have <strong>expired</strong>.
        &nbsp;⚠ <strong>${warnExpiring}</strong> expiring within 60 days.
      </div>`;
    } else if (warnExpiring > 0) {
      bannerHtml += `<div class="alert alert-info csp-style-c5b093a5ac">
        ⚠ <strong>${warnExpiring}</strong> certification${warnExpiring !== 1 ? 's' : ''} expiring within 60 days.
      </div>`;
    }

    // Legend
    const legendHtml = `
      <div class="csp-style-62f8634a7d">
        <strong>Legend:</strong>
        <span><span class="badge badge-success">✓</span> Valid</span>
        <span><span class="badge badge-warning">⚠</span> Expiring ≤ 60 days</span>
        <span><span class="badge badge-danger">✗</span> Expired</span>
        <span><span class="badge badge-outline">—</span> Not done</span>
      </div>`;

    // Matrix table — sticky first column for user names
    const headerCols = courses.map(c =>
      `<th class="csp-style-6c9597facf">
        ${c.courseCode}</th>`
    ).join('');

    const canEditRecords = canManage();
    const bodyRows = users.map(u => {
      const cells = courses.map(c => {
        const rec    = recordFor(u.id, c.id);
        const status = computeStatus(rec, c);
        const tip    = rec
          ? `Completed: ${rec.completedAt || '?'}${rec.expiresAt ? ' · Expires: ' + rec.expiresAt : ''}`
          : (canEditRecords ? 'Click to add record' : 'Not recorded');
        return `<td data-csp-style="text-align:center;${canEditRecords ? 'cursor:pointer;' : ''}padding:.35rem"
                    title="${tip}"
                    ${canEditRecords ? `data-csp-onclick="${sealDelegatedAction`ViewTraining.openAddRecordModal('${u.id}','${c.id}')`}"` : ''}>
          ${statusBadge(status)}
        </td>`;
      }).join('');

      return `<tr>
        <td class="csp-style-fb3ac2e7e6">
          ${u.fullName}
          <div class="csp-style-348c0afd7f">${roleLabel(u.role)}</div>
        </td>
        ${cells}
      </tr>`;
    }).join('');

    return `
      ${bannerHtml}
      ${legendHtml}
      <div class="csp-style-0ddf068bfb">
        <table class="data-table csp-style-5b899c1534">
          <thead>
            <tr>
              <th class="csp-style-70822de97f">Staff Member</th>
              ${headerCols}
            </tr>
          </thead>
          <tbody>${bodyRows}</tbody>
        </table>
      </div>`;
  }

  /* ── Course Register tab content ─────────────────────────────────────── */
  function contentCourses() {
    const courses = allCourses();
    const records = allRecords();

    const canManageCourses = canManage();

    const rows = courses.length === 0
      ? `<tr><td colspan="6"><div class="empty-state"><p>No courses defined yet.</p></div></td></tr>`
      : courses.map(c => {
          const trained = records.filter(r => r.courseId === c.id).length;
          const validityLabel = c.validityMonths === 0 || !c.validityMonths
            ? '<span class="csp-style-e5242a0e2c">No expiry</span>'
            : `${c.validityMonths} month${c.validityMonths !== 1 ? 's' : ''}`;
          return `<tr>
            <td class="font-mono csp-style-a726b01e4d">${c.courseCode}</td>
            <td class="csp-style-eed0f8fb89">${esc(c.name)}</td>
            <td><span class="badge badge-info csp-style-0da13144de">${CATEGORY_LABEL[c.category] || c.category}</span></td>
            <td class="csp-style-d04bb165c0">${validityLabel}</td>
            <td class="csp-style-91a87015f4">
              ${trained > 0
                ? `<span class="badge badge-success">${trained}</span>`
                : `<span class="csp-style-e5242a0e2c">0</span>`}
            </td>
            <td>
              ${canManageCourses
                ? `<button class="btn btn-outline btn-sm" data-csp-onclick="${sealDelegatedAction`ViewTraining.openEditCourseModal('${c.id}')`}">${iconEdit()}</button>`
                : ''}
            </td>
          </tr>`;
        }).join('');

    return `
      <div class="csp-style-731d0d4818">
        ${canManageCourses ? `<button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewTraining.openAddCourseModal()`}">${iconPlus()} Add Course</button>` : ''}
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr>
            <th>Code</th><th>Name</th><th>Category</th><th>Validity</th>
            <th class="csp-style-91a87015f4">Staff Trained</th><th>Actions</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  /* ── Main render ──────────────────────────────────────────────────────── */
  function render(tab) {
    _activeTab = tab || 'matrix';
    setBreadcrumb([{ label: 'Training & Competency' }]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Training & Competency Matrix</div>
          <div class="page-sub">Staff certifications, skills register, and expiry tracking</div>
        </div>
      </div>

      ${tabBarHtml(_activeTab)}
      <div id="training-tab-content">
        ${_tabContent(_activeTab)}
      </div>
    `);
  }

  function _tabContent(tab) {
    return tab === 'courses' ? contentCourses() : contentMatrix();
  }

  /* ── Switch tab ───────────────────────────────────────────────────────── */
  function switchTab(tab) {
    _activeTab = tab;
    document.querySelectorAll('.tab-item').forEach(el => {
      const m = el.getAttribute('onclick')?.match(/'([^']+)'/);
      if (m) el.classList.toggle('active', m[1] === tab);
    });
    const content = document.getElementById('training-tab-content');
    if (content) content.innerHTML = _tabContent(tab);
  }

  /* ── Course form HTML ─────────────────────────────────────────────────── */
  function courseFormHtml(c) {
    const v = c || {};
    const catList = v.category && !CATEGORIES.includes(v.category) ? [v.category, ...CATEGORIES] : CATEGORIES;
    const catOpts = catList.map(cat =>
      `<option value="${cat}" ${v.category === cat ? 'selected' : ''}>${CATEGORY_LABEL[cat] || cat}</option>`
    ).join('');

    return `<form id="course-form">
      <div class="form-group">
        <label for="crs-f-name" class="form-label">Course Name *</label>
        <input class="form-control" id="crs-f-name" required
               value="${esc(v.name || '')}" placeholder="e.g. IEC 60076 Transformer Standards">
      </div>
      <div class="form-group">
        <label for="crs-f-category" class="form-label">Category *</label>
        <select class="form-control" id="crs-f-category" required>${catOpts}</select>
      </div>
      <div class="form-group">
        <label for="crs-f-validity" class="form-label">Validity (months)</label>
        <input class="form-control" type="number" id="crs-f-validity" min="0"
               value="${v.validityMonths || 0}"
               placeholder="0 = no expiry">
        <div class="csp-style-20d7e20fe1">Enter 0 for certifications with no expiry date.</div>
      </div>
      <div class="form-group">
        <label for="crs-f-desc" class="form-label">Description</label>
        <textarea class="form-control" id="crs-f-desc" rows="3"
                  placeholder="Course objectives and scope">${esc(v.description || '')}</textarea>
      </div>
      <div class="csp-style-762966ae72">
        <button type="button" class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button type="submit" class="btn btn-primary">${c ? 'Save Changes' : 'Add Course'}</button>
      </div>
    </form>`;
  }

  /* ── Add course modal ─────────────────────────────────────────────────── */
  function openAddCourseModal() {
    Modal.open('Add Training Course', courseFormHtml(null));
    document.getElementById('course-form').addEventListener('submit', e => {
      e.preventDefault();
      createCourse();
    });
  }

  /* ── Edit course modal ────────────────────────────────────────────────── */
  function openEditCourseModal(courseId) {
    const c = DB.find('trainingCourses', courseId);
    if (!c) { toast('Course not found', 'danger'); return; }
    Modal.open(`Edit Course — ${c.courseCode}`, courseFormHtml(c));
    document.getElementById('course-form').addEventListener('submit', e => {
      e.preventDefault();
      _updateCourse(courseId);
    });
  }

  /* ── Create course ────────────────────────────────────────────────────── */
  function createCourse() {
    const u    = Auth.currentUser();
    const name = document.getElementById('crs-f-name')?.value?.trim();
    if (!name) { toast('Course name is required', 'danger'); return; }

    const data = {
      courseCode:     nextCourseCode(),
      name,
      category:       document.getElementById('crs-f-category')?.value || 'OTHER',
      validityMonths: parseInt(document.getElementById('crs-f-validity')?.value || '0', 10),
      description:    document.getElementById('crs-f-desc')?.value?.trim() || null,
    };

    const rec = DB.insert('trainingCourses', data);
    DB.audit(u.id, 'TrainingCourse', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast('Course added ✓', 'success');
    switchTab('courses');
  }

  function _updateCourse(courseId) {
    const u    = Auth.currentUser();
    const prev = DB.find('trainingCourses', courseId);
    if (!prev) { toast('Course not found', 'danger'); return; }

    const name = document.getElementById('crs-f-name')?.value?.trim();
    if (!name) { toast('Course name is required', 'danger'); return; }

    const patch = {
      name,
      category:       document.getElementById('crs-f-category')?.value || 'OTHER',
      validityMonths: parseInt(document.getElementById('crs-f-validity')?.value || '0', 10),
      description:    document.getElementById('crs-f-desc')?.value?.trim() || null,
    };

    DB.update('trainingCourses', courseId, patch);
    DB.audit(u.id, 'TrainingCourse', courseId, 'UPDATE', prev, { ...prev, ...patch });
    Modal.close();
    toast('Course updated ✓', 'success');
    switchTab('courses');
  }

  /* ── Add record modal ─────────────────────────────────────────────────── */
  function openAddRecordModal(userId, courseId) {
    if (!canManage()) { toast('Not permitted', 'danger'); return; }
    const user  = DB.find('users', userId);
    const course = DB.find('trainingCourses', courseId);
    if (!user || !course) { toast('User or course not found', 'danger'); return; }

    const existing = recordFor(userId, courseId);
    const title    = `${user.fullName} — ${course.name}`;

    const currentStatus = existing ? computeStatus(existing, course) : 'NOT_DONE';
    const statusInfo    = existing
      ? `<div class="alert alert-info csp-style-f81e45979f">
           Current record: Completed <strong>${fmtDate(existing.completedAt)}</strong>
           ${existing.expiresAt ? ` · Expires <strong>${fmtDate(existing.expiresAt)}</strong>` : ' · No expiry'}
           &nbsp;${statusBadge(currentStatus)}
           <br>Saving a new record will replace this entry.
         </div>`
      : '';

    const validityNote = course.validityMonths > 0
      ? `<div class="csp-style-20d7e20fe1">
           Expiry will be auto-computed as completed date + ${course.validityMonths} months.
         </div>`
      : `<div class="csp-style-20d7e20fe1">This course has no expiry.</div>`;

    Modal.open(title, `
      ${statusInfo}
      <form id="record-form">
        <div class="form-group">
          <label for="rec-f-completed" class="form-label">Completed Date *</label>
          <input class="form-control" type="date" id="rec-f-completed" required
                 value="${existing ? existing.completedAt.slice(0, 10) : todayIso()}">
        </div>
        ${validityNote}
        <div class="form-group">
          <label for="rec-f-certref" class="form-label">Certificate Reference</label>
          <input class="form-control" id="rec-f-certref"
                 value="${existing ? (existing.certificateRef || '') : ''}"
                 placeholder="Certificate number or ID">
        </div>
        <div class="form-group">
          <label for="rec-f-provider" class="form-label">Training Provider</label>
          <input class="form-control" id="rec-f-provider"
                 value="${existing ? (existing.trainingProvider || '') : ''}"
                 placeholder="Organisation that delivered training">
        </div>
        <div class="form-group">
          <label for="rec-f-notes" class="form-label">Notes</label>
          <textarea class="form-control" id="rec-f-notes" rows="2"
                    placeholder="Any additional notes">${existing ? (existing.notes || '') : ''}</textarea>
        </div>
        <div class="csp-style-762966ae72">
          <button type="button" class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
          ${existing && Auth.can(['ADMIN'])
            ? `<button type="button" class="btn btn-danger" data-csp-onclick="${sealDelegatedAction`ViewTraining.deleteRecord('${existing.id}')`}">Delete</button>`
            : ''}
          <button type="submit" class="btn btn-primary">Save Record</button>
        </div>
      </form>
    `);

    document.getElementById('record-form').addEventListener('submit', e => {
      e.preventDefault();
      createRecord(userId, courseId);
    });
  }

  /* ── Create training record ───────────────────────────────────────────── */
  function createRecord(userId, courseId) {
    if (!canManage()) { toast('Not permitted', 'danger'); return; }
    const u     = Auth.currentUser();
    const course = DB.find('trainingCourses', courseId);
    if (!course) { toast('Course not found', 'danger'); return; }

    const completedAt = document.getElementById('rec-f-completed')?.value;
    if (!completedAt) { toast('Completed date is required', 'danger'); return; }

    const expiresAt = course.validityMonths > 0
      ? addMonths(completedAt, course.validityMonths)
      : null;

    const data = {
      userId,
      courseId,
      completedAt,
      expiresAt,
      certificateRef:   document.getElementById('rec-f-certref')?.value?.trim()  || null,
      trainingProvider: document.getElementById('rec-f-provider')?.value?.trim() || null,
      status:           computeStatus({ expiresAt }, course),
      notes:            document.getElementById('rec-f-notes')?.value?.trim()    || null,
    };

    // Delete existing record for this user+course to keep one active record
    const existing = recordFor(userId, courseId);
    if (existing && !Auth.canDelete(existing)) {   // a colleague's record: renew it in place
      DB.update('trainingRecords', existing.id, data);
      DB.audit(u.id, 'TrainingRecord', existing.id, 'UPDATE', existing, { ...existing, ...data });
      Modal.close();
      toast('Training record updated ✓', 'success');
      switchTab('matrix');
      return;
    }
    if (existing) {
      DB.audit(u.id, 'TrainingRecord', existing.id, 'DELETE', existing, null);
      DB.delete('trainingRecords', existing.id);
    }

    const rec = DB.insert('trainingRecords', data);
    DB.audit(u.id, 'TrainingRecord', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast('Training record added ✓', 'success');
    switchTab('matrix');
  }

  /* ── Edit record modal ────────────────────────────────────────────────── */
  function openEditRecordModal(recordId) {
    if (!canManage()) { toast('Not permitted', 'danger'); return; }
    const rec   = DB.find('trainingRecords', recordId);
    if (!rec) { toast('Record not found', 'danger'); return; }
    const user   = DB.find('users', rec.userId);
    const course = DB.find('trainingCourses', rec.courseId);
    if (!user || !course) { toast('User or course not found', 'danger'); return; }

    const title = `Edit Record — ${user.fullName} / ${course.name}`;

    Modal.open(title, `
      <form id="record-edit-form">
        <div class="form-group">
          <label for="redit-f-completed" class="form-label">Completed Date *</label>
          <input class="form-control" type="date" id="redit-f-completed" required
                 value="${rec.completedAt ? rec.completedAt.slice(0, 10) : ''}">
        </div>
        <div class="form-group">
          <label for="redit-f-certref" class="form-label">Certificate Reference</label>
          <input class="form-control" id="redit-f-certref"
                 value="${rec.certificateRef || ''}" placeholder="Certificate number or ID">
        </div>
        <div class="form-group">
          <label for="redit-f-notes" class="form-label">Notes</label>
          <textarea class="form-control" id="redit-f-notes" rows="2">${esc(rec.notes || '')}</textarea>
        </div>
        <div class="csp-style-762966ae72">
          <button type="button" class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    `);

    document.getElementById('record-edit-form').addEventListener('submit', e => {
      e.preventDefault();
      updateRecord(recordId);
    });
  }

  /* ── Update record ────────────────────────────────────────────────────── */
  function updateRecord(recordId) {
    if (!canManage()) { toast('Not permitted', 'danger'); return; }
    const u   = Auth.currentUser();
    const prev = DB.find('trainingRecords', recordId);
    if (!prev) { toast('Record not found', 'danger'); return; }
    const course = DB.find('trainingCourses', prev.courseId);

    const completedAt = document.getElementById('redit-f-completed')?.value;
    if (!completedAt) { toast('Completed date is required', 'danger'); return; }

    const expiresAt = course && course.validityMonths > 0
      ? addMonths(completedAt, course.validityMonths)
      : prev.expiresAt;

    const patch = {
      completedAt,
      expiresAt,
      certificateRef: document.getElementById('redit-f-certref')?.value?.trim() || null,
      notes:          document.getElementById('redit-f-notes')?.value?.trim()   || null,
      status:         computeStatus({ expiresAt }, course || {}),
    };

    DB.update('trainingRecords', recordId, patch);
    DB.audit(u.id, 'TrainingRecord', recordId, 'UPDATE', prev, { ...prev, ...patch });
    Modal.close();
    toast('Record updated ✓', 'success');
    switchTab('matrix');
  }

  /* ── Delete record ────────────────────────────────────────────────────── */
  function deleteRecord(recordId) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete training records', 'danger'); return; }
    const rec = DB.find('trainingRecords', recordId);
    if (!rec) { toast('Record not found', 'danger'); return; }
    Modal.confirmDanger('Delete Training Record', 'Delete this training record? This cannot be undone.', () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'TrainingRecord', recordId, 'DELETE', rec, null);
      DB.delete('trainingRecords', recordId);
      Modal.close();
      toast('Record deleted', 'success');
      switchTab('matrix');
    });
  }

  /* ── Public API ───────────────────────────────────────────────────────── */
  return {
    render,
    switchTab,
    openAddCourseModal,
    openEditCourseModal,
    createCourse,
    openAddRecordModal,
    createRecord,
    openEditRecordModal,
    updateRecord,
    deleteRecord,
    computeStatus,
    getExpiryWarnings,
  };
})();
