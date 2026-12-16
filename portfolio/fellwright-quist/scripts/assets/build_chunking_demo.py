"""Builds fellwright-quist/chunking-demo.html: the 62 guideline PDFs, how ingest_ocg.py cuts them into clauses, and a search box that
ranks them by keyword (BM25) and by meaning (embeddings) side by side. Chunks come from the real index file; the line-by-line view mirrors
ingest_ocg.chunk_pdf and the build FAILS if it does not reproduce every chunk id and text."""
import json, sys
from pypdf import PdfReader
sys.path.insert(0, __file__.rsplit("/", 1)[0])
import ingest_ocg as ing
from common import init, p, normalize

def tagged(path, ocg_id, wanted):
    out, cur, signoff = [], None, False
    for pno, page in enumerate(PdfReader(path).pages, 1):
        for raw in page.extract_text().splitlines():
            line = raw.strip()
            if not line: continue
            if signoff: out.append([pno, line, "signature", None]); continue
            if line == "SUPERSEDED": out.append([pno, line, "watermark", None]); continue
            if ing.RUNNING_HEAD.match(line): out.append([pno, line, "header", None]); continue
            if ing.PAGE_FOOT.match(line): out.append([pno, line, "footer", None]); continue
            if line.startswith(ing.SIGNOFF): signoff = True; out.append([pno, line, "stop", None]); continue
            m, lt = ing.SECTION.match(line), ing.LETTER.match(line)
            if m: cur = [m.group(1), None]; out.append([pno, line, "heading", cur])
            elif lt and cur is not None: cur = [cur[0], lt.group(1)]; out.append([pno, line, "item", cur])
            elif cur is not None: out.append([pno, line, "body", cur])
            else: out.append([pno, line, "title", None])
    for l in out:                                      # resolve (section, letter) to a chunk id; a heading with no text of its own has none
        if isinstance(l[3], list):
            cid = f"{ocg_id}#s{l[3][0]}" + (l[3][1] or "")
            l[3] = cid if cid in wanted else None
    return out

def main(root):
    init(root)
    reg = json.load(open(p("fixtures", "ocg", "ocg_registry.json")))
    rows = [json.loads(l) for l in open(p("fixtures", "ocg", "index", "chunks.jsonl"))]
    by_doc = {}
    for r in rows: by_doc.setdefault(r["ocgId"], []).append(r)
    docs = []
    for o in reg:
        ch = by_doc[o["ocgId"]]; lines = tagged(p(o["pdf"]), o["ocgId"], {c["chunkId"] for c in ch})
        # proof: rebuilding each chunk's text from the tagged lines gives exactly what is in the index
        got = {}
        for l in lines:
            if l[3] and l[2] in ("body", "item"): got.setdefault(l[3], []).append(l[1])
        for c in ch: assert normalize(" ".join(got.get(c["chunkId"], []))) == c["text"], c["chunkId"]
        assert {l[3] for l in lines if l[3]} == {c["chunkId"] for c in ch}, o["ocgId"]
        docs.append({"id": o["ocgId"], "title": f'{o["clientId"]} guideline', "tag": o["status"], "pdf": o["pdf"], "clientId": o["clientId"], "status": o["status"], "lines": lines,
                     "chunks": [{"id": c["chunkId"], "sha": c["sha256"], "clause": c["clause"], "heading": c["heading"], "page": c["page"], "text": c["text"],
                                 "label": f'{o["status"]} · clause {c["clause"]} · {c["heading"]} · page {c["page"]}'} for c in ch]})
    base = open(p("..", "scripts", "chunking_demo_base.html")).read()
    sh = open(p("scripts", "assets", "chunking_demo_search.html")).read().split("<!--JS-->")
    topics = [l for l in open(p("..", "..", "src", "fellwright", "lib", "guidelines.ts")).read().split("export const TOPICS")[1].split("};")[0].splitlines() if '"' in l]
    topics = [t.split('"')[1] for t in topics if t.count('"') >= 2 and ":" in t][:6]
    extra = {"topics": topics, "clients": sorted({o["clientId"] for o in reg})}
    html = (base.replace("/*TITLE*/", "Fellwright: guideline PDFs → clauses → meaning search")
        .replace("/*SUB*/", "The real output of <code>ingest_ocg.py</code>. Press Play to watch one guideline PDF being read. Below it, search the clauses by keyword and by meaning side by side.")
        .replace("/*HEADKEY*/", "section heading / lettered item: starts a new chunk")
        .replace("/*KEYEXTRA*/", '<span class="title">title block before section 1: not indexed</span><span class="stop">"Issued by…": stop</span><span class="signature">sign-off: not indexed</span>')
        .replace("/*NODE*/", "<code>retrieve_guidelines</code>").replace("/*SEARCH_HTML*/", sh[0]).replace("/*SEARCH_JS*/", sh[1])
        .replace("/*DATA*/null", json.dumps(docs)).replace("/*EXTRA*/null", json.dumps(extra)))
    open(p("chunking-demo.html"), "w").write(html)
    print(len(docs), "PDFs,", sum(len(d["chunks"]) for d in docs), "chunks; every chunk text rebuilt from the tagged lines")

if __name__ == "__main__":
    main(sys.argv[1])
