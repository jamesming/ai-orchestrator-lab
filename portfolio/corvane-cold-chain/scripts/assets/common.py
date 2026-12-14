"""Shared paths, source-of-truth loaders and PDF helpers for the Corvane Cold Chain demo assets.

Source of truth: fixtures/seed.json and fixtures/case-0X/ (case.json, logger.csv, email.txt, *.pdf.txt), all written by
scripts/generate_fixtures.py. Nothing in this package re-defines a fact those files hold; it only adds documents, a database
and outputs that are consistent with them.
"""
import hashlib, json, os, re
from decimal import Decimal as D, ROUND_HALF_UP
from reportlab import rl_config

rl_config.invariant = 1          # deterministic PDFs (no timestamps or random IDs), so rebuilds diff cleanly

from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.lib import colors
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, PageBreak, Table, TableStyle, KeepTogether

ROOT = None
FX = None

CO = {"name": "Corvane Cold Chain", "short": "CORVANE COLD CHAIN", "domain": "corvane-cc.example", "city": "Reno, NV",
      "qaInbox": "qa-excursions@corvane-cc.example"}
CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation", "case-04-prompt-injection", "case-05-transient-failure"]


def init(root):
    global ROOT, FX
    ROOT = os.path.abspath(root); FX = os.path.join(ROOT, "fixtures")
    return ROOT


def p(*parts): return os.path.join(ROOT, *parts)
def ensure_dir(path): os.makedirs(path, exist_ok=True); return path
def load_seed(): return json.load(open(os.path.join(FX, "seed.json")))
def load_case(cid): return json.load(open(os.path.join(FX, cid, "case.json")))
def sha256_text(t): return hashlib.sha256(t.encode()).hexdigest()
def sha256_file(path): return hashlib.sha256(open(path, "rb").read()).hexdigest()
def normalize(text): return re.sub(r"\s+", " ", text).strip()
def dec(x): return D(str(x))
def r2(x): return dec(x).quantize(D("0.01"), rounding=ROUND_HALF_UP)
def money(x): return f"${r2(x):,.2f}"
def canon(o): return json.dumps(o, sort_keys=True, separators=(",", ":"))
def esc(t): return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def wj(path, obj):
    ensure_dir(os.path.dirname(path))
    with open(path, "w") as fh:
        json.dump(obj, fh, indent=2); fh.write("\n")


def wt(path, text):
    ensure_dir(os.path.dirname(path))
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)


S = {
    "title": ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=16, leading=20, spaceAfter=4),
    "meta": ParagraphStyle("meta", fontName="Courier", fontSize=8.5, leading=11, textColor=colors.HexColor("#444444")),
    "h": ParagraphStyle("h", fontName="Helvetica-Bold", fontSize=11.5, leading=15, spaceBefore=10, spaceAfter=4),
    "body": ParagraphStyle("body", fontName="Helvetica", fontSize=10, leading=13.5, alignment=TA_JUSTIFY, spaceAfter=6),
    "sub": ParagraphStyle("sub", fontName="Helvetica", fontSize=10, leading=13.5, leftIndent=20, spaceAfter=4),
    "small": ParagraphStyle("small", fontName="Helvetica", fontSize=8.5, leading=11, alignment=TA_LEFT),
}


def header_footer(label, owner, watermark=None):
    def draw(canvas, doc):
        canvas.saveState()
        if watermark:
            canvas.setFont("Helvetica-Bold", 46); canvas.setFillColor(colors.Color(0.85, 0.1, 0.1, alpha=0.18))
            canvas.translate(LETTER[0] / 2, LETTER[1] / 2); canvas.rotate(35); canvas.drawCentredString(0, 0, watermark)
        canvas.restoreState(); canvas.saveState()
        canvas.setFillColor(colors.HexColor("#555555")); canvas.setFont("Helvetica", 7.5)
        canvas.drawString(0.9 * inch, LETTER[1] - 0.55 * inch, f"{owner} | {label}")
        canvas.drawRightString(LETTER[0] - 0.9 * inch, 0.5 * inch, f"Page {doc.page}")
        canvas.restoreState()
    return draw


def build_pdf(path, story, label, owner=None, watermark=None, title=None):
    ensure_dir(os.path.dirname(path))
    doc = SimpleDocTemplate(path, pagesize=LETTER, leftMargin=0.9 * inch, rightMargin=0.9 * inch, topMargin=0.85 * inch,
                            bottomMargin=0.8 * inch, title=title or label, author="Corvane Cold Chain (fictitious)")
    deco = header_footer(label, owner or CO["short"], watermark)
    doc.build(story, onFirstPage=deco, onLaterPages=deco)


def table(rows, widths, header=True, size=8.5, right=()):
    t = Table(rows, colWidths=widths, repeatRows=1 if header else 0)
    st = [("FONT", (0, 0), (-1, -1), "Helvetica", size), ("VALIGN", (0, 0), (-1, -1), "TOP"),
          ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#999999")), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]
    st += [("ALIGN", (c, 0), (c, -1), "RIGHT") for c in right]
    if header:
        st += [("FONT", (0, 0), (-1, 0), "Helvetica-Bold", size), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E2E6EC"))]
    t.setStyle(TableStyle(st)); return t


def para(text, style="body"): return Paragraph(esc(text), S[style])
