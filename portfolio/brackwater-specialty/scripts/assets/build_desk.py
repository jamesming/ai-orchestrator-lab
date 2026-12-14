"""Write desk.html: what a Brackwater underwriter has in front of them TODAY, before any agent. Opens from disk.

It deliberately computes no premium and suggests nothing: that is the work the agent takes over.
It shows each document as a person sees it, so case 4's hidden text is not visible here.
"""
import html, re
from common import *

E = lambda s: html.escape(str(s))


def table(head, rows):
    return "<table><tr>" + "".join(f"<th>{E(h)}</th>" for h in head) + "</tr>" + "".join(
        "<tr>" + "".join(f"<td>{E(c)}</td>" for c in r) + "</tr>" for r in rows) + "</table>"


def visible(cid, name):
    out = []
    for line in text_lines(cid, name):
        m = re.match(r"^p1 \{+(\S+?),(\S+?),(\w+)\}+ (.*)$", line)
        if not m:
            out.append(line)
        elif m.group(1) != "#FFFFFF" and m.group(3) == "fill":
            out.append(m.group(4))
    return "\n".join(out)


def panel(seed, cid):
    case = load_case(cid); h, body = email_parts(cid); sub = case["input"]["submissionId"]
    spec = case["mockLlm"]["extract"]   # only used for the FEIN, to look up what the two other systems hold
    body = re.sub(r"<!--[\s\S]*?-->", "", body); body = re.sub(r"<[^>]+>", "", body).strip()
    claims = seed["claimLedger"].get(spec["fein"], [])
    links = [f"fixtures/inbox/{cid}/message.eml", f"fixtures/inbox/{cid}/attachments/application-{sub}.pdf",
             f"fixtures/inbox/{cid}/attachments/loss-run-{sub}.pdf", f"fixtures/reference/rating-manual-{seed['ratingTables']['id']}.pdf",
             f"fixtures/reference/authority-grant-{seed['authorityGrant']['id']}.pdf"]
    return f"""<section id="{cid}">
<h2>{E(sub)} &middot; {E(spec['insured'])}</h2><img src="site-cards/{E(sub)}.png" alt="Drawing of the insured site">
<h3>Broker email</h3><div class="doc"><b>{E(h['From'])}</b><br>{E(h['Subject'])}<pre>{E(body)}</pre></div>
<div class="cols"><div><h3>Application (PDF)</h3><pre class="doc">{E(visible(cid, 'application.pdf.txt'))}</pre></div>
<div><h3>Broker loss run (PDF)</h3><pre class="doc">{E(visible(cid, 'loss-run.pdf.txt'))}</pre></div></div>
<h3>ClaimLedger lookup (separate system)</h3>{table(['Date', 'Type', 'Incurred', 'Status'], [[c['date'], c['type'], money(c['incurred']), c['status']] for c in claims]) if claims else '<p class="doc">No claims on file for this FEIN.</p>'}
<h3>Inspection calendar (separate system)</h3><p class="doc">Last loss-control visit: <b>{E(seed['inspectionHistory'].get(spec['fein'], 'never'))}</b></p>
<h3>Open these too</h3><ul>{"".join(f'<li><a href="{E(l)}" target="_blank">{E(l.split("/")[-1])}</a></li>' for l in links)}</ul>
<p class="todo">Still to do by hand: key in the data, rate it, justify every credit, check the authority grant, then quote, bind and email.</p>
</section>"""


def main(root):
    init(root); seed = load_seed()
    nav = "".join(f'<button data-id="{c}">{E(load_case(c)["mockLlm"]["extract"]["insured"])}<small>{E(load_case(c)["input"]["submissionId"])}</small></button>' for c in CASES)
    write(p("desk.html"), f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Brackwater underwriter's desk</title><style>
body{{margin:0;font:15px/1.45 system-ui,sans-serif;background:#eef1f5;color:#1c2430;display:flex;min-height:100vh}}
nav{{width:250px;background:#22304a;padding:12px;flex:none}} nav p{{color:#ffd27a;font-size:12px;font-weight:700}}
button{{display:block;width:100%;text-align:left;margin:0 0 6px;padding:9px;border:0;border-radius:7px;background:#31436a;color:#fff;font:inherit;cursor:pointer}}
button.on{{background:#fff;color:#1c2430}} small{{display:block;opacity:.7;font-size:11px}}
main{{flex:1;padding:20px;max-width:960px;min-width:0}} section{{display:none}} section.on{{display:block}} img{{max-width:100%;border-radius:10px}}
.doc{{background:#fff;border-radius:8px;padding:10px 14px}} pre{{white-space:pre-wrap;font-size:13px}}
.cols{{display:flex;gap:20px;flex-wrap:wrap}} .cols>div{{flex:1;min-width:280px}}
table{{border-collapse:collapse;width:100%;background:#fff}} th,td{{border:1px solid #d5dbe3;padding:5px 8px;text-align:left;font-size:13.5px}} th{{background:#e6edf5}}
.todo{{background:#fff7e0;border-left:5px solid #e0a100;padding:10px 14px;border-radius:6px}}
@media(max-width:700px){{body{{display:block}} nav{{width:auto}}}}
</style></head><body>
<nav><p>{E(MARK)}</p>{nav}</nav>
<main>{"".join(panel(seed, c) for c in CASES)}</main>
<script>
const show = id => {{
  document.querySelectorAll('section').forEach(s => s.classList.toggle('on', s.id === id));
  document.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.id === id));
}};
document.querySelectorAll('button').forEach(b => b.onclick = () => {{ location.hash = b.dataset.id; show(b.dataset.id); }});
show(document.getElementById(location.hash.slice(1)) ? location.hash.slice(1) : '{CASES[0]}');
</script></body></html>
""")
    print("desk.html built")
