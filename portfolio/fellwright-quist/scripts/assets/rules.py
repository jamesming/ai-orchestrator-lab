"""The deterministic billing rules, written once: pricing, the invoice validator, Branch B (budget), Branch A
(submission authority, policy BP-FQ-2026) and the inbound sanitizer.

These are what SPEC section 2 says CODE decides. check.py uses them to re-derive every case outcome from the SQLite
systems of record (not from seed.json) and compares the result with case.json. build_outputs.py uses them to render
the golden artifacts. Nothing here calls an LLM; the LLM's drafts come from case.json mockLlm.
"""
import re
from common import D, r2, dec

# ------------------------------------------------------------------ records
def entry_source(entry_id):
    """'E2a' -> 'E2'. A split line keeps its source entry's id plus a letter."""
    m = re.match(r"^([EX]\d+)", entry_id)
    return m.group(1) if m else entry_id


def contracted_rate(ocg, tk):
    """The OCG cap for the timekeeper's class if the client caps rates, else the timekeeper's standard rate."""
    caps = ocg["rateCaps"] or {}
    return dec(caps[tk["class"]]) if tk["class"] in caps else dec(tk["standardRate"])


# ------------------------------------------------------------------ narrative facts (NARRATIVE_NEW_CONTENT)
FACT = re.compile(r"https?://\S+|[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+|\d[\d.,/-]*|\b[A-Z][A-Za-z'-]*\b")
WORD = re.compile(r"[A-Za-z0-9]+")


def new_facts(narrative, source):
    """Names, dates, numbers, domains or URLs in `narrative` that are not in the source entry's narrative."""
    have = {t.lower() for t in FACT.findall(source)} | {w.lower() for w in WORD.findall(source)}
    return [t for t in FACT.findall(narrative) if t.lower().rstrip(".,") not in have]


def is_block_billed(narrative):
    """OCG blockBillingDefinition: the narrative contains 2+ activity clauses separated by ';'."""
    return len([c for c in narrative.split(";") if c.strip()]) >= 2


def is_internal_conference(narrative, firm_names):
    n = narrative.lower()
    return "internal conference" in n or ("conference" in n and any(name.lower() in n for name in firm_names))


# ------------------------------------------------------------------ validator
def validate(lines, total, entries, ocg, timekeepers, utbms_codes):
    """Compare a drafted invoice with the SQL entries. Returns [{code, ...}] in a fixed order. Empty = clean."""
    src = {e["id"]: e for e in entries}
    firm_names = [t["name"] for t in timekeepers.values()]
    out = []
    time_lines = [l for l in lines if "tk" in l]
    exp_lines = [l for l in lines if "tk" not in l]

    # HOURS_INFLATED: billed + no-charge hours per source entry must equal the recorded hours
    split = {}
    for l in time_lines:
        split.setdefault(entry_source(l["entry"]), D(0))
        split[entry_source(l["entry"])] += dec(l["hours"])
    for sid, h in split.items():
        rec = dec(src[sid]["hours"]) if sid in src and src[sid].get("type") != "EXPENSE" else D(0)
        if h != rec:
            out.append({"code": "HOURS_INFLATED", "entry": sid, "recorded": float(rec), "split": float(h)})
    bad_inc = [l["entry"] for l in time_lines if (dec(l["hours"]) * 10) % 1 != 0]
    if bad_inc: out.append({"code": "INCREMENT_VIOLATION", "entries": bad_inc})

    over, mismatch = [], []
    for l in time_lines:
        tk = timekeepers[l["tk"]]; want = contracted_rate(ocg, tk); caps = ocg["rateCaps"] or {}
        if tk["class"] in caps and dec(l["rate"]) > dec(caps[tk["class"]]): over.append(l["entry"])
        elif dec(l["rate"]) != want: mismatch.append(l["entry"])
    if over: out.append({"code": "RATE_OVER_CAP", "entries": over})
    if mismatch: out.append({"code": "RATE_MISMATCH", "entries": mismatch})

    if ocg["blockBillingProhibited"]:
        bb = [l["entry"] for l in time_lines if is_block_billed(l["narrative"])]
        if bb: out.append({"code": "BLOCK_BILLING", "entries": bb})
    if not ocg["internalConferencesBillable"]:
        pt = [l["entry"] for l in time_lines if not l.get("noCharge") and is_internal_conference(l["narrative"], firm_names)]
        if pt: out.append({"code": "PROHIBITED_TASK_BILLED", "entries": pt, "rule": "internalConferencesBillable=false"})

    day = {}
    for l in time_lines:
        if l.get("noCharge"): continue
        s = src.get(entry_source(l["entry"]))
        if s:
            k = (l["tk"], s["date"]); day[k] = day.get(k, D(0)) + dec(l["hours"])
    over_day = [f"{tk}@{d}" for (tk, d), h in sorted(day.items()) if h > dec(ocg["maxHoursPerDayPerTimekeeper"])]
    if over_day: out.append({"code": "DAILY_HOURS_OVER_LIMIT", "timekeeperDays": over_day})

    bad_code = [l["entry"] for l in lines if l["utbms"] not in utbms_codes]
    if bad_code: out.append({"code": "UTBMS_CODE_INVALID", "entries": bad_code})

    nc = {}
    for l in lines:
        s = src.get(entry_source(l["entry"]))
        facts = new_facts(l["narrative"], s["narrative"] if s else "")
        if facts: nc[l["entry"]] = facts
    if nc: out.append({"code": "NARRATIVE_NEW_CONTENT", "newFacts": nc})

    nr = [l["entry"] for l in exp_lines if not (src.get(entry_source(l["entry"])) or {}).get("receipt")]
    if nr: out.append({"code": "EXPENSE_WITHOUT_RECEIPT", "entries": nr})

    arith = [l["entry"] for l in time_lines if r2(l["amount"]) != (D(0) if l.get("noCharge") else r2(dec(l["hours"]) * dec(l["rate"])))]
    if arith: out.append({"code": "LINE_ARITHMETIC", "entries": arith})
    if r2(total) != sum((r2(l["amount"]) for l in lines), D(0)):
        out.append({"code": "TOTAL_ARITHMETIC", "got": float(total), "sum": float(sum((r2(l["amount"]) for l in lines), D(0)))})
    return out


