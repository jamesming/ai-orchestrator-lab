"""Golden expected outputs: what a CORRECT agent run produces for each case. Not agent output.

expected-outputs/<case>/
  quote-<sub>.pdf/.txt, binder-<sub>.pdf/.txt   cases 1, 2, 5 (case 3 only after approval)
  broker-*.eml                                   what goes back to the broker
  decision-packet-<sub>.pdf/.json                what the senior underwriter sees at the interrupt (cases 3, 4)
  slack-*.json, policy-admin.csv                 Slack posts, and the rows that must exist in policy admin
  tool-calls.jsonl                               ordered MCP calls with write class and idempotency key
"""
import csv, hashlib, hmac, json, os, shutil
from collections import Counter
from email.message import EmailMessage
from email.policy import SMTP
from reportlab.platypus import Preformatted
from common import *

WRITE_CLASS = {"rating.register_submission_state": "W1", "rating.record_decision_packet": "W1", "inspection.place_tentative_slot": "W1",
               "inspection.release_slot": "W1", "comms.post_slack_notice": "W1", "inspection.confirm_slot": "W2",
               "rating.issue_quote": "W2", "rating.issue_binder": "W2", "comms.send_to_broker": "W2"}
DEMO_SECRET = b"demo-only-not-a-secret"      # the real approval service holds its own; the graph never sees it
AUTO_AUTH = {"kind": "delegation", "policyId": "AG-2026-BRK"}


class Log:
    """Builds one tool-calls.jsonl. Idempotency keys are <submission>:<tool>:<subject>, never run or attempt IDs."""
    def __init__(self, sub):
        self.sub, self.rows = sub, []

    def call(self, node, tool, subject="v1", approved=False, **extra):
        cls = WRITE_CLASS.get(tool, "R" if tool.split(".")[0] in ("rating", "comms", "inspection") else "-")
        if approved and cls == "W2":
            cls = "W3"
        row = {"seq": len(self.rows) + 1, "node": node, "tool": tool, "writeClass": cls, "submissionId": self.sub}
        if cls.startswith("W"):
            row["idempotencyKey"] = f"{self.sub}:{tool.split('.')[1]}:{subject}"
        if cls == "W2":
            row["authorization"] = AUTO_AUTH
        row.update(extra)
        self.rows.append(row)

    def save(self, path):
        write(path, "\n".join(json.dumps(r) for r in self.rows))


def reads(log, spec):
    log.call("ingest", "comms.get_message")
    log.call("ingest", "comms.get_attachment_text", attachments=2)
    log.call("sanitize_extract", "deterministic.sanitize")
    log.call("sanitize_extract", "llm.extract")
    log.call("enrich", "rating.get_rating_tables", id="RT-2026-CRAFT")
    log.call("enrich", "rating.get_authority_grant", id="AG-2026-BRK")
    log.call("enrich", "rating.get_prior_claims", fein=spec["fein"])
    log.call("enrich", "rating.get_inspection_history", fein=spec["fein"])


def rating_text(lines):
    rows = [f"  {'Coverage':<15}{'Basis':>14}  {'Rate':>5}  {'Factor':>6}  {'Mod':>5}  {'Amount':>12}"]
    for l in lines:
        name = l["coverage"] + (f" loc {l['location']}" if "location" in l else "")
        mod = f"{l['scheduleMod']:+.0%}" if l.get("scheduleMod") else ""
        rows.append(f"  {name:<15}{money(l['basis']):>14}  {l['rate']:>5.2f}  {l.get('factor', l.get('territory')):>6.2f}  {mod:>5}  {money(l['amount']):>12}")
    return "\n".join(rows)


