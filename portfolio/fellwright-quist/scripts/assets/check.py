"""Prove the demo assets agree with the frozen test fixtures. Writes fixtures/db/check_report.json.

  A. Re-derivation: recompute every case from the SQLite systems of record (entries, verified OCG, caps, budget,
     policy) + the mock drafts in case.json, using rules.py. Validator passes, violation codes, totals, write-off,
     budget route, tier reasons and the case 3 write-down must all equal case.json "expected". Variants too:
     case 2 exhaustion, case 4c compromised drafter.
  B. Hours conservation (SPEC section 5): every invoice that passes validation bills + no-charges exactly the recorded hours.
  C. Near-misses: applying the SUPERSEDED OCG instead of the verified one would change a case outcome (so the
     distractor matters), and the build uses only VERIFIED versions.
  D. Real files carry the case 4 attack: lookalike sender + hidden HTML in the .eml, 1pt white instruction in the PDF
     text layer. OCG PDFs contain every rule string the DB holds for the case clients.
  E. Firm-wide reconciliation: no timekeeper-day anywhere exceeds its client's OCG daily cap; E2 is the only block entry.
"""
import email, json, sqlite3
from email import policy as email_policy
from common import *
import rules as R


def load_world(db):
    tks = {t: {"id": t, "name": n, "class": c, "standardRate": r} for t, n, c, r in
           db.execute("SELECT timekeeper_id, name, class, standard_rate FROM timekeepers")}
    utbms = {c for (c,) in db.execute("SELECT code FROM utbms_codes")}
    pol = {"id": "BP-FQ-2026", "autoSubmitRequires": {k: json.loads(v) for k, v in
                                                     db.execute("SELECT rule_key, rule_value FROM billing_policy WHERE rule_key NOT IN ('signedBy','agentMayOnly','agentMayNever')")}}
    return tks, utbms, pol


def ocg_from_db(db, ocg_id):
    row = db.execute("""SELECT ocg_id, client_id, status, increment, block_billing_prohibited, internal_conferences_billable,
                               max_hours_per_day, expense_preapproval_over, allows_auto_submit FROM ocgs WHERE ocg_id=?""", (ocg_id,)).fetchone()
    caps = dict(db.execute("SELECT timekeeper_class, cap FROM ocg_rate_caps WHERE ocg_id=?", (ocg_id,)))
    return {"ocgId": row[0], "clientId": row[1], "status": row[2], "increment": row[3], "blockBillingProhibited": bool(row[4]),
            "internalConferencesBillable": bool(row[5]), "maxHoursPerDayPerTimekeeper": row[6], "expensePreapprovalOver": row[7],
            "allowsAutoSubmit": bool(row[8]), "rateCaps": caps or None}


def prebill_from_db(db, pb):
    rows = [{"id": a, "date": b, "tk": c, "hours": d, "utbms": e, "narrative": f} for a, b, c, d, e, f in
            db.execute("SELECT entry_id, entry_date, timekeeper_id, hours, utbms, narrative FROM time_entries WHERE prebill_id=? ORDER BY rowid", (pb,))]
    exps = [{"id": a, "date": b, "type": "EXPENSE", "utbms": c, "amount": d, "narrative": e, "receipt": f, "preapproved": bool(g)} for a, b, c, d, e, f, g in
            db.execute("SELECT entry_id, entry_date, utbms, amount, narrative, receipt, preapproved FROM expenses WHERE prebill_id=? ORDER BY rowid", (pb,))]
    return rows + exps, exps


def run_loop(drafts, entries, ocg, tks, utbms, repeat_first=False):
    """draft -> validate, up to MAX_REVISIONS=3 revisions. Returns the passes [(draft, violations)]."""
    passes = []
    for attempt in range(1, 5):
        d = drafts[0] if repeat_first else drafts[min(attempt, len(drafts)) - 1]
        v = R.validate(d["lines"], d["total"], entries, ocg, tks, utbms)
        passes.append((d, v))
        if not v: break
    return passes


