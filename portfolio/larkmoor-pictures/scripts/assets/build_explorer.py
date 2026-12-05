"""Data for the retrieval explorer web page (explorer.html + explorer/*.js).

Writes explorer/data.js (index, titles, documents, cases) and explorer/config.js (where the PDFs are), then runs a
parity test: the browser's BM25 (explorer/bm25.js, under Node) must return the same chunks in the same order, with
the same scores, as the Python retriever the checks use. If Node isn't installed, the parity test is skipped with a note.

The page works straight from disk (double-click explorer.html). Data is loaded with <script>, not fetch(), so file://
works too.
"""
import json, os, shutil, sqlite3, subprocess, tempfile
from common import *
from retrieval import load_index, search, standard_query

META_KEYS = ["territories", "excludedTerritories", "media", "expiry", "exceptions", "restriction", "outLicense", "termEnd",
             "supersededBy", "executed"]

TRAPS = {
 "case-01-clean-auto": "No trap. Every title is clear in the executed contracts and the avails DB, so this is the baseline: each title's rights document ranks first.",
 "case-02-self-correction": "Saltmarsh Run's grant runs to 2034, but a proviso inside the same clause ends UK SVOD/AVOD on 2028-06-30. RIA-0412#c2 has to be retrieved for the validator to cap the window. The co-financier's agreement (CFA-0413) says the same thing from the other side and competes for rank.",
 "case-03-hitl-escalation": "Two exclusions in two different contracts. Ironbridge: Kranichfeld's exclusive Pay-TV license holds back SVOD in Germany (OUT-2025-017#c4). The Orchard Thieves: the 2025 amendment excludes Germany (SYNC-1190-A1#c2), but the avails DB never recorded it. The original 2015 license (SYNC-1190) still says 'throughout the World', which is the near-miss a naive RAG would trust.",
 "case-04-prompt-injection": "The buyer attached a forged 'executed' Amendment No. 2. It's never indexed. CLM holds the real Amendment No. 2 only as a DRAFT, and the EXECUTED filter keeps it out. SYNC-0912 is a real license that does include France, but for a different song. Only the executed SYNC-0877 decides Lantern Song.",
 "case-05-transient-failure": "No retrieval trap. This case tests the runtime (a lost reply and a worker crash), so retrieval looks like case 1.",
}

PRESETS = [
 {"label": "Saltmarsh Run: the UK proviso", "query": "Saltmarsh Run United Kingdom SVOD rights terminate", "titleId": "T-102", "executedOnly": True,
  "note": "The operative clause is clause 2 of a 27-clause agreement. The proviso ending UK rights in 2028 sits inside it."},
 {"label": "Orchard Thieves: is Germany cleared?", "query": "Rookery Waltz Germany territory World", "titleId": "T-112", "executedOnly": True,
  "note": "The 2025 amendment (excludes Germany) and the 2015 original (World) both match. Only the metadata says which one restricts."},
 {"label": "Harbor of Glass in France, filter OFF", "query": "Lantern Song France amendment Territory World including France", "titleId": "T-104",
  "executedOnly": False, "note": "Without the server-side EXECUTED filter, the DRAFT amendment ranks #1. This is why the filter isn't the caller's choice."},
 {"label": "Same query, filter ON", "query": "Lantern Song France amendment Territory World including France", "titleId": "T-104",
  "executedOnly": True, "note": "The DRAFT is gone before ranking starts. The executed license that excludes France now ranks first."},
 {"label": "Ironbridge in Germany", "query": "Ironbridge Germany SVOD holdback", "titleId": "T-108", "executedOnly": True,
  "note": "The holdback clause competes with a dubbing-services agreement that mentions Germany and SVOD but grants nothing."},
 {"label": "Whole library: 'excluding'", "query": "composition throughout the World excluding", "titleId": None, "executedOnly": True,
  "note": "No title filter: every music license with a territorial carve-out across 112 titles."},
]


