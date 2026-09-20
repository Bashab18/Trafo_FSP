#!/usr/bin/env python3
"""
Generate the dark-mode overrides for colours that views hard-code in inline
style="" attributes, which no CSS token can reach.

Why this exists
  The views were written before the theme system: they set `color:#2563eb`,
  `background:#eff6ff`, `color:var(--red-600)` inline. In dark mode those give
  dark text on a dark card and pastel boxes on a dark page. Rewriting ~450
  inline styles across 88 views by hand is error-prone and re-breaks on the next
  edit; instead this script scans the sources and emits attribute-selector
  overrides derived from the literals actually present.

Usage   python scripts/gen_dark_patches.py            (rewrites the marked block
                                                       inside styles.css in place)
        python scripts/gen_dark_patches.py --check    (exit 1 if it is out of date)

Re-run it after adding views or changing inline colours.
"""
import colorsys, glob, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSS = os.path.join(ROOT, 'styles.css')
BEGIN = '/* >>> BEGIN generated dark patches (scripts/gen_dark_patches.py) >>> */'
END = '/* <<< END generated dark patches <<< */'

SURFACE = '#1e293b'            # dark card surface — the worst-case text ground
MIN_TEXT = 5.2                 # target contrast for lifted text (AA + margin)

# Tailwind-style -400 / -300 tones used to lift ramp tokens on dark grounds.
TONE = {
    'red': ('#f87171', '#fca5a5'), 'green': ('#4ade80', '#86efac'), 'blue': ('#60a5fa', '#93c5fd'),
    'amber': ('#fbbf24', '#fcd34d'), 'yellow': ('#facc15', '#fde047'), 'orange': ('#fb923c', '#fdba74'),
    'purple': ('#c084fc', '#d8b4fe'), 'cyan': ('#22d3ee', '#67e8f9'), 'teal': ('#2dd4bf', '#5eead4'),
    'emerald': ('#34d399', '#6ee7b7'), 'sky': ('#38bdf8', '#7dd3fc'), 'brand': ('#a5b4fc', '#c7d2fe'),
    'indigo': ('#a5b4fc', '#c7d2fe'), 'rose': ('#fb7185', '#fda4af'), 'lime': ('#a3e635', '#bef264'),
}


def norm(h):
    h = h.lower().lstrip('#')
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    return '#' + h


def rgb(h):
    h = norm(h).lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def lum(h):
    f = lambda v: v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4
    r, g, b = (f(v) for v in rgb(h))
    return .2126 * r + .7152 * g + .0722 * b


def ratio(a, b):
    A, B = lum(a), lum(b)
    return (max(A, B) + .05) / (min(A, B) + .05)


def hexof(r, g, b):
    return '#%02x%02x%02x' % tuple(round(max(0, min(1, v)) * 255) for v in (r, g, b))


# Dark browns/greens chosen for the light badges: a generic lift drifts their hue
# toward orange, so map them to their clean -300 tones.
HEX_OVERRIDES = {'#854d0e': '#fde047', '#9a3412': '#fdba74', '#155e75': '#67e8f9', '#115e59': '#5eead4'}


def lift_text(h):
    """Raise lightness (keeping hue) until it reads on the dark surface."""
    if norm(h) in HEX_OVERRIDES:
        return HEX_OVERRIDES[norm(h)]
    r, g, b = rgb(h)
    hh, ll, ss = colorsys.rgb_to_hls(r, g, b)
    if ss < .36:
        # Neutral text keeps its ROLE: near-black was primary text, mid-greys were
        # secondary/muted. Lifting them by hue would leave primary text muted.
        L = lum(h)
        if L < .06:
            return '#e2e8f0'                       # = --color-text
        if L < .20:
            return '#cbd5e1'
        return '#a9b6c9'
    for _ in range(60):
        cand = hexof(*colorsys.hls_to_rgb(hh, ll, ss))
        if ratio(cand, SURFACE) >= MIN_TEXT:
            return cand
        ll = min(.96, ll + .02)
    return hexof(*colorsys.hls_to_rgb(hh, .92, ss))


