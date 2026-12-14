#!/usr/bin/env python3
"""Builds two extra learning assets for Fellwright & Quist from the real fixtures and the walkthrough's graph:

  desk.html          an interactive billing-partner desk for case 3 (write entries off and watch the totals change)
  cheat-sheet.pdf    a two-page printable summary of the agent (needs Google Chrome for the PDF and the diagram)

Run:  python3 portfolio/fellwright-quist/scripts/build_learning_assets.py
Nothing is typed in by hand: figures, entries, rules and case descriptions are read from the fixtures, the diagram from
walkthrough/src/fellwright/graph.generated.json.
"""
import html, json, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FX = ROOT / "fixtures"
GRAPH = ROOT.parent / "walkthrough/src/fellwright/graph.generated.json"
MERMAID_JS = ROOT.parent / "walkthrough/node_modules/mermaid/dist/mermaid.min.js"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

case = json.loads((FX / "case-03-hitl-escalation/case.json").read_text())
draft = case["mockLlm"]["draftInvoice"][0]["lines"]
exp = case["expected"]
reg = json.loads((FX / "ocg/ocg_registry.json").read_text())
ocg = next(o for o in reg if o["ocgId"] == "OCG-HMI-2026")
req = case["mockLlm"]["draftBudgetRequest"]
email = (FX / "case-03-hitl-escalation/email.txt").read_text()
policy = json.loads((FX / "seed.json").read_text())["billingPolicy"]["autoSubmitRequires"]

DESK = {
    "prebill": case["input"]["prebillId"], "matter": case["input"]["matterId"], "lines": draft,
    "budgetLeft": exp["invoice"]["total"] - exp["budgetOverrun"], "maxInvoice": policy["maxInvoice"], "reasons": exp["tierReasons"], "ocg": ocg["ocgId"],
    "preapprovalOver": ocg["rules"]["expensePreapprovalOver"], "deadline": req["dueToClientBy"],
    "email": email, "options": [o["id"] for o in exp["decisionPacket"]["options"]], "modelAsked": req["requestedIncrease"],
}

