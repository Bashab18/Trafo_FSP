/**
 * views/users.js — User management (Admin / HQ Manager)
 */

const ViewUsers = (() => {

  const ROLES = [
    'ADMIN','HQ_MANAGER','MANUFACTURER_ENGINEER','QA_INSPECTOR',
    'CUSTOMER_REP','THIRD_PARTY_INSPECTOR','SAFETY_OFFICER','VIEWER',
  ];

  function render() {
    setBreadcrumb([{ label: 'Users' }]);
    if (!Auth.canDo('manageUsers') && !Auth.can(['HQ_MANAGER'])) {
      renderMain(`<div class="alert alert-danger">You do not have permission to manage users.</div>`);
      return;
    }

    const isAdmin = Auth.canDo('manageUsers');

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Users</div>
          <div class="page-sub">Manage platform accounts and roles</div>
        </div>
        <div class="page-actions">
          ${isAdmin ? `<button class="btn btn-primary" onclick="ViewUsers.openCreate()">${iconPlus()} Add User</button>` : ''}
        </div>
      </div>
      <div class="filter-bar">
        <input type="search" id="user-search" placeholder="Search name / email…" oninput="ViewUsers.applyFilter()">
        <select id="user-role" onchange="ViewUsers.applyFilter()">
          <option value="">All Roles</option>
          ${ROLES.map(r => `<option>${r}</option>`).join('')}
        </select>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>Name</th><th>Email</th><th>Role</th><th>Employee Code</th>
            <th>Competency</th><th>Status</th><th>Last Login</th><th>Actions</th>
          </tr></thead>
          <tbody id="user-tbody"></tbody>
        </table>
      </div>
    `);
    applyFilter();
  }

  function applyFilter() {
    const q  = (document.getElementById('user-search')?.value || '').toLowerCase();
    const r  = document.getElementById('user-role')?.value || '';
    let list = Users.all();
    if (q) list = list.filter(u => (u.fullName + u.email).toLowerCase().includes(q));
    if (r) list = list.filter(u => u.role === r);
    renderTable(list);
  }

  function renderTable(list) {
    const tbody = document.getElementById('user-tbody');
    if (!tbody) return;
    const isAdmin = Auth.canDo('manageUsers');
    const me = Auth.currentUser();
    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state"><p>No users found</p></div></td></tr>`;
      return;
    }
    tbody.innerHTML = list.map(u => `<tr>
      <td>
        <div class="flex items-center gap-2">
          <div class="user-avatar" style="width:24px;height:24px;font-size:.6rem;background:var(--blue-600);border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700">
            ${u.fullName.split(' ').map(n=>n[0]).slice(0,2).join('').toUpperCase()}
          </div>
          <span class="font-medium">${u.fullName}</span>${u.id === me.id ? ' <span class="badge badge-blue" style="font-size:.6rem">You</span>' : ''}
        </div>
      </td>
      <td class="text-sm">${u.email}</td>
      <td>${badge(u.role.replace(/_/g,' '))}</td>
      <td class="text-sm">${u.employeeCode}</td>
      <td class="text-sm">${u.competencyLevel||'—'}</td>
      <td>${u.isActive
            ? '<span class="badge badge-green">Active</span>'
            : '<span class="badge badge-red">Inactive</span>'}</td>
      <td class="text-sm">${fmtDateTime(u.lastLoginAt)}</td>
      <td>
        <div class="table-action-cell">
          ${isAdmin && u.id !== me.id ? `
            <button class="btn btn-secondary btn-sm" onclick="ViewUsers.openEdit('${u.id}')">${iconEdit()}</button>
            <button class="btn btn-${u.isActive?'danger':'success'} btn-sm" onclick="ViewUsers.toggleActive('${u.id}')">
              ${u.isActive ? 'Deactivate' : 'Activate'}
            </button>
          ` : ''}
          ${isAdmin && u.id !== me.id ? `
            <button class="btn btn-danger btn-sm" onclick="ViewUsers.confirmDelete('${u.id}')">${iconTrash()}</button>
          ` : ''}
        </div>
      </td>
    </tr>`).join('');
  }

  function openCreate() {
    Modal.open('Add User', formHtml(null));
    document.getElementById('user-form').addEventListener('submit', e => {
      e.preventDefault();
      const data = collectForm();
      if (Users.byEmail(data.email)) { toast('Email already in use', 'danger'); return; }
      Users.create(data, Auth.currentUser().id);
      Modal.close();
      toast('User created', 'success');
      render();
    });
  }

  function openEdit(id) {
    const u = Users.find(id);
    Modal.open('Edit User', formHtml(u));
    document.getElementById('user-form').addEventListener('submit', e => {
      e.preventDefault();
      const data = collectForm();
      delete data.passwordHash; // don't overwrite unless explicitly set
      const pw = document.getElementById('u-password').value;
      if (pw) data.passwordHash = pw;
      Users.update(id, data, Auth.currentUser().id);
      Modal.close();
      toast('User updated', 'success');
      render();
    });
  }

  function toggleActive(id) {
    const u = Users.find(id);
    Users.update(id, { isActive: !u.isActive }, Auth.currentUser().id);
    toast(`User ${u.isActive ? 'deactivated' : 'activated'}`, 'success');
    render();
  }

  function confirmDelete(id) {
    const u = Users.find(id);
    if (!confirm(`Delete user "${u.fullName}"? This cannot be undone.`)) return;
    Users.delete(id, Auth.currentUser().id);
    toast('User deleted', 'danger');
    render();
  }

  function formHtml(u) {
    const v = u || {};
    return `<form id="user-form">
      <div class="form-row">
        <div class="form-group">
          <label>Full Name *</label>
          <input id="u-name" name="fullName" required value="${v.fullName||''}">
        </div>
        <div class="form-group">
          <label>Employee Code *</label>
          <input name="employeeCode" required value="${v.employeeCode||''}" placeholder="EMP007">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Email *</label>
          <input name="email" type="email" required value="${v.email||''}">
        </div>
        <div class="form-group">
          <label>Phone</label>
          <input name="phone" value="${v.phone||''}" placeholder="+91-9876543210">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Role *</label>
          <select name="role" required>
            ${ROLES.map(r => `<option value="${r}" ${v.role===r?'selected':''}>${roleLabel(r)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Competency Level</label>
          <select name="competencyLevel">
            <option value="">—</option>
            ${['L1','L2','L3','L4'].map(l => `<option ${v.competencyLevel===l?'selected':''}>${l}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-group">
        <label>${u ? 'New Password (leave blank to keep)' : 'Password *'}</label>
        <input id="u-password" name="password" type="password" ${u?'':'required'} placeholder="••••••••">
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
        <button type="submit" class="btn btn-primary">${u ? 'Save Changes' : 'Create User'}</button>
      </div>
    </form>`;
  }

  function collectForm() {
    const f  = document.getElementById('user-form');
    const fd = new FormData(f);
    return {
      fullName:         fd.get('fullName'),
      employeeCode:     fd.get('employeeCode'),
      email:            fd.get('email').trim().toLowerCase(),
      phone:            fd.get('phone') || null,
      role:             fd.get('role'),
      competencyLevel:  fd.get('competencyLevel') || null,
      passwordHash:     fd.get('password'),
      isActive:         true,
    };
  }

  return { render, openCreate, openEdit, toggleActive, confirmDelete, applyFilter };
})();