def dark_background(h):
    """Map a light background literal to a dark-theme equivalent."""
    r, g, b = rgb(h)
    hh, ll, ss = colorsys.rgb_to_hls(r, g, b)
    L = lum(h)
    if ss < .5:                                    # white / grey / slate surfaces
        if L > .94:
            return 'var(--color-surface)'          # near-white: the card itself
        if L > .85:
            return '#293548'                       # slate-100: a raised chip/row
        return '#334155'                           # slate-200: tracks, dividers
    return 'hsla(%d,%d%%,58%%,.16)' % (round(hh * 360), round(max(.65, ss) * 100))


def selectors(prop, value):
    """Attribute selectors matching `prop:value` as its own declaration —
    never as the tail of `background-color:` etc. — spaced or not.
    A value ending in an open paren, e.g. `var(--x`, also matches `var(--x, #fff)`."""
    out = []
    for sp in ('', ' '):
        needle = '%s:%s%s' % (prop, sp, value)
        out.append('html.dark [style^="%s" i]' % needle)
        for lead in (';', ' '):                     # `; color:` is covered by the ' ' lead
            out.append('html.dark [style*="%s%s" i]' % (lead, needle))
    return out


def collect():
    txt, bg, tok = {}, {}, {}
    files = glob.glob(os.path.join(ROOT, 'js', 'views', '*.js')) + [
        os.path.join(ROOT, 'js', 'app.js'), os.path.join(ROOT, 'index.html')]
    for f in files:
        s = open(f, encoding='utf-8').read()
        # Text colours written inline (`color:#hex`) or held in JS maps under a
        # colour-like key (`fg: '#hex'`, `hex: '#hex'`) and interpolated into style=""
        # at runtime — the attribute selectors match the rendered value either way.
        for m in re.finditer(r'(?<![-\w])(?:color|fg|hex|text\w*)\s*:\s*[\'"`]?(#[0-9a-fA-F]{3,6})\b', s):
            txt[norm(m.group(1))] = 1
        for m in re.finditer(r'(?<![-\w])(background(?:-color)?)\s*:\s*(#[0-9a-fA-F]{3,6})\b', s):
            bg[(m.group(1), norm(m.group(2)))] = 1
        for m in re.finditer(r'(?<![-\w])bg\s*:\s*[\'"`]?(#[0-9a-fA-F]{3,6})\b', s):
            bg[('background', norm(m.group(1)))] = 1
        # The named colour `white` is a background literal too (no hex to match).
        for m in re.finditer(r'(?<![-\w])(background(?:-color)?)\s*:\s*white\b', s):
            bg[(m.group(1), 'white')] = 1
        # Ramp tokens anywhere, incl. `--color-<family>-N` aliases and quoted map values.
        # An attribute rule for a token never used as `color:` is simply inert.
        for m in re.finditer(r'var\((--(?:color-)?([a-z]+)-(\d+))\b', s):
            tok[(m.group(1), m.group(2), int(m.group(3)))] = 1
    return txt, bg, tok


def tone_for(fam, shade):
    """Text tone for a ramp token on a dark ground. Brand follows the active
    template (indigo vs Enterprise blue), so it stays a token."""
    if fam == 'brand':
        return 'var(--brand-200)' if shade >= 800 else 'var(--brand-300)'
    return TONE[fam][1 if shade >= 800 else 0]


def rule_blocks(css):
    """Yield (selector_list, body) for each leaf rule that is not inside
    @media print / @keyframes / @supports / @font-face. Tracks brace depth so
    rules nested in @media are seen, and skips comments."""
    i, n, stack, start, skip = 0, len(css), [], 0, None
    while i < n:
        if css.startswith('/*', i):
            j = css.find('*/', i + 2)
            i = n if j < 0 else j + 2
            start = i
            continue
        c = css[i]
        if c == '{':
            head = css[start:i].strip()
            stack.append(head)
            if skip is None and re.match(r'@(media\s+print|-?\w*-?keyframes|supports|font-face)', head):
                skip = len(stack)
            start = i + 1
        elif c == '}':
            head = stack.pop() if stack else ''
            body = css[start:i]
            if skip is None and head and not head.startswith('@') and '{' not in body:
                yield head, body
            if skip is not None and len(stack) < skip:
                skip = None
            start = i + 1
        i += 1


