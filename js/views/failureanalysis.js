/**
 * views/failureanalysis.js — Failure Mode & Root Cause Analysis
 *
 * RCA reports for transformer failures and near-misses.
 * Table: failureReports
 * Codes: FRA-001, FRA-002 …
 */

const ViewFailureAnalysis = (() => {

  /* ── Constants ─────────────────────────────────────────────────────── */
  const FAILURE_MODES = [
    'INSULATION_FAILURE', 'WINDING_FAULT', 'BUSHING_FAILURE',
    'OIL_CONTAMINATION', 'COOLING_FAILURE', 'OLTC_FAILURE',
    'EXTERNAL_FAULT', 'OVERLOAD', 'LIGHTNING', 'UNKNOWN',
  ];

  const SEVERITIES = ['CRITICAL', 'MAJOR', 'MINOR'];
  const STATUSES   = ['OPEN', 'UNDER_INVESTIGATION', 'CLOSED'];

  /* ── Badge helpers ──────────────────────────────────────────────────── */
  function severityBadge(sev) {
    const map = {
      CRITICAL: '<span class="badge badge-danger">CRITICAL</span>',
      MAJOR:    '<span class="badge badge-warning">MAJOR</span>',
      MINOR:    '<span class="badge badge-info">MINOR</span>',
    };
    return map[sev] || `<span class="badge badge-outline">${sev}</span>`;
  }

  function statusBadge(st) {
    const map = {
      OPEN:                '<span class="badge badge-danger">OPEN</span>',
      UNDER_INVESTIGATION: '<span class="badge badge-warning">INVESTIGATING</span>',
      CLOSED:              '<span class="badge badge-success">CLOSED</span>',
    };
    return map[st] || `<span class="badge badge-outline">${st}</span>`;
  }

  function modeLabel(m) {
    return m.replace(/_/g, ' ');
  }

  /* ── Date helpers ───────────────────────────────────────────────────── */
  function fmtD(dateStr) {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  function todayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /* ── Data helpers ───────────────────────────────────────────────────── */
  function allReports() {
    return DB.all('failureReports').sort((a, b) =>
      (b.reportedDate || '').localeCompare(a.reportedDate || ''));
  }

  function reportsByTransformer(tid) {
    return allReports().filter(r => r.transformerId === tid);
  }

  function nextCode() {
    const nums = DB.all('failureReports')
      .map(r => parseInt((r.reportCode || '').replace('FRA-', ''), 10))
      .filter(n => !isNaN(n));
    return 'FRA-' + String(nums.length > 0 ? Math.max(...nums) + 1 : 1).padStart(3, '0');
  }

  /* ── KPI cards ──────────────────────────────────────────────────────── */
  function renderKPIs(reports) {
    const yearStart = new Date().getFullYear() + '-01-01';
    const total   = reports.length;
    const open    = reports.filter(r => r.status === 'OPEN').length;
    const invest  = reports.filter(r => r.status === 'UNDER_INVESTIGATION').length;
    const closed  = reports.filter(r => r.status === 'CLOSED' && (r.reportedDate || '') >= yearStart).length;
    const kpis = [
      { label: 'Total Reports',        value: total,  color: 'var(--color-primary)' },
      { label: 'Open',                 value: open,   color: 'var(--color-danger)'  },
      { label: 'Under Investigation',  value: invest, color: 'var(--color-warning)' },
      { label: 'Closed This Year',     value: closed, color: 'var(--color-success)' },
    ];
    return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:1rem;margin-bottom:1.25rem">
      ${kpis.map(k => `
        <div class="card" style="padding:1rem;text-align:center">
          <div style="font-size:1.9rem;font-weight:700;color:${k.color}">${k.value}</div>
          <div style="font-size:.78rem;color:var(--color-text-muted);margin-top:.2rem">${k.label}</div>
        </div>`).join('')}
    </div>`;
  }

  /* ── Pareto SVG bar chart ────────────────────────────────────────────── */
  function buildParetoChart(reports) {
    const counts = {};
    FAILURE_MODES.forEach(m => (counts[m] = 0));
    reports.forEach(r => { if (counts[r.failureMode] !== undefined) counts[r.failureMode]++; });

    const top5 = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .filter(([, v]) => v > 0);

    if (top5.length === 0) {
      return `<div style="font-size:.82rem;color:var(--color-text-muted);padding:.75rem 0">No data for Pareto chart yet.</div>`;
    }

    const W = 420, H = 180, padL = 32, padB = 56, padR = 12, padT = 12;
    const chartW = W - padL - padR;
    const chartH = H - padT - padB;
    const maxVal = top5[0][1];
    const barW   = Math.floor(chartW / top5.length) - 8;
    const colors = ['#3b82f6','#f59e0b','#ef4444','#10b981','#8b5cf6'];

    const bars = top5.map(([mode, count], i) => {
      const x  = padL + i * (chartW / top5.length) + 4;
      const bh = maxVal > 0 ? (count / maxVal) * chartH : 0;
      const y  = padT + chartH - bh;
      const label = mode.split('_').map(w => w[0] + w.slice(1).toLowerCase()).join(' ');
      const shortLabel = label.split(' ').map(w => w.slice(0, 4)).join(' ');
      return `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${bh.toFixed(1)}"
              fill="${colors[i]}" rx="3" opacity="0.85">
          <title>${label}: ${count}</title>
        </rect>
        <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}"
              text-anchor="middle" font-size="10" fill="${colors[i]}" font-weight="600">${count}</text>
        <text x="${(x + barW / 2).toFixed(1)}" y="${(H - padB + 14).toFixed(1)}"
              text-anchor="middle" font-size="9" fill="var(--color-text-muted)">${shortLabel}</text>`;
    }).join('');

    // Y-axis ticks
    const ticks = [0, Math.ceil(maxVal / 2), maxVal].map(v => {
      const ty = padT + chartH - (v / maxVal) * chartH;
      return `<text x="${padL - 4}" y="${ty.toFixed(1)}" text-anchor="end" font-size="9"
                fill="var(--color-text-muted)" dominant-baseline="middle">${v}</text>
              <line x1="${padL}" y1="${ty.toFixed(1)}" x2="${W - padR}" y2="${ty.toFixed(1)}"
                    stroke="var(--color-border)" stroke-width="0.5"/>`;
    }).join('');

    return `
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block;overflow:visible;max-width:100%">
        ${ticks}
        ${bars}
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + chartH}"
              stroke="var(--color-border)" stroke-width="1"/>
        <line x1="${padL}" y1="${padT + chartH}" x2="${W - padR}" y2="${padT + chartH}"
              stroke="var(--color-border)" stroke-width="1"/>
        <text x="${W / 2}" y="${H - 2}" text-anchor="middle" font-size="9"
              fill="var(--color-text-muted)">Top 5 Failure Modes by Frequency</text>
      </svg>`;
  }

  /* ── Fault tree SVG (3-level: Mode → Root Cause → Contributing Factors) */
  function buildFaultTree(report) {
    const factors = Array.isArray(report.contributingFactors)
      ? report.contributingFactors.filter(Boolean)
      : (report.contributingFactors || '').split(',').map(s => s.trim()).filter(Boolean);

    const nodeW = 140, nodeH = 36, gap = 18;
    const totalLeaves = Math.max(factors.length, 1);
    const leafColW = nodeW + gap;
    const svgW = Math.max(460, totalLeaves * leafColW + 60);
    const svgH = 220;

    // Level 0 — Failure mode (top centre)
    const l0x = svgW / 2 - nodeW / 2;
    const l0y = 10;

    // Level 1 — Root cause (centre)
    const l1x = svgW / 2 - nodeW / 2;
    const l1y = 90;

    // Level 2 — Contributing factors (spread)
    const leafStartX = (svgW - totalLeaves * leafColW + gap) / 2;
    const l2y = 170;

    function nodeRect(x, y, label, color, textColor) {
      const words = label.split(' ');
      // wrap into two lines of ≤18 chars
      let line1 = '', line2 = '';
      words.forEach(w => {
        if ((line1 + ' ' + w).trim().length <= 18 || !line1) line1 = (line1 + ' ' + w).trim();
        else line2 = (line2 + ' ' + w).trim();
      });
      const dy1 = line2 ? '-6' : '4';
      return `
        <rect x="${x}" y="${y}" width="${nodeW}" height="${nodeH}" rx="6"
              fill="${color}" stroke="${textColor}" stroke-width="1" opacity="0.92"/>
        <text x="${x + nodeW / 2}" y="${y + nodeH / 2}" text-anchor="middle"
              dominant-baseline="middle" font-size="9" fill="${textColor}" font-weight="600">
          <tspan x="${x + nodeW / 2}" dy="${dy1}">${line1}</tspan>
          ${line2 ? `<tspan x="${x + nodeW / 2}" dy="11">${line2}</tspan>` : ''}
        </text>`;
    }

    function connector(x1, y1, x2, y2) {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      return `<path d="M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}"
                    fill="none" stroke="var(--color-border)" stroke-width="1.5"/>`;
    }

    const modeColor      = '#dbeafe';
    const rootColor      = '#fef3c7';
    const factorColor    = '#dcfce7';
    const modeText       = '#1d4ed8';
    const rootText       = '#92400e';
    const factorText     = '#166534';

    const modeLabel = modeLabel_(report.failureMode);
    const rcLabel   = (report.rootCause || 'Root Cause TBD').slice(0, 36);

    let leafNodes = '';
    let leafConnectors = '';
    if (factors.length === 0) {
      const lx = svgW / 2 - nodeW / 2;
      leafNodes      += nodeRect(lx, l2y, 'No factors listed', '#f3f4f6', '#6b7280');
      leafConnectors += connector(l1x + nodeW / 2, l1y + nodeH, lx + nodeW / 2, l2y);
    } else {
      factors.forEach((f, i) => {
        const lx = leafStartX + i * leafColW;
        leafNodes      += nodeRect(lx, l2y, f.slice(0, 28), factorColor, factorText);
        leafConnectors += connector(l1x + nodeW / 2, l1y + nodeH, lx + nodeW / 2, l2y);
      });
    }

    return `
      <svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}"
           style="display:block;max-width:100%;overflow:visible">
        <!-- Level labels -->
        <text x="4" y="32" font-size="8" fill="var(--color-text-muted)">FAILURE MODE</text>
        <text x="4" y="112" font-size="8" fill="var(--color-text-muted)">ROOT CAUSE</text>
        <text x="4" y="192" font-size="8" fill="var(--color-text-muted)">FACTORS</text>

        ${connector(l0x + nodeW / 2, l0y + nodeH, l1x + nodeW / 2, l1y)}
        ${leafConnectors}

        ${nodeRect(l0x, l0y, modeLabel, modeColor, modeText)}
        ${nodeRect(l1x, l1y, rcLabel,   rootColor,  rootText)}
        ${leafNodes}
      </svg>`;
  }

  function modeLabel_(m) {
    return (m || 'UNKNOWN').split('_').map(w => w[0] + w.slice(1).toLowerCase()).join(' ');
  }

  /* ── Render entry point ──────────────────────────────────────────────── */
  function render(transformerId) {
    if (transformerId) {
      renderForTransformer(transformerId);
    } else {
      renderPicker();
    }
  }

  /* ── Picker: fleet table with failure counts ─────────────────────────── */
  function renderPicker() {
    setBreadcrumb([{ label: 'Failure Analysis' }]);
    const transformers = Transformers.all();
    const reports      = allReports();

    const worstSev = tid => {
      const rs = reports.filter(r => r.transformerId === tid);
      if (rs.some(r => r.severity === 'CRITICAL')) return 'CRITICAL';
      if (rs.some(r => r.severity === 'MAJOR'))    return 'MAJOR';
      if (rs.some(r => r.severity === 'MINOR'))    return 'MINOR';
      return null;
    };
    const lastDate = tid => {
      const rs = reports.filter(r => r.transformerId === tid);
      if (!rs.length) return null;
      return rs[0].reportedDate;
    };

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Failure Mode &amp; Root Cause Analysis</div>
          <div class="page-sub">RCA reports for transformer failures and near-misses</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" data-csp-onclick="ViewFailureAnalysis.openAddModal()">+ New RCA Report</button>
        </div>
      </div>

      ${renderKPIs(reports)}

      <!-- Pareto + fleet table side-by-side where space allows -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:1.25rem;margin-bottom:1.25rem;align-items:start">
        <div class="card" style="padding:1rem">
          <div style="font-size:.82rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;
                      letter-spacing:.05em;margin-bottom:.75rem">Pareto — Top Failure Modes</div>
          ${buildParetoChart(reports)}
        </div>
        <div class="card" style="padding:1rem">
          <div style="font-size:.82rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;
                      letter-spacing:.05em;margin-bottom:.75rem">Failure Mode Distribution</div>
          ${buildModeTable(reports)}
        </div>
      </div>

      <div class="card" style="padding:0;overflow-x:auto">
        <div style="padding:.85rem 1rem;border-bottom:1px solid var(--color-border)">
          <h3 style="font-size:.9rem;margin:0">Fleet Overview</h3>
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th>Tag Number</th><th>Serial No.</th><th>MVA</th>
              <th>Reports</th><th>Last Event</th><th>Worst Severity</th><th></th>
            </tr>
          </thead>
          <tbody>
            ${transformers.length === 0
              ? `<tr><td colspan="7"><div class="empty-state"><p>No transformers found</p></div></td></tr>`
              : transformers.map(t => {
                  const cnt  = reports.filter(r => r.transformerId === t.id).length;
                  const sev  = worstSev(t.id);
                  const last = lastDate(t.id);
                  return `<tr>
                    <td class="font-medium" style="cursor:pointer;color:var(--color-primary)"
                        data-csp-onclick="ViewFailureAnalysis.render('${t.id}')">${t.tagNumber}</td>
                    <td style="font-size:.82rem;font-family:monospace">${t.serialNumber}</td>
                    <td>${t.mvaRating} MVA</td>
                    <td><span style="font-weight:700">${cnt}</span></td>
                    <td style="font-size:.85rem">${last ? fmtD(last) : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                    <td>${sev ? severityBadge(sev) : '<span style="color:var(--color-text-muted)">—</span>'}</td>
                    <td>
                      <button class="btn btn-sm btn-outline" data-csp-onclick="ViewFailureAnalysis.render('${t.id}')">View</button>
                    </td>
                  </tr>`;
                }).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  function buildModeTable(reports) {
    const counts = {};
    FAILURE_MODES.forEach(m => (counts[m] = 0));
    reports.forEach(r => { if (counts[r.failureMode] !== undefined) counts[r.failureMode]++; });
    const total = reports.length || 1;
    return `<table style="width:100%;font-size:.82rem;border-collapse:collapse">
      ${FAILURE_MODES.filter(m => counts[m] > 0).map(m => {
        const pct = ((counts[m] / total) * 100).toFixed(0);
        return `<tr>
          <td style="padding:.2rem .3rem;white-space:nowrap">${modeLabel_(m)}</td>
          <td style="padding:.2rem .3rem;width:100%">
            <div style="background:var(--color-border);border-radius:3px;height:8px;overflow:hidden">
              <div style="width:${pct}%;height:100%;background:var(--color-primary);border-radius:3px"></div>
            </div>
          </td>
          <td style="padding:.2rem .3rem;text-align:right;font-weight:600">${counts[m]}</td>
        </tr>`;
      }).join('') || `<tr><td colspan="3" style="color:var(--color-text-muted);padding:.5rem">No data</td></tr>`}
    </table>`;
  }

  /* ── Per-transformer view ────────────────────────────────────────────── */
  function renderForTransformer(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const reports  = reportsByTransformer(transformerId);
    const isAdmin  = Auth.can(['ADMIN']);

    // Active filters
    const fSev  = window._fraFilters?.sev  || '';
    const fSt   = window._fraFilters?.st   || '';
    const fMode = window._fraFilters?.mode || '';

    let filtered = reports;
    if (fSev)  filtered = filtered.filter(r => r.severity    === fSev);
    if (fSt)   filtered = filtered.filter(r => r.status      === fSt);
    if (fMode) filtered = filtered.filter(r => r.failureMode === fMode);

    setBreadcrumb([
      { label: 'Failure Analysis', href: '/failureanalysis' },
      { label: t.tagNumber },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Failure Analysis — ${t.tagNumber}</div>
          <div class="page-sub">${t.serialNumber} · ${t.mvaRating} MVA · ${reports.length} report(s)</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-outline" data-csp-onclick="ViewFailureAnalysis.render()">All Transformers</button>
          <button class="btn btn-primary" data-csp-onclick="ViewFailureAnalysis.openAddModal('${t.id}')">+ New RCA Report</button>
        </div>
      </div>

      ${renderKPIs(reports)}

      <!-- Filters -->
      <div class="filter-bar" style="margin-bottom:1rem;display:flex;gap:.6rem;flex-wrap:wrap">
        <select data-csp-onchange="ViewFailureAnalysis._setFilter('sev',this.value,'${t.id}')">
          <option value="">All Severities</option>
          ${SEVERITIES.map(s => `<option value="${s}" ${fSev===s?'selected':''}>${s}</option>`).join('')}
        </select>
        <select data-csp-onchange="ViewFailureAnalysis._setFilter('st',this.value,'${t.id}')">
          <option value="">All Statuses</option>
          ${STATUSES.map(s => `<option value="${s}" ${fSt===s?'selected':''}>${s.replace(/_/g,' ')}</option>`).join('')}
        </select>
        <select data-csp-onchange="ViewFailureAnalysis._setFilter('mode',this.value,'${t.id}')">
          <option value="">All Modes</option>
          ${FAILURE_MODES.map(m => `<option value="${m}" ${fMode===m?'selected':''}>${modeLabel_(m)}</option>`).join('')}
        </select>
      </div>

      <!-- Reports list -->
      <div class="card" style="padding:0;overflow-x:auto;margin-bottom:1.25rem">
        <div style="padding:.85rem 1rem;border-bottom:1px solid var(--color-border);display:flex;justify-content:space-between;align-items:center">
          <h3 style="font-size:.9rem;margin:0">RCA Reports (${filtered.length})</h3>
        </div>
        ${filtered.length === 0
          ? `<div class="empty-state" style="padding:2rem"><p>No failure reports match the current filters.</p></div>`
          : `<table class="data-table">
              <thead>
                <tr>
                  <th>Code</th><th>Failure Date</th><th>Mode</th><th>Severity</th>
                  <th>Status</th><th>Reported By</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map(r => {
                  const reporter = Users.all().find(u => u.id === r.reportedById);
                  return `<tr>
                    <td class="font-medium" style="font-family:monospace;font-size:.82rem">${r.reportCode}</td>
                    <td style="font-size:.85rem">${fmtD(r.failureDate)}</td>
                    <td style="font-size:.82rem">${modeLabel_(r.failureMode)}</td>
                    <td>${severityBadge(r.severity)}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td style="font-size:.82rem">${reporter ? reporter.fullName : '—'}</td>
                    <td>
                      <div style="display:flex;gap:.3rem;flex-wrap:wrap">
                        <button class="btn btn-sm btn-outline"
                          data-csp-onclick="ViewFailureAnalysis.viewReport('${r.id}')">View</button>
                        ${r.status !== 'CLOSED' || isAdmin ? `
                        <button class="btn btn-sm btn-secondary"
                          data-csp-onclick="ViewFailureAnalysis.openEditModal('${r.id}','${t.id}')">Edit</button>` : ''}
                        ${r.status !== 'CLOSED' ? `
                        <button class="btn btn-sm btn-secondary"
                          data-csp-onclick="ViewFailureAnalysis.updateStatus('${r.id}','${t.id}')">Advance</button>` : ''}
                        <button class="btn btn-sm btn-outline"
                          data-csp-onclick="ViewFailureAnalysis.printReport('${r.id}')">Print</button>
                        ${isAdmin ? `<button class="btn btn-sm btn-danger"
                          data-csp-onclick="ViewFailureAnalysis.deleteReport('${r.id}','${t.id}')">Del</button>` : ''}
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>`}
      </div>

      <!-- Pareto for this transformer -->
      ${reports.length >= 2 ? `
      <div class="card" style="padding:1rem">
        <div style="font-size:.82rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;
                    letter-spacing:.05em;margin-bottom:.75rem">Failure Mode Pareto — ${t.tagNumber}</div>
        ${buildParetoChart(reports)}
      </div>` : ''}
    `);
  }

  /* ── View single report modal ────────────────────────────────────────── */
  function viewReport(reportId) {
    const r = allReports().find(x => x.id === reportId);
    if (!r) { toast('Report not found', 'danger'); return; }
    const t        = Transformers.find(r.transformerId);
    const reporter = Users.all().find(u => u.id === r.reportedById);
    const closer   = Users.all().find(u => u.id === r.closedById);

    Modal.open(`${r.reportCode} — ${modeLabel_(r.failureMode)}`, `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.75rem;margin-bottom:1rem">
        <div><div style="font-size:.72rem;color:var(--color-text-muted);text-transform:uppercase">Transformer</div>
          <div style="font-weight:600">${t ? t.tagNumber : '—'}</div></div>
        <div><div style="font-size:.72rem;color:var(--color-text-muted);text-transform:uppercase">Failure Date</div>
          <div style="font-weight:600">${fmtD(r.failureDate)}</div></div>
        <div><div style="font-size:.72rem;color:var(--color-text-muted);text-transform:uppercase">Severity</div>
          <div>${severityBadge(r.severity)}</div></div>
        <div><div style="font-size:.72rem;color:var(--color-text-muted);text-transform:uppercase">Status</div>
          <div>${statusBadge(r.status)}</div></div>
        <div><div style="font-size:.72rem;color:var(--color-text-muted);text-transform:uppercase">Reported By</div>
          <div style="font-size:.85rem">${reporter ? reporter.fullName : '—'} on ${fmtD(r.reportedDate)}</div></div>
        ${r.closedById ? `<div><div style="font-size:.72rem;color:var(--color-text-muted);text-transform:uppercase">Closed By</div>
          <div style="font-size:.85rem">${closer ? closer.fullName : '—'} on ${fmtD(r.closedDate)}</div></div>` : ''}
      </div>

      ${r.description ? `<div style="margin-bottom:.75rem">
        <div style="font-size:.75rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;margin-bottom:.3rem">Description</div>
        <div style="font-size:.88rem;line-height:1.5;background:var(--color-bg-alt);border-radius:6px;padding:.6rem .8rem">${r.description}</div>
      </div>` : ''}

      ${r.immediateAction ? `<div style="margin-bottom:.75rem">
        <div style="font-size:.75rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;margin-bottom:.3rem">Immediate Action Taken</div>
        <div style="font-size:.88rem;line-height:1.5;background:var(--color-bg-alt);border-radius:6px;padding:.6rem .8rem">${r.immediateAction}</div>
      </div>` : ''}

      <div style="margin-bottom:.75rem">
        <div style="font-size:.75rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;margin-bottom:.5rem">Fault Tree</div>
        <div style="overflow-x:auto;background:var(--color-bg-alt);border-radius:8px;padding:.75rem">
          ${buildFaultTree(r)}
        </div>
      </div>

      ${r.correctiveAction ? `<div style="margin-bottom:.75rem">
        <div style="font-size:.75rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;margin-bottom:.3rem">Corrective Action</div>
        <div style="font-size:.88rem;line-height:1.5;background:var(--color-bg-alt);border-radius:6px;padding:.6rem .8rem">${r.correctiveAction}</div>
      </div>` : ''}

      ${r.preventiveAction ? `<div style="margin-bottom:.75rem">
        <div style="font-size:.75rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;margin-bottom:.3rem">Preventive Action</div>
        <div style="font-size:.88rem;line-height:1.5;background:var(--color-bg-alt);border-radius:6px;padding:.6rem .8rem">${r.preventiveAction}</div>
      </div>` : ''}

      ${r.lessonsLearned ? `<div style="margin-bottom:.75rem">
        <div style="font-size:.75rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;margin-bottom:.3rem">Lessons Learned</div>
        <div style="font-size:.88rem;line-height:1.5;background:var(--color-bg-alt);border-radius:6px;padding:.6rem .8rem">${r.lessonsLearned}</div>
      </div>` : ''}

      <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem">
        <button class="btn btn-outline" data-csp-onclick="ViewFailureAnalysis.printReport('${r.id}')">Print A4</button>
        <button class="btn btn-primary" data-csp-onclick="Modal.close()">Close</button>
      </div>
    `, 'lg');
  }

  /* ── Add RCA modal ───────────────────────────────────────────────────── */
  function openAddModal(presetTransformerId) {
    const transformers = Transformers.all();
    const workOrders   = WorkOrders.all();
    const code         = nextCode();

    Modal.open('New RCA Report', `
      <form id="fra-form">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label class="form-label">Report Code</label>
            <input class="form-control" value="${code}" disabled style="font-family:monospace" aria-label="Report Code">
          </div>
          <div class="form-group">
            <label for="failureanalysis-reportedDate-1" class="form-label">Reported Date *</label>
            <input name="reportedDate" class="form-control" type="date" required max="${todayIso()}" value="${todayIso()}" id="failureanalysis-reportedDate-1">
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="failureanalysis-transformerId-2" class="form-label">Transformer *</label>
            <select name="transformerId" class="form-control" required id="failureanalysis-transformerId-2">
              <option value="">Select transformer</option>
              ${transformers.map(t => `<option value="${t.id}" ${presetTransformerId===t.id?'selected':''}>${t.tagNumber} — ${t.serialNumber}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="failureanalysis-workOrderId-3" class="form-label">Work Order (optional)</label>
            <select name="workOrderId" class="form-control" id="failureanalysis-workOrderId-3">
              <option value="">None</option>
              ${workOrders.map(w => `<option value="${w.id}">${w.workOrderCode || w.id}</option>`).join('')}
            </select>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="failureanalysis-failureDate-4" class="form-label">Failure Date *</label>
            <input name="failureDate" class="form-control" type="date" required max="${todayIso()}" value="${todayIso()}" id="failureanalysis-failureDate-4">
          </div>
          <div class="form-group">
            <label for="failureanalysis-failureMode-5" class="form-label">Failure Mode *</label>
            <select name="failureMode" class="form-control" required id="failureanalysis-failureMode-5">
              ${FAILURE_MODES.map(m => `<option value="${m}">${modeLabel_(m)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="failureanalysis-severity-6" class="form-label">Severity *</label>
            <select name="severity" class="form-control" required id="failureanalysis-severity-6">
              ${SEVERITIES.map(s => `<option value="${s}">${s}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="failureanalysis-status-7" class="form-label">Initial Status</label>
            <select name="status" class="form-control" id="failureanalysis-status-7">
              <option value="OPEN">OPEN</option>
              <option value="UNDER_INVESTIGATION">UNDER INVESTIGATION</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="failureanalysis-description-8" class="form-label">Description *</label>
          <textarea name="description" class="form-control" rows="3" required
            placeholder="Describe the failure event in detail…" id="failureanalysis-description-8"></textarea>
        </div>
        <div class="form-group">
          <label for="failureanalysis-immediateAction-9" class="form-label">Immediate Action Taken</label>
          <textarea name="immediateAction" class="form-control" rows="2"
            placeholder="What was done immediately after the failure…" id="failureanalysis-immediateAction-9"></textarea>
        </div>
        <div class="form-group">
          <label for="failureanalysis-rootCause-10" class="form-label">Root Cause</label>
          <textarea name="rootCause" class="form-control" rows="2"
            placeholder="Primary root cause identified…" id="failureanalysis-rootCause-10"></textarea>
        </div>
        <div class="form-group">
          <label for="failureanalysis-contributingFactors-11" class="form-label">Contributing Factors (comma-separated)</label>
          <input name="contributingFactors" class="form-control"
            placeholder="e.g. Moisture ingress, Overloading, Maintenance gap" id="failureanalysis-contributingFactors-11">
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="failureanalysis-correctiveAction-12" class="form-label">Corrective Action</label>
            <textarea name="correctiveAction" class="form-control" rows="2" id="failureanalysis-correctiveAction-12"></textarea>
          </div>
          <div class="form-group">
            <label for="failureanalysis-preventiveAction-13" class="form-label">Preventive Action</label>
            <textarea name="preventiveAction" class="form-control" rows="2" id="failureanalysis-preventiveAction-13"></textarea>
          </div>
        </div>
        <div class="form-group">
          <label for="failureanalysis-lessonsLearned-14" class="form-label">Lessons Learned</label>
          <textarea name="lessonsLearned" class="form-control" rows="2" id="failureanalysis-lessonsLearned-14"></textarea>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:.75rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Report</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('fra-form').addEventListener('submit', e => {
      e.preventDefault();
      createReport(new FormData(e.target), code, presetTransformerId);
    });
  }

  function checkDates(failureDate, reportedDate) {
    const today = todayIso();
    if (!failureDate || !reportedDate) return 'Failure date and reported date are required';
    if (failureDate > today || reportedDate > today) return 'Dates cannot be in the future';
    if (failureDate > reportedDate) return 'Failure date cannot be after the reported date';
    return null;
  }

  /* ── Edit report modal ───────────────────────────────────────────────── */
  function openEditModal(reportId, returnTransformerId) {
    const r = allReports().find(x => x.id === reportId);
    if (!r) { toast('Report not found', 'danger'); return; }
    const factors = Array.isArray(r.contributingFactors) ? r.contributingFactors.join(', ') : (r.contributingFactors || '');
    const modes   = FAILURE_MODES.includes(r.failureMode) ? FAILURE_MODES : [r.failureMode, ...FAILURE_MODES].filter(Boolean);
    const sevs    = SEVERITIES.includes(r.severity) ? SEVERITIES : [r.severity, ...SEVERITIES].filter(Boolean);

    Modal.open(`Edit RCA Report — ${esc(r.reportCode)}`, `
      <form id="fra-edit-form">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="fra-edit-reportedDate" class="form-label">Reported Date *</label>
            <input name="reportedDate" class="form-control" type="date" required max="${todayIso()}" value="${esc(r.reportedDate || '')}" id="fra-edit-reportedDate">
          </div>
          <div class="form-group">
            <label for="fra-edit-failureDate" class="form-label">Failure Date *</label>
            <input name="failureDate" class="form-control" type="date" required max="${todayIso()}" value="${esc(r.failureDate || '')}" id="fra-edit-failureDate">
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="fra-edit-failureMode" class="form-label">Failure Mode *</label>
            <select name="failureMode" class="form-control" required id="fra-edit-failureMode">
              ${modes.map(m => `<option value="${esc(m)}" ${r.failureMode === m ? 'selected' : ''}>${esc(modeLabel_(m))}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="fra-edit-severity" class="form-label">Severity *</label>
            <select name="severity" class="form-control" required id="fra-edit-severity">
              ${sevs.map(sv => `<option value="${esc(sv)}" ${r.severity === sv ? 'selected' : ''}>${esc(sv)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="fra-edit-description" class="form-label">Description *</label>
          <textarea name="description" class="form-control" rows="3" required id="fra-edit-description">${esc(r.description || '')}</textarea>
        </div>
        <div class="form-group">
          <label for="fra-edit-immediateAction" class="form-label">Immediate Action Taken</label>
          <textarea name="immediateAction" class="form-control" rows="2" id="fra-edit-immediateAction">${esc(r.immediateAction || '')}</textarea>
        </div>
        <div class="form-group">
          <label for="fra-edit-rootCause" class="form-label">Root Cause</label>
          <textarea name="rootCause" class="form-control" rows="2" id="fra-edit-rootCause">${esc(r.rootCause || '')}</textarea>
        </div>
        <div class="form-group">
          <label for="fra-edit-contributingFactors" class="form-label">Contributing Factors (comma-separated)</label>
          <input name="contributingFactors" class="form-control" value="${esc(factors)}" id="fra-edit-contributingFactors">
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="fra-edit-correctiveAction" class="form-label">Corrective Action</label>
            <textarea name="correctiveAction" class="form-control" rows="2" id="fra-edit-correctiveAction">${esc(r.correctiveAction || '')}</textarea>
          </div>
          <div class="form-group">
            <label for="fra-edit-preventiveAction" class="form-label">Preventive Action</label>
            <textarea name="preventiveAction" class="form-control" rows="2" id="fra-edit-preventiveAction">${esc(r.preventiveAction || '')}</textarea>
          </div>
        </div>
        <div class="form-group">
          <label for="fra-edit-lessonsLearned" class="form-label">Lessons Learned</label>
          <textarea name="lessonsLearned" class="form-control" rows="2" id="fra-edit-lessonsLearned">${esc(r.lessonsLearned || '')}</textarea>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:.5rem;margin-top:.75rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('fra-edit-form').addEventListener('submit', e => {
      e.preventDefault();
      updateReport(new FormData(e.target), reportId, returnTransformerId || r.transformerId);
    });
  }

  function updateReport(fd, reportId, returnTransformerId) {
    const r = allReports().find(x => x.id === reportId);
    if (!r) { toast('Report not found', 'danger'); return; }
    const dateErr = checkDates(fd.get('failureDate'), fd.get('reportedDate'));
    if (dateErr) { toast(dateErr, 'error'); return; }

    const u    = Auth.currentUser();
    const prev = { ...r };
    const patch = {
      reportedDate:        fd.get('reportedDate'),
      failureDate:         fd.get('failureDate'),
      failureMode:         fd.get('failureMode'),
      severity:            fd.get('severity'),
      description:         fd.get('description') || '',
      immediateAction:     fd.get('immediateAction') || '',
      rootCause:           fd.get('rootCause') || '',
      contributingFactors: (fd.get('contributingFactors') || '').split(',').map(x => x.trim()).filter(Boolean),
      correctiveAction:    fd.get('correctiveAction') || '',
      preventiveAction:    fd.get('preventiveAction') || '',
      lessonsLearned:      fd.get('lessonsLearned') || '',
      updatedAt:           now(),
    };

    DB.update('failureReports', reportId, patch);
    DB.audit(u.id, 'FailureReport', reportId, 'UPDATE', prev, { ...r, ...patch });
    Modal.close();
    toast(`Report ${r.reportCode} updated`, 'success');
    render(returnTransformerId || r.transformerId);
  }

  /* ── Create report ───────────────────────────────────────────────────── */
  function createReport(fd, code, returnTransformerId) {
    const u   = Auth.currentUser();
    const tid = fd.get('transformerId');
    if (!tid) { toast('Select a transformer', 'error'); return; }
    const dateErr = checkDates(fd.get('failureDate'), fd.get('reportedDate'));
    if (dateErr) { toast(dateErr, 'error'); return; }

    const factors = (fd.get('contributingFactors') || '')
      .split(',').map(s => s.trim()).filter(Boolean);

    const rec = DB.insert('failureReports', {
      reportCode:          code,
      transformerId:       tid,
      workOrderId:         fd.get('workOrderId') || null,
      reportedById:        u.id,
      reportedDate:        fd.get('reportedDate'),
      failureDate:         fd.get('failureDate'),
      failureMode:         fd.get('failureMode'),
      severity:            fd.get('severity'),
      description:         fd.get('description') || '',
      immediateAction:     fd.get('immediateAction') || '',
      rootCause:           fd.get('rootCause') || '',
      contributingFactors: factors,
      correctiveAction:    fd.get('correctiveAction') || '',
      preventiveAction:    fd.get('preventiveAction') || '',
      status:              fd.get('status') || 'OPEN',
      closedById:          null,
      closedDate:          null,
      lessonsLearned:      fd.get('lessonsLearned') || '',
      createdAt:           now(),
      updatedAt:           now(),
    });

    DB.audit(u.id, 'FailureReport', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast(`Report ${code} saved`, 'success');
    render(returnTransformerId || tid);
  }

  /* ── Update status (OPEN → UNDER_INVESTIGATION → CLOSED) ────────────── */
  function updateStatus(reportId, transformerId) {
    const r = allReports().find(x => x.id === reportId);
    if (!r) { toast('Report not found', 'danger'); return; }

    const next = r.status === 'OPEN' ? 'UNDER_INVESTIGATION'
               : r.status === 'UNDER_INVESTIGATION' ? 'CLOSED'
               : null;
    if (!next) { toast('Report is already closed', 'info'); return; }
    if (next === 'CLOSED' && (!(r.rootCause || '').trim() || !(r.correctiveAction || '').trim())) {
      toast('Record the root cause and corrective action (use Edit) before closing this report', 'warning');
      return;
    }

    const u    = Auth.currentUser();
    const prev = { ...r };
    const patch = {
      status:    next,
      updatedAt: now(),
      ...(next === 'CLOSED' ? { closedById: u.id, closedDate: todayIso() } : {}),
    };

    DB.update('failureReports', reportId, patch);
    DB.audit(u.id, 'FailureReport', reportId, 'STATUS_CHANGE', prev, { ...r, ...patch });
    toast(`Status updated to ${next.replace(/_/g, ' ')}`, 'success');
    render(transformerId);
  }

  /* ── Delete report ───────────────────────────────────────────────────── */
  function deleteReport(reportId, transformerId) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete reports', 'danger'); return; }
    const r = allReports().find(x => x.id === reportId);
    if (!r) { toast('Report not found', 'danger'); return; }
    Modal.confirmDanger('Delete RCA Report', `Delete RCA report ${r.reportCode}? This cannot be undone.`, () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'FailureReport', reportId, 'DELETE', r, null);
      DB.delete('failureReports', reportId);
      toast(`Report ${r.reportCode} deleted`, 'success');
      render(transformerId);
    });
  }

  /* ── Print report as A4 HTML ─────────────────────────────────────────── */
  function printReport(reportId) {
    const r = allReports().find(x => x.id === reportId);
    if (!r) { toast('Report not found', 'danger'); return; }
    const t        = Transformers.find(r.transformerId);
    const reporter = Users.all().find(u => u.id === r.reportedById);
    const closer   = Users.all().find(u => u.id === r.closedById);

    const factors = Array.isArray(r.contributingFactors)
      ? r.contributingFactors.join(', ')
      : r.contributingFactors;

    const win = window.open('', '_blank');
    // A blocked pop-up returned null and the next line threw, so the button
    // appeared to do nothing at all. Tell the user what happened.
    if (!win) { toast('Pop-up blocked — please allow pop-ups for this site and try again', 'warning'); return; }
    win.document.write(`<!DOCTYPE html><html><head>
      <title>RCA Report ${r.reportCode}</title>
      <style>
        @page { size: A4; margin: 20mm; }
        body { font-family: Arial, sans-serif; font-size: 11pt; color: #111; line-height: 1.5; }
        h1 { font-size: 16pt; margin-bottom: 4px; }
        h2 { font-size: 12pt; border-bottom: 1px solid #ccc; padding-bottom: 4px; margin-top: 16px; }
        .meta-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin: 12px 0; }
        .meta-cell { background: #f5f5f5; border-radius: 4px; padding: 6px 10px; }
        .meta-label { font-size: 8pt; color: #666; text-transform: uppercase; letter-spacing: .04em; }
        .meta-value { font-size: 11pt; font-weight: 600; margin-top: 2px; }
        .section-box { background: #fafafa; border: 1px solid #ddd; border-radius: 4px; padding: 8px 12px; margin: 6px 0; }
        .badge { display: inline-block; padding: 2px 8px; border-radius: 3px; font-size: 9pt; font-weight: 700; }
        .badge-critical { background: #fee2e2; color: #991b1b; }
        .badge-major { background: #fef3c7; color: #92400e; }
        .badge-minor { background: #dbeafe; color: #1e40af; }
        .footer { margin-top: 24px; font-size: 8pt; color: #999; text-align: right; border-top: 1px solid #eee; padding-top: 8px; }
      </style>
    </head><body>
      <h1>Failure Mode &amp; Root Cause Analysis Report</h1>
      <div style="font-size:10pt;color:#555">Transformer FSP · Generated ${new Date().toLocaleString()}</div>

      <div class="meta-grid">
        <div class="meta-cell"><div class="meta-label">Report Code</div><div class="meta-value" style="font-family:monospace">${r.reportCode}</div></div>
        <div class="meta-cell"><div class="meta-label">Transformer</div><div class="meta-value">${t ? t.tagNumber : '—'}</div></div>
        <div class="meta-cell"><div class="meta-label">Serial No.</div><div class="meta-value">${t ? t.serialNumber : '—'}</div></div>
        <div class="meta-cell"><div class="meta-label">Failure Date</div><div class="meta-value">${fmtD(r.failureDate)}</div></div>
        <div class="meta-cell"><div class="meta-label">Reported Date</div><div class="meta-value">${fmtD(r.reportedDate)}</div></div>
        <div class="meta-cell"><div class="meta-label">Reported By</div><div class="meta-value">${reporter ? reporter.fullName : '—'}</div></div>
        <div class="meta-cell"><div class="meta-label">Failure Mode</div><div class="meta-value">${modeLabel_(r.failureMode)}</div></div>
        <div class="meta-cell"><div class="meta-label">Severity</div><div class="meta-value">
          <span class="badge badge-${r.severity.toLowerCase()}">${r.severity}</span></div></div>
        <div class="meta-cell"><div class="meta-label">Status</div><div class="meta-value">${r.status.replace(/_/g,' ')}</div></div>
      </div>

      <h2>Description of Failure</h2>
      <div class="section-box">${r.description || '—'}</div>

      <h2>Immediate Action Taken</h2>
      <div class="section-box">${r.immediateAction || '—'}</div>

      <h2>Root Cause Analysis</h2>
      <div class="section-box"><strong>Root Cause:</strong> ${r.rootCause || '—'}</div>
      <div class="section-box"><strong>Contributing Factors:</strong> ${factors || '—'}</div>

      <h2>Corrective &amp; Preventive Actions</h2>
      <div class="section-box"><strong>Corrective Action:</strong> ${r.correctiveAction || '—'}</div>
      <div class="section-box"><strong>Preventive Action:</strong> ${r.preventiveAction || '—'}</div>

      <h2>Lessons Learned</h2>
      <div class="section-box">${r.lessonsLearned || '—'}</div>

      ${r.status === 'CLOSED' ? `
      <h2>Closure</h2>
      <div class="section-box">Closed by ${closer ? closer.fullName : '—'} on ${fmtD(r.closedDate)}</div>` : ''}

      <div class="footer">
        ${r.reportCode} · ${t ? t.tagNumber : ''} · Transformer FSP · Page 1 of 1
      </div>
    </body></html>`);
    win.document.close();
    win.print();
  }

  /* ── Filter state helper ─────────────────────────────────────────────── */
  function _setFilter(key, value, transformerId) {
    window._fraFilters = window._fraFilters || {};
    window._fraFilters[key] = value;
    renderForTransformer(transformerId);
  }

  /* ── Public API ──────────────────────────────────────────────────────── */
  return {
    render,
    openAddModal,
    openEditModal,
    updateReport,
    createReport,
    updateStatus,
    deleteReport,
    printReport,
    viewReport,
    _setFilter,
  };
})();
