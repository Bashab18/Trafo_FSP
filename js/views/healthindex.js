/**
 * views/healthindex.js — Transformer Health Index
 *
 * Computes a composite 0–100 health score for each transformer from
 * six diagnostic sub-scores: DGA (25 pts), BDV (20 pts), Insulation
 * Resistance (20 pts), Moisture (15 pts), Visual Inspection (10 pts),
 * and Load History (10 pts). Scores are stored as snapshots so trends
 * can be visualised over time.
 *
 * Table: healthSnapshots
 * Fields: id, transformerId, snapshotDate, computedScore, scoreBreakdown
 *         (JSON), recommendation, riskLevel, computedById, createdAt, updatedAt
 */

const ViewHealthIndex = (() => {

  /* ── Risk level meta ─────────────────────────────────────────────────── */
  const RISK_META = {
    HEALTHY:  { color: 'var(--color-success)', cls: 'badge-success', label: 'HEALTHY',  min: 85 },
    LOW:      { color: '#22c55e',              cls: 'badge-success', label: 'LOW',       min: 70 },
    MEDIUM:   { color: '#f59e0b',              cls: 'badge-warning', label: 'MEDIUM',    min: 50 },
    HIGH:     { color: '#f97316',              cls: 'badge-warning', label: 'HIGH',      min: 30 },
    CRITICAL: { color: 'var(--color-danger)',  cls: 'badge-danger',  label: 'CRITICAL',  min: 0  },
  };

  function riskFromScore(score) {
    if (score >= 85) return 'HEALTHY';
    if (score >= 70) return 'LOW';
    if (score >= 50) return 'MEDIUM';
    if (score >= 30) return 'HIGH';
    return 'CRITICAL';
  }

  function riskMeta(riskLevel) {
    return RISK_META[riskLevel] || RISK_META.CRITICAL;
  }

  function riskBadge(riskLevel) {
    const m = riskMeta(riskLevel);
    return `<span class="badge ${m.cls}">${m.label}</span>`;
  }

  /* ── Date helpers ────────────────────────────────────────────────────── */
  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  function fmtD(dateStr) {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  }

  /* ── Data helpers ────────────────────────────────────────────────────── */
  function allSnapshots() {
    return DB.all('healthSnapshots').slice().sort((a, b) => String(b.snapshotDate || '').localeCompare(String(a.snapshotDate || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  function snapshotsByTransformer(tid) {
    return DB.filter('healthSnapshots', s => s.transformerId === tid)
      .sort((a, b) => String(b.snapshotDate || '').localeCompare(String(a.snapshotDate || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  function latestSnapshot(tid) {
    return snapshotsByTransformer(tid)[0] || null;
  }

  /* Latest DGA reading for a transformer */
  function latestDga(tid) {
    return DB.filter('dgaReadings', r => r.transformerId === tid)
      .sort((a, b) => String(b.sampledAt || b.recordedAt || '').localeCompare(String(a.sampledAt || a.recordedAt || '')))[0] || null;
  }

  /* Latest oil SAMPLE for a transformer */
  function latestOilSample(tid) {
    return DB.filter('oilLog', e => e.transformerId === tid && e.entryType === 'SAMPLE')
      .sort((a, b) => String(b.recordedAt || '').localeCompare(String(a.recordedAt || '')))[0] || null;
  }

  /* ── Scoring logic ───────────────────────────────────────────────────── */

  /** DGA component score (0–25) from TDCG ppm */
  function scoreDga(tdcg) {
    if (tdcg == null) return { score: 15, details: 'No DGA data (neutral)' };
    const v = parseFloat(tdcg);
    let score;
    if (v < 720)        score = 25;
    else if (v < 1920)  score = 18;
    else if (v < 4630)  score = 10;
    else                score = 0;
    return { score, details: `TDCG ${v} ppm` };
  }

  /** BDV component score (0–20) from kV */
  function scoreBdv(bdvKv) {
    if (bdvKv == null) return { score: 12, details: 'No BDV data (neutral)' };
    const v = parseFloat(bdvKv);
    let score;
    if (v >= 60)       score = 20;
    else if (v >= 50)  score = 16;
    else if (v >= 40)  score = 10;
    else if (v >= 30)  score = 5;
    else               score = 0;
    return { score, details: `BDV ${v} kV` };
  }

  /** Insulation Resistance component score (0–20) from GΩ */
  function scoreIR(irGohm) {
    if (irGohm == null || irGohm === '') return { score: 0, details: 'IR not measured' };
    const v = parseFloat(irGohm);
    let score;
    if (v > 10)      score = 20;
    else if (v >= 5) score = 15;
    else if (v >= 1) score = 8;
    else             score = 0;
    return { score, details: `IR ${v} GΩ` };
  }

  /** Moisture component score (0–15) from ppm */
  function scoreMoisture(ppm) {
    if (ppm == null) return { score: 8, details: 'No moisture data (neutral)' };
    const v = parseFloat(ppm);
    let score;
    if (v < 10)       score = 15;
    else if (v <= 20) score = 10;
    else if (v <= 35) score = 5;
    else              score = 0;
    return { score, details: `${v} ppm` };
  }

  /** Visual Inspection component score (0–10) */
  function scoreVisual(value) {
    const map = { NO_DEFECTS: 10, MINOR_ISSUES: 7, MODERATE_ISSUES: 4, MAJOR_ISSUES: 0 };
    const score = map[value] != null ? map[value] : 5;
    const label = value ? value.replace(/_/g, ' ') : 'Not assessed';
    return { score, details: label };
  }

  /** Load History component score (0–10) */
  function scoreLoad(value) {
    const map = { WITHIN_RATING: 10, OCCASIONALLY_OVERLOADED: 6, FREQUENTLY_OVERLOADED: 2, UNKNOWN: 5 };
    const score = map[value] != null ? map[value] : 5;
    const label = value ? value.replace(/_/g, ' ') : 'Unknown';
    return { score, details: label };
  }

  /**
   * _computeScore — pure function
   * Returns { breakdown, totalScore, riskLevel }
   */
  function _computeScore(irGohm, visualInspection, loadHistory, transformerId) {
    const dga      = latestDga(transformerId);
    const oil      = latestOilSample(transformerId);

    const dgaComp      = scoreDga(dga ? dga.tdcg : null);
    const bdvComp      = scoreBdv(oil ? oil.bdvKv : null);
    const irComp       = scoreIR(irGohm);
    const moistComp    = scoreMoisture(oil ? oil.moisturePpm : null);
    const visualComp   = scoreVisual(visualInspection);
    const loadComp     = scoreLoad(loadHistory);

    const breakdown = {
      dga:                 { score: dgaComp.score,    weight: 25, details: dgaComp.details },
      bdv:                 { score: bdvComp.score,    weight: 20, details: bdvComp.details },
      insulationResistance:{ score: irComp.score,     weight: 20, details: irComp.details  },
      moisture:            { score: moistComp.score,  weight: 15, details: moistComp.details },
      visualInspection:    { score: visualComp.score, weight: 10, details: visualComp.details },
      loadHistory:         { score: loadComp.score,   weight: 10, details: loadComp.details },
    };

    const totalScore = Object.values(breakdown).reduce((sum, c) => sum + c.score, 0);
    const risk = riskFromScore(totalScore);

    return { breakdown, totalScore, riskLevel: risk };
  }

  /* ── Health gauge SVG (semicircle, 200×110) ──────────────────────────── */
  function buildGauge(score, riskLevel) {
    const meta   = riskMeta(riskLevel);
    const color  = meta.color;
    const cx = 100, cy = 100, r = 80;
    const strokeW = 16;

    // Semicircle: from 180° to 0° (left to right along the top)
    // Arc length for score fraction of 180°
    const circumference = Math.PI * r; // half circle
    const fraction = Math.max(0, Math.min(score, 100)) / 100;
    const arcLen = fraction * circumference;
    const gap    = circumference - arcLen;

    // We draw the semicircle using stroke-dasharray on a path
    // Path: arc from (-r,0) to (r,0) through the top
    const pathD = `M ${cx - r},${cy} A ${r},${r} 0 0,1 ${cx + r},${cy}`;

    return `
      <svg width="200" height="110" viewBox="0 0 200 110" style="display:block;margin:0 auto;overflow:visible">
        <!-- Grey background arc -->
        <path d="${pathD}"
              fill="none"
              stroke="var(--color-border)"
              stroke-width="${strokeW}"
              stroke-linecap="round"/>
        <!-- Coloured score arc -->
        <path d="${pathD}"
              fill="none"
              stroke="${color}"
              stroke-width="${strokeW}"
              stroke-linecap="round"
              stroke-dasharray="${arcLen.toFixed(2)} ${(circumference + 10).toFixed(2)}"
              stroke-dashoffset="0"/>
        <!-- Score number -->
        <text x="${cx}" y="${cy - 10}"
              text-anchor="middle"
              font-size="32"
              font-weight="700"
              fill="${color}"
              font-family="inherit">${score}</text>
        <!-- /100 label -->
        <text x="${cx}" y="${cy + 12}"
              text-anchor="middle"
              font-size="11"
              fill="var(--color-text-muted)"
              font-family="inherit">/ 100</text>
        <!-- Risk level label -->
        <text x="${cx}" y="${cy + 30}"
              text-anchor="middle"
              font-size="12"
              font-weight="600"
              fill="${color}"
              font-family="inherit">${riskLevel}</text>
      </svg>`;
  }

  /* ── Trend sparkline (last 5 snapshots, 180×40 inline SVG) ──────────── */
  function buildSparkline(snapshots) {
    const data = snapshots.slice(0, 5).reverse(); // oldest-first for L→R
    if (data.length < 2) {
      return `<div style="font-size:.82rem;color:var(--color-text-muted);padding:.5rem 0">Not enough data for trend (need ≥ 2 assessments)</div>`;
    }

    const W = 180, H = 40;
    const padX = 8, padY = 6;
    const chartW = W - padX * 2;
    const chartH = H - padY * 2;

    const xPt = i => padX + (i / (data.length - 1)) * chartW;
    const yPt = v => padY + chartH - (v / 100) * chartH;

    const points = data.map((s, i) => `${xPt(i).toFixed(1)},${yPt(s.computedScore).toFixed(1)}`).join(' ');

    const dots = data.map((s, i) => {
      const m = riskMeta(s.riskLevel);
      return `<circle cx="${xPt(i).toFixed(1)}" cy="${yPt(s.computedScore).toFixed(1)}" r="3.5"
        fill="${m.color}" stroke="#fff" stroke-width="1.5">
        <title>${fmtD(s.snapshotDate)}: ${s.computedScore} (${s.riskLevel})</title>
      </circle>`;
    }).join('');

    return `
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block;overflow:visible">
        <polyline points="${points}" fill="none" stroke="var(--color-primary)" stroke-width="1.8"
          stroke-linejoin="round" stroke-linecap="round"/>
        ${dots}
      </svg>`;
  }

  /* ── Score breakdown bar (for the assessment detail table) ───────────── */
  function scoreBar(score, max) {
    const pct = max > 0 ? (score / max) * 100 : 0;
    const color = pct >= 80 ? 'var(--color-success)' : pct >= 50 ? '#f59e0b' : 'var(--color-danger)';
    return `
      <div style="display:flex;align-items:center;gap:.5rem">
        <div style="flex:1;height:8px;background:var(--color-border);border-radius:4px;overflow:hidden">
          <div style="width:${pct.toFixed(1)}%;height:100%;background:${color};border-radius:4px"></div>
        </div>
        <span style="font-size:.78rem;color:var(--color-text-muted);min-width:3rem;text-align:right">${score} / ${max}</span>
      </div>`;
  }

  /* ── Mini health bar (for fleet overview) ────────────────────────────── */
  function miniHealthBar(score) {
    if (score == null) return `<span style="color:var(--color-text-muted)">—</span>`;
    const m = riskMeta(riskFromScore(score));
    const pct = Math.max(0, Math.min(score, 100));
    return `
      <div style="display:flex;align-items:center;gap:.5rem">
        <div style="width:80px;height:7px;background:var(--color-border);border-radius:4px;overflow:hidden;flex-shrink:0">
          <div style="width:${pct}%;height:100%;background:${m.color};border-radius:4px"></div>
        </div>
        <span style="font-size:.8rem;font-weight:600;color:${m.color}">${score}</span>
      </div>`;
  }

  /* ── Render entry point ──────────────────────────────────────────────── */
  function render(transformerId) {
    if (transformerId) { renderForTransformer(transformerId); return; }
    renderFleetOverview();
  }

  /* ── Fleet overview ──────────────────────────────────────────────────── */
  function renderFleetOverview() {
    setBreadcrumb([{ label: 'Health Index' }]);
    const transformers = Transformers.all();

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Transformer Health Index</div>
          <div class="page-sub">Composite diagnostic health scores across all transformers</div>
        </div>
      </div>

      <div class="card" style="padding:0;overflow-x:auto">
        <table class="data-table">
          <thead>
            <tr>
              <th>Tag Number</th>
              <th>Serial No.</th>
              <th>MVA</th>
              <th>Health Score</th>
              <th>Risk Level</th>
              <th>Last Assessment</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${transformers.length === 0
              ? `<tr><td colspan="7"><div class="empty-state"><p>No transformers found</p></div></td></tr>`
              : transformers.map(t => {
                  const snap = latestSnapshot(t.id);
                  return `<tr>
                    <td class="font-medium" style="cursor:pointer;color:var(--color-primary)"
                        data-csp-onclick="ViewHealthIndex.render('${t.id}')">${t.tagNumber}</td>
                    <td class="font-mono" style="font-size:.82rem">${t.serialNumber}</td>
                    <td>${t.mvaRating} MVA</td>
                    <td style="min-width:140px">
                      ${snap ? miniHealthBar(snap.computedScore) : `<span style="color:var(--color-text-muted);font-size:.82rem">No assessment</span>`}
                    </td>
                    <td>
                      ${snap ? riskBadge(snap.riskLevel) : `<span style="color:var(--color-text-muted)">—</span>`}
                    </td>
                    <td style="font-size:.85rem">${snap ? fmtD(snap.snapshotDate) : `<span style="color:var(--color-text-muted)">—</span>`}</td>
                    <td>
                      <div style="display:flex;gap:.4rem;flex-wrap:wrap">
                        <button class="btn btn-sm btn-outline" data-csp-onclick="ViewHealthIndex.render('${t.id}')">View</button>
                        <button class="btn btn-sm btn-primary" data-csp-onclick="ViewHealthIndex.openAssessModal('${t.id}')">+ Assess</button>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  /* ── Single transformer health dashboard ─────────────────────────────── */
  function renderForTransformer(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const snapshots = snapshotsByTransformer(transformerId);
    const latest    = snapshots[0] || null;
    const isAdmin   = Auth.can(['ADMIN']);

    setBreadcrumb([
      { label: 'Health Index', href: '/healthindex' },
      { label: t.tagNumber },
    ]);

    const breakdownTableRows = latest
      ? Object.entries(latest.scoreBreakdown || {}).map(([key, comp]) => {
          const label = key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
          return `<tr>
            <td style="font-size:.88rem">${label}</td>
            <td style="font-size:.85rem;color:var(--color-text-muted)">${comp.details || '—'}</td>
            <td style="min-width:160px">${scoreBar(comp.score, comp.weight)}</td>
          </tr>`;
        }).join('')
      : '';

    const latestOil = latestOilSample(transformerId);
    const latestDg  = latestDga(transformerId);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Health Index — ${t.tagNumber}</div>
          <div class="page-sub">${t.serialNumber} · ${t.mvaRating} MVA</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" data-csp-onclick="ViewHealthIndex.openAssessModal('${t.id}')">+ New Assessment</button>
        </div>
      </div>

      ${latest ? `
      <!-- Gauge + summary row -->
      <div style="display:grid;grid-template-columns:220px 1fr;gap:1.25rem;margin-bottom:1.25rem;align-items:start">
        <div class="card" style="padding:1.25rem;text-align:center">
          ${buildGauge(latest.computedScore, latest.riskLevel)}
          <div style="margin-top:.75rem;font-size:.78rem;color:var(--color-text-muted)">
            Last assessed ${fmtD(latest.snapshotDate)}
          </div>
        </div>
        <div class="card" style="padding:1.25rem">
          <div style="font-size:.8rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:.75rem">Score Breakdown</div>
          <table style="width:100%;border-collapse:collapse">
            <thead>
              <tr>
                <th style="text-align:left;font-size:.78rem;color:var(--color-text-muted);padding-bottom:.4rem;font-weight:500">Component</th>
                <th style="text-align:left;font-size:.78rem;color:var(--color-text-muted);padding-bottom:.4rem;font-weight:500">Source Value</th>
                <th style="text-align:left;font-size:.78rem;color:var(--color-text-muted);padding-bottom:.4rem;font-weight:500">Score</th>
              </tr>
            </thead>
            <tbody>${breakdownTableRows}</tbody>
          </table>
        </div>
      </div>

      <!-- Recommendation -->
      ${latest.recommendation ? `
      <div class="alert alert-info" style="margin-bottom:1.25rem">
        <strong>Recommendation:</strong> ${esc(latest.recommendation)}
      </div>` : ''}

      <!-- Latest values used -->
      <div class="card" style="margin-bottom:1.25rem">
        <div class="card-header" style="padding:.85rem 1rem"><h3 style="font-size:.9rem;margin:0">Latest Diagnostic Values Used</h3></div>
        <div class="card-body" style="padding:.85rem 1rem">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.75rem">
            <div>
              <div style="font-size:.72rem;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:.04em">TDCG (DGA)</div>
              <div style="font-weight:600;font-size:.95rem">${latestDg ? `${latestDg.tdcg} ppm` : '—'}</div>
            </div>
            <div>
              <div style="font-size:.72rem;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:.04em">BDV (Oil)</div>
              <div style="font-weight:600;font-size:.95rem">${latestOil && latestOil.bdvKv != null ? `${latestOil.bdvKv} kV` : '—'}</div>
            </div>
            <div>
              <div style="font-size:.72rem;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:.04em">Moisture (Oil)</div>
              <div style="font-weight:600;font-size:.95rem">${latestOil && latestOil.moisturePpm != null ? `${latestOil.moisturePpm} ppm` : '—'}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Trend sparkline -->
      <div class="card" style="margin-bottom:1.25rem">
        <div class="card-header" style="padding:.85rem 1rem"><h3 style="font-size:.9rem;margin:0">Score Trend (Last 5 Assessments)</h3></div>
        <div class="card-body" style="padding:.85rem 1rem">
          ${buildSparkline(snapshots)}
        </div>
      </div>
      ` : `
      <div class="empty-state">
        <p>No health assessments recorded for this transformer yet.</p>
        <button class="btn btn-primary" style="margin-top:.75rem" data-csp-onclick="ViewHealthIndex.openAssessModal('${t.id}')">+ New Assessment</button>
      </div>
      `}

      <!-- All snapshots history table -->
      ${snapshots.length > 0 ? `
      <div class="card">
        <div class="card-header" style="padding:.85rem 1rem">
          <h3 style="font-size:.9rem;margin:0">Assessment History (${snapshots.length})</h3>
        </div>
        <div style="overflow-x:auto">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Score</th>
                <th>Risk Level</th>
                <th>Recommendation</th>
                ${isAdmin ? '<th></th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${snapshots.map(s => `
                <tr>
                  <td style="font-size:.85rem">${fmtD(s.snapshotDate)}</td>
                  <td>
                    <span style="font-weight:700;color:${riskMeta(s.riskLevel).color}">${s.computedScore}</span>
                    <span style="font-size:.75rem;color:var(--color-text-muted)">&nbsp;/ 100</span>
                  </td>
                  <td>${riskBadge(s.riskLevel)}</td>
                  <td style="font-size:.83rem;max-width:260px;white-space:normal">
                    ${s.recommendation ? esc(s.recommendation) : `<span style="color:var(--color-text-muted)">—</span>`}
                  </td>
                  ${isAdmin ? `<td><button class="btn btn-sm btn-danger" data-csp-onclick="ViewHealthIndex.deleteSnapshot('${s.id}','${t.id}')">Delete</button></td>` : ''}
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
      ` : ''}
    `);
  }

  /* ── Assessment modal ────────────────────────────────────────────────── */
  function openAssessModal(transformerId) {
    const t = Transformers.find(transformerId);
    if (!t) { toast('Transformer not found', 'danger'); return; }

    const dga    = latestDga(transformerId);
    const oil    = latestOilSample(transformerId);

    const dgaComp   = scoreDga(dga ? dga.tdcg : null);
    const bdvComp   = scoreBdv(oil ? oil.bdvKv : null);
    const moistComp = scoreMoisture(oil ? oil.moisturePpm : null);

    // Initial preview score using neutral/default manual values
    const initScore = dgaComp.score + bdvComp.score + moistComp.score + scoreIR('').score + scoreVisual('NO_DEFECTS').score + scoreLoad('WITHIN_RATING').score;

    Modal.open(`Health Assessment — ${t.tagNumber}`, `
      <form id="hi-assess-form">

        <!-- Auto-computed section -->
        <div style="background:var(--color-bg-alt);border:1px solid var(--color-border-light);border-radius:8px;padding:.85rem 1rem;margin-bottom:1rem">
          <div style="font-size:.75rem;font-weight:600;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:.6rem">Auto-Read from Diagnostic Data (Read-Only)</div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:.6rem">
            <div>
              <div style="font-size:.75rem;color:var(--color-text-muted)">DGA Score (25 pts)</div>
              <div style="font-weight:700;font-size:1.1rem">${dgaComp.score}</div>
              <div style="font-size:.72rem;color:var(--color-text-muted)">${dgaComp.details}</div>
            </div>
            <div>
              <div style="font-size:.75rem;color:var(--color-text-muted)">BDV Score (20 pts)</div>
              <div style="font-weight:700;font-size:1.1rem">${bdvComp.score}</div>
              <div style="font-size:.72rem;color:var(--color-text-muted)">${bdvComp.details}</div>
            </div>
            <div>
              <div style="font-size:.75rem;color:var(--color-text-muted)">Moisture Score (15 pts)</div>
              <div style="font-weight:700;font-size:1.1rem">${moistComp.score}</div>
              <div style="font-size:.72rem;color:var(--color-text-muted)">${moistComp.details}</div>
            </div>
          </div>
        </div>

        <!-- Manual inputs -->
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
          <div class="form-group">
            <label for="hi-ir" class="form-label">Insulation Resistance (GΩ) *</label>
            <input id="hi-ir" class="form-control" type="number" step="0.01" min="0" placeholder="e.g. 8.5" required
              data-csp-oninput="ViewHealthIndex._updatePreview('${transformerId}')">
          </div>
          <div class="form-group">
            <label for="hi-date" class="form-label">Assessment Date *</label>
            <input id="hi-date" class="form-control" type="date" value="${today()}" required>
          </div>
        </div>

        <div class="form-group">
          <label for="hi-visual" class="form-label">Visual Inspection Result *</label>
          <select id="hi-visual" class="form-control" required data-csp-oninput="ViewHealthIndex._updatePreview('${transformerId}')">
            <option value="NO_DEFECTS">No defects found (10 pts)</option>
            <option value="MINOR_ISSUES">Minor issues (7 pts)</option>
            <option value="MODERATE_ISSUES">Moderate issues (4 pts)</option>
            <option value="MAJOR_ISSUES">Major issues (0 pts)</option>
          </select>
        </div>

        <div class="form-group">
          <label for="hi-load" class="form-label">Load History *</label>
          <select id="hi-load" class="form-control" required data-csp-oninput="ViewHealthIndex._updatePreview('${transformerId}')">
            <option value="WITHIN_RATING">Operating within rating (10 pts)</option>
            <option value="OCCASIONALLY_OVERLOADED">Occasionally overloaded (6 pts)</option>
            <option value="FREQUENTLY_OVERLOADED">Frequently overloaded (2 pts)</option>
            <option value="UNKNOWN">Unknown (5 pts)</option>
          </select>
        </div>

        <div class="form-group">
          <label for="hi-rec" class="form-label">Recommendation</label>
          <textarea id="hi-rec" class="form-control" rows="3" placeholder="Actions recommended based on assessment…"></textarea>
        </div>

        <!-- Live score preview -->
        <div style="border:1px solid var(--color-border);border-radius:8px;padding:.85rem 1rem;margin-bottom:1rem;display:flex;align-items:center;gap:1rem">
          <div style="font-size:.82rem;color:var(--color-text-muted)">Computed Score Preview</div>
          <div style="font-size:1.6rem;font-weight:700" id="hi-preview">${initScore}</div>
          <div style="font-size:.82rem;color:var(--color-text-muted)">/ 100</div>
        </div>

        <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
          <button type="button" class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Assessment</button>
        </div>
      </form>
    `, 'lg');

    document.getElementById('hi-assess-form').addEventListener('submit', e => {
      e.preventDefault();
      createSnapshot(transformerId);
    });
  }

  /* ── Live preview updater (called by oninput) ────────────────────────── */
  function _updatePreview(transformerId) {
    const ir     = document.getElementById('hi-ir')?.value;
    const visual = document.getElementById('hi-visual')?.value;
    const load   = document.getElementById('hi-load')?.value;
    const preview = document.getElementById('hi-preview');
    if (!preview) return;

    const { totalScore } = _computeScore(ir, visual, load, transformerId);
    preview.textContent = totalScore;
    const m = riskMeta(riskFromScore(totalScore));
    preview.style.color = m.color;
  }

  /* ── Create snapshot ─────────────────────────────────────────────────── */
  function createSnapshot(transformerId) {
    const ir     = document.getElementById('hi-ir')?.value;
    const visual = document.getElementById('hi-visual')?.value;
    const load   = document.getElementById('hi-load')?.value;
    const rec    = document.getElementById('hi-rec')?.value?.trim() || null;
    const date   = document.getElementById('hi-date')?.value;

    if (!ir || !visual || !load || !date) {
      toast('Fill all required fields', 'error');
      return;
    }

    const { breakdown, totalScore, riskLevel } = _computeScore(ir, visual, load, transformerId);
    const u   = Auth.currentUser();
    const now = new Date().toISOString();

    const rec2 = DB.insert('healthSnapshots', {
      transformerId,
      snapshotDate:    date,
      computedScore:   totalScore,
      scoreBreakdown:  breakdown,
      recommendation:  rec,
      riskLevel,
      computedById:    u.id,
      createdAt:       now,
      updatedAt:       now,
    });

    DB.audit(u.id, 'HealthIndex', rec2.id, 'CREATE', null, rec2);
    Modal.close();
    toast('Health assessment saved ✓', 'success');
    renderForTransformer(transformerId);
  }

  /* ── Delete snapshot ─────────────────────────────────────────────────── */
  function deleteSnapshot(snapshotId, transformerId) {
    if (!Auth.can(['ADMIN'])) { toast('Only admins can delete assessments', 'danger'); return; }
    const s = DB.find('healthSnapshots', snapshotId);
    if (!s) { toast('Assessment not found', 'danger'); return; }

    Modal.confirmDanger('Delete Health Assessment', `Delete health assessment from ${fmtD(s.snapshotDate)} (score: ${s.computedScore})? This cannot be undone.`, () => {
      const u = Auth.currentUser();
      DB.audit(u.id, 'HealthIndex', snapshotId, 'DELETE', s, null);
      DB.delete('healthSnapshots', snapshotId);
      toast('Assessment deleted', 'success');
      renderForTransformer(transformerId || s.transformerId);
    });
  }

  return {
    render,
    openAssessModal,
    createSnapshot,
    deleteSnapshot,
    _computeScore,
    _updatePreview,
  };
})();
