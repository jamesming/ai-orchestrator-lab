"""Krea-2 Turbo art for the "What is State?" infographic (no text in any image).
Usage (from portfolio/): python3 scripts/state_art.py [name ...]   # names re-roll specific images
Output: larkmoor-pictures/images/state/raw/<name>.png
"""
import base64, json, os, sys, time, urllib.request

BASE = os.environ.get("MLX_SERVE_URL", "http://127.0.0.1:11235")
MODEL = "ddalcu/Krea-2-Turbo-MLX-Serve-mixed-4-8"
OUT = "larkmoor-pictures/images/state/raw"
STYLE = (", all signs, pages and labels blank, flat storybook illustration for children, bright friendly colors, soft cream background, "
         "rounded shapes, no text, no letters, no numbers, no words, no logos")
ICON = ", single centered sticker-style icon on a plain cream background, simple, bold outline" + STYLE
ROBOT = "a small friendly round white robot"

ART = {
 "hero": (f"{ROBOT} proudly holding a big open notebook, walking along a winding path of round colorful stepping stones, "
          "behind it a string of instant photos pinned with clothespins like bunting, each photo showing the same notebook, "
          "sunny meadow, three-quarter view" + STYLE, "1920x1088", 701),
 "notebook": ("a thick open notebook with colorful tab dividers sticking out of the pages" + ICON, "1024x1024", 711),
 "read":     (f"{ROBOT} reading an open notebook through a magnifying glass" + ICON, "1024x1024", 712),
 "work":     (f"{ROBOT} at a little desk talking to a computer screen and a filing cabinet, busy working" + ICON, "1024x1024", 713),
 "note":     ("a small yellow sticky note being handed over by a robot hand" + ICON, "1024x1024", 714),
 "apply":    ("a pencil writing into an open notebook, sparkles around it" + ICON, "1024x1024", 715),
 "camera":   ("a cute instant camera printing out a photo of a notebook" + ICON, "1024x1024", 716),
 "next":     ("a wooden signpost with one blank arrow sign pointing to the right along a path of stepping stones" + ICON, "1024x1024", 717),
 "replace":  ("a pink eraser next to a pencil over a blank page, swapping one drawing for a new one" + ICON, "1024x1024", 718),
 "add":      ("a colorful wooden abacus counting beads" + ICON, "1024x1024", 719),
 "append":   ("a long paper scroll unrolling, getting longer, with blank lines" + ICON, "1024x1024", 720),
 "pause":    (f"{ROBOT} asleep sitting on a bench hugging a notebook with a red bookmark, a small hourglass beside it, moon and stars" + ICON, "1024x1024", 721),
 "crash":    (f"{ROBOT} tripped and fallen over with a little cartoon lightning bolt, but a notebook safe in a glass display box beside it" + ICON, "1024x1024", 722),
 "lookback": ("an open photo album full of small instant photos, each showing a notebook" + ICON, "1024x1024", 723),
 "shelf":    ("a wooden bookshelf holding many notebooks, each a different bright color" + ICON, "1024x1024", 724),
 "private":  (f"{ROBOT} holding a notebook close to its chest while asking a question to a computer screen, speech bubble blank" + ICON, "1024x1024", 725),
}

def gen(prompt, size, seed, out):
    body = json.dumps({"model": MODEL, "prompt": prompt, "size": size, "seed": seed}).encode()
    req = urllib.request.Request(f"{BASE}/v1/images/generations", data=body, headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as r:
        open(out, "wb").write(base64.b64decode(json.load(r)["data"][0]["b64_json"]))

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[1:]
    for name, (prompt, size, seed) in ART.items():
        out = f"{OUT}/{name}.png"
        if (only and name not in only) or (not only and os.path.exists(out)):
            continue
        t = time.time(); gen(prompt, size, seed, out); print(f"done {name} seed={seed} {time.time()-t:.0f}s", flush=True)
    print("ALL DONE", flush=True)
