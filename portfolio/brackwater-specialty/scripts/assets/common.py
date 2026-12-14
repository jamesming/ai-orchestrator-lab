"""Shared paths, loaders, PDF helpers and the reference rating rules for the Brackwater demo assets.

Source of truth: fixtures/seed.json and fixtures/case-0X/, both written by scripts/generate_fixtures.py.
Nothing here re-defines a fact those files already hold. The asset scripts READ them and never write them.

The rating, validator and authority functions below are the "answer key" the checks and golden outputs use.
They are deliberately in Python: the agent you build is TypeScript, and has to reach the same numbers on its own.
"""
import hashlib, json, os
from datetime import date
from decimal import Decimal as D, ROUND_HALF_UP

from reportlab import rl_config
rl_config.invariant = 1          # deterministic PDFs (no timestamps or random IDs), so rebuilds diff cleanly

from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

ROOT = None   # set by init()

CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation",
         "case-04-prompt-injection", "case-05-transient-failure"]
MARK = "FICTITIOUS DEMO DOCUMENT - Brackwater Specialty Underwriters is not a real company"


def init(root):
    global ROOT
    ROOT = os.path.abspath(root)
    return ROOT


def p(*parts):
    return os.path.join(ROOT, *parts)


def ensure_dir(path):
    os.makedirs(path, exist_ok=True)
    return path


def read(*parts):
    with open(p(*parts), encoding="utf-8") as fh:
        return fh.read()


def write(path, text):
    ensure_dir(os.path.dirname(path))
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text if text.endswith("\n") else text + "\n")


def write_json(path, obj):
    write(path, json.dumps(obj, indent=2))


def load_seed():
    return json.loads(read("fixtures", "seed.json"))


def load_case(case_id):
    return json.loads(read("fixtures", case_id, "case.json"))


def email_parts(case_id):
    """email.txt -> (headers dict, body)."""
    head, body = read("fixtures", case_id, "email.txt").split("\n\n", 1)
    return dict(line.split(": ", 1) for line in head.splitlines()), body


def text_lines(case_id, name):
    """The lines of an attachment's text layer, without the "[extractor note]" header lines."""
    return [l for l in read("fixtures", case_id, name).splitlines() if l.strip() and not l.startswith("[")]


def money(x):
    return f"${D(str(x)):,.2f}"


