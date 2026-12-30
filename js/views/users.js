/**
 * views/users.js — User management with Roles & Permissions matrix
 * Accessible by: ADMIN (full CRUD) and SERVICE_MANAGER (view + My Access)
 */

const ViewUsers = globalThis.ViewUsers = (() => {

  const ROLES = [
    'ADMIN','SERVICE_MANAGER','PLANT_HEAD','MANUFACTURER_ENGINEER','QA_INSPECTOR',
    'CUSTOMER_REP','THIRD_PARTY_INSPECTOR','SAFETY_OFFICER','VIEWER',
  ];
  const LIVE_ROLES = ['VIEWER', 'FIELD_ENGINEER', 'QA_INSPECTOR', 'MANUFACTURER_ENGINEER', 'PROJECT_MANAGER', 'SERVICE_MANAGER', 'PLANT_HEAD', 'SAFETY_OFFICER', 'CUSTOMER_REP', 'THIRD_PARTY_INSPECTOR'];

  const ROLE_META = {
    ADMIN:                  { label: 'Administrator',          color: 'var(--brand-600)', bg: 'var(--brand-50)' },
    SERVICE_MANAGER:        { label: 'Service Manager',        color: 'var(--sky-700)', bg: 'var(--sky-100)' },
    PLANT_HEAD:             { label: 'Plant Head',             color: 'var(--emerald-800)', bg: 'var(--emerald-100)' },
    MANUFACTURER_ENGINEER:  { label: 'Manufacturer Engineer',  color: 'var(--emerald-700)', bg: 'var(--green-100)' },
    QA_INSPECTOR:           { label: 'QA Inspector',           color: 'var(--amber-700)', bg: 'var(--amber-100)' },
    CUSTOMER_REP:           { label: 'Customer Rep',           color: 'var(--purple-800)', bg: 'var(--purple-100)' },
    THIRD_PARTY_INSPECTOR:  { label: 'Third-Party Inspector',  color: 'var(--teal-700)', bg: 'var(--teal-100)' },
    SAFETY_OFFICER:         { label: 'Safety Officer',         color: 'var(--red-700)', bg: 'var(--red-100)' },
    VIEWER:                 { label: 'Viewer',                 color: 'var(--gray-600)', bg: 'var(--gray-100)' },
    // Legacy alias — kept for display of old records
    HQ_MANAGER:             { label: 'Service Manager (legacy)', color: 'var(--sky-700)', bg: 'var(--sky-100)' },
  };

  // Permission categories for the matrix display
  const PERM_GROUPS = [
    {
      group: 'System Administration',
      perms: ['manageUsers','manageSettings','manageTemplates','manageSync','viewAudit'],
    },
    {
      group: 'Project & Work Execution',
      perms: ['manageProjects','manageTransformers','createWorkOrder','approveWorkOrder','updateStep'],
    },
    {
      group: 'Testing & Diagnostics',
      perms: ['accessTesting','addTestRecord','manageHealthIndex','manageOilOps'],
    },
    {
      group: 'Quality & Defects',
      perms: ['manageDefects','manageQuality'],
    },
    {
      group: 'Safety & Compliance',
      perms: ['accessPTW','issuePTW','manageLOTO','manageSafety','accessSafety'],
    },
    {
      group: 'Field Operations',
      perms: ['manageOperations','accessOperations'],
    },
    {
      group: 'Asset Management',
      perms: ['manageAssets','manageProcurement','manageCosts','accessAssets'],
    },
    {
      group: 'Reports & Handover',
      perms: ['viewReports','viewHandover','manageReports'],
    },
    {
      group: 'Complaints',
      perms: ['submitComplaint','manageComplaints','viewAllComplaints','resolveComplaints'],
    },
  ];

  /* ── Active tab state ─────────────────────────────────────────────── */
  let _activeTab = 'users';
  let _liveUsers = null;

  /* ── Entry point ──────────────────────────────────────────────────── */
  function render(tab) {
    if (tab) _activeTab = tab;
    setBreadcrumb([{ label: 'Users & Access Control' }]);

    const canAdmin  = Auth.canDo('manageUsers');
    const canView   = canAdmin || Auth.can(['SERVICE_MANAGER']);

    if (!canView) {
      renderMain(`<div class="alert alert-danger">You do not have permission to access this section.</div>`);
      return;
    }

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Users &amp; Access Control</div>
          <div class="page-sub">Manage accounts, roles, and view the permission matrix</div>
        </div>
        <div class="page-actions">
          ${canAdmin ? `<button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewUsers.openCreate()`}">${iconPlus()} Add User</button>` : ''}
        </div>
      </div>

      <!-- Tab navigation -->
      <div class="csp-style-2b5cb17926">
        ${[
          ['users',       'Users',               `${iconPerson()} Users`],
          ['permissions', 'Roles & Permissions',  '🔐 Roles & Permissions'],
          ['myaccess',    'My Access',             '👤 My Access'],
        ].map(([id, , lbl]) => `
          <button data-csp-onclick="${sealDelegatedAction`ViewUsers.switchTab('${id}')`}"
            id="tab-${id}"
            data-csp-style="padding:.6rem 1.2rem;border:none;background:none;cursor:pointer;font-size:.875rem;font-weight:600;
                   border-bottom:2px solid ${_activeTab===id ? 'var(--indigo-600)' : 'transparent'};
                   color:${_activeTab===id ? 'var(--indigo-600)' : 'var(--slate-500)'};
                   margin-bottom:-2px;transition:color .15s">
            ${lbl}
          </button>`
        ).join('')}
      </div>

      <div id="tab-content"></div>
    `);

    renderTab(_activeTab);
  }

  function switchTab(tab) {
    _activeTab = tab;
    // update tab styles
    ['users','permissions','myaccess'].forEach(id => {
      const el = document.getElementById(`tab-${id}`);
      if (!el) return;
      el.style.borderBottomColor = id === tab ? 'var(--indigo-600)' : 'transparent';
      el.style.color             = id === tab ? 'var(--indigo-600)' : 'var(--slate-500)';
    });
    renderTab(tab);
  }

  function renderTab(tab) {
    const el = document.getElementById('tab-content');
    if (!el) return;
    if (tab === 'users')       el.innerHTML = usersTabHtml();
    else if (tab === 'permissions') el.innerHTML = permissionsTabHtml();
    else if (tab === 'myaccess')    el.innerHTML = myAccessTabHtml();

    if (tab === 'users') {
      if (Auth.getSession()?.live) loadLiveUsers();
      else applyFilter();
    }
  }

  async function loadLiveUsers() {
    const tbody = document.getElementById('user-tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="7">Loading organization accounts…</td></tr>';
    try {
      const result = await TFSPApi.listUsers();
      _liveUsers = result.items || [];
      if (document.getElementById('user-tbody') === tbody) applyFilter();
    } catch (error) {
      tbody.innerHTML = `<tr><td colspan="7">${esc(error.message || 'Could not load accounts')}</td></tr>`;
    }
  }

  /* ════════════════════════════════════════════════════════════════════
   * TAB 1 — Users
   * ════════════════════════════════════════════════════════════════════ */
  function usersTabHtml() {
    return `
      <div class="filter-bar">
        <input type="search" id="user-search" placeholder="Search name / email / code…" data-csp-oninput="${sealDelegatedAction`ViewUsers.applyFilter()`}">
        <select id="user-role-filter" data-csp-onchange="${sealDelegatedAction`ViewUsers.applyFilter()`}">
          <option value="">All Roles</option>
          ${ROLES.map(r => `<option value="${r}">${ROLE_META[r]?.label || r}</option>`).join('')}
        </select>
        <select id="user-status-filter" data-csp-onchange="${sealDelegatedAction`ViewUsers.applyFilter()`}">
          <option value="">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>User</th>
            <th>Role</th>
            <th>Department</th>
            <th>Competency</th>
            <th>Status</th>
            <th>Last Login</th>
            <th>Actions</th>
          </tr></thead>
          <tbody id="user-tbody"></tbody>
        </table>
      </div>
    `;
  }

  function applyFilter() {
    const q   = (document.getElementById('user-search')?.value || '').toLowerCase();
    const r   = document.getElementById('user-role-filter')?.value || '';
    const st  = document.getElementById('user-status-filter')?.value || '';
    let list  = Auth.getSession()?.live ? (_liveUsers || []).map(u => ({ ...u, fullName: u.display_name, isActive: u.is_active })) : Users.all();
    if (q)  list = list.filter(u => (u.fullName + u.email + (u.employeeCode||'')).toLowerCase().includes(q));
    if (r)  list = list.filter(u => u.role === r);
    if (st === 'active')   list = list.filter(u => u.isActive);
    if (st === 'inactive') list = list.filter(u => !u.isActive);
    if (Auth.getSession()?.live) {
      const tbody = document.getElementById('user-tbody');
      if (tbody) tbody.innerHTML = list.length ? list.map(u => `<tr><td>${esc(u.fullName)}<br><small>${esc(u.email)}</small></td><td>${esc(u.role)}${needsAssignment(u) ? '<br><span class="badge badge-yellow">No transformer assigned</span>' : ''}</td><td>—</td><td>—</td><td>${u.isActive ? 'Active' : 'Inactive'}</td><td>—</td><td>${Auth.currentUser()?.id !== u.id && Auth.canDo('manageUsers') && u.is_active ? `<button class="btn btn-secondary btn-sm" data-manage-user="${esc(u.id)}">Manage access</button>` : '—'}</td></tr>`).join('') : '<tr><td colspan="7">No organization accounts found</td></tr>';
      tbody?.querySelectorAll('[data-manage-user]').forEach(button => button.addEventListener('click', () => openLiveRole(button.dataset.manageUser)));
    } else renderTable(list);
  }

  /* A customer representative with no other role only sees one transformer.
     Without an assignment the server shows them nothing but their own records. */
  function needsAssignment(user) {
    return user.role === 'CUSTOMER_REP' && !(user.extra_roles || []).length && !user.assigned_transformer_id;
  }

  function assignmentOptions(currentId) {
    const items = Transformers.all().map(t => ({ id: t.id, label: t.tagNumber || t.id }))
      .sort((a, b) => String(a.label).localeCompare(String(b.label)));
    // Keep an assignment this device has not downloaded, so saving does not drop it.
    if (currentId && !items.some(t => t.id === currentId)) items.unshift({ id: currentId, label: `Current assignment (${currentId})` });
    return `<option value="">— Not assigned —</option>${items.map(t => `<option value="${esc(t.id)}" ${t.id === currentId ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}`;
  }

  function openLiveRole(id) {
    const user = _liveUsers?.find(u => u.id === id);
    if (!user || !Auth.canDo('manageUsers')) return;
    const roles = LIVE_ROLES;
    Modal.open('Manage access', `<p>${esc(user.display_name)} · ${esc(user.email)}</p>
      <label for="live-user-role" class="form-label">Primary role</label>
      <select id="live-user-role" class="form-control">${roles.map(r => `<option value="${r}" ${user.role === r ? 'selected' : ''}>${esc(r.replaceAll('_', ' '))}</option>`).join('')}</select>
      <p class="text-sm csp-style-aa3d7e606e">Grant another role for as long as needed. Uncheck it later to revoke it.</p>
      <div id="live-extra-roles">${roles.map(r => `<label class="csp-style-39a7f07a38"><input type="checkbox" value="${r}" ${(user.extra_roles || []).includes(r) ? 'checked' : ''}> ${esc(r.replaceAll('_', ' '))}</label>`).join('')}</div>
      <div id="live-assignment" hidden>
        <label for="live-assigned-transformer" class="form-label">Assigned transformer</label>
        <select id="live-assigned-transformer" class="form-control">${assignmentOptions(user.assigned_transformer_id)}</select>
        <p class="text-sm" id="live-assignment-note" role="status"></p>
      </div>
      <div class="csp-style-d163b1e445" id="live-role-preview"></div>
      <p class="text-sm">Saving signs this person out. Updated access applies at their next sign-in.</p>
      <button id="save-live-role" class="btn btn-primary">Save access</button>
      <button id="reset-live-password" class="btn btn-secondary">Reset password</button>
      <button id="deactivate-live-user" class="btn btn-danger">Deactivate user</button>`, 'lg');
    const primary = document.getElementById('live-user-role');
    const extras = [...document.querySelectorAll('#live-extra-roles input')];
    const assigned = document.getElementById('live-assigned-transformer');
    function updateAssignmentNote(grantedRoles) {
      document.getElementById('live-assignment').hidden = !grantedRoles.includes('CUSTOMER_REP');
      document.getElementById('live-assignment-note').textContent = grantedRoles.length > 1
        ? 'Another role is granted, so this person can see the whole organization.'
        : assigned.value ? 'This person sees only this transformer, its project and their own records.'
          : 'No transformer assigned: this person sees only records they created.';
    }
    function updatePreview() {
      extras.forEach(box => { if (box.value === primary.value) { box.checked = false; box.disabled = true; } else box.disabled = false; });
      const grantedRoles = [primary.value, ...extras.filter(box => box.checked).map(box => box.value)];
      updateAssignmentNote(grantedRoles);
      const permissions = Auth.allPerms();
      const granted = permissions.filter(p => p.roles.some(r => grantedRoles.includes(r)));
      const denied = permissions.filter(p => !granted.includes(p));
      const grouped = (items, isGranted) => PERM_GROUPS.map(group => {
        const entries = items.filter(p => group.perms.includes(p.key));
        return entries.length ? `<div><strong>${esc(group.group)}</strong><div class="csp-style-1fecb392d9">${entries.map(p => `<span class="badge" data-csp-style="${isGranted ? 'background:#dcfce7;color:#166534' : 'background:#f1f5f9;color:#64748b'}">${isGranted ? '✓ ' : '— '}${esc(p.label)}</span>`).join('')}</div></div>` : '';
      }).join('');
      document.getElementById('live-role-preview').innerHTML = `<div><strong>✓ Can access (${granted.length})</strong>${grouped(granted, true)}</div><div><strong>— Not accessible (${denied.length})</strong>${grouped(denied, false)}</div>`;
    }
    primary.addEventListener('change', updatePreview);
    extras.forEach(box => box.addEventListener('change', updatePreview));
    assigned.addEventListener('change', updatePreview);
    updatePreview();
    document.getElementById('reset-live-password').addEventListener('click', async event => {
      if (!confirm('Reset this password and sign out the user?')) return;
      event.currentTarget.disabled = true;
      try { const result = await TFSPApi.resetUserPassword(id); showIssuedPassword(user.email, result.temporary_password); }
      catch (error) { document.getElementById('reset-live-password').disabled = false; toast(error.message || 'Password reset failed', 'error'); }
    });
    document.getElementById('deactivate-live-user').addEventListener('click', async event => {
      if (!confirm('Deactivate this account and revoke its sessions?')) return;
      event.currentTarget.disabled = true;
      try { await TFSPApi.deactivateUser(id); Modal.close(); await loadLiveUsers(); toast('User deactivated', 'success'); }
      catch (error) { document.getElementById('deactivate-live-user').disabled = false; toast(error.message || 'Deactivation failed', 'error'); }
    });
    document.getElementById('save-live-role').addEventListener('click', async () => {
      const button = document.getElementById('save-live-role');
      button.disabled = true;
      try {
        await TFSPApi.updateUserExtraRoles(id, primary.value, extras.filter(box => box.checked).map(box => box.value));
        if ((assigned.value || null) !== (user.assigned_transformer_id || null)) await TFSPApi.updateUserAssignedTransformer(id, assigned.value || null);
        Modal.close();
        await loadLiveUsers();
        toast('Role updated', 'success');
      } catch (error) { button.disabled = false; toast(error.message || 'Role update failed', 'error'); }
    });
  }

  function renderTable(list) {
    const tbody   = document.getElementById('user-tbody');
    if (!tbody) return;
    const canAdmin = Auth.canDo('manageUsers');
    const me = Auth.currentUser();

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><p>No users found</p></div></td></tr>`;
      return;
    }

    tbody.innerHTML = list.map(u => {
      const rm = ROLE_META[u.role] || { label: u.role, color: 'var(--gray-500)', bg: 'var(--gray-100)' };
      const initials = u.fullName.split(' ').map(n=>n[0]).slice(0,2).join('').toUpperCase();
      return `<tr>
        <td>
          <div class="csp-style-ca3a13f3fd">
            <div class="avatar avatar-sm" data-csp-style="background:${rm.color};color:#fff;flex-shrink:0">
              ${initials}
            </div>
            <div>
              <div class="csp-style-3c8d2aa8b7">${esc(u.fullName)}
                ${u.id === me.id ? `<span class="badge badge-blue csp-style-3fd13ab8c3">You</span>` : ''}
              </div>
              <div class="csp-style-4d4e1cfdca">${u.email} &middot; ${u.employeeCode}</div>
            </div>
          </div>
        </td>
        <td>
          <span data-csp-style="display:inline-flex;align-items:center;gap:.3rem;padding:.22rem .6rem;border-radius:9999px;
                       background:${rm.bg};color:${rm.color};font-size:.75rem;font-weight:600;white-space:nowrap">
            ${rm.label}
          </span>
        </td>
        <td class="text-sm">${u.department || '—'}</td>
        <td>
          ${u.competencyLevel
            ? `<span class="badge csp-style-8d589a2524">${u.competencyLevel}</span>`
            : '<span class="csp-style-6b575d8b6c">—</span>'}
        </td>
        <td>${u.isActive
              ? '<span class="badge badge-green">Active</span>'
              : '<span class="badge badge-red">Inactive</span>'}</td>
        <td class="text-sm csp-style-3a31fa1dca">${u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : 'Never'}</td>
        <td>
          <div class="table-action-cell">
            <button class="btn btn-secondary btn-sm" title="View permissions"
              data-csp-onclick="${sealDelegatedAction`ViewUsers.showUserPerms('${u.id}')`}">
              🔐
            </button>
            ${canAdmin && u.id !== me.id ? `
              <button class="btn btn-secondary btn-sm" data-csp-onclick="${sealDelegatedAction`ViewUsers.openEdit('${u.id}')`}">${iconEdit()}</button>
              <button class="btn btn-${u.isActive?'danger':'success'} btn-sm"
                data-csp-onclick="${sealDelegatedAction`ViewUsers.toggleActive('${u.id}')`}">
                ${u.isActive ? 'Deactivate' : 'Activate'}
              </button>
              <button class="btn btn-danger btn-sm" data-csp-onclick="${sealDelegatedAction`ViewUsers.confirmDelete('${u.id}')`}">${iconTrash()}</button>
            ` : ''}
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  /* ════════════════════════════════════════════════════════════════════
   * TAB 2 — Roles & Permissions Matrix
   * ════════════════════════════════════════════════════════════════════ */
  function permissionsTabHtml() {
    const allPerms = Auth.allPerms();
    const permMap  = Object.fromEntries(allPerms.map(p => [p.key, p]));

    // Compact role abbreviations for column headers
    const colLabels = {
      ADMIN:                 'Admin',
      SERVICE_MANAGER:       'Svc Mgr',
      PLANT_HEAD:            'Plant Hd',
      MANUFACTURER_ENGINEER: 'Eng.',
      QA_INSPECTOR:          'QA',
      CUSTOMER_REP:          'Cust.',
      THIRD_PARTY_INSPECTOR: '3rd Party',
      SAFETY_OFFICER:        'Safety',
      VIEWER:                'Viewer',
    };

    const groupHtml = PERM_GROUPS.map(({ group, perms }) => `
      <tr>
        <td class="csp-style-961e08bfb9" colspan="${ROLES.length + 1}"
         >
          ${group}
        </td>
      </tr>
      ${perms.map(pkey => {
        const pd = permMap[pkey];
        if (!pd) return '';
        return `<tr>
          <td class="csp-style-08c2b6881c">
            ${pd.label}
          </td>
          ${ROLES.map(r => {
            const has = pd.roles.includes(r);
            const rm  = ROLE_META[r] || {};
            return `<td class="csp-style-2c087453ac">
              ${has
                ? `<span title="${rm.label||r} can ${pd.label}"
                     data-csp-style="display:inline-block;width:20px;height:20px;border-radius:50%;
                            background:${rm.color||'var(--gray-500)'};color:#fff;font-size:.65rem;
                            line-height:20px;text-align:center;font-weight:700">✓</span>`
                : `<span class="csp-style-fd15b66228">—</span>`}
            </td>`;
          }).join('')}
        </tr>`;
      }).join('')}
    `).join('');

    return `
      <div class="csp-style-18729cb93a">
        <div>
          <div class="csp-style-2ac55f023d">Permission Matrix</div>
          <div class="csp-style-90d2d0eb05">What each role can do across all platform modules</div>
        </div>
        <div class="csp-style-48591d9c7d">
          ${ROLES.map(r => {
            const rm = ROLE_META[r] || { label: r, color: 'var(--gray-500)', bg: 'var(--gray-100)' };
            return `<span data-csp-style="padding:.2rem .6rem;border-radius:9999px;background:${rm.bg};
                                 color:${rm.color};font-size:.7rem;font-weight:600">${rm.label}</span>`;
          }).join('')}
        </div>
      </div>

      <div class="csp-style-ca4a26d547">
        <table class="csp-style-796deaa00c">
          <thead>
            <tr class="csp-style-86a6435d0d">
              <th class="csp-style-ed33e1ece5">
                Permission
              </th>
              ${ROLES.map(r => {
                const rm = ROLE_META[r] || {};
                return `<th data-csp-style="padding:.6rem .5rem;text-align:center;color:${rm.color||'#fff'};
                                   font-size:.7rem;font-weight:700;min-width:62px;
                                   background:${rm.bg ? rm.bg.replace(')',',0.15)').replace('rgb','rgba') : 'var(--slate-700)'}">
                  ${colLabels[r] || r}
                </th>`;
              }).join('')}
            </tr>
          </thead>
          <tbody class="csp-style-2a77131443">
            ${groupHtml}
          </tbody>
        </table>
      </div>

      <div class="csp-style-2f1362293e">
        <strong class="csp-style-e71c1b583c">Note:</strong>
        Route guards enforce these permissions at the router level — a user cannot navigate to a
        restricted page by manually typing a URL. Sidebar items are also filtered to show only
        accessible modules for each role.
      </div>
    `;
  }

  /* ════════════════════════════════════════════════════════════════════
   * TAB 3 — My Access
   * ════════════════════════════════════════════════════════════════════ */
  function myAccessTabHtml() {
    const me       = Auth.currentUser();
    const myPerms  = Auth.myPerms();
    const allPerms = Auth.allPerms();
    const labelled = new Set(allPerms.map(p => p.key));
    const myPermsL = myPerms.filter(k => labelled.has(k));
    const rm       = ROLE_META[me?.role] || { label: me?.role, color: 'var(--gray-500)', bg: 'var(--gray-100)' };

    const grantedHtml = PERM_GROUPS.map(({ group, perms }) => {
      const grantedInGroup = perms.filter(k => myPerms.includes(k));
      if (grantedInGroup.length === 0) return '';
      return `
        <div class="csp-style-3ffdc92604">
          <div class="csp-style-84e35f3e5b">${group}</div>
          <div class="csp-style-9ffc031a03">
            ${grantedInGroup.map(k => {
              const pd = allPerms.find(p => p.key === k);
              return `<span class="csp-style-57aecdc3d2">
                ✓ ${pd ? pd.label : k}
              </span>`;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');

    const deniedGroups = PERM_GROUPS.map(({ group, perms }) => {
      const denied = perms.filter(k => !myPerms.includes(k));
      if (denied.length === 0) return '';
      return `
        <div class="csp-style-3ffdc92604">
          <div class="csp-style-84e35f3e5b">${group}</div>
          <div class="csp-style-9ffc031a03">
            ${denied.map(k => {
              const pd = allPerms.find(p => p.key === k);
              return `<span class="csp-style-d78b3e1290">
                — ${pd ? pd.label : k}
              </span>`;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');

    return `
      <!-- Profile card -->
      <div class="csp-style-b9d9c522fc">
        <div class="avatar avatar-xl" data-csp-style="background:${rm.color};color:#fff;flex-shrink:0">
          ${(me?.fullName||'').split(' ').map(n=>n[0]).slice(0,2).join('').toUpperCase()}
        </div>
        <div>
          <div class="csp-style-2e678daace">${me?.fullName}</div>
          <div class="csp-style-90d2d0eb05">${me?.email} · ${me?.employeeCode}</div>
          <div class="csp-style-f2ca0a5af9">
            <span data-csp-style="padding:.22rem .6rem;border-radius:9999px;background:${rm.bg};
                         color:${rm.color};font-size:.75rem;font-weight:700">${rm.label}</span>
            ${me?.department ? `<span class="badge csp-style-8d589a2524">${me.department}</span>` : ''}
            ${me?.competencyLevel ? `<span class="badge csp-style-8d589a2524">Competency ${me.competencyLevel}</span>` : ''}
          </div>
        </div>
        <div class="csp-style-02eaf374e9">
          <div class="csp-style-4d4e1cfdca">Permissions granted</div>
          <div data-csp-style="font-size:2rem;font-weight:800;color:${rm.color}">${myPermsL.length}</div>
          <div class="csp-style-7e66ed6993">of ${allPerms.length} total</div>
        </div>
      </div>

      <div class="csp-style-abd76dfaf8">
        <!-- Granted -->
        <div>
          <h3 class="csp-style-7ef72f7eb0">
            ✓ What you can access (${myPermsL.length})
          </h3>
          ${grantedHtml || '<p class="csp-style-194333e2c5">No permissions granted.</p>'}
        </div>
        <!-- Denied -->
        <div>
          <h3 class="csp-style-9c7da49fed">
            — Not accessible (${allPerms.length - myPermsL.length})
          </h3>
          ${deniedGroups || '<p class="csp-style-194333e2c5">Full access granted.</p>'}
          <div class="csp-style-6a30d843ca">
            <p class="csp-style-ec6760d7c5">
              Need access to a restricted module? Contact your system administrator
              to update your role assignment.
            </p>
          </div>
        </div>
      </div>
    `;
  }

  /* ════════════════════════════════════════════════════════════════════
   * Per-user permission modal
   * ════════════════════════════════════════════════════════════════════ */
  function showUserPerms(id) {
    const u  = Users.find(id);
    if (!u) return;
    const rm = ROLE_META[u.role] || { label: u.role, color: 'var(--gray-500)', bg: 'var(--gray-100)' };
    const allPerms = Auth.allPerms();
    const granted  = allPerms.filter(p => p.roles.includes(u.role));
    const denied   = allPerms.filter(p => !p.roles.includes(u.role));

    const initials = u.fullName.split(' ').map(n=>n[0]).slice(0,2).join('').toUpperCase();

    Modal.open(`Permissions — ${u.fullName}`, `
      <div class="csp-style-87d8fdaf1f">
        <div class="avatar" data-csp-style="background:${rm.color};color:#fff">
          ${initials}
        </div>
        <div>
          <div class="csp-style-eed0f8fb89">${esc(u.fullName)}</div>
          <div class="csp-style-937bbd8779">${u.email}</div>
        </div>
        <span data-csp-style="margin-left:auto;padding:.22rem .6rem;border-radius:9999px;
                     background:${rm.bg};color:${rm.color};font-size:.75rem;font-weight:700">
          ${rm.label}
        </span>
      </div>

      <div class="csp-style-f1117a4a4f">
        <div>
          <div class="csp-style-41e14da0c7">Granted (${granted.length})</div>
          <div class="csp-style-b86613098a">
            ${granted.map(p => `
              <div class="csp-style-d416815e65">✓ ${p.label}</div>
            `).join('')}
          </div>
        </div>
        <div>
          <div class="csp-style-6e799e37ec">Restricted (${denied.length})</div>
          <div class="csp-style-b86613098a">
            ${denied.map(p => `
              <div class="csp-style-3fe0212dc5">— ${p.label}</div>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="csp-style-969a51edc6">
        ${Auth.canDo('manageUsers') && u.id !== Auth.currentUser()?.id
          ? `<button class="btn btn-secondary" data-csp-onclick="${sealDelegatedAction`Modal.close();ViewUsers.openEdit('${u.id}')`}">Edit Role</button>` : ''}
        <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Close</button>
      </div>
    `, 'lg');
  }

  /* ════════════════════════════════════════════════════════════════════
   * CRUD helpers
   * ════════════════════════════════════════════════════════════════════ */
  const MIN_PASSWORD_LENGTH = 8;

  function showIssuedPassword(email, password) {
    Modal.open('Temporary password', `<p>Copy this password now and share it securely with ${esc(email)}. It is shown only once.</p><p><code>${esc(password)}</code></p>`);
  }

  function openLiveCreate() {
    Modal.open('Add User', `<form id="live-create-user">
      <div class="form-group"><label for="live-name">Name</label><input id="live-name" class="form-control" required maxlength="200"></div>
      <div class="form-group"><label for="live-email">Email</label><input id="live-email" class="form-control" type="email" required maxlength="320"></div>
      <div class="form-group"><label for="live-role">Role</label><select id="live-role" class="form-control">${LIVE_ROLES.map(r => `<option value="${r}">${esc(r.replaceAll('_', ' '))}</option>`).join('')}</select></div>
      <p>A temporary password will be generated.</p><button class="btn btn-primary" type="submit">Create user</button></form>`);
    document.getElementById('live-create-user').addEventListener('submit', async event => {
      event.preventDefault();
      const button = event.currentTarget.querySelector('button');
      button.disabled = true;
      try {
        const result = await TFSPApi.createUser({ display_name: document.getElementById('live-name').value.trim(), email: document.getElementById('live-email').value.trim(), role: document.getElementById('live-role').value });
        await loadLiveUsers();
        showIssuedPassword(result.user.email, result.temporary_password);
      } catch (error) { button.disabled = false; toast(error.message || 'Could not create user', 'error'); }
    });
  }

  function findDuplicate(data, excludeId) {
    const email = String(data.email || '').toLowerCase();
    const code  = String(data.employeeCode || '').trim().toLowerCase();
    const others = Users.all().filter(x => x.id !== excludeId);
    if (email && others.some(x => String(x.email || '').toLowerCase() === email)) return 'Email already in use';
    if (code && others.some(x => String(x.employeeCode || '').trim().toLowerCase() === code)) return 'Employee code already in use';
    return null;
  }

  function openCreate() {
    if (Auth.getSession()?.live) return openLiveCreate();
    Modal.open('Add User', formHtml(null));
    document.getElementById('user-form').addEventListener('submit', async e => {
      e.preventDefault();
      const data = collectForm();
      if (!data.passwordHash) { toast('Password is required', 'danger'); return; }
      if (data.passwordHash.length < MIN_PASSWORD_LENGTH) { toast(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`, 'danger'); return; }
      const dup = findDuplicate(data, null);
      if (dup) { toast(dup, 'danger'); return; }
      if (data.role === 'CUSTOMER_REP' && !data.assignedTransformerId) {
        toast('Customer Reps must have an assigned transformer', 'danger'); return;
      }
      data.passwordHash = await Auth.hashPassword(data.passwordHash);  // v3: never store plaintext
      Users.create(data, Auth.currentUser().id);
      Modal.close();
      toast('User created', 'success');
      render('users');
    });
    // Live role → permissions preview
    document.getElementById('u-role')?.addEventListener('change', updateRolePreview);
    updateRolePreview();
  }

  function openEdit(id) {
    const u = Users.find(id);
    Modal.open('Edit User', formHtml(u));
    document.getElementById('user-form').addEventListener('submit', async e => {
      e.preventDefault();
      const data = collectForm();
      delete data.passwordHash;
      delete data.isActive;
      const pw = document.getElementById('u-password').value;
      if (pw && pw.length < MIN_PASSWORD_LENGTH) { toast(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`, 'danger'); return; }
      const dup = findDuplicate(data, id);
      if (dup) { toast(dup, 'danger'); return; }
      if (pw) data.passwordHash = await Auth.hashPassword(pw);  // v3: never store plaintext
      if (data.role === 'CUSTOMER_REP' && !data.assignedTransformerId) {
        toast('Customer Reps must have an assigned transformer', 'danger'); return;
      }
      Users.update(id, data, Auth.currentUser().id);
      Modal.close();
      toast('User updated', 'success');
      render('users');
    });
    document.getElementById('u-role')?.addEventListener('change', updateRolePreview);
    updateRolePreview();
  }

  function updateRolePreview() {
    const sel = document.getElementById('u-role');
    const pre = document.getElementById('role-perm-preview');
    if (!sel || !pre) return;
    const role = sel.value;
    const allPerms = Auth.allPerms();
    const granted = allPerms.filter(p => p.roles.includes(role));
    const rm = ROLE_META[role] || { label: role, color: 'var(--gray-500)', bg: 'var(--gray-100)' };
    pre.innerHTML = `
      <div class="csp-style-df50daf33b">
        <span data-csp-style="padding:.15rem .5rem;border-radius:9999px;background:${rm.bg};color:${rm.color};font-size:.7rem">${rm.label}</span>
        grants ${granted.length} permission(s):
      </div>
      <div class="csp-style-ce33629baf">
        ${granted.map(p => `<span class="csp-style-bfd3590307">${p.label}</span>`).join('')}
      </div>
    `;
    // Show/hide assigned transformer field when role is CUSTOMER_REP
    const atWrap = document.getElementById('u-assigned-transformer-wrap');
    if (atWrap) atWrap.style.display = (role === 'CUSTOMER_REP') ? 'block' : 'none';
  }

  function toggleActive(id) {
    const u = Users.find(id);
    Users.update(id, { isActive: !u.isActive }, Auth.currentUser().id);
    toast(`User ${u.isActive ? 'deactivated' : 'activated'}`, 'success');
    render('users');
  }

  function confirmDelete(id) {
    const u = Users.find(id);
    const refs =
      DB.filter('workOrders', w => w.assignedToId === id).length +
      DB.filter('complaints', c => c.assignedTo === id || c.submittedBy === id).length +
      DB.filter('trainingRecords', r => r.userId === id).length;
    const refNote = refs
      ? ` This user is referenced by ${refs} work order, complaint or training record(s), which will then point at a missing user. Consider Deactivate instead.`
      : '';
    Modal.confirmDanger('Delete User', `Delete user "${u.fullName}"?${refNote} The user can be restored from the recycle bin.`, () => {
      Users.delete(id, Auth.currentUser().id);
      toast('User deleted', 'danger');
      render('users');
    });
  }

  function formHtml(u) {
    const v = u || {};
    return `
      <form id="user-form">
        <div class="form-row">
          <div class="form-group">
            <label for="u-name">Full Name *</label>
            <input id="u-name" name="fullName" required value="${esc(v.fullName||'')}">
          </div>
          <div class="form-group">
            <label for="users-employeeCode-1">Employee Code *</label>
            <input name="employeeCode" required value="${v.employeeCode||''}" placeholder="EMP007" id="users-employeeCode-1">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="users-email-2">Email *</label>
            <input name="email" type="email" required value="${v.email||''}" id="users-email-2">
          </div>
          <div class="form-group">
            <label for="users-phone-3">Phone</label>
            <input name="phone" value="${v.phone||''}" placeholder="+91-9876543210" id="users-phone-3">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="users-department-4">Department</label>
            <input name="department" value="${v.department||''}" placeholder="Engineering / QA / Safety…" id="users-department-4">
          </div>
          <div class="form-group">
            <label for="users-competencyLevel-5">Competency Level</label>
            <select name="competencyLevel" id="users-competencyLevel-5">
              <option value="">—</option>
              ${['L1','L2','L3','L4'].map(l => `<option ${v.competencyLevel===l?'selected':''}>${l}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="u-role">Role *</label>
          <select id="u-role" name="role" required>
            ${ROLES.map(r => `<option value="${r}" ${v.role===r?'selected':''}>${ROLE_META[r]?.label || r}</option>`).join('')}
          </select>
        </div>
        <!-- Live permissions preview -->
        <div class="csp-style-3e7eb89777" id="role-perm-preview"
            >
        </div>

        <!-- Customer Rep: Assigned Transformer (conditional) -->
        <div id="u-assigned-transformer-wrap"
             data-csp-style="margin-top:.75rem;display:${v.role==='CUSTOMER_REP'?'block':'none'}">
          <div class="form-group">
            <label for="u-assigned-transformer">Assigned Transformer <span class="csp-style-90a75d96a0">*</span></label>
            <select name="assignedTransformerId" id="u-assigned-transformer">
              <option value="">— Select transformer —</option>
              ${[...DB.all('transformers')].sort((a,b)=>String(a.tagNumber||a.serialNumber||'').localeCompare(String(b.tagNumber||b.serialNumber||''))).map(t => {
                // DB.query() has never existed, so opening Add User threw and the
                // whole dialog failed to appear. Copy before sorting: sorting the
                // array DB.all() returns would reorder the live store in place.
                const label = [t.tagNumber, t.serialNumber].filter(Boolean).join(' — ');
                return `<option value="${t.id}" ${v.assignedTransformerId===t.id?'selected':''}>${label}</option>`;
              }).join('')}
            </select>
            <div class="csp-style-1e0ee1c8f3">
              Customer Reps are scoped to one transformer — they will only see data for this unit across all modules.
            </div>
          </div>
        </div>

        <div class="form-group csp-style-8c40c9a553">
          <label for="u-password">${u ? 'New Password (leave blank to keep)' : 'Password *'}</label>
          <input id="u-password" name="password" type="password"
                 ${u ? '' : 'required'} minlength="${MIN_PASSWORD_LENGTH}" placeholder="••••••••" autocomplete="new-password">
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
          <button type="submit" class="btn btn-primary">${u ? 'Save Changes' : 'Create User'}</button>
        </div>
      </form>`;
  }

  function collectForm() {
    const f  = document.getElementById('user-form');
    const fd = new FormData(f);
    return {
      fullName:               fd.get('fullName'),
      employeeCode:           fd.get('employeeCode'),
      email:                  fd.get('email').trim().toLowerCase(),
      phone:                  fd.get('phone') || null,
      department:             fd.get('department') || null,
      role:                   fd.get('role'),
      competencyLevel:        fd.get('competencyLevel') || null,
      passwordHash:           fd.get('password'),
      assignedTransformerId:  fd.get('role') === 'CUSTOMER_REP' ? (fd.get('assignedTransformerId') || null) : null,
    };
  }

  function roleLabel(r) { return ROLE_META[r]?.label || r; }
  function iconPerson() { return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`; }

  return {
    render, switchTab,
    applyFilter,
    openCreate, openEdit, toggleActive, confirmDelete,
    showUserPerms,
  };
})();
