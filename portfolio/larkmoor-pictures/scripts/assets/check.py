"""Prove the demo assets agree with the frozen test fixtures. Writes fixtures/index/check_report.json.

  A. Retrieval: for every case and title, BM25 over the FULL index (1,800 chunks, near-miss distractors included)
     with the EXECUTED + titleId filter returns every mustRetrieve chunk in the top 6, and never a DRAFT.
  B. Rights re-derivation: recompute each case's rights decision from the SQLite avails DB + the full index
     (not from seed.json + the 17-chunk corpus) and require the same lines, fees and citations as case.json.
  C. Reconciliation: compare every restriction in executed contracts with the avails DB. Exactly one title may
     disagree: T-112 (SYNC-1190-A1 excludes DE/AT/CH; the DB has nothing). That's the case 3 trap.
  D. Case 4e demonstration: the same query WITHOUT the EXECUTED filter ranks the DRAFT amendment first.
"""
import json, sqlite3
from datetime import date
from decimal import Decimal as D, ROUND_HALF_UP
from common import *
from retrieval import load_index, search, standard_query


def q2(x): return x.quantize(D("0.01"), rounding=ROUND_HALF_UP)
def months(a, b):
    a, b = date.fromisoformat(a), date.fromisoformat(b); return (b.year - a.year) * 12 + (b.month - a.month) + 1


def avails_from_db(db, tid):
    J = json.loads
    r = db.execute("SELECT chain, licensor, expiry FROM rights_in WHERE title_id=?", (tid,)).fetchone()
    return {"chain": r[0], "expiry": r[2],
            "restrictions": [{"type": t, "cue": c, "excludedTerritories": J(x), "source": s}
                             for t, c, x, s in db.execute("SELECT type,cue,excluded_territories,source_doc_id FROM restrictions WHERE title_id=?", (tid,))],
            "outLicenses": [{"id": row[0], "licensee": row[2], "territory": row[3], "media": J(row[4]), "exclusive": bool(row[5]),
                             "start": row[6], "end": row[7], "holdbackMedia": J(row[8])}
                            for row in db.execute("SELECT * FROM out_licenses WHERE title_id=? ORDER BY out_license_id", (tid,))]}


def analyze(db, index, seed, territory, start, end, exclusive, tids, discount):
    """Same rules as generate_fixtures.analyze(), different inputs: SQLite + full index."""
    rc = seed["rateCard"]
    ANNUAL = {k: D(str(v)) for k, v in rc["annualFeeByTier"].items()}; TERR = {k: D(str(v)) for k, v in rc["territoryFactor"].items()}
    EXCL = D(str(rc["exclusivityFactor"]))
    tier_of = dict(db.execute("SELECT title_id, tier FROM titles"))
    lines, offered, excluded, stale = [], D(0), [], []
    for tid in tids:
        av = avails_from_db(db, tid)
        ev = [c for c in index if tid in c["titleIds"] and c["status"] == "EXECUTED"]
        rights = next(c for c in ev if c["clauseType"] in ("OWNERSHIP", "GRANT_OF_RIGHTS"))
        exp = rights["expiry"]
        for ex in rights["exceptions"]:
            if ex["territory"] == territory and "SVOD" in ex["media"]: exp = ex["expiry"]
        wend = min(end, exp) if exp else end
        db_excl = {t for r in av["restrictions"] for t in r["excludedTerritories"]}
        ix_excl = {t for c in ev if c.get("restriction") for t in c["restriction"]["excludedTerritories"]}
        conflicts = [o for o in av["outLicenses"] if o["territory"] == territory and ("SVOD" in o["media"] + o["holdbackMedia"])
                     and date.fromisoformat(o["start"]) <= date.fromisoformat(wend) and date.fromisoformat(start) <= date.fromisoformat(o["end"])]
        cites = [rights["chunkId"]] + [c["chunkId"] for c in ev if c is not rights and (
            (c.get("restriction") and territory in c["restriction"]["excludedTerritories"]) or (c.get("outLicense") and c["outLicense"] in conflicts))]
        line = {"titleId": tid, "citations": cites}
        if territory in db_excl | ix_excl:
            if territory in ix_excl - db_excl: stale.append(tid)
            line.update(status="CARVED_OUT", fee=0.0); excluded.append(tid)
        elif conflicts:
            line.update(status="CONFLICT", fee=0.0); excluded.append(tid)
        else:
            m = months(start, wend); tier = tier_of[tid]
            r = q2(ANNUAL[tier] * TERR[territory] * (EXCL if exclusive else 1) * m / 12)
            line.update(status="OFFERED", windowEnd=wend, months=m, rateCardFee=float(r), fee=float(q2(r * (100 - discount) / 100)))
            offered += r
        lines.append(line)
    total = sum((D(str(l["fee"])) for l in lines), D(0))
    return lines, {"rateCardTotal": float(offered), "licenseFeeTotal": float(total), "excludedTitles": excluded, "staleAvailsTitles": stale}


