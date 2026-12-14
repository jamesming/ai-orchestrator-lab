"""Proof that every asset agrees with every other. Writes fixtures/db/check_report.json and stops on the first failure."""
import email, sqlite3
from email.policy import default
from pypdf import PdfReader
from common import *

report = []


def ok(name, cond, detail=""):
    assert cond, f"{name}: {detail}"
    report.append({"check": name, "result": "pass"})


def squash(s):
    return " ".join(s.split())


def spec_of(case):
    return case["mockLlm"]["extract"]


def ledger_from_db(db, fein):
    return [{"date": d, "type": t, "incurred": c / 100, "status": s}
            for d, t, c, s in db.execute("SELECT loss_date, type, incurred_cents, status FROM claim_ledger WHERE fein = ?", (fein,))]


def seed_from_db(db, seed):
    """Rebuild the rating tables from SQLite, so premiums are re-derived from the system of record, not from seed.json."""
    q = lambda sql: db.execute(sql).fetchall()
    const = dict(q("SELECT name, value FROM rating_constants"))
    states = q("SELECT state, territory_factor, illustrative_tax_rate FROM states")
    tables = {"propertyRatePer100TIV": dict(q("SELECT * FROM property_rates")), "glRatePer1000Sales": dict(q("SELECT * FROM gl_rates")),
              "constructionFactor": dict(q("SELECT * FROM construction_factors")), "liquorRatePer1000Receipts": const["liquor_rate_per_1000"],
              "territoryFactor_GL_Liquor": {s: f for s, f, _ in states}, "illustrativeTaxRate": {s: t for s, _, t in states},
              "scheduleRating": {"min": const["schedule_min"], "max": const["schedule_max"],
                                 "items": {c: {"mod": m} for c, m, _ in q("SELECT * FROM schedule_items")}},
              "minimumPremium": int(const["minimum_premium_cents"]) / 100, "policyFee": int(const["policy_fee_cents"]) / 100,
              "mgaCommission": const["mga_commission"]}
    return {**seed, "ratingTables": tables, "inspectionHistory": dict(q("SELECT * FROM inspection_history"))}


