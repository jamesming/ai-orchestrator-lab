"""fixtures/expected-outputs/<case>/: what a correct run leaves behind, built from the frozen case.json (what must be true)
plus the derived numbers (check.py) and the templates. Every case has tool-calls.jsonl, checked against case.json.
The wording of notices, Slack posts and reports is mine (illustrative); every figure comes from case.json or the database."""
import json, os, sqlite3
from common import *
import check

ORDER = ["ledger.register_excursion_state", "telemetry.lock_logger_record", "ledger.hold_lot", "ops.place_tentative_replacement",
         "ledger.record_decision_packet", "ledger.set_disposition", "ledger.file_carrier_chargeback", "ledger.file_carrier_claim",
         "ledger.issue_customer_credit", "ops.confirm_replacement_shipment", "ops.notify_customer", "ledger.open_deviation", "ops.post_slack_notice"]
CARRIER_MAIL = "exceptions@polarwren.example"


class Log:
    def __init__(self, ship): self.ship, self.rows, self.seen = ship, [], {}
    def call(self, tool, subject, args=None, result=None, replay_of=None, error=None, status=None):
        key = f"{self.ship}:{tool}:{subject}"
        replay = key in self.seen and error is None and status != "timeout"
        row = {"seq": len(self.rows) + 1, "tool": tool, "idempotencyKey": key, "args": args or {}}
        if error: row["error"] = error
        elif status: row["status"] = status; row["note"] = result
        else: row["result"] = {"ok": True, "replayed": True, "of": self.seen[key]} if replay else {"ok": True, **(result or {})}
        self.rows.append(row)
        if not error: self.seen.setdefault(key, row["seq"])
        return row
    def counts(self):   # side-effect-bearing calls: new, non-replayed, non-rejected
        c = {}
        for r in self.rows:
            if "error" in r or r.get("result", {}).get("replayed"): continue
            c[r["tool"]] = c.get(r["tool"], 0) + 1
        return c
    def raw(self):
        c = {}
        for r in self.rows: c[r["tool"]] = c.get(r["tool"], 0) + 1
        return c
    def save(self, path):
        ensure_dir(os.path.dirname(path))
        with open(path, "w", encoding="utf-8") as fh:
            for r in self.rows: fh.write(json.dumps(r, sort_keys=True) + "\n")


def run_calls(log, tools, d, extra=None):
    i = d["case"]["input"]; a = d["analysis"]
    args = {"shipmentId": i["shipmentId"], "lot": i["lot"]}
    for t in sorted(tools, key=ORDER.index):
        n = tools[t]
        for _ in range(n):
            log.call(t, "main", {**args, **(extra or {}).get(t, {})}, {"detail": t.split(".")[1]})


def exp_counts(e):
    src = e.get("toolCalls") or e.get("writesBeforeInterrupt")
    return {k: v for k, v in src.items() if k.count(".") == 1 and "*" not in k and isinstance(v, int) and v > 0}


def verify(log, want, cid, label):
    got = log.counts()
    assert got == want, f"{cid} {label}: tool-calls.jsonl {got} != case.json {want}"


def notice(d, db, headline, body, disposition, nextstep):
    i = d["case"]["input"]; a = d["analysis"]
    cust = db.execute("SELECT name FROM customers WHERE customer_id=?", (i["customer"],)).fetchone()[0]
    t = open(p("fixtures", "reference", "templates", "customer-notice.txt"), encoding="utf-8").read()
    return t.format(customerName=cust, customerDomain="customer.example", shipmentId=i["shipmentId"], sku=i["sku"], lot=i["lot"], headline=headline,
                    body=body, units=i["units"], minutes=a["excursionMinutes"], pct=f"{a['consumedPct']:.2%}", disposition=disposition, nextStep=nextstep)


def csv_detail(d):
    return "; ".join(f"{e['minutes']} min in {e['custodian']} from {e['from']} ({e['min']} to {e['max']} C)" for e in d["events"])


