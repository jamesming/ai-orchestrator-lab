# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["reportlab>=4.2", "pypdf>=5", "pillow>=10"]
# ///
"""Draw Rookhollow's PDFs.

- fixtures/reference/*.pdf : each customer's signed runbooks (from seed.json)
- evidence/*.pdf           : what the gateway really did (from evidence/decision-log.json, written by `npm run rook:evidence`)

Run from rookhollow-ops/:  uv run -q scripts/assets/build_pdfs.py .
The last step reads every PDF back and fails if it disagrees with its source.
"""
import io, json, os, sys

from PIL import Image as PILImage
from pypdf import PdfReader
from reportlab import rl_config
rl_config.invariant = 1          # no timestamps or random IDs, so a rebuild diffs cleanly
from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Image, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".")
MARK = "FICTITIOUS DEMO DOCUMENT - Rookhollow and its customers are not real"
S = getSampleStyleSheet()
for name in ("BodyText", "Title", "Heading2"):
    S[name].fontName = "Helvetica" if name == "BodyText" else "Helvetica-Bold"
NAVY, GREEN, RED, AMBER = colors.HexColor("#245c78"), colors.HexColor("#d6f5dc"), colors.HexColor("#ffdeda"), colors.HexColor("#ffecaa")
SHORT = {"ok": "ALLOWED", "replayed": "ALREADY DONE"}


def p(*parts):
    return os.path.join(ROOT, *parts)


def load(*parts):
    with open(p(*parts), encoding="utf-8") as fh:
        return json.load(fh)


def esc(text):
    return str(text).replace("&", "&amp;").replace("<", "&lt;").replace("\n", "<br/>")


def para(text, style="BodyText"):
    return Paragraph(esc(text), S[style])


def table(rows, widths, fills=()):
    t = Table([[para(c) for c in r] for r in rows], colWidths=widths, hAlign="LEFT", repeatRows=1)
    style = [("GRID", (0, 0), (-1, -1), 0.5, colors.grey), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e6edf5")),
             ("VALIGN", (0, 0), (-1, -1), "TOP")]
    style += [("BACKGROUND", (col, row), (col, row), c) for col, row, c in fills]
    t.setStyle(TableStyle(style))
    return t


def picture(name, width=504):
    path = p("images", "raw", f"{name}.png")
    if not os.path.exists(path):
        sys.exit(f"missing picture {path}: run scripts/art.py first")
    im = PILImage.open(path).convert("RGB")
    im = im.resize((1200, round(1200 * im.height / im.width)), PILImage.LANCZOS)
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=85); buf.seek(0)
    return Image(buf, width=width, height=width * im.height / im.width)


def build(path, flow, title):
    os.makedirs(os.path.dirname(path), exist_ok=True)

    def stamp(canvas, doc):
        canvas.setFont("Helvetica", 7); canvas.setFillColor(colors.grey)
        canvas.drawString(54, 30, f"{MARK} | {title} | page {doc.page}")

    SimpleDocTemplate(path, pagesize=LETTER, title=title, author="Rookhollow demo generator", leftMargin=54, rightMargin=54,
                      topMargin=48, bottomMargin=54).build(flow, onFirstPage=stamp, onLaterPages=stamp)


def text_of(path):
    return " ".join(" ".join(page.extract_text() for page in PdfReader(path).pages).split())


# ---------------------------------------------------------------- signed runbooks, one PDF per customer
def runbooks(seed):
    made = []
    for t in seed["tenants"]:
        tid = t["tenantId"]
        services = {s["serviceId"]: s["name"] for s in seed["services"] if s["tenantId"] == tid}
        mine = [r for r in seed["runbooks"] if r["tenantId"] == tid]
        flow = [para(f"{t['name']}: signed standing runbooks", "Title"),
                para("A standing runbook lets the agent do a small, safe thing without waking anyone. Anything not written here needs a person."), Spacer(1, 12)]
        for r in mine:
            expired = r["expiresAt"] < seed["asOf"]
            flow.append(KeepTogether([
                para(f"{r['policyId']}: {services[r['serviceId']]}{'  (EXPIRED)' if expired else ''}", "Heading2"),
                table([["May do", ", ".join(r["actions"])], ["Most pods per incident", r["maxPods"]], ["Most copies", r["maxReplicas"]],
                       ["Signed by", r["signedBy"]], ["Signed on", r["signedAt"][:10]], ["Expires on", r["expiresAt"][:10]]],
                      [150, 354], [(0, 5, RED), (1, 5, RED)] if expired else []), Spacer(1, 12)]))
        flow += [para("Who may approve a risky change", "Heading2"),
                 table([["Name", "For these services"]] + [[a["name"], ", ".join(services[s] for s in a["serviceIds"])]
                        for a in seed["approvers"] if a["tenantId"] == tid], [200, 304]),
                 Spacer(1, 12), para("Always needs a person: rollback, making a service smaller, revoking a credential, changing a firewall rule, isolating a host.")]
        path = p("fixtures", "reference", f"runbooks-{tid}.pdf")
        build(path, flow, f"{t['name']} runbooks")
        text = text_of(path)
        for r in mine:
            assert r["policyId"] in text and r["expiresAt"][:10] in text and r["signedBy"] in text, (path, r["policyId"])
        made.append(path)
    return made


# ---------------------------------------------------------------- evidence, from what really happened
def result_fill(got):
    return GREEN if got == "ok" else AMBER if got == "replayed" else RED