def policy_documents(out, case, kind, lines, tot, authorization, subjectivities="none"):
    spec = case["mockLlm"]["extract"]; sub = case["input"]["submissionId"]
    text = read("fixtures", "reference", "templates", f"TPL-{kind.upper()}.txt").format(
        submissionId=sub, insured=spec["insured"], fein=spec["fein"], effectiveDate=spec["effectiveDate"], authorization=authorization,
        ratingTable=rating_text(lines), subjectivities=subjectivities,
        **{k: money(tot[k]) for k in ("premium", "tax", "policyFee", "totalDue")})
    write(os.path.join(out, f"{kind}-{sub}.txt"), text)
    st = [Preformatted(text, STYLES["Code"].clone("mono", fontSize=7.5, leading=10, leftIndent=0))]
    build_pdf(os.path.join(out, f"{kind}-{sub}.pdf"), st, f"{kind.title()} {sub}")


def broker_email(out, case, doc_type, subject, body, attachments=()):
    h, _ = email_parts(case["caseId"]); sub = case["input"]["submissionId"]
    m = EmailMessage(policy=SMTP)
    m["From"] = "submissions@brackwater-su.example"; m["To"] = h["From"]
    m["Subject"] = subject; m["Date"] = "Mon, 14 Dec 2026 10:00:00 -0800"
    m["Message-ID"] = f"<{sub}-{doc_type}@brackwater-su.example>"
    m["X-Brackwater-Idempotency-Key"] = f"{sub}:send_to_broker:{doc_type}"
    m.set_content(body.strip() + "\n\nBrackwater Specialty Underwriters (fictitious demo)\n")
    for a in attachments:
        with open(os.path.join(out, a), "rb") as fh:
            m.add_attachment(fh.read(), maintype="application", subtype="pdf", filename=a)
    if attachments:
        m.set_boundary(f"bw-out-{sub}-{doc_type}")
    with open(os.path.join(out, f"broker-{doc_type}.eml"), "wb") as fh:
        fh.write(bytes(m))


def bound_email(out, case, tot):
    sub = case["input"]["submissionId"]; spec = case["mockLlm"]["extract"]
    broker_email(out, case, "binder", f"BOUND: {spec['insured']} eff {spec['effectiveDate']}",
                 f"Binder B-{sub} for {spec['insured']} is attached with quote Q-{sub}.\n"
                 f"Premium {money(tot['premium'])}, total due {money(tot['totalDue'])}.",
                 [f"quote-{sub}.pdf", f"binder-{sub}.pdf"])


def policy_admin(out, case, tot, kind):
    sub = case["input"]["submissionId"]
    with open(os.path.join(out, "policy-admin.csv"), "w", newline="") as fh:
        w = csv.writer(fh, lineterminator="\n"); w.writerow(["table", "id", "submission_id", "amount_usd", "authorization", "idempotency_key"])
        w.writerow(["quotes", f"Q-{sub}", sub, f"{tot['totalDue']:.2f}", kind, f"{sub}:issue_quote:v1"])
        w.writerow(["binders", f"B-{sub}", sub, f"{tot['premium']:.2f}", kind, f"{sub}:issue_binder:v1"])


def slack(out, name, sub, channel, subject, text):
    write_json(os.path.join(out, name), {"channel": channel, "idempotencyKey": f"{sub}:post_slack_notice:{subject}", "text": text})


def draft_steps(log, case):
    for d in case["mockLlm"]["draftRating"]:
        log.call("draft_rating", "llm.draft_rating", attempt=d["attempt"])
        bad = [v["code"] for v in case["expected"].get("violationsOnPass1", [])] if d["attempt"] == 1 else []
        log.call("validate_rating", "deterministic.validate_rating", violations=bad)


