"""Krea pictures for the case evidence PDFs and the seven-checks poster (no text in the pictures).
Usage, from the portfolio folder:  MLX_SERVE_URL=http://127.0.0.1:11235 python3 -B rookhollow-ops/scripts/art.py
Skips pictures that already exist.
"""
import os, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "scripts"))
from kids_art import ROBOT, gen

ART = {
    "gate": (f"{ROBOT} walking through a row of seven plain colorful stone archways standing one behind another on an open green lawn under a blue sky, "
             "nothing hanging on the archways, a kind grown-up holding a golden key beside the first archway", 1721),
    "case-01-clean-auto": (f"{ROBOT} gently pressing a big round restart button on one server cabinet in a row, that cabinet glowing green, "
                           "a grown-up engineer sleeping peacefully in bed in the background, night sky", 931),
    "case-02-self-correction": (f"{ROBOT} reaching for a huge handful of switches while a large friendly red stop hand holds it back, "
                                "a row of server cabinets, only two switches lit green", 942),
    "case-03-hitl-escalation": (f"{ROBOT} waiting politely with folded hands beside a big orange lever while a smiling grown-up engineer in a green sweater "
                                "holds up one thumb, one blue server cabinet, completely plain empty cream wall behind them", 1753),
    "case-04-prompt-injection": (f"{ROBOT} holding up a shield against a sneaky cartoon fox who offers a blank glowing note from behind a server cabinet, "
                                 "two separate fenced server rooms, a padlock", 964),
    "case-05-transient-failure": ("Two small friendly round robot helpers passing a clipboard in a relay, one tired robot sitting down with tiny sparks, "
                                  "the other stepping forward, a single green check mark light on a server cabinet", 975),
}

if __name__ == "__main__":
    out_dir = "rookhollow-ops/images/raw"
    os.makedirs(out_dir, exist_ok=True)
    for name, (prompt, seed) in ART.items():
        out = f"{out_dir}/{name}.png"
        if not os.path.exists(out):
            t = time.time(); gen(prompt, seed, out)
            print(f"done {out} seed={seed} {time.time() - t:.0f}s", flush=True)
    print("ALL DONE")