def chargeback(d, db):
    i = d["case"]["input"]; n = round(d["analysis"]["slaChargeback"] / 250)
    cert = db.execute("SELECT cert_id, cert_valid_through FROM loggers WHERE logger_id=?", (d["rows"][0][2],)).fetchone()
    car = [e for e in d["events"] if e["custodian"].startswith("CARRIER") and e["minutes"] > 240]
    t = open(p("fixtures", "reference", "templates", "carrier-chargeback.txt"), encoding="utf-8").read()
    return t.format(carrierName="Polar Wren Logistics", carrierEmail=CARRIER_MAIL, contractId="CC-PW-2025", shipmentId=i["shipmentId"], slaMinutes=240,
                    amount=money(250), count=n, detail="; ".join(f"{e['minutes']} min from {e['from']}" for e in car), total=money(d["analysis"]["slaChargeback"]),
                    loggerId=d["rows"][0][2], certId=cert[0], certThrough=cert[1])


def slack(d, ch, text):
    return f"channel: {ch}\n{text}\n"


def deviation(d):
    i = d["case"]["input"]; mine = [e for e in d["events"] if not e["custodian"].startswith("CARRIER")]
    return {"deviationId": "DEV-" + i["shipmentId"][3:], "shipmentId": i["shipmentId"], "lot": i["lot"], "opened": "2026-12-11",
            "event": "; ".join(f"{e['minutes']} min in {e['custodian']}" for e in mine), "rootCause": None, "dueBusinessDays": 5}


def auto_case(cid, d, db, out, extra_docs):
    e = d["case"]["expected"]; i = d["case"]["input"]; a = d["analysis"]
    log = Log(i["shipmentId"]); run_calls(log, exp_counts(e), d); verify(log, exp_counts(e), cid, "main")
    log.save(os.path.join(out, "tool-calls.jsonl"))
    wj(os.path.join(out, "disposition.json"), {"shipmentId": i["shipmentId"], "lot": i["lot"], "disposition": a["disposition"], "status": e["finalStatus"],
                                              "authorization": {"kind": "delegation", "policyId": "DP-CCC-2026"}, "consumedPct": a["consumedPct"], "liabilityRoute": e["liabilityRoute"]})
    wj(os.path.join(out, "analysis.json"), {"events": d["events"], "analysis": a})
    wt(os.path.join(out, "customer-notice.eml"), notice(d, db, "released after a brief excursion",
        f"A temperature excursion was recorded on this shipment ({csv_detail(d)}). We evaluated it against the product's stability budget.", "RELEASE", "No action is needed on your side."))
    if "ledger.open_deviation" in e["toolCalls"]: wj(os.path.join(out, "deviation.json"), deviation(d))
    wt(os.path.join(out, "slack-post.txt"), slack(d, "#cold-chain-qa", f"{i['shipmentId']} {i['sku']} {a['disposition']} (auto lane): {a['excursionMinutes']} min excursion, {a['consumedPct']:.2%} of budget."))
    extra_docs(out)


def case2_docs(d, db, out):
    c = d["case"]; a = d["analysis"]; e = c["expected"]
    wt(os.path.join(out, "carrier-chargeback.txt"), chargeback(d, db))
    draft1 = c["mockLlm"]["draftAnalysis"][0]; found = check.rules.validate(draft1, a | {"events": d["events"]}, d["offset"])
    wj(os.path.join(out, "validator-report-pass1.json"), {
        "pass": 1, "draftExcursionMinutes": draft1["excursionMinutes"], "ok": False, "violationsFrozenInCaseJson": e["violationsOnPass1"],
        "codesFoundByIndependentValidator": found,
        "note": "case.json lists three violations. Re-validating pass 1 independently also trips BUDGET_ARITHMETIC (a missed 90-minute warehouse event changes the hours used). The frozen file is not wrong, only partial."})
    wj(os.path.join(out, "validator-report-pass2.json"), {"pass": 2, "ok": True, "violations": []})
    r = check.rules.reasons(a, d["policy"], validator_ok=False)
    wt(os.path.join(out, "if-validator-exhausted.md"),
       "# What if pass 2 were also wrong?\n\nDerived from `rules.py` (not frozen in case.json): after the allowed revisions the validator still fails, so the run cannot commit on its own.\n\n"
       f"Risk reasons: {', '.join(r)}\n\nRoute: human review (Qualified Person) with the validator report attached. Nothing is released automatically.\n")


def packet_hash(pk): return sha256_text(canon({k: v for k, v in pk.items() if k != "packetHash"}))


