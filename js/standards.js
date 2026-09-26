/**
 * standards.js — Acceptance-criteria engine encoded from the site's own
 * standards library (values transcribed from the licensed documents):
 *
 *   IEEE Std C57.104-2008  Table 1 (dissolved-gas condition limits),
 *                          Table 3 (TDCG rate → sampling interval / action)
 *   IEC 60422:2005         Table 2 (equipment categories),
 *                          Table 5 (in-service oil limits by category)
 *   IEC 60599              Basic gas-ratio fault classification
 *
 * Loaded eagerly (before views); consumed by DGA, Oil Quality and test views.
 */

const TransformerStandards = (() => {

  /* ── IEC 60422:2005 §8 Table 2 — equipment category from system voltage ── */
  function oilCategory(kv) {
    if (kv == null || isNaN(kv)) return 'B';         // conservative default
    if (kv >= 400) return 'O';
    if (kv > 170)  return 'A';
    if (kv > 72.5) return 'B';
    return 'C';
  }
  const CATEGORY_LABELS = {
    O: 'Category O — ≥ 400 kV', A: 'Category A — >170 kV to <400 kV',
    B: 'Category B — >72.5 kV to 170 kV', C: 'Category C — ≤ 72.5 kV',
  };

  /* ── IEC 60422:2005 Table 5 — in-service recommended action limits ──────
     Encoded per category: {good, fair} thresholds; beyond fair = POOR.
     dir HIGHER: good if ≥ good-limit · dir LOWER: good if ≤ good-limit. */
  const OIL_LIMITS = {
    bdvKv:   { label: 'Breakdown voltage', unit: 'kV', dir: 'HIGHER',
               O: { good: 60, fair: 50 }, A: { good: 60, fair: 50 },
               B: { good: 50, fair: 40 }, C: { good: 40, fair: 30 } },
    waterPpm:{ label: 'Water content (20 °C-corrected)', unit: 'mg/kg', dir: 'LOWER',
               O: { good: 5, fair: 10 }, A: { good: 5, fair: 10 },
               B: { good: 5, fair: 15 }, C: { good: 10, fair: 25 } },
    acidity: { label: 'Acidity', unit: 'mgKOH/g', dir: 'LOWER',
               O: { good: 0.10, fair: 0.15 }, A: { good: 0.10, fair: 0.15 },
               B: { good: 0.10, fair: 0.20 }, C: { good: 0.15, fair: 0.30 } },
    ddf90:   { label: 'Dissipation factor (90 °C)', unit: '', dir: 'LOWER',
               O: { good: 0.10, fair: 0.20 }, A: { good: 0.10, fair: 0.20 },
               B: { good: 0.10, fair: 0.50 }, C: { good: 0.10, fair: 0.50 } },
    /* IFT has no per-category table in 60422; §10/inhibitor rule uses 30 mN/m.
       Encoded as guide values, flagged as such in the label. */
    iftMnM:  { label: 'Interfacial tension (guide)', unit: 'mN/m', dir: 'HIGHER',
               O: { good: 30, fair: 25 }, A: { good: 30, fair: 25 },
               B: { good: 30, fair: 25 }, C: { good: 30, fair: 25 } },
  };

  function gradeOil(param, value, category) {
    const spec = OIL_LIMITS[param];
    if (!spec || value == null || isNaN(value)) return null;
    const lim = spec[category] || spec.B;
    if (spec.dir === 'HIGHER') {
      if (value > lim.good) return 'GOOD';
      if (value >= lim.fair) return 'FAIR';
      return 'POOR';
    }
    if (value < lim.good) return 'GOOD';
    if (value <= lim.fair) return 'FAIR';
    return 'POOR';
  }

  const OIL_ACTIONS = {   // condensed from Table 5 "Recommended action" column
    GOOD: 'Oil in normal condition — continue normal sampling.',
    FAIR: 'Deterioration detectable — shorten the sampling interval and check related parameters (water, particles, DDF/resistivity, acidity).',
    POOR: 'Abnormal deterioration — recondition or reclaim the oil (IEC 60422 §12), or replace if other tests indicate severe ageing.',
  };

  /** Assess a set of oil results against IEC 60422:2005 Table 5.
      values: {bdvKv, waterPpm, acidity, ddf90, iftMnM} (any subset). */
  function assessOil(values, kvOrCategory) {
    const category = typeof kvOrCategory === 'string' ? kvOrCategory : oilCategory(kvOrCategory);
    const params = {};
    let worst = null;
    const rank = { GOOD: 0, FAIR: 1, POOR: 2 };
    for (const [param, value] of Object.entries(values)) {
      const status = gradeOil(param, value, category);
      if (!status) continue;
      const spec = OIL_LIMITS[param], lim = spec[category] || spec.B;
      params[param] = { value, status, label: spec.label, unit: spec.unit,
                        limits: `${spec.dir === 'HIGHER' ? '>' : '<'}${lim.good} good · ${spec.dir === 'HIGHER' ? '≥' : '≤'}${lim.fair} fair` };
      if (!worst || rank[status] > rank[worst]) worst = status;
    }
    return {
      standard: 'IEC 60422:2005 Table 5',
      category, categoryLabel: CATEGORY_LABELS[category],
      params, overall: worst,
      action: worst ? OIL_ACTIONS[worst] : null,
    };
  }

  /* ── IEEE C57.104-2008 Table 1 — dissolved-gas condition limits (ppm) ───
     Condition = the HIGHEST condition reached by any individual gas or TDCG. */
  const DGA_TABLE1 = {
    h2:   [100, 700, 1800],   ch4: [120, 400, 1000],
    c2h2: [1, 9, 35],         c2h4: [50, 100, 200],
    c2h6: [65, 100, 150],     co:  [350, 570, 1400],
    co2:  [2500, 4000, 10000],
    tdcg: [720, 1920, 4630],
  };
  const GAS_LABELS = { h2:'H₂', ch4:'CH₄', c2h2:'C₂H₂', c2h4:'C₂H₄', c2h6:'C₂H₆', co:'CO', co2:'CO₂', tdcg:'TDCG' };

  function conditionOf(gasKey, ppm) {
    const t = DGA_TABLE1[gasKey];
    if (!t || ppm == null || isNaN(ppm)) return null;
    if (ppm <= t[0]) return 1;
    if (ppm <= t[1]) return 2;
    if (ppm <= t[2]) return 3;
    return 4;
  }

  /** Classify a sample per Table 1. g: {h2, ch4, c2h2, c2h4, c2h6, co, co2}. */
  function classifyDGA(g) {
    const tdcg = ['h2','ch4','c2h6','c2h4','c2h2','co']
      .reduce((s, k) => s + (parseFloat(g[k]) || 0), 0);       // CO2 excluded per note b
    const gases = {};
    let overall = 1, drivers = [];
    for (const k of Object.keys(DGA_TABLE1)) {
      const v = k === 'tdcg' ? tdcg : parseFloat(g[k]);
      const c = conditionOf(k, v);
      if (c == null) continue;
      gases[k] = { ppm: Math.round(v * 10) / 10, condition: c, label: GAS_LABELS[k] };
      if (c > overall) { overall = c; drivers = [k]; }
      else if (c === overall && c > 1) drivers.push(k);
    }
    return { standard: 'IEEE C57.104-2008 Table 1', tdcg: Math.round(tdcg), gases,
             condition: overall, drivers: drivers.map(k => GAS_LABELS[k]) };
  }

  /* ── IEEE C57.104-2008 Table 3 — actions from TDCG level + rate (ppm/day) ── */
  function dgaAction(condition, ratePerDay) {
    const r = (ratePerDay == null || isNaN(ratePerDay)) ? null : ratePerDay;
    const band = r == null ? null : (r > 30 ? 'HIGH' : r >= 10 ? 'MED' : 'LOW');
    const T = {
      4: { HIGH: ['Daily',    'Consider removal from service. Advise manufacturer.'],
           MED:  ['Daily',    'Consider removal from service. Advise manufacturer.'],
           LOW:  ['Weekly',   'Exercise extreme caution. Analyze individual gases. Plan outage. Advise manufacturer.'],
           NULL: ['Weekly',   'Exercise extreme caution. Analyze individual gases. Plan outage. Advise manufacturer.'] },
      3: { HIGH: ['Weekly',   'Exercise extreme caution. Analyze individual gases. Plan outage. Advise manufacturer.'],
           MED:  ['Weekly',   'Exercise extreme caution. Analyze individual gases. Plan outage.'],
           LOW:  ['Monthly',  'Exercise extreme caution. Analyze individual gases. Plan outage.'],
           NULL: ['Monthly',  'Exercise extreme caution. Analyze individual gases.'] },
      2: { HIGH: ['Monthly',  'Exercise caution. Analyze individual gases. Determine load dependence.'],
           MED:  ['Monthly',  'Exercise caution. Analyze individual gases. Determine load dependence.'],
           LOW:  ['Quarterly','Exercise caution. Analyze individual gases. Determine load dependence.'],
           NULL: ['Quarterly','Exercise caution. Analyze individual gases.'] },
      1: { HIGH: ['Monthly',  'Exercise caution. Analyze individual gases. Determine load dependence.'],
           MED:  ['Quarterly','Continue normal operation; watch the trend.'],
           LOW:  ['Annual',   'Continue normal operation.'],
           NULL: ['Annual',   'Continue normal operation.'] },
    };
    const row = T[condition] || T[1];
    const [interval, procedure] = row[band || 'NULL'];
    return { standard: 'IEEE C57.104-2008 Table 3', interval, procedure,
             rate: r == null ? null : Math.round(r * 10) / 10 };
  }

  /* ── IEC 60599 basic gas ratios → fault class ──────────────────────────── */
  function iecRatioFault(g) {
    const h2 = +g.h2 || 0, ch4 = +g.ch4 || 0, c2h2 = +g.c2h2 || 0,
          c2h4 = +g.c2h4 || 0, c2h6 = +g.c2h6 || 0;
    const total = h2 + ch4 + c2h2 + c2h4 + c2h6;
    if (total < 50) return { code: 'NS', label: 'Gas levels below significance — ratios not applied', r: null };
    const r1 = c2h4 ? c2h2 / c2h4 : 0;      // C2H2/C2H4
    const r2 = h2   ? ch4  / h2   : 0;      // CH4/H2
    const r3 = c2h6 ? c2h4 / c2h6 : 0;      // C2H4/C2H6
    let code = 'UNRESOLVED', label = 'Pattern does not match a single IEC 60599 class — use Duval methods and re-sample';
    if      (r1 < 0.1 && r2 < 0.1 && r3 < 0.2)              { code = 'PD'; label = 'Partial discharge (corona)'; }
    else if (r1 > 1   && r2 >= 0.1 && r2 <= 0.5 && r3 > 1)  { code = 'D1'; label = 'Low-energy discharge (sparking, tracking)'; }
    else if (r1 >= 0.6 && r1 <= 2.5 && r2 >= 0.1 && r2 <= 1 && r3 > 2) { code = 'D2'; label = 'High-energy discharge (arcing)'; }
    else if (r1 < 0.1 && r2 > 1 && r3 < 1)                  { code = 'T1'; label = 'Thermal fault < 300 °C'; }
    else if (r1 < 0.1 && r2 > 1 && r3 >= 1 && r3 <= 4)      { code = 'T2'; label = 'Thermal fault 300–700 °C'; }
    else if (r1 < 0.2 && r2 > 1 && r3 > 4)                  { code = 'T3'; label = 'Thermal fault > 700 °C'; }
    return { code, label, r: { r1: +r1.toFixed(2), r2: +r2.toFixed(2), r3: +r3.toFixed(2) },
             standard: 'IEC 60599' };
  }

  /* ── v5: Evidence-based Health Index ────────────────────────────────────
     Weighted 0–100 score computed from what the system actually knows about
     a unit: latest DGA condition, latest oil assessment, test pass ratio,
     open defects, and age. Missing evidence re-weights across what exists;
     `confidence` reports how much of the full weight was available. */
  const HI_BANDS = [
    [85, 'VERY_GOOD', 'Very good — routine surveillance'],
    [70, 'GOOD',      'Good — standard interval, watch trends'],
    [50, 'CAUTION',   'Caution — shortened interval, targeted tests'],
    [30, 'POOR',      'Poor — intervention planning now'],
    [0,  'CRITICAL',  'Critical — act: refurbish, derate or replace'],
  ];

  function computeHealthIndex(txId) {
    const tx = DB.find('transformers', txId);
    if (!tx) return null;
    const factors = [];
    const latest = (table, dateKey) => DB.filter(table, r => r.transformerId === txId)
      .sort((a, b) => (b[dateKey] || '').localeCompare(a[dateKey] || ''))[0];

    // DGA — 30 %: IEEE C57.104-2008 condition of the latest sample
    const dga = latest('dgaReadings', 'sampledAt');
    if (dga) {
      const c = classifyDGA(dga);
      factors.push({ key: 'dga', label: 'DGA condition (C57.104)', weight: 30,
        score: { 1: 100, 2: 65, 3: 30, 4: 8 }[c.condition],
        evidence: `Condition ${c.condition}, TDCG ${c.tdcg} ppm` });
    }
    // Oil — 25 %: IEC 60422 Table 5 overall of the latest test
    const oil = latest('oilQualityTests', 'sampleDate');
    if (oil) {
      const a = assessOil({
        bdvKv: parseFloat(oil.bdvAvgKv), waterPpm: parseFloat(oil.waterPpm),
        acidity: parseFloat(oil.tanMgkohG), ddf90: parseFloat(oil.tanDelta90),
      }, parseFloat(tx.kvPrimary));
      if (a.overall) factors.push({ key: 'oil', label: 'Oil quality (IEC 60422)', weight: 25,
        score: { GOOD: 100, FAIR: 55, POOR: 20 }[a.overall],
        evidence: `${a.overall} (Category ${a.category})` });
    }
    // Tests — 20 %: pass ratio of this unit's commissioning test records
    const woIds = DB.filter('workOrders', w => w.transformerId === txId).map(w => w.id);
    const stepIds = new Set(DB.filter('commissioningSteps', s => woIds.includes(s.workOrderId)).map(s => s.id));
    const tests = DB.filter('testRecords', r => stepIds.has(r.stepId));
    if (tests.length) {
      const score = tests.reduce((s, r) => s + (r.resultStatus === 'PASS' ? 1 : r.resultStatus === 'MARGINAL' ? 0.5 : 0), 0) / tests.length * 100;
      factors.push({ key: 'tests', label: 'Electrical test results', weight: 20,
        score: Math.round(score),
        evidence: `${tests.filter(r => r.resultStatus === 'PASS').length}/${tests.length} passed` });
    }
    // Defects — 15 %: worst open defect governs
    const open = DB.filter('defects', d => d.transformerId === txId &&
      !['CLOSED', 'RESOLVED', 'VERIFIED'].includes((d.status || '').toUpperCase()));
    const sevRank = { CRITICAL: 10, MAJOR: 40, HIGH: 40, MEDIUM: 70, MINOR: 85, LOW: 85 };
    if (factors.length || DB.filter('defects', d => d.transformerId === txId).length) factors.push({ key: 'defects', label: 'Open defects', weight: 15,
      score: open.length ? Math.min(...open.map(d => sevRank[(d.severity || '').toUpperCase()] ?? 70)) : 100,
      evidence: open.length ? `${open.length} open (worst: ${open.map(d => d.severity).join(', ')})` : 'none open' });
    // Age — 10 %: linear derating 100 → 30 between 10 and 40 years
    const yr = parseInt(tx.yearOfMfr || tx.manufactureYear) ||
      (tx.energizationDate ? new Date(tx.energizationDate).getFullYear() : null);
    if (yr) {
      const age = new Date().getFullYear() - yr;
      factors.push({ key: 'age', label: 'Service age', weight: 10,
        score: age <= 10 ? 100 : age >= 40 ? 30 : Math.round(100 - (age - 10) * (70 / 30)),
        evidence: `${age} years` });
    }

    const wSum = factors.reduce((s, f) => s + f.weight, 0);
    if (!wSum) return null;
    const hi = Math.round(factors.reduce((s, f) => s + f.score * f.weight, 0) / wSum);
    const band = HI_BANDS.find(([min]) => hi >= min);
    return { transformerId: txId, hi, band: band[1], bandLabel: band[2],
             confidence: Math.round(wSum), factors };
  }

  return { oilCategory, CATEGORY_LABELS, OIL_LIMITS, assessOil,
           DGA_TABLE1, classifyDGA, dgaAction, iecRatioFault,
           computeHealthIndex, HI_BANDS };
})();