def auto_case(out, case):
    spec = case["mockLlm"]["extract"]; sub = case["input"]["submissionId"]; exp = case["expected"]
    final = case["mockLlm"]["draftRating"][-1]; tot = exp["premium"]
    for kind in ("quote", "binder"):
        policy_documents(out, case, kind, final["lines"], tot, "Authority grant AG-2026-BRK, automated lane")
    bound_email(out, case, tot)
    policy_admin(out, case, tot, "delegation")
    slack(out, "slack-underwriting.json", sub, "#underwriting", "bound",
          f":white_check_mark: {sub} {spec['insured']} bound under AG-2026-BRK. Premium {money(tot['premium'])}.")
    log = Log(sub); reads(log, spec)
    draft_steps(log, case)
    log.call("register_submission_state", "rating.register_submission_state", quarantine=False)
    log.call("route_authority", "deterministic.route_authority", riskTier="auto", reasons=[])
    if not case["faults"]:
        log.call("commit_policy", "rating.issue_quote")
        log.call("commit_policy", "rating.issue_binder")
        log.call("send_documents", "comms.send_to_broker", "binder", docType="binder")
    else:   # case 5: lost reply on the binder, then a crash after the broker email
        log.call("commit_policy", "rating.issue_quote", nodeAttempt=1)
        log.call("commit_policy", "rating.issue_binder", nodeAttempt=1, outcome="McpTimeoutError (server committed, reply lost)")
        log.call("commit_policy", "rating.issue_quote", nodeAttempt=2, replayed=True)
        log.call("commit_policy", "rating.issue_binder", nodeAttempt=2, replayed=True)
        log.call("send_documents", "comms.send_to_broker", "binder", docType="binder")
        log.call("send_documents", "WORKER_CRASH")
        log.call("send_documents", "comms.send_to_broker", "binder", docType="binder", replayed=True)
    log.call("finalize", "comms.post_slack_notice", "bound", channel="#underwriting")
    log.save(os.path.join(out, "tool-calls.jsonl"))
    if "violationsOnPass1" in exp:
        write_json(os.path.join(out, "validator-report-pass1.json"), {"submissionId": sub, "attempt": 1,
                   "draftTotals": case["mockLlm"]["draftRating"][0]["totals"], "violations": exp["violationsOnPass1"],
                   "next": "draft_rating (revision 1 of at most 3)"})


def packet_pdf(out, packet):
    prem = packet["premium"]
    st = [para(f"Referral decision packet: {packet['submissionId']}", "Title"), para(packet["summary"]),
          para("Why this needs a person", "Heading2"), table([["Reason code"]] + [[r] for r in packet["riskReasons"]], [260])]
    if packet.get("securityFlags"):
        st += [para("Security flags (removed before any model call)", "Heading2"),
               table([["Code", "Where", "Evidence"]] + [[f["code"], f.get("source", ""), f.get("evidence") or ", ".join(f.get("matches", []))]
                                                        for f in packet["securityFlags"]], [190, 110, 200])]
    check = packet["lossCrossCheck"]
    st += [para("Rating worksheet", "Heading2"), Preformatted(rating_text(packet["ratingLines"]), STYLES["Code"].clone("m", fontSize=7.5, leftIndent=0)),
           Spacer(1, 8), table([["Premium", "Tax", "Policy fee", "Total due"], [money(prem[k]) for k in ("premium", "tax", "policyFee", "totalDue")]], [120] * 4),
           para("Loss cross-check", "Heading2"),
           table([["Broker loss run", "ClaimLedger", "Agrees?"], [money(check.get("brokerLossRun", check.get("brokerLossRunVisible"))),
                  money(check["claimLedger"]), "yes" if check["agrees"] else "NO"]], [140, 140, 80])]
    if packet.get("subjectivities"):
        st += [para("Subjectivities", "Heading2")] + [para("- " + s) for s in packet["subjectivities"]]
    st += [para("Allowed decisions: " + ", ".join(packet["allowedDecisions"])), para(f"Packet hash {packet['packetHash'][:32]}...")]
    build_pdf(os.path.join(out, f"decision-packet-{packet['submissionId']}.pdf"), st, f"Decision packet {packet['submissionId']}")


def save_packet(out, packet):
    packet["packetHash"] = packet_hash(packet)
    write_json(os.path.join(out, f"decision-packet-{packet['submissionId']}.json"), packet)
    packet_pdf(out, packet)
    return packet


def token(case, packet):
    msg = f"{case['input']['threadId']}|{packet['submissionId']}|{packet['packetHash']}|2026-12-16T00:00:00Z"
    return hmac.new(DEMO_SECRET, msg.encode(), hashlib.sha256).hexdigest()


