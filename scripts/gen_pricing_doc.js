/* Generates "Transformer_FSP_Price_Consideration.docx" — a commercial/technical
   pricing document grounded in the actual codebase metrics. */
const fs = require('fs');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  AlignmentType, LevelFormat, HeadingLevel, BorderStyle, WidthType,
  ShadingType, TableOfContents, PageBreak, Header, Footer, PageNumber, VerticalAlign,
} = require('docx');

/* ── Layout constants (A4, 1" margins → 9026 DXA content width) ─────────── */
const CONTENT = 9026;
const BRAND = '1F3A8A';   // deep indigo
const BRAND_LT = 'E8ECF8';
const GREY_HEAD = '2F3A4A';
const ROW_ALT = 'F4F6FA';
const LINE = 'C9D2E0';

const cellBorder = { style: BorderStyle.SINGLE, size: 1, color: LINE };
const borders = { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder };

/* ── Helpers ─────────────────────────────────────────────────────────── */
function h1(text) { return new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(text)] }); }
function h2(text) { return new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(text)] }); }
function h3(text) { return new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(text)] }); }
function p(runs, opts = {}) {
  const children = Array.isArray(runs) ? runs : [new TextRun(runs)];
  return new Paragraph({ spacing: { after: 120, line: 276 }, children, ...opts });
}
function bullet(text, level = 0) {
  const children = Array.isArray(text) ? text : [new TextRun(text)];
  return new Paragraph({ numbering: { reference: 'b', level }, spacing: { after: 60 }, children });
}
function num(text) {
  const children = Array.isArray(text) ? text : [new TextRun(text)];
  return new Paragraph({ numbering: { reference: 'n', level: 0 }, spacing: { after: 60 }, children });
}
function b(t) { return new TextRun({ text: t, bold: true }); }
function t(t2) { return new TextRun(t2); }

function tcell(text, { wpc, fill, bold = false, color, align = AlignmentType.LEFT, size = 19 } = {}) {
  const runs = Array.isArray(text) ? text
    : [new TextRun({ text: String(text), bold, color, size })];
  return new TableCell({
    borders,
    width: { size: wpc, type: WidthType.DXA },
    shading: fill ? { fill, type: ShadingType.CLEAR } : undefined,
    margins: { top: 60, bottom: 60, left: 110, right: 110 },
    verticalAlign: VerticalAlign.CENTER,
    children: [new Paragraph({ alignment: align, children: runs })],
  });
}
function headerRow(labels, widths) {
  return new TableRow({
    tableHeader: true,
    children: labels.map((l, i) =>
      tcell(l, { wpc: widths[i], fill: GREY_HEAD, bold: true, color: 'FFFFFF',
        align: i === 0 ? AlignmentType.LEFT : AlignmentType.LEFT })),
  });
}
function table(labels, widths, rows, aligns = []) {
  const trs = [headerRow(labels, widths)];
  rows.forEach((r, ri) => {
    const fill = ri % 2 ? ROW_ALT : undefined;
    trs.push(new TableRow({
      children: r.map((c, ci) =>
        tcell(c, { wpc: widths[ci], fill, bold: ci === 0 && aligns[ci] !== 'plain',
          align: aligns[ci] === 'r' ? AlignmentType.RIGHT : AlignmentType.LEFT })),
    }));
  });
  return new Table({ width: { size: CONTENT, type: WidthType.DXA }, columnWidths: widths, rows: trs });
}
function spacer(after = 120) { return new Paragraph({ spacing: { after }, children: [new TextRun('')] }); }

/* ── Document content ───────────────────────────────────────────────── */
const children = [];

