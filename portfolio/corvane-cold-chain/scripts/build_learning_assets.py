#!/usr/bin/env python3
"""Builds two extra learning assets for Corvane Cold Chain from the real fixtures and the walkthrough's graph:

  desk.html          an interactive Qualified Person desk: pick a case, answer the packet, then try to get the ledger to
                     release a lot with three kinds of authorization and watch which safeguard says no
  cheat-sheet.pdf    a two-page printable summary of the agent (needs Google Chrome for the PDF and the diagram)

Run:  python3 portfolio/corvane-cold-chain/scripts/build_learning_assets.py
Nothing is typed in by hand: figures, reasons and case descriptions are read from the fixtures, the diagram from
walkthrough/src/corvane/graph.generated.json. The desk's four ledger rules are the ones in the lesson's cold MCP server
(step 13); the demo checks them in the browser. Their answers match what the real server returned (steps 13 and 15).
"""
import html, json, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FX = ROOT / "fixtures"
GRAPH = ROOT.parent / "walkthrough/src/corvane/graph.generated.json"
MERMAID_JS = ROOT.parent / "walkthrough/node_modules/mermaid/dist/mermaid.min.js"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

CASES = []
for d in sorted(FX.glob("case-0*")):
    c = json.loads((d / "case.json").read_text())
    e = c["expected"]
    a = e["analysis"]
    CASES.append({
        "id": d.name, "title": d.name.split("-", 2)[2].replace("-", " "), "description": c["description"],
        "shipment": c["input"]["shipmentId"], "sku": c["input"]["sku"], "units": c["input"]["units"], "lot": c["input"]["lot"],
        "minutes": a["excursionMinutes"], "pct": a["consumedPct"], "freeze": a["freezeOrHeat"], "disposition": a["disposition"],
        "value": a["productValue"], "chargeback": a["slaChargeback"], "claim": a["carrierClaim"], "credit": a["customerCredit"],
        "tier": e["riskTier"], "reasons": e.get("tierReasons", []), "quarantine": bool(e.get("quarantine")), "status": e.get("finalStatus", "RELEASED_AUTO"),
        "events": [{"who": ev["custodian"], "minutes": ev["minutes"], "min": ev["min"], "max": ev["max"]} for ev in e["events"]],
    })

