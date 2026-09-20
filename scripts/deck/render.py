# Faithful geometric renderer for the deck (no LibreOffice available):
# draws every shape, text box (with real font metrics + wrapping) and table
# to PNG so layout defects can actually be seen. Also reports overflow.
import sys, os, re
from pptx import Presentation
from pptx.util import Emu
from pptx.enum.shapes import MSO_SHAPE_TYPE
from PIL import Image, ImageDraw, ImageFont

SRC = sys.argv[1] if len(sys.argv) > 1 else 'Transformer_FSP_Technical_Marketing_Deck.pptx'
OUT = 'render'; os.makedirs(OUT, exist_ok=True)
SCALE = 120  # px per inch  -> 1200 x 675
FONTS = {}
WIN = r'C:\Windows\Fonts'
def font(name, size, bold=False, italic=False):
    key = (name, round(size*10), bold, italic)
    if key in FONTS: return FONTS[key]
    cands = []
    if 'Cambria' in name:
        cands = ['cambriab.ttf' if bold else 'cambria.ttc']
    elif 'Calibri' in name:
        cands = ['calibrib.ttf' if bold and not italic else 'calibriz.ttf' if bold and italic else 'calibrii.ttf' if italic else 'calibri.ttf']
    cands += ['arialbd.ttf' if bold else 'arial.ttf']
    f = None
    for c in cands:
        p = os.path.join(WIN, c)
        if os.path.exists(p):
            try: f = ImageFont.truetype(p, max(6, int(size * SCALE / 72))); break
            except Exception: pass
    if f is None: f = ImageFont.load_default()
    FONTS[key] = f; return f

def emu(v): return v / 914400 * SCALE
def hexc(rgb): return tuple(int(rgb[i:i+2], 16) for i in (0, 2, 4))

def fill_of(shape):
    try:
        f = shape.fill
        if f.type is None: return None
        if f.type == 1:  # solid
            return hexc(str(f.fore_color.rgb))
    except Exception: pass
    return None
def line_of(shape):
    try:
        ln = shape.line
        if ln.fill.type == 1: return hexc(str(ln.color.rgb)), max(1, int(ln.width / 12700 * SCALE / 72))
    except Exception: pass
    return None, 0

def wrap(text, fnt, maxw, draw):
    lines = []
    for para in text.split('\n'):
        words = para.split(' ')
        cur = ''
        for w in words:
            t = (cur + ' ' + w).strip()
            if draw.textlength(t, font=fnt) <= maxw or not cur:
                cur = t
            else:
                lines.append(cur); cur = w
        lines.append(cur)
    return lines