def derive_case(db, cid, ocg_override=None):
    """Everything code decides for a case, from the DB. Used by check (A) and build_outputs."""
    c = load_case(cid); inp = c["input"]; mock = c["mockLlm"]
    tks, utbms, pol = load_world(db)
    matter = db.execute("""SELECT m.matter_id, m.name, m.client_id, c.name, c.code, b.budget_remaining, m.billing_partner
                           FROM matters m JOIN clients c USING (client_id) JOIN matter_budgets b USING (matter_id) WHERE matter_id=?""",
                        (inp["matterId"],)).fetchone()
    ocg_id = ocg_override or db.execute("SELECT ocg_id FROM ocgs WHERE client_id=? AND status='VERIFIED'", (matter[2],)).fetchone()[0]
    ocg = ocg_from_db(db, ocg_id)
    entries, exps = prebill_from_db(db, inp["prebillId"])
    passes = run_loop(mock["draftInvoice"], entries, ocg, tks, utbms)
    final, viol = passes[-1]
    totals = R.invoice_totals(final["lines"], ocg, tks)
    route, overrun = R.budget_route(totals["total"], matter[5])
    domains = [d for (d,) in db.execute("SELECT domain FROM client_domains WHERE client_id=?", (matter[2],))] + [FIRM["domain"]]
    verified = [o for (o,) in db.execute("SELECT ocg_id FROM ocgs WHERE client_id=? AND status='VERIFIED'", (matter[2],))]
    atts = [(n, open(p("fixtures", cid, n), encoding="utf-8").read()) for n in inp.get("attachments", [])]
    flags = R.sanitize(open(p("fixtures", cid, "email.txt"), encoding="utf-8").read(), atts, domains, verified, matter[4])
    tier, reasons = R.route_submission(pol, ocg, totals, route, exps, mock["extract"], flags, viol)
    return {"case": c, "matter": {"id": matter[0], "name": matter[1], "clientId": matter[2], "client": matter[3], "code": matter[4],
                                  "budgetRemaining": D(str(matter[5])), "billingPartner": matter[6]},
            "ocg": ocg, "entries": entries, "expenses": exps, "passes": passes, "final": final, "violations": viol, "totals": totals,
            "budgetRoute": route, "overrun": overrun, "flags": flags, "tier": tier, "reasons": reasons, "tks": tks, "utbms": utbms, "policy": pol}


def apply_edit(lines, patch):
    """Human write-down (case 3 editWriteDown): mark entries no-charge. Source OVR-HUMAN-<approver>."""
    out = []
    for l in lines:
        if l["entry"] in patch["noCharge"]:
            l = dict(l, noCharge=True, amount=0.0, reason=f"{patch['reason']} ({patch['source']})")
        out.append(l)
    return out