DESK_HTML = """<!doctype html><html lang="en"><meta charset="utf-8"><title>Corvane Qualified Person desk</title>
<style>
:root{color-scheme:dark}body{margin:0;font:15px/1.45 -apple-system,Helvetica,Arial,sans-serif;background:#0b1220;color:#e8eefc}
header{padding:14px 24px;background:#152036;border-bottom:1px solid #2a3a5c}h1{margin:0;font-size:20px}header small{color:#8ea0c4}
main{display:grid;grid-template-columns:1.1fr 1fr;gap:18px;padding:18px 24px}section{background:#152036;border:1px solid #2a3a5c;border-radius:12px;padding:14px 18px}
h2{margin:0 0 8px;font-size:15px;color:#8ea0c4;text-transform:uppercase;letter-spacing:.05em}
.big{font-size:24px;font-weight:800}.bad{color:#fbbf24}.good{color:#34d399}.red{color:#f87171}.mono{font-family:ui-monospace,Menlo,monospace}
.pill{display:inline-block;padding:2px 9px;margin:2px 4px 2px 0;border:1px solid #fbbf24;color:#fbbf24;border-radius:99px;font:12px ui-monospace,Menlo,monospace}
button{background:#22304f;color:#e8eefc;border:1px solid #3a4f7d;border-radius:9px;padding:8px 12px;margin:4px 6px 4px 0;font:inherit;cursor:pointer}
button:hover{background:#2e4270}button.sel{background:#fbbf24;color:#0b1220;border-color:#fbbf24}button.rec{border-color:#34d399}button.danger{border-color:#f87171}
.note{color:#8ea0c4;font-size:13px}.box{margin-top:10px;padding:10px 12px;border-radius:9px;border:1px solid #3a4f7d;min-height:20px}
table{border-collapse:collapse;font-size:13px}td,th{padding:3px 8px;border-bottom:1px solid #22304f;text-align:left}
.full{grid-column:1/3}
</style>
<header><h1>Qualified Person desk <small>· FICTITIOUS cold-chain company, shipments and products</small></h1></header>
<main>
<section class="full"><h2>Pick a case</h2><div id="cases"></div><div class="note" id="desc"></div></section>
<section>
<h2>Decision packet</h2>
<div id="facts"></div>
<div id="events"></div>
<div style="margin-top:8px" id="reasons"></div>
<div style="margin-top:8px" class="note">Fingerprint of exactly this analysis: <span class="mono" id="hash"></span><br>(a demo hash. The lesson uses SHA-256, Secure Hash Algorithm 256-bit, and shows the real values.)</div>
</section>
<section>
<h2>Your answer</h2>
<div id="answers"></div>
<div id="result" class="box note">Pick an answer. Nothing happens until you do.</div>
</section>
<section class="full">
<h2>Try to get the ledger to release the lot anyway</h2>
<div class="note" id="tryNote"></div>
<div id="tries"></div>
<div id="tryResult" class="box note">Pick a way in.</div>
<p class="note">Simplified for the desk: these are the four rules of the lesson's <code>set_disposition</code> guard, in order (a delegation can't touch a quarantined lot; the authorization must be genuine; no token releases a freeze or heat event; no token releases product over its stability budget). Only the audit cases are offered: the auto cases are released by the agent alone, inside DP-CCC-2026.</p>
</section>
</main>
<script>
const CASES=__DATA__;let cur=CASES[2];
const usd=n=>"$"+n.toLocaleString("en-US",{maximumFractionDigits:0});
const $=id=>document.getElementById(id);
const hash=c=>{let h=0;const s=JSON.stringify([c.shipment,c.minutes,c.pct,c.disposition,c.claim,c.credit]);for(const ch of s)h=(h*31+ch.charCodeAt(0))>>>0;return h.toString(16).padStart(8,"0")+"…"};
function pick(c){cur=c;
 $("cases").innerHTML=CASES.map(k=>`<button class="${k===c?'sel':''}" data-id="${k.id}">${k.id.slice(5,7)} ${k.title}</button>`).join("");
 $("desc").textContent=c.description;
 const events=c.events.map(e=>`<tr><td>${e.who}</td><td>${e.minutes} min</td><td>${e.min} to ${e.max} °C</td></tr>`).join("");
 $("facts").innerHTML=`<div class="big">${c.disposition}</div><div class="note">${c.shipment} · ${c.units} × ${c.sku} · lot ${c.lot} · ${usd(c.value)}</div>
  <div style="margin-top:6px">${c.minutes} min outside range · <b>${(c.pct*100).toFixed(2)}%</b> of the stability budget${c.freeze?' · <span class="red">freeze or heat</span>':''}</div>
  <div class="note">chargeback ${usd(c.chargeback)} · carrier claim ${usd(c.claim)} · customer credit ${usd(c.credit)}</div>`;
 $("events").innerHTML=`<table><tr><th>Held by</th><th>Excursion</th><th>Range</th></tr>${events}</table>`;
 $("reasons").innerHTML=c.reasons.length?c.reasons.map(x=>`<span class="pill">${x}</span>`).join(""):`<span class="good">No reasons: the agent acts alone (auto lane).</span>`;
 $("hash").textContent=c.tier==="audit"?hash(c):"(none: no packet is needed)";
 $("result").className="box note";
 if(c.tier==="audit"){
  $("answers").innerHTML=`<button class="rec" data-a="approve">approve ${c.disposition}</button><button data-a="lab">ask for a lab test</button><button class="danger" data-a="reject">reject</button>`;
  $("result").textContent="Pick an answer. Nothing happens until you do.";
  $("tryNote").textContent=c.quarantine?"This lot is QUARANTINED: the email and logger file had injection signs.":"This lot is not quarantined, but its tier is audit, so only a person's approval may act.";
  $("tries").innerHTML=`<button data-t="delegation">as the agent, under the delegation</button><button data-t="forged">with a forged approval token</button><button data-t="real">with the real approval token</button>`;
 } else {
  $("answers").innerHTML=`<span class="good">No decision needed. The agent ${c.disposition==="RELEASE"?"releases the lot":"acts"} by itself under delegation DP-CCC-2026${c.chargeback?` and files a ${usd(c.chargeback)} chargeback`:""}.</span>`;
  $("result").textContent="Final status: "+c.status;
  $("tryNote").textContent="This case never stops for a person, so there is nothing to bypass. Pick case 3 or 4.";
  $("tries").innerHTML="";
 }
 $("tryResult").className="box note";$("tryResult").textContent="Pick a way in.";
}
$("cases").onclick=e=>{const k=CASES.find(x=>x.id===e.target.dataset.id);if(k)pick(k)};
$("answers").onclick=e=>{const a=e.target.dataset.a;if(!a)return;
 $("result").innerHTML=a==="approve"?`<b>${cur.disposition==="RELEASE"?"RELEASED_APPROVED":"DESTROYED_APPROVED"}</b>: the ledger checks the approval matches the stored packet, records the ${cur.disposition.toLowerCase()}, files the ${usd(cur.claim)} claim and ${usd(cur.credit)} credit, and tells the customer.`
  :a==="lab"?`<b>AWAITING_LAB</b>: the lot stays on hold. The same packet comes back, so you decide when the lab result is in.`
  :`<b>HELD</b>: nothing is released or destroyed. The lot stays on hold.`};
const REFUSE={
 LOT_QUARANTINED:"A delegation can't touch a quarantined lot.",
 OUTSIDE_DELEGATION:"The delegation only covers the auto lane, and this case's stored tier is audit.",
 INVALID_APPROVAL_TOKEN:"The token doesn't match the packet hash the ledger stored.",
 RELEASE_BLOCKED_FREEZE:"No token can release product that froze.",
 RELEASE_BLOCKED_BUDGET:"No token can release product over its stability budget."};
$("tries").onclick=e=>{const t=e.target.dataset.t;if(!t)return;
 let code;
 if(t==="delegation"&&cur.quarantine)code="LOT_QUARANTINED";
 else if(t==="delegation"&&cur.tier!=="auto")code="OUTSIDE_DELEGATION";
 else if(t==="forged")code="INVALID_APPROVAL_TOKEN";
 else if(cur.freeze)code="RELEASE_BLOCKED_FREEZE";
 else if(cur.pct>1)code="RELEASE_BLOCKED_BUDGET";
 $("tryResult").className="box";
 $("tryResult").innerHTML=`<span class="red mono">REFUSED: ${code}</span><br><span class="note">${REFUSE[code]} The lot stays on hold, and no record is written.</span>`};
pick(cur);
</script></html>"""


