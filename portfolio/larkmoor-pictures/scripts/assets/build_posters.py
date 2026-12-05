"""Procedural key art for the 12 case titles (no image model, no credits). posters/<titleId>.png + posters/catalog.png.

Purely for the demo UI (catalog grid, decision packet thumbnails). Each title gets its own palette and motif.
"""
import math, os, random
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from common import *

W, H = 600, 900
SERIF = "/System/Library/Fonts/Supplemental/Didot.ttc"
SANS = "/System/Library/Fonts/Supplemental/Futura.ttc"


def font(path, size):
    try: return ImageFont.truetype(path, size)
    except OSError: return ImageFont.load_default(size)


def gradient(top, bottom):
    im = Image.new("RGB", (W, H)); d = ImageDraw.Draw(im)
    for y in range(H):
        t = y / H; d.line([(0, y), (W, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(top, bottom)))
    return im


def m_lanterns(d, r, c):
    for i in range(7):
        x = 70 + i * 78 + r.randint(-10, 10); y = 180 + r.randint(0, 260)
        d.line([(x, 0), (x, y - 30)], fill=c[2], width=2)
        for k in range(5, 0, -1):
            d.ellipse([x - 22 - k * 6, y - 30 - k * 6, x + 22 + k * 6, y + 30 + k * 6], outline=tuple(int(v * (0.4 + k / 10)) for v in c[1]))
        d.ellipse([x - 22, y - 30, x + 22, y + 30], fill=c[1])

def m_marsh(d, r, c):
    for i in range(14): d.line([(0, 470 + i * 14), (W, 470 + i * 14 + r.randint(-6, 6))], fill=c[1], width=2)
    for i in range(80):
        x = r.randint(0, W); h = r.randint(60, 220); d.line([(x, 700), (x + r.randint(-15, 15), 700 - h)], fill=c[2], width=2)

def m_ferry(d, r, c):
    d.ellipse([400, 110, 500, 210], fill=c[2])
    for i in range(18): d.line([(0, 520 + i * 18), (W, 520 + i * 18)], fill=c[1], width=1)
    d.polygon([(130, 500), (470, 500), (430, 545), (170, 545)], fill=(12, 14, 24))
    d.rectangle([220, 455, 380, 500], fill=(12, 14, 24)); d.rectangle([300, 420, 320, 455], fill=(12, 14, 24))
    for x in range(235, 375, 22): d.rectangle([x, 468, x + 10, 478], fill=c[2])

def m_glass(d, r, c):
    for i in range(16):
        x, y = r.randint(-40, W - 80), r.randint(80, 620); w, h = r.randint(80, 220), r.randint(120, 300)
        d.rectangle([x, y, x + w, y + h], outline=c[2], width=2)
        d.line([(x, y + h), (x + w, y)], fill=c[1], width=1)

def m_avenue(d, r, c):
    vx, vy = W // 2, 380
    for k in range(-6, 7): d.line([(vx, vy), (vx + k * 120, H)], fill=c[1], width=1)
    for s in (-1, 1):
        for i in range(6):
            t = 1 - i * 0.15; x = vx + s * (60 + 230 * t); y = vy + 420 * t
            d.polygon([(x, y - 200 * t), (x - 50 * t, y), (x + 50 * t, y)], fill=c[2])

def m_cartographer(d, r, c):
    cx, cy = 300, 380
    for k in range(18):
        pts = [(cx + (30 + k * 16) * math.cos(a) * (1 + 0.12 * math.sin(3 * a + k)), cy + (30 + k * 14) * math.sin(a) * (1 + 0.1 * math.cos(2 * a)))
               for a in [i * math.pi / 60 for i in range(121)]]
        d.line(pts, fill=c[1] if k % 4 else c[2], width=2 if k % 4 == 0 else 1)
    for x in range(0, W, 60): d.line([(x, 0), (x, H)], fill=c[3], width=1)

def m_kites(d, r, c):
    for i in range(6):
        x, y, s = r.randint(80, 520), r.randint(120, 560), r.randint(30, 60)
        d.polygon([(x, y - s), (x + s * 0.7, y), (x, y + s * 1.3), (x - s * 0.7, y)], fill=c[1 + i % 2], outline=c[3])
        d.line([(x, y + s * 1.3)] + [(x + 20 * math.sin(j / 2), y + s * 1.3 + j * 12) for j in range(12)], fill=c[3], width=2)

def m_bridge(d, r, c):
    d.rectangle([0, 560, W, H], fill=c[3])
    d.arc([40, 300, 560, 820], 180, 360, fill=c[2], width=10)
    d.line([(0, 560), (W, 560)], fill=c[2], width=12)
    for x in range(70, 540, 40):
        y = 560 - math.sqrt(max(0, 260 ** 2 - (x - 300) ** 2)); d.line([(x, 560), (x, y)], fill=c[2], width=3)

def m_hours(d, r, c):
    cx, cy = 300, 390
    for k in range(6): d.arc([cx - 60 - k * 35, cy - 60 - k * 35, cx + 60 + k * 35, cy + 60 + k * 35], -90, -90 + 40 + k * 50, fill=c[1 + k % 2], width=4)
    d.line([(cx, cy), (cx, cy - 150)], fill=c[2], width=5); d.line([(cx, cy), (cx + 90, cy + 30)], fill=c[2], width=5)
    for i in range(40): d.point((r.randint(0, W), r.randint(0, 300)), fill=c[2])

def m_gull(d, r, c):
    for i in range(9):
        x, y, s = r.randint(60, 540), r.randint(140, 560), r.randint(25, 70)
        d.line([(x - s, y - s * 0.3), (x - s * 0.4, y - s * 0.45), (x, y)], fill=c[2], width=4)
        d.line([(x, y), (x + s * 0.4, y - s * 0.45), (x + s, y - s * 0.3)], fill=c[2], width=4)
    d.rectangle([0, 640, W, H], fill=c[1])

def m_moss(d, r, c):
    for k in range(6):
        base = 330 + k * 70; pts = [(0, H)] + [(x, base - 50 * math.sin(x / (90 + 25 * k) + k)) for x in range(0, W + 10, 10)] + [(W, H)]
        shade = tuple(int(v * (0.55 + k * 0.09)) for v in c[1]); d.polygon(pts, fill=shade)

def m_orchard(d, r, c):
    d.rectangle([280, 420, 320, 720], fill=c[3])
    for i in range(70):
        a = r.random() * math.tau; rr = r.random() * 190; x, y = 300 + rr * math.cos(a), 330 + rr * math.sin(a) * 0.75
        d.ellipse([x - 26, y - 26, x + 26, y + 26], fill=c[1])
    for i in range(14):
        a = r.random() * math.tau; rr = r.random() * 170; x, y = 300 + rr * math.cos(a), 330 + rr * math.sin(a) * 0.75
        d.ellipse([x - 11, y - 11, x + 11, y + 11], fill=c[2])

ART = {  # top, bottom, accent1, accent2, accent3
 "T-101": ((40, 22, 18), (120, 60, 30), (230, 140, 60), (250, 210, 150), (90, 50, 30), m_lanterns, "A story told in borrowed light."),
 "T-102": ((170, 190, 190), (90, 110, 100), (60, 80, 75), (45, 60, 50), (30, 40, 35), m_marsh, "The tide waits for no one."),
 "T-103": ((10, 18, 40), (30, 50, 80), (70, 100, 140), (245, 235, 200), (20, 30, 50), m_ferry, "One crossing. No return ticket."),
 "T-104": ((150, 200, 215), (30, 70, 100), (200, 235, 245), (240, 250, 255), (60, 100, 130), m_glass, "Everything here can break."),
 "T-105": ((225, 235, 225), (120, 150, 130), (90, 120, 100), (40, 85, 60), (20, 40, 30), m_avenue, "Every house keeps one secret."),
 "T-106": ((230, 215, 180), (170, 140, 100), (120, 85, 50), (60, 40, 20), (200, 180, 140), m_cartographer, "The last map leads home."),
 "T-107": ((250, 230, 200), (240, 170, 140), (220, 80, 70), (60, 110, 170), (80, 60, 60), m_kites, "Some things are meant to fly."),
 "T-108": ((50, 55, 60), (150, 90, 60), (90, 95, 100), (30, 30, 34), (60, 50, 45), m_bridge, "Built to hold. Until it doesn't."),
 "T-109": ((15, 10, 35), (50, 30, 80), (140, 110, 200), (240, 220, 160), (30, 20, 50), m_hours, "Nothing good happens after 3 a.m."),
 "T-110": ((200, 225, 240), (110, 160, 200), (30, 80, 120), (250, 250, 250), (60, 100, 140), m_gull, "Fly against the wind."),
 "T-111": ((210, 200, 150), (80, 90, 50), (110, 130, 70), (50, 60, 30), (40, 45, 25), m_moss, "Nobody leaves the county."),
 "T-112": ((240, 225, 200), (180, 150, 110), (170, 40, 40), (220, 170, 60), (90, 60, 40), m_orchard, "Take only what you can carry."),
}


def wrap(d, text, f, maxw):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if d.textlength(t, font=f) <= maxw: cur = t
        else: lines.append(cur); cur = w
    return lines + [cur]


def poster(tid, name, year, director):
    top, bot, a1, a2, a3, motif, tag = ART[tid]
    im = gradient(top, bot); d = ImageDraw.Draw(im)
    motif(d, random.Random(tid), (None, a1, a2, a3))
    im = im.filter(ImageFilter.GaussianBlur(0.6)); d = ImageDraw.Draw(im)
    shade = Image.new("RGBA", (W, H), (0, 0, 0, 0)); sd = ImageDraw.Draw(shade)
    for y in range(600, H): sd.line([(0, y), (W, y)], fill=(0, 0, 0, int(200 * (y - 600) / 300)))
    im = Image.alpha_composite(im.convert("RGBA"), shade).convert("RGB"); d = ImageDraw.Draw(im)
    small = font(SANS, 17); d.text((W / 2, 40), "LARKMOOR PICTURES PRESENTS", font=small, fill=(255, 255, 255), anchor="mm")
    tf = font(SERIF, 64 if len(name) < 16 else 52)
    lines = wrap(d, name.upper(), tf, W - 80); y = 735 - 34 * (len(lines) - 1)
    for ln in lines:
        d.text((W / 2, y), ln, font=tf, fill=(255, 255, 255), anchor="mm"); y += 66
    d.text((W / 2, y - 14), tag, font=font(SERIF, 22), fill=(230, 230, 230), anchor="mm")
    d.text((W / 2, H - 30), f"A FILM BY {director.upper()}   |   {year}", font=font(SANS, 14), fill=(200, 200, 200), anchor="mm")
    return im


def main(root):
    init(root); seed = load_seed()
    from library import case_title_meta
    meta = case_title_meta(seed)
    out = ensure_dir(p("posters")); thumbs = []
    for i, (tid, t) in enumerate(seed["titles"].items()):
        im = poster(tid, t["name"], t["year"], meta[tid]["director"]); im.save(os.path.join(out, f"{tid}.png"), optimize=True)
        thumbs.append((tid, t, im.resize((200, 300))))
    sheet = Image.new("RGB", (4 * 220 + 20, 3 * 350 + 20), (24, 22, 20)); d = ImageDraw.Draw(sheet); f = font(SANS, 13)
    for k, (tid, t, th) in enumerate(thumbs):
        x, y = 20 + (k % 4) * 220, 20 + (k // 4) * 350
        sheet.paste(th, (x, y)); d.text((x, y + 308), f"{tid}  tier {t['tier']}  ({t['year']})", font=f, fill=(220, 220, 220))
    sheet.save(os.path.join(out, "catalog.png"), optimize=True)
    print(f"posters: {len(thumbs)} key-art PNGs + catalog.png")


if __name__ == "__main__":
    import sys; main(sys.argv[1])
