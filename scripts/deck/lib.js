// Shared primitives for the Transformer FSP deck — v2 (quality pass)
const pptxgen = require('pptxgenjs');

const pptx = new pptxgen();
pptx.layout = 'LAYOUT_16x9';       // 10 x 5.625 in
pptx.author = 'Transformer FSP';
pptx.title  = 'Transformer FSP — Field Service Platform';

/* palette: "Substation Steel" — deep indigo, copper accent, cool greys */
const C = {
  navy: '1E1B4B', indigo: '4F46E5', indigoL: 'EEF2FF', copper: 'C2410C', amber: 'F59E0B',
  ink: '0F172A', slate: '475569', muted: '94A3B8', line: 'E2E8F0', bg: 'FFFFFF', bgAlt: 'F8FAFC',
  green: '15803D', greenL: 'DCFCE7', red: 'B91C1C', redL: 'FEE2E2', teal: '0F766E', tealL: 'CCFBF1',
  white: 'FFFFFF', lav: 'C7D2FE', lavD: 'A5B4FC', navyMid: '312E81', copperL: 'FFF7ED',
};
const F = { head: 'Cambria', body: 'Calibri' };
const W = 10, H = 5.625, M = 0.55;
const state = { n: 0, chapter: '' };

/* ── page furniture ──────────────────────────────────────────────────── */
function pageNo(s, isDark) {
  state.n++;
  // running footer: chapter label · page — a quiet rule above it anchors the bottom of every slide
  s.addShape(pptx.ShapeType.line, { x: M, y: H - 0.5, w: W - 2 * M, h: 0, line: { color: isDark ? '3730A3' : C.line, width: 0.75 } });
  s.addText(String(state.n).padStart(2, '0'), { x: W - M - 0.6, y: H - 0.44, w: 0.6, h: 0.3,
    fontFace: F.body, fontSize: 9, color: isDark ? C.lavD : C.muted, align: 'right', margin: 0 });
  s.addText('Transformer FSP' + (state.chapter ? '   ·   ' + state.chapter : ''), { x: M, y: H - 0.44, w: 6, h: 0.3,
    fontFace: F.body, fontSize: 9, color: isDark ? C.lavD : C.muted, margin: 0 });
}
function light() { const s = pptx.addSlide(); s.background = { color: C.bg }; s._dark = false; return s; }
function dark()  { const s = pptx.addSlide(); s.background = { color: C.navy }; s._dark = true; return s; }

/* Title block: chapter kicker (small caps) → title → subtitle. Title auto-sizes to one line. */
function title(s, t, sub, darkBg) {
  if (state.chapter) s.addText(state.chapter.toUpperCase(), { x: M, y: 0.28, w: W - 2 * M, h: 0.22, fontFace: F.body, fontSize: 9,
    bold: true, color: darkBg ? C.lavD : C.indigo, charSpacing: 2.5, margin: 0 });
  const tsz = t.length > 56 ? 21 : t.length > 46 ? 24 : 27;
  s.addText(t, { x: M, y: 0.48, w: W - 2 * M, h: 0.58, fontFace: F.head, fontSize: tsz, bold: true,
    color: darkBg ? C.white : C.ink, margin: 0, fit: 'shrink', valign: 'middle' });
  if (sub) s.addText(sub, { x: M, y: 1.04, w: W - 2 * M, h: 0.36, fontFace: F.body, fontSize: 12.5,
    color: darkBg ? C.lav : C.slate, italic: true, margin: 0, fit: 'shrink', valign: 'top' });
}

/* Bullets: hanging indent, comfortable leading. On light slides, an optional soft panel behind. */
function bullets(s, items, x, y, w, h, o = {}) {
  if (o.panel) s.addShape(pptx.ShapeType.roundRect, { x: x - 0.2, y: y - 0.15, w: w + 0.4, h: h + 0.2, fill: { color: C.bgAlt }, line: { color: C.line, width: 0.75 }, rectRadius: 0.08 });
  s.addText(items.map(t => ({ text: t, options: { bullet: { code: '25A0', indent: 16 }, breakLine: true } })),
    { x, y, w, h, fontFace: F.body, fontSize: o.size || 12.5, color: o.color || C.slate,
      valign: 'top', paraSpaceAfter: o.gap ?? 8, lineSpacingMultiple: 1.08, margin: 0, fit: 'shrink' });
}

