// Ch. Workflow Walk-through (was slides 13–24)
const L = require('./lib');
const { pptx, C, F, W, H, M, pageNo, light, dark, title, bullets, card, stat, table, tag, sectionDivider, flow, grid, callout, facts } = L;

module.exports = function part1c() {

/* 13 */ sectionDivider('04', 'Workflow Walk-through', 'What the engineer actually captures at each stage — and what the system does with it.');

/* 14 · Dispatch */
{
  const s = light(); title(s, 'Stage 1 — Factory Dispatch', 'The birth record starts at the factory gate');
  bullets(s, [
    'Dispatch reference, dates, dispatched-by; consignment group to link multiple equipment for one customer or site.',
    'Transportation type — single mode or multimodal — with the mode chain (Road › Sea › Rail › Road) and the number of shock-recorder and SFRA reading locations required.',
    'Shock recorder serial and start date-time; max-g on X/Y/Z axes against the CIGRE 3 g alarm limit.',
    'Cold-factory-test IR: HV–E, LV–E, HV–LV in GΩ, test voltage and duration.',
    'Dry-air / N₂ condition at dispatch: dew point (≤ −25 °C) and positive pressure; medium selector including oil-filled main tank.',
    'En-route pressure log: date-time, km per day, cumulative km, gauge value and photo reference — the transporter\'s inputs, on the valve-open-then-close procedure.',
  ], M, 1.55, 5.5, 3.2, { size: 11, panel: true });
  card(s, 6.5, 1.5, 2.95, 3.25, 'Why it matters', 'Transport is the first place a transformer can be damaged and the last place anyone looks two years later. Recording shock, pressure and IR at dispatch creates the baseline every later comparison depends on.', { fill: C.indigoL, line: C.indigoL, size: 11.5 });
  pageNo(s);
}

/* 15 · Transport */
{
  const s = light(); title(s, 'Stage 2 — Transport Log', 'Phase-driven: the form changes with the leg of the journey');
  flow(s, [['Pre-Loading', 'Recorder start, baseline SFRA, permits, escort'], ['In Transit / Legs', 'Road · port · sea · rail — per-leg readings'],
           ['At Destination', 'Recorder status, arrival pressure & dew point'], ['After Unloading', 'SFRA comparison, leakage check, sign-off']], M, 1.55, W - 2 * M);
  bullets(s, [
    'Multimodal moves get SFRA at every mode shift with a PASS / FAIL / Skipped-with-waiver status per leg — the CIGRE TF 15.01.09 practice.',
    'Reading-location counts for shock recorders and for pressure / dew point / humidity are declared up front so nothing is skipped en route.',
    'Escort requirements (police, pilot vehicle), permits, vehicle type and contractor are attached to the same record as the readings.',
  ], M, 3.05, W - 2 * M, 1.35, { size: 11.5 });
  callout(s, M, 4.45, W - 2 * M, 0.55, 'Outcome:', 'a per-leg evidence trail that turns "it arrived fine" into a signed, comparable record.', { size: 11 });
  pageNo(s);
}

/* 16 · Receipt */
{
  const s = light(); title(s, 'Stage 3 — Main Tank Receipt Inspection', 'Arrival, pre-erection measurement, monthly storage checks and daily dry-air monitoring');
  bullets(s, [
    'Filling medium as received — gas / dry air or oil — switches the data set: pressure, dew point, gas temperature and humidity for gas-filled; oil level, BDV, moisture for oil-filled.',
    'Instrument makes and calibration validity for both the IR tester and the dew-point meter — traceability at the record level.',
    'Impact-recorder count, status at removal, date-time of removal.',
    'Core insulation test: CC–G, CL–G, CC–CL at 1 kV; shield IR for shunt reactors.',
    'Received-condition of accessories, bushing packing cases, control cubicles, instruments / valves / gaskets, small pipelines and turrets.',
    'Cooler pipelines, radiators, conservators, headers; 5 PSI / 24 h pressure test result.',
  ], M, 1.55, 5.5, 3.3, { size: 11, panel: true });
  card(s, 6.5, 1.5, 2.95, 1.6, '90-day rule', 'Pre-erection storage must not exceed 90 days including transport. The system flags the storage clock at every inspection entry.', { fill: 'FFF7ED', line: 'FFF7ED', size: 11 });
  card(s, 6.5, 3.3, 2.95, 1.6, 'Photo record', 'All manual readings can be photographed and referenced — the gauge, the meter, the tag.', { fill: C.tealL, line: C.tealL, size: 11 });
  pageNo(s);
}

/* 17 · Oil receipt */
{
  const s = light(); title(s, 'Stage 4 — Oil Receipt at Site', 'Oil management log and quality report per IS 335 / IEC 60296 / IEC 60422');
  table(s, [
    ['Receipt check', 'Recorded', 'Criterion in system'],
    ['Reception method', 'Tanker / drums / ISO; vehicle no.', '—'],
    ['Leakage / seal check', 'PASS / FAIL', 'Any FAIL → hold'],
    ['Pre-drain BDV', 'kV', 'Per IEC 60422 category'],
    ['Pre-drain moisture', 'ppm', 'Per IEC 60422 category'],
    ['Acidity', 'mgKOH/g', 'Limit 0.05 (new oil)'],
    ['Interfacial tension', 'mN/m', 'Min 28 (guide)'],
    ['Tan δ at 90 °C', '—', 'Limit 0.002 (new oil)'],
    ['CEA acceptance', 'ACCEPTED / CONDITIONAL / REJECTED', 'Governs release'],
  ], M, 1.5, 6.0, [1.8, 2.5, 1.7], { size: 9.5, rowH: 0.38 });
  card(s, 6.85, 1.5, 2.6, 3.2, 'DGA belongs later', 'Per the design review, dissolved-gas analysis is not performed on new oil at receipt. DGA sits in the Post-Charging section where it is diagnostic — the sidebar reflects that.', { fill: C.indigoL, line: C.indigoL, size: 11 });
  pageNo(s);
}

/* 18 · Foundation & T&P */
{
  const s = light(); title(s, 'Stages 5–6 — Foundation Checks and T&P Readiness', 'Civil readiness and the tools that will do the job');
  card(s, M, 1.5, 4.35, 3.4, 'Foundation Check', '• Flatness, rail alignment and level (roller-based), surface condition\n• Drain pit, anchor bolts, earth pit, cable trench, firewall, oil containment\n• Access-road inspection from main road to substation\n• Unloading & placement method — manual jacking (Indian practice), crane, SPMT, rollers\n• Pass / Observation / Fail with notes', { size: 11 });
  card(s, 5.1, 1.5, 4.35, 3.4, 'T&P Checks & Inventory', '• Oil tank, filter machine (6 000–10 000 L/h), dry-air generator (60–100 CFM), vacuum plant\n• Storage-tank cleanliness (8 items) and filter-machine readiness (9 items) checklists\n• Inventory grouped by function: mechanical lifting & fixing · oil storage & processing · electrical testing\n• Calibration tracking with expiry, certificate and agency\n• Drum moisture check, tank-1 BDV / ppm after filtration', { size: 11 });
  pageNo(s);
}

/* 19 · Internal inspection */
{
  const s = light(); title(s, 'Stage 7 — Main Tank Internal Inspection', 'TRAFO-SITE-IIC-001: 60 checklist items across nine sections, built into the app');
  [['B', 'Permits & Safety', '10 items'], ['C', 'Dry-Air Control', '6 items'], ['D', 'Core & Clamping', '8 items'], ['E', 'Windings & Insulation', '8 items'],
   ['F', 'Leads & Connections', '7 items'], ['G', 'Tap Selector & CTs', '7 items'], ['H', 'Tank & FME', '7 items'], ['J', 'Closure', '7 items'], ['I', 'Electrical Checks', '3 measurements']]
  .forEach(([k, l, c], i) => {
    const x = M + (i % 3) * 3.05, y = 1.5 + Math.floor(i / 3) * 0.95;
    s.addShape(pptx.ShapeType.roundRect, { x, y, w: 2.85, h: 0.8, fill: { color: C.bgAlt }, line: { color: C.line, width: 0.75 }, rectRadius: 0.08 });
    s.addText(k, { x: x + 0.12, y: y + 0.12, w: 0.5, h: 0.55, fontFace: F.head, fontSize: 22, bold: true, color: C.indigo, margin: 0 });
    s.addText(l, { x: x + 0.65, y: y + 0.1, w: 2.1, h: 0.32, fontFace: F.body, fontSize: 11.5, bold: true, color: C.ink, margin: 0 });
    s.addText(c, { x: x + 0.65, y: y + 0.42, w: 2.1, h: 0.3, fontFace: F.body, fontSize: 10, color: C.slate, margin: 0 });
  });
  s.addText([{ text: 'OK / N/C / N/A per item with remarks.  ', options: { bold: true, color: C.ink } },
    { text: 'Any N/C automatically downgrades a PASS to Observation and prompts an NCR reference — the checklist cannot be closed with an open non-conformance.', options: { color: C.slate } }],
    { x: M, y: 4.3, w: W - 2 * M, h: 0.6, fontFace: F.body, fontSize: 12, margin: 0 });
  pageNo(s);
}

/* 20 · Pre-erection */
{
  const s = light(); title(s, 'Stage 8 — Pre-Erection Tests', 'Bushings per IEC 60137, CTs per IEC 61869, device IR and atmospheric monitoring');
  card(s, M, 1.5, 2.9, 3.4, 'Bushing Assessment', 'Per-bushing C1 / C2 capacitance and tan δ against factory values; ΔC1 % auto-computed; PASS / CAUTION / FAIL auto-verdict. Bushing count varies per unit — enter the number, generate rows (12+ supported).', { size: 11 });
  card(s, 3.55, 1.5, 2.9, 3.4, 'CT Checks', 'M01–M10 mechanical (nameplate, markings, polarity, mounting, clamping) and E01–E05 electrical (IR, Rct, polarity, ratio, magnetisation / knee-point) — the IEC 61869 / IEEE C57.13 set, with the open-secondary safety rule.', { size: 11 });
  card(s, 6.55, 1.5, 2.9, 3.4, 'Device IR & Atmosphere', 'Buchholz, PRDs, MOG, OSR, OFI, pumps, fans, cable and loop IR at 500 V / 1 kV with a 100 MΩ loop rule; daily dew point, temperature, RH and exposure hours through the erection window.', { size: 11 });
  pageNo(s);
}

/* 21 · Erection / vacuum */
{
  const s = light(); title(s, 'Stages 9–10 — Erection Log and Vacuum Processing', 'The moisture battle: exposure control, evacuation, oil filling and filtration');
  flow(s, [['Erection Log', 'Exposure clock, weather, dry-air, MBox cabling checks'], ['Vacuum', 'Level (mbar), hold duration, leak rate, OLTC equalisation'],
           ['Oil Filling', 'Under vacuum; BDV / ppm of filling oil'], ['Filtration', 'Passes, temperature, vacuum, flow; final BDV / ppm']], M, 1.55, W - 2 * M);
  bullets(s, [
    'The daily atmospheric log and cumulative exposure hours are the evidence that dry-air discipline was actually held — auditable per day.',
    'Vacuum-processing records carry the hold test, dry-air repressurisation and OLTC diverter equalisation data that reviewers routinely ask for.',
    'Oil filtration & treatment log: initial vs final BDV, moisture, colour; filter pressure, temperature, vacuum and pump rate — per treatment type.',
  ], M, 3.1, W - 2 * M, 1.85, { size: 12 });
  pageNo(s);
}

/* 22 · Pre-comm tests */
{
  const s = light(); title(s, 'Stage 11 — Pre-Commissioning Tests', 'The electrical test set with automatic evaluation against IEC / IEEE criteria');
  table(s, [
    ['Test', 'Recorded', 'Auto-evaluated as', 'Standard'],
    ['Insulation resistance / PI', 'MΩ at 1 & 10 min, temperature', 'Corrected to 20 °C; PI ≥ 1.3–2', 'IEEE 43 practice'],
    ['Turns ratio', 'Error % vs nameplate, per tap', 'Lower is better; ±0.5 %', 'IEC 60076-1'],
    ['Winding / DC resistance', 'Divergence %', '≤ 2 % phase-to-phase', 'IEC 60076-1'],
    ['Tan δ (winding)', '% at test temperature', '≤ 0.5 %, corrected to 20 °C', 'IEC 60247 / 60422'],
    ['Capacitance', 'ΔC % vs nameplate', '≤ 5 %; step change → hold', 'IEEE C57.152'],
    ['SFRA', 'Correlation coefficient', '≥ 0.95 worst band', 'IEC 60076-18'],
    ['Oil BDV', 'kV', 'Per IEC 60422 category', 'IEC 60156'],
    ['DGA (governing gas)', 'ppm', 'C57.104 condition + rate', 'IEEE C57.104-2008'],
  ], M, 1.5, W - 2 * M, [2.2, 2.4, 2.4, 1.9], { size: 9.5, rowH: 0.31 });
  s.addText('Verdicts are direction-aware with a ±5 % marginal band; an override against the computed result requires a written justification and is flagged on the record.',
    { x: M, y: 4.55, w: W - 2 * M, h: 0.5, fontFace: F.body, fontSize: 11, color: C.slate, italic: true, margin: 0 });
  pageNo(s);
}

/* 23 · Charging → post-charging */
{
  const s = light(); title(s, 'Stages 12–14 — Charging Clearance to Post-Charging & HV Tests', 'The gate, the energisation, and the tests that prove it');
  card(s, M, 1.5, 4.35, 1.6, 'Charging Clearance Gate', 'A formal go / no-go: all pre-commissioning tests passed, protection settings verified, permits closed, checklists signed. Nothing energises without the gate record.', { size: 11, fill: 'FFF7ED', line: 'FFF7ED' });
  card(s, 5.1, 1.5, 4.35, 1.6, 'Post-Charging Checks', 'No-load current and vibration, cooling behaviour, alarm and trip verification, first DGA sample after energisation.', { size: 11 });
  card(s, M, 3.3, 2.85, 1.65, 'HV & Diagnostic Suite', 'Short-circuit, partial discharge, dielectric, DGA analysis, health index, insulation ageing, tap changer.', { size: 10.5 });
  card(s, 3.55, 3.3, 2.85, 1.65, 'DGA Analysis', 'IEEE C57.104 conditions per gas, TDCG rate, Table-3 sampling interval; Rogers, IEC 60599 ratios and Duval triangles.', { size: 10.5 });
  card(s, 6.55, 3.3, 2.9, 1.65, 'Post-Commissioning Log', 'Noise / vibration, load profile, energy meter, thermal imaging, weather, performance report, handover report.', { size: 10.5 });
  pageNo(s);
}

/* 24 · Handover */
{
  const s = light(); title(s, 'Stage 15 — Handover', 'The deliverable is a queryable birth record, not a binder');
  bullets(s, [
    'Handover report and work certificate generated from the record — with the full stage-by-stage evidence trail behind them.',
    'Every test carries its instrument, serial, calibration date, witness and standard reference; every checklist carries who, when and the N/C disposition.',
    'The customer representative role gives the utility a scoped, read-only view of their own unit — before, during and after handover.',
    'Full JSON export of the unit\'s data, per-table CSV export, and printable views for the paper world that still exists.',
  ], M, 1.55, 5.5, 3.3, { size: 12, panel: true });
  s.addShape(pptx.ShapeType.roundRect, { x: 6.5, y: 1.5, w: 2.95, h: 3.4, fill: { color: C.navy }, line: { color: C.navy }, rectRadius: 0.1 });
  s.addText('“The value was not the data — it was that the data was complete, comparable and still there when the question was asked.”',
    { x: 6.7, y: 1.7, w: 2.55, h: 3.0, fontFace: F.head, fontSize: 14, italic: true, color: C.white, valign: 'middle', margin: 0 });
  pageNo(s);
}

};
