/**
 * views/insulationaging.js — Insulation Life Assessment
 *
 * Remaining life estimation per IEC 60076-7 Arrhenius thermal aging model.
 * Table: insulationAssessments
 * Codes: INS-001, INS-002 …
 */

const ViewInsulationAging = globalThis.ViewInsulationAging = (() => {

  /* ── Constants ──────────────────────────────────────────────────────── */
  const CONDITIONS = ['NEW', 'GOOD', 'FAIR', 'POOR', 'CRITICAL'];

  const CONDITION_META = {
    NEW:      { color: '#16a34a', badgeCls: 'badge-success',  label: 'NEW'      },
    GOOD:     { color: '#22c55e', badgeCls: 'badge-success',  label: 'GOOD'     },
    FAIR:     { color: '#f59e0b', badgeCls: 'badge-warning',  label: 'FAIR'     },
    POOR:     { color: '#f97316', badgeCls: 'badge-warning',  label: 'POOR'     },
    CRITICAL: { color: '#dc2626', badgeCls: 'badge-danger',   label: 'CRITICAL' },
  };

  const RECOMMENDATIONS = {
    NEW:      'Continue normal monitoring.',
    GOOD:     'Schedule next assessment in 5 years.',
    FAIR:     'Increase monitoring frequency.',
    POOR:     'Plan for replacement within 5 years.',
    CRITICAL: 'Immediate replacement planning required.',
  };

  const COOLING_TYPES = ['ONAN', 'ONAF', 'OFAF', 'ODAF', 'OFWF'];

  /* ── Badge helpers ───────────────────────────────────────────────────── */
  function conditionBadge(cond) {
    if (!cond) return '<span class="csp-style-e5242a0e2c">—</span>';
    const m = CONDITION_META[cond] || CONDITION_META.CRITICAL;
    return `<span class="badge ${m.badgeCls}">${m.label}</span>`;
  }

  function conditionColor(cond) {
    return (CONDITION_META[cond] || CONDITION_META.CRITICAL).color;
  }

  /* ── Date helpers ────────────────────────────────────────────────────── */
  function fmtD(dateStr) {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function yearsAgo(isoDate) {
    if (!isoDate) return 0;
    const ms = Date.now() - new Date(isoDate).getTime();
    return ms / (1000 * 60 * 60 * 24 * 365.25);
  }

  /* ── Data helpers ────────────────────────────────────────────────────── */
  function allAssessments() {
    return DB.all('insulationAssessments').sort((a, b) =>
      (b.assessedDate || '').localeCompare(a.assessedDate || ''));
  }

  function assessmentsByTransformer(tid) {
    return allAssessments().filter(a => a.transformerId === tid);
  }

  function latestAssessment(tid) {
    return assessmentsByTransformer(tid)[0] || null;
  }

  function nextCode() {
    const nums = DB.all('insulationAssessments')
      .map(a => parseInt((a.assessmentCode || '').replace('INS-', ''), 10))
      .filter(n => !isNaN(n));
    return 'INS-' + String(nums.length > 0 ? Math.max(...nums) + 1 : 1).padStart(3, '0');
  }

  /* ── Arrhenius life calculation (IEC 60076-7) ────────────────────────── */
  /**
   * _calcLife — pure function.
   * Returns { equivalentAging, remainingLifeYears, remainingLifePct, condition, recommendedAction }
   *
   * @param {object} p
   *   hotspotTempC        — rated hotspot temp (°C)
   *   avgLoadFactor       — 0.0–1.0
   *   currentAgeYears     — elapsed years since commissioning
   *   designLifeYears     — design life (default 40)
   *   degreeOfPolymerization — DP value (fresh=1000, EOL=200)
   *   moisturePercent     — moisture content (%)
   *   furanContentPpb     — furan content (ppb)
   */
  function _calcLife(p) {
    const {
      hotspotTempC    = 98,
      avgLoadFactor   = 0.8,
      currentAgeYears = 0,
      designLifeYears = 40,
      degreeOfPolymerization: dp = 800,
      moisturePercent  = 0.5,
      furanContentPpb  = 100,
    } = p;

    // Arrhenius aging acceleration factor (IEC 60076-7)
    // Reference temperature: 98°C (371 K). Hot spot in Kelvin.
    const FAA = Math.exp(15000 / 371 -15000 / (hotspotTempC + 273));
    const equivalentAging = Math.max(0, currentAgeYears * FAA * Math.min(avgLoadFactor, 1.5));

    let remainingLifeYears;
    const dpNum = +dp;

    if (dpNum <= 200) {
      remainingLifeYears = 0;
    } else if (dpNum < 400) {
      const dpFraction = (dpNum - 200) / 200;  // 0 at DP=200, 1.0 at DP=400
      remainingLifeYears = Math.max(0, dpFraction * (designLifeYears - equivalentAging));
    } else {
      // Healthy paper: remaining = designLife - equivalentAging
      remainingLifeYears = Math.max(0, designLifeYears - equivalentAging);
    }

    // Moisture penalty: > 1% reduces life by 20%
    if (+moisturePercent > 1) {
      remainingLifeYears *= 0.80;
    }

    // Furan penalty: > 500 ppb reduces by 15%
    if (+furanContentPpb > 500) {
      remainingLifeYears *= 0.85;
    }

    remainingLifeYears = Math.max(0, Math.round(remainingLifeYears * 10) / 10);

    const totalLife = Math.max(designLifeYears, equivalentAging + remainingLifeYears);
    const remainingLifePct = totalLife > 0
      ? Math.round((remainingLifeYears / designLifeYears) * 100)
      : 0;

    let condition;
    if (remainingLifePct > 70)      condition = 'NEW';
    else if (remainingLifePct > 50) condition = 'GOOD';
    else if (remainingLifePct > 30) condition = 'FAIR';
    else if (remainingLifePct > 10) condition = 'POOR';
    else                            condition = 'CRITICAL';

    return {
      FAA: Math.round(FAA * 1000) / 1000,
      equivalentAging:    Math.round(equivalentAging * 10) / 10,
      remainingLifeYears,
      remainingLifePct:   Math.max(0, Math.min(100, remainingLifePct)),
      condition,
      recommendedAction:  RECOMMENDATIONS[condition],
    };
  }

  /* ── Lifecycle timeline SVG ──────────────────────────────────────────── */
  function buildLifecycleBar(assessment) {
    const W = 440, H = 72;
    const padX = 8, barY = 30, barH = 20;
    const barW = W - padX * 2;

    const ageYears  = +assessment.currentAgeYears  || 0;
    const designLife = +assessment.designLifeYears || 40;
    const remaining = +assessment.estimatedRemainingLifeYears || 0;
    const totalLife = ageYears + remaining;
    const span      = Math.max(totalLife, designLife, ageYears + 1);

    const xScale = v => padX + (v / span) * barW;

    const consumedPct = Math.min(ageYears / span, 1);
    const remainPct   = Math.min(remaining / span, 1 - consumedPct);
    const cond        = assessment.condition || 'FAIR';
    const condColor   = conditionColor(cond);

    const commissLabel = assessment.commissioningDate
      ? new Date(assessment.commissioningDate).getFullYear() : 'Commission';
    const currentLabel = 'Now (' + (ageYears > 0 ? ageYears.toFixed(1) + ' yr' : '—') + ')';
    const eolLabel     = 'EOL (' + span.toFixed(0) + ' yr)';
    const designLabel  = designLife + ' yr design';

    const xCurrent  = xScale(ageYears);
    const xDesign   = xScale(designLife);
    const xEnd      = xScale(span);

    return `
      <svg class="csp-style-2668b10865" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"
          >

        <!-- Background bar (full life span) -->
        <rect x="${padX}" y="${barY}" width="${barW}" height="${barH}" rx="4"
              fill="var(--color-border)" opacity="0.5"/>

        <!-- Consumed portion -->
        <rect x="${padX}" y="${barY}" width="${(consumedPct * barW).toFixed(1)}" height="${barH}" rx="4"
              fill="#94a3b8" opacity="0.8"/>

        <!-- Remaining life portion -->
        <rect x="${(padX + consumedPct * barW).toFixed(1)}" y="${barY}"
              width="${(remainPct * barW).toFixed(1)}" height="${barH}" rx="0"
              fill="${condColor}" opacity="0.75"/>

        <!-- Design life tick -->
        <line x1="${xDesign.toFixed(1)}" y1="${barY - 4}" x2="${xDesign.toFixed(1)}" y2="${barY + barH + 4}"
              stroke="#6366f1" stroke-width="1.5" stroke-dasharray="4 3"/>
        <text x="${xDesign.toFixed(1)}" y="${barY - 7}" text-anchor="middle"
              font-size="8" fill="#6366f1">${designLabel}</text>

        <!-- Current position tick -->
        <line x1="${xCurrent.toFixed(1)}" y1="${barY - 2}" x2="${xCurrent.toFixed(1)}" y2="${barY + barH + 2}"
              stroke="var(--color-text)" stroke-width="2"/>
        <text x="${xCurrent.toFixed(1)}" y="${barY + barH + 14}" text-anchor="middle"
              font-size="8.5" fill="var(--color-text)" font-weight="600">${currentLabel}</text>

        <!-- Start label -->
        <text x="${padX}" y="${barY + barH + 14}" text-anchor="start"
              font-size="8" fill="var(--color-text-muted)">${commissLabel}</text>

        <!-- EOL label -->
        <text x="${(W - padX).toFixed(1)}" y="${barY + barH + 14}" text-anchor="end"
              font-size="8" fill="var(--color-text-muted)">${eolLabel}</text>

        <!-- Condition label inside bar -->
        <text x="${(padX + (consumedPct + remainPct / 2) * barW).toFixed(1)}"
              y="${(barY + barH / 2 + 1).toFixed(1)}"
              text-anchor="middle" dominant-baseline="middle"
              font-size="9" fill="#fff" font-weight="700">${cond}</text>

        <!-- Legend -->
        <rect x="${padX}" y="${H - 12}" width="10" height="8" rx="2" fill="#94a3b8" opacity="0.8"/>
        <text x="${padX + 13}" y="${H - 5}" font-size="8" fill="var(--color-text-muted)">Consumed</text>
        <rect x="${padX + 75}" y="${H - 12}" width="10" height="8" rx="2" fill="${condColor}" opacity="0.75"/>
        <text x="${padX + 88}" y="${H - 5}" font-size="8" fill="var(--color-text-muted)">Remaining</text>
      </svg>`;
  }

  /* ── Trend line chart (remaining life %) across assessments ──────────── */
  function buildTrendChart(assessments) {
    // Oldest first, up to 8 points
    const data = [...assessments].reverse().slice(-8);
    if (data.length < 2) {
      return `<div class="csp-style-610408d822">Need at least 2 assessments for a trend chart.</div>`;
    }

    const W = 420, H = 130, padL = 36, padR = 16, padT = 12, padB = 36;
    const chartW = W - padL - padR;
    const chartH = H - padT - padB;

    const xPt = i => padL + (i / (data.length - 1)) * chartW;
    const yPt = v => padT + chartH - (Math.max(0, Math.min(100, v)) / 100) * chartH;

    const polyline = data.map((a, i) =>
      `${xPt(i).toFixed(1)},${yPt(a.estimatedRemainingLifeYears !== undefined
        ? a.remainingLifePct || a.estimatedRemainingLifeYears
        : 0).toFixed(1)}`
    ).join(' ');

    const getPct = a => {
      if (a.remainingLifePct != null) return +a.remainingLifePct;
      if (a.estimatedRemainingLifeYears != null && a.designLifeYears) {
        return Math.round((+a.estimatedRemainingLifeYears / +a.designLifeYears) * 100);
      }
      return 0;
    };

    const points = data.map((a, i) => {
      const pct = getPct(a);
      const cx  = xPt(i).toFixed(1);
      const cy  = yPt(pct).toFixed(1);
      const col = conditionColor(a.condition || 'FAIR');
      return `<circle cx="${cx}" cy="${cy}" r="4.5" fill="${col}" stroke="#fff" stroke-width="1.5">
        <title>${fmtD(a.assessedDate)}: ${pct}% (${a.condition || '—'})</title>
      </circle>`;
    });

    const dates = data.map((a, i) => {
      const yr = a.assessedDate ? a.assessedDate.slice(0, 4) : '—';
      return `<text x="${xPt(i).toFixed(1)}" y="${H - padB + 16}" text-anchor="middle"
                    font-size="8.5" fill="var(--color-text-muted)">${yr}</text>`;
    });

    // Y ticks at 0, 25, 50, 75, 100
    const yTicks = [0, 25, 50, 75, 100].map(v => {
      const ty = yPt(v).toFixed(1);
      return `
        <text x="${padL - 4}" y="${ty}" text-anchor="end" dominant-baseline="middle"
              font-size="8.5" fill="var(--color-text-muted)">${v}%</text>
        <line x1="${padL}" y1="${ty}" x2="${W - padR}" y2="${ty}"
              stroke="var(--color-border)" stroke-width="0.5"/>`;
    }).join('');

    // Area fill under the line
    const firstX = xPt(0).toFixed(1);
    const lastX  = xPt(data.length - 1).toFixed(1);
    const areaPoints = data.map((a, i) =>
      `${xPt(i).toFixed(1)},${yPt(getPct(a)).toFixed(1)}`
    ).join(' ');

    return `
      <svg class="csp-style-2668b10865" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"
          >
        <defs>
          <linearGradient id="ins-trend-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--color-primary)" stop-opacity="0.25"/>
            <stop offset="100%" stop-color="var(--color-primary)" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        ${yTicks}
        <!-- Area -->
        <polygon
          points="${firstX},${(padT + chartH).toFixed(1)} ${areaPoints} ${lastX},${(padT + chartH).toFixed(1)}"
          fill="url(#ins-trend-grad)"/>
        <!-- Line -->
        <polyline points="${data.map((a, i) =>
          `${xPt(i).toFixed(1)},${yPt(getPct(a)).toFixed(1)}`).join(' ')}"
          fill="none" stroke="var(--color-primary)" stroke-width="2"
          stroke-linejoin="round" stroke-linecap="round"/>
        <!-- Dots -->
        ${points.join('')}
        <!-- X axis dates -->
        ${dates.join('')}
        <!-- Axes -->
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + chartH}"
              stroke="var(--color-border)" stroke-width="1"/>
        <line x1="${padL}" y1="${padT + chartH}" x2="${W - padR}" y2="${padT + chartH}"
              stroke="var(--color-border)" stroke-width="1"/>
        <!-- Y-axis label -->
        <text x="10" y="${(padT + chartH / 2).toFixed(1)}" text-anchor="middle"
              font-size="8.5" fill="var(--color-text-muted)"
              transform="rotate(-90,10,${(padT + chartH / 2).toFixed(1)})">Remaining Life %</text>
      </svg>`;
  }

  /* ── Mini remaining-life bar (fleet overview) ────────────────────────── */
  function miniLifeBar(pct, cond) {
    if (pct == null) return `<span class="csp-style-e5242a0e2c">—</span>`;
    const color = conditionColor(cond || 'FAIR');
    return `<div class="csp-style-615b9ada2b">
      <div class="csp-style-c921232886">
        <div data-csp-style="width:${Math.max(0,Math.min(100,pct))}%;height:100%;background:${color};border-radius:4px"></div>
      </div>
      <span data-csp-style="font-size:.8rem;font-weight:600;color:${color}">${pct}%</span>
    </div>`;
  }

  /* ── Render entry point ──────────────────────────────────────────────── */
  function render(transformerId) {
    if (transformerId) {
      renderForTransformer(transformerId);
    } else {
      renderPicker();
    }
  }

  /* ── Fleet picker ────────────────────────────────────────────────────── */
  function renderPicker() {
    setBreadcrumb([{ label: 'Insulation Aging' }]);
    const transformers = Transformers.all();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Insulation Life Assessment</div>
          <div class="page-sub">IEC 60076-7 Arrhenius thermal aging model — remaining insulation life estimation</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewInsulationAging.openAddModal()`}">+ New Assessment</button>
        </div>
      </div>

      <!-- Fleet KPI strip -->
      ${renderFleetKPIs(transformers)}

      <div class="card csp-style-b9e7e46305">
        <div class="csp-style-e0e600b591">
          <h3 class="csp-style-42f8c5f3a5">Fleet Insulation Status</h3>
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th>Tag Number</th><th>Serial No.</th><th>MVA</th>
              <th>Last Assessment</th><th>Remaining Life</th>
              <th>Condition</th><th>Recommended Action</th><th></th>
            </tr>
          </thead>
          <tbody>
            ${transformers.length === 0
              ? `<tr><td colspan="8"><div class="empty-state"><p>No transformers found</p></div></td></tr>`
              : transformers.map(t => {
                  const latest = latestAssessment(t.id);
                  return `<tr>
                    <td class="font-medium csp-style-d760798ee1"
                        data-csp-onclick="${sealDelegatedAction`ViewInsulationAging.render('${t.id}')`}">${t.tagNumber}</td>
                    <td class="csp-style-2a49d3428e">${t.serialNumber}</td>
                    <td>${t.mvaRating} MVA</td>
                    <td class="csp-style-9bcd21d223">${latest ? fmtD(latest.assessedDate) : '<span class="csp-style-e5242a0e2c">—</span>'}</td>
                    <td>
                      ${latest
                        ? miniLifeBar(latest.remainingLifePct, latest.condition)
                        : '<span class="csp-style-e5242a0e2c">—</span>'}
                    </td>
                    <td>${latest ? conditionBadge(latest.condition) : '<span class="csp-style-e5242a0e2c">—</span>'}</td>
                    <td class="csp-style-681a4144ea">
                      ${latest ? (RECOMMENDATIONS[latest.condition] || '—') : '<span class="csp-style-e5242a0e2c">—</span>'}
                    </td>
                    <td>
                      <div class="csp-style-e81a0b93b6">
                        <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewInsulationAging.render('${t.id}')`}">View</button>
                        <button class="btn btn-sm btn-primary" data-csp-onclick="${sealDelegatedAction`ViewInsulationAging.openAddModal('${t.id}')`}">+ Assess</button>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  function renderFleetKPIs(transformers) {
    const counts = { NEW: 0, GOOD: 0, FAIR: 0, POOR: 0, CRITICAL: 0, unassessed: 0 };
    transformers.forEach(t => {
      const a = latestAssessment(t.id);
      if (a && a.condition) counts[a.condition] = (counts[a.condition] || 0) + 1;
      else counts.unassessed++;
    });
    const kpis = [
      { label: 'NEW / GOOD',        value: counts.NEW + counts.GOOD,  color: '#16a34a' },
      { label: 'FAIR',              value: counts.FAIR,               color: '#f59e0b' },
      { label: 'POOR',              value: counts.POOR,               color: '#f97316' },
      { label: 'CRITICAL',          value: counts.CRITICAL,           color: '#dc2626' },
      { label: 'Not Yet Assessed',  value: counts.unassessed,         color: 'var(--color-text-muted)' },
    ];
    return `<div class="csp-style-e388bc02f3">
      ${kpis.map(k => `
        <div class="card csp-style-860db85bee">
          <div data-csp-style="font-size:1.8rem;font-weight:700;color:${k.color}">${k.value}</div>
          <div class="csp-style-15631ecc7f">${k.label}</div>
        </div>`).join('')}
    </div>`;
  }

  /* ── Per-transformer view ────────────────────────────────────────────── */
  function renderForTransformer(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const assessments = assessmentsByTransformer(transformerId);
    const latest      = assessments[0] || null;
    const isAdmin     = Auth.can(['ADMIN']);

    setBreadcrumb([
      { label: 'Insulation Aging', href: '/insulationaging' },
      { label: t.tagNumber },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Insulation Aging — ${t.tagNumber}</div>
          <div class="page-sub">${t.serialNumber} · ${t.mvaRating} MVA · ${assessments.length} assessment(s)</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`ViewInsulationAging.render()`}">All Transformers</button>
          <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewInsulationAging.openAddModal('${t.id}')`}">+ New Assessment</button>
        </div>
      </div>

      ${latest ? `
        <!-- Latest assessment summary card -->
        <div class="csp-style-4c7530a4b6">
          <div class="card csp-style-a88071cf58">
            <div class="csp-style-68bb0e2d8d">Latest Assessment — ${fmtD(latest.assessedDate)}</div>
            <div class="csp-style-6eff6b2841">
              ${[
                ['Assessment Code',     latest.assessmentCode],
                ['Design Life',         (latest.designLifeYears || 40) + ' years'],
                ['Current Age',         (+latest.currentAgeYears || 0).toFixed(1) + ' years'],
                ['Equiv. Aging (FAA)',   (latest.equivalentAging || '—') + ' years'],
                ['Remaining Life',       (latest.estimatedRemainingLifeYears || 0) + ' years'],
                ['Remaining Life %',    (latest.remainingLifePct || 0) + '%'],
                ['DP Value',            latest.degreeOfPolymerization || '—'],
                ['Moisture',            latest.moisturePercent != null ? latest.moisturePercent + '%' : '—'],
                ['Furan Content',       latest.furanContentPpb != null ? latest.furanContentPpb + ' ppb' : '—'],
                ['Hotspot Temp (rated)',latest.hotspotTempC != null ? latest.hotspotTempC + ' °C' : '—'],
                ['Avg Load Factor',     latest.avgLoadFactor != null ? (+latest.avgLoadFactor * 100).toFixed(0) + '%' : '—'],
                ['Cooling Type',        latest.coolingType || '—'],
              ].map(([lbl, val]) => `
                <div>
                  <div class="csp-style-7431c2ca3c">${lbl}</div>
                  <div class="csp-style-ed6db4dff7">${val}</div>
                </div>`).join('')}
            </div>
            <div class="csp-style-3efc45b298">
              <div>${conditionBadge(latest.condition)}</div>
              <div class="csp-style-e5bf63b2af">${RECOMMENDATIONS[latest.condition] || ''}</div>
            </div>
          </div>
          <div class="card csp-style-a88071cf58">
            <div class="csp-style-68bb0e2d8d">Lifecycle Timeline</div>
            <div class="csp-style-0ddf068bfb">${buildLifecycleBar(latest)}</div>
          </div>
        </div>

        <!-- Trend chart -->
        ${assessments.length >= 2 ? `
        <div class="card csp-style-1b9651e332">
          <div class="csp-style-a9aa637b30">Remaining Life Trend</div>
          <div class="csp-style-0ddf068bfb">${buildTrendChart(assessments)}</div>
        </div>` : ''}

        ${latest.notes ? `
        <div class="alert alert-info csp-style-3ffdc92604">
          <strong>Notes:</strong> ${esc(latest.notes)}
        </div>` : ''}
      ` : `
        <div class="empty-state csp-style-3ffdc92604">
          <p>No insulation assessments recorded for this transformer yet.</p>
          <button class="btn btn-primary csp-style-8c40c9a553"
            data-csp-onclick="${sealDelegatedAction`ViewInsulationAging.openAddModal('${t.id}')`}">+ New Assessment</button>
        </div>
      `}

      <!-- Assessment history table -->
      ${assessments.length > 0 ? `
      <div class="card csp-style-b9e7e46305">
        <div class="csp-style-e0e600b591">
          <h3 class="csp-style-42f8c5f3a5">Assessment History (${assessments.length})</h3>
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th>Code</th><th>Date</th><th>Age (yr)</th><th>DP</th>
              <th>Moisture</th><th>Remaining</th><th>Condition</th>
              ${isAdmin ? '<th></th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${assessments.map(a => `
              <tr>
                <td class="csp-style-036b5a8d57">${a.assessmentCode}</td>
                <td class="csp-style-9bcd21d223">${fmtD(a.assessedDate)}</td>
                <td>${(+a.currentAgeYears || 0).toFixed(1)}</td>
                <td>${a.degreeOfPolymerization || '—'}</td>
                <td>${a.moisturePercent != null ? a.moisturePercent + '%' : '—'}</td>
                <td>
                  ${miniLifeBar(a.remainingLifePct, a.condition)}
                </td>
                <td>${conditionBadge(a.condition)}</td>
                ${isAdmin ? `<td>
                  <button class="btn btn-sm btn-danger"
                    data-csp-onclick="${sealDelegatedAction`ViewInsulationAging.deleteAssessment('${a.id}','${t.id}')`}">Delete</button>
                </td>` : ''}
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      ` : ''}
    `);
  }

  /* ── Add assessment modal with live preview ──────────────────────────── */
  function openAddModal(presetTransformerId) {
    const transformers = Transformers.all();
    const code         = nextCode();

    // Determine default commissioning date from preset transformer if any
    const presetT = presetTransformerId ? Transformers.find(presetTransformerId) : null;
    const defComm  = presetT && presetT.commissioningDate ? presetT.commissioningDate : '';
    const defAge   = defComm ? yearsAgo(defComm).toFixed(1) : '';

    Modal.open('New Insulation Assessment', `
      <form id="ins-form">
        <div class="csp-style-f1117a4a4f">
          <div class="form-group">
            <label class="form-label">Assessment Code</label>
            <input class="form-control csp-style-72126da263" value="${code}" disabled aria-label="Assessment Code">
          </div>
          <div class="form-group">
            <label for="ins-date" class="form-label">Assessment Date *</label>
            <input id="ins-date" name="assessedDate" class="form-control" type="date" required value="${todayIso()}">
          </div>
        </div>
        <div class="form-group">
          <label for="ins-transformer" class="form-label">Transformer *</label>
          <select id="ins-transformer" name="transformerId" class="form-control" required
                  data-csp-onchange="${sealDelegatedAction`ViewInsulationAging._updatePreview()`}">
            <option value="">Select transformer</option>
            ${transformers.map(t => `<option value="${t.id}" ${presetTransformerId===t.id?'selected':''}>${t.tagNumber} — ${t.serialNumber}</option>`).join('')}
          </select>
        </div>

        <div class="csp-style-02c5db5b66">
          <div class="form-group">
            <label for="ins-comm" class="form-label">Commissioning Date</label>
            <input id="ins-comm" name="commissioningDate" class="form-control" type="date" value="${defComm}"
                   data-csp-oninput="${sealDelegatedAction`ViewInsulationAging._updateAge();ViewInsulationAging._updatePreview()`}">
          </div>
          <div class="form-group">
            <label for="ins-age" class="form-label">Current Age (years)</label>
            <input id="ins-age" name="currentAgeYears" class="form-control" type="number" step="0.1" min="0"
                   value="${defAge}" data-csp-oninput="${sealDelegatedAction`ViewInsulationAging._updatePreview()`}" placeholder="Auto-calc">
          </div>
          <div class="form-group">
            <label for="ins-design" class="form-label">Design Life (years)</label>
            <input id="ins-design" name="designLifeYears" class="form-control" type="number" min="1" value="40"
                   data-csp-oninput="${sealDelegatedAction`ViewInsulationAging._updatePreview()`}">
          </div>
        </div>

        <div class="csp-style-02c5db5b66">
          <div class="form-group">
            <label for="ins-dp" class="form-label">Degree of Polymerization (DP)</label>
            <input id="ins-dp" name="degreeOfPolymerization" class="form-control" type="number" min="0" max="1200"
                   value="800" data-csp-oninput="${sealDelegatedAction`ViewInsulationAging._updatePreview()`}">
            <div class="csp-style-f1bfe81811">Fresh≈1000 · EOL≤200</div>
          </div>
          <div class="form-group">
            <label for="ins-furan" class="form-label">Furan Content (ppb)</label>
            <input id="ins-furan" name="furanContentPpb" class="form-control" type="number" min="0" value="50"
                   data-csp-oninput="${sealDelegatedAction`ViewInsulationAging._updatePreview()`}">
          </div>
          <div class="form-group">
            <label for="ins-moisture" class="form-label">Moisture (%)</label>
            <input id="ins-moisture" name="moisturePercent" class="form-control" type="number" step="0.01"
                   min="0" max="10" value="0.5" data-csp-oninput="${sealDelegatedAction`ViewInsulationAging._updatePreview()`}">
          </div>
        </div>

        <div class="csp-style-02c5db5b66">
          <div class="form-group">
            <label for="ins-hs" class="form-label">Rated Hotspot Temp (°C)</label>
            <input id="ins-hs" name="hotspotTempC" class="form-control" type="number" min="-40" max="200" value="98"
                   data-csp-oninput="${sealDelegatedAction`ViewInsulationAging._updatePreview()`}">
          </div>
          <div class="form-group">
            <label for="ins-load" class="form-label">Avg Load Factor (0–1)</label>
            <input id="ins-load" name="avgLoadFactor" class="form-control" type="number" step="0.01"
                   min="0" max="1.5" value="0.8" data-csp-oninput="${sealDelegatedAction`ViewInsulationAging._updatePreview()`}">
          </div>
          <div class="form-group">
            <label for="insulationaging-coolingType-1" class="form-label">Cooling Type</label>
            <select name="coolingType" class="form-control" id="insulationaging-coolingType-1">
              ${COOLING_TYPES.map(c => `<option value="${c}">${c}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="csp-style-f1117a4a4f">
          <div class="form-group">
            <label for="insulationaging-oilConditionScore-2" class="form-label">Oil Condition Score (1–10)</label>
            <input name="oilConditionScore" class="form-control" type="number" min="1" max="10" value="8" id="insulationaging-oilConditionScore-2">
          </div>
          <div class="form-group">
            <label for="insulationaging-windingConditionScore-3" class="form-label">Winding Condition Score (1–10)</label>
            <input name="windingConditionScore" class="form-control" type="number" min="1" max="10" value="8" id="insulationaging-windingConditionScore-3">
          </div>
        </div>

        <div class="form-group">
          <label for="insulationaging-notes-4" class="form-label">Notes</label>
          <textarea name="notes" class="form-control" rows="2" placeholder="Additional observations…" id="insulationaging-notes-4"></textarea>
        </div>

        <!-- Live calculation preview -->
        <div class="csp-style-2995df9e2a" id="ins-preview-box"
            >
          <div class="csp-style-7423ec29aa">Arrhenius Calculation Preview</div>
          <div class="csp-style-9b97369282" id="ins-preview-content">
            <div><div class="csp-style-348c0afd7f">FAA Factor</div>
              <div class="csp-style-e3ec02ace9" id="ins-prev-faa">—</div></div>
            <div><div class="csp-style-348c0afd7f">Equiv. Aging (yr)</div>
              <div class="csp-style-e3ec02ace9" id="ins-prev-ea">—</div></div>
            <div><div class="csp-style-348c0afd7f">Remaining (yr)</div>
              <div class="csp-style-e3ec02ace9" id="ins-prev-rl">—</div></div>
            <div><div class="csp-style-348c0afd7f">Condition</div>
              <div class="csp-style-e3ec02ace9" id="ins-prev-cond">—</div></div>
          </div>
        </div>

        <div class="csp-style-46a6a80a1f">
          <button type="button" class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Assessment</button>
        </div>
      </form>
    `, 'lg');

    // Attach submit handler
    document.getElementById('ins-form').addEventListener('submit', e => {
      e.preventDefault();
      createAssessment(new FormData(e.target), code, presetTransformerId);
    });

    // Run initial preview
    _updatePreview();
  }

  /* ── Live preview updater ────────────────────────────────────────────── */
  function _updateAge() {
    const commEl = document.getElementById('ins-comm');
    const ageEl  = document.getElementById('ins-age');
    if (!commEl || !ageEl || !commEl.value) return;
    ageEl.value = yearsAgo(commEl.value).toFixed(1);
  }

  function _updatePreview() {
    const g = id => {
      const el = document.getElementById(id);
      return el ? el.value : '';
    };
    const num = (id, def) => { const v = parseFloat(g(id)); return Number.isNaN(v) ? def : v; };
    const hotspot = Number(g('ins-hs'));
    const load = Number(g('ins-load'));
    if (!Number.isFinite(hotspot) || hotspot < -40 || hotspot > 200 || !Number.isFinite(load) || load < 0 || load > 1.5) {
      ['ins-prev-faa', 'ins-prev-ea', 'ins-prev-rl', 'ins-prev-cond'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = 'Invalid input';
      });
      return;
    }
    const result = _calcLife({
      hotspotTempC:           hotspot,
      avgLoadFactor:          load,
      currentAgeYears:        parseFloat(g('ins-age'))       || 0,
      designLifeYears:        parseFloat(g('ins-design'))    || 40,
      degreeOfPolymerization: num('ins-dp', 800),
      moisturePercent:        num('ins-moisture', 0.5),
      furanContentPpb:        num('ins-furan', 50),
    });

    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    set('ins-prev-faa',  result.FAA);
    set('ins-prev-ea',   result.equivalentAging);
    set('ins-prev-rl',   result.remainingLifeYears);

    const condEl = document.getElementById('ins-prev-cond');
    if (condEl) {
      condEl.textContent = result.condition;
      condEl.style.color = conditionColor(result.condition);
    }
  }

  /* ── Create assessment ───────────────────────────────────────────────── */
  function createAssessment(fd, code, returnTransformerId) {
    const u   = Auth.currentUser();
    const tid = fd.get('transformerId');
    if (!tid) { toast('Select a transformer', 'error'); return; }

    const num = (name, def) => { const v = parseFloat(fd.get(name)); return Number.isNaN(v) ? def : v; };
    const commDate     = fd.get('commissioningDate') || null;
    const assessedDate = fd.get('assessedDate');
    const ageInput     = parseFloat(fd.get('currentAgeYears'));
    if (!commDate && Number.isNaN(ageInput)) { toast('Enter a commissioning date or the current age', 'error'); return; }
    if (commDate && assessedDate && commDate > assessedDate) { toast('Commissioning date cannot be after the assessment date', 'error'); return; }
    if (Number.isNaN(parseFloat(fd.get('degreeOfPolymerization')))) { toast('Enter the measured degree of polymerization', 'error'); return; }
    const ageYears   = commDate
      ? Math.max(0, parseFloat(((new Date(assessedDate || Date.now()).getTime() - new Date(commDate).getTime()) / (1000 * 60 * 60 * 24 * 365.25)).toFixed(1)))
      : Math.max(0, ageInput);

    const calcParams = {
      hotspotTempC:           Number(fd.get('hotspotTempC')),
      avgLoadFactor:          num('avgLoadFactor', 0.8),
      currentAgeYears:        ageYears,
      designLifeYears:        parseFloat(fd.get('designLifeYears'))        || 40,
      degreeOfPolymerization: num('degreeOfPolymerization', 800),
      moisturePercent:        num('moisturePercent', 0.5),
      furanContentPpb:        num('furanContentPpb', 50),
    };

    if (!Number.isFinite(calcParams.hotspotTempC) || calcParams.hotspotTempC < -40 || calcParams.hotspotTempC > 200 ||
        !Number.isFinite(calcParams.avgLoadFactor) || calcParams.avgLoadFactor < 0 || calcParams.avgLoadFactor > 1.5) {
      toast('Hotspot must be -40 to 200°C and load factor 0 to 1.5', 'error');
      return;
    }

    const calc = _calcLife(calcParams);

    const rec = DB.insert('insulationAssessments', {
      assessmentCode:              code,
      transformerId:               tid,
      assessedById:                u.id,
      assessedDate:                fd.get('assessedDate'),
      designLifeYears:             calcParams.designLifeYears,
      commissioningDate:           commDate,
      currentAgeYears:             ageYears,
      degreeOfPolymerization:      calcParams.degreeOfPolymerization,
      furanContentPpb:             calcParams.furanContentPpb,
      moisturePercent:             calcParams.moisturePercent,
      hotspotTempC:                calcParams.hotspotTempC,
      avgLoadFactor:               calcParams.avgLoadFactor,
      coolingType:                 fd.get('coolingType') || 'ONAN',
      oilConditionScore:           parseFloat(fd.get('oilConditionScore'))     || null,
      windingConditionScore:       parseFloat(fd.get('windingConditionScore')) || null,
      equivalentAging:             calc.equivalentAging,
      estimatedRemainingLifeYears: calc.remainingLifeYears,
      remainingLifePct:            calc.remainingLifePct,
      condition:                   calc.condition,
      recommendedAction:           calc.recommendedAction,
      notes:                       fd.get('notes') || '',
      createdAt:                   now(),
      updatedAt:                   now(),
    });

    DB.audit(u.id, 'InsulationAssessment', rec.id, 'CREATE', null, rec);
    Modal.close();
    toast(`Assessment ${code} saved — condition: ${calc.condition}`, 'success');
    render(returnTransformerId || tid);
  }

  /* ── Delete assessment ───────────────────────────────────────────────── */
  function deleteAssessment(assessmentId, transformerId) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete assessments', 'danger'); return; }
    const a = allAssessments().find(x => x.id === assessmentId);
    if (!a) { toast('Assessment not found', 'danger'); return; }
    Modal.confirmDanger('Delete Insulation Assessment', `Delete insulation assessment ${a.assessmentCode}? This cannot be undone.`, () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'InsulationAssessment', assessmentId, 'DELETE', a, null);
      DB.delete('insulationAssessments', assessmentId);
      toast(`Assessment ${a.assessmentCode} deleted`, 'success');
      render(transformerId || a.transformerId);
    });
  }

  /* ── Public API ──────────────────────────────────────────────────────── */
  return {
    render,
    openAddModal,
    createAssessment,
    deleteAssessment,
    _calcLife,
    _updatePreview,
    _updateAge,
  };
})();