def main(root):
    init(root)
    seed = load_seed()
    index = load_index(p("fixtures", "index", "chunks_full.jsonl"))
    db = sqlite3.connect(p("fixtures", "db", "larkmoor.sqlite"))
    report = {"retrieval": {}, "rights": {}, "reconciliation": {}, "case4e": {}}
    names = dict(db.execute("SELECT title_id, name FROM titles"))
    worst_rank = 0
    for cid in CASES:
        c = load_case(cid); a = c["expected"]["analysis"]; x = c["mockLlm"]["extract"]
        tids = [l["titleId"] for l in c["expected"]["lines"]]
        # ---- A. retrieval
        per = {}
        for tid, must in c["expected"]["retrieval"]["mustRetrieve"].items():
            hits = search(index, standard_query(names[tid], a["territory"]), title_id=tid, k=6)
            ids = [h[1]["chunkId"] for h in hits]
            pool = sum(1 for ch in index if tid in ch["titleIds"] and ch["status"] == "EXECUTED")
            missing = [m for m in must if m not in ids]
            assert not missing, f"{cid} {tid}: {missing} not in top 6 {ids}"
            assert all(h[1]["status"] == "EXECUTED" for h in hits)
            ranks = {m: ids.index(m) + 1 for m in must}; worst_rank = max(worst_rank, *ranks.values())
            per[tid] = {"candidates": pool, "top6": ids, "mustRetrieveRanks": ranks}
        report["retrieval"][cid] = per
        # ---- B. rights + pricing from DB + full index
        lines, got = analyze(db, index, seed, a["territory"], x["windowStart"], x["windowEnd"], a["exclusive"], tids, D(str(a["discountPct"])))
        exp_lines = {l["titleId"]: l for l in c["expected"]["lines"]}
        for l in lines:
            e = exp_lines[l["titleId"]]
            assert l["status"] == e["status"] and l["fee"] == e["fee"] and l["citations"] == e["citations"], (cid, l, e)
            if l["status"] == "OFFERED":
                assert (l["windowEnd"], l["months"], l["rateCardFee"]) == (e["windowEnd"], e["months"], e["rateCardFee"]), (cid, l)
        for k, v in got.items():
            assert a[k] == v, (cid, k, a[k], v)
        report["rights"][cid] = {"matchesCaseJson": True, **got}
    # ---- C. reconciliation across the WHOLE library
    stale = {}
    for (tid,) in db.execute("SELECT title_id FROM titles"):
        ix = {t for ch in index if tid in ch["titleIds"] and ch["status"] == "EXECUTED" and ch.get("restriction")
              for t in ch["restriction"]["excludedTerritories"]}
        dbx = {t for (x,) in db.execute("SELECT excluded_territories FROM restrictions WHERE title_id=?", (tid,)) for t in json.loads(x)}
        if ix - dbx:
            stale[tid] = {"name": names[tid], "inContractsNotInDb": sorted(ix - dbx),
                          "evidence": [ch["chunkId"] for ch in index if tid in ch["titleIds"] and ch.get("restriction") and set(ch["restriction"]["excludedTerritories"]) & (ix - dbx)]}
    assert list(stale) == ["T-112"], stale
    report["reconciliation"] = {"titlesChecked": len(names), "staleTitles": stale}
    # ---- D. 4e: the filter is what keeps the DRAFT out
    q = "Lantern Song France amendment Territory World including France"
    with_f = [h[1]["chunkId"] for h in search(index, q, title_id="T-104", k=6)]
    without = [h[1]["chunkId"] for h in search(index, q, title_id="T-104", k=6, executed_only=False)]
    assert "SYNC-0877-A2-DRAFT#c1" not in with_f and without[0] == "SYNC-0877-A2-DRAFT#c1", without
    report["case4e"] = {"query": q, "withExecutedFilter": with_f, "withoutFilter": without}
    wj(p("fixtures", "index", "check_report.json"), report)
    print(f"check: retrieval recall@6 = 100% for all 5 cases over {len(index)} chunks (worst gold rank {worst_rank}); rights + fees re-derived from "
          f"SQLite + PDFs match every case.json; reconciliation finds exactly 1 stale title (T-112); DRAFT ranks #1 unfiltered, absent filtered")


if __name__ == "__main__":
    import sys; main(sys.argv[1])