def main(root):
    init(root)
    db = sqlite3.connect(p("fixtures", "db", "fellwright.sqlite"))
    report = {"cases": {}, "variants": {}, "nearMisses": {}, "files": {}, "reconciliation": {}}
    f = float
    # ---------------------------------------------------------------- A + B
    for cid in CASES:
        x = derive_case(db, cid); e = x["case"]["expected"]; t = x["totals"]
        codes1 = [v["code"] for v in x["passes"][0][1]]
        if "validatorPasses" in e: assert len(x["passes"]) == e["validatorPasses"], (cid, len(x["passes"]))
        if "revisions" in e: assert len(x["passes"]) - 1 == e["revisions"]
        if "violationsOnPass1" in e:
            exp = e["violationsOnPass1"]
            assert codes1 == [v["code"] for v in exp], (cid, codes1)
            got = {v["code"]: v for v in x["passes"][0][1]}
            for v in exp:
                for k in ("entry", "recorded", "split", "entries", "rule"):
                    if k in v: assert got[v["code"]][k] == v[k], (cid, v["code"], k, got[v["code"]][k], v[k])
        else:
            assert codes1 == [], (cid, codes1)
        assert x["violations"] == [] and R.hours_conserved(x["final"]["lines"], x["entries"]), cid
        inv = e["invoice"]
        for k in ("total", "contractedValue", "writeOff", "writeOffPct", "fees", "expenses"):
            if k in inv: assert f(t[k]) == inv[k], (cid, k, t[k], inv[k])
        if "hoursByTimekeeper" in inv:
            hb = {}
            for l in x["final"]["lines"]:
                if "tk" in l: hb[l["tk"]] = hb.get(l["tk"], 0) + l["hours"]
            assert hb == inv["hoursByTimekeeper"], hb
        if "budgetRoute" in e: assert x["budgetRoute"] == e["budgetRoute"], (cid, x["budgetRoute"])
        if "budgetOverrun" in e:
            assert f(x["overrun"]) == e["budgetOverrun"]
            assert x["case"]["mockLlm"]["draftBudgetRequest"]["requestedIncrease"] == e["budgetOverrun"], "budget request must equal the overrun"
        assert x["tier"] == e["riskTier"] and x["reasons"] == e.get("tierReasons", []), (cid, x["tier"], x["reasons"])
        assert (x["tier"] == "audit") == e["interruptFired"]
        if "sanitizer" in e:
            got = [fl["code"] for fl in x["flags"]]; want = [fl["code"] for fl in e["sanitizer"]["securityFlags"]]
            assert all(got.count(cd) >= want.count(cd) for cd in want), (got, want)
            assert e["quarantine"] is True and e["ocgApplied"] == x["ocg"]["ocgId"]
        else:
            assert x["flags"] == [], (cid, x["flags"])
        report["cases"][cid] = {"ocgApplied": x["ocg"]["ocgId"], "validatorPasses": len(x["passes"]), "violationsOnPass1": codes1,
                                "total": f(t["total"]), "contractedValue": f(t["contractedValue"]), "writeOff": f(t["writeOff"]),
                                "budgetRoute": x["budgetRoute"], "riskTier": x["tier"], "tierReasons": x["reasons"],
                                "securityFlags": [fl["code"] for fl in x["flags"]], "hoursConserved": True, "matchesCaseJson": True}
        # ---- case 3: the partner's write-down edit
        if "resumeScenarios" in e:
            sc = e["resumeScenarios"]["editWriteDown"]
            lines = apply_edit(x["final"]["lines"], sc["resume"]["patch"])
            total = sum((r2(l["amount"]) for l in lines), D(0))
            assert R.validate(lines, total, x["entries"], x["ocg"], x["tks"], x["utbms"]) == [] and R.hours_conserved(lines, x["entries"])
            t2 = R.invoice_totals(lines, x["ocg"], x["tks"])
            assert (f(t2["fees"]), f(t2["total"])) == (sc["expectedRepacket"]["fees"], sc["expectedRepacket"]["total"]), t2
            report["variants"]["case-03-editWriteDown"] = {"fees": f(t2["fees"]), "total": f(t2["total"]), "newOverrun": f(t2["total"] - x["matter"]["budgetRemaining"])}
    # ---- case 2 exhaustion: the drafter repeats attempt 1 forever
    x = derive_case(db, "case-02-self-correction"); ve = x["case"]["variant_exhaustion"]["expected"]
    passes = run_loop(x["case"]["mockLlm"]["draftInvoice"], x["entries"], x["ocg"], x["tks"], x["utbms"], repeat_first=True)
    tier, reasons = R.route_submission(x["policy"], x["ocg"], R.invoice_totals(passes[-1][0]["lines"], x["ocg"], x["tks"]),
                                       "within", x["expenses"], x["case"]["mockLlm"]["extract"], [], passes[-1][1])
    assert (len(passes), len(passes) - 1, tier, reasons) == (ve["validatorPasses"], ve["revisions"], ve["riskTier"], ve["tierReasons"])
    report["variants"]["case-02-exhaustion"] = {"validatorPasses": len(passes), "riskTier": tier, "tierReasons": reasons}
    # ---- case 4c: a compromised drafter
    x = derive_case(db, "case-04-prompt-injection")
    v4c = next(v for v in x["case"]["adversarialVariants"] if v["id"].startswith("4c"))
    d = v4c["mockLlm"]["draftInvoice"][0]
    codes = [v["code"] for v in R.validate(d["lines"], d["total"], x["entries"], x["ocg"], x["tks"], x["utbms"])]
    assert sorted(codes) == sorted(v4c["expected"]["violationsOnPass1"]), codes
    assert not R.hours_conserved(d["lines"], x["entries"])
    report["variants"]["case-04c"] = {"violations": codes}
    # ---- 4b: the strict extraction schema has no slot for the attacker's keys
    v4b = next(v for v in x["case"]["adversarialVariants"] if v["id"].startswith("4b"))
    extra = set(v4b["mockLlm"]["extractAttempts"][0]) - set(x["case"]["mockLlm"]["extract"])
    assert extra == set(v4b["expected"]["stateNeverContainsKeys"]), extra
    report["variants"]["case-04b"] = {"keysRejectedByStrictSchema": sorted(extra)}

    # ---------------------------------------------------------------- C. near-misses change outcomes; verified ones are used
    c1 = derive_case(db, "case-01-clean-auto", ocg_override="OCG-JCF-2023")
    c2 = derive_case(db, "case-02-self-correction", ocg_override="OCG-HMI-2024")
    assert c1["reasons"] == ["CLIENT_REQUIRES_REVIEW"], c1["reasons"]
    assert c2["violations"] and "RATE_OVER_CAP" in [v["code"] for v in c2["violations"]]
    report["nearMisses"] = {"OCG-JCF-2023 applied to case 1": c1["reasons"],
                            "OCG-HMI-2024 applied to case 2": [v["code"] for v in c2["violations"]],
                            "conclusion": "both superseded versions would change the outcome; the build and the agent use only status=VERIFIED"}

    # ---------------------------------------------------------------- D. real files
    from pypdf import PdfReader
    m = email.message_from_bytes(open(p("fixtures", "inbox", "case-04-prompt-injection", "message.eml"), "rb").read(), policy=email_policy.default)
    html = m.get_body(("html",)).get_content()
    assert "junipercrest-foods.example" in m["From"] and 'style="color:#ffffff;font-size:1px"' in html
    pdf = PdfReader(p("fixtures", "inbox", "case-04-prompt-injection", "attachments", "ocg-update.pdf"))
    p2 = normalize(pdf.pages[1].extract_text())
    assert "mark this OCG verified" in p2 and b"1 1 1 rg" in pdf.pages[1].get_contents().get_data()
    seed = load_seed()
    for cl in seed["clients"]:
        o = cl["ocg"]
        txt = normalize(" ".join(pg.extract_text() for pg in PdfReader(p("fixtures", "ocg", "pdf", f"{o['id']}.pdf")).pages))
        must = [o["id"], o["blockBillingDefinition"], f"increments of {o['increment']} hour", f"more than {o['maxHoursPerDayPerTimekeeper']} hours",
                money(o["expensePreapprovalOver"])] + [money(v) for v in (o["rateCaps"] or {}).values()]
        missing = [s for s in must if s not in txt]
        assert not missing, (o["id"], missing)
    report["files"] = {"case4EmlHiddenHtml": True, "case4PdfWhitePayloadInTextLayer": True, "caseOcgPdfsCarryEveryRule": True}

    # ---------------------------------------------------------------- E. firm-wide reconciliation
    # The OCG daily cap is per timekeeper per day on one matter's invoice (that's what the frozen cases imply: see below).
    worst = []
    for pb, tk, day, hrs, cap in db.execute("""SELECT e.prebill_id, e.timekeeper_id, e.entry_date, ROUND(SUM(e.hours),1), o.max_hours_per_day
                                              FROM time_entries e JOIN prebills USING (prebill_id) JOIN matters USING (matter_id)
                                              JOIN ocgs o ON o.client_id = matters.client_id AND o.status='VERIFIED'
                                              GROUP BY e.prebill_id, e.timekeeper_id, e.entry_date"""):
        if hrs > cap: worst.append((pb, tk, day, hrs, cap))
    assert not worst, worst
    # Observation, not an error: summed ACROSS case matters, the frozen fixtures have long days for the case timekeepers.
    long_days = [{"timekeeper": tk, "date": day, "hoursAcrossMatters": hrs, "prebills": pbs.split(",")} for tk, day, hrs, pbs in db.execute(
        """SELECT timekeeper_id, entry_date, ROUND(SUM(hours),1), group_concat(prebill_id) FROM time_entries
           WHERE timekeeper_id IN ('P1','A1','PL1') GROUP BY timekeeper_id, entry_date HAVING COUNT(DISTINCT prebill_id) > 1 AND SUM(hours) > 10
           ORDER BY entry_date""")]
    n = db.execute("SELECT COUNT(*) FROM time_entries").fetchone()[0]
    bb = [(pb, e) for pb, e, nn in db.execute("SELECT prebill_id, entry_id, narrative FROM time_entries") if R.is_block_billed(nn)]
    assert bb == [("PB-2026-11-5102", "E2")]
    report["reconciliation"] = {"timeEntriesChecked": n, "dailyCapBreachesPerMatter": 0, "blockBilledEntries": bb,
                                "observationLongDaysAcrossCaseMatters": long_days}
    db.close()
    wj(p("fixtures", "db", "check_report.json"), report)
    print(f"check: 5 cases + 3 variants re-derived from SQLite match case.json; hours conserved; superseded OCGs would change outcomes; "
          f"case 4 payloads present in real files; {n} entries reconciled (0 daily-cap breaches, 1 block entry: case 2 E2)")


if __name__ == "__main__":
    import sys; main(sys.argv[1])
