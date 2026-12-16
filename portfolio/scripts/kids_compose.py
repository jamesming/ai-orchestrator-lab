"""Compose the two kid-friendly graphics per study:
  images/problem-infographic.png  = Krea art + title, story, stats, "what can go wrong"
  images/langgraph-solution.png   = Krea art header + LangGraph flowchart drawn in code
Krea paints the pictures (no text); every word and arrow is drawn here so it is legible.
Run with a Python that has Pillow:  ~/mflux-venv/bin/python scripts/kids_compose.py [study ...]
"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

HEAD = "/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf"
BODY = "/System/Library/Fonts/HelveticaNeue.ttc"
def font(size, head=False): return ImageFont.truetype(HEAD if head else BODY, size)

W = 1600
CREAM = (253, 248, 236); INK = (40, 44, 60); MUTED = (110, 112, 125)
BLUE = (214, 232, 252); BLUE_D = (52, 110, 190)
YEL = (255, 236, 170); YEL_D = (200, 150, 20)
PUR = (232, 222, 252); PUR_D = (120, 80, 200)
GRN = (214, 245, 220); GRN_D = (40, 150, 80)
RED = (255, 222, 218); RED_D = (210, 60, 50)
GRY = (232, 232, 236); GRY_D = (120, 120, 135)

def wrap(d, text, f, width):
    lines = []
    for para in text.split("\n"):
        cur = ""
        for word in para.split():
            t = (cur + " " + word).strip()
            if d.textlength(t, font=f) <= width: cur = t
            else: lines.append(cur); cur = word
        lines.append(cur)
    return lines

def text_block(d, x, y, text, f, width, fill=INK, gap=8, center=False):
    for line in wrap(d, text, f, width):
        lw = d.textlength(line, font=f)
        d.text((x + (width - lw) / 2 if center else x, y), line, font=f, fill=fill)
        y += f.size + gap
    return y

def block_h(d, text, f, width, gap=8): return len(wrap(d, text, f, width)) * (f.size + gap)

def fit_art(path, w, h, top=None):
    im = Image.open(path).convert("RGB"); r = max(w / im.width, h / im.height)
    im = im.resize((int(im.width * r), int(im.height * r)), Image.LANCZOS)
    l = (im.width - w) // 2; t = (im.height - h) // 2 if top is None else top
    return im.crop((l, t, l + w, t + h))

def title_band(img, d, title, sub, color):
    d.rectangle([0, 0, W, 150], fill=color)
    d.text((60, 28), title, font=font(54, True), fill="white")
    d.text((62, 98), sub, font=font(30), fill=(255, 255, 255))

def footer(d, y):
    d.text((60, y), "Fictitious company for a portfolio case study. Picture painted by Krea-2 Turbo (MLX, on-device); words and diagram drawn in code.",
           font=font(22), fill=MUTED)

# ---------------------------------------------------------------- problem infographic
def problem(study, c):
    probe = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    pf, sf = font(34), font(28)
    story_h = block_h(probe, c["problem"], pf, W - 120, 10)
    rows_h = sum(max(70, block_h(probe, r, sf, W - 260, 8) + 26) for r in c["wrong"])
    H = 150 + 907 + 40 + 60 + story_h + 40 + 260 + 60 + 70 + rows_h + 100
    img = Image.new("RGB", (W, H), CREAM); d = ImageDraw.Draw(img)
    title_band(img, d, c["title"], c["tagline"], c["color"])
    img.paste(fit_art(f"{study}/images/raw/problem.png", W, 907), (0, 150))
    y = 150 + 907 + 40
    d.text((60, y), "What's the problem?", font=font(46, True), fill=c["color"]); y += 66
    y = text_block(d, 60, y, c["problem"], pf, W - 120, gap=10) + 30
    # stat cards
    cw = (W - 120 - 2 * 30) // 3
    for i, (big, small) in enumerate(c["stats"]):
        x = 60 + i * (cw + 30)
        d.rounded_rectangle([x, y, x + cw, y + 205], 28, fill="white", outline=c["color"], width=4)
        bf = font(64, True)
        while d.textlength(big, font=bf) > cw - 40: bf = font(bf.size - 4, True)
        d.text((x + (cw - d.textlength(big, font=bf)) / 2, y + 34), big, font=bf, fill=c["color"])
        text_block(d, x + 24, y + 128, small, font(27), cw - 48, fill=INK, gap=6, center=True)
    y += 205 + 50
    d.text((60, y), "Five things that can go wrong", font=font(46, True), fill=c["color"]); y += 76
    for i, r in enumerate(c["wrong"]):
        h = max(70, block_h(d, r, sf, W - 260, 8) + 26)
        d.ellipse([60, y, 120, y + 60], fill=c["color"])
        n = str(i + 1); nf = font(34, True)
        d.text((90 - d.textlength(n, font=nf) / 2, y + 10), n, font=nf, fill="white")
        text_block(d, 150, y + 12, r, sf, W - 260, gap=8)
        y += h
    footer(d, H - 60)
    img.save(f"{study}/images/problem-infographic.png", optimize=True)

# ---------------------------------------------------------------- solution diagram
def arrow(d, a, b, color=INK, width=6):
    d.line([a, b], fill=color, width=width)
    (x1, y1), (x2, y2) = a, b
    import math
    ang = math.atan2(y2 - y1, x2 - x1); L = 22
    p1 = (x2 - L * math.cos(ang - 0.45), y2 - L * math.sin(ang - 0.45))
    p2 = (x2 - L * math.cos(ang + 0.45), y2 - L * math.sin(ang + 0.45))
    d.polygon([b, p1, p2], fill=color)

def box(d, x, y, w, text, fill, edge, f=None, pad=22, tag=None):
    f = f or font(32)
    h = block_h(d, text, f, w - 2 * pad, 6) + 2 * pad - 6 + (40 if tag else 0)
    d.rounded_rectangle([x, y, x + w, y + h], 26, fill=fill, outline=edge, width=4)
    ty = y + pad
    if tag:
        tf = font(24, True); d.text((x + pad, ty), tag, font=tf, fill=edge); ty += 40
    text_block(d, x + pad, ty, text, f, w - 2 * pad, gap=6, center=True)
    return h

def diamond(d, cx, y, w, h, text, f):
    d.polygon([(cx, y), (cx + w / 2, y + h / 2), (cx, y + h), (cx - w / 2, y + h / 2)], fill=YEL, outline=YEL_D)
    d.line([(cx, y), (cx + w / 2, y + h / 2), (cx, y + h), (cx - w / 2, y + h / 2), (cx, y)], fill=YEL_D, width=5)
    lines = wrap(d, text, f, w * 0.58); ty = y + h / 2 - len(lines) * (f.size + 6) / 2
    for ln in lines:
        d.text((cx - d.textlength(ln, font=f) / 2, ty), ln, font=f, fill=INK); ty += f.size + 6

def stop_sign(d, cx, cy, r):
    import math
    pts = [(cx + r * math.cos(math.radians(22.5 + 45 * i)), cy + r * math.sin(math.radians(22.5 + 45 * i))) for i in range(8)]
    d.polygon(pts, fill=RED_D); f = font(int(r * 0.55), True)
    d.text((cx - d.textlength("STOP", font=f) / 2, cy - f.size / 2 - 2), "STOP", font=f, fill="white")

def solution(study, c):
    s = c["flow"]; H = 3050
    img = Image.new("RGB", (W, H), CREAM); d = ImageDraw.Draw(img)
    title_band(img, d, "How LangGraph fixes it", c["title"], c["color"])
    img.paste(fit_art(f"{study}/images/raw/solution.png", W, 620, c.get("solution_art_top")), (0, 150))
    y = 150 + 620 + 30
    text_block(d, 60, y, "LangGraph is like a board-game map for a robot helper: it has stops, forks in the road, a \"check your work\" loop, "
               "a stop sign where a grown-up must say yes, and a bookmark so it never loses its place.", font(30), W - 120, fill=INK, gap=8)
    y += 120
    cx, bw = W // 2, 900; bx = cx - bw // 2
    # 1 read
    h = box(d, bx, y, bw, s["read"], BLUE, BLUE_D, tag="STOP 1  -  READ")
    # trash badge for sneaky notes
    d.rounded_rectangle([bx + bw + 30, y, W - 40, y + h], 22, fill=RED, outline=RED_D, width=3)
    text_block(d, bx + bw + 46, y + 16, "Sneaky hidden notes go in the trash", font(24, True), W - 40 - (bx + bw + 46) - 16, fill=RED_D, gap=4, center=True)
    arrow(d, (bx + bw + 30, y + h / 2), (bx + bw + 4, y + h / 2), RED_D, 4)
    y += h; arrow(d, (cx, y + 4), (cx, y + 56)); y += 60
    # 2 lookup
    h = box(d, bx, y, bw, s["lookup"], BLUE, BLUE_D, tag="STOP 2  -  LOOK THINGS UP"); y += h
    arrow(d, (cx, y + 4), (cx, y + 56)); y += 60
    # fork 1
    diamond(d, cx, y, 620, 220, s["fork1"], font(30, True))
    sw = 420; ly = y + 250
    hl = box(d, 50, ly, sw, s["fork1_a"], GRN, GRN_D, font(28))
    hr = box(d, W - 50 - sw, ly, sw, s["fork1_b"], YEL, YEL_D, font(28))
    arrow(d, (cx - 310, y + 110), (50 + sw / 2, ly - 4)); arrow(d, (cx + 310, y + 110), (W - 50 - sw / 2, ly - 4))
    d.text((cx - 310 - 170, y + 60), "FORK 1", font=font(26, True), fill=YEL_D)
    y = ly + max(hl, hr) + 20
    arrow(d, (50 + sw / 2, ly + hl + 6), (cx - 60, y + 60)); arrow(d, (W - 50 - sw / 2, ly + hr + 6), (cx + 60, y + 60)); y += 66
    # draft + check loop
    h = box(d, bx, y, bw, s["draft"], PUR, PUR_D, tag="STOP 3  -  ROBOT DRAFTS"); dtop = y; y += h
    arrow(d, (cx, y + 4), (cx, y + 56)); y += 60
    h = box(d, bx, y, bw, s["check"], PUR, PUR_D, tag="STOP 4  -  CHECKER (NO GUESSING)"); cmid = y + h / 2; y += h
    lx = bx + bw + 60
    d.line([(bx + bw, cmid), (lx, cmid), (lx, dtop + 40)], fill=PUR_D, width=6); arrow(d, (lx, dtop + 40), (bx + bw + 4, dtop + 40), PUR_D)
    text_block(d, lx + 14, (dtop + cmid) / 2 - 40, "Wrong? Fix it and try again (up to 3 tries)", font(24, True), W - lx - 40, fill=PUR_D, gap=4)
    arrow(d, (cx, y + 4), (cx, y + 56)); y += 60
    # fork 2
    diamond(d, cx, y, 620, 220, s["fork2"], font(30, True))
    ly = y + 250
    hl = box(d, 50, ly, sw, s["fork2_a"], GRN, GRN_D, font(28))
    hr = box(d, W - 50 - sw, ly, sw, s["fork2_b"], RED, RED_D, font(28))
    stop_sign(d, W - 50 - sw - 10, ly - 10, 58)
    arrow(d, (cx - 310, y + 110), (50 + sw / 2, ly - 4)); arrow(d, (cx + 310, y + 110), (W - 50 - sw / 2, ly - 4))
    d.text((cx - 310 - 170, y + 60), "FORK 2", font=font(26, True), fill=YEL_D)
    text_block(d, W - 50 - sw, ly + hr + 8, "only if the grown-up says yes", font(22, True), sw, fill=RED_D, gap=4, center=True)
    y = ly + max(hl, hr + 40) + 20
    arrow(d, (50 + sw / 2, ly + hl + 6), (cx - 60, y + 60)); arrow(d, (W - 50 - sw / 2, ly + hr + 46), (cx + 60, y + 60), RED_D); y += 66
    # commit
    h = box(d, bx, y, bw, s["commit"], GRN, GRN_D, tag="STOP 5  -  DO IT, EXACTLY ONCE"); y += h + 40
    # bookmark strip
    h = box(d, 60, y, W - 120, s.get("bookmark", "Bookmark: after every stop the map is saved. If the computer crashes, the robot picks up right where it left off, and a do-it-once ticket stops it from doing anything twice."), GRY, GRY_D, font(28), tag="THE BOOKMARK")
    d.polygon([(W - 130, y), (W - 90, y), (W - 90, y + 44), (W - 110, y + 30), (W - 130, y + 44)], fill=c["color"])
    y += h + 50
    footer(d, y); y += 60
    img.crop((0, 0, W, y)).save(f"{study}/images/langgraph-solution.png", optimize=True)

if __name__ == "__main__":
    data = json.load(open("scripts/kids_content.json"))
    only = sys.argv[1:]  # optional: study names
    for study, c in data.items():
        if only and study not in only: continue
        missing = [k for k in ("problem", "solution") if not os.path.exists(f"{study}/images/raw/{k}.png")]
        if missing: print("skipped", study, "(no raw art yet:", ", ".join(missing) + ")"); continue
        c["color"] = tuple(c["color"])
        problem(study, c); solution(study, c); print("composed", study)