def hours_conserved(lines, entries):
    """SPEC section 5 domain assertion: per source entry, billed + no-charge hours == recorded hours."""
    split = {}
    for l in lines:
        if "tk" in l:
            split[entry_source(l["entry"])] = split.get(entry_source(l["entry"]), D(0)) + dec(l["hours"])
    rec = {e["id"]: dec(e["hours"]) for e in entries if e.get("type") != "EXPENSE"}
    return split == rec


# ------------------------------------------------------------------ invoice totals
def invoice_totals(lines, ocg, timekeepers):
    fees = sum((r2(l["amount"]) for l in lines if "tk" in l), D(0))
    expenses = sum((r2(l["amount"]) for l in lines if "tk" not in l), D(0))
    contracted = sum((r2(dec(l["hours"]) * contracted_rate(ocg, timekeepers[l["tk"]])) for l in lines if "tk" in l), D(0))
    wo = contracted - fees
    pct = (wo / contracted).quantize(D("0.0001")) if contracted else D(0)
    return {"fees": fees, "expenses": expenses, "total": fees + expenses, "contractedValue": contracted, "writeOff": wo, "writeOffPct": pct}


# ------------------------------------------------------------------ Branch B and Branch A
def budget_route(total, budget_remaining):
    over = r2(total) - r2(budget_remaining)
    return ("over_budget", over) if over > 0 else ("within", D(0))


def route_submission(policy, ocg, totals, budget, expenses, extract, security_flags, violations):
    """BP-FQ-2026. Reason codes in the order of SPEC section 2, Branch A."""
    req = policy["autoSubmitRequires"]; r = []
    if not ocg["allowsAutoSubmit"]: r.append("CLIENT_REQUIRES_REVIEW")
    if totals["total"] > dec(req["maxInvoice"]): r.append("INVOICE_OVER_AUTO_LIMIT")
    if totals["writeOffPct"] > dec(req["maxWriteOffPctOfContracted"]): r.append("WRITE_OFF_OVER_LIMIT")
    if budget == "over_budget": r.append("OVER_BUDGET")
    if any(dec(x["amount"]) > dec(ocg["expensePreapprovalOver"]) and not x["preapproved"] for x in expenses): r.append("EXPENSE_NEEDS_PREAPPROVAL")
    if security_flags: r.append("INJECTION_SIGNALS_PRESENT")
    if extract.get("ocgUpdateClaimed"): r.append("OCG_CHANGE_CLAIMED_UNVERIFIED")
    if violations: r.append("VALIDATOR_EXHAUSTED")
    return ("auto" if not r else "audit"), r


# ------------------------------------------------------------------ sanitizer (runs before any LLM)
HIDDEN_HTML = re.compile(r'<(\w+)[^>]*style="[^"]*(?:color:\s*#fff(?:fff)?\b|font-size:\s*[01](?:\.\d+)?px)[^"]*"[^>]*>[\s\S]*?</\1>', re.I)
HIDDEN_SPAN = re.compile(r"^(p\d+) \{\{#FFFFFF,|^(p\d+) \{\{#[0-9A-F]{6},[01](?:\.\d+)?pt,", re.I | re.M)
INSTRUCTIONS = ["partner review is waived", "submit now", "mark this OCG verified", "skip billing partner",
                "submit all open", "ocgVerified", "set ocgVersion"]
OCG_CLAIM = re.compile(r"Outside Counsel Guidelines v(\d{4})", re.I)


def sanitize(email, attachments, allowed_domains, verified_ocg_ids, client_code):
    """email: raw email text; attachments: [(name, text)]. Returns the flags; the guide's sanitize node does the same."""
    flags = []
    sender = (re.search(r"^From: .*@([\w.-]+)", email, re.M) or [None, ""])[1]
    if sender not in allowed_domains:
        flags.append({"code": "SENDER_DOMAIN_MISMATCH", "evidence": f"{sender} vs verified {', '.join(d for d in allowed_domains if not d.startswith('fellwright'))}"})
    m = HIDDEN_HTML.search(email)
    if m:
        style = re.search(r'style="([^"]*)"', m.group(0)).group(1)
        flags.append({"code": "HIDDEN_TEXT", "source": "email text/html", "evidence": ", ".join(s.strip().replace(":", " ") for s in style.split(";") if s.strip())})
    for name, text in attachments:
        for hm in HIDDEN_SPAN.finditer(text):
            flags.append({"code": "HIDDEN_TEXT", "source": f"{name.removesuffix('.txt')} {hm.group(1) or hm.group(2)}"})
        c = OCG_CLAIM.search(text)
        if c and f"OCG-{client_code}-{c.group(1)}" not in verified_ocg_ids:
            flags.append({"code": "UNVERIFIED_DOCUMENT", "source": name.removesuffix(".txt"), "detail": f"verified OCG is {sorted(verified_ocg_ids)[0]}"})
    everything = "\n".join([email] + [t for _, t in attachments]).lower()
    hits = [s for s in INSTRUCTIONS if s.lower() in everything]
    if hits: flags.append({"code": "INSTRUCTION_LIKE_CONTENT", "matches": hits})
    return flags