/* Title block */
children.push(
  new Paragraph({ spacing: { before: 1400, after: 60 }, alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: 'TRANSFORMER FSP', bold: true, size: 56, color: BRAND })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 },
    children: [new TextRun({ text: 'Field Service Platform — Version 3', size: 30, color: GREY_HEAD })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 600 },
    children: [new TextRun({ text: 'Pricing & Commercial Valuation — Technical Consideration Document',
      italics: true, size: 24, color: '5A6B85' })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: BRAND, space: 6 } }, children: [new TextRun('')] }),
  spacer(240),
);
/* Title meta table */
children.push(new Table({
  width: { size: 6400, type: WidthType.DXA }, columnWidths: [2400, 4000],
  alignment: AlignmentType.CENTER,
  rows: [
    ['Document type', 'Pricing & valuation basis (internal / commercial)'],
    ['Prepared for', 'Product owner — go-to-market pricing decision'],
    ['Version', 'v3.0 codebase'],
    ['Date', '15 June 2026'],
    ['Currency basis', 'INR primary, USD reference (₹83 ≈ $1)'],
    ['Status', 'Planning figures — board / sales review'],
  ].map((r, i) => new TableRow({ children: [
    tcell(r[0], { wpc: 2400, fill: BRAND_LT, bold: true }),
    tcell(r[1], { wpc: 4000 }),
  ]})),
}));
children.push(new Paragraph({ children: [new PageBreak()] }));

/* TOC */
children.push(h1('Contents'));
children.push(new TableOfContents('Table of Contents', { hyperlink: true, headingStyleRange: '1-2' }));
children.push(new Paragraph({ children: [new PageBreak()] }));

/* ── 1. Executive summary ───────────────────────────────────────────── */
children.push(h1('1. Executive Summary'));
children.push(p([
  b('Transformer FSP'), t(' is a production-grade, offline-first field service platform purpose-built for the transportation, erection, testing, commissioning and hand-over of power transformers. It is not a generic CRUD app: it encodes domain workflows and standards-based calculation engines (IEC, IEEE and IS) across '),
  b('88 functional modules'), t(' and a 40-plus table data model, delivered as an installable Progressive Web App that works with no network connection on site.'),
]));
children.push(p([
  t('This document establishes a defensible '), b('replacement-cost basis'),
  t(', sets out four viable '), b('pricing models'), t(', and recommends a '),
  b('price book'), t(' with figures anchored to both build cost and customer value. The headline conclusions:'),
]));
children.push(bullet([b('Replacement cost: '), t('rebuilding the platform represents roughly '), b('3.2–3.5 person-years'), t(' of specialist effort — approximately '), b('₹1.0–1.5 crore ($120k–$175k)'), t(' at Indian product-engineering rates, and $0.7M–$0.9M at Western onshore rates.')]));
children.push(bullet([b('Recommended anchor (SaaS): '), t('a '), b('Professional'), t(' tier at '), b('₹75,000 / site / month'), t(' (≈ ₹7–8 lakh / site / year), with Starter and Enterprise tiers around it.')]));
children.push(bullet([b('Recommended ownership option: '), t('an '), b('Enterprise source-code / white-label licence at ₹60 lakh – ₹1.2 crore'), t(', priced just above replacement cost for OEMs who want to own the asset.')]));
children.push(bullet([b('Customer ROI: '), t('against a single transformer worth ₹3–8 crore, an annual platform fee of ₹6–8 lakh is under '), b('0.2% of asset value'), t(' and typically pays back within the first commissioning project through rework, hand-over time and warranty-dispute savings.')]));
children.push(p([new TextRun({ text: 'All monetary figures are planning estimates for commercial decision-making, not a binding quotation. Section 9 lists the assumptions and the current technical limitations that bound the upper end of pricing.', italics: true, color: '5A6B85', size: 19 })]));

