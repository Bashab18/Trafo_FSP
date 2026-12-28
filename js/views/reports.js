/**
 * reports.js — Project analytics, commissioning progress, and downloadable reports
 */

const ViewReports = (() => {

  /* ── CUSTOMER_REP scoping: one assigned transformer across all data ── */
  function scope() {
    const u = Auth.currentUser();
    const restricted = u?.role === 'CUSTOMER_REP';
    const tid = restricted ? (u.assignedTransformerId || null) : null;
    const transformers = Transformers.all().filter(t => !restricted || (tid && t.id === tid));
    const tIds = new Set(transformers.map(t => t.id));
    const workOrders = WorkOrders.all().filter(w => !restricted || tIds.has(w.transformerId));
    const woIds = new Set(workOrders.map(w => w.id));
    const byWO = x => !restricted || woIds.has(x.workOrderId);
    const steps = CommissioningSteps.all().filter(byWO);
    const stepIds = new Set(steps.map(s => s.id));
    return {
      transformers, workOrders, steps,
      projects:    Projects.all().filter(p => !restricted || transformers.some(t => t.projectId === p.id)),
      testRecords: TestRecords.all().filter(r => !restricted || stepIds.has(r.stepId)),
      ptws:        PermitsToWork.all().filter(byWO),
      dgas:        DGAReadings.all().filter(r => !restricted || tIds.has(r.transformerId)),
      defects:     DB.all('defects').filter(byWO),
      incidents:   (DB.all('incidents') || []).filter(byWO),
      loto:        (DB.all('lotoRecords') || []).filter(byWO),
    };
  }

  /* ── Main render ──────────────────────────────────────────────────── */
  function render() {
    setBreadcrumb([{ label: 'Reports & Analytics' }]);

    const sc           = scope();
    const projects     = sc.projects;
    const transformers = sc.transformers;
    const workOrders   = sc.workOrders;
    const steps        = sc.steps;
    const testRecords  = sc.testRecords;
    const ptws         = sc.ptws;
    const livePtws     = ptws.filter(p => ['ISSUED','ACTIVE'].includes(p.status));

    // Aggregate stats
    const passRate = steps.length > 0
      ? Math.round((steps.filter(s => s.status === 'PASS' || s.status === 'PASSED').length / steps.length) * 100) : 0;
    const WO_STATUS_KEYS = ['DRAFT','ASSIGNED','IN_PROGRESS','PENDING_APPROVAL','APPROVED','CLOSED'];
    const woByStatus = {};
    WO_STATUS_KEYS.forEach(k => { woByStatus[k] = workOrders.filter(w => w.status === k).length; });
    const woOther = workOrders.filter(w => !WO_STATUS_KEYS.includes(w.status)).length;
    if (woOther) woByStatus.OTHER = woOther;
    const woTypes = {};
    workOrders.forEach(w => { woTypes[w.type] = (woTypes[w.type] || 0) + 1; });

    const testByType = {};
    testRecords.forEach(r => { testByType[r.testType] = (testByType[r.testType] || 0) + 1; });

    const tByStatus = {};
    transformers.forEach(t => { tByStatus[t.status] = (tByStatus[t.status] || 0) + 1; });

    /* Project progress table */
    const projRows = projects.map(p => {
      const pTransformers = transformers.filter(t => t.projectId === p.id);
      const pWOs = workOrders.filter(w => pTransformers.some(t => t.id === w.transformerId));
      const pSteps = steps.filter(s => pWOs.some(w => w.id === s.workOrderId));
      const pPass = pSteps.filter(s => s.status === 'PASS' || s.status === 'PASSED').length;
      const progress = pSteps.length > 0 ? Math.round((pPass / pSteps.length) * 100) : 0;
      return `<tr>
        <td><span class="font-medium">${esc(p.title)}</span><div class="text-muted" style="font-size:.75rem">${esc(p.projectCode)}</div></td>
        <td>${esc(p.clientName)}</td>
        <td>${badge(p.status)}</td>
        <td>${pTransformers.length}</td>
        <td>${pWOs.length}</td>
        <td>
          <div style="display:flex; align-items:center; gap:.5rem">
            <div style="flex:1; background:var(--gray-100); border-radius:99px; height:6px; overflow:hidden">
              <div style="height:100%; background:var(--color-success); border-radius:99px; width:${progress}%"></div>
            </div>
            <span style="font-size:.75rem; font-weight:600; color:${progress===100?'var(--color-success)':'var(--gray-600)'}">${progress}%</span>
          </div>
        </td>
        <td><button class="btn btn-sm btn-outline" data-csp-onclick="ViewReports.downloadProjectReport('${p.id}')">📄 Export</button></td>
      </tr>`;
    }).join('');

    /* Bar chart via inline SVG */
    function barChart(data, colors) {
      const max = Math.max(...Object.values(data), 1);
      const bars = Object.entries(data).map(([label, val], i) => {
        const h = Math.round((val / max) * 80);
        return `<div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1">
          <div style="font-size:.75rem;font-weight:700;color:var(--gray-700)">${val}</div>
          <div style="width:100%;height:${h}px;background:${colors[i%colors.length]};border-radius:4px 4px 0 0;transition:height .3s"></div>
          <div style="font-size:.6875rem;color:var(--gray-500);text-align:center;word-break:break-word">${esc(label.replace(/_/g,' '))}</div>
        </div>`;
      }).join('');
      return `<div style="display:flex;align-items:flex-end;gap:8px;height:110px;padding-bottom:28px">${bars}</div>`;
    }

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Reports & Analytics</h2>
          <p class="page-sub">Platform-wide statistics and downloadable reports</p>
        </div>
        <div class="page-actions" style="gap:.5rem;display:flex;flex-wrap:wrap">
          <button class="btn btn-secondary" data-csp-onclick="ViewReports.exportProjectsCSV()">⬇ Projects CSV</button>
          <button class="btn btn-secondary" data-csp-onclick="ViewReports.exportWorkOrdersCSV()">⬇ WO CSV</button>
          <button class="btn btn-secondary" data-csp-onclick="ViewReports.exportTransformersCSV()">⬇ Transformers CSV</button>
          <button class="btn btn-secondary" data-csp-onclick="ViewReports.exportDefectsCSV()">⬇ Defects CSV</button>
          <button class="btn btn-secondary" data-csp-onclick="ViewReports.exportDGACSV()">⬇ DGA CSV</button>
          <button class="btn btn-outline" data-csp-onclick="ViewReports.downloadSafetyReport()">🦺 Safety Report</button>
          <button class="btn btn-outline" data-csp-onclick="ViewReports.downloadMasterReport()">📊 Master Report</button>
        </div>
      </div>

      <!-- KPI Row -->
      ${(() => {
        const defects   = sc.defects;
        const openDef   = defects.filter(d => d.status === 'OPEN').length;
        const critDef   = defects.filter(d => d.severity === 'CRITICAL').length;
        const activePTW = livePtws.length;
        return `
        <div class="stats-row" style="margin-bottom:1.5rem">
          <div class="stat-card"><div class="stat-value">${projects.length}</div><div class="stat-label">Projects</div></div>
          <div class="stat-card"><div class="stat-value">${transformers.length}</div><div class="stat-label">Transformers</div></div>
          <div class="stat-card"><div class="stat-value">${workOrders.length}</div><div class="stat-label">Work Orders</div></div>
          <div class="stat-card"><div class="stat-value">${testRecords.length}</div><div class="stat-label">Test Records</div></div>
          <div class="stat-card"><div class="stat-value ${passRate>=80?'text-success':passRate>=50?'text-warning':'text-danger'}">${passRate}%</div><div class="stat-label">Step Pass Rate</div></div>
          <div class="stat-card"><div class="stat-value ${openDef>0?'text-danger':''}">${openDef}</div><div class="stat-label">Open Defects</div></div>
          <div class="stat-card"><div class="stat-value ${critDef>0?'text-danger':''}">${critDef}</div><div class="stat-label">Critical Defects</div></div>
          <div class="stat-card"><div class="stat-value" style="color:var(--blue-600)">${activePTW}</div><div class="stat-label">Active PTWs</div></div>
        </div>`;
      })()}

      <!-- Charts Row -->
      <div style="display:grid; grid-template-columns:repeat(auto-fill,minmax(260px,1fr)); gap:1rem; margin-bottom:1.5rem">
        <div class="card">
          <div class="card-title">Work Orders by Status</div>
          ${barChart(woByStatus, ['#94a3b8','#60a5fa','#3b82f6','#f59e0b','#22c55e','#16a34a','#a78bfa'])}
        </div>
        <div class="card">
          <div class="card-title">Work Orders by Type</div>
          ${barChart(woTypes, ['#818cf8','#fb923c','#34d399','#f472b6','#60a5fa'])}
        </div>
        <div class="card">
          <div class="card-title">Transformers by Status</div>
          ${barChart(tByStatus, ['#fbbf24','#60a5fa','#a78bfa','#34d399','#f87171'])}
        </div>
        <div class="card">
          <div class="card-title">Test Records by Type</div>
          ${barChart(testByType, ['#2dd4bf','#f472b6','#fb923c','#818cf8','#34d399','#60a5fa'])}
        </div>
      </div>

      <!-- Project Progress Table -->
      <div class="card" style="padding:0; overflow-x:auto; margin-bottom:1.5rem">
        <div style="padding:.875rem 1.25rem; border-bottom:1px solid var(--gray-200); font-weight:600; font-size:.9375rem">
          Project Progress
        </div>
        <table class="data-table">
          <thead><tr><th>Project</th><th>Client</th><th>Status</th><th>Transformers</th><th>Work Orders</th><th>Step Progress</th><th>Report</th></tr></thead>
          <tbody>${projRows}</tbody>
        </table>
      </div>

      <!-- DGA Summary -->
      ${(() => {
        const dgas = sc.dgas.slice().sort((a,b) => b.sampledAt?.localeCompare(a.sampledAt||'')||0);
        const critical = dgas.filter(r => (r.tdcg||0) > 4630);
        const investigate = dgas.filter(r => (r.tdcg||0) > 1920 && (r.tdcg||0) <= 4630);
        if (dgas.length === 0) return '';
        const rows = dgas.slice(0,10).map(r => {
          const t   = Transformers.find(r.transformerId);
          const sev = r.tdcg > 4630 ? '<span class="badge badge-red">CRITICAL</span>'
                    : r.tdcg > 1920 ? '<span class="badge badge-yellow">INVESTIGATE</span>'
                    : r.tdcg > 720  ? '<span class="badge badge-blue">MONITOR</span>'
                    : '<span class="badge badge-green">NORMAL</span>';
          return `<tr>
            <td class="text-sm">${fmtDate(r.sampledAt)}</td>
            <td class="font-medium">${esc(t?.tagNumber||'—')}</td>
            <td>${r.h2||0}</td><td>${r.ch4||0}</td><td>${r.c2h2||0}</td>
            <td><strong>${r.tdcg||0}</strong></td>
            <td>${sev}</td>
          </tr>`;
        }).join('');
        return `
        <div class="card" style="padding:0;overflow-x:auto;margin-bottom:1.5rem">
          <div style="padding:.875rem 1.25rem;border-bottom:1px solid var(--gray-200);display:flex;align-items:center;justify-content:space-between">
            <span style="font-weight:600;font-size:.9375rem">DGA Summary (latest 10 readings)</span>
            <div style="display:flex;gap:.5rem;align-items:center">
              ${critical.length ? `<span class="badge badge-red">${critical.length} Critical</span>` : ''}
              ${investigate.length ? `<span class="badge badge-yellow">${investigate.length} Investigate</span>` : ''}
              <button class="btn btn-sm btn-outline" data-csp-onclick="ViewReports.exportDGACSV()">⬇ CSV</button>
            </div>
          </div>
          <table class="data-table">
            <thead><tr><th>Date</th><th>Transformer</th><th>H₂</th><th>CH₄</th><th>C₂H₂</th><th>TDCG</th><th>Severity</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
      })()}

      <!-- Defects Summary -->
      ${(() => {
        const defects = sc.defects.slice().sort((a,b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        if (defects.length === 0) return '';
        const bySev  = { CRITICAL: 0, MAJOR: 0, MINOR: 0, OBSERVATION: 0 };
        const byStatus = { OPEN: 0, IN_PROGRESS: 0, RESOLVED: 0, CLOSED: 0 };
        defects.forEach(d => { if (bySev[d.severity]   !== undefined) bySev[d.severity]++;   });
        defects.forEach(d => { if (byStatus[d.status]  !== undefined) byStatus[d.status]++;  });
        const openRows = defects.filter(d => ['OPEN','IN_PROGRESS'].includes(d.status)).slice(0,8).map(d => {
          const wo = WorkOrders.find(d.workOrderId);
          const sev = { CRITICAL:'badge-red', MAJOR:'badge-yellow', MINOR:'badge-cyan', OBSERVATION:'badge-gray' }[d.severity] || 'badge-gray';
          return `<tr>
            <td class="font-mono font-medium text-sm">${esc(d.defectCode)}</td>
            <td>${esc(d.title)}</td>
            <td><span class="badge ${sev}">${esc(d.severity)}</span></td>
            <td>${badge(d.status)}</td>
            <td class="text-sm">${esc(wo?.workOrderCode||'—')}</td>
            <td class="text-sm">${fmtDate(d.foundAt)}</td>
          </tr>`;
        }).join('');
        return `
        <div class="card" style="padding:0;overflow-x:auto;margin-bottom:1.5rem">
          <div style="padding:.875rem 1.25rem;border-bottom:1px solid var(--gray-200);display:flex;align-items:center;justify-content:space-between">
            <span style="font-weight:600;font-size:.9375rem">Open Defects (NCR)</span>
            <div style="display:flex;gap:.35rem;align-items:center;flex-wrap:wrap">
              ${Object.entries(bySev).map(([k,v])=>v>0?`<span class="badge ${{CRITICAL:'badge-red',MAJOR:'badge-yellow',MINOR:'badge-cyan',OBSERVATION:'badge-gray'}[k]}">${k}: ${v}</span>`:'').join('')}
              <button class="btn btn-sm btn-outline" data-csp-onclick="ViewReports.exportDefectsCSV()">⬇ CSV</button>
            </div>
          </div>
          <table class="data-table">
            <thead><tr><th>Code</th><th>Title</th><th>Severity</th><th>Status</th><th>Work Order</th><th>Found</th></tr></thead>
            <tbody>${openRows || '<tr><td colspan="6" class="text-center text-muted" style="padding:1.5rem">No open defects</td></tr>'}</tbody>
          </table>
        </div>`;
      })()}

      <!-- Safety Summary -->
      ${(() => {
        const activePTWs  = livePtws;
        const activeLOTO  = sc.loto.filter(r => !r.removedAt);
        const incidents   = sc.incidents;
        const openInc     = incidents.filter(i => i.status !== 'CLOSED' && i.status !== 'RESOLVED');
        if (!activePTWs.length && !activeLOTO.length && !openInc.length) return '';
        return `
        <div class="card" style="margin-bottom:1.5rem">
          <div style="font-weight:600;font-size:.9375rem;margin-bottom:.75rem">🦺 Safety Snapshot</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:.75rem">
            <div style="background:var(--blue-50,#eff6ff);border:1px solid var(--blue-200,#bfdbfe);border-radius:8px;padding:.75rem;text-align:center">
              <div style="font-size:1.5rem;font-weight:700;color:var(--blue-600)">${activePTWs.length}</div>
              <div style="font-size:.8rem;color:var(--gray-600)">Active PTWs</div>
            </div>
            <div style="background:${activeLOTO.length?'var(--orange-50,#fff7ed)':'var(--gray-50)'};border:1px solid ${activeLOTO.length?'var(--orange-200,#fed7aa)':'var(--gray-200)'};border-radius:8px;padding:.75rem;text-align:center">
              <div style="font-size:1.5rem;font-weight:700;color:${activeLOTO.length?'var(--orange-600)':'var(--gray-400)'}">${activeLOTO.length}</div>
              <div style="font-size:.8rem;color:var(--gray-600)">Active LOTO Tags</div>
            </div>
            <div style="background:${openInc.length?'#fef2f2':'var(--gray-50)'};border:1px solid ${openInc.length?'#fecaca':'var(--gray-200)'};border-radius:8px;padding:.75rem;text-align:center">
              <div style="font-size:1.5rem;font-weight:700;color:${openInc.length?'var(--color-danger)':'var(--gray-400)'}">${openInc.length}</div>
              <div style="font-size:.8rem;color:var(--gray-600)">Open Incidents</div>
            </div>
          </div>
          ${activePTWs.length ? `
          <div style="margin-top:1rem">
            <div style="font-size:.8rem;font-weight:600;color:var(--gray-600);margin-bottom:.4rem">Active Permits</div>
            <div style="display:flex;flex-wrap:wrap;gap:.4rem">
              ${activePTWs.map(p => {
                const wo = WorkOrders.find(p.workOrderId);
                return `<span class="badge badge-blue" style="font-size:.8rem;cursor:pointer" data-csp-onclick="Router.navigate('/ptw/${p.workOrderId}')">${esc(p.permitNumber)} — ${esc(wo?.workOrderCode||'—')}</span>`;
              }).join('')}
            </div>
          </div>` : ''}
        </div>`;
      })()}
    `);
  }

  /* ── Download project report ──────────────────────────────────────── */
  function downloadProjectReport(projectId) {
    const sc  = scope();
    const p   = sc.projects.find(x => x.id === projectId);
    if (!p) return;

    const pTrans = sc.transformers.filter(t => t.projectId === projectId);
    const pWOs   = sc.workOrders.filter(w => pTrans.some(t => t.id === w.transformerId));
    const pSteps = sc.steps.filter(s => pWOs.some(w => w.id === s.workOrderId));
    const pTests = sc.testRecords.filter(r => pSteps.some(s => s.id === r.stepId));

    const html = buildReportHtml({
      title: `Project Report — ${p.title}`,
      sections: [
        { heading: 'Project Details', table: { headers: ['Field','Value'], rows: [
            ['Project Code', p.projectCode], ['Client', p.clientName], ['Substation', p.substationName],
            ['State', p.stateCode], ['Status', p.status], ['Target Date', fmtDate(p.targetDate)],
          ]}},
        { heading: 'Transformers', table: { headers: ['Tag','Serial No.','Rating','Status'], rows: pTrans.map(t => [t.tagNumber, t.serialNumber, `${t.mvaRating} MVA`, t.status]) }},
        { heading: 'Commissioning Steps', table: { headers: ['Work Order','Code','Title','Status','Completed'], rows: pSteps.map(s => {
            const wo = WorkOrders.find(s.workOrderId);
            return [wo?.workOrderCode??'—', s.stepCode, s.title, s.status, s.completedAt?fmtDate(s.completedAt):'—'];
          })}},
        { heading: 'Test Records', table: { headers: ['Step','Test Type','Result','Measured','Limit','Unit'], rows: pTests.map(r => {
            const s = CommissioningSteps.find(r.stepId);
            return [s?.stepCode??'—', r.testType, r.resultStatus, r.measuredValue??'—', r.standardLimit??'—', r.unit??'—'];
          })}},
      ],
    });
    openPrintWindow(html, `project-${p.projectCode}`);
  }

  function downloadMasterReport() {
    const sc = scope();
    const projects = sc.projects;
    const html = buildReportHtml({
      title: 'TransformerFSP — Master Report',
      sections: projects.map(p => {
        const pTrans = sc.transformers.filter(t => t.projectId === p.id);
        const pWOs   = sc.workOrders.filter(w => pTrans.some(t => t.id === w.transformerId));
        const pSteps = sc.steps.filter(s => pWOs.some(w => w.id === s.workOrderId));
        const pass   = pSteps.filter(s => s.status === 'PASS' || s.status === 'PASSED').length;
        return { heading: `${p.title} (${p.projectCode})`, table: { headers: ['Metric','Value'], rows: [
          ['Client', p.clientName], ['Status', p.status], ['Transformers', pTrans.length],
          ['Work Orders', pWOs.length], ['Total Steps', pSteps.length],
          ['Steps Passed', `${pass} (${pSteps.length?Math.round(pass/pSteps.length*100):0}%)`],
        ]}};
      }),
    });
    openPrintWindow(html, 'master-report');
  }

  function buildReportHtml({ title, sections }) {
    const sectionsHtml = sections.map(s => `
      <h2>${esc(s.heading)}</h2>
      <table>
        <thead><tr>${s.table.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${s.table.rows.map(row => `<tr>${row.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>`).join('');

    return `<!DOCTYPE html><html><head>
      <title>${esc(title)}</title>
      <style>
        body{font-family:Arial,sans-serif;font-size:12px;padding:20mm;color:#111}
        h1{color:#1e3a8a;font-size:18px;border-bottom:2px solid #1e3a8a;padding-bottom:6px;margin-bottom:16px}
        h2{color:#1e3a8a;font-size:13px;margin-top:20px;border-bottom:1px solid #ddd;padding-bottom:3px}
        table{width:100%;border-collapse:collapse;margin-top:8px;margin-bottom:4px}
        th{background:#eff6ff;text-align:left;padding:5px 8px;font-size:11px}
        td{padding:4px 8px;border-bottom:1px solid #f0f0f0;font-size:11px}
        footer{margin-top:30px;font-size:10px;color:#888;text-align:center;border-top:1px solid #ddd;padding-top:8px}
      </style>
    </head><body>
      <h1>${esc(title)}</h1>
      ${sectionsHtml}
      <footer>Generated ${new Date().toLocaleString('en-IN')} · TransformerFSP · Confidential</footer>
    </body></html>`;
  }

  function openPrintWindow(html, filename) {
    const w = window.open('', '_blank');
    // A blocked pop-up returned null and the next line threw, so the button
    // appeared to do nothing at all. Tell the user what happened.
    if (!w) { toast('Pop-up blocked — please allow pop-ups for this site and try again', 'warning'); return; }
    w.document.write(html);
    w.document.close();
    setTimeout(() => w.print(), 600);
  }

  /* ── CSV Exports ─────────────────────────────────────────────────── */
  function exportProjectsCSV() {
    const rows = scope().projects;
    const headers = ['id','projectCode','title','clientName','substationName','stateCode','status','contractedDate','targetDate','completionDate'];
    ExportUtils.csv(rows, headers, 'projects.csv');
    toast('Projects CSV downloaded.', 'success');
  }

  function exportWorkOrdersCSV() {
    const sc = scope();
    const wos = sc.workOrders;
    const transformers = sc.transformers;
    const rows = wos.map(w => {
      const t = transformers.find(tr => tr.id === w.transformerId);
      return {
        id: w.id, workOrderCode: w.workOrderCode, type: w.type, status: w.status,
        transformerTag: t ? t.tagNumber : '', priority: w.priority,
        assignedTo: w.assignedToId, createdAt: w.createdAt, dueDate: w.dueDate, closedAt: w.completedDate,
      };
    });
    ExportUtils.csv(rows, ['id','workOrderCode','type','status','transformerTag','priority','assignedTo','createdAt','dueDate','closedAt'], 'workorders.csv');
    toast('Work Orders CSV downloaded.', 'success');
  }

  function exportTransformersCSV() {
    const rows = scope().transformers.map(t => ({
      ...t,
      manufacturer: t.manufacturer || t.make || '',
      manufactureYear: t.manufactureYear || t.yearOfMfr || '',
    }));
    const headers = ['id','tagNumber','serialNumber','manufacturer','mvaRating','kvPrimary','kvSecondary','status','projectId','location','manufactureYear'];
    ExportUtils.csv(rows, headers, 'transformers.csv');
    toast('Transformers CSV downloaded.', 'success');
  }

  function exportDefectsCSV() {
    const rows = scope().defects.map(d => ({
      defectCode: d.defectCode, title: d.title, severity: d.severity, status: d.status,
      category: d.category||'', defectSource: d.defectSource||'', location: d.location||'',
      rootCause: d.rootCause||'', correctiveAction: d.correctiveAction||'',
      foundAt: d.foundAt, resolvedAt: d.resolvedAt||'',
      costEstimate: d.costEstimate||'',
    }));
    ExportUtils.csv(rows, ['defectCode','title','severity','status','category','defectSource','location','rootCause','correctiveAction','foundAt','resolvedAt','costEstimate'], 'defects.csv');
    toast('Defects CSV downloaded.', 'success');
  }

  function exportDGACSV() {
    const rows = scope().dgas.map(r => {
      const t = Transformers.find(r.transformerId);
      return {
        transformer: t?.tagNumber||'', sampledAt: r.sampledAt, sampleMethod: r.sampleMethod||'',
        h2: r.h2, ch4: r.ch4, c2h6: r.c2h6||0, c2h4: r.c2h4||0, c2h2: r.c2h2||0,
        co: r.co, co2: r.co2||0, tdcg: r.tdcg,
        oilTempC: r.oilTempC||'', ambientTempC: r.ambientTempC||'',
        lab: r.lab||'', labReportNo: r.labReportNo||'', sampledByName: r.sampledByName||'',
      };
    });
    ExportUtils.csv(rows, ['transformer','sampledAt','sampleMethod','h2','ch4','c2h6','c2h4','c2h2','co','co2','tdcg','oilTempC','ambientTempC','lab','labReportNo','sampledByName'], 'dga-readings.csv');
    toast('DGA CSV downloaded.', 'success');
  }

  /* ── Safety Report ──────────────────────────────────────────────── */
  function downloadSafetyReport() {
    const sc       = scope();
    const ptws     = sc.ptws;
    const loto     = sc.loto;
    const incidents= sc.incidents;

    const html = buildReportHtml({
      title: 'TransformerFSP — Safety Report',
      sections: [
        { heading: 'Permits to Work', table: { headers: ['Permit No.','WO','Status','Risk','Issued To','Valid From','Valid To'],
          rows: ptws.map(p => {
            const wo = WorkOrders.find(p.workOrderId);
            const it = Users.find(p.issuedToId);
            return [p.permitNumber, wo?.workOrderCode||'—', p.status, p.riskLevel||'—', it?.fullName||'—', fmtDate(p.validFrom), fmtDate(p.validTo)];
          })}},
        { heading: 'LOTO Records', table: { headers: ['Equipment Tag','Type','Permit No.','Tagged By','Tagged At','Status'],
          rows: loto.map(r => {
            const pt = PermitsToWork.find(r.permitId);
            const tg = Users.find(r.taggedById);
            return [r.equipmentTag, r.lockoutType, pt?.permitNumber||'—', tg?.fullName||'—', fmtDate(r.taggedAt), r.removedAt ? 'Removed' : 'Active'];
          })}},
        { heading: 'Incidents', table: { headers: ['Number','Title','Severity','Status','Date'],
          rows: incidents.map(i => [i.incidentNo||i.id.slice(0,8), i.title||'—', i.severity||'—', i.status||'—', fmtDate(i.reportedAt||i.createdAt)]) }},
      ],
    });
    openPrintWindow(html, 'safety-report');
  }

  return { render, downloadProjectReport, downloadMasterReport, downloadSafetyReport, exportProjectsCSV, exportWorkOrdersCSV, exportTransformersCSV, exportDefectsCSV, exportDGACSV };
})();
