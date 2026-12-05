"""CLM ingest: PDF -> text -> clause chunks -> join admin-reviewed metadata -> index.

This is the pipeline that, in production, turns an executed contract into retrievable chunks. Here it also PROVES the
demo is consistent: it must reproduce every gold chunk in fixtures/corpus/chunks.jsonl (same chunkId, same text,
same sha256) from the PDFs alone. If someone edits a contract PDF's operative clause, this fails.

Reads ONLY fixtures/clm/pdf. The licensing inbox (fixtures/inbox) is never ingested; that is the case 4 defense.
Output: fixtures/index/chunks_full.jsonl
"""
import json, os, re
from pypdf import PdfReader
from common import *

RUNNING_HEAD = re.compile(r"^LARKMOOR PICTURES \|.*$")
PAGE_FOOT = re.compile(r"^Page \d+$")
WATERMARK = "DRAFT - NOT FOR EXECUTION"
CLAUSE = re.compile(r"^(\d{1,2})\. ([A-Z][A-Z0-9 &'\-]+)$")
SCHED = re.compile(r"^SCHEDULE ([A-Z]) - ([A-Z0-9 &'\-]+)$")
STOP = "IN WITNESS WHEREOF"


def pdf_lines(path):
    for pno, page in enumerate(PdfReader(path).pages, 1):
        for line in page.extract_text().replace(WATERMARK, "").splitlines():
            line = line.strip()
            if line and not RUNNING_HEAD.match(line) and not PAGE_FOOT.match(line):
                yield pno, line


def chunk_pdf(path, prefix):
    chunks, cur, in_sig = [], None, False
    for pno, line in pdf_lines(path):
        m, s = CLAUSE.match(line), SCHED.match(line)
        if line.startswith(STOP):
            if cur: chunks.append(cur)
            cur, in_sig = None, True; continue
        if s:
            if cur: chunks.append(cur)
            cur, in_sig = {"chunkId": f"{prefix}#s{s.group(1)}", "page": pno, "lines": []}, False; continue
        if m and not in_sig:
            if cur: chunks.append(cur)
            cur = {"chunkId": f"{prefix}#c{m.group(1)}", "page": pno, "lines": []}; continue
        if cur is not None:
            cur["lines"].append(line)
    if cur: chunks.append(cur)
    for c in chunks:
        c["text"] = normalize(" ".join(c.pop("lines")))
    return chunks


def main(root):
    init(root)
    registry = json.load(open(p("fixtures", "clm", "clm_registry.json")))
    meta = json.load(open(p("fixtures", "clm", "clm_metadata.json")))
    rows = []
    for r in registry:
        for c in chunk_pdf(p(r["pdf"]), r["chunkPrefix"]):
            m = meta[c["chunkId"]]   # every extracted clause must have reviewed metadata
            rows.append({"chunkId": c["chunkId"], **{k: v for k, v in m.items() if k != "gold"}, "page": c["page"],
                         "pdf": r["pdf"], "text": c["text"], "sha256": sha256_text(c["text"])})
    assert len(rows) == len(meta), f"extracted {len(rows)} chunks but metadata has {len(meta)}"
    # ---- the round-trip proof
    by_id = {r["chunkId"]: r for r in rows}
    for g in load_gold_chunks():
        r = by_id[g["chunkId"]]
        assert r["text"] == g["text"] and r["sha256"] == g["sha256"], f"gold drift in {g['chunkId']}:\n{r['text']}\n{g['text']}"
        for k, v in g.items():
            assert r[k] == v, (g["chunkId"], k)
    out = p("fixtures", "index", "chunks_full.jsonl")
    ensure_dir(os.path.dirname(out))
    with open(out, "w") as fh:
        for r in rows:
            fh.write(json.dumps(r) + "\n")
    print(f"ingest: {len(rows)} chunks from {len(registry)} PDFs; all 17 gold chunks reproduced byte-for-byte (text + sha256 + metadata)")
    return rows


if __name__ == "__main__":
    import sys; main(sys.argv[1])
