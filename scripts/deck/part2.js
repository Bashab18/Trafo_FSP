// Slides 25–55: Ch.4 Engineering, Ch.5 Architecture, Ch.6 Value & Commercials, close
const L = require('./lib');
const { pptx, C, F, W, H, M, pageNo, light, dark, title, bullets, card, stat, table, tag, sectionDivider, flow, grid, callout, facts } = L;

module.exports = function part2() {

/* 25 */ sectionDivider('05', 'Engineering Depth', 'The acceptance criteria are not typed from memory. They are transcribed from the standards themselves and applied at the moment of entry.');

/* 26 · Standards engine */
{
  const s = light(); title(s, 'The Standards Engine', 'One shared library of acceptance criteria consumed by every test and diagnostic module');
  card(s, M, 1.5, 4.35, 1.6, 'IEEE C57.104-2008', 'Table 1 dissolved-gas condition limits per gas and TDCG; Table 3 sampling interval and operating procedure by condition and generation rate.', { size: 11, icon: '1' });
  card(s, 5.1, 1.5, 4.35, 1.6, 'IEC 60422:2005', 'Table 2 equipment categories by voltage class (O / A / B / C); Table 5 Good / Fair / Poor limits for BDV, water, acidity, DDF with recommended actions.', { size: 11, icon: '2', iconBg: C.copper });
  card(s, M, 3.3, 4.35, 1.6, 'IEC 60599', 'Basic gas-ratio codes classifying PD, D1, D2, T1, T2, T3 once concentrations are significant.', { size: 11, icon: '3', iconBg: C.teal });
  card(s, 5.1, 3.3, 4.35, 1.6, 'IEC 60076 · IEEE C57.152 · IEEE 43', 'Per-test presets and direction: ratio, resistance divergence, capacitance ΔC, tan δ, SFRA correlation, IR temperature correction and PI.', { size: 11, icon: '4' });
  pageNo(s);
}

/* 27 · DGA */
{
  const s = light(); title(s, 'DGA Done Properly', 'Condition is the worst of any gas or TDCG — not TDCG alone');
  table(s, [
    ['Gas', 'Cond. 1', 'Cond. 2', 'Cond. 3', 'Cond. 4'],
    ['H₂', '≤ 100', '101–700', '701–1 800', '> 1 800'],
    ['C₂H₂', '≤ 1', '2–9', '10–35', '> 35'],
    ['C₂H₄', '≤ 50', '51–100', '101–200', '> 200'],
    ['CO', '≤ 350', '351–570', '571–1 400', '> 1 400'],
    ['TDCG', '≤ 720', '721–1 920', '1 921–4 630', '> 4 630'],
  ], M, 1.5, 5.4, [1.2, 1.05, 1.05, 1.05, 1.05], { size: 10.5, rowH: 0.3 });
  card(s, 6.2, 1.5, 3.25, 3.4, 'What the engine adds', '• Per-gas condition chips with the driving gas named\n• TDCG generation rate vs the previous sample of the same unit (ppm/day)\n• Table-3 verdict: sampling interval and operating procedure\n• Rogers, IEC 60599 ratio and Duval-triangle pattern methods\n• The acetylene trap: TDCG 197 ppm but C₂H₂ 12 ppm → Condition 3, correctly', { size: 10.5 });
  s.addText('IEEE C57.104-2008 Table 1 (µL/L). Values transcribed from the licensed document.', { x: M, y: 3.5, w: 5.4, h: 0.3, fontFace: F.body, fontSize: 9, color: C.muted, italic: true, margin: 0 });
  callout(s, M, 3.9, 5.4, 1.0, 'Why it matters:', 'the standard’s own worked example (H₂ 270, CH₄ 253, C₂H₂ 5 …) classifies as Condition 2 — and the engine returns exactly that.', { size: 11 });
  pageNo(s);
}

/* 28 · Oil by category */
{
  const s = light(); title(s, 'Oil Quality by Voltage Category', 'IEC 60422 Table 5 — the same BDV means different things at 33 kV and 400 kV');
  table(s, [
    ['Property', 'Cat. O / A (>170 kV)', 'Cat. B (72.5–170 kV)', 'Cat. C (≤ 72.5 kV)'],
    ['BDV good / fair / poor (kV)', '> 60 / 50–60 / < 50', '> 50 / 40–50 / < 40', '> 40 / 30–40 / < 30'],
    ['Water at 20 °C (mg/kg)', '< 5 / 5–10 / > 10', '< 5 / 5–15 / > 15', '< 10 / 10–25 / > 25'],
    ['Acidity (mgKOH/g)', '< 0.10 / 0.10–0.15 / > 0.15', '< 0.10 / 0.10–0.20 / > 0.20', '< 0.15 / 0.15–0.30 / > 0.30'],
    ['DDF at 90 °C', '< 0.10 / 0.10–0.20 / > 0.20', '< 0.10 / 0.10–0.50 / > 0.50', '< 0.10 / 0.10–0.50 / > 0.50'],
  ], M, 1.5, W - 2 * M, [2.4, 2.2, 2.15, 2.15], { size: 10, rowH: 0.34 });
  bullets(s, [
    'The transformer\'s voltage class picks the category automatically; every parameter is graded Good / Fair / Poor with the limit band shown beside it.',
    'The worst parameter governs the overall verdict and pulls in Table 5\'s recommended action — continue, shorten interval, or recondition / reclaim.',
    'A POOR result raises a notification and an on-screen alert at the moment the test is saved.',
  ], M, 3.7, W - 2 * M, 1.4, { size: 11.5 });
  pageNo(s);
}

/* 29 · Test records */
{
  const s = light(); title(s, 'Test Records That Think', 'From a data-entry sheet to an engineer\'s assistant');
  grid(s, [
    ['Auto-verdict', 'Direction-aware PASS / MARGINAL / FAIL with a ±5 % band; the engineer confirms, does not guess.'],
    ['Presets per test type', 'Unit, acceptance limit and standard reference load on selection, with a one-line guidance hint.'],
    ['IR corrected to 20 °C', 'Doubling per 10 K; the verdict is judged on the corrected value. PI from the 10-min reading, with interpretation.'],
    ['Calibration guard', 'Instrument calibration older than 12 months at test date warns, requires confirmation and is stamped on the record.'],
    ['Override discipline', 'A result that contradicts the computed evaluation needs a written justification and is flagged.'],
    ['Trend at entry', 'The previous test of the same type on the same work order shows with date, result and live Δ %.'],
  ], 3, M, 1.5, 2.85, 1.55, 0.2, 0.15, { size: 10.5, headSize: 12.5 });
  pageNo(s);
}

/* 30 · Health index */
{
  const s = light(); title(s, 'Evidence-Based Health Index', 'A 0–100 score computed from what the system actually knows — with a confidence figure');
  table(s, [
    ['Factor', 'Weight', 'Source'],
    ['DGA condition', '30 %', 'Latest sample, IEEE C57.104-2008 classification'],
    ['Oil quality', '25 %', 'Latest test, IEC 60422 Table 5 by category'],
    ['Electrical tests', '20 %', 'Pass ratio of the unit\'s test records'],
    ['Open defects', '15 %', 'Worst open severity governs'],
    ['Service age', '10 %', 'Linear derating between 10 and 40 years'],
  ], M, 1.5, 5.6, [1.7, 0.9, 3.0], { size: 10.5, rowH: 0.34 });
  card(s, 6.5, 1.5, 2.95, 3.4, 'How it behaves', '• Missing evidence re-weights across the factors present; confidence reports how much of the full weight existed\n• Bands: ≥85 very good · ≥70 good · ≥50 caution · ≥30 poor · <30 critical\n• Dashboard shows the fleet ranked worst-first with the factor breakdown on hover\n• Every score is traceable to the record that moved it', { size: 10.5, fill: C.indigoL, line: C.indigoL });
  pageNo(s);
}

/* 31 · Alerts */
{
  const s = light(); title(s, 'Standards-Driven Alerting', 'The record reacts the moment it is saved');
  flow(s, [['Engineer saves', 'DGA sample or oil test entered in the field'], ['Engine screens', 'C57.104 condition · IEC 60422 grade'],
           ['Breach detected', 'Condition 3/4 · overall POOR'], ['Alert raised', 'Notification + on-screen alert naming the cause']], M, 1.55, W - 2 * M, 'FFF7ED');
  s.addShape(pptx.ShapeType.roundRect, { x: M, y: 3.1, w: W - 2 * M, h: 0.7, fill: { color: C.redL }, line: { color: C.redL }, rectRadius: 0.08 });
  s.addText('⚠  DGA Condition 4 on T1-PNQ-001 — C₂H₂ elevated, TDCG 2 150 ppm. IEEE C57.104: shorten sampling, plan investigation.',
    { x: M + 0.2, y: 3.1, w: W - 2 * M - 0.4, h: 0.7, fontFace: F.body, fontSize: 12, color: C.red, valign: 'middle', margin: 0 });
  s.addShape(pptx.ShapeType.roundRect, { x: M, y: 3.95, w: W - 2 * M, h: 0.7, fill: { color: 'FFF7ED' }, line: { color: 'FFF7ED' }, rectRadius: 0.08 });
  s.addText('⚠  Oil quality POOR on T1-PNQ-001 (IEC 60422 Cat. O) — Breakdown voltage, Water content out of limits. Recondition / reclaim review required.',
    { x: M + 0.2, y: 3.95, w: W - 2 * M - 0.4, h: 0.7, fontFace: F.body, fontSize: 12, color: C.copper, valign: 'middle', margin: 0 });
  s.addText('Actual alert text produced by the system during verification.', { x: M, y: 4.8, w: W - 2 * M, h: 0.3, fontFace: F.body, fontSize: 9.5, color: C.muted, italic: true, margin: 0 });
  pageNo(s);
}

/* 32 · Diagnostic methods */
{
  const s = light(); title(s, 'Diagnostic Methods Available In-App', 'From screening to fault localisation');
  grid(s, [
    ['Dissolved gas', 'C57.104 conditions & rates · Rogers · IEC 60599 ratios · Duval'],
    ['Oil condition', 'BDV · water · acidity · IFT · tan δ · inhibitor · colour · particles'],
    ['Insulation', 'IR / PI · winding tan δ & capacitance · dielectric response (record)'],
    ['Geometry', 'SFRA per IEC 60076-18 · short-circuit withstand & reactance'],
    ['Bushings', 'C1 / C2 capacitance & tan δ vs factory · IEC 60137'],
    ['Partial discharge', 'Electrical / UHF / acoustic test records · PRPD notes'],
    ['Thermal', 'Thermal imaging log · loading guide per IEC 60076-7 · hot-spot inputs'],
    ['Ageing', 'Furan / DP estimate · insulation-ageing module · health index'],
  ], 2, M, 1.45, 4.35, 0.86, 0.2, 0.06, { size: 9, headSize: 10.5, flat: true, tight: true });
  pageNo(s);
}

/* 33 */ sectionDivider('06', 'Architecture & Security', 'Built for the substation compound: no signal, shared devices, long days, and data that must never be lost.');

/* 34 · Offline */
{
  const s = light(); title(s, 'Offline-First Is Not a Feature — It Is the Design', 'The app assumes no network and treats connectivity as a bonus');
  card(s, M, 1.5, 2.9, 3.4, 'Installable', 'A progressive web app: add to home screen on Android, iOS or desktop. Launches full-screen like a native app; updates itself on the next visit.', { icon: '1', size: 11 });
  card(s, 3.55, 1.5, 2.9, 3.4, 'Fully functional offline', 'Every module, every form, every calculation runs locally. The service worker pre-caches the entire application, including all 88 modules.', { icon: '2', iconBg: C.copper, size: 11 });
  card(s, 6.55, 1.5, 2.9, 3.4, 'Sync-ready', 'Every mutation is journaled to an action queue with a visible pending count; the network bar shows offline / back-online state and queued changes.', { icon: '3', iconBg: C.teal, size: 11 });
  pageNo(s);
}

/* 35 · Data engine */
{
  const s = light(); title(s, 'The Data Engine', 'In-memory speed, debounced persistence, and automatic capacity failover');
  flow(s, [['Read cache', 'Store parsed once per session — every read is a memory read'], ['Debounced write', 'Mutations coalesce; flushed on tab hide / close'],
           ['Capacity failover', 'Auto-migrates to IndexedDB when localStorage nears its limit'], ['Boot gate', 'App waits for the store to load before first render']], M, 1.55, W - 2 * M);
  bullets(s, [
    'Forward migrations add new tables and fields to existing databases automatically — upgrades never require the user to touch data.',
    'Per-table statistics, JSON export / import with a pre-import safety snapshot, and per-table CSV export from the Data & Backup module.',
    'Versioned assets and a cache-busting service worker mean a new release propagates to every installed device deterministically.',
  ], M, 3.1, W - 2 * M, 1.85, { size: 12 });
  pageNo(s);
}

/* 36 · Data safety */
{
  const s = light(); title(s, 'Engineered Against Data Loss', 'Five independent safety nets, all on by default');
  grid(s, [
    ['Undo', 'Ctrl+Z reverses the last 50 mutations in the session — inserts, updates and deletes.'],
    ['Recycle bin', 'Every delete is captured (newest 300); restore from the UI in one click.'],
    ['Daily snapshots', 'A full-store snapshot is taken automatically once a day into IndexedDB; 10 retained; manual snapshots on demand.'],
    ['Restore & download', 'Any snapshot can be restored (with confirmation) or downloaded as a file.'],
    ['Error telemetry', 'Uncaught errors are logged with user and timestamp so a field incident is diagnosable afterwards.', { fill: C.indigoL, line: C.indigoL }],
  ], 3, M, 1.5, 2.85, 1.55, 0.2, 0.15, { size: 10.5, headSize: 12.5 });
  pageNo(s);
}

/* 37 · Security */
{
  const s = light(); title(s, 'Security Posture', 'Credentials, sessions and access — hardened for shared site devices');
  table(s, [
    ['Control', 'Implementation'],
    ['Password storage', 'Salted PBKDF2-SHA256, 100 000 iterations via Web Crypto; transparent upgrade of legacy credentials at first login'],
    ['Brute-force guard', '5 failed attempts → 60 s lockout with countdown'],
    ['Sessions', '8 h sliding idle window; "remember me" capped at 30 days absolute'],
    ['Authorisation', '9 roles × 37 permission keys checked at the router; per-user module hiding on top'],
    ['Content policy', 'CSP restricts scripts to the app and one pinned CDN; blocks objects and foreign framing'],
    ['Output escaping', 'Shared HTML-escape helper; shell chrome hardened against injection'],
    ['Audit trail', 'Every create / update / delete recorded with actor, before-state and after-state'],
  ], M, 1.5, W - 2 * M, [2.2, 6.7], { size: 10, rowH: 0.36 });
  facts(s, [['PBKDF2', '100 000 iterations, per-user salt'], ['5 → 60 s', 'failed attempts to lockout'], ['9 × 37', 'roles × permission keys']], M, 4.4, W - 2 * M);
  pageNo(s);
}

/* 38 · Access layers */
{
  const s = light(); title(s, 'Layered Access Control', 'Role access sets the ceiling; per-user visibility trims below it');
  card(s, M, 1.5, 4.35, 1.5, 'Layer 1 — Role permissions', '37 permission keys (manageUsers, accessTesting, manageSafety, viewHandover…) map to the 9 roles and gate every route.', { size: 11, icon: '1' });
  card(s, 5.1, 1.5, 4.35, 1.5, 'Layer 2 — Module Access', 'Admin Panel lets the administrator re-assign which roles may see each of the 84 modules, per site policy.', { size: 11, icon: '2', iconBg: C.copper });
  card(s, M, 3.2, 4.35, 1.5, 'Layer 3 — User Access', 'For any individual user, tick which modules are visible; hidden modules leave the sidebar and direct links bounce to the dashboard.', { size: 11, icon: '3', iconBg: C.teal });
  card(s, 5.1, 3.2, 4.35, 1.5, 'Guard-rails', 'Administrators can never be restricted; the dashboard can never be hidden — no user can be locked out.', { size: 11, icon: '✓', iconBg: C.green });
  pageNo(s);
}

/* 39 · Performance */
{
  const s = light(); title(s, 'Performance on Field Devices', 'A tablet in the sun with a weak processor is the target, not a workstation');
  stat(s, M, 1.55, 2.9, '10', 'scripts at boot — the core only; the other modules load on demand', C.indigo);
  stat(s, 3.55, 1.55, 2.9, '~1 s', 'after first paint, remaining modules pre-load in the background', C.copper);
  stat(s, 6.55, 1.55, 2.9, '1×', 'database parse per session — every subsequent read is in-memory', C.teal);
  bullets(s, [
    'Lazy loading cut boot-time JavaScript from ~2 MB parsed up-front to the core plus the current route.',
    'Sticky save bars, autofocus and unsaved-change guards make long field forms usable one-handed.',
    'Dark mode, print stylesheet, keyboard shortcuts and a global search cover the office use as well.',
  ], M, 3.35, W - 2 * M, 1.6, { size: 12 });
  pageNo(s);
}

/* 40 · Admin panel */
{
  const s = light(); title(s, 'Configurable Without Code', 'The Admin Panel is the site\'s control room');
  grid(s, [
    ['Sidebar Manager', 'Enable, disable and re-order any module or section for the deployment.'],
    ['Feature Flags', 'Switch platform behaviours on or off per site.'],
    ['Module Access', 'Role-to-module matrix, editable per module.'],
    ['User Access', 'Per-user module visibility with show-all / hide-all.'],
    ['System Settings', 'App name, subtitle and system parameters.'],
    ['Data Management', 'Table statistics, selective clear, backup import, factory reset.'],
  ], 3, M, 1.5, 2.85, 1.55, 0.2, 0.15, { size: 11, headSize: 12.5 });
  pageNo(s);
}

/* 41 */ sectionDivider('07', 'Value & Commercials', 'What it is worth to the people who pay for it — and how they buy it.');

/* 42 · OEM value */
{
  const s = light(); title(s, 'Value for the Manufacturer / Service Organisation', 'Fewer surprises, faster closure, defensible warranty position');
  bullets(s, [
    'Live visibility of every site — stage, open defects, pending tests — without a phone call.',
    'One record per unit from dispatch to handover: the evidence base for warranty and claims disputes is complete by construction.',
    'Standardised, standards-checked commissioning across every crew and every site; less dependence on individual expertise.',
    'Faster handover: reports and certificates generated from the record, not assembled from files.',
    'Reusable T&P, calibration and inventory management across projects.',
  ], M, 1.55, 5.5, 3.4, { size: 11.5, panel: true });
  stat(s, 6.5, 1.55, 2.95, 'Days', 'saved per handover when the dossier already exists', C.indigo);
  stat(s, 6.5, 3.35, 2.95, '100 %', 'of tests with instrument, calibration and witness attached', C.teal);
  pageNo(s);
}

/* 43 · Utility value */
{
  const s = light(); title(s, 'Value for the Utility / Asset Owner', 'A birth record for a 40-year asset — and the diagnostics to read it');
  bullets(s, [
    'Receive a queryable record, not a binder: every test, reading and checklist searchable and exportable.',
    'Baselines that make later diagnostics meaningful — dispatch IR, factory-vs-site comparisons, first DGA after energisation.',
    'A scoped Customer Representative role: watch your unit progress in real time during commissioning.',
    'Fleet health index and standards-driven alerts for units already in service.',
    'Independence: the data is yours, exportable in open formats at any time.',
  ], M, 1.55, 5.5, 3.4, { size: 11.5, panel: true });
  s.addShape(pptx.ShapeType.roundRect, { x: 6.5, y: 1.5, w: 2.95, h: 3.4, fill: { color: C.indigoL }, line: { color: C.indigoL }, rectRadius: 0.1 });
  s.addText('Against a ₹3–8 crore transformer, a complete commissioning record that prevents one early-life failure or one warranty dispute pays for the platform many times over.',
    { x: 6.7, y: 1.7, w: 2.55, h: 3.0, fontFace: F.body, fontSize: 12.5, color: C.ink, valign: 'middle', margin: 0 });
  pageNo(s);
}

/* 44 · QA value */
{
  const s = light(); title(s, 'Value for QA and Third-Party Inspectors', 'Sign what you can trace');
  card(s, M, 1.5, 4.35, 1.6, 'Traceable evidence', 'Every result names the instrument, serial, calibration validity, witness and governing standard — the auditor\'s questions are pre-answered.', { size: 11 });
  card(s, 5.1, 1.5, 4.35, 1.6, 'Non-conformance discipline', 'N/C items block closure until dispositioned; overrides against computed verdicts need written justification and are flagged.', { size: 11 });
  card(s, M, 3.3, 4.35, 1.6, 'Independent witnessing', 'Third-Party Inspector role with access to the standards-based test modules and signature capture.', { size: 11 });
  card(s, 5.1, 3.3, 4.35, 1.6, 'Audit trail', 'Immutable create / update / delete history with actor and before-after states, exportable.', { size: 11 });
  pageNo(s);
}

/* 45 · Comparison */
{
  const s = light(); title(s, 'How It Compares', 'Purpose-built for transformer field service versus the alternatives in use today');
  table(s, [
    ['Capability', 'Paper + Excel', 'Generic field-service app', 'Transformer FSP'],
    ['Transformer commissioning workflow', 'Ad hoc', 'Generic checklists', '15 stages, 88 modules built for it'],
    ['IEC / IEEE acceptance criteria', 'In memory', 'None', 'Encoded and applied at entry'],
    ['DGA / oil diagnostics', 'External', 'None', 'C57.104, IEC 60422, IEC 60599 in-app'],
    ['Offline at remote sites', 'Yes', 'Partial / sync-dependent', 'Full, by design'],
    ['Instrument & calibration traceability', 'Rarely', 'Optional field', 'Structured, guarded'],
    ['Health index / fleet view', 'No', 'No', 'Evidence-computed'],
    ['Data ownership & export', 'Files', 'Vendor lock-in', 'Open JSON / CSV, yours'],
  ], M, 1.5, W - 2 * M, [2.6, 1.7, 2.2, 2.4], { size: 10, rowH: 0.36 });
  facts(s, [['88', 'modules purpose-built for the job'], ['4', 'standards encoded and applied at entry'], ['100 %', 'offline capability by design']], M, 4.4, W - 2 * M);
  pageNo(s);
}

/* 46 · Deployment */
{
  const s = light(); title(s, 'Deployment Options', 'From a single site to a fleet programme');
  card(s, M, 1.5, 2.9, 3.4, 'Single-Site', 'One deployment for one project or substation. Installed on the crew\'s devices; data exported to the owner at handover.\n\nFastest start; no infrastructure.', { icon: '1', size: 11 });
  card(s, 3.55, 1.5, 2.9, 3.4, 'Multi-Site Programme', 'One configuration rolled to every site of an OEM service organisation or utility programme; consolidated exports and fleet health.\n\nAdmin Panel controls the standard.', { icon: '2', iconBg: C.copper, size: 11 });
  card(s, 6.55, 1.5, 2.9, 3.4, 'Enterprise / Source', 'Source licence or white-label for organisations that want the platform under their own brand and control, with backend integration on the roadmap.\n\nMaximum ownership.', { icon: '3', iconBg: C.teal, size: 11 });
  pageNo(s);
}

/* 47 · Onboarding */
{
  const s = light(); title(s, 'Onboarding: Live in a Week', 'No servers, no installation project — configuration and training');
  flow(s, [['Day 1', 'Install on devices; admin sets sidebar, roles, users'], ['Day 2', 'Load projects, transformers, work orders; import existing data'],
           ['Day 3–4', 'Crew training on the workflow stages in use'], ['Day 5', 'First stage records live; QA review of the record']], M, 1.55, W - 2 * M);
  bullets(s, [
    'Demo accounts for every role let a team explore before touching real data.',
    'The Admin Panel tailors module visibility to each site and each user — crews see only what they need.',
    'Standards criteria are already loaded; site-specific limits can be entered per test where the standard permits engineering judgement.',
  ], M, 3.1, W - 2 * M, 1.85, { size: 12 });
  pageNo(s);
}

/* 48 · Pricing */
{
  const s = light(); title(s, 'Commercial Options', 'Indicative price book — tailored per fleet and scope');
  [['Starter', '₹25 000 / site / month', ['Single site or project', 'Core workflow modules', 'Up to 10 users', 'Email support'], C.bgAlt, C.line],
   ['Professional', '₹75 000 / site / month', ['Multi-site programme', 'All 88 modules + standards engine', 'Unlimited users, all roles', 'Priority support, quarterly review'], C.indigoL, C.indigo],
   ['Enterprise', '₹2 lakh+ / month  ·  or source licence', ['Fleet-wide, white-label option', 'Backend integration roadmap', 'On-call diagnostic engineering', 'Custom standards & templates'], C.bgAlt, C.line]]
  .forEach(([h, p, feats, fill, line], i) => {
    const x = M + i * 3.05;
    s.addShape(pptx.ShapeType.roundRect, { x, y: 1.5, w: 2.85, h: 3.5, fill: { color: fill }, line: { color: line, width: i === 1 ? 2 : 0.75 }, rectRadius: 0.1 });
    s.addText(h, { x: x + 0.2, y: 1.65, w: 2.45, h: 0.4, fontFace: F.head, fontSize: 18, bold: true, color: C.ink, margin: 0 });
    s.addText(p, { x: x + 0.2, y: 2.05, w: 2.45, h: 0.55, fontFace: F.body, fontSize: 12, bold: true, color: C.indigo, margin: 0 });
    bullets(s, feats, x + 0.2, 2.7, 2.45, 2.2, { size: 10.5, gap: 4 });
    if (i === 1) tag(s, x + 1.65, 1.35, 1.1, 'Recommended', C.indigo);
  });
  s.addText('Perpetual + AMC and per-transformer transactional models also available. Figures indicative; INR.', { x: M, y: 5.05, w: W - 2 * M, h: 0.3, fontFace: F.body, fontSize: 9.5, color: C.muted, italic: true, margin: 0 });
  pageNo(s);
}

/* 49 · ROI */
{
  const s = light(); title(s, 'Return on Investment', 'Illustrative first-year economics for a Professional-tier site');
  table(s, [
    ['Value driver', 'Basis', 'Indicative annual value'],
    ['Engineer time saved on documentation', '2 engineers × 1 h/day × 250 days', '₹5–6 lakh'],
    ['Faster handover / earlier revenue recognition', '5–10 days per unit', '₹3–5 lakh'],
    ['One avoided rework or re-test cycle', 'Crew, T&P, oil re-processing', '₹3–5 lakh'],
    ['Warranty dispute avoided or won', 'Complete evidence base', 'Case-dependent, often ₹10 lakh+'],
    ['Platform cost (Professional)', '₹75 000 × 12', '(₹9 lakh)'],
  ], M, 1.5, W - 2 * M, [3.4, 3.2, 2.3], { size: 10.5, rowH: 0.36 });
  s.addShape(pptx.ShapeType.roundRect, { x: M, y: 4.05, w: W - 2 * M, h: 0.85, fill: { color: C.greenL }, line: { color: C.greenL }, rectRadius: 0.08 });
  s.addText([{ text: 'Net first-year benefit ₹13 lakh+ before any avoided failure.  ', options: { bold: true, color: C.green } },
    { text: 'The platform fee is under 0.2 % of the value of a single transformer it protects.', options: { color: C.ink } }],
    { x: M + 0.2, y: 4.05, w: W - 2 * M - 0.4, h: 0.85, fontFace: F.body, fontSize: 12.5, valign: 'middle', margin: 0 });
  pageNo(s);
}

/* 50 · Case vignette */
{
  const s = light(); title(s, 'Case Vignette: the Question Asked Two Years Later', 'A composite of the situation the platform is built for');
  card(s, M, 1.5, 2.9, 3.4, 'The situation', 'A 315 MVA, 400 kV unit shows a hydrogen rise 26 months after energisation. Was it transport damage, moisture at erection, or a developing thermal fault?', { size: 11, fill: C.redL, line: C.redL });
  card(s, 3.55, 1.5, 2.9, 3.4, 'With paper', 'The dispatch IR is with the factory, the shock recorder report with the hauler, exposure hours in a site diary, the first DGA in an email. Reassembly takes weeks — if it succeeds.', { size: 11 });
  card(s, 6.55, 1.5, 2.9, 3.4, 'With Transformer FSP', 'One unit record: shock max-g under 3 g, exposure within OEM limit, dry-out data clean, factory-vs-site IR within tolerance, first DGA benign. Attention goes straight to the current fault pattern — the right investigation, days sooner.', { size: 11, fill: C.greenL, line: C.greenL });
  pageNo(s);
}

/* 51 · Roadmap */
{
  const s = light(); title(s, 'Roadmap', 'What is next, in the order it earns its place');
  flow(s, [['Now — v5', 'Standards engine, alerts, health index, user access, telemetry, CSP'],
           ['Next', 'Backend sync with conflict resolution; server-enforced customer scoping'],
           ['Then', 'IEC 60076-7 loading limits, IEC 60137 bushing criteria, more standards encoded'],
           ['Later', 'Photo-to-value recognition for manual readings; API integrations']], M, 1.55, W - 2 * M);
  bullets(s, [
    'The client-side platform is complete and in use; the backend adds multi-user concurrency and true data-level isolation for large multi-tenant programmes.',
    'The standards engine is designed to absorb further tables from the owner\'s library — every new criterion becomes an automatic check.',
  ], M, 3.1, W - 2 * M, 1.6, { size: 12 });
  pageNo(s);
}

/* 52 · Honest limits */
{
  const s = light(); title(s, 'What It Is Not (Yet)', 'Stated plainly, so the proposal is defensible');
  bullets(s, [
    'It is a client-side, offline-first platform: data lives on the device (with export, snapshots and IndexedDB failover). Real-time multi-user collaboration on one record needs the backend on the roadmap.',
    'Standards criteria are transcribed from the editions in the owner\'s library (IEEE C57.104-2008, IEC 60422:2005 …); newer editions are adopted as they are provided.',
    'It replaces the paperwork and the interpretation discipline — not the test instruments or the engineer\'s judgement. Overrides are always possible, always logged.',
    'Enterprise-review posture is strong (hashed credentials, CSP, audit trail) but a server security boundary is what makes multi-tenant guarantees hard.',
  ], M, 1.6, W - 2 * M, 3.3, { size: 12, gap: 10, panel: true });
  pageNo(s);
}

};