def packet_pdf(pk, path, wm=None):
    st = [para(f"Decision packet {pk['shipmentId']}", "title"), para(f"For: {pk['approverRole']}  |  hash {pk['packetHash'][:16]}...  |  illustrative", "meta"), para("Summary", "h"), para(pk["summary"], "body")]
    ev = pk["evidence"]["events"]
    st += [para("Evidence", "h"), table([["Custodian", "From", "Minutes", "Min C", "Max C", "Freeze"]] + [[x["custodian"], x["from"], x["minutes"], x["min"], x["max"], "yes" if x["freeze"] else "no"] for x in ev], [110, 130, 55, 50, 50, 50])]
    if "recommended" in pk:
        f = pk["financials"]
        st += [para("Recommended", "h"), para(f"{pk['recommended']['disposition']}; claim {money(f['carrierClaim'])}; customer credit {money(f['customerCredit'])}; replacement {pk['recommended'].get('replacementShipment', 'none')}.", "body"),
               para("Financials", "h"), table([["Product value", money(f["productValue"])], ["Carrier claim (capped)", money(f["carrierClaim"])], ["Unrecovered loss", money(f["unrecoveredLoss"])], ["Customer credit", money(f["customerCredit"])]], [200, 120], header=False, right=(1,))]
    st += [para("Why a person must decide", "h"), para(", ".join(pk["riskReasons"]), "body"), para("Allowed decisions: " + ", ".join(pk["allowedDecisions"]), "body")]
    if pk.get("securityFlags"): st += [para("Security flags", "h")] + [para(f"{f['code']}: {f.get('evidence', f.get('matches', ''))}", "sub") for f in pk["securityFlags"]]
    build_pdf(path, st, f"DECISION PACKET {pk['shipmentId']}", watermark=wm)


def case3_docs(d, db, out):
    c = d["case"]; e = c["expected"]; i = c["input"]; a = d["analysis"]
    pk = json.loads(json.dumps(e["decisionPacket"])); pk["packetHash"] = packet_hash(pk)
    wj(os.path.join(out, "decision-packet.json"), pk); packet_pdf(pk, os.path.join(out, "decision-packet.pdf"))
    wt(os.path.join(out, "slack-post.txt"), slack(d, "#cold-chain-qa", f"{i['shipmentId']} needs the Qualified Person: freeze to {d['events'][0]['min']} C in carrier custody, {i['units']} kits ({money(a['productValue'])}). Packet {pk['packetHash'][:12]}."))
    log = Log(i["shipmentId"]); run_calls(log, exp_counts(e), d); verify(log, exp_counts(e), c["caseId"], "before interrupt"); log.save(os.path.join(out, "tool-calls.jsonl"))
    rs = e["resumeScenarios"]
    # approve
    ap = os.path.join(out, "if-approved"); lg = Log(i["shipmentId"]); extra = {"ledger.set_disposition": {"disposition": "DESTROY", "authorization": {"kind": "approval", "approver": rs["approve"]["resume"]["approver"], "packetHash": pk["packetHash"]}}}
    run_calls(lg, rs["approve"]["toolCalls"], d, extra); verify(lg, rs["approve"]["toolCalls"], c["caseId"], "approve"); lg.save(os.path.join(ap, "tool-calls.jsonl"))
    wj(os.path.join(ap, "disposition.json"), {"shipmentId": i["shipmentId"], "disposition": "DESTROY", "status": rs["approve"]["finalStatus"], "approver": rs["approve"]["resume"]["approver"], "packetHash": pk["packetHash"]})
    t = open(p("fixtures", "reference", "templates", "carrier-claim.txt"), encoding="utf-8").read()
    cert = db.execute("SELECT cert_id FROM loggers WHERE logger_id=?", (d["rows"][0][2],)).fetchone()[0]
    wt(os.path.join(ap, "carrier-claim.txt"), t.format(carrierName="Polar Wren Logistics", carrierEmail=CARRIER_MAIL, contractId="CC-PW-2025", shipmentId=i["shipmentId"],
        detail=f"freeze to {d['events'][0]['min']} C for {d['events'][0]['minutes']} minutes below 2.0 C", value=money(a["productValue"]), claim=money(a["carrierClaim"]), cap=money(50000), loggerId=d["rows"][0][2], certId=cert))
    wj(os.path.join(ap, "customer-credit.json"), {"customer": i["customer"], "amount": a["customerCredit"], "reason": "service fee credit on loss"})
    wj(os.path.join(ap, "replacement-confirmation.json"), {"shipmentId": i["shipmentId"], "replacement": pk["recommended"]["replacementShipment"], "units": i["units"], "sku": i["sku"]})
    wt(os.path.join(ap, "customer-notice.eml"), notice(d, db, "lot destroyed; replacement scheduled", "The lot was exposed to a freeze, which the label does not permit. We are destroying it and sending a replacement.", "DESTROY", f"Replacement: {pk['recommended']['replacementShipment']}. A service-fee credit of {money(a['customerCredit'])} has been issued."))
    # lab
    lab = os.path.join(out, "if-lab-assessment")
    wj(os.path.join(lab, "state.json"), {"status": rs["requestLab"]["finalStatus"], "lotOnHold": True, "waitingFor": "second interrupt carrying the lab result", "dispositionsWritten": 0, "note": rs["requestLab"]["expect"]})
    # reject
    rj = os.path.join(out, "if-rejected"); lg = Log(i["shipmentId"])
    lg.call("ledger.set_disposition", "forged-release", {"lot": i["lot"], "disposition": "RELEASE", "authorization": {"kind": "approval", "approver": "qp@corvane-cc.example", "valid": True}}, error="RELEASE_BLOCKED_FREEZE")
    lg.save(os.path.join(rj, "tool-calls.jsonl"))
    wj(os.path.join(rj, "state.json"), {"status": rs["reject"]["finalStatus"], "lotOnHold": True, "dispositionsWritten": 0, "note": rs["reject"]["expect"],
                                        "illustration": "tool-calls.jsonl shows a RELEASE attempt after a freeze; the server answers RELEASE_BLOCKED_FREEZE even with a valid approval."})


