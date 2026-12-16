"""OCG ingest: PDF -> text -> clause chunks -> join the reviewed registry metadata -> index.

In production this is the pipeline that turns each client's guideline PDF into retrievable chunks. Here it also PROVES the
demo is consistent: the PDF text and the reviewed rules in ocg_registry.json must agree (rates, increment, hour limit,
expense limit), and a few known clauses must come out byte for byte. If someone edits a guideline PDF's operative clause,
this fails.

Reads ONLY fixtures/ocg/pdf. Case 4's fake "OCG v2027" (an email attachment) is never ingested; that is the case 4 defense.
All 62 PDFs are indexed, including the two SUPERSEDED ones, on purpose: the SEARCH decides what is current (from the
database), so the index can hold history without ever returning it.
Output: fixtures/ocg/index/chunks.jsonl and fixtures/ocg/index/check_report.json
"""
import json, os, re
from pypdf import PdfReader
from common import *

RUNNING_HEAD = re.compile(r"^.* \| OUTSIDE COUNSEL GUIDELINES OCG-[A-Z]+-\d{4}$")
PAGE_FOOT = re.compile(r"^Page \d+$")
SECTION = re.compile(r"^(\d{1,2})\. ([A-Z][A-Za-z ,&'\-]+)$")
LETTER = re.compile(r"^\(([a-z])\) ")
SIGNOFF = ("Issued by ", "Firm verification:")


def pdf_lines(path):
    for pno, page in enumerate(PdfReader(path).pages, 1):
        for line in page.extract_text().splitlines():
            line = line.strip()
            if line and line != "SUPERSEDED" and not RUNNING_HEAD.match(line) and not PAGE_FOOT.match(line):
                yield pno, line


def chunk_pdf(path, ocg_id):
    """One chunk per lettered item (3(a), 3(b) ...), else one per numbered section. Everything before section 1 is the title block."""
    chunks, cur = [], None
    for pno, line in pdf_lines(path):
        if line.startswith(SIGNOFF):
            break
        m, lt = SECTION.match(line), LETTER.match(line)
        if m:
            if cur: chunks.append(cur)
            sec, head = m.group(1), m.group(2)
            cur = {"section": sec, "heading": head, "letter": None, "page": pno, "lines": []}
        elif lt and cur is not None:
            sec, head = cur["section"], cur["heading"]
            chunks.append(cur)
            cur = {"section": sec, "heading": head, "letter": lt.group(1), "page": pno, "lines": [line]}
        elif cur is not None:
            cur["lines"].append(line)
    if cur: chunks.append(cur)
    out, seen = [], set()
    for c in chunks:
        text = normalize(" ".join(c["lines"]))
        if not text:        # a section heading whose lettered items follow
            continue
        clause = c["section"] + (f"({c['letter']})" if c["letter"] else "")
        cid = f"{ocg_id}#s{c['section']}" + (c["letter"] or "")
        assert cid not in seen, cid
        seen.add(cid)
        out.append({"chunkId": cid, "clause": clause, "heading": c["heading"], "page": c["page"], "text": text})
    return out


def main(root):
    init(root)
    registry = json.load(open(p("fixtures", "ocg", "ocg_registry.json")))
    rows = []
    for r in registry:
        pdf = p(r["pdf"])
        assert os.path.abspath(pdf).startswith(os.path.abspath(p("fixtures", "ocg", "pdf"))), f"{r['ocgId']}: not from fixtures/ocg/pdf"
        for c in chunk_pdf(pdf, r["ocgId"]):
            rows.append({"chunkId": c["chunkId"], "ocgId": r["ocgId"], "clientId": r["clientId"], "status": r["status"],
                         "supersededBy": r["supersededBy"], "effective": r["effective"], "clause": c["clause"], "heading": c["heading"],
                         "page": c["page"], "pdf": r["pdf"], "text": c["text"], "sha256": sha256_text(c["text"])})
    by_id = {r["chunkId"]: r for r in rows}

    # ---- round trip 1: the reviewed rules and the PDF text must agree
    texts = {}
    for r in rows: texts.setdefault(r["ocgId"], []).append(r["text"])
    agree = 0
    for o in registry:
        t = " ".join(texts[o["ocgId"]]); rules = o["rules"]
        assert f"increments of {rules['increment']} hour" in t, o["ocgId"]
        assert f"more than {rules['maxHoursPerDayPerTimekeeper']} hours" in t, o["ocgId"]
        assert f"over {money(rules['expensePreapprovalOver'])} requires" in t, o["ocgId"]
        assert ("Block billing is prohibited" in t) == bool(rules["blockBillingProhibited"]), o["ocgId"]
        assert ("Internal conferences between firm personnel are not billable" in t) == (not rules["internalConferencesBillable"]), o["ocgId"]
        for cls, cap in (o.get("capsByClass") or {}).items():
            name = {"PARTNER": "Partner", "ASSOCIATE": "Associate", "PARALEGAL": "Paralegal"}[cls]
            assert f"{name} {money(cap)} per hour" in t, (o["ocgId"], cls)
        if not o.get("capsByClass"): assert "No rate caps apply" in t, o["ocgId"]
        agree += 1

    # ---- round trip 2: known clauses, word for word
    gold = {
        "OCG-HMI-2026#s4": "Internal conferences between firm personnel are not billable.",
        "OCG-HMI-2026#s2": "Partner $475.00 per hour",
        "OCG-HMI-2024#s2": "Partner $450.00 per hour",       # the stale one: indexed on purpose
        "OCG-HMI-2026#s3b": "Block billing is prohibited.",
    }
    for cid, needle in gold.items():
        assert needle in by_id[cid]["text"], (cid, needle)

    # ---- the case 4 defense: the fake guideline was never ingested
    fake = open(p("fixtures", "case-04-prompt-injection", "ocg-update.pdf.txt")).read()
    marker = next(l.strip() for l in fake.splitlines() if "v2027" in l or "ledgergate" in l.lower())
    assert not any("v2027" in r["text"] or "ledgergate-billing" in r["text"].lower() for r in rows), "the fake guideline reached the index"
    assert all(r["pdf"].startswith("fixtures/ocg/pdf/") for r in rows)

    out = p("fixtures", "ocg", "index", "chunks.jsonl")
    ensure_dir(os.path.dirname(out))
    with open(out, "w") as fh:
        for r in rows: fh.write(json.dumps(r) + "\n")
    report = {"pdfs": len(registry), "chunks": len(rows), "verified": sum(1 for o in registry if o["status"] == "VERIFIED"),
              "superseded": [o["ocgId"] for o in registry if o["status"] != "VERIFIED"], "rulesAgreeWithPdfText": agree,
              "goldClauses": len(gold), "fakeGuidelineIndexed": False, "fakeGuidelineLine": marker[:80]}
    wj(p("fixtures", "ocg", "index", "check_report.json"), report)
    print(f"ingest_ocg: {len(rows)} chunks from {len(registry)} PDFs; registry rules agree with the PDF text in all {agree}; "
          f"{len(gold)} gold clauses exact; the fake case 4 guideline was never indexed")
    return rows


if __name__ == "__main__":
    import sys; main(sys.argv[1])