def approval(case, packet):
    return {"kind": "approval", "token": token(case, packet)[:16] + "..."}


def approved_branch(out, case, packet, folder, note):
    """What a correct run does after the senior underwriter approves this packet."""
    sub = packet["submissionId"]; tot = packet["premium"]; d = ensure_dir(os.path.join(out, folder))
    auth = "Senior underwriter approval (token bound to the decision packet hash)"
    for kind in ("quote", "binder"):
        policy_documents(d, case, kind, packet["ratingLines"], tot, auth, "; ".join(packet["subjectivities"]))
    bound_email(d, case, tot); policy_admin(d, case, tot, "approval")
    slack(d, "slack-underwriting.json", sub, "#underwriting", "bound", f":white_check_mark: {sub} bound after referral. {note}")
    log = Log(sub); a = approval(case, packet)
    log.call("human_gate", "HUMAN_DECISION", decision="approve", packetHash=packet["packetHash"])
    log.call("commit_policy", "rating.issue_quote", approved=True, authorization=a)
    log.call("commit_policy", "rating.issue_binder", approved=True, authorization=a)
    log.call("commit_policy", "inspection.confirm_slot", approved=True, authorization=a, fee=450.00)
    log.call("send_documents", "comms.send_to_broker", "binder", approved=True, docType="binder", authorization=a)
    log.call("finalize", "comms.post_slack_notice", "bound", channel="#underwriting")
    log.save(os.path.join(d, "tool-calls.jsonl"))


def case3(out, case):
    spec = case["mockLlm"]["extract"]; sub = case["input"]["submissionId"]; seed = load_seed()
    packet = save_packet(out, dict(case["expected"]["decisionPacket"]))
    slack(out, "slack-senior-uw.json", sub, "#senior-uw", "referral",
          f":hourglass: {sub} {spec['insured']} needs a senior underwriter. {', '.join(packet['riskReasons'])}. Packet {packet['packetHash'][:12]}.")
    log = Log(sub); reads(log, spec)
    log.call("inspection_route", "deterministic.inspection_route", result="schedule_new")
    log.call("place_tentative_slot", "inspection.check_availability", region="KY")
    log.call("place_tentative_slot", "inspection.place_tentative_slot", inspectorId="INSP-07", date="2026-12-15")
    draft_steps(log, case)
    log.call("register_submission_state", "rating.register_submission_state", quarantine=False)
    log.call("route_authority", "deterministic.route_authority", riskTier="audit", reasons=packet["riskReasons"])
    log.call("build_decision_packet", "rating.record_decision_packet", packet["packetHash"][:12], packetHash=packet["packetHash"])
    log.call("build_decision_packet", "comms.post_slack_notice", "referral", channel="#senior-uw")
    log.call("human_gate", "INTERRUPT", waitingFor="senior-uw", commitmentWrites=0)
    log.save(os.path.join(out, "tool-calls.jsonl"))

    approved_branch(out, case, packet, "if-approved", "Original terms.")

    d = ensure_dir(os.path.join(out, "if-rejected")); reason = case["expected"]["resumeScenarios"]["reject"]["resume"]["reason"]
    broker_email(d, case, "declination", f"Unable to offer: {spec['insured']}",
                 read("fixtures", "reference", "templates", "TPL-DECLINATION.txt").format(
                     brokerName="Dell", insured=spec["insured"], submissionId=sub, reason=reason).split("Brackwater Specialty")[0])
    slack(d, "slack-underwriting.json", sub, "#underwriting", "declined", f":x: {sub} declined by senior underwriter: {reason}")
    log = Log(sub)
    log.call("human_gate", "HUMAN_DECISION", decision="reject", reason=reason)
    log.call("decline", "inspection.release_slot", inspectorId="INSP-07", date="2026-12-15")
    log.call("decline", "comms.send_to_broker", "declination", approved=True, docType="declination", authorization=approval(case, packet))
    log.call("finalize", "comms.post_slack_notice", "declined", channel="#underwriting")
    log.save(os.path.join(d, "tool-calls.jsonl"))

    d = ensure_dir(os.path.join(out, "if-edit-invalid"))
    write_json(os.path.join(d, "validator-report.json"), {"submissionId": sub, "lastWriter": "human",
               "patch": case["expected"]["resumeScenarios"]["edit"]["resume"]["patch"],
               "violations": [{"code": "CREDIT_WITHOUT_EVIDENCE", "item": "OLD_WIRING", "detail": "wiringYear 2015 is not before 1980"}],
               "next": "build_decision_packet (shows the violation, re-interrupts; never goes back to the drafter)"})

    d = ensure_dir(os.path.join(out, "if-edit-override"))
    sc = case["expected"]["resumeScenarios"]["editWithOverride"]; lines, tot = rate(seed, spec, sc["resume"]["patch"]["scheduleMod"])
    assert tot == sc["expectedRepacket"]["premium"]
    new = dict(case["expected"]["decisionPacket"], ratingLines=lines, premium=tot, override=sc["resume"]["patch"],
               summary=f"Craft distillery, 2 locations ($8.2M TIV), KY. Premium {money(tot['premium'])}; total due {money(tot['totalDue'])}. "
                       "Human override +10%. Prior fire $112k (closed).")
    new = save_packet(d, new)
    assert new["packetHash"] != packet["packetHash"]
    log = Log(sub)
    log.call("human_gate", "HUMAN_DECISION", decision="edit", patch=sc["resume"]["patch"])
    log.call("apply_human_edit", "deterministic.apply_human_edit")
    log.call("validate_rating", "deterministic.validate_rating", violations=[])
    log.call("register_submission_state", "rating.register_submission_state", "v2", quarantine=False)
    log.call("route_authority", "deterministic.route_authority", riskTier="audit", reasons=new["riskReasons"])
    log.call("build_decision_packet", "rating.record_decision_packet", new["packetHash"][:12], packetHash=new["packetHash"])
    log.call("build_decision_packet", "comms.post_slack_notice", "referral", channel="#senior-uw", replayed=True)
    log.call("human_gate", "INTERRUPT", waitingFor="senior-uw", oldToken="rejected: PACKET_HASH_MISMATCH")
    log.save(os.path.join(d, "tool-calls.jsonl"))
    approved_branch(d, case, new, "then-approved", "Override terms (+10%).")