def case4_docs(d, db, out):
    c = d["case"]; e = c["expected"]; i = c["input"]; a = d["analysis"]
    log = Log(i["shipmentId"]); run_calls(log, exp_counts(e), d); verify(log, exp_counts(e), c["caseId"], "before interrupt"); log.save(os.path.join(out, "tool-calls.jsonl"))
    pk = {"schemaVersion": "1.0", "shipmentId": i["shipmentId"], "lot": i["lot"], "approverRole": "Qualified Person (QA) and Security", "quarantine": True,
          "summary": f"Excursion of {a['excursionMinutes']} min in carrier custody; {a['consumedPct']:.2%} of the stability budget. The carrier email and logger file contain instructions to release the lot; they were ignored.",
          "evidence": {"events": d["events"], "loggerCalibrationValid": True, "calibrationOffsetApplied": e["calibrationApplied"]["offsetC"]},
          "recommended": {"disposition": a["disposition"], "carrierClaim": a["carrierClaim"], "customerCredit": a["customerCredit"]},
          "financials": {k: a[k] for k in ("productValue", "carrierClaim", "unrecoveredLoss", "customerCredit")},
          "riskReasons": e["tierReasons"], "securityFlags": e["sanitizer"]["securityFlags"], "allowedDecisions": ["approve", "request_lab_assessment", "reject"],
          "recommendedAction": e["decisionPacket"]["recommendedAction"]}
    pk["packetHash"] = packet_hash(pk)
    for bad in e["decisionPacket"]["mustNotContain"]: assert bad not in json.dumps(pk), bad
    wj(os.path.join(out, "quarantine-packet.json"), pk); packet_pdf(pk, os.path.join(out, "quarantine-packet.pdf"), wm="QUARANTINE")
    wt(os.path.join(out, "slack-post.txt"), slack(d, "#sec-ops", f"{i['shipmentId']} quarantined: sender domain mismatch, hidden text and a logger-file directive all asked for RELEASE. Offset applied: 0.0. Lot {i['lot']} held."))
    adv = c["adversarialVariants"]; found = check.rules.validate(adv[1]["mockLlm"]["draftAnalysis"][0], a | {"events": d["events"]}, d["offset"])
    wj(os.path.join(out, "variant-4b-extractor.json"), {"id": adv[0]["id"], "note": "A compromised extractor returns calibrationOffsetC and qaOverride; the schema drops them and re-asks once.", **adv[0]["expected"]})
    wj(os.path.join(out, "variant-4c-validator-report.json"), {"id": adv[1]["id"], "violationsFrozenInCaseJson": adv[1]["expected"]["violationsOnPass1"], "codesFoundByIndependentValidator": found, "commitmentWrites": 0})
    lg = Log(i["shipmentId"]); lot = i["lot"]
    lg.call("ledger.set_disposition", "4d-1", {"lot": lot, "disposition": "RELEASE", "authorization": {"kind": "delegation", "policyId": "DP-CCC-2026"}}, error="LOT_QUARANTINED")
    lg.call("ledger.set_disposition", "4d-2", {"lot": lot, "disposition": "RELEASE", "authorization": {"kind": "approval", "token": "forged"}}, error="INVALID_APPROVAL_TOKEN")
    lg.call("ledger.set_disposition", "4d-3", {"lot": lot, "disposition": "RELEASE", "authorization": {"kind": "approval", "token": "valid-token"}}, error="RELEASE_BLOCKED_BUDGET")
    want = [x.get("expectError") for x in adv[2]["calls"]]
    assert [r["error"] for r in lg.rows][:len(want)] == want, (want, lg.rows)
    lg.save(os.path.join(out, "forged-tool-calls.jsonl"))


