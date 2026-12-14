"""Pre-bill printouts: what the time-and-billing system prints for the billing partner. TRUSTED (the firm's own
system of record), and PRIVILEGED (the narratives describe legal work).

Outputs: fixtures/prebills/<PB-ID>.pdf for the 5 case pre-bills, rendered from fellwright.sqlite, so the printout,
the DB and time-entries.json all say the same thing.
"""
import sqlite3
from common import *


def main(root):
    init(root)
    db = sqlite3.connect(p("fixtures", "db", "fellwright.sqlite"))
    for cid in CASES:
        inp = load_case(cid)["input"]; pb = inp["prebillId"]
        m = db.execute("""SELECT m.matter_id, m.name, c.name, c.client_id, t.name, b.budget_remaining, o.ocg_id
                          FROM matters m JOIN clients c USING (client_id) JOIN timekeepers t ON t.timekeeper_id = m.billing_partner
                          JOIN matter_budgets b USING (matter_id) JOIN ocgs o ON o.client_id = c.client_id AND o.status = 'VERIFIED'
                          WHERE m.matter_id = ?""", (inp["matterId"],)).fetchone()
        rows = [["Entry", "Date", "Timekeeper", "Class", "Hours", "Std rate", "Std value", "UTBMS", "Narrative"]]
        hrs = D(0); val = D(0)
        for e, d, tk, name, cls, h, rate, code, narr in db.execute(
                """SELECT e.entry_id, e.entry_date, e.timekeeper_id, t.name, t.class, e.hours, t.standard_rate, e.utbms, e.narrative
                   FROM time_entries e JOIN timekeepers t USING (timekeeper_id) WHERE prebill_id = ? ORDER BY e.rowid""", (pb,)):
            v = r2(dec(h) * dec(rate)); hrs += dec(h); val += v
            rows.append([e, d, f"{name} ({tk})", cls[:4], f"{h:.1f}", money(rate), money(v), code, Paragraph(esc(narr), S["small"])])
        exp = db.execute("SELECT entry_id, entry_date, utbms, amount, narrative, receipt, preapproved FROM expenses WHERE prebill_id = ?", (pb,)).fetchall()
        st = [Paragraph(FIRM["name"], S["sansb"]), Paragraph(f"Pre-bill {pb}", S["sanst"]),
              Paragraph(esc(f"{m[2]} ({m[3]})  |  {m[0]} {m[1]}  |  Billing partner {m[4]}  |  Period November 2026"), S["small"]),
              Paragraph(esc(f"Verified OCG on file: {m[6]}  |  Matter budget remaining: {money(m[5])}  |  Status: PENDING_REVIEW"), S["small"]),
              Spacer(1, 8), Paragraph("Time", S["sansh"]),
              table(rows, [0.42 * inch, 0.72 * inch, 1.15 * inch, 0.4 * inch, 0.42 * inch, 0.6 * inch, 0.72 * inch, 0.45 * inch, 1.85 * inch],
                    size=7, align_right_cols=(4, 5, 6)),
              Paragraph(esc(f"Total recorded: {hrs:.1f} hours, {money(val)} at standard rates (before OCG caps and write-offs)."), S["small"])]
        if exp:
            st += [Paragraph("Expenses", S["sansh"]),
                   table([["Entry", "Date", "UTBMS", "Amount", "Description", "Receipt", "Client pre-approval"]] +
                         [[a, b, c, money(d), Paragraph(esc(e), S["small"]), f or "-", "yes" if g else "NO"] for a, b, c, d, e, f, g in exp],
                         [0.42 * inch, 0.72 * inch, 0.45 * inch, 0.75 * inch, 2.0 * inch, 1.3 * inch, 1.05 * inch], size=7.5, align_right_cols=(3,))]
        st += [Spacer(1, 12), Paragraph("Pre-bill only. Not an invoice. Billing partner review required before release (policy BP-FQ-2026).", S["small"])]
        build_pdf(p("fixtures", "prebills", f"{pb}.pdf"), st, f"PRE-BILL {pb}", privileged=True)
    db.close()
    print(f"prebills: {len(CASES)} pre-bill printouts rendered from the DB")


if __name__ == "__main__":
    import sys; main(sys.argv[1])