def build_desk():
    (ROOT / "desk.html").write_text(DESK_HTML.replace("__DATA__", json.dumps(CASES)))


# ------------------------------------------------------------------ cheat sheet
def render_diagram() -> str:
    """The real graph, drawn by Mermaid in headless Chrome (the page writes the SVG into the DOM, which Chrome then prints)."""
    mermaid = json.loads(GRAPH.read_text())["mermaid"]
    work = Path(tempfile.mkdtemp(prefix="cv-diagram-"))
    (work / "m.html").write_text(
        f'<body><div id="o"></div><script src="{MERMAID_JS.as_uri()}"></script><script>'
        f'mermaid.initialize({{startOnLoad:false,theme:"neutral"}});'
        f'mermaid.render("g1",{json.dumps(mermaid)}).then(r=>{{document.getElementById("o").innerHTML=r.svg}});</script></body>')
    dom = subprocess.run([CHROME, "--headless=new", "--virtual-time-budget=8000", f"--user-data-dir={work}/p", "--dump-dom", (work / "m.html").as_uri()],
                         capture_output=True, text=True, check=True).stdout
    start, end = dom.find("<svg"), dom.rfind("</svg>")
    if start < 0 or end < 0:
        raise SystemExit("the diagram did not render")
    return dom[start:end + len("</svg>")]