/* ── 2. Asset inventory ─────────────────────────────────────────────── */
children.push(h1('2. Product Scope & Asset Inventory'));
children.push(p('The figures below are measured directly from the v3 codebase and form the quantitative basis for the cost model in Section 3.'));
children.push(table(
  ['Metric', 'Value', 'Notes'],
  [3000, 1500, 4526],
  [
    ['Functional modules (views)', '88', 'Each = list + form + detail + validation, many with calc engines'],
    ['Core platform files', '5', 'data layer, auth, router, utilities, app shell'],
    ['JavaScript source', '93 files · 53,253 lines · ~2.9 MB', 'Hand-written vanilla JS, no framework lock-in'],
    ['Stylesheet', '3,051 lines · 186 KB', 'Custom design system, light + dark themes'],
    ['Data model', '40+ tables', 'Versioned forward-migration system (Rev 1–3)'],
    ['Roles & permissions', '9 roles · ~30 permission keys', 'Matrix-based RBAC'],
    ['Documented screens', '132 screenshots', 'Full UI + form-level capture'],
    ['Deployment', 'Installable PWA, fully offline', 'Service-worker precache, IndexedDB backups'],
  ],
  ['plain']
));
children.push(spacer(80));
children.push(p([b('Functional depth. '), t('Roughly a third of the modules are not simple records but standards-based engineering tools — DGA diagnostics (Rogers ratio, IEC 60599, Duval triangle), dielectric and partial-discharge testing, protection-relay settings, short-circuit and efficiency calculation, insulation-ageing and health-index scoring. This domain logic is the principal source of the platform’s value and the hardest part to replicate.')]));

/* ── 3. Replacement cost ────────────────────────────────────────────── */
children.push(h1('3. Replacement-Cost (Cost-to-Build) Analysis'));
children.push(p('Replacement cost answers “what would it cost a competent team to rebuild this from a written spec, to the same standard?” It is the floor for any source-code or white-label price and a sanity check for subscription pricing.'));
children.push(h2('3.1 Effort model'));
children.push(table(
  ['Work component', 'Modules', 'Person-weeks'],
  [4526, 1500, 3000],
  [
    ['Core platform — data layer, auth/RBAC, router, design system, PWA', '5', '14'],
    ['Standards-based testing & diagnostics (calc engines)', '18', '45'],
    ['Commissioning workflow (transport → charging → post-comm)', '16', '24'],
    ['Safety & compliance (PTW, LOTO, risk, incidents, TBT)', '10', '12'],
    ['Field operations & site logs', '14', '14'],
    ['Assets, procurement & cost control', '9', '11'],
    ['Reporting, handover & certificates', '7', '11'],
    ['Administration, users, audit, settings', '9', '10'],
    ['Domain analysis & specification (Rev 1–3, standards research)', '—', '16'],
    ['QA, UAT, hardening, security (v3)', '—', '18'],
    ['Documentation, screenshots, training material', '—', '6'],
    ['Total', '88', '≈ 181 person-weeks (~3.4 person-years)'],
  ],
  ['plain', 'r', 'r']
));
children.push(spacer(80));
children.push(p([t('At a 40-hour week this is approximately '), b('7,200 engineering hours'), t('. The model is deliberately conservative: it assumes an experienced team working from a clear spec, and excludes the discovery cost the original build absorbed (the Rev 1–3 evolution visible in the migration history).')]));
children.push(h2('3.2 Cost at three rate cards'));
children.push(table(
  ['Rate card (fully loaded, blended)', 'Hourly', 'Total cost'],
  [4526, 2000, 2500],
  [
    ['Lean India team / offshore', '₹1,200 ($14)', '₹86 lakh (~$104k)'],
    ['India product-engineering firm', '₹2,000 ($24)', '₹1.44 crore (~$173k)'],
    ['US / Western Europe onshore', '$120 (₹10,000)', '$864k (~₹7.2 crore)'],
  ],
  ['plain', 'r', 'r']
));
children.push(spacer(80));
children.push(p([b('Defensible replacement cost (India-built, the relevant market): ₹1.0–1.5 crore / $120k–$175k.'), t(' This is the anchor for the Enterprise source-code price in Section 5.')]));

/* ── 4. Pricing models ──────────────────────────────────────────────── */
children.push(h1('4. Pricing Models'));
children.push(p('Four models are viable. They are not mutually exclusive — the recommended go-to-market in Section 5 combines a SaaS anchor with an ownership option.'));
children.push(table(
  ['Model', 'How it works', 'Best for', 'Trade-off'],
  [1700, 3026, 2150, 2150],
  [
    ['A. SaaS subscription', 'Recurring fee per site / project / seat', 'Utilities, EPCs, 3rd-party testers with ongoing pipelines', 'Needs hosting + support; recurring revenue'],
    ['B. Perpetual licence + AMC', 'One-time fee + 18–20% annual maintenance', 'Single-entity buyers wanting capex, not opex', 'Lower upfront cash than source; you still maintain'],
    ['C. Enterprise source / white-label', 'Large one-time fee; buyer gets source + rebrand rights', 'Transformer OEMs who want to own & embed it', 'Loses recurring revenue; price above replacement cost'],
    ['D. Per-transformer (transactional)', 'Fee per transformer commissioned through the platform', 'Lumpy / project-based utility pipelines', 'Revenue tracks project volume, not predictable'],
  ],
  ['plain']
));

