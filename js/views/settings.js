/**
 * settings.js — App settings, profile, data management, system info
 */

const ViewSettings = globalThis.ViewSettings = (() => {

  /* ── Main render ──────────────────────────────────────────────────── */
  function render() {
    setBreadcrumb([{ label: 'Settings' }]);

    const u     = Auth.currentUser();
    const store = DB._getRaw();   // v4: backend-agnostic (localStorage or IndexedDB)
    const tableKeys = Object.keys(store).filter(k => Array.isArray(store[k]));
    const totalRecs = tableKeys.reduce((s, k) => s + store[k].length, 0);

    // Storage quota estimate
    const onIDB  = typeof DB.backend === 'function' && DB.backend() === 'idb';
    const capMb  = onIDB ? 500 : 5;    // IDB quota is origin-wide and much larger
    const used   = ((typeof DB.stats === 'function' ? DB.stats().totalBytes : 0) / 1024 / 1024).toFixed(2);
    const usedPct = Math.min(100, Math.round((used / capMb) * 100));

    // Top 8 tables by count
    const topTables = tableKeys
      .map(k => ({ key: k, count: store[k].length }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    // System health indicators
    const openDefects    = (store.defects || []).filter(d => d.status === 'OPEN').length;
    const openIncidents  = (store.incidents || []).filter(i => i.status === 'OPEN').length;
    const activePTWs     = (store.permitsToWork || []).filter(p => p.status === 'ACTIVE').length;
    const expiredPTWs    = (store.permitsToWork || []).filter(p => p.validTo && new Date(p.validTo) < new Date() && p.status !== 'CLOSED').length;
    const overdueWOs     = (store.workOrders || []).filter(w => w.dueDate && new Date(w.dueDate) < new Date() && !['COMPLETED','APPROVED','CLOSED'].includes(w.status)).length;

    const healthItems = [
      { icon: '📋', label: 'Work Orders Overdue',  val: overdueWOs,   color: overdueWOs   > 0 ? 'var(--color-danger)'  : 'var(--color-success)' },
      { icon: '⚠️', label: 'Defects Open',          val: openDefects,  color: openDefects  > 0 ? 'var(--color-warning)' : 'var(--color-success)' },
      { icon: '🚨', label: 'Incidents Open',         val: openIncidents,color: openIncidents> 0 ? 'var(--color-danger)'  : 'var(--color-success)' },
      { icon: '🦺', label: 'Active PTWs',            val: activePTWs,   color: 'var(--blue-600)' },
      { icon: '⏰', label: 'Expired Permits',         val: expiredPTWs,  color: expiredPTWs  > 0 ? 'var(--color-danger)'  : 'var(--color-success)' },
    ];

    const SHORTCUTS = [
      { keys: 'Ctrl+K',        desc: 'Open Global Search' },
      { keys: 'Esc',           desc: 'Close modal / Search' },
      { keys: '↑ ↓',          desc: 'Navigate search results' },
      { keys: '↵ Enter',       desc: 'Open selected result' },
      { keys: 'Alt+←',         desc: 'Browser back' },
      { keys: 'Alt+→',         desc: 'Browser forward' },
    ];

    renderMain(`
      <div class="page-header">
        <h2 class="page-title">Settings</h2>
      </div>

      <div class="settings-grid">

        <!-- ── Profile ───────────────────────────────────────── -->
        <div class="card" id="settings-profile-card">
          <h3 class="card-title">👤 User Profile</h3>
          <div class="settings-info-list" id="settings-profile-view">
            <div class="settings-row">
              <span class="text-muted">Full Name</span>
              <span class="font-medium">${u?.fullName || '—'}</span>
            </div>
            <div class="settings-row">
              <span class="text-muted">Email</span>
              <span>${u?.email || '—'}</span>
            </div>
            <div class="settings-row">
              <span class="text-muted">Role</span>
              <span>${badge(u?.role || '')}</span>
            </div>
            <div class="settings-row">
              <span class="text-muted">Last Login</span>
              <span>${u?.lastLoginAt ? fmtDateTime(u.lastLoginAt) : '—'}</span>
            </div>
            <div class="csp-style-8c40c9a553">
              <button class="btn btn-outline btn-sm" data-csp-onclick="${sealDelegatedAction`ViewSettings.openEditProfile()`}">Edit Profile</button>
              <button class="btn btn-outline btn-sm csp-style-10664d47b1" data-csp-onclick="${sealDelegatedAction`ViewSettings.openChangePassword()`}">Change Password</button>
            </div>
          </div>
        </div>

        <!-- ── Appearance ─────────────────────────────────────── -->
        <div class="card">
          <h3 class="card-title">🎨 Appearance</h3>
          <div class="settings-info-list">
            <div class="settings-row">
              <span class="text-muted">Theme</span>
              <div class="csp-style-615b9ada2b">
                <span class="csp-style-78a8c9e4d4">${typeof DarkMode !== 'undefined' && DarkMode.isDark() ? '🌙 Dark' : '☀️ Light'}</span>
                <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`DarkMode.toggle(); ViewSettings.render()`}">Toggle</button>
              </div>
            </div>
            <div class="settings-row">
              <span class="text-muted">Session</span>
              <span>${Auth.getSession()?.remember ? '💾 Persistent (remembered)' : '🔒 Session-only'}</span>
            </div>
            <div class="settings-row">
              <span class="text-muted">Online Status</span>
              <span id="settings-online">${navigator.onLine ? '🟢 Online' : '🔴 Offline'}</span>
            </div>
          </div>
        </div>

        <!-- ── System Health ──────────────────────────────────── -->
        <div class="card">
          <h3 class="card-title">🩺 System Health</h3>
          <div class="csp-style-a7ea44bebe">
            ${healthItems.map(h => `
              <div class="csp-style-0b23b89c15">
                <span class="csp-style-78a8c9e4d4">${h.icon} ${h.label}</span>
                <span data-csp-style="font-weight:700;color:${h.color};font-size:1rem">${h.val}</span>
              </div>`).join('')}
          </div>
        </div>

        <!-- ── Storage ────────────────────────────────────────── -->
        <div class="card">
          <h3 class="card-title">💾 Storage</h3>
          <div class="settings-info-list">
            <div class="settings-row"><span class="text-muted">Engine</span><span>${onIDB ? 'IndexedDB (auto-migrated, high capacity)' : 'localStorage (5 MB quota, auto-fails over to IndexedDB)'}</span></div>
            <div class="settings-row"><span class="text-muted">Used</span><span><strong>${used} MB</strong> of ~${capMb} MB</span></div>
            <div class="settings-row"><span class="text-muted">Total Records</span><span><strong>${totalRecs.toLocaleString()}</strong> across ${tableKeys.length} tables</span></div>
            <div class="csp-style-ee92b3f85b">
              <div data-csp-style="height:100%;border-radius:99px;background:${usedPct>80?'var(--color-danger)':usedPct>60?'var(--color-warning)':'var(--color-primary)'};width:${usedPct}%;transition:width .4s"></div>
            </div>
            <div class="csp-style-bc4e39aebc">${usedPct}% used</div>
          </div>
          <div class="csp-style-872e1f2dc1">
            <div class="csp-style-01b5627214">Top Tables</div>
            ${topTables.map(t => `
              <div class="csp-style-093a7d33e5">
                <span class="text-muted font-mono">${t.key}</span>
                <span class="font-medium">${t.count}</span>
              </div>`).join('')}
          </div>
        </div>

        <!-- ── App Info ───────────────────────────────────────── -->
        <div class="card">
          <h3 class="card-title">ℹ️ Application</h3>
          <div class="settings-info-list">
            <div class="settings-row"><span class="text-muted">App Name</span><span>TransformerFSP</span></div>
            <div class="settings-row"><span class="text-muted">Version</span><span>1.2.0 (HTML PWA)</span></div>
            <div class="settings-row"><span class="text-muted">Cache Version</span><span class="font-mono">tfsp-v23</span></div>
            <div class="settings-row"><span class="text-muted">Standards</span><span>IEC 60076 · IEEE C57 · IS 2026</span></div>
            <div class="settings-row"><span class="text-muted">Modules</span><span>${Object.keys(store).length} active</span></div>
            <div class="settings-row"><span class="text-muted">Service Worker</span>
              <span id="settings-sw">Checking…</span>
            </div>
          </div>
        </div>

        <!-- ── Export / Import ───────────────────────────────── -->
        <div class="card">
          <h3 class="card-title">📤 Export & Import</h3>
          <div class="csp-style-bfcb629130">
            <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`ViewSettings.exportData()`}">⬇ Export All Data (JSON)</button>
            <label class="btn btn-outline csp-style-a633c1594d">
              ⬆ Import Data (JSON)
              <input class="csp-style-6b99de8b69" type="file" accept=".json" data-csp-onchange="${sealDelegatedAction`ViewSettings.importData(event)`}">
            </label>
            <div class="csp-style-5ea7f5996a">
              <div class="csp-style-f45fed891a">Quick CSV Exports</div>
              <div class="csp-style-40e9468d96">
                <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewReports.exportProjectsCSV()`}">Projects</button>
                <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewReports.exportWorkOrdersCSV()`}">Work Orders</button>
                <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewReports.exportTransformersCSV()`}">Transformers</button>
                <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewSettings.exportUsersCSV()`}">Users</button>
                <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewSettings.exportDefectsCSV()`}">Defects</button>
              </div>
            </div>
            <p class="text-muted csp-style-509684237b">Import merges records — existing IDs are skipped.</p>
          </div>
        </div>

        <!-- ── Keyboard Shortcuts ─────────────────────────────── -->
        <div class="card">
          <h3 class="card-title">⌨️ Keyboard Shortcuts</h3>
          <table class="data-table csp-style-1169661891">
            <thead><tr><th>Keys</th><th>Action</th></tr></thead>
            <tbody>
              ${SHORTCUTS.map(s => `<tr>
                <td><span class="csp-style-72eaf62a5c">${s.keys.split(' ').map(k => `<kbd class="csp-style-782ec1ab73">${k}</kbd>`).join(' ')}</span></td>
                <td class="text-sm">${s.desc}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>

        <!-- ── Role Permissions Reference ────────────────────── -->
        <div class="card csp-style-a66f410a61">
          <h3 class="card-title">🔐 Role Permissions Reference</h3>
          <div class="csp-style-0ddf068bfb">
            <table class="data-table csp-style-ebe6a81d74">
              <thead><tr><th>Role</th><th>Projects</th><th>Steps</th><th>Test Records</th><th>PTW</th><th>DGA</th><th>Safety</th><th>Users</th><th>Audit</th></tr></thead>
              <tbody>
                <tr><td><strong>ADMIN</strong></td><td>Full</td><td>Full</td><td>Full</td><td>Full</td><td>Full</td><td>Full</td><td>Full</td><td>Full</td></tr>
                <tr><td><strong>SERVICE_MANAGER</strong></td><td>View + Approve</td><td>View</td><td>View</td><td>View</td><td>View</td><td>View</td><td>—</td><td>Full</td></tr>
                <tr><td><strong>PLANT_HEAD</strong></td><td>Manage + Approve</td><td>View</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>View</td></tr>
                <tr><td><strong>MANUFACTURER_ENGINEER</strong></td><td>View</td><td>Update</td><td>Add</td><td>Request</td><td>Add</td><td>View</td><td>—</td><td>—</td></tr>
                <tr><td><strong>QA_INSPECTOR</strong></td><td>View</td><td>Approve</td><td>Add</td><td>View</td><td>Add</td><td>View</td><td>—</td><td>—</td></tr>
                <tr><td><strong>CUSTOMER_REP</strong></td><td>View</td><td>View</td><td>—</td><td>View</td><td>View</td><td>View</td><td>—</td><td>—</td></tr>
                <tr><td><strong>THIRD_PARTY_INSPECTOR</strong></td><td>View</td><td>View</td><td>Add</td><td>View</td><td>View</td><td>View</td><td>—</td><td>—</td></tr>
                <tr><td><strong>SAFETY_OFFICER</strong></td><td>View</td><td>View</td><td>View</td><td>Full</td><td>View</td><td>Full</td><td>—</td><td>View</td></tr>
                <tr><td><strong>VIEWER</strong></td><td>View</td><td>View</td><td>View</td><td>View</td><td>View</td><td>View</td><td>—</td><td>—</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- ── Danger Zone ────────────────────────────────────── -->
        <div class="card csp-style-b169337809">
          <h3 class="card-title csp-style-a0b923ece0">⚠ Danger Zone</h3>
          <div class="csp-style-bfcb629130">
            <button class="btn btn-outline csp-style-691018bb1d"
              data-csp-onclick="${sealDelegatedAction`ViewSettings.confirmReset()`}">🔄 Reset to Seed Data</button>
            <button class="btn btn-outline csp-style-691018bb1d"
              data-csp-onclick="${sealDelegatedAction`ViewSettings.confirmWipe()`}">💥 Wipe All Data</button>
            <button class="btn btn-outline csp-style-a9693317b5"
              data-csp-onclick="${sealDelegatedAction`ViewSettings.clearServiceWorkerCache()`}">🗑 Clear SW Cache</button>
          </div>
        </div>

      </div>
    `);

    // Async SW check
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then(regs => {
        const el = document.getElementById('settings-sw');
        if (el) el.textContent = regs.length > 0 ? '✅ Active' : '⚠ Not registered';
      });
    } else {
      const el = document.getElementById('settings-sw');
      if (el) el.textContent = '❌ Not supported';
    }
  }

  /* ── Edit profile modal ────────────────────────────────────────────── */
  function openEditProfile() {
    const u = Auth.currentUser();
    Modal.open('Edit Profile', `
      <div class="form-group">
        <label for="profile-name" class="form-label">Full Name *</label>
        <input id="profile-name" class="form-control" value="${u?.fullName || ''}" placeholder="Your full name">
      </div>
      <div class="form-group">
        <label for="profile-email" class="form-label">Email *</label>
        <input id="profile-email" class="form-control" type="email" value="${u?.email || ''}" placeholder="your@email.com">
      </div>
      <div class="csp-style-762966ae72">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewSettings.saveProfile()`}">Save</button>
      </div>
    `, 'sm');
  }

  function saveProfile() {
    const fullName = document.getElementById('profile-name')?.value?.trim();
    const email    = (document.getElementById('profile-email')?.value || '').trim().toLowerCase();
    if (!fullName || !email) { toast('Name and email are required', 'error'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('Enter a valid email address', 'error'); return; }
    const u = Auth.currentUser();
    if (Users.all().some(x => x.id !== u.id && (x.email || '').toLowerCase() === email)) {
      toast('That email is already used by another account', 'error'); return;
    }
    Users.update(u.id, { fullName, email }, u.id);
    // Update session cache
    const session = Auth.getSession();
    if (session) {
      session.user = { ...session.user, fullName, email };
      try {
        sessionStorage.setItem('tfsp_session', JSON.stringify(session));
        if (session.remember) localStorage.setItem('tfsp_session', JSON.stringify(session));
      } catch {}
    }
    Modal.close();
    toast('Profile updated ✓', 'success');
    render();
  }

  /* ── Change password modal ─────────────────────────────────────────── */
  function openChangePassword() {
    Modal.open('Change Password', `
      <div class="form-group">
        <label for="pw-current" class="form-label">Current Password</label>
        <input id="pw-current" class="form-control" type="password" placeholder="Current password">
      </div>
      <div class="form-group">
        <label for="pw-new" class="form-label">New Password</label>
        <input id="pw-new" class="form-control" type="password" placeholder="Min 6 characters">
      </div>
      <div class="form-group">
        <label for="pw-confirm" class="form-label">Confirm New Password</label>
        <input id="pw-confirm" class="form-control" type="password" placeholder="Repeat new password">
      </div>
      <div class="csp-style-762966ae72">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewSettings.savePassword()`}">Change Password</button>
      </div>
    `, 'sm');
  }

  async function savePassword() {
    const current = document.getElementById('pw-current')?.value;
    const newPw   = document.getElementById('pw-new')?.value;
    const confirm = document.getElementById('pw-confirm')?.value;
    const u       = Auth.currentUser();
    const dbUser  = Users.find(u.id);

    if (!newPw || newPw.length < 6)     { toast('New password must be at least 6 characters', 'error'); return; }
    if (newPw !== confirm)               { toast('Passwords do not match', 'error'); return; }

    try {
      const ok = Auth.isHashed(dbUser.passwordHash)
        ? await Auth.verifyPassword(current || '', dbUser.passwordHash)
        : dbUser.passwordHash === current;
      if (!ok) { toast('Current password is incorrect', 'error'); return; }
      await Auth.setPassword(u.id, newPw, u.id);
    } catch (e) {
      toast('Could not change password', 'error');
      return;
    }
    Modal.close();
    toast('Password changed ✓', 'success');
  }

  /* ── Clear SW cache ────────────────────────────────────────────────── */
  function clearServiceWorkerCache() {
    Modal.open('Clear Service Worker Cache', `
      <p>This will clear the offline cache and reload the page. All app files will be re-fetched from the server.</p>
      <div class="csp-style-762966ae72">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-warning" data-csp-onclick="${sealDelegatedAction`ViewSettings.doClrSwCache()`}">Clear Cache &amp; Reload</button>
      </div>
    `, 'sm');
  }

  function doClrSwCache() {
    caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k)))).then(() => {
      Modal.close();
      window.location.reload(true);
    });
  }

  /* ── Export helpers ────────────────────────────────────────────────── */
  function exportData() {
    const data = DB._getRaw();   // v4: backend-agnostic
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    a.download = `tfsp-export-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Data exported', 'success');
  }

  function exportUsersCSV() {
    const rows = Users.all().map(u => ({
      id: u.id, fullName: u.fullName, email: u.email, role: u.role,
      createdAt: u.createdAt, lastLoginAt: u.lastLoginAt || '',
    }));
    ExportUtils.csv(rows, ['id','fullName','email','role','createdAt','lastLoginAt'], 'users.csv');
    toast('Users CSV downloaded', 'success');
  }

  function exportDefectsCSV() {
    const rows = DB.all('defects').map(d => ({
      defectCode: d.defectCode, title: d.title, severity: d.severity, status: d.status,
      category: d.category || '', foundAt: d.foundAt, resolvedAt: d.resolvedAt || '',
      rootCause: d.rootCause || '', correctiveAction: d.correctiveAction || '',
    }));
    ExportUtils.csv(rows, ['defectCode','title','severity','status','category','foundAt','resolvedAt','rootCause','correctiveAction'], 'defects.csv');
    toast('Defects CSV downloaded', 'success');
  }

  function importData(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const incoming = JSON.parse(e.target.result);
        const current  = DB._getRaw();   // v4: backend-agnostic merge
        let added = 0;
        Object.entries(incoming).forEach(([table, rows]) => {
          if (!Array.isArray(rows)) return;
          // Accounts and queued uploads belong to whoever exported the file.
          if (Auth.getSession()?.live && ['users', 'actionQueue'].includes(table)) return;
          if (!current[table]) current[table] = [];
          const existingIds = new Set(current[table].map(r => r.id));
          rows.forEach(row => { if (!existingIds.has(row.id)) { current[table].push(row); added++; } });
        });
        DB._setRaw(current);
        toast(`Imported ${added} new records`, 'success');
        render();
      } catch {
        toast('Invalid JSON file', 'error');
      }
    };
    reader.readAsText(file);
  }

  /* ── Danger zone ───────────────────────────────────────────────────── */
  function confirmReset() {
    Modal.open('Reset to Seed Data', `
      <p>This will <strong>delete your account's data on this device</strong>, including changes that were not sent yet, and sign you out. Records on the server and data kept for other accounts are not deleted.</p>
      <div class="csp-style-93cad0d4e3">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-danger" data-csp-onclick="${sealDelegatedAction`ViewSettings.doReset()`}">Reset</button>
      </div>
    `, 'sm');
  }

  async function doReset() {
    const ended = Auth.logout();
    await DB._wipe();   // v4: clears both localStorage and IndexedDB backends
    Modal.close();
    toast('Data reset to seed', 'success');
    await ended;
    window.location.reload();
  }

  function confirmWipe() {
    Modal.open('Wipe All Data', `
      <p class="csp-style-2cb6eb9ba8"><strong>WARNING:</strong> This will permanently delete your account's data, settings and backups on this device, including changes that were not sent yet, and sign you out. Records on the server and data kept for other accounts are not deleted.</p>
      <div class="csp-style-93cad0d4e3">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-danger" data-csp-onclick="${sealDelegatedAction`ViewSettings.doWipe()`}">Wipe Everything</button>
      </div>
    `, 'sm');
  }

  async function doWipe() {
    // Backups first: whose they are is read from the store that is about to go.
    try { await Backup.removeOwn(); } catch (e) {}
    const ended = Auth.logout();
    try { await DB._wipe(); } catch (e) {}
    // The device id and the marker for parked data must outlive the wipe:
    // other accounts' unsent changes still depend on them.
    const keep = ['tfsp_device_id', 'tfsp_has_parked'].map(k => [k, localStorage.getItem(k)]).filter(([, v]) => v !== null);
    try { localStorage.clear(); keep.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (e) {}
    Modal.close();
    await ended;
    window.location.reload();
  }

  return {
    render,
    openEditProfile, saveProfile,
    openChangePassword, savePassword,
    exportData, exportUsersCSV, exportDefectsCSV, importData,
    confirmReset, doReset, confirmWipe, doWipe,
    clearServiceWorkerCache, doClrSwCache,
  };
})();
