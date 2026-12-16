"""Generate the Krea-2 Turbo illustrations (no text) for each study's KIDS.md.
Runs one image at a time against the local mlx-serve server. Skips images that already exist.
Usage: python3 scripts/kids_art.py   (from the portfolio folder)
"""
import base64, json, os, sys, time, urllib.request

BASE = os.environ.get("MLX_SERVE_URL", "http://127.0.0.1:11234")
MODEL = "ddalcu/Krea-2-Turbo-MLX-Serve-mixed-4-8"
STYLE = (", all signs and labels blank, flat storybook illustration for children, bright friendly colors, soft cream background, rounded shapes, "
         "no text, no letters, no numbers, no words, no logos")
ROBOT = "a small friendly round robot helper with a clipboard"

ART = {
 "kestrel-dubworks": {
  "problem": ("A cheerful but overwhelmed cartoon worker at a small film dubbing studio, surrounded by towering piles of paper, "
              "a big movie screen showing a blank colorful scene, studio microphones, a ringing phone, a calendar, a messy desk, playful chaos", 101),
  "solution": (f"{ROBOT} calmly sorting neat stacks of paper into plain blank colored trays at a tidy film dubbing studio, "
               "a movie screen, microphones, a smiling grown-up manager giving a thumbs up, calm and organized", 112)},
 "brackwater-specialty": {
  "problem": ("A worried cartoon insurance helper at a desk buried in paper forms, in front of a small cozy brewery building with no sign, copper tanks "
              "and wooden barrels, a big umbrella over the brewery, a magnifying glass, one paper with a hidden storm cloud drawing, playful chaos", 211),
  "solution": (f"{ROBOT} holding a big umbrella over a small cozy brewery with copper tanks and barrels, a magnifying glass checking papers, "
               "a smiling senior grown-up with glasses giving a thumbs up, calm sunny day", 202)},
 "tallowmere-property": {
  "problem": ("A busy cartoon dispatcher juggling ringing phones in front of a row of small colorful shops, one shop with a leaking pipe and a puddle, "
              "one with a broken rooftop air conditioner, two identical plain blank vans with no writing racing to the same shop, shops with plain blank awnings and no signs, playful chaos", 311),
  "solution": (f"{ROBOT} pointing at a map of a row of small colorful shops, one plain blank van with no writing driving calmly to the right shop, shops with plain blank awnings and no signs, "
               "a wrench, a fixed pipe, a smiling shop owner waving, calm and organized", 312)},
 "fellwright-quist": {
  "problem": ("A tired cartoon office worker at a law office desk covered in tall stacks of timesheets and folders, a big wall clock, "
              "a laptop, a sneaky cartoon fox peeking from behind an envelope, playful chaos", 401),
  "solution": (f"{ROBOT} carefully checking a blank sheet of paper with a magnifying glass at a tidy law office desk, a neat stack of folders, "
               "a wall clock, a kind grown-up lawyer in a suit giving a thumbs up, calm and organized", 412)},
 "corvane-cold-chain": {
  "problem": ("A worried cartoon warehouse worker next to a refrigerated delivery truck, small medicine vials in a cooler box, "
              "a big thermometer with a snowflake and a sun, a long paper strip of temperature squiggles, gentle playful chaos", 501),
  "solution": (f"{ROBOT} checking a big friendly thermometer next to a refrigerated delivery truck, medicine vials safe in a blue cooler box, "
               "a kind grown-up pharmacist in a white coat giving a thumbs up, calm and organized", 502)},
 "thistlecombe-bank": {
  "problem": ("A worried cartoon bank worker at a desk buried in tall stacks of blank papers, through a big window a half-built wooden house frame "
              "with a small crane, a builder in a hard hat holding out a blank paper, a sneaky cartoon raccoon wearing a fake mustache hiding an envelope "
              "behind its back, a pink piggy bank, playful chaos", 621),
  "solution": (f"{ROBOT} checking blank papers with a magnifying glass in front of a half-built wooden house frame, a building inspector in a hard hat "
               "giving a thumbs up, a plain small bank building with white columns and no sign, a small locked treasure chest of gold coins, calm and organized", 632)},
 "wrenfield-health": {
  "problem": ("A rushed cartoon doctor in a white coat at a small clinic desk, buried in tall stacks of blank patient folders and curling blank fax paper, "
              "a fax machine spitting out pages, a big wall clock, a patient waiting patiently on a chair, a sneaky cartoon fox slipping a blank letter into a folder, playful chaos", 801),
  "solution": (f"{ROBOT} showing one open blank folder to a smiling cartoon doctor in a white coat with a stethoscope, a magnifying glass, "
               "a small locked filing cabinet, a happy patient on a chair in a tidy bright clinic room, calm and organized", 812)},
 "larkmoor-pictures": {
  "problem": ("A flustered cartoon office worker at a small movie studio, buried in tall stacks of blank contract papers and round film reel cans, "
              "an old film projector, two different cartoon delivery drivers both pulling on the same film reel, a musical note floating out of a reel, "
              "a sneaky cartoon fox slipping a blank paper with a fake ribbon seal onto the desk, a globe, playful chaos", 741),
  "solution": (f"{ROBOT} reading a big open book with a magnifying glass in a tidy library of film reel cans on wooden shelves, "
               "a globe, a musical note with a small green check mark, a kind grown-up lawyer in a suit giving a thumbs up, calm and organized", 752)},
 "rookhollow-ops": {
  "problem": ("A sleepy cartoon engineer in pajamas woken at night, sitting at a desk with screens showing only red warning lights and blank colorful blocks, "
              "a row of tall server cabinets with blinking lights, a ringing alarm bell, a moon in the window, tangled cables, a sneaky cartoon fox slipping a blank note into a server cabinet, playful chaos", 901),
  "solution": (f"{ROBOT} standing outside a locked glass door of a tidy server room with blue blinking server cabinets, politely showing a blank clipboard to a smiling "
               "grown-up engineer who holds a big golden key, green lights, a padlock, calm and organized", 912)},
}

def gen(prompt, seed, out):
    body = json.dumps({"model": MODEL, "prompt": prompt + STYLE, "size": "1920x1088", "seed": seed}).encode()
    req = urllib.request.Request(f"{BASE}/v1/images/generations", data=body, headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as r:
        d = json.load(r)
    open(out, "wb").write(base64.b64decode(d["data"][0]["b64_json"]))

if __name__ == "__main__":
    only = sys.argv[1:]  # optional: study/kind pairs like kestrel-dubworks/solution
    for study, kinds in ART.items():
        os.makedirs(f"{study}/images/raw", exist_ok=True)
        for kind, (prompt, seed) in kinds.items():
            out = f"{study}/images/raw/{kind}.png"
            if (only and f"{study}/{kind}" not in only) or (not only and os.path.exists(out)):
                continue
            t = time.time(); gen(prompt, seed, out)
            print(f"done {out} seed={seed} {time.time()-t:.0f}s", flush=True)
    print("ALL DONE", flush=True)
