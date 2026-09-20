// Slides 1–24: title, agenda, Ch.1 Problem, Ch.2 Platform, Ch.3 Workflow
const L = require('./lib');
const { pptx, C, F, W, H, M, pageNo, light, dark, title, bullets, card, stat, table, tag, sectionDivider, flow, grid, callout, facts } = L;

module.exports = function part1() {

/* 1 · TITLE */
{
  const s = dark();
  s.addShape(pptx.ShapeType.ellipse, { x: 6.9, y: -1.2, w: 5.2, h: 5.2, fill: { color: C.navyMid }, line: { color: C.navyMid } });
  s.addShape(pptx.ShapeType.ellipse, { x: 8.1, y: 2.4, w: 3.4, h: 3.4, fill: { color: C.indigo }, line: { color: C.indigo } });
  s.addText('TRANSFORMER FSP', { x: M, y: 0.7, w: 6, h: 0.4, fontFace: F.body, fontSize: 12, bold: true, color: C.lavD, charSpacing: 4, margin: 0 });
  s.addText('The Field Service\nPlatform for Power\nTransformers.', { x: M, y: 1.15, w: 6.2, h: 2.2, fontFace: F.head, fontSize: 40, bold: true, color: C.white, margin: 0, lineSpacingMultiple: 0.95 });
  s.addText('One offline-first system that carries a transformer from factory dispatch through transport, receipt, erection, testing, commissioning and handover — with IEC / IEEE acceptance criteria built in.',
    { x: M, y: 3.45, w: 6.0, h: 0.95, fontFace: F.body, fontSize: 13.5, color: C.lav, margin: 0 });
  s.addText('Technical & Commercial Overview  •  v5', { x: M, y: 4.75, w: 6, h: 0.3, fontFace: F.body, fontSize: 11, color: C.lavD, margin: 0 });
  pageNo(s);
}

/* 2 · Agenda */
{
  const s = light(); title(s, 'What This Deck Covers', 'Eleven chapters — from the field problem, through the machine itself, to programme delivery');
  [['01', 'The Problem', 'Why commissioning still runs on paper'],
   ['02', 'The Platform', 'What Transformer FSP is and how it works'],
   ['03', 'The Transformer', 'Anatomy, ageing, failure modes — the machine itself'],
   ['04', 'Workflow Walk-through', 'Every stage, dispatch to handover'],
   ['05', 'Engineering Depth', 'Standards engine, diagnostics, health index'],
   ['06', 'Architecture & Security', 'Offline-first, resilient, defensible'],
   ['07', 'Value & Commercials', 'ROI, deployment, pricing, roadmap'],
   ['08', 'Safety & Site Operations', 'Permits, LOTO, incidents, materials, diary'],
   ['09', 'Diagnostics Deep-Dive', 'Gases, ratios, moisture, SFRA, bushings, PD'],
   ['10', 'Data, Governance & Assurance', 'Audit, traceability, ownership, IT review'],
   ['11', 'Programme Delivery', 'Implementation, training, support, KPIs']].forEach(([num, h, d], i) => {
    const col = i < 6 ? 0 : 1, row = i < 6 ? i : i - 6;
    const x = M + col * 4.6, y = 1.5 + row * 0.58;
    s.addText(num, { x, y, w: 0.55, h: 0.5, fontFace: F.head, fontSize: 19, bold: true, color: C.indigo, margin: 0, valign: 'middle' });
    s.addText(h, { x: x + 0.6, y: y + 0.01, w: 3.6, h: 0.27, fontFace: F.head, fontSize: 12.5, bold: true, color: C.ink, margin: 0, fit: 'shrink' });
    s.addText(d, { x: x + 0.6, y: y + 0.27, w: 3.6, h: 0.24, fontFace: F.body, fontSize: 9.5, color: C.slate, margin: 0, fit: 'shrink' });
  });
  pageNo(s);
}

/* 3 */ sectionDivider('01', 'The Problem', 'A ₹3–8 crore asset is commissioned with clipboards, WhatsApp photos and spreadsheets that never meet.');

/* 4 · Cost of paper */
{
  const s = light(); title(s, 'The Cost of Paper-Based Commissioning', 'Every stage generates evidence — almost none of it survives to the asset record');
  stat(s, M, 1.55, 2.9, '15+', 'stages from dispatch to handover, each with its own checklist owner', C.indigo);
  stat(s, 3.55, 1.55, 2.9, '40+', 'record types — logs, tests, permits, checklists, photos, signatures', C.copper);
  stat(s, 6.55, 1.55, 2.9, '0', 'places where all of it lives together in a searchable, auditable form', C.red);
  s.addShape(pptx.ShapeType.roundRect, { x: M, y: 3.35, w: W - 2 * M, h: 1.45, fill: { color: C.indigoL }, line: { color: C.indigoL }, rectRadius: 0.1 });
  s.addText([{ text: 'The pattern is universal.  ', options: { bold: true, color: C.ink } },
    { text: 'Dispatch data sits with the factory, transport readings with the hauler, IR values in an engineer\'s notebook, oil results as a lab PDF, and the internal-inspection checklist in a site file. When a unit gasses two years later, the birth record that would explain it cannot be reassembled.', options: { color: C.slate } }],
    { x: M + 0.25, y: 3.45, w: W - 2 * M - 0.5, h: 1.25, fontFace: F.body, fontSize: 13, margin: 0, valign: 'middle' });
  pageNo(s);
}

/* 5 · Who feels it */
{
  const s = light(); title(s, 'Who Feels the Pain', 'Five stakeholders, five different frustrations with the same root cause');
  grid(s, [
    ['OEM Service Manager', 'Cannot see site progress or defect status without phone calls; warranty disputes lack evidence.', { icon: '1' }],
    ['Site Commissioning Engineer', 'Re-types the same nameplate data into six forms; carries reference limits in memory.', { icon: '2', iconBg: C.copper }],
    ['QA / Third-Party Inspector', 'Signs off on checklists that cannot be traced to instruments, calibration or witnesses.', { icon: '3', iconBg: C.teal }],
    ['Utility Asset Owner', 'Receives a handover binder — not a queryable record — for a 40-year asset.', { icon: '4' }],
    ['Safety Officer', 'Permits, LOTO and confined-space entries tracked separately from the work they govern.', { icon: '5', iconBg: C.copper }],
  ], 3, M, 1.55, 2.85, 1.55, 0.2, 0.2, { size: 10.5, headSize: 12.5 });
  pageNo(s);
}

/* 6 · Asymmetry */
{
  const s = light(); title(s, 'Why It Matters: the Failure Asymmetry', 'Commissioning quality is the cheapest lever on a 40-year asset');
  stat(s, M, 1.5, 2.9, '0.4–1 %', 'major failure rate per transformer-year (CIGRE surveys)', C.indigo);
  stat(s, 3.55, 1.5, 2.9, '12–24 mo', 'replacement lead time for an EHV-class unit', C.copper);
  stat(s, 6.55, 1.5, 2.9, '10–30×', 'cost asymmetry: planned intervention vs in-service failure', C.red);
  bullets(s, [
    'A significant share of early-life failures trace back to transport damage, moisture ingress during erection, or defects missed at commissioning — all detectable at the time, if the evidence is captured and compared.',
    'The birth record — dispatch IR, transport shock, exposure hours, dry-out data, factory-vs-site test comparison — is the single most valuable diagnostic asset the unit will ever have.',
    'Transformer FSP exists to make that record complete, standards-checked and permanent by default.',
  ], M, 3.35, W - 2 * M, 1.6, { size: 12, panel: true });
  pageNo(s);
}

/* 7 */ sectionDivider('02', 'The Platform', 'One application, 88 modules, every stage of the transformer field-service lifecycle — designed for the site, not the office.');

/* 8 · One slide */
{
  const s = light(); title(s, 'Transformer FSP in One Slide', 'A progressive web app that installs on any device and works with no network at all');
  grid(s, [
    ['Offline-first', 'Installs like an app on phone, tablet or laptop. Full function with zero connectivity — the norm at a remote substation.', { icon: '1' }],
    ['Workflow-native', 'The sidebar is the commissioning sequence: 15 numbered stages from Factory Dispatch to Post-Commissioning Log.', { icon: '2', iconBg: C.copper }],
    ['Standards-checked', 'IEC 60422, IEEE C57.104, IEC 60599, IEC 60076 acceptance criteria applied automatically at data entry.', { icon: '3', iconBg: C.teal }],
    ['Role-secured', '9 roles, 37 permission keys, per-user module visibility; hashed credentials, lockout, sliding sessions.', { icon: '4' }],
    ['Self-protecting', 'Undo, recycle bin, daily snapshots, IndexedDB failover, error telemetry — data loss is engineered out.', { icon: '5', iconBg: C.copper }],
    ['Fleet-aware', 'Evidence-computed health index and standards-driven alerts turn records into decisions.', { icon: '6', iconBg: C.teal }],
  ], 3, M, 1.55, 2.9, 1.7, 0.1, 0.15, { size: 11 });
  pageNo(s);
}

/* 9 · By the numbers */
{
  const s = dark(); title(s, 'By the Numbers', 'Measured from the current codebase — not marketing estimates', true);
  [['88', 'functional modules'], ['150', 'application routes'], ['60,600', 'lines of application code'], ['40+', 'record types / data tables'],
   ['9 × 37', 'roles × permission keys'], ['15', 'workflow stages in sequence'], ['4', 'international standards encoded'], ['60', 'items in the internal-inspection checklist']]
  .forEach(([b, l], i) => {
    const x = M + (i % 4) * 2.28, y = 1.55 + Math.floor(i / 4) * 1.75;
    s.addText(b, { x, y, w: 2.1, h: 0.85, fontFace: F.head, fontSize: 34, bold: true, color: C.lavD, margin: 0 });
    s.addText(l, { x, y: y + 0.85, w: 2.1, h: 0.5, fontFace: F.body, fontSize: 11.5, color: C.lav, margin: 0 });
  });
  pageNo(s);
}

/* 10 · 15 stages */
{
  const s = light(); title(s, 'The Workflow Is the Product', 'Fifteen numbered stages mirror how a transformer is actually put into service');
  const stages = ['Factory Dispatch', 'Transport Log', 'Main Tank Receipt', 'Oil Receipt', 'Foundation Checks', 'T&P Checks (ETC)', 'Main Tank Internals', 'Pre-Erection Tests',
    'Erection Log', 'Vacuum Processing', 'Pre-Comm Tests', 'Comm. Checklist', 'Charging Clearance', 'Post-Charging & HV', 'Post-Comm Log'];
  const cols = 5, bw = (W - 2 * M - 0.6) / cols;
  stages.forEach((st, i) => {
    const x = M + (i % cols) * (bw + 0.15), y = 1.55 + Math.floor(i / cols) * 1.1;
    const fill = i < 5 ? C.indigoL : i < 10 ? 'FFF7ED' : C.tealL, col = i < 5 ? C.indigo : i < 10 ? C.copper : C.teal;
    s.addShape(pptx.ShapeType.roundRect, { x, y, w: bw, h: 0.92, fill: { color: fill }, line: { color: C.line, width: 0.75 }, rectRadius: 0.08 });
    s.addText(String(i + 1), { x: x + 0.1, y: y + 0.08, w: 0.4, h: 0.35, fontFace: F.head, fontSize: 15, bold: true, color: col, margin: 0 });
    s.addText(st, { x: x + 0.1, y: y + 0.42, w: bw - 0.2, h: 0.45, fontFace: F.body, fontSize: 10.5, bold: true, color: C.ink, margin: 0 });
  });
  s.addText('Arrival & Preparation  ·  Erection & Processing  ·  Testing, Energisation & Handover', { x: M, y: 4.78, w: W - 2 * M, h: 0.3, fontFace: F.body, fontSize: 10.5, color: C.muted, align: 'center', margin: 0 });
  pageNo(s);
}

/* 11 · Support modules */
{
  const s = light(); title(s, 'Beyond the Sequence: Supporting Modules', 'Everything a site runs on, in the same record');
  grid(s, [
    ['Safety & Permits', 'PTW · Risk Assessment · Hot Work · LOTO · Incidents · Toolbox Talks · Environmental Gates'],
    ['Site Operations', 'Signatures · Defects · Punch List · Photo Log · Shift Handover · Visitors · Attendance · Deviations · Alarms'],
    ['Assets & Resources', 'Spare Parts · Materials · Procurement · Equipment · QR Manager · Warranty · Substation'],
    ['Reporting & Analytics', 'Reports · Daily Reports · Cost Tracker · Milestones · Health Index · Failure Analysis · Performance'],
    ['Quality & Standards Tests', 'Bushing (IEC 60137) · PD · Dielectric · Short-Circuit · Loading Guide · Oil Quality · Protection · Efficiency'],
    ['Administration', 'Users · Settings · Templates · Sync · Audit · Admin Panel · Data & Backup'],
  ], 2, M, 1.5, 4.35, 1.05, 0.2, 0.15, { size: 10.5, headSize: 12.5 });
  pageNo(s);
}

/* 12 · Roles */
{
  const s = light(); title(s, 'Nine Roles, One Record', 'Everyone works in the same system and sees exactly what their role needs');
  table(s, [
    ['Role', 'Typical user', 'What they own'],
    ['Administrator', 'Platform owner', 'Users, settings, module visibility, data & backup'],
    ['Service Manager', 'OEM field-service head', 'Projects, work orders, approvals, reports'],
    ['Plant Head', 'Site / plant leadership', 'Oversight, audit, sign-off'],
    ['Manufacturer Engineer', 'OEM commissioning engineer', 'All technical stages, tests, logs'],
    ['QA Inspector', 'Quality function', 'Checklists, signatures, punch list, defects'],
    ['Third-Party Inspector', 'Independent witness', 'Test witnessing, standards-based tests'],
    ['Safety Officer', 'HSE', 'Permits, LOTO, hot work, incidents, TBT'],
    ['Customer Representative', 'Utility / owner', 'Read-scoped view of their unit(s)'],
    ['Viewer', 'Management / auditor', 'Read-only'],
  ], M, 1.45, W - 2 * M, [2.0, 2.6, 4.3], { size: 10, rowH: 0.285 });
  facts(s, [['9 roles', 'from Administrator to Viewer'], ['37 keys', 'permission checks at the router'], ['1 record', 'everyone works in the same data']], M, 4.5, W - 2 * M);
  pageNo(s);
}

};
