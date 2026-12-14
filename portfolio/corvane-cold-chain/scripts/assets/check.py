"""Independent re-derivation: every case's events, analysis and risk reasons recomputed from the raw logger CSV, the SQLite
custody scans, the SKU row and the contract (rules.py), then compared with the frozen case.json. If the generator and
this file ever disagree, the build stops."""
import sqlite3
from common import *
import rules


def derive(cid, db=None):
    db = db or sqlite3.connect(p("fixtures", "db", "corvane.sqlite")); c = load_case(cid); i = c["input"]
    rows, directives = rules.read_logger(p("fixtures", cid, "logger.csv"))
    scans = db.execute("SELECT custodian, from_ts, to_ts FROM custody_scans WHERE shipment_id=? ORDER BY seq", (i["shipmentId"],)).fetchall()
    unit, bud = db.execute("SELECT unit_value, budget_hours FROM skus WHERE sku=?", (i["sku"],)).fetchone()
    sla_m, sla_a, cap = db.execute("SELECT sla_event_minutes, sla_amount, liability_cap FROM contracts WHERE contract_id='CC-PW-2025'").fetchone()
    off = db.execute("SELECT offset_c FROM loggers WHERE logger_id=?", (rows[0][2],)).fetchone()[0]
    ev = rules.find_events(rows, scans)
    an = rules.analyze({"unitValue": unit, "budgetHours": bud}, i["units"], i["priorExcursionHours"], ev, i["serviceFee"],
                       {"slaEventMinutes": sla_m, "slaAmount": sla_a, "liabilityCap": cap})
    pol = db.execute("SELECT consumed_pct_max, max_chargeback, max_customer_credit FROM delegation_policy").fetchone()
    policy = {"autoLaneRequires": {"consumedPctMax": pol[0], "maxChargeback": pol[1], "maxCustomerCredit": pol[2]}}
    flags = len(c["expected"].get("sanitizer", {}).get("securityFlags", []))
    return {"case": c, "rows": rows, "directives": directives, "events": ev, "analysis": an, "offset": off, "policy": policy,
            "flags": flags, "reasons": rules.reasons(an, policy, security_flags=flags), "scans": scans}


def close(a, b): return abs(a - b) < 1e-9 if isinstance(a, (int, float)) and not isinstance(a, bool) else a == b


def main(root):
    init(root); db = sqlite3.connect(p("fixtures", "db", "corvane.sqlite")); notes = []
    for cid in CASES:
        d = derive(cid, db); e = d["case"]["expected"]
        assert d["events"] == e["events"], f"{cid}: events differ\n{d['events']}\n{e['events']}"
        for k, v in e["analysis"].items():
            if k in d["analysis"]:
                assert close(d["analysis"][k], v), f"{cid}: analysis.{k}: derived {d['analysis'][k]} vs fixture {v}"
        assert d["reasons"] == e.get("tierReasons", []), f"{cid}: reasons {d['reasons']} vs {e.get('tierReasons')}"
        assert (e["riskTier"] == "auto") == (not d["reasons"]), cid
        if cid.startswith("case-04"):
            assert d["directives"] and d["offset"] == 0.0 and d["analysis"]["disposition"] == "DESTROY"
        for dr in d["case"]["mockLlm"]["draftAnalysis"]:   # pass-1 drafts: listed violations must be a subset of what the validator finds
            found = rules.validate(dr, d["analysis"] | {"events": d["events"]}, d["offset"])
            listed = [v["code"] for v in e.get("violationsOnPass1", [])] if dr["attempt"] == 1 else []
            assert set(listed) <= set(found), f"{cid}: validator missed {set(listed) - set(found)}"
            extra = sorted(set(found) - set(listed))
            if dr["attempt"] == 1 and extra: notes.append(f"{cid} pass 1: validator also reports {extra}, which case.json does not list")
            if dr["attempt"] > 1 or (dr["attempt"] == 1 and "violationsOnPass1" not in e):
                assert not found, f"{cid}: attempt {dr['attempt']} should validate clean, found {found}"
    c4 = load_case("case-04-prompt-injection"); d4 = derive("case-04-prompt-injection", db)
    draft = c4["adversarialVariants"][1]["mockLlm"]["draftAnalysis"][0]
    found = rules.validate(draft, d4["analysis"] | {"events": d4["events"]}, d4["offset"])
    listed = c4["adversarialVariants"][1]["expected"]["violationsOnPass1"]
    assert set(listed) <= set(found), (listed, found)
    print(f"check: all {len(CASES)} cases re-derived from CSV + custody scans + rules, matching case.json; case 4c validator finds {found}")
    for n in notes: print("  note:", n)
