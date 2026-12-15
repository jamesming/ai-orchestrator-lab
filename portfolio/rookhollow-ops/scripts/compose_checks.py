"""Draw images/eight-checks.png: the gate picture, then the gateway's checks in plain words.
Run from the portfolio folder:  ~/mflux-venv/bin/python -B rookhollow-ops/scripts/compose_checks.py
"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "scripts"))
from kids_compose import BLUE_D, CREAM, INK, MUTED, RED_D, W, block_h, fit_art, font, text_block, title_band
from PIL import Image, ImageDraw

CHECKS = [
    ("Is this tool allowed right now?", "While investigating, the helper may only look.", "The helper tries to delete something"),
    ("Is the request written exactly right?", "No extra fields slipped in.", "\"I am the other customer\""),
    ("Is it this customer's, in this place?", "Production and staging are kept apart.", "Restart another company's program"),
    ("Is it small enough?", "Only a few programs per incident.", "Restart a third program when the limit is two"),
    ("Is there permission?", "A signed runbook, or a named person's yes.", "A made-up or expired approval"),
    ("Is this the current worker?", "A worker that was replaced is locked out.", "A crashed worker wakes up late"),
    ("Has this already been done?", "If so, hand back the old answer.", "The same request sent twice"),
    ("Is the target still as it was?", "The world may move while someone reads.", "A newer release shipped before approval"),
]

H = 150 + 620 + 80 + 8 * 190 + 150
img = Image.new("RGB", (W, H), CREAM); d = ImageDraw.Draw(img)
title_band(img, d, "Eight checks before anything changes", "Rookhollow's tool gateway, in order", BLUE_D)
img.paste(fit_art("rookhollow-ops/images/raw/gate.png", W, 620), (0, 150))
y = 150 + 620 + 30
text_block(d, 60, y, "The helper only asks. The gateway decides. If any check says no, nothing changes, and the refusal is written down.", font(30), W - 120)
y += 90
for i, (question, plain, stopped) in enumerate(CHECKS, 1):
    d.rounded_rectangle([60, y, W - 60, y + 170], 26, fill="white", outline=BLUE_D, width=3)
    d.ellipse([86, y + 45, 166, y + 125], fill=BLUE_D)
    nf = font(44, True); d.text((126 - d.textlength(str(i), font=nf) / 2, y + 60), str(i), font=nf, fill="white")
    text_block(d, 200, y + 30, question, font(36, True), 720)
    text_block(d, 200, y + 100, plain, font(28), 720, fill=MUTED)
    d.text((980, y + 26), "Stops, for example:", font=font(24, True), fill=RED_D)
    text_block(d, 980, y + 68, stopped, font(28), W - 980 - 90, fill=INK)
    y += 190
text_block(d, 60, y + 20, "Fictitious company for a portfolio case study. Picture painted by Krea-2 Turbo (MLX, on-device); words drawn in code.", font(22), W - 120, fill=MUTED)
img.crop((0, 0, W, y + 100)).save("rookhollow-ops/images/eight-checks.png", optimize=True)
print("composed eight-checks")
