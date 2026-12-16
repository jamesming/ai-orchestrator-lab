"""Builds chunking-demo.html: for every contract PDF, shows the raw text, what ingest.py throws away or splits on, and the chunks it makes.
Uses ingest.chunk_pdf for the chunks themselves, so the page shows the real result, not a copy of the rules."""
import json, sys
from pypdf import PdfReader
sys.path.insert(0, __file__.rsplit("/", 1)[0])
import ingest
from common import init, p, load_seed

def tagged(path):
    out = []
    for pno, page in enumerate(PdfReader(path).pages, 1):
        for line in page.extract_text().splitlines():
            raw = line.strip()
            if not raw: continue
            wm = ingest.WATERMARK in raw
            line = raw.replace(ingest.WATERMARK, "").strip()
            if wm and not line: out.append([pno, raw, "watermark"]); continue
            if ingest.RUNNING_HEAD.match(line): kind = "header"
            elif ingest.PAGE_FOOT.match(line): kind = "footer"
            elif line.startswith(ingest.STOP): kind = "stop"
            elif ingest.SCHED.match(line) or ingest.CLAUSE.match(line): kind = "heading"
            else: kind = "body"
            out.append([pno, raw, kind])
    # after the STOP line everything is signature block, not indexed
    seen = False
    for t in out:
        if t[2] == "stop": seen = True
        elif seen and t[2] == "body": t[2] = "signature"
        elif t[2] == "heading" and seen and not ingest.SCHED.match(t[1]): t[2] = "signature"
        elif ingest.SCHED.match(t[1]): seen = False; t[2] = "heading"
    return out

def main(root):
    init(root)
    reg = json.load(open(p("fixtures", "clm", "clm_registry.json")))
    meta = json.load(open(p("fixtures", "clm", "clm_metadata.json")))
    docs = []
    for r in reg:
        chunks = ingest.chunk_pdf(p(r["pdf"]), r["chunkPrefix"])
        docs.append({"id": r["docId"], "title": r["docTitle"], "type": r["docType"], "status": r["status"], "pdf": r["pdf"].replace("fixtures/", "fixtures/"),
                     "lines": tagged(p(r["pdf"])),
                     "chunks": [{"id": c["chunkId"], "page": c["page"], "text": c["text"], "meta": {k: v for k, v in meta[c["chunkId"]].items() if k in ("status", "titleIds", "clauseType", "heading")}} for c in chunks]})
    html = open(p("scripts", "assets", "chunking_demo_template.html")).read().replace("/*DATA*/null", json.dumps(docs)).replace("/*TITLES*/null", json.dumps({k: v["name"] for k, v in load_seed()["titles"].items()}))
    open(p("chunking-demo.html"), "w").write(html)
    print(len(docs), "PDFs,", sum(len(d["chunks"]) for d in docs), "chunks")

if __name__ == "__main__":
    main(sys.argv[1])
