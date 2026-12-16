"""Krea-2 Turbo art for the "What is LangGraph?" infographic (no text in any image).
Usage (from portfolio/): python3 scripts/langgraph_art.py [name ...]   # names re-roll specific images
"""
import base64, json, os, sys, time, urllib.request

BASE = os.environ.get("MLX_SERVE_URL", "http://127.0.0.1:11234")
MODEL = "ddalcu/Krea-2-Turbo-MLX-Serve-mixed-4-8"
STYLE = (", all signs and labels blank, flat storybook illustration for children, bright friendly colors, soft cream background, "
         "rounded shapes, no text, no letters, no numbers, no words, no logos")
ICON = ", single centered sticker-style icon on a plain cream background, simple, bold outline" + STYLE
ROBOT = "a small friendly round white robot"

ART = {
 "hero": (f"{ROBOT} walking along a colorful winding board-game path made of round stepping stones, the path splits into two roads at a fork, "
          "one road loops back in a circle, a red stop sign with a smiling grown-up waiting beside it, a big ribbon bookmark flag planted by the path, "
          "the robot wears a small backpack, sunny meadow, top-down three-quarter view" + STYLE, "1920x1088", 601),
 "map":        ("a colorful folded treasure map with a dotted path and round stops" + ICON, "1024x1024", 611),
 "node":       ("one round colorful stepping stone with a little flag on it" + ICON, "1024x1024", 612),
 "edge":       ("a dotted path with an arrow connecting two round stepping stones" + ICON, "1024x1024", 613),
 "state":      ("a cute small backpack with papers and a pencil peeking out" + ICON, "1024x1024", 614),
 "fork":       ("a wooden signpost at a fork in a road with two blank arrow signs pointing different ways" + ICON, "1024x1024", 615),
 "loop":       ("a circular arrow made of a looping path with a small check mark bubble" + ICON, "1024x1024", 616),
 "checkpoint": ("a red ribbon bookmark tucked into a closed storybook" + ICON, "1024x1024", 617),
 "interrupt":  ("a red octagon stop sign next to a raised friendly hand" + ICON, "1024x1024", 618),
}

def gen(prompt, size, seed, out):
    body = json.dumps({"model": MODEL, "prompt": prompt, "size": size, "seed": seed}).encode()
    req = urllib.request.Request(f"{BASE}/v1/images/generations", data=body, headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as r:
        open(out, "wb").write(base64.b64decode(json.load(r)["data"][0]["b64_json"]))

if __name__ == "__main__":
    os.makedirs("images/langgraph/raw", exist_ok=True)
    only = sys.argv[1:]
    for name, (prompt, size, seed) in ART.items():
        out = f"images/langgraph/raw/{name}.png"
        if (only and name not in only) or (not only and os.path.exists(out)):
            continue
        t = time.time(); gen(prompt, size, seed, out); print(f"done {name} seed={seed} {time.time()-t:.0f}s", flush=True)
    print("ALL DONE", flush=True)
