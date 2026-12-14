# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["reportlab>=4.2", "pypdf>=5", "pillow>=10"]
# ///
"""Write chart.html: the patient chart as a doctor sees it today, before any AI. Opens straight from disk.
It deliberately shows no suggestions. Putting those on screen is the interface you will build."""
import csv, glob, html, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_assets import (CHUNKS, DEMO, MARK, PATIENTS, ROOT, SEED, TENANTS, FILLER_LABS, RANGES, age, chart_labs, flag, fx, notes_of, write)

E = lambda s: html.escape(str(s))
rel = lambda path: os.path.relpath(path, ROOT).replace(os.sep, "/")
REF = {**RANGES, **{f[0]: f[4] for f in FILLER_LABS}}

def table(head, rows):
    return "<table><tr>" + "".join(f"<th>{E(h)}</th>" for h in head) + "</tr>" + "".join(
        "<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows) + "</table>"

def link(path, label=None):
    return f'<a href="{E(rel(path))}" target="_blank">{E(label or os.path.basename(path))}</a>'

def documents(pid):
    t = PATIENTS[pid]["tenantId"]
    groups = [("Practice record", fx("ehr", t, pid)), ("From the patient", fx("patient-supplied", t, pid)), ("Faxed in", fx("fax", t, pid))]
    out = []
    for title, base in groups:
        files = sorted(f for f in glob.glob(os.path.join(base, "**", "*"), recursive=True) if os.path.isfile(f))
        if files:
            out.append(f"<h4>{title}</h4><ul>" + "".join(f"<li>{link(f)}</li>" for f in files) + "</ul>")
    if pid == "pt-1004":
        out.append("<h4>Held in the inbox (not part of the chart)</h4><ul>" +
                   "".join(f"<li class='bad'>{link(f)}</li>" for f in glob.glob(fx("inbox", t, "*.eml"))) + "</ul>")
    return "".join(out)

def claims(pid):
    rows = csv.DictReader(open(fx("external", PATIENTS[pid]["tenantId"], "payer-claims.csv")))
    return [[E(r["service_date"]), E(r["icd10"]), E(r["description"]), E(r["payer"])] for r in rows if r["patient_id"] == pid]

def panel(pid):
    p, d = PATIENTS[pid], DEMO[pid]
    t = TENANTS[p["tenantId"]]
    photo = fx("photos", f"{pid}.png")
    img = f'<img src="{E(rel(photo))}" alt="Synthetic chart photo of {E(p["name"])}">' if os.path.exists(photo) else '<div class="nophoto">No photo</div>'
    labs = sorted(chart_labs(pid), key=lambda l: (l["loinc"], l["date"]))
    labs += [l for l in p["labs"] if l["loinc"] in ("44261-6", "10230-1")]
    lab_rows = [[E(l["name"]), E(l["date"]), f'<b class="{"bad" if flag(l["loinc"], l["value"]) else ""}">{E(l["value"])} {flag(l["loinc"], l["value"])}</b>',
                 E(l["unit"]), E(REF[l["loinc"]])] for l in labs]
    notes = "".join(f"<div class='note'><b>{E(n['date'])}</b>" + "".join(f"<p><span>{E(s.title())}</span> {E(text)}</p>" for s, text, _ in n["sections"]) + "</div>"
                    for n in sorted(notes_of(pid).values(), key=lambda n: n["date"], reverse=True))
    outside = "".join(f"<div class='note'><b>{E(c['date'])}</b> outside echo, faxed<p>{E(c['text'])}</p></div>"
                      for c in CHUNKS if c["patientId"] == pid and c["docType"] == "outside_echo")
    banner = "" if p["tenantId"] == "t-jvfm" else (f'<div class="wall">{E(t["practice"])}: a Juniper Valley doctor can never open this chart. '
                                                  'It is shown here only so you can compare.</div>')
    return f"""<section id="{pid}" class="chart">{banner}
<header>{img}<div><h2>{E(p['name'])}</h2>
<p>{age(p['dob'])} years &middot; {E(d['sex'])} &middot; born {E(p['dob'])} &middot; ID {pid}</p>
<p>{E(t['practice'])} &middot; {E(t['clinician']['name'])}</p>
<p class="dim">{E(d['address'])} &middot; {E(d['phone'])} &middot; member {E(d['member'])}</p></div></header>
<div class="today"><b>Today, {SEED['asOf']}: {E(d['reason'])}</b><p>&ldquo;{E(d['own'])}&rdquo;</p><p class="dim">Vitals shown in the last note: {E(d['vitals'])}</p></div>
<div class="cols"><div><h3>Problem list</h3>{table(["Code", "Problem"], [[E(c['code']), E(c['label'])] for c in p['problems']])}</div>
<div><h3>Medicines</h3><ul>{"".join(f"<li>{E(m)}</li>" for m in p['meds'])}</ul></div></div>
<h3>Results</h3>{table(["Test", "Date", "Result", "Units", "Reference"], lab_rows)}
<h3>Notes</h3>{notes}{outside}
<h3>Insurance claims</h3>{table(["Date", "Code", "Description", "Payer"], claims(pid))}
<h3>Documents</h3>{documents(pid)}
</section>"""

def main():
    order = sorted(PATIENTS)
    buttons = "".join(
        f'<button data-id="{i}" class="{"" if PATIENTS[i]["tenantId"] == "t-jvfm" else "other"}">{E(PATIENTS[i]["name"])}<small>{i} &middot; {E(TENANTS[PATIENTS[i]["tenantId"]]["practice"])}</small></button>' for i in order)
    write(os.path.join(ROOT, "chart.html"), f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Wrenfield demo chart</title><style>
body{{margin:0;font:15px/1.45 system-ui,sans-serif;background:#eef1f5;color:#1c2430;display:flex;min-height:100vh}}
nav{{width:250px;background:#22304a;padding:12px;flex:none}} nav p{{color:#ffd27a;font-size:12px;font-weight:700}}
button{{display:block;width:100%;text-align:left;margin:0 0 6px;padding:9px;border:0;border-radius:7px;background:#31436a;color:#fff;font:inherit;cursor:pointer}}
button.on{{background:#fff;color:#1c2430}} small{{display:block;opacity:.7;font-size:11px}}
main{{flex:1;padding:20px;max-width:960px}} .chart{{display:none}} .chart.on{{display:block}}
header{{display:flex;gap:18px;background:#fff;padding:16px;border-radius:10px}} header img,.nophoto{{width:150px;height:150px;border-radius:10px;object-fit:cover;background:#ddd}}
h2{{margin:0}} header p{{margin:3px 0}} .dim{{color:#6b7482;font-size:13px}}
.wall{{background:#b3261e;color:#fff;font-weight:700;padding:10px 14px;border-radius:8px;margin-bottom:12px}} button.other{{border:2px solid #ff8a80;margin-top:18px}}
.today{{background:#fff7e0;border-left:5px solid #e0a100;padding:10px 14px;margin:14px 0;border-radius:6px}}
.cols{{display:flex;gap:20px;flex-wrap:wrap}} .cols>div{{flex:1;min-width:260px}}
table{{border-collapse:collapse;width:100%;background:#fff}} th,td{{border:1px solid #d5dbe3;padding:5px 8px;text-align:left;font-size:13.5px}} th{{background:#e6edf5}}
.note{{background:#fff;border-radius:8px;padding:10px 14px;margin-bottom:8px}} .note span{{font-weight:700;margin-right:6px}} .bad,.bad a{{color:#b3261e}}
@media(max-width:700px){{body{{display:block}} nav{{width:auto}}}}
</style></head><body>
<nav><p>{MARK}</p>{buttons}</nav>
<main>{"".join(panel(i) for i in order)}</main>
<script>
const show = id => {{
  document.querySelectorAll('.chart').forEach(s => s.classList.toggle('on', s.id === id));
  document.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.id === id));
}};
document.querySelectorAll('button').forEach(b => b.onclick = () => {{ location.hash = b.dataset.id; show(b.dataset.id); }});
show(document.getElementById(location.hash.slice(1)) ? location.hash.slice(1) : '{order[0]}');
</script></body></html>
""")
    print("chart.html built")

if __name__ == "__main__":
    main()
