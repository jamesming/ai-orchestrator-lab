"""Shared paths, source-of-truth loaders, money helpers and PDF helpers for the Fellwright & Quist demo assets.

Source of truth: fixtures/seed.json and fixtures/case-0X/ (case.json, time-entries.json, email.txt, *.pdf.txt),
all written by scripts/generate_fixtures.py. Nothing in this package re-defines a fact those files hold;
it only adds documents, a database and outputs that are consistent with them.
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

ROOT = None   # set by init()
FX = None

FIRM = {"name": "Fellwright & Quist LLP", "short": "FELLWRIGHT & QUIST LLP", "domain": "fellwrightquist.example",
        "lawFirmId": "FQLLP-0001", "city": "Sacramento, CA", "billingInbox": "billing@fellwrightquist.example"}


def init(root):
    global ROOT, FX
    ROOT = os.path.abspath(root); FX = os.path.join(ROOT, "fixtures")
    return ROOT


def p(*parts):
    return os.path.join(ROOT, *parts)


def ensure_dir(path):
    os.makedirs(path, exist_ok=True); return path


def load_seed():
    return json.load(open(os.path.join(FX, "seed.json")))


def load_case(case_id):
    return json.load(open(os.path.join(FX, case_id, "case.json")))


def load_entries(case_id):
    return json.load(open(os.path.join(FX, case_id, "time-entries.json")))["entries"]


CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation",
         "case-04-prompt-injection", "case-05-transient-failure"]


def sha256_text(t):
    return hashlib.sha256(t.encode()).hexdigest()


def sha256_file(path):
    return hashlib.sha256(open(path, "rb").read()).hexdigest()


def normalize(text):
    """The ONE normalization rule for comparing PDF text layers with fixture strings: collapse all whitespace."""
    return re.sub(r"\s+", " ", text).strip()


def dec(x):
    return D(str(x))


def r2(x):
    return dec(x).quantize(D("0.01"), rounding=ROUND_HALF_UP)


def money(x):
    return f"${r2(x):,.2f}"


def canon(o):
    return json.dumps(o, sort_keys=True, separators=(",", ":"))


def wj(path, obj):
    ensure_dir(os.path.dirname(path))
    with open(path, "w") as fh:
        json.dump(obj, fh, indent=2); fh.write("\n")


def wt(path, text):
    ensure_dir(os.path.dirname(path))
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)


# ------------------------------------------------------------------ PDF styles
def esc(t):
    return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

S = {
    "title": ParagraphStyle("title", fontName="Times-Bold", fontSize=15, leading=19, alignment=TA_CENTER, spaceAfter=6),
    "subtitle": ParagraphStyle("subtitle", fontName="Times-Roman", fontSize=11, leading=14, alignment=TA_CENTER, spaceAfter=4),
    "meta": ParagraphStyle("meta", fontName="Courier", fontSize=8.5, leading=11, alignment=TA_CENTER, textColor=colors.HexColor("#444444")),
    "h": ParagraphStyle("h", fontName="Times-Bold", fontSize=11, leading=14, spaceBefore=10, spaceAfter=4),
    "body": ParagraphStyle("body", fontName="Times-Roman", fontSize=10.5, leading=14, alignment=TA_JUSTIFY, spaceAfter=6),
    "sub": ParagraphStyle("sub", fontName="Times-Roman", fontSize=10.5, leading=14, alignment=TA_JUSTIFY, leftIndent=22, spaceAfter=4),
    "small": ParagraphStyle("small", fontName="Helvetica", fontSize=8.5, leading=11, alignment=TA_LEFT),
    "sans": ParagraphStyle("sans", fontName="Helvetica", fontSize=10, leading=13.5, alignment=TA_LEFT, spaceAfter=5),
    "sansb": ParagraphStyle("sansb", fontName="Helvetica-Bold", fontSize=10, leading=13.5, alignment=TA_LEFT, spaceAfter=5),
    "sansh": ParagraphStyle("sansh", fontName="Helvetica-Bold", fontSize=13, leading=17, spaceBefore=8, spaceAfter=6),
    "sanst": ParagraphStyle("sanst", fontName="Helvetica-Bold", fontSize=18, leading=22, spaceAfter=4),
    "sig": ParagraphStyle("sig", fontName="Times-Roman", fontSize=10.5, leading=15),
    "mono": ParagraphStyle("mono", fontName="Courier", fontSize=7, leading=9.2),
}


def header_footer(doc_label, watermark=None, owner=None, privileged=False):
    """Running head + page number (+ optional diagonal watermark such as SUPERSEDED)."""
    owner = owner or FIRM["short"]
    def draw(canvas, doc):
        canvas.saveState()
        if watermark:
            canvas.setFont("Helvetica-Bold", 46); canvas.setFillColor(colors.Color(0.85, 0.1, 0.1, alpha=0.18))
            canvas.translate(LETTER[0] / 2, LETTER[1] / 2); canvas.rotate(35)
            canvas.drawCentredString(0, 0, watermark); canvas.rotate(-35); canvas.translate(-LETTER[0] / 2, -LETTER[1] / 2)
        canvas.setFillColor(colors.HexColor("#555555")); canvas.setFont("Helvetica", 7.5)
        head = f"{owner} | {'PRIVILEGED & CONFIDENTIAL | ' if privileged else ''}{doc_label}"
        canvas.drawString(0.9 * inch, LETTER[1] - 0.55 * inch, head)
        canvas.drawRightString(LETTER[0] - 0.9 * inch, 0.5 * inch, f"Page {doc.page}")
        canvas.restoreState()
    return draw


def build_pdf(path, story, doc_label, watermark=None, owner=None, privileged=False, title=None, author=None):
    ensure_dir(os.path.dirname(path))
    doc = SimpleDocTemplate(path, pagesize=LETTER, leftMargin=0.9 * inch, rightMargin=0.9 * inch,
                            topMargin=0.85 * inch, bottomMargin=0.8 * inch, title=title or doc_label,
                            author=author or f"{FIRM['name']} (fictitious)")
    deco = header_footer(doc_label, watermark, owner, privileged)
    doc.build(story, onFirstPage=deco, onLaterPages=deco)


def table(rows, widths, header=True, font="Helvetica", size=8.5, align_right_cols=()):
    t = Table(rows, colWidths=widths, repeatRows=1 if header else 0)
    style = [("FONT", (0, 0), (-1, -1), font, size), ("VALIGN", (0, 0), (-1, -1), "TOP"),
             ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#999999")),
             ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]
    for c in align_right_cols:
        style.append(("ALIGN", (c, 0), (c, -1), "RIGHT"))
    if header:
        style += [("FONT", (0, 0), (-1, 0), font + "-Bold", size), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E2E6EC"))]
    t.setStyle(TableStyle(style)); return t


def mono_lines(text):
    """Render plain text (LEDES, templates) line by line in Courier, keeping spaces."""
    return [Paragraph(esc(line).replace(" ", "&nbsp;") or "&nbsp;", S["mono"]) for line in text.splitlines()]


__all__ = ["init", "p", "ensure_dir", "load_seed", "load_case", "load_entries", "CASES", "FIRM", "sha256_text", "sha256_file",
           "normalize", "dec", "r2", "money", "canon", "wj", "wt", "esc", "S", "build_pdf", "table", "mono_lines", "Paragraph",
           "Spacer", "PageBreak", "KeepTogether", "inch", "colors", "D"]