/* Card: subtle border + tint, optional numbered/lettered icon disc, header sized for two lines. */
function card(s, x, y, w, h, head, body, o = {}) {
  s.addShape(pptx.ShapeType.roundRect, { x, y, w, h, fill: { color: o.fill || C.bgAlt },
    line: { color: o.line || C.line, width: 0.75 }, rectRadius: 0.08,
    shadow: o.flat ? undefined : { type: 'outer', color: '0F172A', blur: 3, offset: 1, angle: 90, opacity: 0.06 } });
  if (o.icon) {
    s.addShape(pptx.ShapeType.ellipse, { x: x + 0.18, y: y + 0.17, w: 0.4, h: 0.4,
      fill: { color: o.iconBg || C.indigo }, line: { color: o.iconBg || C.indigo } });
    s.addText(o.icon, { x: x + 0.18, y: y + 0.17, w: 0.4, h: 0.4, fontSize: 12, align: 'center',
      valign: 'middle', color: C.white, margin: 0, bold: true, fontFace: F.body });
  }
  const hh = o.tight ? 0.3 : 0.5, by = o.tight ? 0.4 : 0.68;
  s.addText(head, { x: x + (o.icon ? 0.68 : 0.2), y: y + (o.tight ? 0.08 : 0.13), w: w - (o.icon ? 0.86 : 0.4), h: hh,
    fontFace: F.head, fontSize: o.headSize || 13.5, bold: true, color: o.headColor || C.ink, margin: 0, valign: 'middle', fit: 'shrink' });
  s.addText(body, { x: x + 0.2, y: y + by, w: w - 0.4, h: h - by - 0.12, fontFace: F.body,
    fontSize: o.size || 11, color: o.color || C.slate, valign: 'top', margin: 0, fit: 'shrink', lineSpacingMultiple: 1.06 });
}

/* Stat: big figure with a thin colour bar beneath — reads as a designed KPI tile. */
function stat(s, x, y, w, big, label, color) {
  s.addText(big, { x, y, w, h: 0.85, fontFace: F.head, fontSize: 38, bold: true, color: color || C.indigo, align: 'center', margin: 0, fit: 'shrink', valign: 'bottom' });
  s.addShape(pptx.ShapeType.rect, { x: x + w / 2 - 0.3, y: y + 0.9, w: 0.6, h: 0.05, fill: { color: color || C.indigo }, line: { color: color || C.indigo } });
  s.addText(label, { x: x + 0.1, y: y + 1.02, w: w - 0.2, h: 0.62, fontFace: F.body, fontSize: 11, color: C.slate, align: 'center', valign: 'top', margin: 0, fit: 'shrink' });
}

/* Table: navy header, zebra rows, generous row height (auto-grows in PowerPoint; we size for two lines where needed). */
function table(s, rows, x, y, w, colW, o = {}) {
  const fs = o.size || 10.5;
  const head = rows[0].map(t => ({ text: t, options: { bold: true, color: C.white, fill: { color: C.navy },
    fontFace: F.body, fontSize: fs, valign: 'middle' } }));
  const body = rows.slice(1).map((r, i) => r.map((t, ci) => ({ text: t, options: {
    fill: { color: i % 2 ? C.bgAlt : C.white }, fontFace: F.body, fontSize: fs, color: ci === 0 ? C.ink : C.slate,
    bold: ci === 0 && o.boldFirst !== false, valign: 'middle' } })));
  s.addTable([head, ...body], { x, y, w, colW, border: { type: 'solid', pt: 0.5, color: C.line },
    rowH: o.rowH || 0.34, margin: [0.04, 0.08, 0.04, 0.08] });
}
function tag(s, x, y, w, txt, fill, color) {
  s.addShape(pptx.ShapeType.roundRect, { x, y, w, h: 0.32, fill: { color: fill }, line: { color: fill }, rectRadius: 0.16 });
  s.addText(txt, { x, y, w, h: 0.32, fontFace: F.body, fontSize: 10, bold: true, color: color || C.white, align: 'center', valign: 'middle', margin: 0 });
}

/* Section divider: big numeral, title, subtitle, and a chapter tag; sets the running chapter label. */
function sectionDivider(num, t, sub) {
  state.chapter = t;
  const s = dark();
  s.addShape(pptx.ShapeType.ellipse, { x: 7.2, y: -1.6, w: 4.8, h: 4.8, fill: { color: C.navyMid }, line: { color: C.navyMid } });
  s.addText(num, { x: M, y: 1.15, w: 3, h: 1.25, fontFace: F.head, fontSize: 64, bold: true, color: C.indigo, margin: 0, valign: 'middle' });
  s.addText(t, { x: M, y: 2.4, w: W - 2 * M - 0.5, h: 0.75, fontFace: F.head, fontSize: 32, bold: true, color: C.white, margin: 0, fit: 'shrink', valign: 'middle' });
  s.addText(sub, { x: M, y: 3.2, w: W - 2 * M - 1.2, h: 1.0, fontFace: F.body, fontSize: 14.5, color: C.lav, margin: 0, fit: 'shrink', valign: 'top' });
  pageNo(s, true);
  return s;
}