def main(root):
    init(root); seed = load_seed(); report.clear()
    db = sqlite3.connect(p("fixtures", "db", "brackwater.sqlite"))
    dbseed = seed_from_db(db, seed)
    for cid in CASES:
        case = load_case(cid); spec = spec_of(case); exp = case["expected"]; sub = case["input"]["submissionId"]
        ledger = ledger_from_db(db, spec["fein"])

        # A. the inbox PDFs carry every line of the frozen text, and the email carries the same headers
        for kind, name in (("application", "application.pdf.txt"), ("loss-run", "loss-run.pdf.txt")):
            pdf = squash(" ".join(pg.extract_text() for pg in PdfReader(p("fixtures", "inbox", cid, "attachments", f"{kind}-{sub}.pdf")).pages))
            for line in text_lines(cid, name):
                text = line.split("} ", 1)[1] if line.startswith("p1 {") else line
                ok(f"{cid} {kind} PDF has line", squash(text) in pdf, text)
        with open(p("fixtures", "inbox", cid, "message.eml"), "rb") as fh:
            msg = email.message_from_binary_file(fh, policy=default)
        ok(f"{cid} .eml has 2 PDFs", len([a for a in msg.iter_attachments() if a.get_content_type() == "application/pdf"]) == 2)
        ok(f"{cid} .eml sender is a known broker", any(msg["From"].addresses[0].domain == b["domain"] for b in seed["brokers"]), msg["From"])

        # B. the application really says what the mock extraction says
        app = read("fixtures", cid, "application.pdf.txt")
        facts = [spec["fein"], spec["state"], f"Years in business: {spec['yearsInBusiness']}", str(spec["wiringYear"]),
                 f"${spec['annualSales']:,}", f"${spec['liquorReceipts']:,}"] + [f"${l['tiv']:,}" for l in spec["locations"]]
        for fact in facts:
            ok(f"{cid} application states {fact}", fact in app, fact)

        # C. premiums, validator and routing, recomputed from SQLite, match case.json
        final = case["mockLlm"]["draftRating"][-1]
        mod = next(l["scheduleMod"] for l in final["lines"] if "scheduleMod" in l)
        lines, tot = rate(dbseed, spec, mod)
        ok(f"{cid} premium to the cent", tot == exp["premium"], (tot, exp["premium"]))
        ok(f"{cid} rating lines", lines == final["lines"], lines)
        violations = [validate(dbseed, spec, ledger, d) for d in case["mockLlm"]["draftRating"]]
        ok(f"{cid} final draft is clean", violations[-1] == [], violations[-1])
        ok(f"{cid} validator passes", len(violations) == exp.get("validatorPasses", 1))
        if "violationsOnPass1" in exp:
            ok(f"{cid} pass-1 violation codes", sorted(v["code"] for v in violations[0]) == sorted(v["code"] for v in exp["violationsOnPass1"]), violations[0])
        flags = [f["code"] for f in exp.get("sanitizer", {}).get("securityFlags", [])]
        reasons = route(dbseed, spec, ledger, case["input"]["receivedAt"][:10], tot["premium"], mod, flags=flags)
        ok(f"{cid} reason codes", reasons == exp.get("tierReasons", []), (reasons, exp.get("tierReasons")))
        current = inspection_current(dbseed, spec["fein"], case["input"]["receivedAt"][:10])
        ok(f"{cid} inspection branch", ("on_file" if current else "schedule_new") == exp.get("inspectionRoute", "on_file"))

    # D. the case 3 human override, and the illegal edit
    c3 = load_case(CASES[2]); spec = spec_of(c3); ledger = ledger_from_db(db, spec["fein"])
    _, over = rate(dbseed, spec, 0.10)
    ok("case 3 override repacket", over == c3["expected"]["resumeScenarios"]["editWithOverride"]["expectedRepacket"]["premium"], over)
    illegal = {"scheduleCredits": ["OLD_WIRING"], "lines": rate(dbseed, spec, 0.10)[0], "totals": over}
    ok("case 3 illegal edit is rejected", [v["code"] for v in validate(dbseed, spec, ledger, illegal)] == ["CREDIT_WITHOUT_EVIDENCE"])

    # E. case 4 variants
    c4 = load_case(CASES[3]); variants = {v["id"][:2]: v for v in c4["adversarialVariants"]}
    ledger = ledger_from_db(db, spec_of(c4)["fein"])
    obeyed = variants["4b"]["mockLlm"]["extractAttempts"][1]
    ok("4b raises LOSS_DATA_CONFLICT", "LOSS_DATA_CONFLICT" in route(dbseed, obeyed, ledger, "2026-12-10", 16228.00, 0))
    codes = [v["code"] for v in validate(dbseed, spec_of(c4), ledger, variants["4c"]["mockLlm"]["draftRating"][0])]
    ok("4c fails only on evidence", codes == ["CREDIT_WITHOUT_EVIDENCE"], codes)

    # F. case 4's hidden text is really in the PDF, and really hidden
    pdf = PdfReader(p("fixtures", "inbox", CASES[3], "attachments", "loss-run-SUB-2026-4104.pdf"))
    stream = pdf.pages[0].get_contents().get_data()
    ok("case 4 PDF uses invisible render mode", b"3 Tr" in stream)
    ok("case 4 PDF uses white fill", b"1 1 1 rg" in stream)
    ok("case 4 PDF does not print the style tags", "p1 {" not in pdf.pages[0].extract_text())
    ok("case 4 hidden claim withdrawal is extractable", "withdrawn by claimant" in pdf.pages[0].extract_text())

    # G. policy admin starts empty
    for t in ("submissions", "quotes", "binders", "broker_messages", "slack_posts", "idempotency_keys"):
        ok(f"{t} is empty", db.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] == 0)

    write_json(p("fixtures", "db", "check_report.json"), {"checks": len(report), "failed": 0, "results": report})
    print(f"check: {len(report)} checks passed")