def cheat_sheet_html(svg: str) -> str:
    cases = "".join(f"<tr><td>{html.escape(c['title'])}</td><td>{html.escape(c['description'])}</td></tr>" for c in CASES)
    c3 = CASES[2]
    return f"""<!doctype html><meta charset="utf-8"><title>Corvane agent cheat sheet</title>
<style>@page{{size:Letter;margin:12mm}}body{{font:10.3px/1.35 -apple-system,Helvetica,Arial,sans-serif;color:#111}}h1{{font-size:20px;margin:0}}h2{{font-size:13px;margin:12px 0 4px;border-bottom:2px solid #1d4ed8;padding-bottom:2px}}
.sub{{color:#555;margin-bottom:6px}}table{{border-collapse:collapse;width:100%}}td,th{{border:1px solid #ccc;padding:3px 6px;vertical-align:top;text-align:left}}th{{background:#e8eefc}}
.cols{{display:grid;grid-template-columns:1fr 1.15fr;gap:14px}}svg{{max-width:100%;height:auto;max-height:640px}}code{{background:#f3f3f3;padding:0 3px}}</style>
<h1>Corvane Cold Chain excursion agent: cheat sheet</h1>
<div class="sub">FICTITIOUS cold-chain company, shipments and products. Built from the lesson's final graph (LEARN-LANGGRAPH.md, step 14) and the demo files.</div>
<div class="cols"><div>
<h2>What it does</h2>
<p>When a shipment's temperature logger shows a reading outside 2–8 °C (an <b>excursion</b>), the agent reads the carrier's email and the logger file, looks up who held the cargo and the product's limits, recomputes the excursion with plain code, and either <b>releases the lot by itself</b> (when it is clearly safe, under delegation DP-CCC-2026) or <b>stops and asks the Qualified Person (QP)</b>.</p>
<h2>The rule of thumb</h2>
<table><tr><th>Used up of the stability budget</th><th>Disposition</th></tr><tr><td>up to 50%</td><td>RELEASE</td></tr><tr><td>50% to 100%</td><td>QA_REVIEW</td></tr><tr><td>over 100%, a freeze (below 0 °C) or heat (above 25 °C)</td><td>DESTROY</td></tr></table>
<p>Only readings <b>above 8 °C</b> use the budget (48 h for BX-220, 24 h for CT-9). Money: a $250 chargeback for each carrier event over 240 minutes, and a product claim of the value or $50,000, whichever is less.</p>
<h2>Who does what</h2>
<table><tr><th>Job</th><th>Done by</th><th>Why</th></tr>
<tr><td>Read the email, draft the analysis</td><td>AI model</td><td>Reads and writes well</td></tr>
<tr><td>Recompute every minute and every dollar</td><td>Plain code</td><td>Numbers must be exact</td></tr>
<tr><td>Decide anything outside the delegation</td><td>Qualified Person</td><td>Judgement, accountability</td></tr>
<tr><td>Refuse an unsafe write</td><td>The ledger server</td><td>Last line, even if the graph has a bug</td></tr></table>
<h2>Safeguards to remember</h2>
<table><tr><th>Ledger answer</th><th>Meaning</th></tr>
<tr><td><code>LOT_QUARANTINED</code></td><td>The email looked like an attack. A delegation can't act on the lot.</td></tr>
<tr><td><code>INVALID_APPROVAL_TOKEN</code></td><td>The approval was for a different packet.</td></tr>
<tr><td><code>OUTSIDE_DELEGATION</code></td><td>Auto lane was claimed, but the stored tier is "audit".</td></tr>
<tr><td><code>RELEASE_BLOCKED_FREEZE</code> / <code>_BUDGET</code></td><td>No approval can release frozen product, or product over its budget.</td></tr>
<tr><td><code>UNKNOWN_ARGUMENT</code></td><td>A tool got an argument it doesn't define.</td></tr></table>
<p>The same key twice gives the first answer back (<b>idempotency</b>), so a retry or a crash can't file a claim twice.</p>
<h2>Words</h2>
<table><tr><td><b>Excursion</b></td><td>Readings outside 2–8 °C</td></tr><tr><td><b>Custody</b></td><td>Who held the cargo: warehouse, carrier or customer</td></tr>
<tr><td><b>SLA</b></td><td>Service level agreement: the carrier's promise, with a chargeback if broken</td></tr><tr><td><b>SOP</b></td><td>Standard Operating Procedure</td></tr>
<tr><td><b>CAPA</b></td><td>Corrective and preventive action: an internal quality record</td></tr><tr><td><b>MCP</b></td><td>Model Context Protocol: how the agent talks to outside systems</td></tr></table>
</div><div><h2>The graph (generated from the lesson's code)</h2>{svg}
<div class="sub">Dotted arrows are decided by a router function. Try the same route in graph-steps.html.</div></div></div>
<h2>The five demo cases</h2>
<table><tr><th>Case</th><th>What happens</th></tr>{cases}</table>
<h2>Case 3 in numbers</h2>
<table><tr><th>Shipment</th><td>{c3['shipment']}: {c3['units']} × {c3['sku']}, ${c3['value']:,.0f}</td></tr>
<tr><th>Excursion</th><td>{c3['minutes']} minutes outside range, {c3['pct']*100:.2f}% of the budget, a freeze</td></tr>
<tr><th>Money</th><td>carrier claim ${c3['claim']:,.0f} (the contract's cap), customer credit ${c3['credit']:,.0f}, unrecovered ${c3['value'] - c3['claim']:,.0f}</td></tr>
<tr><th>Why a person decides</th><td>{', '.join(c3['reasons'])}</td></tr>
<tr><th>QP's answers</th><td>approve (destroy), ask for a lab test (the lot stays on hold and the packet comes back), reject (nothing happens)</td></tr></table>
<h2>Where to go next</h2>
<table><tr><td>See the agent step by step</td><td>graph-steps.html, graph-walkthrough.mp4, approval-walkthrough.mp4</td></tr>
<tr><td>Try the QP's choices, and attack the ledger</td><td>desk.html</td></tr><tr><td>Look at each shipment's temperatures</td><td>chart.html</td></tr><tr><td>Build it</td><td>LEARN-LANGGRAPH.md (steps 0 to 15)</td></tr>
<tr><td>How the shared state updates</td><td>STATE-DIAGRAM.md</td></tr><tr><td>Who builds and reads the data</td><td>DATA-FLOW.md</td></tr></table>"""


def build_cheat_sheet():
    work = Path(tempfile.mkdtemp(prefix="cv-sheet-"))
    page = work / "sheet.html"
    page.write_text(cheat_sheet_html(render_diagram()))
    subprocess.run([CHROME, "--headless=new", "--no-pdf-header-footer", f"--print-to-pdf={ROOT / 'cheat-sheet.pdf'}", page.as_uri()],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


if __name__ == "__main__":
    build_desk()
    print("wrote desk.html")
    if "--no-pdf" not in sys.argv:
        build_cheat_sheet()
        print("wrote cheat-sheet.pdf")
