// New chapter: THE TRANSFORMER — the machine the platform serves. Inserted after Ch.2 The Platform.
const L = require('./lib');
const { pptx, C, F, W, H, M, pageNo, light, dark, title, bullets, card, stat, table, tag, sectionDivider, flow, grid, callout, facts } = L;

module.exports = function part1b() {

sectionDivider('03', 'The Transformer', 'The machine the platform serves — what it is, how it is built, why each part fails, and how every part maps to a record in the system.');

/* Anatomy */
{
  const s = light(); title(s, 'Anatomy of a Power Transformer', 'Eight subsystems — each with its own failure physics and its own place in the record');
  grid(s, [
    ['Core', 'Grain-oriented silicon-steel laminations, step-lap joints, single-point earthed. Carries flux; source of no-load loss, noise and circulating-current heating.', { icon: '1' }],
    ['Windings', 'Copper conductors, paper-wrapped, radially and axially spaced. Carry load current; the dielectric and short-circuit-strength heart of the unit.', { icon: '2', iconBg: C.copper }],
    ['Insulation system', 'Kraft paper on conductor + pressboard barriers + mineral oil. Ages irreversibly; moisture and heat are its enemies.', { icon: '3', iconBg: C.teal }],
    ['Tank & conservator', 'Steel tank under oil, expansion via conservator with air-cell or breather; gasketed manways and turrets.', { icon: '4' }],
    ['Bushings', 'Condenser-graded oil-impregnated paper (or RIP) terminations; C1 main and C2 tap capacitances.', { icon: '5', iconBg: C.copper }],
    ['Tap changer', 'OLTC (on-load: diverter + selector) or DETC (off-circuit). The only moving part; a leading failure source.', { icon: '6', iconBg: C.teal }],
    ['Cooling', 'Radiators, fans, pumps, oil-flow guides; ONAN → OFAF / ODAF stages. Cooling performance is life performance.', { icon: '7' }],
    ['Protection & accessories', 'Buchholz, PRD, MOG, OSR, OTI / WTI, CTs, marshalling box — the nervous system that trips before failure.', { icon: '8', iconBg: C.copper }],
  ], 4, M, 1.5, 2.15, 1.65, 0.1, 0.12, { size: 9.5, headSize: 11.5 });
  pageNo(s);
}

/* Nameplate */
{
  const s = light(); title(s, 'The Nameplate — the Data the Platform Starts From', 'Entered once at the transformer record; reused by every stage, test and calculation');
  table(s, [
    ['Nameplate item', 'In the record', 'Where the platform uses it'],
    ['MVA rating(s)', 'Rated power, multiple ratings for autos', 'Loading guide, health index, efficiency'],
    ['Voltage ratio · tertiary', 'HV / LV / tertiary kV and currents', 'IEC 60422 oil category; ratio-test presets'],
    ['Vector group · application', 'YNd11 etc.; auto / GT / two-winding / furnace / reactor …', 'Test set selection; CT polarity checks'],
    ['Impedance(s) · losses', '% Z per winding pair; no-load and load loss', 'Short-circuit withstand; efficiency calc'],
    ['Cooling class · temperature rise', 'ONAN / ONAF / OFAF …; top-oil and winding rise', 'Hot-spot model exponents; thermal imaging baseline'],
    ['BIL · insulation class', 'HV / LV impulse levels', 'Dielectric test presets'],
    ['Tap changer', 'Type (OLTC / DETC), range, steps', 'Tap-wise ratio & resistance tests; OLTC DGA'],
    ['Oil volume · weight', 'Litres; total kg', 'Oil receipt quantities; transport / foundation load'],
  ], M, 1.5, W - 2 * M, [2.4, 3.2, 3.3], { size: 9.5, rowH: 0.34 });
  pageNo(s);
}

/* Lifecycle */
{
  const s = light(); title(s, 'The Life of a Transformer — and Where the Record Begins', 'Design to disposal; the platform owns the middle third and feeds the rest');
  flow(s, [['Design & manufacture', 'GTP, drawings, factory tests — the reference values'], ['Dispatch & transport', 'The first place damage occurs; the birth record starts'],
           ['Erection & commissioning', 'Moisture battle, tests, energisation — the platform\'s core'], ['Service life', 'DGA, oil, thermal, health index — decades'],
           ['End of life', 'Refurbish, derate, replace — decided on evidence']], M, 1.6, W - 2 * M);
  bullets(s, [
    'The unit will run 30–40 years on the strength of decisions made in a few weeks on site — that is why the birth record matters more than any single later test.',
    'Factory test values are entered as references (nameplate C1 / tan δ, ratio, resistance, losses) so every site test is a comparison, not an isolated number.',
    'The Transformers module carries status through the lifecycle: in transit → received → pre-erection → erection → pre-commissioning → commissioning → energised → handed over → in service → decommissioned.',
  ], M, 3.2, W - 2 * M, 1.7, { size: 11.5, panel: true });
  pageNo(s);
}

/* Failure modes */
{
  const s = light(); title(s, 'Why Transformers Fail — and Which Record Catches It', 'Failure-location statistics point at the tap changer, bushings and windings');
  table(s, [
    ['Failure origin', 'Typical share', 'Mechanism', 'Platform record that catches it'],
    ['OLTC / mechanism', '~25–30 %', 'Contact wear, diverter arcing, synchronism drift', 'Winding resistance per tap · OLTC compartment DGA · tap-changer module'],
    ['Bushings', '~10–15 % (highest consequence)', 'C1 partial breakdown, moisture under flange', 'C1 / C2 capacitance & tan δ vs factory · IEC 60137 module'],
    ['Windings', '~15–20 %', 'Ageing-driven dielectric or mechanical failure', 'DGA · SFRA · IR / PI · tan δ · short-circuit withstand'],
    ['Leads & connections', '~5–10 %', 'Thermal defects at joints, crimps, draw-leads', 'DGA T1–T3 pattern · winding resistance · thermal imaging'],
    ['Core / tank / cooling', 'remainder', 'Circulating currents, shield discharge, pump / valve failure', 'Core IR at receipt · thermal imaging · loading guide'],
  ], M, 1.5, W - 2 * M, [1.7, 1.6, 2.7, 2.9], { size: 10, rowH: 0.42 });
  s.addText('Shares indicative — CIGRE TB 642 substation-transformer surveys; population-specific rates vary.', { x: M, y: 4.55, w: W - 2 * M, h: 0.3, fontFace: F.body, fontSize: 9.5, color: C.muted, italic: true, margin: 0 });
  pageNo(s);
}

/* Insulation ageing */
{
  const s = light(); title(s, 'The Insulation System Ages — Irreversibly', 'Paper, oil and moisture in a loop; the platform intercepts it at every stage');
  flow(s, [['Heat + O₂ + time', 'Service stress on the oil'], ['Oil oxidises', 'Acids and water form'], ['Paper hydrolyses', 'Chain scission accelerates'],
           ['DP falls', 'Furans and fibres released'], ['Withstand drops', 'PD, gassing — back to heat']], M, 1.55, W - 2 * M, C.redL);
  table(s, [
    ['Ageing driver', 'Rule of thumb', 'Where the platform controls or watches it'],
    ['Temperature', 'Ageing rate doubles every ~6 K at the hot-spot', 'Loading guide, thermal imaging, cooling checks'],
    ['Moisture', 'Life halves per doubling of paper water content', 'Dry-air / dew point at every stage; vacuum & filtration; oil water by category'],
    ['Oxygen', 'Free-breathing accelerates several-fold vs sealed', 'Conservator / breather condition in receipt & post-comm checks'],
  ], M, 3.1, W - 2 * M, [1.5, 3.4, 4.0], { size: 9.5, rowH: 0.4 });
  pageNo(s);
}

/* Moisture in the tank */
{
  const s = light(); title(s, 'Moisture — the Enemy the Site Can Actually Fight', 'Nearly all the water is in the paper; site work is where it gets in or comes out');
  stat(s, M, 1.5, 2.9, '< 1 %', 'paper moisture by dry weight — "dry"; 2–3 % wet; > 4 % bubbling risk under load', C.indigo);
  stat(s, 3.55, 1.5, 2.9, '½ life', 'per doubling of paper water content (IEC 60076-7 basis)', C.copper);
  stat(s, 6.55, 1.5, 2.9, '~140 °C', 'bubbling-inception hot-spot at ~2 % moisture — free gas where the field is highest', C.red);
  bullets(s, [
    'Every hour the tank is open to air at high humidity, paper takes up water; the platform logs dew point, RH, temperature and cumulative exposure hours per day of erection.',
    'Dry-air / N₂ positive pressure at dispatch, in transit and in storage keeps it out; vacuum processing and hot-oil circulation take it back out — each with its own record.',
    'In service, oil water content is judged 20 °C-corrected against the IEC 60422 category — the same BDV and ppm mean different things at 33 kV and 400 kV.',
  ], M, 3.35, W - 2 * M, 1.6, { size: 11.5, panel: true });
  pageNo(s);
}

/* Oil */
{
  const s = light(); title(s, 'The Oil — Insulation, Coolant and Messenger', 'Mineral oil carries heat, withstands voltage, and carries every chemical clue the unit gives');
  card(s, M, 1.5, 2.9, 3.4, 'As dielectric', 'Breakdown voltage (IEC 60156, 2.5 mm gap) collapses with moisture and particles; barriers divide long oil gaps into short strong ones. Watched from receipt (new-oil limits) through service (IEC 60422 by category).', { icon: '⚡', size: 11 });
  card(s, 3.55, 1.5, 2.9, 3.4, 'As coolant', 'Natural or forced circulation through windings and radiators; oxidation sludge blocks ducts and coats windings. Watched via acidity, IFT, colour and thermal imaging.', { icon: '🌡', iconBg: C.copper, size: 11 });
  card(s, 6.55, 1.5, 2.9, 3.4, 'As messenger', 'Dissolved gases report faults; furans report paper ageing; particles report wear; water reports the paper. Every one is a record type in the platform, judged against a standard.', { icon: '💬', iconBg: C.teal, size: 11 });
  pageNo(s);
}

/* Mechanical / short-circuit */
{
  const s = light(); title(s, 'Mechanical Integrity — Transport, Erection and Through-Faults', 'The forces a transformer meets outside the factory, and the records that prove it survived them');
  bullets(s, [
    'Transport: shock recorders on three axes against a 3 g alarm; SFRA at every mode shift; impact-recorder status at arrival — the platform\'s dispatch and transport logs.',
    'Erection: active-part displacement against witness marks, clamping tightness, winding movement, spacer position — items D1–D8 and E1–E8 of the internal-inspection checklist.',
    'Through-faults in service: forces scale with I²; aged, loose windings fail mechanically before dielectrically. SFRA plus reactance comparison after events; short-circuit withstand module records the register.',
    'Foundation and placement: flatness, rail alignment, anchor bolts, access road and placement method — because a transformer set down badly starts life stressed.',
  ], M, 1.55, W - 2 * M, 3.3, { size: 12, panel: true });
  pageNo(s);
}

/* Map: subsystem → platform */
{
  const s = light(); title(s, 'Every Subsystem Has a Home in the Platform', 'The map from the machine to the modules');
  table(s, [
    ['Subsystem', 'Commissioning records', 'In-service diagnostics'],
    ['Core & clamping', 'Core IR at receipt (CC-G, CL-G, CC-CL); IIC-001 section D', 'Excitation / magnetic balance records; DGA T-patterns'],
    ['Windings & insulation', 'IIC-001 section E; IR / PI, tan δ, ratio, resistance, SFRA', 'DGA, oil, furan / DP, insulation-ageing, health index'],
    ['Oil', 'Oil receipt, treatment log, filling BDV / ppm', 'Oil quality by IEC 60422 category; DGA'],
    ['Bushings', 'Packing-case receipt; C1 / C2 assessment', 'Bushing test module (IEC 60137); PD'],
    ['Tap changer', 'Tap-wise ratio & resistance; OLTC condition at receipt', 'Tap-changer module; OLTC compartment DGA'],
    ['Cooling', 'Radiator / cooler receipt condition; pressure test', 'Thermal imaging; loading guide; alarms'],
    ['Protection & CTs', 'Device IR (BR, PRD, MOG, OSR, OFI); CT checks M01–E05', 'Relay test; protection settings; alarm manager'],
    ['Tank & seals', 'Pressure test 5 PSI / 24 h; leakage checks; IIC-001 H & J', 'Oil-level, moisture and gas trends'],
  ], M, 1.5, W - 2 * M, [1.9, 3.7, 3.3], { size: 10, rowH: 0.34 });
  pageNo(s);
}

};
