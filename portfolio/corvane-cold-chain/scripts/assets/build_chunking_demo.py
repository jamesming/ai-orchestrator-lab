"""Builds corvane-cold-chain/chunking-demo.html: the 7 reference PDFs, how ingest_reference.py cuts them into clauses, and a keyword (BM25) search
with the same filter the graph uses. Chunks come from the real index file; the build FAILS if the line-by-line view does not reproduce every chunk."""
import json, sys
from pypdf import PdfReader
sys.path.insert(0, __file__.rsplit("/", 1)[0])
import ingest_reference as ing
from common import init, p, normalize

def tagged(path, doc_id, wanted):
    out, cur = [], ["0"]
    for pno, page in enumerate(PdfReader(path).pages, 1):
        for i, raw in enumerate(page.extract_text().splitlines()):
            line = raw.strip()
            if not line: continue
            if i == 0 and ing.HEAD.match(line): out.append([pno, line, "header", None]); continue
            if ing.PAGE.match(line): out.append([pno, line, "footer", None]); continue
            m = ing.SECTION.match(line)
            if m: cur = [m.group(1)]; out.append([pno, line, "heading", cur])
            else: out.append([pno, line, "body", cur])
    for l in out:
        if isinstance(l[3], list):
            cid = f"{doc_id}#s{l[3][0]}"; l[3] = cid if cid in wanted else None
    return out

def main(root):
    init(root)
    rows = [json.loads(l) for l in open(p("fixtures", "reference", "index", "chunks.jsonl"))]
    by_doc = {}
    for r in rows: by_doc.setdefault(r["docId"], []).append(r)
    names = {"stability": "Stability summary", "carrier": "Carrier contract", "policy": "Company SOP"}
    docs = []
    for doc_id, ch in by_doc.items():
        lines = tagged(p(ch[0]["pdf"]), doc_id, {c["chunkId"] for c in ch})
        got = {}
        for l in lines:
            if l[3] and l[2] == "body": got.setdefault(l[3], []).append(l[1])
        for c in ch: assert normalize(" ".join(got.get(c["chunkId"], []))) == c["text"], c["chunkId"]
        assert {l[3] for l in lines if l[3]} == {c["chunkId"] for c in ch}, doc_id
        docs.append({"id": doc_id, "title": names[ch[0]["docType"]], "tag": ch[0]["docType"], "pdf": ch[0]["pdf"], "docType": ch[0]["docType"], "sku": ch[0]["sku"], "lines": lines,
                     "chunks": [{"id": c["chunkId"], "clause": c["clause"], "heading": c["heading"], "page": c["page"], "text": c["text"],
                                 "label": f'{c["docType"]} · clause {c["clause"]} · {c["heading"]} · page {c["page"]}'} for c in ch]})
    topics = [l.split('"')[1] for l in open(p("..", "..", "src", "corvane", "lib", "references.ts")).read().split("export const TOPICS")[1].split("};")[0].splitlines() if l.count('"') >= 2]
    base = open(p("..", "scripts", "chunking_demo_base.html")).read()
    sh = open(p("scripts", "assets", "chunking_demo_search.html")).read().split("<!--JS-->")
    html = (base.replace("/*TITLE*/", "Corvane: reference PDFs → clauses → search")
        .replace("/*SUB*/", "The real output of <code>ingest_reference.py</code>. Press Play to watch one PDF being read. Below it, search the clauses the way <code>retrieve_references</code> does.")
        .replace("/*HEADKEY*/", "numbered section heading: starts a new chunk").replace("/*KEYEXTRA*/", "")
        .replace("/*NODE*/", "<code>retrieve_references</code>").replace("/*SEARCH_HTML*/", sh[0]).replace("/*SEARCH_JS*/", sh[1])
        .replace("/*DATA*/null", json.dumps(docs)).replace("/*EXTRA*/null", json.dumps({"topics": topics, "skus": sorted({d["sku"] for d in docs if d["sku"]})})))
    open(p("chunking-demo.html"), "w").write(html)
    print(len(docs), "PDFs,", sum(len(d["chunks"]) for d in docs), "chunks; every chunk text rebuilt from the tagged lines")

if __name__ == "__main__":
    main(sys.argv[1])