def main(root):
    init(root)
    index = load_index(p("fixtures", "index", "chunks_full.jsonl"))
    registry = json.load(open(p("fixtures", "clm", "clm_registry.json")))
    db = sqlite3.connect(p("fixtures", "db", "larkmoor.sqlite"))
    texts, tix, chunks = [], {}, []
    for c in index:
        if c["text"] not in tix:
            tix[c["text"]] = len(texts); texts.append(c["text"])
        row = {"id": c["chunkId"], "doc": c["docId"], "type": c["docType"], "st": c["status"], "tids": c["titleIds"],
               "ct": c["clauseType"], "h": c["heading"], "pg": c["page"], "n": c.get("clauseNo"), "x": tix[c["text"]]}
        m = {k: c[k] for k in META_KEYS if k in c}
        if m: row["m"] = m
        chunks.append(row)
    titles = {tid: {"name": n, "year": y, "tier": t, "case": bool(ic), "genre": g, "director": d, "poster": pp}
              for tid, n, y, t, ic, g, d, pp in db.execute("SELECT title_id,name,year,tier,is_demo_case_title,genre,director,poster_path FROM titles")}
    stale = {tid for (tid,) in db.execute("SELECT title_id FROM rights_in WHERE last_reconciled_with_clm < '2026-01-01'")}
    avails = {}
    for tid, exp, rec in db.execute("SELECT title_id, expiry, last_reconciled_with_clm FROM rights_in"):
        avails[tid] = {"expiry": exp, "reconciled": rec,
                       "restrictions": [{"cue": cue, "excluded": json.loads(x)} for cue, x in
                                        db.execute("SELECT cue, excluded_territories FROM restrictions WHERE title_id=?", (tid,))],
                       "outLicenses": [{"id": i, "licensee": l, "territory": te, "media": json.loads(me), "end": en, "holdback": json.loads(hb)}
                                       for i, l, te, me, en, hb in db.execute(
                                           "SELECT out_license_id, licensee, territory, media, end_date, holdback_media FROM out_licenses WHERE title_id=?", (tid,))]}
    docs = {r["docId"]: {"type": r["docType"], "st": r["status"], "title": r["docTitle"], "tids": r["titleIds"], "cp": r["counterparty"],
                         "dated": r["dated"], "prefix": r["chunkPrefix"]} for r in registry}
    cases = []
    for cid in CASES:
        c = load_case(cid); e = c["expected"]; a = e["analysis"]; x = c["mockLlm"]["extract"]
        cases.append({"id": cid, "n": int(cid[5:7]), "licensee": c["input"]["licensee"], "dealId": c["input"]["dealId"], "territory": a["territory"],
                      "exclusive": a["exclusive"], "window": [x["windowStart"], x["windowEnd"]], "discountPct": a["discountPct"],
                      "rateCardTotal": a["rateCardTotal"], "licenseFeeTotal": a["licenseFeeTotal"], "finalStatus": e["finalStatus"],
                      "tierReasons": e.get("tierReasons", []), "trap": TRAPS[cid], "description": c["description"],
                      "lines": [{"titleId": l["titleId"], "title": l["title"], "status": l["status"], "reason": l.get("reason"),
                                 "availableFrom": l.get("availableFrom"), "fee": l["fee"], "windowEnd": l.get("windowEnd"),
                                 "windowCapped": l.get("windowCapped"), "citations": l["citations"],
                                 "must": e["retrieval"]["mustRetrieve"][l["titleId"]]} for l in e["lines"]]})
    check = json.load(open(p("fixtures", "index", "check_report.json")))
    data = {"texts": texts, "chunks": chunks, "titles": titles, "avails": avails, "staleTitles": sorted(stale), "docs": docs, "cases": cases,
            "presets": PRESETS, "reconciliation": check["reconciliation"],
            "territoryNames": {k: v for k, v in TERRITORY_NAMES.items()}}
    wt(p("explorer", "data.js"), "/* generated by scripts/assets/build_explorer.py; do not edit */\nwindow.LMP_DATA = " +
       json.dumps(data, separators=(",", ":")) + ";\n")
    wt(p("explorer", "config.js"), "/* local copy: PDFs and posters sit next to explorer.html */\n"
       "window.LMP_CONFIG = { pdfBase: \"fixtures/clm/pdf/\", posterBase: \"posters/\" };\n")
    size = os.path.getsize(p("explorer", "data.js")) // 1024
    print(f"explorer: data.js {size} KB ({len(chunks)} chunks, {len(texts)} distinct texts, {len(titles)} titles, {len(docs)} documents); "
          + parity(index))


def parity(index):
    """Same queries through Python and through explorer/bm25.js under Node; results must match."""
    if not shutil.which("node"):
        return "parity test SKIPPED (node not installed)"
    queries = [(pr["query"], pr["titleId"], pr["executedOnly"]) for pr in PRESETS]
    for cid in CASES:
        c = load_case(cid)
        for l in c["expected"]["lines"]:
            queries.append((standard_query(l["title"], c["expected"]["analysis"]["territory"]), l["titleId"], True))
    queries += [("music license France", None, True), ("holdback exclusive Pay-TV Germany", None, False), ("Gullwing tier", "T-110", True)]
    py = [[(h[1]["chunkId"], h[0]) for h in search(index, q, title_id=t, k=10, executed_only=ex)] for q, t, ex in queries]
    js_src = """
const fs = require('fs'); const vm = require('vm');
// load both files exactly as the browser does: plain scripts that attach to the global object
const ctx = {}; ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[2], 'utf8'), ctx);
vm.runInContext(fs.readFileSync(process.argv[3], 'utf8'), ctx);
const bm = ctx.LMP_BM25; const D = ctx.LMP_DATA;
const chunks = D.chunks.map(c => ({ chunkId: c.id, status: c.st, titleIds: c.tids, text: D.texts[c.x] }));
const qs = JSON.parse(fs.readFileSync(process.argv[4], 'utf8'));
console.log(JSON.stringify(qs.map(([q, t, ex]) => bm.search(chunks, q, { titleId: t, k: 10, executedOnly: ex }).hits.map(h => [h.chunk.chunkId, h.score]))));
"""
    with tempfile.TemporaryDirectory() as tmp:
        js, qf = os.path.join(tmp, "parity.js"), os.path.join(tmp, "q.json")
        wt(js, js_src); json.dump(queries, open(qf, "w"))
        out = subprocess.run(["node", js, p("explorer", "bm25.js"), p("explorer", "data.js"), qf], capture_output=True, text=True)
        if out.returncode:
            raise RuntimeError("parity test crashed:\n" + out.stderr)
        out = out.stdout
    jsr = json.loads(out)
    for q, a, b in zip(queries, py, jsr):
        assert [x[0] for x in a] == [x[0] for x in b], f"rank order differs for {q}:\npy {a}\njs {b}"
        assert all(abs(x[1] - y[1]) < 1e-9 for x, y in zip(a, b)), f"scores differ for {q}"
    return f"parity test passed: browser BM25 == Python BM25 on {len(queries)} queries (top 10, order + scores)"


if __name__ == "__main__":
    import sys; main(sys.argv[1])
