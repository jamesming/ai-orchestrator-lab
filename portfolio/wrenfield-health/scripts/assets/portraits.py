"""Paint the synthetic patients' chart photos with Krea-2 Turbo on a local mlx-serve server.
Run (from wrenfield-health/): MLX_SERVE_URL=http://127.0.0.1:11235 python3 scripts/assets/portraits.py
Stdlib only. Skips photos that already exist. Not part of build_assets.sh: it needs the image server.
These people do not exist. Never use a real person's photo here.
"""
import base64, json, os, time, urllib.request

BASE = os.environ.get("MLX_SERVE_URL", "http://127.0.0.1:11234")
MODEL = "ddalcu/Krea-2-Turbo-MLX-Serve-mixed-4-8"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "fixtures", "photos")
STYLE = (", clinic registration photo for a medical chart, head and shoulders, facing the camera, relaxed neutral expression, "
         "plain light grey wall, soft even indoor light, natural skin texture, realistic photograph, no text, no logos")

# patientId: (appearance, seed). Ages match the dates of birth in seed.json as of 2026-12-10.
PEOPLE = {
    "pt-1001": ("a 65 year old woman with short silver-brown hair, round glasses, warm brown eyes, mustard cardigan", 1001),
    "pt-1002": ("a 72 year old man, heavyset, balding with a white moustache, plaid flannel shirt", 1002),
    "pt-1003": ("a 77 year old woman with curly white hair, thin face, pale blue blouse", 1003),
    "pt-1004": ("a 60 year old Black man with close-cropped greying hair and a short beard, navy polo shirt", 1004),
    "pt-1005": ("a 79 year old woman of East Asian heritage with straight grey bob hair, green knit sweater", 1005),
    # Same name and date of birth as pt-1004, in the other practice. Deliberately a different person.
    "pt-2004": ("a 60 year old white man with thinning sandy-grey hair, clean shaven, rimless glasses, brown jacket", 2004),
}

def gen(prompt, seed, path):
    body = json.dumps({"model": MODEL, "prompt": prompt + STYLE, "size": "1024x1024", "seed": seed}).encode()
    req = urllib.request.Request(BASE + "/v1/images/generations", body, {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as r:
        data = json.load(r)
    with open(path, "wb") as fh:
        fh.write(base64.b64decode(data["data"][0]["b64_json"]))

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for pid, (who, seed) in PEOPLE.items():
        path = os.path.join(OUT, f"{pid}.png")
        if os.path.exists(path):
            continue
        start = time.time()
        gen(who, seed, path)
        print(f"{pid}: {time.time() - start:.0f}s", flush=True)