DESK_HTML = """<!doctype html><html lang="en"><meta charset="utf-8"><title>Fellwright billing partner desk (case 3)</title>
<style>
:root{color-scheme:dark}body{margin:0;font:15px/1.45 -apple-system,Helvetica,Arial,sans-serif;background:#0b1220;color:#e8eefc}
header{padding:14px 24px;background:#152036;border-bottom:1px solid #2a3a5c}h1{margin:0;font-size:20px}header small{color:#8ea0c4}
main{display:grid;grid-template-columns:1.4fr 1fr;gap:18px;padding:18px 24px}section{background:#152036;border:1px solid #2a3a5c;border-radius:12px;padding:14px 18px}
h2{margin:0 0 8px;font-size:15px;color:#8ea0c4;text-transform:uppercase;letter-spacing:.05em}table{width:100%;border-collapse:collapse;font-size:13px}
td,th{padding:4px 6px;text-align:left;border-bottom:1px solid #22304f}tr.line{cursor:pointer}tr.line:hover{background:#1b2a47}tr.off td{color:#6b7da3;text-decoration:line-through}
tr.off td:last-child{text-decoration:none;color:#34d399}.num{text-align:right;font-variant-numeric:tabular-nums}
.big{font-size:26px;font-weight:800}.bad{color:#fbbf24}.good{color:#34d399}.mono{font-family:ui-monospace,Menlo,monospace}
.pill{display:inline-block;padding:2px 9px;margin:2px 4px 2px 0;border:1px solid #fbbf24;color:#fbbf24;border-radius:99px;font:12px ui-monospace,Menlo,monospace}
button{background:#22304f;color:#e8eefc;border:1px solid #3a4f7d;border-radius:9px;padding:8px 12px;margin:4px 6px 4px 0;font:inherit;cursor:pointer}
button:hover{background:#2e4270}button.rec{border-color:#34d399}button.danger{border-color:#f87171}.note{color:#8ea0c4;font-size:13px}
#result{margin-top:10px;padding:10px 12px;border-radius:9px;border:1px solid #3a4f7d;min-height:20px}
</style>
<header><h1>Billing partner desk <small>· case 3 · __PREBILL__ · matter __MATTER__ · FICTITIOUS law firm, client and invoice</small></h1></header>
<main>
<section><h2>Draft invoice <span class="note">(click a time entry to write it off, click again to undo)</span></h2><table id="t"></table></section>
<section>
<h2>Decision packet</h2>
<div>Invoice <span class="big" id="total"></span></div>
<div class="note" id="split"></div>
<div style="margin-top:8px">Budget left: <b id="left"></b> &nbsp; <span id="gap"></span></div>
<div style="margin-top:8px" id="reasons"></div>
<div style="margin-top:8px" class="note">The model's stored reply asked the client for <b id="asked"></b>. Code asks for the real overrun: <b id="real"></b>.</div>
<div style="margin-top:8px" class="note">Fingerprint of exactly these lines: <span class="mono" id="hash"></span><br>(a demo hash. The lesson uses SHA-256, Secure Hash Algorithm 256-bit, and shows the real values.)</div>
<h2 style="margin-top:14px">Your answer</h2>
<div id="buttons"></div>
<div id="result" class="note">Pick an answer. Nothing is sent until you do.</div>
<p class="note">Simplified for the desk: the lesson's router also checks the write-off percentage and the validator. Rules at work: only write-offs are allowed (a lawyer can never add time here), an edit changes the fingerprint, and an approval only ever matches the fingerprint it was given for. Every status shown is one the lesson's graph really produced. See <a style="color:#60a5fa" href="graph-steps.html">graph-steps.html</a>.</p>
</section>
</main>
<script>
const D=__DATA__;const off=new Set();let approvedHash=null;
const usd=n=>"$"+n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const amount=l=>off.has(l.entry)?0:l.amount;
const hash=()=>{let h=0;const s=JSON.stringify(D.lines.map(l=>[l.entry,amount(l)]));for(const c of s)h=(h*31+c.charCodeAt(0))>>>0;return h.toString(16).padStart(8,"0")+"…"};
function draw(){
 const rows=D.lines.map(l=>`<tr class="line ${off.has(l.entry)?'off':''}" data-e="${l.entry}"><td>${l.entry}</td><td>${l.tk??'expense'}</td><td class="num">${l.hours??''}</td><td>${l.narrative}</td><td class="num">${usd(amount(l))}</td></tr>`).join("");
 t.innerHTML=`<tr><th>Entry</th><th>Who</th><th class="num">Hours</th><th>Work</th><th class="num">Amount</th></tr>`+rows;
 const fees=D.lines.filter(l=>l.tk).reduce((n,l)=>n+amount(l),0),exps=D.lines.filter(l=>!l.tk).reduce((n,l)=>n+amount(l),0),total=fees+exps;
 const over=Math.max(0,total-D.budgetLeft);
 document.getElementById("total").textContent=usd(total);split.textContent=`${usd(fees)} fees + ${usd(exps)} expenses`;
 gap.innerHTML=over?`<span class="bad">over by ${usd(over)}</span>`:`<span class="good">within budget</span>`;
 const r=[];if(total>D.maxInvoice)r.push("INVOICE_OVER_AUTO_LIMIT");if(over)r.push("OVER_BUDGET");if(D.lines.some(l=>!l.tk&&amount(l)>D.preapprovalOver))r.push("EXPENSE_NEEDS_PREAPPROVAL");
 reasons.innerHTML=r.length?r.map(x=>`<span class="pill">${x}</span>`).join(""):`<span class="good">No reasons left: the agent could submit this by itself.</span>`;
 asked.textContent=usd(D.modelAsked);real.textContent=usd(over);document.getElementById("hash").textContent=hash();
 buttons.innerHTML=(over?D.options:["SUBMIT"]).filter(o=>o!=="WRITE_DOWN").map(o=>`<button class="${o===D.options[1]&&over?'rec':''}" data-a="${o}">approve ${o}</button>`).join("")+`<button class="danger" data-a="reject">reject</button>`;
}
t.onclick=e=>{const tr=e.target.closest("tr.line");if(!tr||approvedHash)return;const id=tr.dataset.e;if(!D.lines.find(l=>l.entry===id).tk)return;off.has(id)?off.delete(id):off.add(id);result.textContent=off.size?`Edit: ${[...off].join(", ")} written off. In the real graph this goes back through the checker, then asks you again with the new fingerprint.`:"Pick an answer.";draw()};
buttons.onclick=e=>{const a=e.target.dataset.a;if(!a||approvedHash)return;
 const over=document.getElementById("gap").textContent.includes("over");
 if(a==="reject")result.innerHTML="<b>REJECTED_BY_PARTNER</b>: nothing submitted. The billing coordinator reworks the pre-bill.";
 else if(a==="REQUEST_BUDGET_FIRST")result.innerHTML="<b>HELD_PENDING_BUDGET</b>: the budget request goes to the contact on file. The invoice waits.";
 else result.innerHTML="<b>SUBMITTED_APPROVED</b>: the stored invoice is sent to the client's e-billing portal once"+(a==="SUBMIT_WITH_BUDGET_REQUEST"?", then the budget request goes out.":".");
 approvedHash=hash();document.querySelectorAll("button").forEach(b=>b.disabled=true)};
left.textContent=usd(D.budgetLeft);draw();
</script></html>"""


