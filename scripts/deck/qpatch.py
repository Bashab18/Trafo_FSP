# Quality patches: fix measured overflows, add panels/facts strips to flat slides.
import re, io
def patch(fname, pairs):
    t = open(fname, encoding='utf8').read(); n = 0
    for old, new in pairs:
        if old in t: t = t.replace(old, new, 1); n += 1
        else: print('  MISS in', fname, ':', old[:70].replace('\n', '\\n'))
    open(fname, 'w', encoding='utf8').write(t); print(fname, n, 'patches')

patch('part1.js', [
 ("], M, 3.3, W - 2 * M, 1.8, { size: 12.5 });\n  pageNo(s);\n}\n\n/* 7 */",
  "], M, 3.35, W - 2 * M, 1.6, { size: 12, panel: true });\n  pageNo(s);\n}\n\n/* 7 */"),
 ("], M, 1.5, W - 2 * M, [2.0, 2.6, 4.3], { size: 10.5, rowH: 0.3 });\n  pageNo(s);",
  "], M, 1.5, W - 2 * M, [2.0, 2.6, 4.3], { size: 10.5, rowH: 0.3 });\n  facts(s, [['9 roles', 'from Administrator to Viewer'], ['37 keys', 'permission checks at the router'], ['1 record', 'everyone works in the same data']], M, 4.7, W - 2 * M);\n  pageNo(s);"),
])
patch('part1b.js', [
 ("], M, 1.5, W - 2 * M, [2.4, 3.2, 3.3], { size: 10, rowH: 0.33 });\n  pageNo(s);",
  "], M, 1.5, W - 2 * M, [2.4, 3.2, 3.3], { size: 9.5, rowH: 0.34 });\n  pageNo(s);"),
 ("], M, 3.15, W - 2 * M, 1.8, { size: 12 });\n  pageNo(s);\n}\n\n/* Failure modes */",
  "], M, 3.2, W - 2 * M, 1.7, { size: 11.5, panel: true });\n  pageNo(s);\n}\n\n/* Failure modes */"),
 ("], M, 3.05, W - 2 * M, [1.5, 3.4, 4.0], { size: 10, rowH: 0.36 });",
  "], M, 3.1, W - 2 * M, [1.5, 3.4, 4.0], { size: 9.5, rowH: 0.4 });"),
 ("], M, 3.3, W - 2 * M, 1.8, { size: 12 });\n  pageNo(s);\n}\n\n/* Oil */",
  "], M, 3.35, W - 2 * M, 1.6, { size: 11.5, panel: true });\n  pageNo(s);\n}\n\n/* Oil */"),
 ("], M, 1.5, W - 2 * M, 3.4, { size: 12 });\n  pageNo(s);\n}\n\n/* Map: subsystem",
  "], M, 1.55, W - 2 * M, 3.3, { size: 12, panel: true });\n  pageNo(s);\n}\n\n/* Map: subsystem"),
])
patch('part1c.js', [
 ("], M, 1.5, 5.6, 3.6, { size: 11.5 });\n  card(s, 6.5, 1.5, 2.95, 3.4, 'Why it matters'",
  "], M, 1.55, 5.5, 3.45, { size: 11, panel: true });\n  card(s, 6.5, 1.5, 2.95, 3.5, 'Why it matters'"),
 ("], M, 1.5, 5.6, 3.6, { size: 11.5 });\n  card(s, 6.5, 1.5, 2.95, 1.6, '90-day rule'",
  "], M, 1.55, 5.5, 3.45, { size: 11, panel: true });\n  card(s, 6.5, 1.5, 2.95, 1.6, '90-day rule'"),
 ("], M, 1.5, 6.0, [1.8, 2.5, 1.7], { size: 10, rowH: 0.3 });",
  "], M, 1.5, 6.0, [1.8, 2.5, 1.7], { size: 9.5, rowH: 0.36 });"),
 ("], M, 1.5, 5.6, 3.4, { size: 12 });\n  s.addShape(pptx.ShapeType.roundRect, { x: 6.5, y: 1.5, w: 2.95, h: 3.4, fill: { color: C.navy }",
  "], M, 1.55, 5.5, 3.3, { size: 12, panel: true });\n  s.addShape(pptx.ShapeType.roundRect, { x: 6.5, y: 1.5, w: 2.95, h: 3.4, fill: { color: C.navy }"),
 ("], M, 1.5, W - 2 * M, [2.2, 2.4, 2.4, 1.9], { size: 10, rowH: 0.3 });",
  "], M, 1.5, W - 2 * M, [2.2, 2.4, 2.4, 1.9], { size: 9.5, rowH: 0.31 });"),
])
patch('part2.js', [
 ("], M, 1.5, W - 2 * M, [2.2, 6.7], { size: 10.5, rowH: 0.36 });\n  pageNo(s);\n}\n\n/* 38",
  "], M, 1.5, W - 2 * M, [2.2, 6.7], { size: 10, rowH: 0.36 });\n  facts(s, [['PBKDF2', '100 000 iterations, per-user salt'], ['5 → 60 s', 'attempts before lockout'], ['9 × 37', 'roles × permission keys'], ['CSP', 'scripts limited to app + pinned CDN']], M, 4.55, W - 2 * M);\n  pageNo(s);\n}\n\n/* 38"),
 ("], 2, M, 1.5, 4.35, 0.78, 0.2, 0.1, { size: 10, headSize: 11.5 });",
  "], 2, M, 1.45, 4.35, 0.84, 0.2, 0.08, { size: 9.5, headSize: 11, flat: true });"),
 ("], M, 1.5, 5.6, 3.5, { size: 12 });\n  stat(s, 6.5, 1.55, 2.95, 'Days'",
  "], M, 1.55, 5.5, 3.4, { size: 11.5, panel: true });\n  stat(s, 6.5, 1.55, 2.95, 'Days'"),
 ("], M, 1.5, 5.6, 3.5, { size: 12 });\n  s.addShape(pptx.ShapeType.roundRect, { x: 6.5, y: 1.5, w: 2.95, h: 3.4, fill: { color: C.indigoL }",
  "], M, 1.55, 5.5, 3.4, { size: 11.5, panel: true });\n  s.addShape(pptx.ShapeType.roundRect, { x: 6.5, y: 1.5, w: 2.95, h: 3.4, fill: { color: C.indigoL }"),
 ("], M, 1.5, W - 2 * M, 3.5, { size: 12.5, gap: 10 });",
  "], M, 1.6, W - 2 * M, 3.3, { size: 12, gap: 10, panel: true });"),
 ("], M, 1.5, W - 2 * M, [2.6, 1.7, 2.2, 2.4], { size: 10.5, rowH: 0.36 });\n  pageNo(s);",
  "], M, 1.5, W - 2 * M, [2.6, 1.7, 2.2, 2.4], { size: 10, rowH: 0.36 });\n  facts(s, [['88', 'modules purpose-built for the job'], ['4', 'standards encoded and applied at entry'], ['100 %', 'offline capability by design']], M, 4.55, W - 2 * M);\n  pageNo(s);"),
])
patch('part3.js', [
 ("], M, 1.5, W - 2 * M, [1.3, 0.9, 4.2, 2.5], { size: 10.5, rowH: 0.42 });",
  "], M, 1.5, W - 2 * M, [1.3, 0.9, 4.2, 2.5], { size: 10, rowH: 0.52 });"),
 ("], 2, M, 1.5, 4.35, 1.05, 0.2, 0.12, { size: 9.5, headSize: 11.5 });",
  "], 2, M, 1.45, 4.35, 1.1, 0.2, 0.1, { size: 9, headSize: 11, flat: true });"),
 ("], M, 1.5, 5.6, 3.5, { size: 12 });\n  card(s, 6.5, 1.5, 2.95, 3.4, 'Why in the same record'",
  "], M, 1.55, 5.5, 3.4, { size: 11.5, panel: true });\n  card(s, 6.5, 1.5, 2.95, 3.5, 'Why in the same record'"),
 ("], M, 1.5, 5.6, 3.5, { size: 12 });\n  stat(s, 6.5, 1.55, 2.95, '1'",
  "], M, 1.55, 5.5, 3.4, { size: 11.5, panel: true });\n  stat(s, 6.5, 1.55, 2.95, '1'"),
 ("], M, 1.5, W - 2 * M, 3.4, { size: 12 });\n  pageNo(s);\n}\n\n/* Audit trail */",
  "], M, 1.6, W - 2 * M, 3.3, { size: 12, panel: true });\n  pageNo(s);\n}\n\n/* Audit trail */"),
 ("], M, 1.5, W - 2 * M, 3.4, { size: 12 });\n  pageNo(s);\n}\n\n/* SFRA */",
  "], M, 1.6, W - 2 * M, 3.3, { size: 12, panel: true });\n  pageNo(s);\n}\n\n/* SFRA */"),
 ("], M, 1.5, W - 2 * M, 3.4, { size: 12 });\n  pageNo(s);\n}\n\n/* IT review checklist */",
  "], M, 1.6, W - 2 * M, 3.3, { size: 12, panel: true });\n  pageNo(s);\n}\n\n/* IT review checklist */"),
 ("], M, 1.5, W - 2 * M, [2.6, 6.3], { size: 10.5, rowH: 0.36 });\n  pageNo(s);\n}\n\n/* Standards library governance */",
  "], M, 1.5, W - 2 * M, [2.6, 6.3], { size: 10, rowH: 0.36 });\n  facts(s, [['5', 'independent data-safety nets'], ['10', 'daily snapshots retained'], ['300', 'deleted records recoverable']], M, 4.55, W - 2 * M);\n  pageNo(s);\n}\n\n/* Standards library governance */"),
])
# add `facts` + `callout` to every part's destructuring import
for f in ['part1.js','part1b.js','part1c.js','part2.js','part3.js','part4.js']:
    t = open(f, encoding='utf8').read()
    t = t.replace("sectionDivider, flow, grid } = L;", "sectionDivider, flow, grid, callout, facts } = L;")
    open(f, 'w', encoding='utf8').write(t)
print('imports updated')