/* Flow: numbered process boxes with chevrons; box height sized for 3 lines of description. */
function flow(s, steps, x, y, w, color) {
  const gap = 0.2, bw = (w - gap * (steps.length - 1)) / steps.length, bh = 1.25;
  steps.forEach((st, i) => {
    const bx = x + i * (bw + gap);
    s.addShape(pptx.ShapeType.roundRect, { x: bx, y, w: bw, h: bh, fill: { color: color || C.indigoL }, line: { color: C.line, width: 0.75 }, rectRadius: 0.08 });
    s.addShape(pptx.ShapeType.ellipse, { x: bx + 0.12, y: y + 0.12, w: 0.34, h: 0.34, fill: { color: C.indigo }, line: { color: C.indigo } });
    s.addText(String(i + 1), { x: bx + 0.12, y: y + 0.12, w: 0.34, h: 0.34, fontFace: F.body, fontSize: 11, bold: true, color: C.white, align: 'center', valign: 'middle', margin: 0 });
    s.addText(st[0], { x: bx + 0.52, y: y + 0.1, w: bw - 0.62, h: 0.38, fontFace: F.body, fontSize: 11, bold: true, color: C.ink, margin: 0, valign: 'middle', fit: 'shrink' });
    s.addText(st[1], { x: bx + 0.12, y: y + 0.55, w: bw - 0.24, h: bh - 0.62, fontFace: F.body, fontSize: 9.5, color: C.slate, margin: 0, valign: 'top', fit: 'shrink' });
    if (i < steps.length - 1) s.addText('›', { x: bx + bw - 0.03, y: y + bh / 2 - 0.22, w: gap + 0.06, h: 0.44, fontSize: 20, bold: true, color: C.muted, align: 'center', valign: 'middle', margin: 0 });
  });
  return bh;
}
function grid(s, items, cols, x, y, cw, ch, gapX, gapY, opts) {
  items.forEach((it, i) => card(s, x + (i % cols) * (cw + gapX), y + Math.floor(i / cols) * (ch + gapY), cw, ch, it[0], it[1], Object.assign({}, opts, it[2] || {})));
}

/* Callout: tinted panel with a bold lead-in and body — used for "the point" of a slide. */
function callout(s, x, y, w, h, lead, body, o = {}) {
  s.addShape(pptx.ShapeType.roundRect, { x, y, w, h, fill: { color: o.fill || C.indigoL }, line: { color: o.fill || C.indigoL }, rectRadius: 0.1 });
  s.addText([{ text: lead + '  ', options: { bold: true, color: o.leadColor || C.ink } }, { text: body, options: { color: o.color || C.slate } }],
    { x: x + 0.25, y: y + 0.1, w: w - 0.5, h: h - 0.2, fontFace: F.body, fontSize: o.size || 12.5, valign: 'middle', margin: 0, fit: 'shrink' });
}

/* Key-fact strip: 2–4 mini facts in one row under a table or list, to use dead space with signal. */
function facts(s, items, x, y, w) {
  const gap = 0.2, fw = (w - gap * (items.length - 1)) / items.length;
  items.forEach(([big, label], i) => {
    const fx = x + i * (fw + gap);
    s.addShape(pptx.ShapeType.roundRect, { x: fx, y, w: fw, h: 0.62, fill: { color: C.bgAlt }, line: { color: C.line, width: 0.75 }, rectRadius: 0.08 });
    s.addText(big, { x: fx + 0.15, y: y + 0.04, w: fw - 0.3, h: 0.32, fontFace: F.head, fontSize: 15, bold: true, color: C.indigo, margin: 0, valign: 'middle', fit: 'shrink' });
    s.addText(label, { x: fx + 0.15, y: y + 0.34, w: fw - 0.3, h: 0.26, fontFace: F.body, fontSize: 9, color: C.slate, margin: 0, valign: 'top', fit: 'shrink' });
  });
}

module.exports = { pptx, C, F, W, H, M, state, pageNo, light, dark, title, bullets, card, stat, table, tag, sectionDivider, flow, grid, callout, facts };
