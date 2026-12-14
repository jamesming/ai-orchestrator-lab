"""Procedural loss-control site cards (Pillow, no image model, no credits): site-cards/<submissionId>.png + all-sites.png.

One drawing per insured, showing only what the submission and the inspection calendar say. Used by desk.html.
"""
import os, random
from PIL import Image, ImageDraw, ImageFont
from common import *

W, H = 900, 560
SANS = "/System/Library/Fonts/Supplemental/Futura.ttc"
CONSTR = {"frame": (201, 148, 94), "joisted_masonry": (178, 96, 78), "non_combustible": (130, 148, 168)}
SKY = {"OR": (196, 219, 214), "WA": (200, 214, 232), "KY": (230, 220, 190), "CA": (245, 218, 180), "CO": (205, 225, 245)}


def font(size):
    try: return ImageFont.truetype(SANS, size)
    except OSError: return ImageFont.load_default(size)


def building(d, rnd, x, y, w, loc, still):
    h = 170
    d.rectangle([x, y - h, x + w, y], fill=CONSTR[loc["constr"]], outline=(40, 40, 40), width=3)
    d.polygon([(x - 12, y - h), (x + w // 2, y - h - 55), (x + w + 12, y - h)], fill=(70, 62, 60))
    for wx in range(x + 24, x + w - 40, 62):
        d.rectangle([wx, y - h + 34, wx + 34, y - h + 72], fill=(250, 236, 180), outline=(40, 40, 40), width=2)
    d.rectangle([x + w // 2 - 24, y - 62, x + w // 2 + 24, y], fill=(60, 45, 35))
    if loc["sprinklered"]:
        for sx in range(x + 30, x + w - 10, 55):
            d.ellipse([sx - 5, y - h + 8, sx + 5, y - h + 18], fill=(30, 90, 200))
    if still:   # a still or fermenter beside the building
        tx = x + w + 22
        d.rounded_rectangle([tx, y - 110, tx + 52, y], 18, fill=(196, 122, 66), outline=(60, 40, 20), width=3)
        d.line([(tx + 26, y - 110), (tx + 26, y - 140), (tx - 22, y - 140)], fill=(60, 40, 20), width=5)
    for _ in range(3):
        bx = x + rnd.randint(4, max(5, w - 40)); d.ellipse([bx, y - 24, bx + 30, y + 6], fill=(150, 100, 55), outline=(60, 40, 20), width=2)


def card(seed, case):
    spec = case["mockLlm"]["extract"]; sub = case["input"]["submissionId"]; rnd = random.Random(sub)
    im = Image.new("RGB", (W, H), SKY[spec["state"]]); d = ImageDraw.Draw(im)
    for i in range(5):
        x = i * 220 - 80 + rnd.randint(-30, 30); d.ellipse([x, 300 - rnd.randint(0, 70), x + 380, 560], fill=(120, 142, 104))
    d.rectangle([0, 400, W, H], fill=(150, 128, 96))
    d.rectangle([0, 0, W, 92], fill=(34, 48, 74))
    d.text((24, 12), spec["insured"], font=font(34), fill="white")
    d.text((24, 58), f"{sub}  |  {spec['class']}  |  FEIN {spec['fein']}  |  FICTITIOUS", font=font(18), fill=(255, 210, 122))
    n = len(spec["locations"]); bw = 560 if n == 1 else 300
    for i, loc in enumerate(spec["locations"]):
        x = (W - bw) // 2 - 20 if n == 1 else 70 + i * 440
        building(d, rnd, x, 400, bw, loc, spec["class"] == "distillery" and i == 0)
        for k, line in enumerate((loc["address"], f"TIV {money(loc['tiv'])[:-3]}  |  {loc['constr'].replace('_', ' ')}",
                                  f"Sprinklered: {'yes' if loc['sprinklered'] else 'NO'}")):
            d.text((x - 20, 416 + k * 28), line, font=font(19 if n > 1 else 22), fill=(30, 24, 16))
    last = seed["inspectionHistory"].get(spec["fein"], "never")
    d.rounded_rectangle([W - 250, 110, W - 20, 178], 12, fill=(255, 255, 255))
    d.text((W - 236, 118), "Last loss-control visit", font=font(17), fill=(90, 90, 90))
    d.text((W - 236, 142), last, font=font(26), fill=(30, 30, 30))
    return im


def main(root):
    init(root); seed = load_seed(); out = ensure_dir(p("site-cards")); cards = []
    for cid in CASES:
        case = load_case(cid); im = card(seed, case)
        im.save(os.path.join(out, f"{case['input']['submissionId']}.png"), optimize=True); cards.append(im)
    sheet = Image.new("RGB", (W * 2 + 30, H * 3 + 40), (238, 241, 245))
    for i, im in enumerate(cards):
        sheet.paste(im, (10 + (i % 2) * (W + 10), 10 + (i // 2) * (H + 10)))
    sheet.resize((sheet.width // 2, sheet.height // 2)).save(os.path.join(out, "all-sites.png"), optimize=True)
    print("site cards: 5 insureds + all-sites.png")
