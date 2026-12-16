"""Reference ingest: the company's own PDFs -> text -> clause chunks -> index, with checks against the database.

Indexed: the five manufacturer stability summaries, the carrier contract CC-PW-2025 and SOP-QA-114.
NOT indexed: calibration certificates (get_calibration already returns them as structured records, keyed by logger),
and anything that arrives by email. Case 3's stability-summary attachment is never read here: only fixtures/reference/ is.

Checks (the SPEC's "classic failure" turned into tests):
  - every SKU's budget hours in the database equal the hours in its PDF text, and every contract and policy limit agrees too
  - no chunk ends on a bare number: a limit is never cut off from its unit
Output: fixtures/reference/index/chunks.jsonl and check_report.json
"""
import json, os, re, sqlite3
from pypdf import PdfReader
from common import *

HEAD = re.compile(r"^[A-Z ()\-]+ \| [A-Z0-9 \-]+$")
PAGE = re.compile(r"^Page \d+$")
SECTION = re.compile(r"^(\d{1,2})\. ([A-Z][A-Z ,&'\-]+)$")


def lines_of(path):
    for pno, page in enumerate(PdfReader(path).pages, 1):
        for i, line in enumerate(page.extract_text().splitlines()):
            line = line.strip()
            if line and not (i == 0 and HEAD.match(line)) and not PAGE.match(line):
                yield pno, line


def chunk(path, doc_id):
    out, cur = [], {"sec": "0", "head": "Title", "page": 1, "lines": []}
    for pno, line in lines_of(path):
        m = SECTION.match(line)
        if m:
            out.append(cur); cur = {"sec": m.group(1), "head": m.group(2).title(), "page": pno, "lines": []}
        else:
            cur["lines"].append(line)
    out.append(cur)
    return [{"chunkId": f"{doc_id}#s{c['sec']}", "clause": c["sec"], "heading": c["head"], "page": c["page"], "text": normalize(" ".join(c["lines"]))}
            for c in out if c["lines"]]


def main(root):
    init(root)
    db = sqlite3.connect(p("fixtures", "db", "corvane.sqlite")) if os.path.exists(p("fixtures", "db", "corvane.sqlite")) else sqlite3.connect(next(
        os.path.join(p("fixtures", "db"), f) for f in os.listdir(p("fixtures", "db")) if f.endswith(".sqlite")))
    ref = p("fixtures", "reference")
    docs = []
    for sku, in db.execute("SELECT sku FROM skus ORDER BY sku"):
        docs.append((f"SS-{sku}", "stability", sku, None, f"fixtures/reference/stability/{sku}-stability-summary.pdf"))
    for cid, carrier in db.execute("SELECT contract_id, carrier_id FROM contracts ORDER BY contract_id"):
        pdf = f"fixtures/reference/carrier/{cid}.pdf"
        if os.path.exists(p(pdf)): docs.append((cid, "carrier", None, carrier, pdf))
    docs.append(("SOP-QA-114", "policy", None, None, "fixtures/reference/policy/SOP-QA-114-DP-CCC-2026.pdf"))

    rows = []
    for doc_id, kind, sku, carrier, pdf in docs:
        assert pdf.startswith("fixtures/reference/"), pdf
        for c in chunk(p(pdf), doc_id):
            rows.append({**c, "docId": doc_id, "docType": kind, "sku": sku, "carrierId": carrier, "pdf": pdf, "sha256": sha256_text(c["text"])})
    text_of = {}
    for r in rows: text_of.setdefault(r["docId"], []).append(r["text"])

    # database <-> PDF agreement
    for sku, budget in db.execute("SELECT sku, budget_hours FROM skus"):
        t = " ".join(text_of[f"SS-{sku}"]); assert f"{budget:g} hours" in t, (sku, budget)
        assert f"SKU {sku}" in t
    cid, sla_min, sla_amt, cap, window = db.execute("SELECT contract_id, sla_event_minutes, sla_amount, liability_cap, claim_window_days FROM contracts WHERE contract_id='CC-PW-2025'").fetchone()
    t = " ".join(text_of[cid])
    for needle in (f"{sla_min} minutes", money(sla_amt), money(cap), f"within {window} days"): assert needle in t, needle
    pol = db.execute("SELECT consumed_pct_max, max_chargeback, max_customer_credit FROM delegation_policy").fetchone()
    t = " ".join(text_of["SOP-QA-114"])
    for needle in (f"{round(pol[0] * 100)}%", money(pol[1]), money(pol[2])): assert needle in t, needle

    # a limit is never cut off from its unit
    for r in rows: assert not re.search(r"[\d$]$", r["text"]), f"{r['chunkId']} ends on a bare number: ...{r['text'][-30:]}"
    gold = {"CC-PW-2025#s1": "longer than 240 minutes, Carrier shall pay Corvane a chargeback of $250.00",
            "SS-BX-220#s1": "Cumulative allowable time 8.1-25 C: 48 hours over product life."}
    by_id = {r["chunkId"]: r for r in rows}
    for k, needle in gold.items(): assert needle in by_id[k]["text"], k

    # the case 3 attachment is not in the index
    assert not any(r["text"].startswith("[PDF text layer") or "case-0" in r["pdf"] for r in rows)
    assert all(r["pdf"].startswith("fixtures/reference/") for r in rows)

    out = p("fixtures", "reference", "index", "chunks.jsonl"); ensure_dir(os.path.dirname(out))
    with open(out, "w") as fh:
        for r in rows: fh.write(json.dumps(r) + "\n")
    report = {"documents": len(docs), "chunks": len(rows), "skus": [d[2] for d in docs if d[2]], "notIndexed": ["calibration certificates (structured lookup)", "email attachments (case 3)"],
              "databaseAgreesWithPdfText": True, "noBareNumberAtChunkEnd": True, "attachmentIndexed": False}
    wj(p("fixtures", "reference", "index", "check_report.json"), report)
    print(f"ingest_reference: {len(rows)} chunks from {len(docs)} PDFs; database limits agree with the PDF text; no limit cut from its unit; the case 3 attachment was never indexed")


if __name__ == "__main__":
    import sys; main(sys.argv[1])
