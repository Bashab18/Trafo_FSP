/**
 * attendance.js — Site Attendance Register
 * Check-in / check-out per engineer per day. Tracks hours on-site.
 * Source: Service Software Development Rev 1 spec.
 */

const ViewAttendance = (() => {

  const ROLES_ON_SITE = [
    'Site Engineer', 'Senior Engineer', 'QA Inspector', 'Safety Officer',
    'Commissioning Engineer', 'Subcontractor', 'Visitor', 'Client Representative', 'Other',
  ];

  /* ── Domain helpers ──────────────────────────────────────────── */
  const AttendanceRecords = {
    all()         { return DB.all('attendanceRecords').sort((a,b) => b.date.localeCompare(a.date)); },
    find(id)      { return DB.find('attendanceRecords', id); },
    byDate(date)  { return DB.filter('attendanceRecords', r => r.date === date); },
    byProject(pid){ return DB.filter('attendanceRecords', r => r.projectId === pid); },
    today()       { return AttendanceRecords.byDate(new Date().toISOString().slice(0,10)); },
    create(data,actor){ const r=DB.insert('attendanceRecords',data); DB.audit(actor,'Attendance',r.id,'CREATE',null,r); return r; },
    update(id,patch,actor){ const p=DB.find('attendanceRecords',id); const r=DB.update('attendanceRecords',id,patch); DB.audit(actor,'Attendance',id,'UPDATE',p,r); return r; },
    delete(id,actor){ const p=DB.find('attendanceRecords',id); DB.audit(actor,'Attendance',id,'DELETE',p,null); return DB.delete('attendanceRecords',id); },
    checkout(id,time,actor){
      const r = DB.find('attendanceRecords',id);
      if (!r) return null;
      const hours = r.checkInTime && time ? _calcHours(r.checkInTime, time) : null;
      return DB.update('attendanceRecords',id,{checkOutTime:time, hoursOnSite:hours});
    },
  };

  function _calcHours(inTime, outTime) {
    try {
      const [ih, im] = inTime.split(':').map(Number);
      const [oh, om] = outTime.split(':').map(Number);
      const mins = (oh * 60 + om) - (ih * 60 + im);
      return mins > 0 ? Math.round(mins / 6) / 10 : null; // hours to 1dp
    } catch { return null; }
  }

  /* ── Render ──────────────────────────────────────────────────── */
  function render(projectId) {
    setBreadcrumb([{ label: 'Site Attendance' }]);
    const today     = new Date().toISOString().slice(0,10);
    const todayRecs = AttendanceRecords.byDate(today);
    const allRecs   = AttendanceRecords.all();
    const presentNow = todayRecs.filter(r => r.checkInTime && !r.checkOutTime).length;

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Site Attendance Register</h2>
          <div class="page-sub">Engineer check-in/out and daily headcount</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="ViewAttendance.openAdd()">+ Check In</button>
        </div>
      </div>

      <!-- Today summary -->
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin-bottom:1.5rem">
        <div class="card" style="padding:1rem">
          <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase">On Site Now</div>
          <div style="font-size:1.75rem;font-weight:800;color:#16a34a">${presentNow}</div>
          <div style="font-size:.8rem;color:var(--gray-500)">Checked in today, not yet out</div>
        </div>
        <div class="card" style="padding:1rem">
          <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase">Today Total</div>
          <div style="font-size:1.75rem;font-weight:800;color:var(--gray-900)">${todayRecs.length}</div>
          <div style="font-size:.8rem;color:var(--gray-500)">${today}</div>
        </div>
        <div class="card" style="padding:1rem">
          <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase">Total Records</div>
          <div style="font-size:1.75rem;font-weight:800;color:var(--gray-900)">${allRecs.length}</div>
        </div>
        <div class="card" style="padding:1rem">
          <div style="font-size:.75rem;font-weight:700;color:var(--gray-500);text-transform:uppercase">Avg Hours/Day</div>
          <div style="font-size:1.75rem;font-weight:800;color:var(--gray-900)">${_avgHours(allRecs)}</div>
        </div>
      </div>

      <!-- Filter bar -->
      <div class="filter-bar">
        <input type="search" id="att-search" placeholder="Search name, company…"
          oninput="ViewAttendance.applyFilter()" style="min-width:200px">
        <input type="date" id="att-date" value="${today}" onchange="ViewAttendance.applyFilter()">
        <select id="att-role" onchange="ViewAttendance.applyFilter()">
          <option value="">All Roles</option>
          ${ROLES_ON_SITE.map(r=>`<option value="${r}">${r}</option>`).join('')}
        </select>
        <label style="display:flex;align-items:center;gap:.4rem;font-size:.875rem;cursor:pointer">
          <input type="checkbox" id="att-on-site" onchange="ViewAttendance.applyFilter()"> On site only
        </label>
      </div>

      <div class="card" style="padding:0;overflow:hidden">
        <div class="table-wrap" style="margin:0">
          <table>
            <thead><tr>
              ${SortTable.th('attendance','date','Date')}
              ${SortTable.th('attendance','personName','Name')}
              <th>Company</th>
              <th>Role</th>
              ${SortTable.th('attendance','checkInTime','Check In')}
              ${SortTable.th('attendance','checkOutTime','Check Out')}
              <th>Hours</th>
              <th>Status</th>
              <th></th>
            </tr></thead>
            <tbody id="att-tbody"><tr><td colspan="9" class="text-center text-muted">Loading…</td></tr></tbody>
          </table>
        </div>
        <div id="att-pagination"></div>
      </div>`);

    applyFilter();
  }

  function _avgHours(records) {
    const withHours = records.filter(r => r.hoursOnSite);
    if (!withHours.length) return '—';
    const avg = withHours.reduce((s,r) => s + (r.hoursOnSite||0), 0) / withHours.length;
    return avg.toFixed(1);
  }

  /* ── Add modal ───────────────────────────────────────────────── */
  function openAdd() {
    const today = new Date().toISOString().slice(0,10);
    const now   = new Date().toTimeString().slice(0,5);
    const projects = DB.all('projects');

    Modal.open('Site Check-In', `
      <form id="att-form" onsubmit="ViewAttendance.save(event)" style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
        <div class="form-group">
          <label>Name *</label>
          <input type="text" id="att-personName" required placeholder="Full name">
        </div>
        <div class="form-group">
          <label>Company / Organisation</label>
          <input type="text" id="att-company" placeholder="Employer or contractor name">
        </div>
        <div class="form-group">
          <label>Role on Site *</label>
          <select id="att-role-sel" required>
            ${ROLES_ON_SITE.map(r=>`<option value="${r}">${r}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Project</label>
          <select id="att-projectId">
            <option value="">— none —</option>
            ${projects.map(p=>`<option value="${p.id}">${p.title}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Date *</label>
          <input type="date" id="att-date-in" required value="${today}">
        </div>
        <div class="form-group">
          <label>Check-In Time *</label>
          <input type="time" id="att-checkInTime" required value="${now}">
        </div>
        <div class="form-group">
          <label>Check-Out Time</label>
          <input type="time" id="att-checkOutTime" placeholder="Leave blank if still on site">
        </div>
        <div class="form-group">
          <label>Badge / ID Number</label>
          <input type="text" id="att-badgeNumber" placeholder="Site badge or ID">
        </div>
        <div class="form-group" style="grid-column:1/-1">
          <label>Notes / Purpose</label>
          <textarea id="att-notes" rows="2" placeholder="e.g. Attending relay test, safety induction…"></textarea>
        </div>
        <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:.75rem">
          <button type="button" class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Check In</button>
        </div>
      </form>`);
  }

  function openEdit(id) {
    const r = AttendanceRecords.find(id);
    if (!r) return;
    openAdd();
    setTimeout(() => {
      document.getElementById('att-personName').value  = r.personName || '';
      document.getElementById('att-company').value     = r.company || '';
      document.getElementById('att-role-sel').value    = r.role || ROLES_ON_SITE[0];
      document.getElementById('att-projectId').value   = r.projectId || '';
      document.getElementById('att-date-in').value     = r.date || '';
      document.getElementById('att-checkInTime').value = r.checkInTime || '';
      document.getElementById('att-checkOutTime').value= r.checkOutTime || '';
      document.getElementById('att-badgeNumber').value = r.badgeNumber || '';
      document.getElementById('att-notes').value       = r.notes || '';
      const form = document.getElementById('att-form');
      if (form) form.dataset.editId = id;
    }, 50);
  }

  function save(e) {
    e.preventDefault();
    const editId = document.getElementById('att-form')?.dataset?.editId;
    const actor  = Auth.session()?.email || 'system';

    const inTime  = document.getElementById('att-checkInTime')?.value;
    const outTime = document.getElementById('att-checkOutTime')?.value || null;

    const data = {
      personName:   document.getElementById('att-personName')?.value.trim(),
      company:      document.getElementById('att-company')?.value.trim() || null,
      role:         document.getElementById('att-role-sel')?.value,
      projectId:    document.getElementById('att-projectId')?.value || null,
      date:         document.getElementById('att-date-in')?.value,
      checkInTime:  inTime,
      checkOutTime: outTime,
      hoursOnSite:  outTime ? _calcHours(inTime, outTime) : null,
      badgeNumber:  document.getElementById('att-badgeNumber')?.value.trim() || null,
      notes:        document.getElementById('att-notes')?.value.trim() || null,
    };

    const errors = Validate.check(data, {
      personName:  [Validate.required('Name')],
      role:        [Validate.required('Role')],
      date:        [Validate.required('Date')],
      checkInTime: [Validate.required('Check-In Time')],
    });
    if (errors) { Validate.showErrors(errors, document.getElementById('att-form')); return; }

    if (editId) { AttendanceRecords.update(editId, data, actor); Toast.show('Record updated.', 'success'); }
    else        { AttendanceRecords.create(data, actor);          Toast.show('Checked in.', 'success'); }

    Modal.close();
    render();
  }

  function quickCheckout(id) {
    const actor  = Auth.session()?.email || 'system';
    const now    = new Date().toTimeString().slice(0,5);
    AttendanceRecords.checkout(id, now, actor);
    Toast.show('Checked out.', 'success');
    render();
  }

  function applyFilter(resetPage = false) {
    if (resetPage) Paginator.resetPage('attendance');
    const q       = (document.getElementById('att-search')?.value || '').toLowerCase().trim();
    const dateVal = document.getElementById('att-date')?.value || '';
    const roleVal = document.getElementById('att-role')?.value || '';
    const onSite  = document.getElementById('att-on-site')?.checked;

    let list = AttendanceRecords.all();
    if (q)       list = list.filter(r => [r.personName||'',r.company||''].some(f=>f.toLowerCase().includes(q)));
    if (dateVal) list = list.filter(r => r.date === dateVal);
    if (roleVal) list = list.filter(r => r.role === roleVal);
    if (onSite)  list = list.filter(r => r.checkInTime && !r.checkOutTime);

    list = SortTable.sort(list, 'attendance', 'date');
    const { items } = Paginator.paginate(list, 'attendance');

    const tbody = document.getElementById('att-tbody');
    if (!tbody) return;
    if (items.length === 0) { tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted">No records found.</td></tr>'; return; }

    tbody.innerHTML = items.map(r => {
      const onSiteNow = r.checkInTime && !r.checkOutTime;
      return `<tr>
        <td>${Fmt.date(r.date)}</td>
        <td>${r.personName}</td>
        <td>${r.company||'—'}</td>
        <td>${r.role||'—'}</td>
        <td>${r.checkInTime||'—'}</td>
        <td>${r.checkOutTime||'—'}</td>
        <td>${r.hoursOnSite != null ? r.hoursOnSite + ' h' : '—'}</td>
        <td>${onSiteNow ? '<span class="badge badge-green">On Site</span>' : '<span class="badge badge-gray">Left</span>'}</td>
        <td style="white-space:nowrap">
          ${onSiteNow ? `<button class="btn btn-xs btn-primary" onclick="ViewAttendance.quickCheckout('${r.id}')">Check Out</button>` : ''}
          <button class="btn btn-xs btn-secondary" onclick="ViewAttendance.openEdit('${r.id}')">Edit</button>
          <button class="btn btn-xs btn-danger"    onclick="ViewAttendance.confirmDelete('${r.id}')">Del</button>
        </td>
      </tr>`;
    }).join('');

    const pag = document.getElementById('att-pagination');
    if (pag) pag.innerHTML = Paginator.renderBar(Paginator.paginate(list,'attendance'), 'attendance', 'ViewAttendance.applyFilter');
  }

  function confirmDelete(id) {
    const r = AttendanceRecords.find(id);
    if (!r) return;
    Modal.open('Confirm Delete', `
      <p>Delete attendance record for <strong>${r.personName}</strong> on <strong>${Fmt.date(r.date)}</strong>?</p>
      <div style="display:flex;justify-content:flex-end;gap:.75rem;margin-top:1rem">
        <button class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger"    onclick="ViewAttendance._doDelete('${id}')">Delete</button>
      </div>`);
  }

  function _doDelete(id) {
    AttendanceRecords.delete(id, Auth.session()?.email||'system');
    Modal.close();
    Toast.show('Record deleted.', 'success');
    render();
  }

  return { render, openAdd, openEdit, save, quickCheckout, applyFilter, confirmDelete, _doDelete };
})();