def stylesheet_text_overrides():
    """For each light-theme rule whose text colour is a ramp token (-600 and up)
    or a hex too dark for a dark surface, emit `html.dark <selector> { color }`.
    Selectors that already carry a deliberate dark colour are left alone."""
    css = open(CSS, encoding='utf-8').read()
    if 'DARK THEME — completing' in css:
        css = css[:css.index('DARK THEME — completing')]
    already = set()
    for head, body in rule_blocks(css):
        if re.search(r'(?<![-\w])color\s*:', body):
            for sel in head.split(','):
                sel = sel.strip()
                if sel.startswith('html.dark'):
                    already.add(sel[len('html.dark'):].strip())
    out = ['/* Stylesheet rules: text colours tuned for a white page, lifted for dark. */']
    seen = set()
    for head, body in rule_blocks(css):
        m = re.search(r'(?<![-\w])color\s*:\s*(var\(--([a-z]+)-(\d+)\)|#[0-9a-fA-F]{3,6})', body)
        if not m:
            continue
        val = m.group(1)
        if val.startswith('var('):
            fam, shade = m.group(2), int(m.group(3))
            if fam not in TONE or shade < 600:
                continue
            tone = tone_for(fam, shade)
        else:
            h = norm(val)
            if h == '#ffffff' or ratio(h, SURFACE) >= 4.5:
                continue
            tone = lift_text(h)
        sels = []
        for sel in head.split(','):
            sel = sel.strip()
            if not sel or sel.startswith(('html', ':root', '@', 'body')) or sel in already or sel in seen:
                continue
            seen.add(sel)
            # A bare `a` would outrank .nav-item / .btn / .bc-link and recolour them;
            # restrict it to plain, classless links.
            sels.append('html.dark a:not([class])' if sel == 'a' else 'html.dark ' + sel)
        if sels:
            out.append('%s { color: %s; }' % (',\n'.join(sels), tone))
    return '\n'.join(out)


def build():
    txt, bg, tok = collect()
    rules = []
    rules.append('/* Text: dark literals lifted until they clear %.1f:1 on the dark surface. */' % MIN_TEXT)
    for h in sorted(txt):
        if h in ('#ffffff', '#fff') or ratio(h, SURFACE) >= 4.5:
            continue
        short = '#' + h.lstrip('#')[::2] if h[1] == h[2] and h[3] == h[4] and h[5] == h[6] else h
        for v in sorted({h, short}):               # sorted: a set's order varies per run
            rules.append('%s { color: %s !important; }' % (
                ',\n'.join(selectors('color', v)), lift_text(h)))
    rules.append('\n/* Backgrounds: light literals become dark surfaces or translucent tints. */')
    for (prop, h) in sorted(bg):
        named = h == 'white'                       # the CSS keyword, not a hex
        hx = '#ffffff' if named else h
        if lum(hx) <= .6:
            continue
        short = '#' + hx.lstrip('#')[::2] if hx[1] == hx[2] and hx[3] == hx[4] and hx[5] == hx[6] else hx
        for v in (['white'] if named else sorted({hx, short})):   # `#fff` as well as `#ffffff`
            rules.append('%s { %s: %s !important; }' % (
                ',\n'.join(selectors(prop, v)), prop, dark_background(hx)))
    rules.append('\n/* Ramp tokens used as inline text colours (-500..-900). */')
    for (name, fam, shade) in sorted(tok):
        if fam not in TONE or shade < 500:
            continue
        rules.append('%s { color: %s !important; }' % (
            ',\n'.join(selectors('color', 'var(%s' % name)), tone_for(fam, shade)))
    # --color-primary is the brand FILL; as inline TEXT it needs the light brand tone.
    rules.append('%s { color: var(--brand-300) !important; }' % (
        ',\n'.join(selectors('color', 'var(--color-primary'))))
    rules.append('\n' + stylesheet_text_overrides())
    return '\n'.join(rules)


def main():
    css = open(CSS, encoding='utf-8').read()
    block = '%s\n%s\n%s' % (BEGIN, build(), END)
    if BEGIN in css:
        new = re.sub(re.escape(BEGIN) + r'.*?' + re.escape(END), lambda m: block, css, flags=re.S)
    else:
        new = css.rstrip('\n') + '\n\n' + block + '\n'
    if '--check' in sys.argv:
        sys.exit(0 if new == css else 1)
    open(CSS, 'w', encoding='utf-8').write(new)
    print('dark patches written: %d selectors' % block.count('html.dark ['))


if __name__ == '__main__':
    main()
