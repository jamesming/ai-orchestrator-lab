"""Reference ingest: Brackwater's own two PDFs -> text -> section chunks -> index, checked against the database.

Indexed: the rating manual RT-2026-CRAFT and the binding authority grant AG-2026-BRK. Nothing else. Broker-submitted PDFs
(step 4's input, and case 4's attack) are never read here: only fixtures/reference/ is.

This corpus is tiny (two documents, one version each). So the value of retrieval here is PROVENANCE (this section, this page,
this PDF), not ranking, and the "current version" filter has nothing to exclude today. Nothing in this file invents a
superseded manual to make the filter look busy.

Checks (the SPEC's warning "never let retrieved text replace a table value", turned into a test):
  every rate, factor, tax rate, schedule modifier, constant and grant limit in the PDFs equals the database table it came from.
Output: fixtures/reference/index/chunks.jsonl and check_report.json
"""
import hashlib, json, os, re, sqlite3
from pypdf import PdfReader
from common import *

HEAD = re.compile(r"^FICTITIOUS DEMO DOCUMENT .* \| page \d+$")
SECTION = re.compile(r"^(\d{1,2}|[A-Z])\. (\S.*)$")
sha = lambda t: hashlib.sha256(t.encode()).hexdigest()
norm = lambda t: re.sub(r"\s+", " ", t).strip()
usd = lambda x: f"${x:,.2f}"


def chunk(path, doc_id):
    cur, out = {"sec": "0", "head": "Title", "page": 1, "lines": []}, []
    for pno, page in enumerate(PdfReader(path).pages, 1):
        for line in (l.strip() for l in page.extract_text().splitlines()):
            if not line or HEAD.match(line): continue
            m = SECTION.match(line)
            if m and not (line.startswith("A.") and cur["sec"] != "0" and False):
                out.append(cur); cur = {"sec": m.group(1), "head": m.group(2), "page": pno, "lines": [line]}
            else:
                cur["lines"].append(line)
    out.append(cur)
    return [{"chunkId": f"{doc_id}#s{c['sec']}", "clause": c["sec"], "heading": c["head"], "page": c["page"], "text": norm(" ".join(c["lines"]))} for c in out if c["lines"]]


def main(root):
    init(root)
    db = sqlite3.connect(p("fixtures", "db", "brackwater.sqlite"))
    docs = [("RT-2026-CRAFT", "manual", "fixtures/reference/rating-manual-RT-2026-CRAFT.pdf"), ("AG-2026-BRK", "grant", "fixtures/reference/authority-grant-AG-2026-BRK.pdf")]
    rows = []
    for doc_id, kind, pdf in docs:
        assert pdf.startswith("fixtures/reference/")
        for c in chunk(p(pdf), doc_id):
            rows.append({**c, "docId": doc_id, "docType": kind, "pdf": pdf, "sha256": sha(c["text"])})
    text = {d: " ".join(r["text"] for r in rows if r["docId"] == d) for d, _, _ in docs}
    man, grant = text["RT-2026-CRAFT"], text["AG-2026-BRK"]

    # the documents the database says are active
    assert dict(db.execute("SELECT name, value FROM rating_constants"))["table_id"] == "RT-2026-CRAFT"
    assert [g for (g,) in db.execute("SELECT grant_id FROM authority_grants")] == ["AG-2026-BRK"]

    # database <-> PDF agreement
    n = 0
    for cls, rate in db.execute("SELECT * FROM property_rates"): assert f"{cls} {float(rate):.2f}" in man, cls; n += 1
    for cls, rate in db.execute("SELECT * FROM gl_rates"): assert f"{cls} {float(rate):.2f}" in man, cls; n += 1
    for k, f in db.execute("SELECT * FROM construction_factors"): assert f"{k} {float(f):.2f}" in man, k; n += 1
    for st, tf, tax in db.execute("SELECT * FROM states"): assert f"{st} {float(tf):.2f} {round(float(tax) * 100)}%" in man, st; n += 1
    for item, mod, _ in db.execute("SELECT * FROM schedule_items"): assert f"{item} {'+' if float(mod) > 0 else '-'}{abs(round(float(mod) * 100))}%" in man, item; n += 1
    c = dict(db.execute("SELECT name, value FROM rating_constants"))
    for needle in (f"Liquor (all classes) {float(c['liquor_rate_per_1000']):.2f}", f"Minimum premium {usd(int(c['minimum_premium_cents']) / 100)}",
                   f"Policy fee {usd(int(c['policy_fee_cents']) / 100)}", f"Commission {round(float(c['mga_commission']) * 100)}%",
                   f"capped at -{round(abs(float(c['schedule_min'])) * 100)}% to +{round(float(c['schedule_max']) * 100)}%"):
        assert needle in man, needle; n += 1
    rules = json.loads(db.execute("SELECT rules_json FROM authority_grants").fetchone()[0])
    auto, senior = rules["autoBindRequires"], rules["seniorUwMayBindUpTo"]
    for needle in (f"Premium at most {usd(auto['maxPremium'])}", f"TIV per location at most {usd(auto['maxTivPerLocation'])}",
                   f"Any single loss, 5 years at most {usd(auto['maxSingleLoss5yr'])}", f"Total incurred, 5 years at most {usd(auto['maxTotalIncurred5yr'])}",
                   f"within {auto['inspectionWithinMonths']} months", f"at most {round(auto['maxAbsScheduleMod'] * 100)}% either way",
                   f"up to {usd(senior['maxPremium'])} premium and {usd(senior['maxTivPerLocation'])} TIV per location", "States " + ", ".join(auto["statesLicensed"])):
        assert needle in grant, needle; n += 1
    by_id = {r["chunkId"]: r for r in rows}
    for k in ("RT-2026-CRAFT#s5", "AG-2026-BRK#sA", "AG-2026-BRK#sB"): assert k in by_id, k
    # each table stays whole inside one chunk, so a rate is never separated from its class
    for sec, names in (("1", [r[0] for r in db.execute("SELECT * FROM property_rates")]), ("2", [r[0] for r in db.execute("SELECT * FROM construction_factors")]),
                       ("3", [r[0] for r in db.execute("SELECT * FROM gl_rates")]), ("4", [r[0] for r in db.execute("SELECT * FROM states")]),
                       ("5", [r[0] for r in db.execute("SELECT * FROM schedule_items")])):
        assert all(nm in by_id[f"RT-2026-CRAFT#s{sec}"]["text"] for nm in names), f"section {sec} lost a table row"
    assert all(r["pdf"].startswith("fixtures/reference/") for r in rows)

    out = p("fixtures", "reference", "index", "chunks.jsonl"); ensure_dir(os.path.dirname(out))
    with open(out, "w") as fh:
        for r in rows: fh.write(json.dumps(r) + "\n")
    with open(p("fixtures", "reference", "index", "check_report.json"), "w") as fh:
        json.dump({"documents": 2, "chunks": len(rows), "tableValuesChecked": n, "versionsExcluded": 0,
                   "note": "one version of each document, so the version filter excludes nothing today",
                   "brokerPdfsIndexed": False}, fh, indent=2)
    print(f"ingest_reference: {len(rows)} chunks from 2 PDFs; {n} table values and grant limits agree with the database; broker PDFs never indexed")


if __name__ == "__main__":
    import sys; main(sys.argv[1])