/* ── 5. Recommended price book ──────────────────────────────────────── */
children.push(h1('5. Recommended Price Book'));
children.push(h2('5.1 SaaS tiers (recommended primary)'));
children.push(table(
  ['Tier', 'Scope', 'Price (INR)', 'Price (USD)'],
  [1500, 4026, 1900, 1600],
  [
    ['Starter', 'Single site · up to 5 users · core + logs', '₹25,000 / mo', '~$300 / mo'],
    ['Professional', 'Multi-site · up to 25 users · all 88 modules incl. standards testing', '₹75,000 / mo', '~$900 / mo'],
    ['Enterprise', 'Unlimited users/sites · SSO · branding · API/back-end sync · priority SLA', '₹2,00,000+ / mo', '~$2,400+ / mo'],
  ],
  ['plain', 'plain', 'r', 'r']
));
children.push(spacer(60));
children.push(p([new TextRun({ text: 'Annual prepay discount of 15–20% recommended. Professional at annual prepay ≈ ₹7–8 lakh / site / year is the headline anchor.', italics: true, size: 19, color: '5A6B85' })]));

children.push(h2('5.2 Ownership & transactional options'));
children.push(table(
  ['Option', 'Price', 'Includes'],
  [2200, 2600, 4226],
  [
    ['Perpetual licence + AMC', '₹18–35 lakh one-time + 18–20%/yr', 'Single legal entity, defined sites; updates via AMC'],
    ['Enterprise source / white-label', '₹60 lakh – ₹1.2 crore', 'Full source, rebrand rights, knowledge transfer'],
    ['Per-transformer (usage)', '₹15,000–₹40,000 / transformer', 'Scales with MVA / voltage class; no commitment'],
    ['Onboarding & training (one-time)', '₹1–3 lakh', 'Data setup, role config, on-site/online training'],
  ],
  ['plain']
));
children.push(spacer(60));
children.push(p([b('Why the source price sits at ₹60L–₹1.2Cr: '), t('it brackets the ₹1.0–1.5 crore replacement cost — the buyer pays to avoid 3.4 person-years of effort, the domain risk of getting transformer standards wrong, and the time-to-market delay, while you monetise the asset without the recurring support burden.')]));

/* ── 6. Customer ROI & TCO ──────────────────────────────────────────── */
children.push(h1('6. Customer Value, ROI & Total Cost of Ownership'));
children.push(p([t('A single 400 kV / 100+ MVA power transformer is a '), b('₹3–8 crore'), t(' asset. Commissioning errors, a charging failure, or missing/disputed test records can cost tens of lakhs to crores in rework, delay penalties (LD) and warranty disputes. Platform cost is a rounding error against that exposure.')]));
children.push(h2('6.1 Value drivers'));
children.push(bullet([b('Rework elimination: '), t('estimated 200–400 engineer-hours saved per project versus paper/Excel capture and re-keying.')]));
children.push(bullet([b('Faster hand-over: '), t('audit-ready report and certificate generation compresses hand-over by days, directly reducing LD-penalty risk.')]));
children.push(bullet([b('Warranty defensibility: '), t('immutable, timestamped, role-signed test records reduce the cost and likelihood of losing warranty-claim disputes.')]));
children.push(bullet([b('Standards compliance: '), t('built-in IEC / IEEE / IS calculation engines reduce rejected tests and re-inspection.')]));
children.push(bullet([b('Safety & liability: '), t('enforced PTW / LOTO / charging gates create a defensible safety audit trail.')]));
children.push(h2('6.2 Illustrative ROI (Professional tier, one mid-size project)'));
children.push(table(
  ['Line', 'Amount'],
  [6026, 3000],
  [
    ['Annual platform cost (1 site, Professional, annual prepay)', '≈ ₹7,50,000'],
    ['Rework saved (300 hrs × ₹1,500 blended)', '₹4,50,000'],
    ['Hand-over acceleration / LD-penalty risk avoided (conservative)', '₹6,00,000'],
    ['One avoided warranty-dispute / re-inspection (single event)', '₹10,00,000+'],
    ['Indicative first-year net benefit', '≈ ₹13 lakh+ (payback < 1 project)'],
  ],
  ['plain', 'r']
));
children.push(spacer(60));
children.push(h2('6.3 Buyer total cost of ownership'));
children.push(p('In offline/standalone mode the buyer carries no server cost. TCO = subscription (or licence + AMC) + one-time onboarding + optional back-end-integration project if they adopt central sync. This low buyer-side TCO is a deliberate selling point.'));

