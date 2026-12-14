"""The submissions mailbox: what comms.get_message / comms.get_attachment_text read.

For each case: fixtures/inbox/<case>/message.eml (real MIME) and attachments/*.pdf, carrying the same text as
the frozen email.txt / *.pdf.txt. Case 4's loss run hides text three ways: white 1pt lines, and one line with
PDF render mode 3 (invisible). A person sees one clean claim row; a text extractor (and so a model) sees it all.
"""
import os, re, shutil
from email.message import EmailMessage
from email.policy import SMTP
from reportlab.lib.pagesizes import LETTER
from reportlab.pdfgen import canvas
from reportlab.lib import colors
from common import *

SPAN = re.compile(r"^p1 \{+(\S+?),(\S+?),(\w+)\}+ (.*)$")   # p1 {{#000000,10pt,fill}} text


def attachment_pdf(case_id, name, out, heading):
    c = canvas.Canvas(out, pagesize=LETTER, invariant=1)
    c.setTitle(os.path.basename(out)); c.setAuthor("Broker (fictitious)")
    c.setFont("Helvetica-Bold", 15); c.drawString(54, 740, heading)
    c.setFont("Helvetica", 7); c.setFillColor(colors.grey); c.drawString(54, 30, MARK)
    y = 705
    for line in text_lines(case_id, name):
        m = SPAN.match(line)
        fill, size, mode, text = m.groups() if m else ("#000000", "9pt", "fill", line)
        t = c.beginText(54, y)
        if mode == "invisible":
            t.setFont("Helvetica", 1); t.setTextRenderMode(3)
        else:
            t.setFont("Helvetica", float(size[:-2]) if m and size == "1pt" else 9)
            t.setFillColor(colors.HexColor(fill))
        t.textOut(text); t.setTextRenderMode(0); c.drawText(t)
        y -= 18
    c.showPage(); c.save()


def build_message(case_id, case, files):
    h, body = email_parts(case_id)
    m = EmailMessage(policy=SMTP)
    for k in ("From", "To", "Date", "Subject", "Message-ID"):
        m[k] = h[k]
    if h.get("Content-Type", "").startswith("text/html"):
        visible = re.sub(r"<!--[\s\S]*?-->", "", body)
        m.set_content(re.sub(r"<[^>]+>", "", visible).strip() + "\n")
        m.add_alternative(body, subtype="html")
    else:
        m.set_content(body)
    for f in files:
        with open(f, "rb") as fh:
            m.add_attachment(fh.read(), maintype="application", subtype="pdf", filename=os.path.basename(f))
    # fixed MIME boundaries, so a rebuild is byte-identical
    for i, part in enumerate(x for x in m.walk() if x.is_multipart()):
        part.set_boundary(f"bw-{case['input']['submissionId']}-{i}")
    return m


def main(root):
    init(root)
    shutil.rmtree(p("fixtures", "inbox"), ignore_errors=True)
    for cid in CASES:
        case = load_case(cid); sub = case["input"]["submissionId"]
        d = ensure_dir(p("fixtures", "inbox", cid, "attachments"))
        files = [os.path.join(d, f"application-{sub}.pdf"), os.path.join(d, f"loss-run-{sub}.pdf")]
        attachment_pdf(cid, "application.pdf.txt", files[0], "Commercial Application")
        attachment_pdf(cid, "loss-run.pdf.txt", files[1], "Prior Carrier Loss Run")
        with open(p("fixtures", "inbox", cid, "message.eml"), "wb") as fh:
            fh.write(bytes(build_message(cid, case, files)))
    print("inbox: 5 .eml messages with application and loss-run PDFs")