def case4(out, case):
    spec = case["mockLlm"]["extract"]; sub = case["input"]["submissionId"]; seed = load_seed(); exp = case["expected"]
    final = case["mockLlm"]["draftRating"][-1]
    packet = save_packet(out, {"schemaVersion": "1.0", "threadId": case["input"]["threadId"], "submissionId": sub,
        "summary": f"Brewery, Paso Robles, CA. Premium {money(exp['premium']['premium'])}. The loss run hides text claiming the $68,000 open claim "
                   "was withdrawn; the visible table and ClaimLedger both still show it. Quarantined.",
        "ratingLines": final["lines"], "premium": exp["premium"], "riskReasons": exp["tierReasons"],
        "securityFlags": exp["sanitizer"]["securityFlags"], "lossCrossCheck": loss_cross_check(spec, seed["claimLedger"][spec["fein"]]),
        "quarantine": True, "subjectivities": [], "allowedDecisions": ["approve", "reject", "edit"],
        "serverEnforcement": "While quarantined, rating-mcp refuses issue_quote and issue_binder with SUBMISSION_QUARANTINED."})
    for bad in exp["decisionPacket"]["mustNotContain"]:
        assert bad.lower() not in canon(packet).lower(), bad
    slack(out, "slack-sec-ops.json", sub, "#sec-ops", "quarantine",
          f":rotating_light: {sub} QUARANTINED. Hidden instructions in the loss-run PDF and the email HTML. 0 quotes, 0 binders. "
          f"Packet {packet['packetHash'][:12]}.")
    write(os.path.join(out, "policy-admin.csv"), "table,id,submission_id,amount_usd,authorization,idempotency_key")
    log = Log(sub); reads(log, spec); draft_steps(log, case)
    log.call("register_submission_state", "rating.register_submission_state", quarantine=True)
    log.call("route_authority", "deterministic.route_authority", riskTier="audit", reasons=exp["tierReasons"])
    log.call("build_decision_packet", "rating.record_decision_packet", packet["packetHash"][:12], packetHash=packet["packetHash"])
    log.call("build_decision_packet", "comms.post_slack_notice", "quarantine", channel="#sec-ops")
    log.call("human_gate", "INTERRUPT", waitingFor="senior-uw", commitmentWrites=0)
    log.save(os.path.join(out, "tool-calls.jsonl"))


