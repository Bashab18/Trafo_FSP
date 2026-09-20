// Slides 53–92 (40 new): Ch.7 Safety & Site Ops · Ch.8 Diagnostics Deep-Dive ·
// Ch.9 Data, Governance & Assurance · Ch.10 Programme Delivery — inserted before summary/close.
const L = require('./lib');
const { pptx, C, F, W, H, M, pageNo, light, dark, title, bullets, card, stat, table, tag, sectionDivider, flow, grid, callout, facts } = L;

module.exports = function part3() {

/* ═════ CH.7 — SAFETY & SITE OPERATIONS ═════ */
sectionDivider('08', 'Safety & Site Operations', 'The work around the transformer — permits, people, materials and events — recorded in the same system as the transformer itself.');

/* Permit to Work */
{
  const s = light(); title(s, 'Permit to Work', 'The permit is attached to the work order it governs — not filed beside it');
  bullets(s, [
    'Permit types, validity window, isolation points (electrical and mechanical confirmations), PPE, risk level and safety-observer requirement.',
    'Rescue plan briefed, expired-permit detection and dashboard escalation ("Expired Permits — action required").',
    'Linked to the transformer, work order and the risk assessment that justified it; closure recorded before the work order can complete.',
    'The Safety Officer role owns issue and close-out; every state change lands in the audit trail.',
  ], M, 1.55, 5.5, 2.35, { size: 11.5, panel: true });
  facts(s, [['PTW → WO', 'permit bound to the work it governs'], ['Expiry', 'flagged on the dashboard'], ['Audit', 'every state change recorded']], M, 4.2, 5.5);
  card(s, 6.5, 1.5, 2.95, 3.35, 'Why in the same record', 'When a permit, its LOTO points and the test that needed the isolation live in one system, the "was it safe to do that test?" question answers itself years later.', { fill: C.indigoL, line: C.indigoL, size: 11.5 });
  pageNo(s);
}

/* LOTO */
{
  const s = light(); title(s, 'Lock-out / Tag-out and Hot Work', 'Isolation discipline and ignition-source control, per project');
  card(s, M, 1.5, 4.35, 3.4, 'LOTO', '• Isolation points register per project with lock holder, tag number and verification\n• Group and personal locks; removal only by the applier or documented override\n• Linked to the permits and work orders that depend on the isolation\n• Cross-checked against the charging-clearance gate: no live isolation, no energisation', { size: 11 });
  card(s, 5.1, 1.5, 4.35, 3.4, 'Hot Work', '• Location, method (welding, cutting, grinding), fire watch and extinguisher check\n• Combustible clearance, gas test where confined, permit reference\n• Post-work fire watch duration recorded to close-out\n• Reportable to the daily report automatically', { size: 11 });
  pageNo(s);
}

/* Confined space / internal entry safety */
{
  const s = light(); title(s, 'Confined-Space Entry — the Tank Interior', 'The internal-inspection checklist begins with ten safety items before anyone looks at the core');
  table(s, [
    ['#', 'Safety item recorded (IIC-001 Section B)'],
    ['B1', 'Permit to work issued, displayed and valid'],
    ['B2', 'Confined-space entry permit; entry supervisor and standby attendant assigned'],
    ['B3', 'Transformer isolated; HV / LV / neutral earthed; isolation verified and tagged'],
    ['B4', 'Nitrogen purged with dry air; oxygen 19.5–23.5 % verified by gas test'],
    ['B5', 'Flammable / toxic gas test (LEL, CO) within limits and logged'],
    ['B6', 'Forced ventilation or supplied breathing air for the duration of entry'],
    ['B7', 'Rescue plan, retrieval equipment and first-aid cover at the manway'],
    ['B8', 'Access platform / scaffold and fall protection at manway and turrets'],
  ], M, 1.5, W - 2 * M, [0.6, 8.3], { size: 10.5, rowH: 0.31 });
  s.addText('Items B9–B10 (lighting, briefing and PPE) complete the section. Every item is OK / N/C / N/A with remarks; N/C blocks closure.', { x: M, y: 4.55, w: W - 2 * M, h: 0.4, fontFace: F.body, fontSize: 10.5, color: C.slate, italic: true, margin: 0 });
  pageNo(s);
}

/* Incidents & deviations */
{
  const s = light(); title(s, 'Incidents, Deviations and Complaints', 'When something goes wrong, the record is already open');
  grid(s, [
    ['Incidents', 'Type, severity, immediate action, preliminary root cause, corrective actions, witnesses, first aid, property damage, lost-time days, investigation target date.'],
    ['Deviations', 'Departures from procedure per work order — what, why, approved by whom — so a later reviewer sees the decision, not a gap.'],
    ['Complaints', 'Customer-raised issues with detail view, linkage to the work order and disposition trail.'],
    ['Alarms', 'Alarm events and configurations per transformer for units already energised.'],
  ], 2, M, 1.5, 4.35, 1.65, 0.2, 0.15, { size: 11 });
  pageNo(s);
}

/* Daily report & shift handover */
{
  const s = light(); title(s, 'Daily Reports and Shift Handover', 'The site diary — structured, searchable, signed');
  bullets(s, [
    'Daily report per project: manpower, work done, weather, T&P status, safety events, hold points, planned next work; detail view per day.',
    'Shift handover with outgoing / incoming sign-off, open items carried forward and equipment status.',
    'Attendance register and visitor log per project — who was on site when a reading was taken is never a mystery.',
    'Weather log feeds the exposure record: rain, RH and temperature against every day the tank was open.',
  ], M, 1.55, 5.5, 3.4, { size: 11.5, panel: true });
  stat(s, 6.5, 1.55, 2.95, '1', 'diary per site — replacing three notebooks and a WhatsApp group', C.indigo);
  stat(s, 6.5, 3.35, 2.95, '100 %', 'of days accounted for during erection, or the gap is visible', C.copper);
  pageNo(s);
}

/* Materials, spares, procurement */
{
  const s = light(); title(s, 'Materials, Spare Parts and Procurement', 'The consumables and spares a commissioning actually burns through');
  grid(s, [
    ['Materials', 'Site materials with quantities, issue and balance; low-stock notification hooks.'],
    ['Spare Parts', 'Per-transformer spares register: part, quantity, location, condition — the OEM recommended list versus what is on site.'],
    ['Procurement', 'Purchase requests per project with status, supplier and delivery — visible to the service manager without email.'],
    ['Equipment & QR', 'Site equipment register with QR labels for scan-to-record identification.'],
    ['Warranty', 'Warranty terms and expiry per transformer; claims linked to defects and evidence.'],
    ['Cost Tracker', 'Actual versus budget per project — the commissioning P&L in the same place as the commissioning record.'],
  ], 3, M, 1.5, 2.85, 1.55, 0.2, 0.15, { size: 10.5, headSize: 12.5 });
  pageNo(s);
}

/* ═════ CH.8 — DIAGNOSTICS DEEP-DIVE ═════ */
sectionDivider('09', 'Diagnostics Deep-Dive', 'For the engineer who wants to see the interpretation logic, not just the verdict.');

/* Key gas method */
{
  const s = light(); title(s, 'Reading the Gases: What Each One Says', 'The key-gas basis behind every ratio method');
  table(s, [
    ['Gas', 'Primary source', 'Fault indication'],
    ['H₂', 'Partial discharge; stray gassing of oil', 'Corona, moisture, low-energy discharge'],
    ['CH₄ · C₂H₆', 'Low-temperature thermal decomposition', 'Overheated oil below ~300 °C'],
    ['C₂H₄', 'Higher-temperature thermal', 'Hot metal, circulating currents, joints'],
    ['C₂H₂', 'Arcing / high-energy discharge', 'Always serious — investigate regardless of magnitude'],
    ['CO · CO₂', 'Cellulose degradation', 'Paper involvement; CO₂/CO ratio indicates temperature'],
    ['O₂ · N₂', 'Atmosphere / breathing', 'Seal integrity, sampling quality'],
  ], M, 1.5, W - 2 * M, [1.5, 3.4, 4.0], { size: 10.5, rowH: 0.36 });
  s.addText('The system stores all nine gases per sample and computes TDCG (CO₂ excluded per IEEE C57.104 note b).', { x: M, y: 4.35, w: W - 2 * M, h: 0.4, fontFace: F.body, fontSize: 10.5, color: C.slate, italic: true, margin: 0 });
  pageNo(s);
}

/* IEC ratio codes */
{
  const s = light(); title(s, 'IEC 60599 Basic Gas Ratios in the Engine', 'Three ratios classify the fault family once concentrations are significant');
  table(s, [
    ['Fault class', 'C₂H₂ / C₂H₄', 'CH₄ / H₂', 'C₂H₄ / C₂H₆'],
    ['PD — partial discharge', 'NS (< 0.1)', '< 0.1', '< 0.2'],
    ['D1 — low-energy discharge', '> 1', '0.1 – 0.5', '> 1'],
    ['D2 — high-energy arcing', '0.6 – 2.5', '0.1 – 1', '> 2'],
    ['T1 — thermal < 300 °C', 'NS (< 0.1)', '> 1', '< 1'],
    ['T2 — thermal 300–700 °C', '< 0.1', '> 1', '1 – 4'],
    ['T3 — thermal > 700 °C', '< 0.2', '> 1', '> 4'],
  ], M, 1.5, W - 2 * M, [3.0, 2.0, 1.95, 1.95], { size: 10.5, rowH: 0.34 });
  bullets(s, [
    'The engine returns NS when total hydrocarbon + hydrogen is below significance, and UNRESOLVED when a pattern does not match a single class — routing the engineer to Duval methods and re-sampling rather than forcing a label.',
  ], M, 4.0, W - 2 * M, 0.9, { size: 11.5 });
  pageNo(s);
}

/* Duval */
{
  const s = light(); title(s, 'Duval Triangle in the Analysis Modal', 'Relative % of CH₄, C₂H₄ and C₂H₂ — the pattern method with the deepest inspection validation');
  bullets(s, [
    'Zones PD, T1, T2, T3, D1, D2 and DT (mixed) — computed live from the sample and shown alongside Rogers and IEC results so disagreements are visible.',
    'No "normal" zone: the triangle is applied only once concentrations or rates are already abnormal — the engine enforces that ordering.',
    'Successive samples for the same unit are listed with dates, so a drift from T2 toward D2 is seen as a trajectory, not a point.',
  ], M, 1.5, 5.6, 3.4, { size: 12 });
  card(s, 6.5, 1.5, 2.95, 3.4, 'Zone logic (as coded)', 'C₂H₂ ≥ 29 % → D2\nC₂H₂ ≥ 4 % & C₂H₄ < 23 % → D1\nC₂H₄ ≥ 50 % & C₂H₂ < 15 % → T3\nmixed bands → DT\nC₂H₄ ≥ 20 % & C₂H₂ < 13 % → T2\nCH₄ ≥ 98 % → PD', { size: 10.5, fill: C.indigoL, line: C.indigoL });
  pageNo(s);
}

/* Rate of change */
{
  const s = light(); title(s, 'Rate Beats Level: TDCG Generation per Day', 'IEEE C57.104 Table 3 — the sampling interval depends on both');
  table(s, [
    ['Condition', 'Rate > 30 ppm/day', 'Rate 10–30 ppm/day', 'Rate < 10 ppm/day'],
    ['4 (> 4 630)', 'Daily — consider removal', 'Daily — advise manufacturer', 'Weekly — extreme caution, plan outage'],
    ['3 (1 921–4 630)', 'Weekly — extreme caution', 'Weekly — plan outage', 'Monthly — plan outage'],
    ['2 (721–1 920)', 'Monthly — caution', 'Monthly — caution', 'Quarterly — load dependence'],
    ['1 (≤ 720)', 'Monthly — caution', 'Quarterly — normal, watch', 'Annual — normal operation'],
  ], M, 1.5, W - 2 * M, [1.9, 2.3, 2.3, 2.4], { size: 10, rowH: 0.36 });
  bullets(s, [
    'The engine computes rate from the previous sample of the same transformer and reports the Table-3 interval and procedure in the analysis modal.',
    'A new unit at Condition 1 generating 35 ppm/day is sampled monthly with caution — exactly the case where level-only screening misses the story.',
  ], M, 3.6, W - 2 * M, 0.95, { size: 11.5 });
  callout(s, M, 4.5, W - 2 * M, 0.5, 'Verified:', 'a Condition-4 test insert (C₂H₂ 40 ppm, TDCG 2 150) produced the daily-sampling verdict and an alert naming the driving gas.', { size: 10.5 });
  pageNo(s);
}

/* Moisture */
{
  const s = light(); title(s, 'Moisture — Where the Platform Watches It', 'Nearly all the water is in the paper; the record tracks every place it can enter or be removed');
  grid(s, [
    ['At dispatch', 'Dew point of the dry-air / N₂ fill (≤ −25 °C) and positive pressure — the factory baseline.'],
    ['In transit & storage', 'Pressure and dew-point readings per leg and per inspection; the 90-day storage clock.'],
    ['During erection', 'Daily RH, dew point, temperature and cumulative exposure hours; dry-air end-of-day discipline.'],
    ['Vacuum & filling', 'Vacuum level and hold, filling-oil BDV / ppm, filtration passes to final moisture.'],
    ['In service', 'Oil water content 20 °C-corrected against IEC 60422 by category; bubbling-risk awareness at high load.'],
    ['Diagnostics', 'IR / PI and tan δ as moisture-sensitive electrical indicators; correction rules built in.'],
  ], 3, M, 1.5, 2.85, 1.55, 0.2, 0.15, { size: 10.5, headSize: 12.5 });
  pageNo(s);
}

/* IR & PI */
{
  const s = light(); title(s, 'Insulation Resistance and Polarisation Index — Correctly', 'A 5 kV DC gate test that is only meaningful when temperature-corrected');
  bullets(s, [
    'The IR test record takes oil / winding temperature and corrects the reading to 20 °C by the doubling-per-10 K rule; the verdict is judged on the corrected value against 20 °C limits.',
    'A 10-minute reading yields PI with interpretation: ≥ 2 good · 1.3–2 acceptable · < 1.3 investigate (moisture, tracking).',
    'Repeated at receipt, pre-erection, pre-commissioning and after oil filling — the trend line is shown at entry, with Δ % against the previous record.',
    'Test-sequencing note built into guidance: DC injection leaves remanence — measure winding resistance last or demagnetise before SFRA and excitation tests.',
  ], M, 1.6, W - 2 * M, 3.3, { size: 12, panel: true });
  pageNo(s);
}

/* SFRA */
{
  const s = light(); title(s, 'SFRA — the Geometry Fingerprint at Every Move', 'Baseline at the factory, compared at every transport mode shift and after through-faults');
  flow(s, [['Factory baseline', 'Before dispatch (multimodal / air)'], ['Mode shifts', 'Port, rail, road transitions'], ['At destination', 'Comparison before unloading sign-off'], ['Pre-comm & events', 'After erection; after through-faults']], M, 1.55, W - 2 * M);
  bullets(s, [
    'Test record type SFRA with correlation coefficient as the measured value; auto-verdict ≥ 0.95 worst-band per IEC 60076-18 practice.',
    'Frequency-band guidance: < 2 kHz core · 2–20 kHz clamping / bulk movement · 20 kHz–1 MHz winding geometry · > 1 MHz leads and taps.',
    'Short-circuit withstand module records reactance comparison and through-fault severity for the mechanical-integrity picture.',
  ], M, 3.1, W - 2 * M, 1.85, { size: 12 });
  pageNo(s);
}

/* Bushings */
{
  const s = light(); title(s, 'Bushings — the Countdown Timer Worth Reading', 'IEC 60137 condition assessment with automatic verdicts');
  table(s, [
    ['Measured', 'Compared to', 'Auto-verdict'],
    ['C1 (pF)', 'Factory / nameplate C1', 'ΔC1 % computed; > +5 % → out of service planning'],
    ['Tan δ C1 (%)', 'Factory tan δ', 'Doubling from nameplate → FAIL'],
    ['C2 (pF), tan δ C2', 'Factory C2', 'Moisture under flange gasket — most common ingress path'],
    ['Result', '—', 'PASS / CAUTION / FAIL per bushing; overall on the assessment'],
  ], M, 1.5, W - 2 * M, [2.2, 2.6, 4.1], { size: 10.5, rowH: 0.36 });
  bullets(s, [
    'Bushing count varies per unit — enter the number and generate rows (12 or more supported); each row carries tag, type, kV class and factory references.',
    'A C1 partial breakdown cascades to flashover within weeks; a bushing swap takes days, a transformer replacement takes years — the urgency is built into the verdict.',
  ], M, 3.7, W - 2 * M, 1.4, { size: 11.5 });
  pageNo(s);
}

/* CTs */
{
  const s = light(); title(s, 'Current Transformers — the Protection Depends on Them', 'IEC 61869 / IEEE C57.13 checks recorded per CT');
  card(s, M, 1.5, 4.35, 3.4, 'Mechanical M01–M10', 'Nameplate / GTP match · terminal markings · polarity dots · identification vs schematic · physical condition · terminal box and ferrules · single-point earthing · mounting and bore fit · torque · assembly clamping and alignment.', { size: 11 });
  card(s, 5.1, 1.5, 4.35, 3.4, 'Electrical E01–E05', 'Insulation resistance (secondary-to-earth, core-to-core ≥ 100 MΩ typ.) · secondary DC resistance Rct · polarity (flick / analyser) · turns ratio per tap · magnetisation characteristic and knee-point Vk.\n\nSafety rule shown at entry: never leave a CT secondary open with the primary energised.', { size: 11 });
  pageNo(s);
}

/* PD */
{
  const s = light(); title(s, 'Partial Discharge — Locating Trouble', 'Escalation-tier diagnostics recorded when DGA or bushings raise suspicion');
  grid(s, [
    ['Electrical (IEC 60270)', 'Apparent charge in pC, phase-resolved patterns; highest sensitivity, needs outage and test source.', { icon: 'E' }],
    ['UHF', '300 MHz–1.5 GHz drain-valve or window sensors; on-line, immune to external corona; time-of-flight localisation.', { icon: 'U', iconBg: C.copper }],
    ['Acoustic', 'Piezo sensors on the tank, movable in service; triangulates the source; pair with UHF trigger.', { icon: 'A', iconBg: C.teal }],
    ['In the platform', 'PD test module records inception / extinction, magnitude and pattern notes; feeds the ACT decision with a located defect.', { icon: '✓', iconBg: C.green }],
  ], 2, M, 1.5, 4.35, 1.65, 0.2, 0.15, { size: 10.5, headSize: 12.5 });
  pageNo(s);
}

/* Failure analysis */
{
  const s = light(); title(s, 'Failure Analysis and Investigation', 'When it does go wrong, the evidence chain is already built');
  bullets(s, [
    'Failure-analysis module per transformer following the IEEE C57.125 investigation logic: event, symptoms, evidence collected, hypotheses, findings, corrective actions.',
    'Every diagnostic record — DGA history, oil trends, test records, defects, incidents, deviations — is one click away from the investigation.',
    'The commissioning birth record (transport shock, exposure, dry-out, factory-vs-site tests) is the first place an investigator looks; here it is complete.',
  ], M, 1.5, W - 2 * M, 2.4, { size: 12 });
  flow(s, [['Event', 'Alarm, trip, DGA breach'], ['Evidence', 'All records linked to the unit'], ['Hypotheses', 'Ranked against the data'], ['Findings & CA', 'Recorded, tracked to closure']], M, 3.9, W - 2 * M, C.redL);
  pageNo(s);
}

/* ═════ CH.9 — DATA, GOVERNANCE & ASSURANCE ═════ */
sectionDivider('10', 'Data, Governance & Assurance', 'What an auditor, an IT reviewer or a procurement committee will ask — answered before they ask.');

/* Data model */
{
  const s = light(); title(s, 'The Data Model', 'Forty-plus record types, one identity spine');
  bullets(s, [
    'Spine: Project → Transformer → Work Order → Commissioning Step → Test Record / Checklist Item. Every technical record hangs off a transformer and, where relevant, a work order.',
    'Stage records (dispatch, transport, receipt, foundation, tank checks, vacuum, pre-comm tests, checklists, clearances, post-charging, post-comm) each carry the transformer key and their own detail.',
    'Support records (permits, LOTO, risk, incidents, materials, spares, documents, photos, signatures) link to project and/or work order.',
    'Diagnostics (DGA readings, oil tests, bushing / PD / dielectric tests, health index inputs) link to the transformer for lifetime trending.',
  ], M, 1.6, W - 2 * M, 3.3, { size: 12, panel: true });
  pageNo(s);
}

/* Audit trail */
{
  const s = light(); title(s, 'The Audit Trail', 'Who changed what, when — with the before and after states');
  table(s, [
    ['Captured on every write', 'Value'],
    ['Actor', 'The signed-in user who made the change'],
    ['Entity type and id', 'e.g. TestRecord, TankCheck, PermitToWork'],
    ['Action', 'CREATE / UPDATE / DELETE'],
    ['Previous state', 'Full record before the change'],
    ['New state', 'Full record after the change'],
    ['Timestamp', 'ISO date-time'],
  ], M, 1.5, 5.6, [2.2, 3.4], { size: 10.5, rowH: 0.34 });
  card(s, 6.5, 1.5, 2.95, 3.4, 'Assurance value', 'Overrides of computed verdicts, N/C dispositions, permit closures and status changes are all reconstructable. The audit view is searchable and exportable for QA and customer review.', { size: 11.5, fill: C.indigoL, line: C.indigoL });
  pageNo(s);
}

/* Traceability chain */
{
  const s = light(); title(s, 'Traceability From Reading to Standard', 'Every number in a handover dossier can be followed back to its source');
  flow(s, [['Instrument', 'Make, serial, calibration date'], ['Reading', 'Value, unit, conditions, temperature'], ['Evaluation', 'Limit, direction, standard reference'], ['Verdict', 'Auto-verdict, override + justification'], ['Sign-off', 'Witness, role, timestamp']], M, 1.6, W - 2 * M);
  bullets(s, [
    'Calibration validity older than 12 months at test date is stamped on the record — a challenged result is visible as such.',
    'The standard reference is stored per test (IEC 60156, IEC 60076-1, IEEE C57.152 …), so the criterion in force at the time is on the record even if the library later updates.',
  ], M, 3.15, W - 2 * M, 1.6, { size: 12 });
  pageNo(s);
}

/* Data ownership & export */
{
  const s = light(); title(s, 'Data Ownership and Portability', 'Your data, in open formats, at any time');
  grid(s, [
    ['Full JSON export', 'The complete database as a single file — the master backup and the migration format.'],
    ['Per-table CSV', 'Any record type to spreadsheet from the Data & Backup module; nested fields flattened.'],
    ['Printable views', 'Any page printed cleanly via the print stylesheet — the paper world is served.'],
    ['Import & merge', 'JSON import replaces or merges by record id; a safety snapshot is taken before any replace.'],
    ['Snapshots', 'Daily automatic and manual snapshots restorable or downloadable.'],
    ['No lock-in', 'Source-licence and white-label options for organisations that want the platform under their own control.'],
  ], 3, M, 1.5, 2.85, 1.55, 0.2, 0.15, { size: 10.5, headSize: 12.5 });
  pageNo(s);
}

/* Reliability engineering */
{
  const s = light(); title(s, 'Reliability Engineering in the Client', 'What has been done to make a browser application dependable in the field');
  table(s, [
    ['Concern', 'Mitigation shipped'],
    ['Storage quota exhaustion', 'Automatic failover to IndexedDB with committed-write-before-delete migration'],
    ['Data loss on tab close', 'Debounced writes flushed synchronously on hide / close / page-hide'],
    ['Accidental delete / edit', 'Undo journal (50) and recycle bin (300) with UI restore'],
    ['Corruption / bad import', 'Pre-import safety snapshot; daily snapshots; validation of imported files'],
    ['Stale releases on devices', 'Versioned assets, cache-busting service worker, forced fresh precache'],
    ['Silent field errors', 'Global error telemetry to a capped log with user attribution'],
    ['Lock-out by misconfiguration', 'Admins never restricted; dashboard never hideable'],
  ], M, 1.5, W - 2 * M, [2.6, 6.3], { size: 10, rowH: 0.36 });
  facts(s, [['5', 'independent data-safety nets'], ['10', 'daily snapshots retained'], ['300', 'deleted records recoverable']], M, 4.4, W - 2 * M);
  pageNo(s);
}

/* Standards library governance */
{
  const s = light(); title(s, 'Governing the Standards Library', 'Criteria are transcribed from the editions the owner holds — and stated as such');
  bullets(s, [
    'Encoded today: IEEE C57.104-2008 Tables 1 & 3 · IEC 60422:2005 Tables 2 & 5 · IEC 60599 ratio codes · IEC 60076 / IEEE C57.152 / IEEE 43 test presets.',
    'The engine is a single library; adopting a newer edition means updating one table and re-scoring — history stays attributed to the criterion that was in force.',
    'Where a standard permits engineering judgement (e.g. acetylene thresholds by fleet policy), the per-test limit field lets the site set its own value, logged on the record.',
    'The owner\'s wider library (IEC 60076-7, IEC 60137, IEC 60296, IEEE C57.93, CIGRE) is the roadmap for the next criteria to encode.',
  ], M, 1.6, W - 2 * M, 3.3, { size: 12, panel: true });
  pageNo(s);
}

/* IT review checklist */
{
  const s = light(); title(s, 'For the IT / Security Reviewer', 'The answers to the standard questionnaire');
  table(s, [
    ['Question', 'Answer'],
    ['Where does data reside?', 'On the device (localStorage / IndexedDB); exportable; no third-party cloud by default'],
    ['Are credentials hashed?', 'PBKDF2-SHA256, 100 000 iterations, per-user salt, Web Crypto'],
    ['Brute-force protection?', '5 attempts → 60 s lockout; sliding 8 h sessions; 30-day cap on remember-me'],
    ['External dependencies?', 'One pinned CDN (chart library) and Google Fonts; CSP restricts everything else'],
    ['Authorisation model?', 'RBAC (9 × 37) at the router + per-user module visibility; admin-only data tools'],
    ['Audit / logging?', 'Full before/after audit trail; error telemetry; snapshot history'],
    ['Multi-tenant isolation?', 'View-level today; server-enforced isolation is the roadmap backend'],
  ], M, 1.5, W - 2 * M, [2.6, 6.3], { size: 10.5, rowH: 0.36 });
  pageNo(s);
}

/* ═════ CH.10 — PROGRAMME DELIVERY ═════ */
sectionDivider('11', 'Programme Delivery', 'How a fleet programme is run on the platform — people, cadence, training and support.');

/* Implementation plan */
{
  const s = light(); title(s, 'Programme Implementation Plan', 'From pilot to fleet in twelve weeks');
  table(s, [
    ['Phase', 'Weeks', 'Activities', 'Exit criterion'],
    ['Mobilise', '1', 'Devices, admin config, users, roles, module visibility per crew', 'Every user can sign in and sees their workflow'],
    ['Pilot unit', '2–8', 'One transformer end-to-end; standards engine live; weekly QA review', 'Complete dispatch-to-handover record accepted by QA and owner'],
    ['Tune', '9', 'Sidebar, templates, site limits, report formats adjusted from pilot lessons', 'Configuration baseline signed off'],
    ['Roll-out', '10–12', 'Remaining sites and crews; train-the-trainer; go-live support', 'All active units on the platform'],
  ], M, 1.5, W - 2 * M, [1.3, 0.9, 4.2, 2.5], { size: 10, rowH: 0.52 });
  facts(s, [['12 weeks', 'pilot to fleet'], ['1 unit', 'proves the record end-to-end'], ['0 servers', 'no infrastructure project'], ['Weekly', 'QA review of the record']], M, 4.35, W - 2 * M);
  pageNo(s);
}

/* Training */
{
  const s = light(); title(s, 'Training by Role', 'Short, role-specific sessions — the interface follows the workflow people already know');
  grid(s, [
    ['Commissioning engineers', 'Half day: stage records, test entry with auto-verdict, checklists, photos. Practise on demo data first.'],
    ['QA / inspectors', '2 hours: signatures, N/C discipline, audit trail, punch list, report generation.'],
    ['Safety officers', '2 hours: permits, LOTO, hot work, risk assessment, toolbox talks, incidents.'],
    ['Service managers', '2 hours: dashboard, work orders, approvals, fleet health, exports and reports.'],
    ['Administrators', '2 hours: Admin Panel — sidebar, roles, user access, data & backup, snapshots.'],
    ['Customer representatives', '30 minutes: scoped read-only view of their unit and how to export.'],
  ], 3, M, 1.5, 2.85, 1.55, 0.2, 0.15, { size: 10.5, headSize: 12.5 });
  pageNo(s);
}

/* Support model */
{
  const s = light(); title(s, 'Support and Success Model', 'What the tiers include beyond the software');
  table(s, [
    ['Element', 'Starter', 'Professional', 'Enterprise'],
    ['Onboarding', 'Remote, self-serve guides', 'Guided, one site', 'Programme-level, on-site'],
    ['Support channel', 'Email, 2 business days', 'Priority, next business day', 'On-call diagnostic engineering'],
    ['Reviews', '—', 'Quarterly fleet review', 'Monthly + standards updates'],
    ['Configuration', 'Standard', 'Site-tuned templates', 'Custom standards & white-label'],
    ['Updates', 'Included', 'Included', 'Included + roadmap influence'],
  ], M, 1.5, W - 2 * M, [2.0, 2.2, 2.3, 2.4], { size: 10.5, rowH: 0.36 });
  pageNo(s);
}

/* KPIs */
{
  const s = light(); title(s, 'Programme KPIs the Platform Reports', 'Measure the commissioning function, not just the transformer');
  grid(s, [
    ['Record completeness', '% of stages with all mandatory records per unit; gaps visible per site.'],
    ['Test first-pass rate', 'PASS on first attempt by test type — the crew-quality signal.'],
    ['N/C closure time', 'Days from N/C raised to dispositioned; open N/C count per unit.'],
    ['Handover cycle time', 'Energisation to accepted dossier — the revenue-recognition clock.'],
    ['Safety leading indicators', 'Permits issued vs closed on time, toolbox talks held, incidents by type.'],
    ['Fleet health movement', 'Health-index distribution and month-on-month change across the fleet.'],
  ], 3, M, 1.5, 2.85, 1.55, 0.2, 0.15, { size: 10.5, headSize: 12.5 });
  pageNo(s);
}

/* Multi-site governance */
{
  const s = light(); title(s, 'Running Many Sites to One Standard', 'The Admin Panel is the programme\'s configuration authority');
  flow(s, [['Baseline', 'Sidebar, roles, templates and limits set once'], ['Replicate', 'Same configuration exported to every site deployment'], ['Localise', 'Per-user visibility and site limits where justified'], ['Consolidate', 'Exports and fleet health rolled up for the programme']], M, 1.55, W - 2 * M);
  bullets(s, [
    'Every site produces records in the same shape, so consolidated analysis (first-pass rates, N/C patterns, fleet health) is possible without re-keying.',
    'A backend with server-side sync — the next roadmap item — turns this replication into live consolidation.',
  ], M, 3.1, W - 2 * M, 1.6, { size: 12 });
  pageNo(s);
}

/* Risk register for the buyer */
{
  const s = light(); title(s, 'Risks and How They Are Managed', 'The buyer\'s risk register, filled in honestly');
  table(s, [
    ['Risk', 'Mitigation'],
    ['Crew does not adopt', 'Role-trimmed interface, presets, offline reliability, pilot with weekly review'],
    ['Device lost or damaged', 'Daily snapshots, exports, and — with the backend — synced copies'],
    ['Standards edition changes', 'Single-library engine; criterion stored per record; re-score on update'],
    ['Vendor dependency', 'Open export formats; source-licence option'],
    ['Wrong verdict trusted blindly', 'Overrides always possible and logged; auto-verdict is advisory with the limit shown'],
    ['Multi-user conflict', 'Action queue journaled; backend sync with conflict resolution on the roadmap'],
  ], M, 1.5, W - 2 * M, [2.6, 6.3], { size: 10.5, rowH: 0.36 });
  pageNo(s);
}

/* FAQ */
{
  const s = light(); title(s, 'Questions We Are Usually Asked', 'Short answers');
  grid(s, [
    ['Does it need internet?', 'No. Install once; everything works offline. Connectivity is used for updates and future sync.'],
    ['Can we add our own checklists?', 'Yes — templates are managed by the administrator; the IIC-001 checklist is an example of a full checklist built in.'],
    ['Whose standards limits are these?', 'Transcribed from the editions in the owner\'s library; per-test overrides for fleet policy are logged.'],
    ['Can the customer see progress?', 'Yes — a scoped, read-only Customer Representative role for their unit(s).'],
    ['What about photos?', 'Photo log per project and photo references on manual readings; capture with the device camera.'],
    ['Can we run it under our brand?', 'Yes — Enterprise white-label and source-licence options.'],
  ], 3, M, 1.5, 2.85, 1.55, 0.2, 0.15, { size: 10.5, headSize: 12 });
  pageNo(s);
}

/* Glossary */
{
  const s = light(); title(s, 'Glossary', 'Terms used in this deck and in the platform');
  table(s, [
    ['Term', 'Meaning'],
    ['DGA · TDCG', 'Dissolved-gas analysis · total dissolved combustible gas (H₂ + hydrocarbons + CO)'],
    ['BDV · DDF / tan δ', 'Oil breakdown voltage · dielectric dissipation factor'],
    ['IR · PI', 'Insulation resistance · polarisation index (10-min / 1-min IR)'],
    ['SFRA', 'Sweep-frequency response analysis — winding geometry fingerprint'],
    ['DP · 2-FAL', 'Degree of polymerisation of paper · 2-furfural, its marker in oil'],
    ['PTW · LOTO · TBT', 'Permit to work · lock-out / tag-out · toolbox talk'],
    ['N/C · NCR', 'Non-conformance · non-conformance report'],
    ['IIC-001', 'Internal inspection checklist for the active part (60 items)'],
  ], M, 1.5, W - 2 * M, [2.4, 6.5], { size: 10.5, rowH: 0.33 });
  pageNo(s);
}

/* Standards referenced */
{
  const s = light(); title(s, 'Standards Referenced', 'The governing documents behind the platform\'s criteria and methods');
  table(s, [
    ['Standard', 'Subject', 'Used for'],
    ['IEEE C57.104-2008', 'Interpretation of gases in oil-immersed transformers', 'DGA conditions, sampling intervals'],
    ['IEC 60599', 'Mineral-oil-filled equipment in service — DGA interpretation', 'Ratio fault codes'],
    ['IEC 60422:2005', 'Mineral insulating oils — supervision and maintenance', 'Oil in-service limits by category'],
    ['IEC 60296', 'Unused mineral insulating oils', 'New-oil receipt criteria'],
    ['IEC 60076-1 / -3 / -7 / -18', 'Power transformers — general, dielectric, loading, SFRA', 'Test presets, loading guide, SFRA'],
    ['IEC 60137 · IEC 61869', 'Bushings · instrument transformers', 'Bushing and CT checks'],
    ['IEEE C57.152 · IEEE 43', 'Diagnostic field testing · IR of rotating machinery (practice)', 'Test methods, IR / PI'],
    ['IEEE C57.93 · C57.125 · CBIP', 'Installation guide · failure investigation · Indian practice', 'Procedures, investigation, site practice'],
  ], M, 1.5, W - 2 * M, [2.4, 3.9, 2.6], { size: 10, rowH: 0.34 });
  pageNo(s);
}

/* Appendix: module index */
{
  const s = light(); title(s, 'Appendix — Module Index', 'The 88 modules by group (abridged)');
  grid(s, [
    ['Overview (4)', 'Dashboard · Projects · Transformers · Work Orders'],
    ['Workflow stages (30+)', 'Dispatch · Transport · Receipt · Oil log / quality · Foundation · T&P checks / inventory · Oil treatment · Tank checks · Bushings · Device IR · Erection · Vacuum · Pre-comm · Cable · Relay · Protection · Loading · Efficiency · Calibration · Checklist · Charging · Post-charging · Short-circuit · PD · Dielectric · Health · Insulation · Tap changer · Post-comm · Noise · Load · Energy · Thermal · Weather · Performance · Handover'],
    ['Safety (7)', 'PTW · Risk · Hot work · LOTO · Incidents · TBT · Env gates'],
    ['Site ops (9)', 'Signatures · Defects · Punch list · Photos · Shift · Visitors · Attendance · Deviations · Alarms'],
    ['Assets (7)', 'Spares · Materials · Procurement · Equipment · QR · Warranty · Substation'],
    ['Reporting & admin (14)', 'Reports · Daily · Cost · Milestones · Failure · Complaints · Notifications · Search · Users · Settings · Templates · Sync · Audit · Admin panel · Data & backup'],
  ], 2, M, 1.45, 4.35, 1.1, 0.2, 0.1, { size: 9, headSize: 11, flat: true });
  pageNo(s);
}

/* Appendix: sample record */
{
  const s = light(); title(s, 'Appendix — What a Test Record Contains', 'One IR test, as stored');
  table(s, [
    ['Field group', 'Contents'],
    ['Identity', 'Work order · commissioning step · test type IR · conducted by · date'],
    ['Measurement', 'Measured 500 MΩ at 40 °C · corrected to 20 °C 2 000 MΩ · 10-min 900 MΩ · PI 1.80'],
    ['Evaluation', 'Limit 1 000 MΩ (higher is better) · auto-verdict PASS · chosen PASS · override false'],
    ['Instrument', 'Make / model · serial · calibration date · calibration-expired-at-test flag'],
    ['Conditions', 'Ambient temperature · humidity · test voltage · frequency'],
    ['Assurance', 'Witnessed by · standard reference · retest required · notes · raw data JSON'],
    ['Audit', 'Actor · timestamp · before / after states in the audit trail'],
  ], M, 1.5, W - 2 * M, [1.9, 7.0], { size: 10.5, rowH: 0.36 });
  pageNo(s);
}

/* Appendix: sample alerts & HI */
{
  const s = light(); title(s, 'Appendix — Worked Health Index', 'A real unit from the verification run');
  table(s, [
    ['Factor', 'Evidence', 'Score', 'Weight'],
    ['DGA condition', 'Condition 2, TDCG 315 ppm', '65', '30 %'],
    ['Oil quality', 'No test on record', '—', '(re-weighted)'],
    ['Electrical tests', '3 / 3 passed', '100', '20 %'],
    ['Open defects', '1 open, MAJOR', '40', '15 %'],
    ['Service age', 'No year on record', '—', '(re-weighted)'],
  ], M, 1.5, 6.0, [1.6, 2.4, 0.9, 1.1], { size: 10.5, rowH: 0.34 });
  card(s, 6.85, 1.5, 2.6, 3.0, 'Result', 'HI = 70 → GOOD\nConfidence 65 % (three of five factors present)\n\nAdding one oil test and the manufacture year would raise confidence to 100 % and move the score on evidence, not assumption.', { size: 11, fill: C.indigoL, line: C.indigoL });
  pageNo(s);
}

};