def draw_textframe(draw, shape, x, y, w, h, report, sid):
    tf = shape.text_frame
    if not tf or not tf.text.strip(): return
    ml = emu(tf.margin_left if tf.margin_left is not None else 91440)
    mr = emu(tf.margin_right if tf.margin_right is not None else 91440)
    mt = emu(tf.margin_top if tf.margin_top is not None else 45720)
    mb = emu(tf.margin_bottom if tf.margin_bottom is not None else 45720)
    inner_w = w - ml - mr
    # gather paragraphs with dominant run formatting
    blocks = []
    for p in tf.paragraphs:
        runs = p.runs
        if not runs:
            blocks.append(('', 12, False, False, 'Calibri', (0,0,0), p.alignment, False, 0)); continue
        r0 = runs[0]
        size = (r0.font.size.pt if r0.font.size else 12)
        bold = bool(r0.font.bold); ital = bool(r0.font.italic)
        name = r0.font.name or 'Calibri'
        col = (0,0,0)
        try:
            if r0.font.color and r0.font.color.type is not None and r0.font.color.rgb: col = hexc(str(r0.font.color.rgb))
        except Exception: pass
        text = ''.join(r.text for r in runs)
        # bullet?
        pPr = p._p.pPr
        bullet = pPr is not None and pPr.find('{http://schemas.openxmlformats.org/drawingml/2006/main}buChar') is not None
        space_after = 0
        if pPr is not None:
            sa = pPr.find('{http://schemas.openxmlformats.org/drawingml/2006/main}spcAft')
            if sa is not None:
                pts = sa.find('{http://schemas.openxmlformats.org/drawingml/2006/main}spcPts')
                if pts is not None: space_after = int(pts.get('val')) / 100
        blocks.append((text, size, bold, ital, name, col, p.alignment, bullet, space_after))
    # autofit shrink?
    bodyPr = tf._txBody.bodyPr
    shrink = bodyPr.find('{http://schemas.openxmlformats.org/drawingml/2006/main}normAutofit') is not None
    anchor = bodyPr.get('anchor') or 't'
    # measure total height at scale 1, shrink if needed
    def layout(scale):
        out = []; total = 0
        for b in blocks:
            text, size, bold, ital, name, col, align, bullet, sa = b
            fs = size * scale
            fnt = font(name, fs, bold, ital)
            indent = emu(14 * 12700 * 2) if bullet else 0  # rough bullet indent
            lines = wrap(text, fnt, inner_w - indent, draw) if text else ['']
            lh = fs * SCALE / 72 * 1.2
            out.append((lines, fnt, col, align, bullet, indent, lh, sa * SCALE / 72))
            total += len(lines) * lh + sa * SCALE / 72
        return out, total
    scale = 1.0
    laid, total = layout(scale)
    if shrink:
        while total > h - mt - mb and scale > 0.6:
            scale -= 0.05; laid, total = layout(scale)
    if total > (h - mt - mb) * 1.06:
        report.append((sid, round(total / SCALE, 2), round((h - mt - mb) / SCALE, 2), tf.text[:50].replace('\n', ' ')))
    # vertical anchor
    cy = y + mt
    if anchor == 'ctr': cy = y + (h - total) / 2
    elif anchor == 'b': cy = y + h - mb - total
    for lines, fnt, col, align, bullet, indent, lh, sa in laid:
        for li, ln in enumerate(lines):
            tw = draw.textlength(ln, font=fnt)
            lx = x + ml + indent
            if align == 2: lx = x + (w - tw) / 2          # center
            elif align == 3: lx = x + w - mr - tw         # right
            if bullet and li == 0:
                draw.text((x + ml + indent - emu(14*12700*1.4), cy), '•', font=fnt, fill=col)
            draw.text((lx, cy), ln, font=fnt, fill=col)
            cy += lh
        cy += sa

def render(prs):
    report = []
    W = emu(prs.slide_width); H = emu(prs.slide_height)
    for idx, slide in enumerate(prs.slides, 1):
        img = Image.new('RGB', (int(W), int(H)), (255,255,255))
        d = ImageDraw.Draw(img)
        # background
        try:
            bg = slide.background.fill
            if bg.type == 1: d.rectangle([0,0,W,H], fill=hexc(str(bg.fore_color.rgb)))
        except Exception: pass
        for shape in slide.shapes:
            x, y, w, h = emu(shape.left), emu(shape.top), emu(shape.width), emu(shape.height)
            if shape.shape_type == MSO_SHAPE_TYPE.TABLE:
                tbl = shape.table
                cy = y
                for r in tbl.rows:
                    cx = x; rh = emu(r.height)
                    for ci, c in enumerate(r.cells):
                        cw = emu(tbl.columns[ci].width)
                        fc = None
                        try:
                            if c.fill.type == 1: fc = hexc(str(c.fill.fore_color.rgb))
                        except Exception: pass
                        d.rectangle([cx, cy, cx+cw, cy+rh], fill=fc, outline=(226,232,240))
                        # cell text
                        class Fake: pass
                        fk = Fake(); fk.text_frame = c.text_frame
                        draw_textframe(d, fk, cx, cy, cw, rh, report, idx)
                        cx += cw
                    cy += rh
                continue
            fc = fill_of(shape); lc, lw = line_of(shape)
            try: ast = shape.auto_shape_type
            except Exception: ast = None
            if fc or lc:
                if ast is not None and 'OVAL' in str(ast):
                    d.ellipse([x, y, x+w, y+h], fill=fc, outline=lc, width=lw)
                elif ast is not None and 'ROUNDED' in str(ast):
                    d.rounded_rectangle([x, y, x+w, y+h], radius=int(min(w,h)*0.08), fill=fc, outline=lc, width=lw)
                else:
                    d.rectangle([x, y, x+w, y+h], fill=fc, outline=lc, width=lw)
            if shape.has_text_frame:
                draw_textframe(d, shape, x, y, w, h, report, idx)
        img.save(os.path.join(OUT, f'slide-{idx:03d}.png'))
    return report

if __name__ == '__main__':
    prs = Presentation(SRC)
    rep = render(prs)
    print('rendered', len(prs.slides), 'slides to', OUT)
    print('overflow (measured with real font metrics):', len(rep))
    for r in rep: print('  slide %3d  need %.2f in  have %.2f in  | %s' % r)