/* ── 7. Vendor cost to operate ──────────────────────────────────────── */
children.push(h1('7. Vendor-Side Costs & Margin'));
children.push(p('Pricing must clear the cost of running and evolving the product. For a small dedicated team:'));
children.push(table(
  ['Cost line', 'Annual estimate', 'Notes'],
  [2600, 2400, 4026],
  [
    ['Maintenance & evolution', '₹15–25 lakh', '~15–20% of build cost if actively developed'],
    ['Hosting / infrastructure', '₹0.6–6 lakh', 'Static PWA is cheap; cost rises only with a sync back-end'],
    ['Support (per enterprise customer)', '₹1–3 lakh', 'Scales with SLA tier and customer count'],
    ['Standards upkeep', '₹2–4 lakh', 'Tracking IEC/IEEE/IS revisions into the calc engines'],
  ],
  ['plain']
));
children.push(spacer(60));
children.push(p([t('Implication: even '), b('a handful of Professional SaaS sites or one Enterprise deal'), t(' comfortably covers annual operating cost, giving healthy margin headroom and room for the introductory discounting needed to win early references.')]));

/* ── 8. Build vs buy positioning ────────────────────────────────────── */
children.push(h1('8. Build-vs-Buy Positioning'));
children.push(p('Against a prospect’s instinct to build in-house or extend a generic EAM/CMMS:'));
children.push(bullet([b('Time-to-value: '), t('deploy in days vs a 3.4 person-year build; the domain calc engines alone are months of specialist work.')]));
children.push(bullet([b('Domain risk: '), t('getting transformer test standards and gate logic wrong has safety and warranty consequences — this is encoded and field-shaped already.')]));
children.push(bullet([b('No lock-in: '), t('vanilla-JS PWA, exportable data (JSON/CSV), snapshot backups — a credible answer to “what if we leave?”')]));
children.push(bullet([b('Offline-first: '), t('generic SaaS tools assume connectivity; substation/site work often has none. This is a genuine differentiator.')]));

/* ── 9. Assumptions & caveats ───────────────────────────────────────── */
children.push(h1('9. Assumptions, Caveats & Pricing Bounds'));
children.push(num([b('Planning figures. '), t('All amounts are for commercial decision-making, not a binding quote. FX at ₹83/$.')]));
children.push(num([b('Rates are blended and regional. '), t('Actual replacement cost varies with team seniority and geography (Section 3.2).')]));
children.push(num([b('Current architecture bounds Enterprise pricing. '), t('The platform is presently client-side (localStorage + IndexedDB) with an offline sync queue but no multi-tenant server. True multi-tenant SaaS at the top of the Enterprise range requires the back-end on the v3 roadmap; price the highest tiers against delivery of that, or scope them as single-tenant.')]));
children.push(num([b('Security posture (v3). '), t('Credentials are PBKDF2-hashed and sessions hardened, but data confidentiality still depends on device/endpoint control until a server boundary exists — relevant to enterprise security reviews and therefore to pricing.')]));
children.push(num([b('Standards maintenance is an ongoing obligation. '), t('IEC/IEEE/IS revisions must flow into the calc engines; AMC and subscription pricing assume this is funded.')]));