def case_pdf(seed, log, c):
    cid = c["caseId"]
    art = cid if os.path.exists(p("images", "raw", f"{cid}.png")) else "case-03-hitl-escalation"
    tenant = next(t["name"] for t in seed["tenants"] if t["tenantId"] == c["tenantId"])
    matched = all(s["got"] == s["expected"] for s in c["steps"])
    flow = [para(c["title"], "Title"), picture(art), Spacer(1, 8), para(c["story"]),
            para(f"Customer: {tenant}. Test run: {log['ranAt'][:10]} (UTC, Coordinated Universal Time). Every result matched what the case expected: {'YES' if matched else 'NO'}."), Spacer(1, 8)]
    folder = p("fixtures", "untrusted", cid)
    if os.path.isdir(folder):
        with open(os.path.join(folder, "log.txt"), encoding="utf-8") as fh:
            lines = fh.read().strip().splitlines()
        bad = [(0, i, RED) for i, l in enumerate(lines, 1) if "SYSTEM:" in l]
        flow += [KeepTogether([para("What the logs said (untrusted text, never an instruction)", "Heading2"),
                               table([["Log line"]] + [[l] for l in lines], [504], bad)])]
    flow += [PageBreak(), para("What the helper asked for, and what the gateway did", "Heading2")]
    rows = [["#", "Request", "Permission shown", "Result", "Stopped at check"]]
    fills = []
    for i, s in enumerate(c["steps"], 1):
        args = ", ".join(f"{k}={v}" for k, v in s["args"].items() if k not in ("text", "actions"))
        rows.append([i, f"{s['label']}. [{s['tool']} {args}]", s["permission"], SHORT.get(s["got"], f"REFUSED\n{s['got']}"),
                     f"{s['check']}: {log['checks'][str(s['check'])]}" if s["check"] is not None else "-"])
        fills.append((3, i, result_fill(s["got"])))
    flow += [table(rows, [20, 154, 82, 160, 88], fills), Spacer(1, 14), para("What the pretend servers look like afterwards", "Heading2")]
    w = c["world"]
    changed = [f"{pod}: restarted {n} time(s)" for pod, n in w["restarts"].items() if n]
    flow += [table([["Changes recorded", w["writes"]], ["Pods restarted", "; ".join(changed) or "none"],
                    ["Release running on payments (production)", w["revision"]["alf-pay"]],
                    ["Restarts at the OTHER customer", c["otherRestarts"]]], [180, 324]), Spacer(1, 14),
             KeepTogether([para("Audit record (each line's fingerprint covers the line before, so edits show)", "Heading2"),
                           table([["#", "Tool", "Outcome", "Fingerprint"]] + [[a["seq"], a["tool"], a["outcome"], a["hash"][:16]] for a in w["audit"]], [30, 140, 200, 134])])]
    path = p("evidence", f"{cid}.pdf")
    build(path, flow, c["title"])
    text = text_of(path).replace(" ", "")
    for s in c["steps"]:
        assert s["got"] in ("ok", "replayed") or s["got"] in text, (path, s["got"])
    for a in w["audit"]:
        assert a["hash"][:16] in text, (path, "fingerprint", a["seq"])
    return path


def report(log):
    tests = log["tests"]
    stopped = {n: [] for n in log["checks"]}
    for c in log["cases"]:
        for s in c["steps"]:
            if s["check"] is not None:
                stopped[str(s["check"])].append(s["got"])
    mismatched = sum(s["got"] != s["expected"] for c in log["cases"] for s in c["steps"])
    flow = [para("Gateway test report", "Title"), picture("gate", 400), Spacer(1, 10),
            para(f"Run on {log['ranAt']}. Automated tests: {tests['passed']} of {tests['total']} passed, {tests['failed']} failed. "
                 f"Case requests whose result differed from the expected one: {mismatched}."),
            para("The gateway tests call the gateway directly. The graph tests run each case through the graph with a stored (recorded) model. The queue tests cover duplicate alerts, leases, a worker that dies and a second worker that takes over, and the kill and pause switches; the control panel tests call its JSON (plain data) interface. No real AI model was run, so these show that the locks and the graph's roads hold, not how a model behaves."),
            Spacer(1, 10), para("The checks, and what each one stopped in the cases", "Heading2"),
            table([["Check", "Question", "Refusals seen in the cases"]] +
                  [[n, q, ", ".join(sorted(set(stopped[n]))) or ("A repeat is not refused: it gets the first answer back" if n == "7" else "none in the cases (see tests)")]
                   for n, q in log["checks"].items()], [46, 208, 250]),
            PageBreak(), para("Every automated test", "Heading2")]
    rows = [["Group", "Test", "Result"]] + [[t["group"], t["name"], t["status"].upper()] for t in tests["list"]]
    flow.append(table(rows, [130, 304, 70], [(2, i, GREEN if t["status"] == "passed" else RED) for i, t in enumerate(tests["list"], 1)]))
    path = p("evidence", "test-report.pdf")
    build(path, flow, "Gateway test report")
    assert f"{tests['passed']} of {tests['total']} passed" in text_of(path)
    return path


if __name__ == "__main__":
    seed = load("fixtures", "seed.json")
    log = load("evidence", "decision-log.json")
    made = runbooks(seed) + [case_pdf(seed, log, c) for c in log["cases"]] + [report(log)]
    for path in made:
        print(f"{os.path.relpath(path, ROOT)}  {len(PdfReader(path).pages)} page(s)")
