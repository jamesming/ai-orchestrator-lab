"""Krea-2 Turbo art for the "LangChain first" infographic (no text in any image).
Usage (from portfolio/): MLX_SERVE_URL=http://127.0.0.1:11235 python3 scripts/langchain_art.py [name ...]
"""
import base64, json, os, sys, time, urllib.request

BASE = os.environ.get("MLX_SERVE_URL", "http://127.0.0.1:11234")
MODEL = "ddalcu/Krea-2-Turbo-MLX-Serve-mixed-4-8"
STYLE = (", all signs and labels blank, flat storybook illustration for children, bright friendly colors, soft cream background, "
         "rounded shapes, no text, no letters, no numbers, no words, no logos")
ICON = ", single centered sticker-style icon on a plain cream background, simple, bold outline" + STYLE
ROBOT = "a small friendly round white robot"

ART = {
 "hero":      (f"{ROBOT} standing at a wooden workbench full of colorful chunky building blocks and tools, a wrench, a magnifying glass, "
               "a speech bubble block, a pipe piece, a small treasure map rolled up on the side, sunny workshop, three-quarter view" + STYLE, "1920x1088", 701),
 "messages":  ("two round speech bubbles chatting back and forth, one blue and one orange" + ICON, "1024x1024", 711),
 "prompts":   ("a fill-in-the-blank card with empty blank slots and a pencil beside it, next to a small funnel" + ICON, "1024x1024", 712),
 "structured":("a tidy cabinet with small labeled drawers, each drawer holding one neat item, labels blank" + ICON, "1024x1024", 713),
 "tools":     ("a friendly wrench and screwdriver crossing each other with a small robot hand reaching for them" + ICON, "1024x1024", 714),
 "retriever": ("a magnifying glass hovering over a small bookshelf of colorful books, one book glowing" + ICON, "1024x1024", 715),
 "chain":     ("three colorful pipe sections joined end to end in a straight line with a small ball rolling through" + ICON, "1024x1024", 716),
 "bridge":    ("a small friendly wooden bridge crossing a stream, a straight road on one side and a forked road on the other side" + ICON, "1024x1024", 717),
}

def gen(prompt, size, seed, out):
    body = json.dumps({"model": MODEL, "prompt": prompt, "size": size, "seed": seed}).encode()
    req = urllib.request.Request(f"{BASE}/v1/images/generations", data=body, headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as r:
        open(out, "wb").write(base64.b64decode(json.load(r)["data"][0]["b64_json"]))

if __name__ == "__main__":
    os.makedirs("langchain/raw", exist_ok=True)
    only = sys.argv[1:]
    for name, (prompt, size, seed) in ART.items():
        out = f"langchain/raw/{name}.png"
        if (only and name not in only) or (not only and os.path.exists(out)):
            continue
        t = time.time(); gen(prompt, size, seed, out); print(f"done {name} seed={seed} {time.time()-t:.0f}s", flush=True)
    print("ALL DONE", flush=True)
