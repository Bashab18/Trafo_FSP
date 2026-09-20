// Closing slides: summary, next steps, close
const L = require('./lib');
const { pptx, C, F, W, H, M, pageNo, light, dark, title, bullets, card, stat, table, tag, sectionDivider, flow, grid, callout, facts } = L;

module.exports = function part4() {

/* 53 · Summary */
{
  const s = dark(); title(s, 'Why Transformer FSP', 'The short version', true);
  [['Built for the job', 'The transformer commissioning lifecycle, stage by stage — not a generic checklist tool.'],
   ['Standards inside', 'IEC / IEEE acceptance criteria applied at entry; diagnostics that read like an engineer.'],
   ['Works where the work is', 'Offline-first, installable, resilient against loss, fast on field devices.'],
   ['One record, forever', 'The birth record of the asset — complete, traceable, exportable, yours.']].forEach(([h, d], i) => {
    const x = M + (i % 2) * 4.55, y = 1.6 + Math.floor(i / 2) * 1.55;
    s.addShape(pptx.ShapeType.ellipse, { x, y: y + 0.05, w: 0.5, h: 0.5, fill: { color: C.indigo }, line: { color: C.indigo } });
    s.addText('✓', { x, y: y + 0.05, w: 0.5, h: 0.5, fontSize: 16, color: C.white, align: 'center', valign: 'middle', margin: 0 });
    s.addText(h, { x: x + 0.65, y, w: 3.7, h: 0.4, fontFace: F.head, fontSize: 16, bold: true, color: C.white, margin: 0 });
    s.addText(d, { x: x + 0.65, y: y + 0.42, w: 3.7, h: 0.9, fontFace: F.body, fontSize: 11.5, color: C.lav, margin: 0, valign: 'top' });
  });
  pageNo(s);
}

/* 54 · Next steps */
{
  const s = light(); title(s, 'Proposed Next Steps', 'A low-risk path from interest to a live site');
  flow(s, [['Demo', '45-minute walk-through with your commissioning team on your workflow'],
           ['Pilot', 'One site, one unit, full dispatch-to-handover record; 6–8 weeks'],
           ['Review', 'QA and asset-owner review of the record produced; ROI check'],
           ['Roll-out', 'Programme deployment; standards and templates tuned to your fleet']], M, 1.6, W - 2 * M);
  s.addShape(pptx.ShapeType.roundRect, { x: M, y: 3.2, w: W - 2 * M, h: 1.55, fill: { color: C.indigoL }, line: { color: C.indigoL }, rectRadius: 0.1 });
  s.addText([{ text: 'Pilot commitment: ', options: { bold: true, color: C.ink } },
    { text: 'the platform installed on your devices, your project and transformers loaded, your crew trained on the stages you use — with the standards engine live from day one. If the record at the end of the pilot is not the best commissioning dossier your team has produced, there is nothing further to pay.', options: { color: C.slate } }],
    { x: M + 0.25, y: 3.3, w: W - 2 * M - 0.5, h: 1.35, fontFace: F.body, fontSize: 13, valign: 'middle', margin: 0 });
  pageNo(s);
}

/* 55 · Close */
{
  const s = dark();
  s.addShape(pptx.ShapeType.ellipse, { x: -1.5, y: 2.6, w: 4.6, h: 4.6, fill: { color: C.navyMid }, line: { color: C.navyMid } });
  s.addText('TRANSFORMER FSP', { x: M, y: 1.2, w: 8, h: 0.4, fontFace: F.body, fontSize: 12, bold: true, color: C.lavD, charSpacing: 4, margin: 0 });
  s.addText('Commission it once.\nRecord it forever.', { x: M, y: 1.65, w: 8.5, h: 1.6, fontFace: F.head, fontSize: 40, bold: true, color: C.white, margin: 0, lineSpacingMultiple: 0.95 });
  s.addText('Bashab Mazumder\nPower Systems & Transformer Engineering  •  EHV Diagnostics  •  Bhopal, India', { x: M, y: 3.55, w: 8, h: 0.8, fontFace: F.body, fontSize: 13, color: C.lav, margin: 0 });
  s.addText('Technical & Commercial Overview  •  Transformer FSP v5  •  Figures indicative; scope and pricing tailored per programme.', { x: M, y: 4.7, w: 8.5, h: 0.3, fontFace: F.body, fontSize: 9.5, color: C.lavD, margin: 0 });
  pageNo(s);
}

};