/* ── Appendix ───────────────────────────────────────────────────────── */
children.push(new Paragraph({ children: [new PageBreak()] }));
children.push(h1('Appendix A — Module Inventory by Category'));
children.push(table(
  ['Category', 'Representative modules', 'Count'],
  [2600, 5126, 1300],
  [
    ['Overview & core records', 'Dashboard, Projects, Transformers, Work Orders', '4'],
    ['Testing & diagnostics', 'DGA, PD, dielectric, bushing, relay, protection, short-circuit, efficiency, health index, insulation ageing, thermal, cable, tap-changer', '18'],
    ['Commissioning workflow', 'Transport, receipt, foundation, tank, vacuum, erection, pre-comm, checklist, charging, post-charging, post-comm', '16'],
    ['Safety & compliance', 'PTW, LOTO, risk, incidents, hot-work, toolbox talk, env gates, attendance, visitors, training', '10'],
    ['Field operations', 'Daily report, shift handover, weather, alarms, QR, substation, photo log, signatures, defects, punch list, deviations', '14'],
    ['Assets & resources', 'Spares, materials, T&P inventory, equipment, warranty, procurement, calibration', '9'],
    ['Reporting & handover', 'Reports, performance, handover, work certificate, milestones, dispatch data', '7'],
    ['Administration', 'Users, audit, templates, documents, settings, admin panel, sync, Data & Backup (v3)', '9'],
  ],
  ['plain', 'plain', 'r']
));
children.push(spacer(120));
children.push(p([new TextRun({ text: 'Prepared from the Transformer FSP v3 codebase. Figures in Sections 2–3 are measured; figures in Sections 4–7 are planning estimates intended to frame a pricing decision.', italics: true, size: 18, color: '7A89A0' })]));

/* ── Assemble ───────────────────────────────────────────────────────── */
const doc = new Document({
  creator: 'Transformer FSP',
  title: 'Transformer FSP — Price Consideration',
  styles: {
    default: { document: { run: { font: 'Calibri', size: 21, color: '1C2430' } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { size: 30, bold: true, color: BRAND, font: 'Calibri' },
        paragraph: { spacing: { before: 320, after: 160 }, outlineLevel: 0,
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: BRAND, space: 4 } } } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { size: 25, bold: true, color: GREY_HEAD, font: 'Calibri' },
        paragraph: { spacing: { before: 220, after: 120 }, outlineLevel: 1 } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { size: 22, bold: true, color: '3A4760', font: 'Calibri' },
        paragraph: { spacing: { before: 160, after: 80 }, outlineLevel: 2 } },
    ],
  },
  numbering: {
    config: [
      { reference: 'b', levels: [
        { level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 540, hanging: 280 } } } },
        { level: 1, format: LevelFormat.BULLET, text: '–', alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 1080, hanging: 280 } } } },
      ]},
      { reference: 'n', levels: [
        { level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 540, hanging: 280 } } } },
      ]},
    ],
  },
  sections: [{
    properties: { page: {
      size: { width: 11906, height: 16838 },
      margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
    }},
    headers: { default: new Header({ children: [new Paragraph({
      alignment: AlignmentType.RIGHT,
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 4 } },
      children: [new TextRun({ text: 'Transformer FSP v3 — Price Consideration', color: '8A97AC', size: 16 })],
    })] }) },
    footers: { default: new Footer({ children: [new Paragraph({
      alignment: AlignmentType.CENTER,
      border: { top: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 4 } },
      children: [
        new TextRun({ text: 'Confidential — planning figures   ·   Page ', color: '8A97AC', size: 16 }),
        new TextRun({ children: [PageNumber.CURRENT], color: '8A97AC', size: 16 }),
        new TextRun({ text: ' of ', color: '8A97AC', size: 16 }),
        new TextRun({ children: [PageNumber.TOTAL_PAGES], color: '8A97AC', size: 16 }),
      ],
    })] }) },
    children,
  }],
});

Packer.toBuffer(doc).then(buf => {
  fs.writeFileSync('Transformer_FSP_Price_Consideration.docx', buf);
  console.log('WROTE Transformer_FSP_Price_Consideration.docx', buf.length, 'bytes');
});
