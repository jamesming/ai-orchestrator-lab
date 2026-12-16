"""Krea-2 Turbo art for the "What is RAG?" infographic (no text in any image).
Usage (from portfolio/): MLX_SERVE_URL=http://127.0.0.1:11235 python3 scripts/rag_art.py [name ...]
"""
import base64, json, os, sys, time, urllib.request

BASE = os.environ.get("MLX_SERVE_URL", "http://127.0.0.1:11235")
MODEL = "ddalcu/Krea-2-Turbo-MLX-Serve-mixed-4-8"
STYLE = (", all signs and labels blank, flat storybook illustration for children, bright friendly colors, soft cream background, "
         "rounded shapes, no text, no letters, no numbers, no words, no logos")
ICON = ", single centered sticker-style icon on a plain cream background, simple, bold outline" + STYLE
ROBOT = "a small friendly round white robot"

ART = {
 "hero": (f"{ROBOT} standing in a cozy library with tall wooden shelves of colorful blank books, holding one open book and a magnifying glass, "
          "a small glowing lantern, a grown-up librarian smiling beside a desk, warm and calm" + STYLE, "1920x1088", 1101),
 "chunk":    ("a thick book being cut into small neat index cards with a pair of scissors, cards fanning out" + ICON, "1024x1024", 1111),
 "embed":    ("a small round robot-friendly map of colorful dots, similar colored dots clustered together in neighborhoods" + ICON, "1024x1024", 1112),
 "store":    ("a tidy filing cabinet with open drawers full of colorful index cards" + ICON, "1024x1024", 1113),
 "retrieve": ("a big magnifying glass pulling three glowing index cards out of a pile of many cards" + ICON, "1024x1024", 1114),
 "augment":  ("three index cards being tucked into the pocket of a question note, paper clip" + ICON, "1024x1024", 1115),
 "generate": (f"{ROBOT} writing a neat answer on paper with a pencil while looking at three index cards beside it" + ICON, "1024x1024", 1116),
 "grade":    ("a clipboard with a green check mark and a red cross, a small magnifying glass" + ICON, "1024x1024", 1117),
 "cite":     ("a finger pointing at one highlighted line on an open book page, a small pin" + ICON, "1024x1024", 1118),
 "loop":     ("a circular arrow made of a looping path with a small question mark bubble, trying again" + ICON, "1024x1024", 1119),
 "wall":     ("a locked glass cabinet with a key, one shelf separated from the others by a wall" + ICON, "1024x1024", 1120),
}

def gen(prompt, size, seed, out):
    body = json.dumps({"model": MODEL, "prompt": prompt, "size": size, "seed": seed}).encode()
    req = urllib.request.Request(f"{BASE}/v1/images/generations", data=body, headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=1800) as r:
        open(out, "wb").write(base64.b64decode(json.load(r)["data"][0]["b64_json"]))

if __name__ == "__main__":
    os.makedirs("images/rag/raw", exist_ok=True)
    only = sys.argv[1:]
    for name, (prompt, size, seed) in ART.items():
        out = f"images/rag/raw/{name}.png"
        if (only and name not in only) or (not only and os.path.exists(out)):
            continue
        t = time.time(); gen(prompt, size, seed, out); print(f"done {name} seed={seed} {time.time()-t:.0f}s", flush=True)
    print("ALL DONE", flush=True)