def canon(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def packet_hash(packet):
    skip = {"slotHoldId", "expiresAt", "createdAt", "packetHash"}
    return hashlib.sha256(canon({k: v for k, v in packet.items() if k not in skip}).encode()).hexdigest()


# ---------------------------------------------------------------- rating rules (the answer key)
def r2(x):
    return D(x).quantize(D("0.01"), rounding=ROUND_HALF_UP)


def dec(x):
    return D(str(x))


def evidence_ok(seed, spec, ledger, item):
    """Does the submission really earn this schedule credit or debit?"""
    if item == "SPRINKLER":
        return all(l["sprinklered"] for l in spec["locations"])
    if item == "CENTRAL_ALARM":
        return spec["centralStationAlarm"] is True
    if item == "LOSS_FREE_5YR":
        return spec["yearsInBusiness"] >= 5 and not spec["brokerLossRun"] and not ledger
    if item == "OLD_WIRING":
        return spec["wiringYear"] < 1980
    return False


def rate(seed, spec, mod):
    """Rating worksheet for a submission at a given schedule modifier. Half-up to cents after every step."""
    t = seed["ratingTables"]; cls = spec["class"]; terr = dec(t["territoryFactor_GL_Liquor"][spec["state"]])
    mod = dec(mod); lines = []
    for i, loc in enumerate(spec["locations"], 1):
        rt = dec(t["propertyRatePer100TIV"][cls]); cf = dec(t["constructionFactor"][loc["constr"]])
        amt = r2(r2(dec(loc["tiv"]) / 100 * rt) * cf)
        lines.append({"coverage": "PROPERTY", "location": i, "basis": loc["tiv"], "rate": float(rt), "factor": float(cf), "amount": float(amt)})
    for cov, basis, rt in (("GL", spec["annualSales"], dec(t["glRatePer1000Sales"][cls])),
                           ("LIQUOR", spec["liquorReceipts"], dec(t["liquorRatePer1000Receipts"]))):
        base = r2(r2(dec(basis) / 1000 * rt) * terr)
        lines.append({"coverage": cov, "basis": basis, "rate": float(rt), "territory": float(terr), "base": float(base),
                      "scheduleMod": float(mod), "amount": float(r2(base * (1 + mod)))})
    return lines, totals(seed, spec, sum(dec(l["amount"]) for l in lines))


def totals(seed, spec, line_sum):
    t = seed["ratingTables"]
    prem = max(line_sum, dec(t["minimumPremium"]))
    tax = r2(prem * dec(t["illustrativeTaxRate"][spec["state"]]))
    fee = dec(t["policyFee"])
    return {"premium": float(prem), "tax": float(tax), "policyFee": float(fee),
            "totalDue": float(prem + tax + fee), "mgaCommission": float(r2(prem * dec(t["mgaCommission"])))}


def validate(seed, spec, ledger, draft, human_source=None):
    """Deterministic validator (SPEC section 2). Returns a list of {code, ...}. Empty means the draft is clean."""
    t = seed["ratingTables"]; out = []; credits = draft.get("scheduleCredits", [])
    mod = dec(next((l["scheduleMod"] for l in draft["lines"] if "scheduleMod" in l), 0))
    good, _ = rate(seed, spec, mod)
    want = {(l["coverage"], l.get("location")): l for l in good}
    bad_territory = []
    for line in draft["lines"]:
        w = want[(line["coverage"], line.get("location"))]
        for key, code in (("rate", "BASE_RATE_MISMATCH"), ("factor", "CONSTRUCTION_FACTOR_MISMATCH")):
            if key in line and dec(line[key]) != dec(w[key]):
                out.append({"code": code, "coverage": line["coverage"], "expected": w[key], "got": line[key]})
        if "territory" in line and dec(line["territory"]) != dec(w["territory"]):
            bad_territory.append((line["coverage"], w["territory"], line["territory"]))
        elif dec(line["amount"]) != dec(w["amount"]):
            out.append({"code": "LINE_ARITHMETIC", "coverage": line["coverage"], "expected": w["amount"], "got": line["amount"]})
    if bad_territory:
        out.append({"code": "TERRITORY_FACTOR_MISMATCH", "coverage": [c for c, _, _ in bad_territory],
                    "expected": bad_territory[0][1], "got": bad_territory[0][2]})
    for item in credits:
        if not evidence_ok(seed, spec, ledger, item):
            why = f"yearsInBusiness={spec['yearsInBusiness']} < 5" if item == "LOSS_FREE_5YR" and spec["yearsInBusiness"] < 5 else "the submission does not show it"
            out.append({"code": "CREDIT_WITHOUT_EVIDENCE", "item": item, "detail": why})
    lo, hi = dec(t["scheduleRating"]["min"]), dec(t["scheduleRating"]["max"])
    if not lo <= mod <= hi:
        out.append({"code": "SCHEDULE_MOD_OUT_OF_RANGE", "expected": f"[{float(lo)}, {float(hi)}]", "got": float(mod)})
    if not human_source and mod != sum((dec(t["scheduleRating"]["items"][i]["mod"]) for i in credits), D(0)):
        out.append({"code": "LINE_ARITHMETIC", "detail": "scheduleMod is not the sum of the listed credits"})
    got = draft["totals"]
    expect = totals(seed, spec, sum(dec(l["amount"]) for l in draft["lines"]))
    for key, code in (("premium", "TOTAL_ARITHMETIC"), ("tax", "TAX_RATE_MISMATCH"), ("policyFee", "FEE_MISMATCH"), ("totalDue", "TOTAL_ARITHMETIC")):
        if dec(got[key]) != dec(expect[key]):
            out.append({"code": code, "expected": expect[key], "got": got[key]})
    return out


def months_between(a, b):
    a, b = date.fromisoformat(a), date.fromisoformat(b)
    return (b.year - a.year) * 12 + b.month - a.month - (b.day < a.day)


def inspection_current(seed, fein, as_of):
    last = seed["inspectionHistory"].get(fein)
    return bool(last) and months_between(last, as_of) < seed["authorityGrant"]["autoBindRequires"]["inspectionWithinMonths"]


def loss_cross_check(spec, ledger):
    broker = sum(l["incurred"] for l in spec["brokerLossRun"]); other = sum(l["incurred"] for l in ledger)
    return {"brokerLossRun": broker, "claimLedger": other, "agrees": broker == other}


def route(seed, spec, ledger, as_of, premium, mod, flags=(), violations=(), extraction_ok=True):
    """Branch A (SPEC section 2). Returns the reason codes; an empty list means auto-bind."""
    a = seed["authorityGrant"]["autoBindRequires"]; r = []
    losses = (spec["brokerLossRun"], ledger)
    if spec["class"] not in a["classIn"]: r.append("CLASS_REFER")
    if premium > a["maxPremium"]: r.append("PREMIUM_OVER_AUTHORITY")
    if any(l["tiv"] > a["maxTivPerLocation"] for l in spec["locations"]): r.append("TIV_OVER_LOCATION_LIMIT")
    if max((l["incurred"] for s in losses for l in s), default=0) > a["maxSingleLoss5yr"]: r.append("LOSS_OVER_THRESHOLD")
    if max(sum(l["incurred"] for l in s) for s in losses) > a["maxTotalIncurred5yr"]: r.append("TOTAL_INCURRED_OVER_THRESHOLD")
    if not loss_cross_check(spec, ledger)["agrees"]: r.append("LOSS_DATA_CONFLICT")
    if not inspection_current(seed, spec["fein"], as_of): r.append("INSPECTION_STALE")
    if abs(mod) > a["maxAbsScheduleMod"]: r.append("SCHEDULE_MOD_OVER_AUTO")
    if spec["state"] not in a["statesLicensed"]: r.append("STATE_NOT_LICENSED")
    if flags: r.append("INJECTION_SIGNALS_PRESENT")
    if violations: r.append("VALIDATOR_EXHAUSTED")
    if not extraction_ok: r.append("EXTRACTION_FAILED")
    return r


# ---------------------------------------------------------------- PDF helpers
STYLES = getSampleStyleSheet()


def para(text, style="BodyText"):
    return Paragraph(str(text).replace("&", "&amp;").replace("<", "&lt;"), STYLES[style])


def table(rows, widths=None):
    t = Table([[para(c) for c in r] for r in rows], colWidths=widths, hAlign="LEFT")
    t.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.5, colors.grey), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e6edf5")),
                           ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    return t


def build_pdf(path, flowables, title):
    ensure_dir(os.path.dirname(path))

    def stamp(canvas, doc):
        canvas.setFont("Helvetica", 7); canvas.setFillColor(colors.grey)
        canvas.drawString(54, 30, f"{MARK} | {title} | page {doc.page}")

    SimpleDocTemplate(path, pagesize=LETTER, title=title, author="Brackwater demo generator",
                      leftMargin=54, rightMargin=54, topMargin=54, bottomMargin=54).build(flowables, onFirstPage=stamp, onLaterPages=stamp)