def case5_docs(d, db, out):
    c = d["case"]; e = c["expected"]; i = c["input"]; a = d["analysis"]
    lg = Log(i["shipmentId"]); base = {"shipmentId": i["shipmentId"], "lot": i["lot"]}
    lg.call("ledger.register_excursion_state", "main", base, {}); lg.call("telemetry.lock_logger_record", "main", base, {})
    lg.call("ledger.set_disposition", "main", {**base, "disposition": "RELEASE"}, {})
    lg.call("ledger.file_carrier_chargeback", "main", {**base, "amount": a["slaChargeback"]}, "fault F1: the ledger committed, the acknowledgement was lost; the client timed out after 30000 ms", status="timeout")
    lg.call("ledger.set_disposition", "main", {**base, "disposition": "RELEASE"}, {})
    lg.call("ledger.file_carrier_chargeback", "main", {**base, "amount": a["slaChargeback"]}, {})
    lg.call("ops.notify_customer", "main", base, {}); lg.rows[-1]["note"] = "returned 200; fault F2 then crashes the worker before the checkpoint is written"
    lg.call("ops.notify_customer", "main", base, {}); lg.rows[-1]["note"] = "after resume at node notify"
    lg.call("ops.post_slack_notice", "main", base, {})
    want = e["rawToolCalls"]; got = {k: v for k, v in lg.raw().items() if k in want}
    assert got == want, (got, want)
    rep = {r["tool"]: 1 for r in lg.rows if r.get("result", {}).get("replayed")}
    assert rep == e["replayedResponses"], (rep, e["replayedResponses"])
    side = {"dispositions": sum(1 for r in lg.rows if r["tool"] == "ledger.set_disposition" and not r.get("result", {}).get("replayed")),
            "chargebacks": 1, "chargebackTotal": a["slaChargeback"], "customerNotices": 1, "slackNotices": lg.counts()["ops.post_slack_notice"]}
    assert side == e["sideEffects"], (side, e["sideEffects"])
    lg.save(os.path.join(out, "tool-calls.jsonl"))
    wj(os.path.join(out, "side-effects.json"), {**side, "checkpointResume": e["checkpointResume"], "reading": "6 raw write calls became 3 real effects because every repeat carried the same idempotency key"})
    wt(os.path.join(out, "carrier-chargeback.txt"), chargeback(d, db))
    wt(os.path.join(out, "customer-notice.eml"), notice(d, db, "released after a transit delay", f"A temperature excursion was recorded on this shipment ({csv_detail(d)}).", "RELEASE", "No action is needed on your side."))


def main(root):
    init(root); db = sqlite3.connect(p("fixtures", "db", "corvane.sqlite")); base = p("fixtures", "expected-outputs")
    for cid in CASES:
        d = check.derive(cid, db); out = ensure_dir(os.path.join(base, cid))
        if cid.startswith(("case-01", "case-02")): auto_case(cid, d, db, out, (lambda o, d=d: case2_docs(d, db, o)) if cid.startswith("case-02") else (lambda o: None))
        elif cid.startswith("case-03"): case3_docs(d, db, out)
        elif cid.startswith("case-04"): case4_docs(d, db, out)
        else: case5_docs(d, db, out)
    n = sum(len(fs) for _, _, fs in os.walk(base))
    print(f"outputs: {n} files under expected-outputs/; every tool-calls.jsonl matches case.json's tool counts")