def build_desk():
    text = (DESK_HTML.replace("__DATA__", json.dumps(DESK))
            .replace("__PREBILL__", DESK["prebill"]).replace("__MATTER__", DESK["matter"]))
    (ROOT / "desk.html").write_text(text)


# ------------------------------------------------------------------ cheat sheet
def render_diagram() -> str:
    """The real graph, drawn by Mermaid in headless Chrome (the page writes the SVG into the DOM, which Chrome then prints)."""
    mermaid = json.loads(GRAPH.read_text())["mermaid"]
    work = Path(tempfile.mkdtemp(prefix="fq-diagram-"))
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
    cases = []
    for d in sorted(FX.glob("case-0*")):
        c = json.loads((d / "case.json").read_text())
        cases.append(f"<tr><td>{html.escape(d.name.split('-', 2)[2].replace('-', ' '))}</td><td>{html.escape(c['description'])}</td></tr>")
    return f"""<!doctype html><meta charset="utf-8"><title>Fellwright agent cheat sheet</title>
<style>@page{{size:Letter;margin:14mm}}body{{font:11px/1.4 -apple-system,Helvetica,Arial,sans-serif;color:#111}}h1{{font-size:20px;margin:0}}h2{{font-size:13px;margin:12px 0 4px;border-bottom:2px solid #b45309;padding-bottom:2px}}
.sub{{color:#555;margin-bottom:6px}}table{{border-collapse:collapse;width:100%}}td,th{{border:1px solid #ccc;padding:3px 6px;vertical-align:top;text-align:left}}th{{background:#f3efe6}}
.cols{{display:grid;grid-template-columns:1fr 1.15fr;gap:14px}}svg{{max-width:100%;height:auto;max-height:640px}}.pb{{page-break-before:always}}code{{background:#f3f3f3;padding:0 3px}}</style>
<h1>Fellwright &amp; Quist pre-bill agent: cheat sheet</h1>
<div class="sub">FICTITIOUS law firm, clients and invoices. Built from the lesson's final graph (LEARN-LANGGRAPH.md, step 14) and the demo files.</div>
<div class="cols"><div>
<h2>What it does</h2>
<p>At month end the billing system produces a <b>pre-bill</b> (a draft invoice) for each matter. The agent reads it and the matter's email thread, looks up the client's verified billing rules (<b>OCG</b>, outside counsel guidelines), drafts and checks the invoice, then either submits it to the client's e-billing portal by itself or stops and asks the billing partner.</p>
<h2>Who does what</h2>
<table><tr><th>Job</th><th>Done by</th><th>Why</th></tr>
<tr><td>Draft lines, write the budget request</td><td>AI model</td><td>Reads and writes well</td></tr>
<tr><td>Check every rule, recompute every sum</td><td>Plain code</td><td>Money must be exact</td></tr>
<tr><td>Decide anything outside the written limits</td><td>Billing partner</td><td>Judgement, accountability</td></tr>
<tr><td>Refuse an unsafe write</td><td>The billing server</td><td>Last line, even if the graph has a bug</td></tr></table>
<h2>Four safeguards to remember</h2>
<table><tr><th>Server answer</th><th>Meaning</th></tr>
<tr><td><code>INVOICE_QUARANTINED</code></td><td>The email looked like an attack. Even an approval can't submit it.</td></tr>
<tr><td><code>INVALID_APPROVAL_TOKEN</code></td><td>The approval was for a different invoice (different fingerprint).</td></tr>
<tr><td><code>OUTSIDE_DELEGATION</code></td><td>Auto-submit was claimed, but the stored tier is "audit".</td></tr>
<tr><td><code>UNKNOWN_ARGUMENT</code></td><td>A tool got an argument it doesn't define (for example a portal address).</td></tr></table>
<p>The same key twice gives the first answer back (<b>idempotency</b>), so a retry can't bill twice.</p>
<h2>Words</h2>
<table><tr><td><b>Pre-bill</b></td><td>The draft invoice for one matter</td></tr><tr><td><b>Block billing</b></td><td>Several tasks lumped into one time entry</td></tr>
<tr><td><b>UTBMS</b></td><td>Uniform Task-Based Management System: standard codes for legal work</td></tr><tr><td><b>LEDES</b></td><td>Legal Electronic Data Exchange Standard: the invoice file format portals accept</td></tr>
<tr><td><b>MCP</b></td><td>Model Context Protocol: how the agent talks to outside systems</td></tr><tr><td><b>Write-off</b></td><td>Time not charged. Allowed. Adding time is never allowed</td></tr></table>
</div><div><h2>The graph (generated from the lesson's code)</h2>{svg}
<div class="sub">Dotted arrows are decided by a router function. Try the same route in graph-steps.html.</div></div></div>
<h2>The five demo cases</h2>
<table><tr><th>Case</th><th>What happens</th></tr>{''.join(cases)}</table>
<h2>Case 3 in numbers</h2>
<table><tr><th>Invoice</th><td>${exp['invoice']['total']:,.2f} (fees ${exp['invoice']['fees']:,.2f} + expert ${exp['invoice']['expenses']:,.2f})</td></tr>
<tr><th>Budget left</th><td>${exp['invoice']['total'] - exp['budgetOverrun']:,.2f}, so over by ${exp['budgetOverrun']:,.2f}</td></tr>
<tr><th>Why a person decides</th><td>{', '.join(exp['tierReasons'])}</td></tr>
<tr><th>Partner's answers</th><td>approve (submit with budget request, or ask for budget first), edit (write entries off), reject</td></tr>
<tr><th>Edit E12 (9.0 h × $325)</th><td>Total falls to ${exp['resumeScenarios']['editWriteDown']['expectedRepacket']['total']:,.2f}, the fingerprint changes, and the old approval no longer works</td></tr></table>
<h2>Where to go next</h2>
<table><tr><td>See the agent step by step</td><td>graph-steps.html, graph-walkthrough.mp4, approval-walkthrough.mp4</td></tr>
<tr><td>Try the partner's choices yourself</td><td>desk.html</td></tr><tr><td>Build it</td><td>LEARN-LANGGRAPH.md (steps 0 to 15)</td></tr>
<tr><td>How the shared state updates</td><td>STATE-DIAGRAM.md</td></tr><tr><td>Who builds and reads the data</td><td>DATA-FLOW.md</td></tr></table>"""


def build_cheat_sheet():
    work = Path(tempfile.mkdtemp(prefix="fq-sheet-"))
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
