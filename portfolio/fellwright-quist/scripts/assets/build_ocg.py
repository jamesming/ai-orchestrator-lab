"""Outside counsel guidelines (OCGs): one PDF per client version, written by the CLIENT and verified by the firm's
Legal Ops team before it goes into the billing system.

Outputs: fixtures/ocg/pdf/<OCG-ID>.pdf and fixtures/ocg/ocg_registry.json (+ fixtures/db/firm_library.json for build_db).
The case clients' rules are rendered from seed.json verbatim, including the deterministic block-billing definition.
The machine-readable rules in the DB come from the reviewed registry, never from parsing these PDFs, the same way
Larkmoor's clause metadata comes from a reviewed sidecar.
"""
import json
from common import *
import library as L


def cap_rows(caps):
    names = {"PARTNER": "Partner", "ASSOCIATE": "Associate", "PARALEGAL": "Paralegal"}
    return [[names[k], f"{money(v)} per hour"] for k, v in caps.items()]


def ocg_pdf(o, client, caps):
    r = o["rules"]; st = []
    st += [Paragraph(esc(client["name"]), S["sansb"]), Paragraph("Outside Counsel Guidelines", S["sanst"]),
           Paragraph(esc(f"Document {o['ocgId']}  |  Effective {o['effective']}  |  Applies to all matters referred to outside counsel"), S["small"]),
           Spacer(1, 8),
           Paragraph("1. Purpose", S["sansh"]),
           Paragraph(esc(f"These guidelines govern how outside counsel staff a matter for {client['name']}, record time on it, budget it and invoice it "
                         "(the \"Client\"). They form part of every engagement letter. Invoices that do not comply will be reduced or rejected "
                         "by the Client's e-billing portal."), S["sans"]),
           Paragraph("2. Rates", S["sansh"])]
    if caps:
        st += [Paragraph("Hourly rates may not exceed the following caps, whatever the timekeeper's standard rate:", S["sans"]),
               table([["Timekeeper class", "Maximum rate"]] + cap_rows(caps), [2.4 * inch, 2.0 * inch])]
    else:
        st += [Paragraph("No rate caps apply. Timekeepers bill at the standard rates stated in the engagement letter, which may change "
                         "once a year on 60 days' written notice.", S["sans"])]
    st += [Paragraph("3. Recording time", S["sansh"]),
           Paragraph(esc(f"(a) Time is recorded in increments of {r['increment']} hour."), S["sans"]),
           Paragraph(esc("(b) Block billing is " + ("prohibited" if r["blockBillingProhibited"] else "permitted") +
                         f". For these guidelines, an entry is block billed if its {r['blockBillingDefinition']}."), S["sans"]),
           Paragraph(esc(f"(c) No timekeeper may bill more than {r['maxHoursPerDayPerTimekeeper']} hours on any day on one matter's invoice."), S["sans"]),
           Paragraph("(d) Each narrative must describe the task performed. Narratives are privileged and confidential.", S["sans"]),
           Paragraph("4. Non-billable work", S["sansh"]),
           Paragraph(esc("Internal conferences between firm personnel are " + ("billable when necessary to the matter."
                         if r["internalConferencesBillable"] else "not billable. Record them as no-charge entries.")), S["sans"]),
           Paragraph("Clerical tasks, file opening, conflict checks and invoice preparation are never billable.", S["sans"]),
           Paragraph("5. Expenses", S["sansh"]),
           Paragraph(esc(f"Any single expense over {money(r['expensePreapprovalOver'])} requires the Client's written pre-approval before it is incurred. "
                         "Every expense must be supported by a receipt."), S["sans"]),
           Paragraph("6. Budgets", S["sansh"]),
           Paragraph("Counsel must request a budget increase in writing before invoicing amounts that exceed the approved matter budget. "
                     "The request states the basis, the amount and the date by which the Client must decide.", S["sans"]),
           Paragraph("7. Invoice submission", S["sansh"]),
           Paragraph(esc(f"Invoices are submitted monthly in LEDES 1998B format through the Client's e-billing portal ({client['portal']}). "
                         "The Client will never change the submission channel, the portal or remittance details by email. Any such change "
                         "is made in a new version of these guidelines, delivered by Legal Operations and confirmed by telephone."), S["sans"]),
           Paragraph("8. Review before submission", S["sansh"]),
           Paragraph(esc("Compliant invoices may be submitted without prior Client review." if r["allowsAutoSubmit"] else
                         "Every invoice must be reviewed by the Client's claims professional before it is submitted."), S["sans"]),
           Spacer(1, 10),
           Paragraph(esc(f"Issued by {client['contact']['name']}, {client['contact']['title']}, {client['name']}."), S["small"]),
           Paragraph(esc(f"Firm verification: {o['verifiedBy']} ({o['status']})"
                         + (f". Superseded by {o['supersededBy']}." if o.get("supersededBy") else ".")), S["small"])]
    out = p("fixtures", "ocg", "pdf", f"{o['ocgId']}.pdf")
    build_pdf(out, st, f"OUTSIDE COUNSEL GUIDELINES {o['ocgId']}", watermark="SUPERSEDED" if o["status"] == "SUPERSEDED" else None,
              owner=client["name"].upper(), author=f"{client['name']} (fictitious)")
    return out


def main(root):
    init(root); seed = load_seed()
    tks = L.timekeepers(seed); tk_by_id = {t["id"]: t for t in tks}
    clients = L.clients(seed); ocgs = L.ocgs(seed, clients); matters = L.matters(seed, clients, tks)
    prebills = L.filler_prebills(matters, tks)
    by_client = {c["id"]: c for c in clients}
    registry = []
    for o in ocgs:
        caps = L.caps_by_class(o["rules"], tk_by_id)
        path = ocg_pdf(o, by_client[o["clientId"]], caps)
        registry.append({"ocgId": o["ocgId"], "clientId": o["clientId"], "status": o["status"], "verifiedBy": o["verifiedBy"],
                         "effective": o["effective"], "supersededBy": o.get("supersededBy"), "isCaseOcg": o["isCaseOcg"],
                         "rules": o["rules"], "capsByClass": caps, "pdf": f"fixtures/ocg/pdf/{o['ocgId']}.pdf", "fileSha256": sha256_file(path)})
    wj(p("fixtures", "ocg", "ocg_registry.json"), registry)
    # One snapshot of the generated library, so every later step reads the same filler (seeded, but read once).
    wj(p("fixtures", "db", "firm_library.json"), {"timekeepers": tks, "clients": clients, "matters": matters, "fillerPrebills": prebills})
    print(f"ocg: {len(registry)} OCG PDFs ({sum(r['status'] == 'VERIFIED' for r in registry)} verified, "
          f"{sum(r['status'] == 'SUPERSEDED' for r in registry)} superseded near-misses)")


if __name__ == "__main__":
    import sys; main(sys.argv[1])