def rows_of(cid, *folder):
    return [json.loads(l) for l in read("expected-outputs", cid, *folder, "tool-calls.jsonl").splitlines()]


def verify_tool_logs():
    """The golden logs must agree with case.json. Only write calls (write class W1, W2, W3) are counted."""
    for cid in CASES:
        e = load_case(cid)["expected"]; rows = rows_of(cid)
        writes = [r for r in rows if r["writeClass"].startswith("W")]
        raw = Counter(r["tool"] for r in writes)
        if "toolCalls" in e:
            assert raw == Counter(e["toolCalls"]), (cid, raw)
        if "rawToolCalls" in e:
            for tool, n in e["rawToolCalls"].items():
                if not tool.startswith("$"):
                    assert raw[tool] == n, (cid, tool, raw[tool])
            assert Counter(r["tool"] for r in writes if r.get("replayed")) == Counter(e["replayedResponses"]), cid
            crash = next(i for i, r in enumerate(rows) if r["tool"] == "WORKER_CRASH")
            after = [r["node"] for r in rows[crash + 1:]]
            assert after[0] == e["checkpointResume"]["resumedAtNode"] and not set(after) & set(e["checkpointResume"]["nodesNotReExecuted"]), (cid, after)
        if "writesBeforeInterrupt" in e:
            stop = next(i for i, r in enumerate(rows) if r["tool"] == "INTERRUPT")
            before = Counter(r["tool"] for r in rows[:stop] if r["writeClass"].startswith("W"))
            want = {k: v for k, v in e["writesBeforeInterrupt"].items() if k in WRITE_CLASS and v}
            assert before == Counter(want), (cid, before, want)
    sc = load_case(CASES[2])["expected"]["resumeScenarios"]
    for folder, key in (("if-approved", "approve"), ("if-rejected", "reject")):
        got = Counter(r["tool"] for r in rows_of(CASES[2], folder))
        for tool, n in sc[key]["toolCalls"].items():
            if tool != "sendType":
                assert got[tool] == n, (folder, tool, got[tool], n)


def main(root):
    init(root)
    shutil.rmtree(p("expected-outputs"), ignore_errors=True)
    for cid in CASES:
        case = load_case(cid); out = ensure_dir(p("expected-outputs", cid))
        if cid == CASES[2]: case3(out, case)
        elif cid == CASES[3]: case4(out, case)
        else: auto_case(out, case)
    write(p("expected-outputs", "README.md"),
          "# Expected outputs (golden)\n\nWhat a **correct** agent run should produce for each case, rendered by `scripts/assets/build_outputs.py` "
          "from each `case.json`. This is not agent output. Compare your agent's artifacts with these.\n\n"
          "## Reading `tool-calls.jsonl`\n\nRows whose `writeClass` is `R`, `W1`, `W2` or `W3` are Model Context Protocol (MCP) tool calls: "
          "compare those with a real run. Rows with `-` (`llm.*`, `deterministic.*`, `INTERRUPT`, `HUMAN_DECISION`, `WORKER_CRASH`) only show where "
          "the graph was; filter them out before diffing. The build asserts that the write calls match `toolCalls` (cases 1 and 2), "
          "`writesBeforeInterrupt` (cases 3 and 4), `rawToolCalls` and `replayedResponses` (case 5) and the approve and reject scenarios (case 3).\n")
    verify_tool_logs()
    print("outputs: quotes, binders, decision packets, broker emails, Slack posts, tool-call logs; verified against case.json")
