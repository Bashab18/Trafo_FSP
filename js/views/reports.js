/**
 * reports.js — Project analytics, commissioning progress, and downloadable reports
 */

const ViewReports = (() => {

  /* ── Main render ──────────────────────────────────────────────────── */
  function render() {
    setBreadcrumb([{ label: 'Reports & Analytics' }]);

    const projects     = Projects.all();
    const transformers = Transformers.all();
    const workOrders   = WorkOrders.all();
    const steps        = CommissioningSteps.all();
    const testRecords  = TestRecords.all();
    const ptws         = PermitsToWork.all();

    // Aggregate stats
    const passRate = steps.length > 0
      ? Math.round((steps.filter(s => s.status === 'PASS' || s.status === 'PASSED').length / steps.length) * 100) : 0;
    const woByStatus = {
      DRAFT:       workOrders.filter(w => w.status === 'DRAFT').length,
      IN_PROGRESS: workOrders.filter(w => w.status === 'IN_PROGRESS').length,
      COMPLETED:   workOrders.filter(w => w.status === 'COMPLETED' || w.status === 'APPROVED').length,
    };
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
        <td><span class="font-medium">${p.title}</span><div class="text-muted" style="font-size:.75rem">${p.projectCode}</div></td>
        <td>${p.clientName}</td>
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
        <td><button class="btn btn-sm btn-outline" onclick="ViewReports.downloadProjectReport('${p.id}')">📄 Export</button></td>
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
          <div style="font-size:.6875rem;color:var(--gray-500);text-align:center;word-break:break-word">${label.replace(/_/g,' ')}</div>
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
          <button class="btn btn-secondary" onclick="ViewReports.exportProjectsCSV()">⬇ Projects CSV</button>
          <button class="btn btn-secondary" onclick="ViewReports.exportWorkOrdersCSV()">⬇ Work Orders CSV</button>
          <button class="btn btn-secondary" onclick="ViewReports.exportTransformersCSV()">⬇ Transformers CSV</button>
          <button class="btn btn-outline" onclick="ViewReports.downloadMasterReport()">📊 Master Report</button>
        </div>
      </div>

      <!-- KPI Row -->
      <div class="stats-row" style="margin-bottom:1.5rem">
        <div class="stat-card"><div class="stat-value">${projects.length}</div><div class="stat-label">Projects</div></div>
        <div class="stat-card"><div class="stat-value">${transformers.length}</div><div class="stat-label">Transformers</div></div>
        <div class="stat-card"><div class="stat-value">${workOrders.length}</div><div class="stat-label">Work Orders</div></div>
        <div class="stat-card"><div class="stat-value">${testRecords.length}</div><div class="stat-label">Test Records</div></div>
        <div class="stat-card"><div class="stat-value ${passRate>=80?'text-success':passRate>=50?'text-warning':'text-danger'}">${passRate}%</div><div class="stat-label">Step Pass Rate</div></div>
      </div>

      <!-- Charts Row -->
      <div style="display:grid; grid-template-columns:repeat(auto-fill,minmax(260px,1fr)); gap:1rem; margin-bottom:1.5rem">
        <div class="card">
          <div class="card-title">Work Orders by Status</div>
          ${barChart(woByStatus, ['#94a3b8','#3b82f6','#22c55e'])}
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
      <div class="card" style="padding:0; overflow:hidden">
        <div style="padding:.875rem 1.25rem; border-bottom:1px solid var(--gray-200); font-weight:600; font-size:.9375rem">
          Project Progress
        </div>
        <table class="data-table">
          <thead><tr><th>Project</th><th>Client</th><th>Status</th><th>Transformers</th><th>Work Orders</th><th>Step Progress</th><th>Report</th></tr></thead>
          <tbody>${projRows}</tbody>
        </table>
      </div>
    `);
  }

  /* ── Download project report ──────────────────────────────────────── */
  function downloadProjectReport(projectId) {
    const p   = Projects.find(projectId);
    if (!p) return;

    const pTrans = Transformers.all().filter(t => t.projectId === projectId);
    const pWOs   = WorkOrders.all().filter(w => pTrans.some(t => t.id === w.transformerId));
    const pSteps = CommissioningSteps.all().filter(s => pWOs.some(w => w.id === s.workOrderId));
    const pTests = TestRecords.all().filter(r => pSteps.some(s => s.id === r.stepId));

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
    const projects = Projects.all();
    const html = buildReportHtml({
      title: 'TransformerFSP — Master Report',
      sections: projects.map(p => {
        const pTrans = Transformers.all().filter(t => t.projectId === p.id);
        const pWOs   = WorkOrders.all().filter(w => pTrans.some(t => t.id === w.transformerId));
        const pSteps = CommissioningSteps.all().filter(s => pWOs.some(w => w.id === s.workOrderId));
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
      <h2>${s.heading}</h2>
      <table>
        <thead><tr>${s.table.headers.map(h => `<th>${h}</th>`).join('')}</tr></thead>
        <tbody>${s.table.rows.map(row => `<tr>${row.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>`).join('');

    return `<!DOCTYPE html><html><head>
      <title>${title}</title>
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
      <h1>${title}</h1>
      ${sectionsHtml}
      <footer>Generated ${new Date().toLocaleString('en-IN')} · TransformerFSP · Confidential</footer>
    </body></html>`;
  }

  function openPrintWindow(html, filename) {
    const w = window.open('', '_blank');
    w.document.write(html);
    w.document.close();
    setTimeout(() => w.print(), 600);
  }

  /* ── CSV Exports ─────────────────────────────────────────────────── */
  function exportProjectsCSV() {
    const rows = Projects.all();
    const headers = ['id','projectCode','title','clientName','substationName','stateCode','status','startDate','targetDate','completionDate'];
    ExportUtils.csv(rows, headers, 'projects.csv');
    Toast.show('Projects CSV downloaded.', 'success');
  }

  function exportWorkOrdersCSV() {
    const wos = WorkOrders.all();
    const transformers = Transformers.all();
    const rows = wos.map(w => {
      const t = transformers.find(tr => tr.id === w.transformerId);
      return {
        id: w.id, workOrderCode: w.workOrderCode, type: w.type, status: w.status,
        transformerTag: t ? t.tagNumber : '', priority: w.priority,
        assignedTo: w.assignedTo, createdAt: w.createdAt, dueDate: w.dueDate, closedAt: w.closedAt,
      };
    });
    ExportUtils.csv(rows, ['id','workOrderCode','type','status','transformerTag','priority','assignedTo','createdAt','dueDate','closedAt'], 'workorders.csv');
    Toast.show('Work Orders CSV downloaded.', 'success');
  }

  function exportTransformersCSV() {
    const rows = Transformers.all();
    const headers = ['id','tagNumber','serialNumber','manufacturer','model','mvaRating','voltage','status','projectId','location','manufactureYear'];
    ExportUtils.csv(rows, headers, 'transformers.csv');
    Toast.show('Transformers CSV downloaded.', 'success');
  }

  return { render, downloadProjectReport, downloadMasterReport, exportProjectsCSV, exportWorkOrdersCSV, exportTransformersCSV };
})();
