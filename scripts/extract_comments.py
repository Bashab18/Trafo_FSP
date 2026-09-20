# Extract review comments (+ anchored document text) from the FSP Improvement docx set.
import zipfile, re, sys, os, json

DIR = r"H:\FSP Improvement"
FILES = [
    "Section_01_Overview-R1.docx",
    "Section_02_Factory_Dispatch-R1.docx",
    "Section_03_Transport_Log-R1.docx",
    "Section_04_Main_Tank_Receipt_Inspection-R1.docx",
    "Section_05_Oil_Receipt_at_Site-R1.docx",
    "Section_06_Foundation_Checks-R1.docx",
    "Section_06_Foundation_Checks-R2.docx",
    "Section_07_T_P_Checks_for_ETC_Activities-R1.docx",
    "Section_08_Main_Tank_Internal_Checks-R1.docx",
    "Section_09_Pre_Erection_Tests_Checks-R1.docx",
]

TAG = re.compile(r"<[^>]+>")

def text_of(xml_fragment):
    # join w:t contents
    parts = re.findall(r"<w:t[^>]*>(.*?)</w:t>", xml_fragment, re.S)
    return "".join(parts)

def unescape(s):
    return (s.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
             .replace("&quot;", '"').replace("&#x2019;", "'").replace("&#8217;", "'"))

out = {}
for fname in FILES:
    path = os.path.join(DIR, fname)
    entry = {"comments": [], "error": None}
    try:
        z = zipfile.ZipFile(path)
        names = z.namelist()
        comments = {}
        if "word/comments.xml" in names:
            cx = z.read("word/comments.xml").decode("utf8", "replace")
            for m in re.finditer(r'<w:comment [^>]*w:id="(\d+)"[^>]*w:author="([^"]*)"[^>]*>(.*?)</w:comment>', cx, re.S):
                cid, author, body = m.group(1), m.group(2), m.group(3)
                comments[cid] = {"id": cid, "author": author, "text": unescape(text_of(body)).strip()}
        # anchors from document.xml
        dx = z.read("word/document.xml").decode("utf8", "replace")
        for cid, c in comments.items():
            m = re.search(r'<w:commentRangeStart w:id="%s"/>(.*?)<w:commentRangeEnd w:id="%s"/>' % (cid, cid), dx, re.S)
            anchor = unescape(text_of(m.group(1)))[:300] if m else ""
            c["anchor"] = anchor.strip()
        entry["comments"] = sorted(comments.values(), key=lambda c: int(c["id"]))
    except Exception as e:
        entry["error"] = str(e)
    out[fname] = entry

print(json.dumps(out, indent=1, ensure_ascii=False))
