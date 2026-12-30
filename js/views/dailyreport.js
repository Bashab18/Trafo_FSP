/**
 * views/dailyreport.js — Daily Progress Report (Site Diary)
 *
 * Allows site teams to log daily progress reports per project,
 * capturing weather conditions, manpower, activities, and safety observations.
 * Supports DRAFT → SUBMITTED → APPROVED workflow.
 *
 * Table: dailyReports
 * Fields: id, reportCode, projectId, workOrderId, reportDate, preparedById,
 *         weatherCondition, tempCelsius, humidityPct, manpowerCount, supervisorName,
 *         activitiesCompleted, activitiesPlanned, issuesRaised, materialsUsed,
 *         safetyObservations, progressPct, status, approvedById, createdAt, updatedAt
 */

const ViewDailyReport = globalThis.ViewDailyReport = (() => {

  const WEATHER_CONDITIONS = [
    'CLEAR', 'PARTLY_CLOUDY', 'CLOUDY', 'LIGHT_RAIN',
    'HEAVY_RAIN', 'STORMY', 'FOG', 'HOT',
  ];

  const WEATHER_ICONS = {
    CLEAR:         '☀️',
    PARTLY_CLOUDY: '⛅',
    CLOUDY:        '☁️',
    LIGHT_RAIN:    '🌦',
    HEAVY_RAIN:    '🌧',
    STORMY:        '⛈',
    FOG:           '🌫',
    HOT:           '🔆',
  };

  const STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED'];

  /* ── Helpers ─────────────────────────────────────────────────────────── */

  function nowIso() { return new Date().toISOString(); }

  function todayStr() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  function numOrNull(id, int) {
    const v = document.getElementById(id)?.value;
    if (v == null || String(v).trim() === '') return null;
    const n = int ? parseInt(v, 10) : parseFloat(v);
    return Number.isFinite(n) ? n : null;
  }

  function fmtDate(str) {
    if (!str) return '—';
    return new Date(str).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  function allReports() {
    return DB.all('dailyReports').sort((a, b) => String(b.reportDate || '').localeCompare(String(a.reportDate || '')));
  }

  function reportsForProject(projectId) {
    return DB.filter('dailyReports', r => r.projectId === projectId)
      .sort((a, b) => String(b.reportDate || '').localeCompare(String(a.reportDate || '')));
  }

  function nextReportCode() {
    const all = DB.all('dailyReports');
    const nums = all
      .map(r => parseInt((r.reportCode || '').replace('DPR-', ''), 10))
      .filter(n => !isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return 'DPR-' + String(next).padStart(3, '0');
  }

  function statusBadge(st) {
    st = st || 'DRAFT';
    const map = {
      DRAFT:     '<span class="badge badge-outline">DRAFT</span>',
      SUBMITTED: '<span class="badge badge-warning">SUBMITTED</span>',
      APPROVED:  '<span class="badge badge-success">APPROVED</span>',
    };
    return map[st] || `<span class="badge badge-outline">${st}</span>`;
  }

  function progressBar(pct) {
    const p = Math.max(0, Math.min(100, pct || 0));
    return `<div class="csp-style-1c13bab4d6">
      <div data-csp-style="background:var(--color-primary); width:${p}%; height:100%; border-radius:99px;"></div>
    </div>`;
  }

  function weatherLabel(cond) {
    const icon = WEATHER_ICONS[cond] || '';
    return icon + ' ' + (cond || '').replace(/_/g, ' ');
  }

  function woOptions(projectId, selectedId) {
    const wos = DB.filter('workOrders', w => w.projectId === projectId);
    return `<option value="">— None —</option>` +
      wos.map(w => `<option value="${w.id}" ${selectedId === w.id ? 'selected' : ''}>${w.workOrderCode}</option>`).join('');
  }

  function userName(userId) {
    if (!userId) return '—';
    const u = DB.find('users', userId);
    return u ? u.fullName : '—';
  }

  /* ── Public: render ──────────────────────────────────────────────────── */

  function render(projectId) {
    if (projectId) { renderForProject(projectId); return; }
    renderPicker();
  }

  /* ── Project picker ──────────────────────────────────────────────────── */

  function renderPicker() {
    setBreadcrumb([{ label: 'Daily Reports' }]);
    const projects = Projects.all();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Daily Progress Reports</div>
          <div class="page-sub">Site diary — select a project to view or add reports</div>
        </div>
      </div>

      ${projects.length === 0
        ? `<div class="empty-state"><p>No projects found. Create a project first.</p></div>`
        : `<div class="card csp-style-811b697b85">
            <table class="data-table">
              <thead><tr>
                <th>Project</th>
                <th>Client</th>
                <th>Substation</th>
                <th>Status</th>
                <th class="csp-style-91a87015f4">Reports</th>
                <th class="csp-style-91a87015f4">Drafts</th>
                <th>Latest Report</th>
                <th>Actions</th>
              </tr></thead>
              <tbody>
                ${projects.map(p => {
                  const rpts   = reportsForProject(p.id);
                  const drafts = rpts.filter(r => r.status === 'DRAFT').length;
                  const latest = rpts.length > 0 ? fmtDate(rpts[0].reportDate) : '—';
                  return `<tr>
                    <td>
                      <div class="csp-style-1e5fd36772"
                           data-csp-onclick="${sealDelegatedAction`ViewDailyReport.render('${p.id}')`}">${p.projectCode}</div>
                      <div class="csp-style-9bddc2db7a">${esc(p.title)}</div>
                    </td>
                    <td class="csp-style-9bcd21d223">${esc(p.clientName || '—')}</td>
                    <td class="csp-style-9bcd21d223">${esc(p.substationName || '—')}</td>
                    <td>${statusBadge(p.status)}</td>
                    <td class="csp-style-0ee3f89e5b">${rpts.length}</td>
                    <td class="csp-style-91a87015f4">
                      ${drafts > 0
                        ? `<span class="badge badge-warning">${drafts}</span>`
                        : `<span class="csp-style-e5242a0e2c">0</span>`}
                    </td>
                    <td class="csp-style-9bcd21d223">${latest}</td>
                    <td>
                      <div class="csp-style-ea2b78113f">
                        <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.render('${p.id}')`}">Open →</button>
                        <button class="btn btn-sm btn-primary" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.openAddModal('${p.id}')`}">+ Report</button>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`}
    `);
  }

  /* ── Report timeline for a project ───────────────────────────────────── */

  function renderForProject(projectId) {
    const project = Projects.find(projectId);
    if (!project) { toast('Project not found', 'danger'); render(); return; }

    const reports  = reportsForProject(projectId);
    const canApprove = Auth.can(['ADMIN', 'SERVICE_MANAGER']);

    setBreadcrumb([
      { label: 'Daily Reports', href: '/dailyreport' },
      { label: project.projectCode },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Daily Reports — ${project.projectCode}</div>
          <div class="page-sub">${esc(project.title)} · ${esc(project.clientName || '')} · ${esc(project.substationName || '')}</div>
        </div>
        <div class="csp-style-dd5596e165">
          <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.render()`}">← All Projects</button>
          <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.openAddModal('${projectId}')`}">+ New Report</button>
        </div>
      </div>

      ${reports.length === 0
        ? `<div class="empty-state">
             <p>No daily reports yet for this project.</p>
             <button class="btn btn-primary csp-style-8c40c9a553" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.openAddModal('${projectId}')`}">+ Create First Report</button>
           </div>`
        : `<div class="csp-style-875c5d4f57">
             ${reports.map(r => {
               const isDraft = (r.status || 'DRAFT') === 'DRAFT';
               return `<div class="card csp-style-a88071cf58">
                 <div class="csp-style-6fb81704d2">
                   <div class="csp-style-eeb8c10b07">
                     <div class="csp-style-5e00459894">
                       <span class="font-mono csp-style-bddea8f8d1">${r.reportCode}</span>
                       <span class="csp-style-6c6ece5e79">${fmtDate(r.reportDate)}</span>
                       ${statusBadge(r.status)}
                     </div>
                     <div class="csp-style-aca6e60473">
                       <span>${weatherLabel(r.weatherCondition)}${r.tempCelsius != null ? ' · ' + r.tempCelsius + '°C' : ''}${r.humidityPct != null ? ' · ' + r.humidityPct + '% RH' : ''}</span>
                       <span>👷 ${r.manpowerCount != null ? r.manpowerCount + ' workers' : '—'}</span>
                       ${r.supervisorName ? `<span>Supervisor: ${esc(r.supervisorName)}</span>` : ''}
                     </div>
                     <div class="csp-style-80231d5480">Progress</div>
                     <div class="csp-style-74d7118126">${progressBar(r.progressPct)}</div>
                     <div class="csp-style-9bddc2db7a">${r.progressPct || 0}% complete</div>
                   </div>
                   <div class="csp-style-1f22dcfea4">
                     <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.renderDetail('${r.id}')`}">View</button>
                     <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.printReport('${r.id}')`}">Print</button>
                     ${isDraft ? `<button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.openEditModal('${r.id}')`}">Edit</button>` : ''}
                     ${isDraft ? `<button class="btn btn-sm btn-primary" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.submitReport('${r.id}')`}">Submit</button>` : ''}
                     ${r.status === 'SUBMITTED' && canApprove && !Auth.wrote(r) ? `<button class="btn btn-sm btn-primary" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.approveReport('${r.id}')`}">Approve</button>` : ''}
                   </div>
                 </div>
               </div>`;
             }).join('')}
           </div>`}
    `);
  }

  /* ── Report detail view ──────────────────────────────────────────────── */

  function renderDetail(reportId) {
    const r = DB.find('dailyReports', reportId);
    if (!r) { toast('Report not found', 'danger'); render(); return; }

    const project  = Projects.find(r.projectId);
    const wo       = r.workOrderId ? WorkOrders.find(r.workOrderId) : null;
    const canApprove = Auth.can(['ADMIN', 'SERVICE_MANAGER']);

    setBreadcrumb([
      { label: 'Daily Reports', href: '/dailyreport' },
      { label: project ? project.projectCode : r.projectId, href: `/dailyreport/${r.projectId}` },
      { label: r.reportCode },
    ]);

    function section(label, value) {
      if (!value) return '';
      return `<div class="csp-style-363cdaa22c">
        <div class="csp-style-6489488e98">${label}</div>
        <div class="csp-style-6a6f0dc553">${value}</div>
      </div>`;
    }

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">${r.reportCode} — ${fmtDate(r.reportDate)}</div>
          <div class="page-sub">${project ? project.projectCode + ' · ' + project.title : r.projectId}</div>
        </div>
        <div class="csp-style-e3065d76ff">
          <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.render('${r.projectId}')`}">← Back</button>
          <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.printReport('${r.id}')`}">🖨 Print</button>
          ${(r.status || 'DRAFT') === 'DRAFT' ? `<button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.openEditModal('${r.id}')`}">Edit</button>` : ''}
          ${(r.status || 'DRAFT') === 'DRAFT' ? `<button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.submitReport('${r.id}')`}">Submit</button>` : ''}
          ${r.status === 'SUBMITTED' && canApprove && !Auth.wrote(r) ? `<button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewDailyReport.approveReport('${r.id}')`}">Approve</button>` : ''}
        </div>
      </div>

      <div class="csp-style-f71b4817d8">
        ${statusBadge(r.status)}
        ${wo ? `<span class="badge badge-info">${wo.workOrderCode}</span>` : ''}
        ${r.approvedById ? `<span class="csp-style-bddea8f8d1">Approved by ${userName(r.approvedById)}</span>` : ''}
      </div>

      <div class="csp-style-0c85634c61">

        <!-- Left: KPIs -->
        <div>
          <div class="card csp-style-fb920c314b">
            <div class="csp-style-2d9acf363d">Site Conditions</div>
            <div class="csp-style-101686131f">
              <div>
                <div class="csp-style-9b85ff3b82">Weather</div>
                <div class="csp-style-02a2d333e2">${weatherLabel(r.weatherCondition)}</div>
              </div>
              <div>
                <div class="csp-style-9b85ff3b82">Temperature</div>
                <div class="csp-style-02a2d333e2">${r.tempCelsius != null ? r.tempCelsius + ' °C' : '—'}</div>
              </div>
              <div>
                <div class="csp-style-9b85ff3b82">Humidity</div>
                <div class="csp-style-02a2d333e2">${r.humidityPct != null ? r.humidityPct + ' %' : '—'}</div>
              </div>
              <div>
                <div class="csp-style-9b85ff3b82">Manpower</div>
                <div class="csp-style-02a2d333e2">${r.manpowerCount != null ? r.manpowerCount + ' workers' : '—'}</div>
              </div>
              <div>
                <div class="csp-style-9b85ff3b82">Supervisor</div>
                <div class="csp-style-02a2d333e2">${esc(r.supervisorName || '—')}</div>
              </div>
              <div>
                <div class="csp-style-9b85ff3b82">Prepared By</div>
                <div class="csp-style-02a2d333e2">${userName(r.preparedById)}</div>
              </div>
            </div>
          </div>

          <div class="card csp-style-a88071cf58">
            <div class="csp-style-2d9acf363d">Overall Progress</div>
            <div class="csp-style-a85639e2ff">${r.progressPct || 0}%</div>
            ${progressBar(r.progressPct)}
          </div>
        </div>

        <!-- Right: Text fields -->
        <div class="card csp-style-a88071cf58">
          ${section('Activities Completed Today', r.activitiesCompleted)}
          ${section('Activities Planned for Tomorrow', r.activitiesPlanned)}
          ${section('Issues / Blockers Raised', r.issuesRaised)}
          ${section('Materials Used', r.materialsUsed)}
          ${section('Safety Observations', r.safetyObservations)}
          ${!r.activitiesCompleted && !r.activitiesPlanned && !r.issuesRaised && !r.materialsUsed && !r.safetyObservations
            ? `<div class="csp-style-3903f1c4d7">No narrative fields recorded.</div>`
            : ''}
        </div>

      </div>
    `);
  }

  /* ── Add modal ───────────────────────────────────────────────────────── */

  function openAddModal(projectId) {
    const project = Projects.find(projectId);
    if (!project) { toast('Project not found', 'danger'); return; }
    const user = Auth.currentUser();
    const today = todayStr();

    Modal.open(`New Daily Report — ${project.projectCode}`, `
      <form id="dpr-add-form">
        <div class="csp-style-cdbe4cf058">
          <div class="form-group">
            <label for="dpr-date" class="form-label">Report Date *</label>
            <input id="dpr-date" class="form-control" type="date" value="${today}" required>
          </div>
          <div class="form-group">
            <label for="dpr-wo" class="form-label">Work Order (optional)</label>
            <select id="dpr-wo" class="form-control">
              ${woOptions(projectId, null)}
            </select>
          </div>
        </div>

        <div class="csp-style-6ee36e466c">
          <div class="form-group">
            <label for="dpr-weather" class="form-label">Weather Condition *</label>
            <select id="dpr-weather" class="form-control" required>
              <option value="">Select…</option>
              ${WEATHER_CONDITIONS.map(w => `<option value="${w}">${weatherLabel(w)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="dpr-temp" class="form-label">Temp (°C)</label>
            <input id="dpr-temp" class="form-control" type="number" min="-20" max="60" placeholder="e.g. 32">
          </div>
          <div class="form-group">
            <label for="dpr-humidity" class="form-label">Humidity (%)</label>
            <input id="dpr-humidity" class="form-control" type="number" min="0" max="100" placeholder="e.g. 70">
          </div>
        </div>

        <div class="csp-style-cdbe4cf058">
          <div class="form-group">
            <label for="dpr-manpower" class="form-label">Manpower Count</label>
            <input id="dpr-manpower" class="form-control" type="number" min="0" placeholder="Number of workers on site">
          </div>
          <div class="form-group">
            <label for="dpr-supervisor" class="form-label">Supervisor Name</label>
            <input id="dpr-supervisor" class="form-control" type="text" placeholder="Site supervisor's name">
          </div>
        </div>

        <div class="form-group">
          <label for="dpr-completed" class="form-label">Activities Completed Today</label>
          <textarea id="dpr-completed" class="form-control" rows="3" placeholder="What was accomplished today…"></textarea>
        </div>
        <div class="form-group">
          <label for="dpr-planned" class="form-label">Activities Planned for Tomorrow</label>
          <textarea id="dpr-planned" class="form-control" rows="2" placeholder="What is planned for the next working day…"></textarea>
        </div>
        <div class="form-group">
          <label for="dpr-issues" class="form-label">Issues / Blockers Raised</label>
          <textarea id="dpr-issues" class="form-control" rows="2" placeholder="Any problems, blockers or NCRs raised today…"></textarea>
        </div>
        <div class="form-group">
          <label for="dpr-materials" class="form-label">Materials Used</label>
          <textarea id="dpr-materials" class="form-control" rows="2" placeholder="Materials consumed or delivered today…"></textarea>
        </div>
        <div class="form-group">
          <label for="dpr-safety" class="form-label">Safety Observations</label>
          <textarea id="dpr-safety" class="form-control" rows="2" placeholder="Any safety observations, near-misses, toolbox talks…"></textarea>
        </div>

        <div class="form-group">
          <label for="dpr-progress" class="form-label">Overall Progress: <span id="dpr-pct-display">0</span>%</label>
          <input id="dpr-progress" class="form-control csp-style-8b8a17fd8e" type="range" min="0" max="100" value="0"
                 data-csp-oninput="${sealDelegatedAction`document.getElementById('dpr-pct-display').textContent = this.value`}"
                >
        </div>

        <div class="csp-style-93cad0d4e3">
          <button type="button" class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Report</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('dpr-add-form').addEventListener('submit', e => {
      e.preventDefault();
      createReport(projectId);
    });
  }

  /* ── Create report ───────────────────────────────────────────────────── */

  function createReport(projectId) {
    const reportDate = document.getElementById('dpr-date')?.value;
    if (!reportDate) { toast('Report date is required', 'danger'); return; }

    // Duplicate date check
    const existing = DB.filter('dailyReports', r => r.projectId === projectId && r.reportDate === reportDate);
    if (existing.length > 0) {
      toast('A report already exists for this date on this project', 'danger');
      return;
    }

    const weather = document.getElementById('dpr-weather')?.value;
    if (!weather) { toast('Weather condition is required', 'danger'); return; }

    const u   = Auth.currentUser();
    const iso = nowIso();

    const rec = DB.insert('dailyReports', {
      reportCode:          nextReportCode(),
      projectId,
      workOrderId:         document.getElementById('dpr-wo')?.value         || null,
      reportDate,
      preparedById:        u.id,
      weatherCondition:    weather,
      tempCelsius:         numOrNull('dpr-temp'),
      humidityPct:         numOrNull('dpr-humidity'),
      manpowerCount:       numOrNull('dpr-manpower', true),
      supervisorName:      document.getElementById('dpr-supervisor')?.value?.trim()    || null,
      activitiesCompleted: document.getElementById('dpr-completed')?.value?.trim()     || null,
      activitiesPlanned:   document.getElementById('dpr-planned')?.value?.trim()       || null,
      issuesRaised:        document.getElementById('dpr-issues')?.value?.trim()        || null,
      materialsUsed:       document.getElementById('dpr-materials')?.value?.trim()     || null,
      safetyObservations:  document.getElementById('dpr-safety')?.value?.trim()        || null,
      progressPct:         parseInt(document.getElementById('dpr-progress')?.value, 10) || 0,
      status:              'DRAFT',
      approvedById:        null,
      createdAt:           iso,
      updatedAt:           iso,
    });

    DB.audit(u.id, 'DailyReport', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast('Report saved ✓', 'success');
    renderForProject(projectId);
  }

  /* ── Edit modal ──────────────────────────────────────────────────────── */

  function openEditModal(reportId) {
    const r = DB.find('dailyReports', reportId);
    if (!r) { toast('Report not found', 'danger'); return; }
    if ((r.status || 'DRAFT') !== 'DRAFT') { toast('Only DRAFT reports can be edited', 'danger'); return; }

    const project = Projects.find(r.projectId);

    Modal.open(`Edit Report — ${r.reportCode}`, `
      <form id="dpr-edit-form">
        <div class="csp-style-cdbe4cf058">
          <div class="form-group">
            <label for="dpr-e-date" class="form-label">Report Date *</label>
            <input id="dpr-e-date" class="form-control" type="date" value="${r.reportDate}" required>
          </div>
          <div class="form-group">
            <label for="dpr-e-wo" class="form-label">Work Order (optional)</label>
            <select id="dpr-e-wo" class="form-control">
              ${woOptions(r.projectId, r.workOrderId)}
            </select>
          </div>
        </div>

        <div class="csp-style-6ee36e466c">
          <div class="form-group">
            <label for="dpr-e-weather" class="form-label">Weather Condition *</label>
            <select id="dpr-e-weather" class="form-control" required>
              <option value="">Select…</option>
              ${WEATHER_CONDITIONS.map(w => `<option value="${w}" ${r.weatherCondition === w ? 'selected' : ''}>${weatherLabel(w)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="dpr-e-temp" class="form-label">Temp (°C)</label>
            <input id="dpr-e-temp" class="form-control" type="number" min="-20" max="60" value="${r.tempCelsius != null ? r.tempCelsius : ''}">
          </div>
          <div class="form-group">
            <label for="dpr-e-humidity" class="form-label">Humidity (%)</label>
            <input id="dpr-e-humidity" class="form-control" type="number" min="0" max="100" value="${r.humidityPct != null ? r.humidityPct : ''}">
          </div>
        </div>

        <div class="csp-style-cdbe4cf058">
          <div class="form-group">
            <label for="dpr-e-manpower" class="form-label">Manpower Count</label>
            <input id="dpr-e-manpower" class="form-control" type="number" min="0" value="${r.manpowerCount != null ? r.manpowerCount : ''}">
          </div>
          <div class="form-group">
            <label for="dpr-e-supervisor" class="form-label">Supervisor Name</label>
            <input id="dpr-e-supervisor" class="form-control" type="text" value="${esc(r.supervisorName || '')}">
          </div>
        </div>

        <div class="form-group">
          <label for="dpr-e-completed" class="form-label">Activities Completed Today</label>
          <textarea id="dpr-e-completed" class="form-control" rows="3">${r.activitiesCompleted || ''}</textarea>
        </div>
        <div class="form-group">
          <label for="dpr-e-planned" class="form-label">Activities Planned for Tomorrow</label>
          <textarea id="dpr-e-planned" class="form-control" rows="2">${r.activitiesPlanned || ''}</textarea>
        </div>
        <div class="form-group">
          <label for="dpr-e-issues" class="form-label">Issues / Blockers Raised</label>
          <textarea id="dpr-e-issues" class="form-control" rows="2">${r.issuesRaised || ''}</textarea>
        </div>
        <div class="form-group">
          <label for="dpr-e-materials" class="form-label">Materials Used</label>
          <textarea id="dpr-e-materials" class="form-control" rows="2">${r.materialsUsed || ''}</textarea>
        </div>
        <div class="form-group">
          <label for="dpr-e-safety" class="form-label">Safety Observations</label>
          <textarea id="dpr-e-safety" class="form-control" rows="2">${r.safetyObservations || ''}</textarea>
        </div>

        <div class="form-group">
          <label for="dpr-e-progress" class="form-label">Overall Progress: <span id="dpr-e-pct-display">${r.progressPct || 0}</span>%</label>
          <input id="dpr-e-progress" class="form-control csp-style-8b8a17fd8e" type="range" min="0" max="100" value="${r.progressPct || 0}"
                 data-csp-oninput="${sealDelegatedAction`document.getElementById('dpr-e-pct-display').textContent = this.value`}"
                >
        </div>

        <div class="csp-style-93cad0d4e3">
          <button type="button" class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('dpr-edit-form').addEventListener('submit', e => {
      e.preventDefault();
      updateReport(reportId);
    });
  }

  /* ── Update report ───────────────────────────────────────────────────── */

  function updateReport(reportId) {
    const r = DB.find('dailyReports', reportId);
    if (!r) { toast('Report not found', 'danger'); return; }
    if ((r.status || 'DRAFT') !== 'DRAFT') { toast('Only DRAFT reports can be edited', 'danger'); return; }

    const reportDate = document.getElementById('dpr-e-date')?.value;
    if (!reportDate) { toast('Report date is required', 'danger'); return; }

    // Duplicate date check (exclude current report)
    const duplicate = DB.filter('dailyReports', x =>
      x.projectId === r.projectId && x.reportDate === reportDate && x.id !== reportId
    );
    if (duplicate.length > 0) {
      toast('Another report already exists for that date on this project', 'danger');
      return;
    }

    const u = Auth.currentUser();
    const prev = { ...r };
    const patch = {
      workOrderId:         document.getElementById('dpr-e-wo')?.value              || null,
      reportDate,
      weatherCondition:    document.getElementById('dpr-e-weather')?.value,
      tempCelsius:         numOrNull('dpr-e-temp'),
      humidityPct:         numOrNull('dpr-e-humidity'),
      manpowerCount:       numOrNull('dpr-e-manpower', true),
      supervisorName:      document.getElementById('dpr-e-supervisor')?.value?.trim()     || null,
      activitiesCompleted: document.getElementById('dpr-e-completed')?.value?.trim()      || null,
      activitiesPlanned:   document.getElementById('dpr-e-planned')?.value?.trim()        || null,
      issuesRaised:        document.getElementById('dpr-e-issues')?.value?.trim()         || null,
      materialsUsed:       document.getElementById('dpr-e-materials')?.value?.trim()      || null,
      safetyObservations:  document.getElementById('dpr-e-safety')?.value?.trim()         || null,
      progressPct:         parseInt(document.getElementById('dpr-e-progress')?.value, 10) || 0,
      updatedAt:           nowIso(),
    };

    DB.update('dailyReports', reportId, patch);
    DB.audit(u.id, 'DailyReport', reportId, 'UPDATE', prev, { ...r, ...patch });
    Modal.close();
    toast('Report updated ✓', 'success');
    renderForProject(r.projectId);
  }

  /* ── Submit report ───────────────────────────────────────────────────── */

  function submitReport(reportId) {
    const r = DB.find('dailyReports', reportId);
    if (!r) { toast('Report not found', 'danger'); return; }
    if ((r.status || 'DRAFT') !== 'DRAFT') { toast('Only DRAFT reports can be submitted', 'danger'); return; }

    const u = Auth.currentUser();
    const prev = { ...r };
    const patch = { status: 'SUBMITTED', updatedAt: nowIso() };
    DB.update('dailyReports', reportId, patch);
    DB.audit(u.id, 'DailyReport', reportId, 'SUBMIT', prev, { ...r, ...patch });
    toast('Report submitted ✓', 'success');
    renderForProject(r.projectId);
  }

  /* ── Approve report ──────────────────────────────────────────────────── */

  function approveReport(reportId) {
    if (!Auth.can(['ADMIN', 'SERVICE_MANAGER'])) {
      toast('Only Admin or HQ Manager can approve reports', 'danger');
      return;
    }
    const r = DB.find('dailyReports', reportId);
    if (!r) { toast('Report not found', 'danger'); return; }
    if (r.status !== 'SUBMITTED') { toast('Only SUBMITTED reports can be approved', 'danger'); return; }
    if (Auth.wrote(r)) { toast('Someone other than the author must approve this', 'error'); return; }

    const u = Auth.currentUser();
    const prev = { ...r };
    const patch = {
      status:      'APPROVED',
      approvedById: u.id,
      approvedAt:  nowIso(),
      updatedAt:   nowIso(),
    };
    DB.update('dailyReports', reportId, patch);
    DB.audit(u.id, 'DailyReport', reportId, 'APPROVE', prev, { ...r, ...patch });
    toast('Report approved ✓', 'success');
    renderForProject(r.projectId);
  }

  /* ── Print report ────────────────────────────────────────────────────── */

  function printReport(reportId) {
    const r = DB.find('dailyReports', reportId);
    if (!r) { toast('Report not found', 'danger'); return; }

    const project  = Projects.find(r.projectId);
    const wo       = r.workOrderId ? WorkOrders.find(r.workOrderId) : null;
    const preparedBy = userName(r.preparedById);
    const approvedBy = r.approvedById ? userName(r.approvedById) : '—';

    function printSection(label, value) {
      if (!value) return '';
      return `<div class="csp-style-87c136dfd0">
        <div class="csp-style-16036fd13e">${label}</div>
        <div class="csp-style-63da0357fb">${value}</div>
      </div>`;
    }

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Daily Progress Report — ${r.reportCode}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 13px; color: #1a1a1a; padding: 32px; }
    h1 { font-size: 20px; margin-bottom: 4px; }
    .sub { font-size: 12px; color: #555; margin-bottom: 24px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
    .kpi-card { border: 1px solid #ddd; border-radius: 6px; padding: 12px; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #888; margin-bottom: 4px; letter-spacing: .04em; }
    .kpi-value { font-size: 15px; font-weight: 700; }
    .prog-bar { background: #e2e8f0; border-radius: 99px; height: 8px; width: 100%; margin-top: 8px; }
    .prog-fill { background: #2563eb; height: 100%; border-radius: 99px; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 99px; font-size: 11px; font-weight: 600; }
    .badge-draft     { background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; }
    .badge-submitted { background: #fef3c7; color: #92400e; }
    .badge-approved  { background: #dcfce7; color: #166534; }
    .section-header { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #555; border-bottom: 1px solid #ccc; padding-bottom: 4px; margin-bottom: 6px; }
    .section { margin-bottom: 18px; }
    .section p { font-size: 13px; line-height: 1.6; white-space: pre-wrap; color: #333; }
    .footer { margin-top: 32px; border-top: 1px solid #ccc; padding-top: 12px; font-size: 11px; color: #888; display: flex; justify-content: space-between; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <h1>Daily Progress Report</h1>
  <div class="sub">${project ? project.projectCode + ' — ' + project.title : r.projectId} &nbsp;·&nbsp; ${fmtDate(r.reportDate)}</div>

  <div class="csp-style-771388505e">
    <span class="badge badge-${(r.status || 'DRAFT').toLowerCase()}">${r.status || 'DRAFT'}</span>
    <span class="csp-style-259a2d851d">${r.reportCode}</span>
    ${wo ? `<span class="csp-style-f1fbd3339b">WO: ${wo.workOrderCode}</span>` : ''}
  </div>

  <div class="grid2">
    <div class="kpi-card">
      <div class="kpi-label">Weather</div>
      <div class="kpi-value">${weatherLabel(r.weatherCondition)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Temperature / Humidity</div>
      <div class="kpi-value">${r.tempCelsius != null ? r.tempCelsius + '°C' : '—'} / ${r.humidityPct != null ? r.humidityPct + '%' : '—'}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Manpower on Site</div>
      <div class="kpi-value">${r.manpowerCount != null ? r.manpowerCount + ' workers' : '—'}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Supervisor</div>
      <div class="kpi-value">${esc(r.supervisorName || '—')}</div>
    </div>
    <div class="kpi-card csp-style-94a5b4629f">
      <div class="kpi-label">Overall Progress — ${r.progressPct || 0}%</div>
      <div class="prog-bar"><div class="prog-fill" data-csp-style="width:${r.progressPct || 0}%"></div></div>
    </div>
  </div>

  ${printSection('Activities Completed Today', r.activitiesCompleted)}
  ${printSection('Activities Planned for Tomorrow', r.activitiesPlanned)}
  ${printSection('Issues / Blockers Raised', r.issuesRaised)}
  ${printSection('Materials Used', r.materialsUsed)}
  ${printSection('Safety Observations', r.safetyObservations)}

  <div class="footer">
    <span>Prepared by: <strong>${preparedBy}</strong></span>
    <span>Approved by: <strong>${approvedBy}</strong></span>
    <span>Printed: ${new Date().toLocaleString('en-IN')}</span>
  </div>
</body>
</html>`;

    const win = window.open('', '_blank');
    if (!win) { toast('Popup blocked — please allow popups for this site', 'danger'); return; }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 400);
  }

  /* ── Public API ──────────────────────────────────────────────────────── */

  return {
    render,
    renderDetail,
    openAddModal,
    createReport,
    openEditModal,
    updateReport,
    submitReport,
    approveReport,
    printReport,
  };

})();
