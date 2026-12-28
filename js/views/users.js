/**
 * views/users.js — User management with Roles & Permissions matrix
 * Accessible by: ADMIN (full CRUD) and SERVICE_MANAGER (view + My Access)
 */

const ViewUsers = (() => {

  const ROLES = [
    'ADMIN','SERVICE_MANAGER','PLANT_HEAD','MANUFACTURER_ENGINEER','QA_INSPECTOR',
    'CUSTOMER_REP','THIRD_PARTY_INSPECTOR','SAFETY_OFFICER','VIEWER',
  ];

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
          ${canAdmin ? (Auth.getSession()?.live ? `<a class="btn btn-primary" href="https://transformer-fsp-api.onrender.com/portal">Manage live accounts</a>` : `<button class="btn btn-primary" data-csp-onclick="ViewUsers.openCreate()">${iconPlus()} Add User</button>`) : ''}
        </div>
      </div>

      <!-- Tab navigation -->
      <div style="display:flex;gap:0;border-bottom:2px solid var(--slate-200);margin-bottom:1.5rem">
        ${[
          ['users',       'Users',               `${iconPerson()} Users`],
          ['permissions', 'Roles & Permissions',  '🔐 Roles & Permissions'],
          ['myaccess',    'My Access',             '👤 My Access'],
        ].map(([id, , lbl]) => `
          <button data-csp-onclick="ViewUsers.switchTab('${id}')"
            id="tab-${id}"
            style="padding:.6rem 1.2rem;border:none;background:none;cursor:pointer;font-size:.875rem;font-weight:600;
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
        <input type="search" id="user-search" placeholder="Search name / email / code…" data-csp-oninput="ViewUsers.applyFilter()">
        <select id="user-role-filter" data-csp-onchange="ViewUsers.applyFilter()">
          <option value="">All Roles</option>
          ${ROLES.map(r => `<option value="${r}">${ROLE_META[r]?.label || r}</option>`).join('')}
        </select>
        <select id="user-status-filter" data-csp-onchange="ViewUsers.applyFilter()">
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
      if (tbody) tbody.innerHTML = list.length ? list.map(u => `<tr><td>${esc(u.fullName)}<br><small>${esc(u.email)}</small></td><td>${esc(u.role)}</td><td>—</td><td>—</td><td>${u.isActive ? 'Active' : 'Inactive'}</td><td>—</td><td>${Auth.currentUser()?.id !== u.id && Auth.canDo('manageUsers') ? `<button class="btn btn-secondary btn-sm" data-manage-user="${esc(u.id)}">Manage role</button>` : '—'}</td></tr>`).join('') : '<tr><td colspan="7">No organization accounts found</td></tr>';
      tbody?.querySelectorAll('[data-manage-user]').forEach(button => button.addEventListener('click', () => openLiveRole(button.dataset.manageUser)));
    } else renderTable(list);
  }

  function openLiveRole(id) {
    const user = _liveUsers?.find(u => u.id === id);
    if (!user || !Auth.canDo('manageUsers')) return;
    const roles = ['VIEWER', 'FIELD_ENGINEER', 'QA_INSPECTOR', 'MANUFACTURER_ENGINEER', 'PROJECT_MANAGER', 'SERVICE_MANAGER', 'PLANT_HEAD'];
    Modal.open('Manage access', `<p>${esc(user.display_name)} · ${esc(user.email)}</p>
      <label for="live-user-role" class="form-label">Primary role</label>
      <select id="live-user-role" class="form-control">${roles.map(r => `<option value="${r}" ${user.role === r ? 'selected' : ''}>${esc(r.replaceAll('_', ' '))}</option>`).join('')}</select>
      <p class="text-sm" style="margin:.75rem 0">Grant another role for as long as needed. Uncheck it later to revoke it.</p>
      <div id="live-extra-roles">${roles.map(r => `<label style="display:inline-flex;align-items:center;gap:.35rem;margin:.25rem .75rem .25rem 0"><input type="checkbox" value="${r}" ${(user.extra_roles || []).includes(r) ? 'checked' : ''}> ${esc(r.replaceAll('_', ' '))}</label>`).join('')}</div>
      <div id="live-role-preview" style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin:1rem 0;max-height:35vh;overflow:auto"></div>
      <p class="text-sm">Saving signs this person out. Updated access applies at their next sign-in.</p>
      <button id="save-live-role" class="btn btn-primary">Save access</button>`, 'lg');
    const primary = document.getElementById('live-user-role');
    const extras = [...document.querySelectorAll('#live-extra-roles input')];
    function updatePreview() {
      extras.forEach(box => { if (box.value === primary.value) { box.checked = false; box.disabled = true; } else box.disabled = false; });
      const grantedRoles = [primary.value, ...extras.filter(box => box.checked).map(box => box.value)];
      const permissions = Auth.allPerms();
      const granted = permissions.filter(p => p.roles.some(r => grantedRoles.includes(r)));
      const denied = permissions.filter(p => !granted.includes(p));
      const grouped = (items, isGranted) => PERM_GROUPS.map(group => {
        const entries = items.filter(p => group.perms.includes(p.key));
        return entries.length ? `<div><strong>${esc(group.group)}</strong><div style="display:flex;flex-wrap:wrap;gap:.25rem;margin:.35rem 0 .8rem">${entries.map(p => `<span class="badge" style="${isGranted ? 'background:#dcfce7;color:#166534' : 'background:#f1f5f9;color:#64748b'}">${isGranted ? '✓ ' : '— '}${esc(p.label)}</span>`).join('')}</div></div>` : '';
      }).join('');
      document.getElementById('live-role-preview').innerHTML = `<div><strong>✓ Can access (${granted.length})</strong>${grouped(granted, true)}</div><div><strong>— Not accessible (${denied.length})</strong>${grouped(denied, false)}</div>`;
    }
    primary.addEventListener('change', updatePreview);
    extras.forEach(box => box.addEventListener('change', updatePreview));
    updatePreview();
    document.getElementById('save-live-role').addEventListener('click', async () => {
      const button = document.getElementById('save-live-role');
      button.disabled = true;
      try {
        await TFSPApi.updateUserExtraRoles(id, primary.value, extras.filter(box => box.checked).map(box => box.value));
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
          <div style="display:flex;align-items:center;gap:.625rem">
            <div class="avatar avatar-sm" style="background:${rm.color};color:#fff;flex-shrink:0">
              ${initials}
            </div>
            <div>
              <div style="font-weight:600;font-size:.875rem">${u.fullName}
                ${u.id === me.id ? `<span class="badge badge-blue" style="font-size:.6rem;margin-left:.25rem">You</span>` : ''}
              </div>
              <div style="font-size:.75rem;color:var(--slate-500)">${u.email} &middot; ${u.employeeCode}</div>
            </div>
          </div>
        </td>
        <td>
          <span style="display:inline-flex;align-items:center;gap:.3rem;padding:.22rem .6rem;border-radius:9999px;
                       background:${rm.bg};color:${rm.color};font-size:.75rem;font-weight:600;white-space:nowrap">
            ${rm.label}
          </span>
        </td>
        <td class="text-sm">${u.department || '—'}</td>
        <td>
          ${u.competencyLevel
            ? `<span class="badge" style="background:var(--slate-100);color:var(--slate-600)">${u.competencyLevel}</span>`
            : '<span style="color:var(--slate-300)">—</span>'}
        </td>
        <td>${u.isActive
              ? '<span class="badge badge-green">Active</span>'
              : '<span class="badge badge-red">Inactive</span>'}</td>
        <td class="text-sm" style="color:var(--slate-500)">${u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : 'Never'}</td>
        <td>
          <div class="table-action-cell">
            <button class="btn btn-secondary btn-sm" title="View permissions"
              data-csp-onclick="ViewUsers.showUserPerms('${u.id}')">
              🔐
            </button>
            ${canAdmin && u.id !== me.id ? `
              <button class="btn btn-secondary btn-sm" data-csp-onclick="ViewUsers.openEdit('${u.id}')">${iconEdit()}</button>
              <button class="btn btn-${u.isActive?'danger':'success'} btn-sm"
                data-csp-onclick="ViewUsers.toggleActive('${u.id}')">
                ${u.isActive ? 'Deactivate' : 'Activate'}
              </button>
              <button class="btn btn-danger btn-sm" data-csp-onclick="ViewUsers.confirmDelete('${u.id}')">${iconTrash()}</button>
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
        <td colspan="${ROLES.length + 1}"
          style="background:var(--slate-100);font-weight:700;font-size:.75rem;
                 text-transform:uppercase;letter-spacing:.05em;color:var(--slate-500);
                 padding:.5rem .875rem;border-top:2px solid var(--slate-200)">
          ${group}
        </td>
      </tr>
      ${perms.map(pkey => {
        const pd = permMap[pkey];
        if (!pd) return '';
        return `<tr>
          <td style="padding:.5rem .875rem;font-size:.8125rem;color:var(--slate-700);max-width:220px">
            ${pd.label}
          </td>
          ${ROLES.map(r => {
            const has = pd.roles.includes(r);
            const rm  = ROLE_META[r] || {};
            return `<td style="text-align:center;padding:.4rem">
              ${has
                ? `<span title="${rm.label||r} can ${pd.label}"
                     style="display:inline-block;width:20px;height:20px;border-radius:50%;
                            background:${rm.color||'var(--gray-500)'};color:#fff;font-size:.65rem;
                            line-height:20px;text-align:center;font-weight:700">✓</span>`
                : `<span style="display:inline-block;width:20px;height:20px;border-radius:50%;
                              background:var(--slate-100);color:var(--slate-300);font-size:.7rem;
                              line-height:20px;text-align:center">—</span>`}
            </td>`;
          }).join('')}
        </tr>`;
      }).join('')}
    `).join('');

    return `
      <div style="margin-bottom:1rem;display:flex;align-items:center;justify-content:space-between">
        <div>
          <div style="font-weight:700;font-size:1rem;color:var(--slate-800)">Permission Matrix</div>
          <div style="font-size:.8125rem;color:var(--slate-500)">What each role can do across all platform modules</div>
        </div>
        <div style="display:flex;gap:.5rem;flex-wrap:wrap">
          ${ROLES.map(r => {
            const rm = ROLE_META[r] || { label: r, color: 'var(--gray-500)', bg: 'var(--gray-100)' };
            return `<span style="padding:.2rem .6rem;border-radius:9999px;background:${rm.bg};
                                 color:${rm.color};font-size:.7rem;font-weight:600">${rm.label}</span>`;
          }).join('')}
        </div>
      </div>

      <div style="overflow-x:auto;border-radius:.5rem;border:1px solid var(--slate-200)">
        <table style="width:100%;border-collapse:collapse;font-size:.8125rem">
          <thead>
            <tr style="background:var(--slate-800)">
              <th style="padding:.6rem .875rem;text-align:left;color:var(--slate-300);font-weight:600;min-width:200px">
                Permission
              </th>
              ${ROLES.map(r => {
                const rm = ROLE_META[r] || {};
                return `<th style="padding:.6rem .5rem;text-align:center;color:${rm.color||'#fff'};
                                   font-size:.7rem;font-weight:700;min-width:62px;
                                   background:${rm.bg ? rm.bg.replace(')',',0.15)').replace('rgb','rgba') : 'var(--slate-700)'}">
                  ${colLabels[r] || r}
                </th>`;
              }).join('')}
            </tr>
          </thead>
          <tbody style="background:#fff">
            ${groupHtml}
          </tbody>
        </table>
      </div>

      <div style="margin-top:1.25rem;padding:1rem 1.25rem;background:var(--slate-50);
                  border:1px solid var(--slate-200);border-radius:.5rem;font-size:.8rem;color:var(--slate-500)">
        <strong style="color:var(--slate-700)">Note:</strong>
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
        <div style="margin-bottom:1.25rem">
          <div style="font-weight:700;font-size:.75rem;text-transform:uppercase;letter-spacing:.05em;
                      color:var(--slate-500);margin-bottom:.5rem">${group}</div>
          <div style="display:flex;flex-wrap:wrap;gap:.4rem">
            ${grantedInGroup.map(k => {
              const pd = allPerms.find(p => p.key === k);
              return `<span style="padding:.3rem .7rem;background:var(--green-50);color:var(--green-700);
                                   border:1px solid var(--green-200);border-radius:.375rem;font-size:.8rem;font-weight:500">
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
        <div style="margin-bottom:1.25rem">
          <div style="font-weight:700;font-size:.75rem;text-transform:uppercase;letter-spacing:.05em;
                      color:var(--slate-500);margin-bottom:.5rem">${group}</div>
          <div style="display:flex;flex-wrap:wrap;gap:.4rem">
            ${denied.map(k => {
              const pd = allPerms.find(p => p.key === k);
              return `<span style="padding:.3rem .7rem;background:var(--slate-50);color:var(--slate-500);
                                   border:1px solid var(--slate-200);border-radius:.375rem;font-size:.8rem">
                — ${pd ? pd.label : k}
              </span>`;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');

    return `
      <!-- Profile card -->
      <div style="display:flex;align-items:center;gap:1.25rem;padding:1.25rem 1.5rem;
                  background:#fff;border:1px solid var(--slate-200);border-radius:.75rem;
                  margin-bottom:1.5rem">
        <div class="avatar avatar-xl" style="background:${rm.color};color:#fff;flex-shrink:0">
          ${(me?.fullName||'').split(' ').map(n=>n[0]).slice(0,2).join('').toUpperCase()}
        </div>
        <div>
          <div style="font-weight:700;font-size:1.125rem;color:var(--slate-800)">${me?.fullName}</div>
          <div style="font-size:.8125rem;color:var(--slate-500)">${me?.email} · ${me?.employeeCode}</div>
          <div style="margin-top:.4rem;display:flex;gap:.5rem;flex-wrap:wrap">
            <span style="padding:.22rem .6rem;border-radius:9999px;background:${rm.bg};
                         color:${rm.color};font-size:.75rem;font-weight:700">${rm.label}</span>
            ${me?.department ? `<span class="badge" style="background:var(--slate-100);color:var(--slate-600)">${me.department}</span>` : ''}
            ${me?.competencyLevel ? `<span class="badge" style="background:var(--slate-100);color:var(--slate-600)">Competency ${me.competencyLevel}</span>` : ''}
          </div>
        </div>
        <div style="margin-left:auto;text-align:right">
          <div style="font-size:.75rem;color:var(--slate-500)">Permissions granted</div>
          <div style="font-size:2rem;font-weight:800;color:${rm.color}">${myPermsL.length}</div>
          <div style="font-size:.7rem;color:var(--slate-500)">of ${allPerms.length} total</div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1.5rem">
        <!-- Granted -->
        <div>
          <h3 style="font-size:.9375rem;font-weight:700;color:var(--slate-800);margin:0 0 1rem">
            ✓ What you can access (${myPermsL.length})
          </h3>
          ${grantedHtml || '<p style="color:var(--slate-500);font-size:.875rem">No permissions granted.</p>'}
        </div>
        <!-- Denied -->
        <div>
          <h3 style="font-size:.9375rem;font-weight:700;color:var(--slate-500);margin:0 0 1rem">
            — Not accessible (${allPerms.length - myPermsL.length})
          </h3>
          ${deniedGroups || '<p style="color:var(--slate-500);font-size:.875rem">Full access granted.</p>'}
          <div style="margin-top:1.25rem;padding:.875rem 1rem;background:var(--slate-50);
                      border-radius:.5rem;border:1px solid var(--slate-200)">
            <p style="font-size:.8rem;color:var(--slate-500);margin:0">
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
      <div style="display:flex;align-items:center;gap:.875rem;margin-bottom:1.25rem;
                  padding:.875rem 1rem;background:var(--slate-50);border-radius:.5rem">
        <div class="avatar" style="background:${rm.color};color:#fff">
          ${initials}
        </div>
        <div>
          <div style="font-weight:600">${u.fullName}</div>
          <div style="font-size:.8rem;color:var(--slate-500)">${u.email}</div>
        </div>
        <span style="margin-left:auto;padding:.22rem .6rem;border-radius:9999px;
                     background:${rm.bg};color:${rm.color};font-size:.75rem;font-weight:700">
          ${rm.label}
        </span>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
        <div>
          <div style="font-size:.75rem;font-weight:700;color:var(--green-700);text-transform:uppercase;
                      letter-spacing:.05em;margin-bottom:.5rem">Granted (${granted.length})</div>
          <div style="display:flex;flex-direction:column;gap:.3rem;max-height:260px;overflow-y:auto">
            ${granted.map(p => `
              <div style="padding:.3rem .6rem;background:var(--green-50);border:1px solid var(--green-100);
                          border-radius:.375rem;font-size:.78rem;color:var(--green-800)">✓ ${p.label}</div>
            `).join('')}
          </div>
        </div>
        <div>
          <div style="font-size:.75rem;font-weight:700;color:var(--slate-500);text-transform:uppercase;
                      letter-spacing:.05em;margin-bottom:.5rem">Restricted (${denied.length})</div>
          <div style="display:flex;flex-direction:column;gap:.3rem;max-height:260px;overflow-y:auto">
            ${denied.map(p => `
              <div style="padding:.3rem .6rem;background:var(--slate-50);border:1px solid var(--slate-200);
                          border-radius:.375rem;font-size:.78rem;color:var(--slate-500)">— ${p.label}</div>
            `).join('')}
          </div>
        </div>
      </div>

      <div style="margin-top:1.25rem;display:flex;justify-content:flex-end;gap:.5rem">
        ${Auth.canDo('manageUsers') && u.id !== Auth.currentUser()?.id
          ? `<button class="btn btn-secondary" data-csp-onclick="Modal.close();ViewUsers.openEdit('${u.id}')">Edit Role</button>` : ''}
        <button class="btn btn-primary" data-csp-onclick="Modal.close()">Close</button>
      </div>
    `, 'lg');
  }

  /* ════════════════════════════════════════════════════════════════════
   * CRUD helpers
   * ════════════════════════════════════════════════════════════════════ */
  const MIN_PASSWORD_LENGTH = 8;

  function findDuplicate(data, excludeId) {
    const email = String(data.email || '').toLowerCase();
    const code  = String(data.employeeCode || '').trim().toLowerCase();
    const others = Users.all().filter(x => x.id !== excludeId);
    if (email && others.some(x => String(x.email || '').toLowerCase() === email)) return 'Email already in use';
    if (code && others.some(x => String(x.employeeCode || '').trim().toLowerCase() === code)) return 'Employee code already in use';
    return null;
  }

  function openCreate() {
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
      <div style="font-size:.75rem;font-weight:600;color:var(--slate-600);margin-bottom:.4rem">
        <span style="padding:.15rem .5rem;border-radius:9999px;background:${rm.bg};color:${rm.color};font-size:.7rem">${rm.label}</span>
        grants ${granted.length} permission(s):
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:.3rem">
        ${granted.map(p => `<span style="padding:.15rem .45rem;background:var(--indigo-50);color:var(--indigo-700);
                                         border-radius:.25rem;font-size:.7rem">${p.label}</span>`).join('')}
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
            <input id="u-name" name="fullName" required value="${v.fullName||''}">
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
        <div id="role-perm-preview"
             style="margin-top:.25rem;padding:.625rem .75rem;background:var(--slate-50);
                    border:1px solid var(--slate-200);border-radius:.375rem;min-height:52px">
        </div>

        <!-- Customer Rep: Assigned Transformer (conditional) -->
        <div id="u-assigned-transformer-wrap"
             style="margin-top:.75rem;display:${v.role==='CUSTOMER_REP'?'block':'none'}">
          <div class="form-group">
            <label for="u-assigned-transformer">Assigned Transformer <span style="color:var(--red-500)">*</span></label>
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
            <div style="font-size:.75rem;color:var(--slate-500);margin-top:.3rem">
              Customer Reps are scoped to one transformer — they will only see data for this unit across all modules.
            </div>
          </div>
        </div>

        <div class="form-group" style="margin-top:.75rem">
          <label for="u-password">${u ? 'New Password (leave blank to keep)' : 'Password *'}</label>
          <input id="u-password" name="password" type="password"
                 ${u ? '' : 'required'} minlength="${MIN_PASSWORD_LENGTH}" placeholder="••••••••" autocomplete="new-password">
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" data-csp-onclick="Modal.close()">Cancel</button>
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
