/**
 * settings.js — App settings, data export/import, reset
 */

const ViewSettings = (() => {

  function render() {
    setBreadcrumb([{ label: 'Settings' }]);

    const u = Auth.currentUser();
    const store = JSON.parse(localStorage.getItem('tfsp_v2') || '{}');
    const entityCounts = Object.entries(store).map(([k, v]) =>
      `<tr><td class="text-muted">${k}</td><td><strong>${Array.isArray(v) ? v.length : 1}</strong></td></tr>`
    ).join('');

    renderMain(`
      <div class="page-header">
        <h2 class="page-title">Settings & Data</h2>
      </div>

      <div class="settings-grid">

        <!-- App Info -->
        <div class="card">
          <h3 class="card-title">Application</h3>
          <div class="settings-info-list">
            <div class="settings-row"><span class="text-muted">Version</span><span>1.1.0 (HTML PWA)</span></div>
            <div class="settings-row"><span class="text-muted">Storage</span><span>localStorage</span></div>
            <div class="settings-row"><span class="text-muted">Current User</span><span>${u?.fullName}</span></div>
            <div class="settings-row"><span class="text-muted">Role</span><span>${u?.role?.replace(/_/g,' ')}</span></div>
            <div class="settings-row"><span class="text-muted">Offline</span><span>${navigator.onLine ? '🟢 Online' : '🔴 Offline'}</span></div>
          </div>
        </div>

        <!-- Appearance -->
        <div class="card">
          <h3 class="card-title">Appearance</h3>
          <div class="settings-info-list">
            <div class="settings-row">
              <span class="text-muted">Dark Mode</span>
              <label style="display:flex;align-items:center;gap:.5rem;cursor:pointer">
                <span style="font-size:.84375rem">${typeof DarkMode !== 'undefined' && DarkMode.isDark() ? 'On' : 'Off'}</span>
                <button class="btn btn-sm btn-outline" onclick="DarkMode.toggle(); ViewSettings.render()">Toggle</button>
              </label>
            </div>
            <div class="settings-row">
              <span class="text-muted">Session</span>
              <span>${Auth.getSession()?.remember ? '💾 Persistent (remembered)' : '🔒 Session-only'}</span>
            </div>
            <div class="settings-row">
              <span class="text-muted">Last Login</span>
              <span>${u?.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : '—'}</span>
            </div>
          </div>
        </div>

        <!-- Data Summary -->
        <div class="card">
          <h3 class="card-title">Data Summary</h3>
          <table class="data-table" style="margin:0">
            <thead><tr><th>Table</th><th>Records</th></tr></thead>
            <tbody>${entityCounts}</tbody>
          </table>
        </div>

        <!-- Export / Import -->
        <div class="card">
          <h3 class="card-title">Export & Import</h3>
          <div style="display:flex; flex-direction:column; gap:.75rem">
            <button class="btn btn-outline" onclick="ViewSettings.exportData()">
              ⬇ Export All Data (JSON)
            </button>
            <label class="btn btn-outline" style="cursor:pointer; margin:0">
              ⬆ Import Data (JSON)
              <input type="file" accept=".json" style="display:none" onchange="ViewSettings.importData(event)">
            </label>
            <p class="text-muted" style="font-size:.8125rem; margin:0">
              Export saves the entire database as a JSON file.
              Import will merge records — existing IDs are skipped.
            </p>
          </div>
        </div>

        <!-- Danger Zone -->
        <div class="card" style="border-color: var(--color-danger)">
          <h3 class="card-title" style="color: var(--color-danger)">⚠ Danger Zone</h3>
          <div style="display:flex; flex-direction:column; gap:.75rem">
            <button class="btn btn-outline" style="border-color:var(--color-danger); color:var(--color-danger)"
              onclick="ViewSettings.confirmReset()">
              🔄 Reset to Seed Data
            </button>
            <button class="btn btn-outline" style="border-color:var(--color-danger); color:var(--color-danger)"
              onclick="ViewSettings.confirmWipe()">
              💥 Wipe All Data
            </button>
          </div>
        </div>

        <!-- Roles Reference -->
        <div class="card" style="grid-column: 1 / -1">
          <h3 class="card-title">Role Permissions Reference</h3>
          <table class="data-table" style="margin:0">
            <thead><tr><th>Role</th><th>Projects</th><th>Steps</th><th>Test Records</th><th>PTW</th><th>Users</th><th>Audit</th></tr></thead>
            <tbody>
              <tr><td><strong>ADMIN</strong></td><td>Full</td><td>Full</td><td>Full</td><td>Full</td><td>Full</td><td>Full</td></tr>
              <tr><td><strong>HQ_MANAGER</strong></td><td>View + Approve</td><td>View</td><td>View</td><td>View</td><td>View</td><td>Full</td></tr>
              <tr><td><strong>MANUFACTURER_ENGINEER</strong></td><td>View</td><td>Update</td><td>Add</td><td>Request</td><td>—</td><td>—</td></tr>
              <tr><td><strong>QA_INSPECTOR</strong></td><td>View</td><td>Approve</td><td>Add</td><td>View</td><td>—</td><td>—</td></tr>
              <tr><td><strong>CUSTOMER_REP</strong></td><td>View</td><td>View</td><td>View</td><td>View</td><td>—</td><td>—</td></tr>
              <tr><td><strong>THIRD_PARTY_INSPECTOR</strong></td><td>View</td><td>View</td><td>Add</td><td>View</td><td>—</td><td>—</td></tr>
              <tr><td><strong>SAFETY_OFFICER</strong></td><td>View</td><td>View</td><td>View</td><td>Full</td><td>—</td><td>View</td></tr>
              <tr><td><strong>VIEWER</strong></td><td>View</td><td>View</td><td>View</td><td>View</td><td>—</td><td>—</td></tr>
            </tbody>
          </table>
        </div>

      </div>
    `);
  }

  function exportData() {
    const data = localStorage.getItem('tfsp_v2') || '{}';
    const blob = new Blob([JSON.stringify(JSON.parse(data), null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    a.download = `tfsp-export-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Data exported', 'success');
  }

  function importData(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const incoming = JSON.parse(e.target.result);
        const current  = JSON.parse(localStorage.getItem('tfsp_v2') || '{}');
        // Merge: add records whose IDs don't already exist
        let added = 0;
        Object.entries(incoming).forEach(([table, rows]) => {
          if (!Array.isArray(rows)) return;
          if (!current[table]) current[table] = [];
          const existingIds = new Set(current[table].map(r => r.id));
          rows.forEach(row => { if (!existingIds.has(row.id)) { current[table].push(row); added++; } });
        });
        localStorage.setItem('tfsp_v2', JSON.stringify(current));
        toast(`Imported ${added} new records`, 'success');
        render();
      } catch {
        toast('Invalid JSON file', 'error');
      }
    };
    reader.readAsText(file);
  }

  function confirmReset() {
    Modal.open('Reset to Seed Data', `
      <p>This will <strong>delete all current data</strong> and restore the built-in demo dataset.</p>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem">
        <button class="btn btn-outline" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger" onclick="ViewSettings.doReset()">Reset</button>
      </div>
    `, 'sm');
  }

  function doReset() {
    localStorage.removeItem('tfsp_v2');
    Modal.close();
    toast('Data reset to seed', 'success');
    window.location.reload();
  }

  function confirmWipe() {
    Modal.open('Wipe All Data', `
      <p style="color:var(--color-danger)"><strong>WARNING:</strong> This will permanently delete ALL data including users, projects, audit trail, and work orders. You will need to create a new admin user to log in.</p>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem">
        <button class="btn btn-outline" onclick="Modal.close()">Cancel</button>
        <button class="btn btn-danger" onclick="ViewSettings.doWipe()">Wipe Everything</button>
      </div>
    `, 'sm');
  }

  function doWipe() {
    localStorage.clear();
    Modal.close();
    window.location.reload();
  }

  return { render, exportData, importData, confirmReset, doReset, confirmWipe, doWipe };
})();
