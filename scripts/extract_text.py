# Dump text (paragraphs + tables) of each review docx to a .md file for analysis.
import zipfile, re, os

DIR = r"H:\FSP Improvement"
OUT = r"F:\FSP System\extracted\Trafo_FRP\Trafo_FRP-main\scripts\review_text"
os.makedirs(OUT, exist_ok=True)

FILES = [f for f in os.listdir(DIR) if f.endswith(".docx")]

def cell_text(xml):
    parts = re.findall(r"<w:t(?:\s[^>]*)?>(.*?)</w:t>", xml, re.S)
    t = "".join(parts)
    return (t.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
             .replace("&quot;", '"'))

for fname in FILES:
    z = zipfile.ZipFile(os.path.join(DIR, fname))
    dx = z.read("word/document.xml").decode("utf8", "replace")
    body = dx[dx.find("<w:body>"):]
    lines = []
    # Walk top-level: split into paragraphs and tables in order
    pos = 0
    token = re.compile(r"<w:p [^>]*>|<w:p>|<w:tbl>", re.S)
    while True:
        m = token.search(body, pos)
        if not m: break
        if m.group(0).startswith("<w:tbl"):
            end = body.find("</w:tbl>", m.start())
            tbl = body[m.start():end]
            for row in re.findall(r"<w:tr[ >].*?</w:tr>", tbl, re.S):
                cells = [cell_text(c).strip() for c in re.findall(r"<w:tc>.*?</w:tc>", row, re.S)]
                lines.append("| " + " | ".join(cells) + " |")
            lines.append("")
            pos = end + 8
        else:
            end = body.find("</w:p>", m.start())
            if end == -1:
                pos = m.end(); continue
            para = body[m.start():end]
            t = cell_text(para).strip()
            if t: lines.append(t)
            pos = end + 6
    out_path = os.path.join(OUT, fname.replace(".docx", ".md"))
    with open(out_path, "w", encoding="utf8") as f:
        f.write("\n".join(lines))
    print(fname, "->", len(lines), "lines")
