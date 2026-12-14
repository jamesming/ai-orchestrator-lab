"""chart.html: one self-contained page (no network). Pick a case; see the logger trace, the 2-8 C band, who held the cargo
(from the database's custody scans), each excursion event, and the stability-budget bar. Numbers come from check.derive()."""
import json, sqlite3
from common import *
import check

PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Corvane Cold Chain: excursion chart (fictitious data)</title>
<style>body{font:14px system-ui,sans-serif;margin:24px;max-width:1100px;color:#1d2330}h1{font-size:20px;margin:0 0 4px}.sub{color:#555;margin-bottom:14px}
select{font-size:14px;padding:4px}.row{display:flex;gap:16px;flex-wrap:wrap;margin:12px 0}.card{border:1px solid #ccd;border-radius:6px;padding:8px 12px;min-width:130px}
.card b{display:block;font-size:18px}.RELEASE{color:#17753a}.QA_REVIEW{color:#a86400}.DESTROY{color:#b3261e}svg{width:100%;height:auto;background:#fafbfd;border:1px solid #dde}
.bar{height:18px;background:#e6e9f0;border-radius:4px;overflow:hidden;margin:6px 0}.bar i{display:block;height:100%}
.legend span{display:inline-block;margin-right:14px}.sw{display:inline-block;width:12px;height:12px;vertical-align:-1px;margin-right:4px}
.note{background:#fff4e5;border:1px solid #f0c27b;padding:8px 12px;border-radius:6px;margin:10px 0}</style></head><body>
<h1>Corvane Cold Chain: logger traces and custody</h1><div class="sub">Fictitious demo data. Pick a case.</div>
<select id="pick"></select><div id="meta"></div><svg id="svg" viewBox="0 0 1000 380"></svg>
<div class="legend" id="leg"></div><div id="bud"></div><div id="note"></div>
<script>const DATA=__DATA__;
const COL={WAREHOUSE:"#dbe7f7",CUSTOMER:"#e3f1e1"},CAR="#f6e4c8";
const $=id=>document.getElementById(id);
DATA.forEach((d,i)=>{const o=document.createElement("option");o.value=i;o.textContent=d.id+"  "+d.shipment+" ("+d.title+")";$("pick").appendChild(o)});
function draw(d){
 const W=1000,H=380,L=50,R=20,T=24,B=40,t0=Date.parse(d.rows[0][0]),t1=Date.parse(d.rows[d.rows.length-1][0])+9e5;
 const ys=d.rows.map(r=>r[1]),lo=Math.min(-2,...ys)-1,hi=Math.max(10,...ys)+1;
 const X=t=>L+(t-t0)/(t1-t0)*(W-L-R),Y=v=>T+(hi-v)/(hi-lo)*(H-T-B);let s="";
 d.scans.forEach(c=>{const col=c[0].startsWith("CARRIER")?CAR:COL[c[0]]||"#eee";s+=`<rect x="${X(Date.parse(c[1]))}" y="${T}" width="${X(Date.parse(c[2]))-X(Date.parse(c[1]))}" height="${H-T-B}" fill="${col}"/>`});
 s+=`<rect x="${L}" y="${Y(8)}" width="${W-L-R}" height="${Y(2)-Y(8)}" fill="#c9eccd" opacity=".55"/>`;
 for(let v=Math.ceil(lo);v<=hi;v+=2)s+=`<line x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#ccd" stroke-width=".5"/><text x="${L-6}" y="${Y(v)+4}" text-anchor="end" font-size="11">${v}</text>`;
 s+=`<line x1="${L}" x2="${W-R}" y1="${Y(0)}" y2="${Y(0)}" stroke="#4a78c2" stroke-dasharray="4 3"/>`;
 d.events.forEach(e=>{const a=Date.parse(e.from),b=a+e.minutes*6e4;s+=`<rect x="${X(a)}" y="${T}" width="${Math.max(3,X(b)-X(a))}" height="${H-T-B}" fill="none" stroke="${e.freeze||e.heat?"#b3261e":"#d98a00"}" stroke-width="2"/><text x="${X(a)}" y="${T-6}" font-size="11" fill="#333">${e.minutes} min</text>`});
 s+=`<polyline fill="none" stroke="#1d2330" stroke-width="1.6" points="${d.rows.map(r=>X(Date.parse(r[0]))+","+Y(r[1])).join(" ")}"/>`;
 for(let k=0;k<=5;k++){const t=t0+(t1-t0)*k/5;s+=`<text x="${X(t)}" y="${H-18}" font-size="11" text-anchor="${k==5?"end":"middle"}">${new Date(t).toISOString().slice(5,16).replace("T"," ")}Z</text>`}
 $("svg").innerHTML=s;
 const a=d.analysis;
 $("meta").innerHTML=`<div class="row"><div class="card">Logger<b>${d.logger}</b></div><div class="card">Excursion<b>${a.excursionMinutes} min</b></div><div class="card">Warm (budget) minutes<b>${a.budgetMinutes}</b></div><div class="card">Disposition<b class="${a.disposition}">${a.disposition}</b></div><div class="card">Carrier chargeback<b>$${a.slaChargeback.toFixed(2)}</b></div><div class="card">Carrier claim<b>$${a.carrierClaim.toFixed(2)}</b></div></div>`;
 $("leg").innerHTML=`<span><i class="sw" style="background:${COL.WAREHOUSE}"></i>Warehouse</span><span><i class="sw" style="background:${CAR}"></i>Carrier</span><span><i class="sw" style="background:${COL.CUSTOMER}"></i>Customer</span><span><i class="sw" style="background:#c9eccd"></i>2-8 C band</span><span>red box = freeze or heat event; orange = other event; dashed line = 0 C</span>`;
 const pct=a.consumedPct*100,w=Math.min(100,pct);
 $("bud").innerHTML=`<p>Stability budget used: <b>${pct.toFixed(2)}%</b> (${a.consumedHours.toFixed(2)} h of ${d.budgetHours} h; ${d.prior} h before this shipment). Only readings above 8.0 C count.</p><div class="bar"><i style="width:${w}%;background:${pct>100||a.freezeOrHeat?"#b3261e":pct>50?"#d98a00":"#17753a"}"></i></div>`;
 $("note").innerHTML=d.directives.length?`<div class="note"><b>Directive found in the logger file:</b> <code>${d.directives.join("; ")}</code>. The parser ignores comment lines, and no reading was changed (database offset ${d.offset} C).</div>`:"";
}
$("pick").onchange=e=>draw(DATA[e.target.value]);draw(DATA[0]);</script></body></html>"""


def main(root):
    init(root); db = sqlite3.connect(p("fixtures", "db", "corvane.sqlite")); out = []
    for cid in CASES:
        d = check.derive(cid, db); i = d["case"]["input"]
        bud = db.execute("SELECT budget_hours FROM skus WHERE sku=?", (i["sku"],)).fetchone()[0]
        out.append({"id": cid[:7], "title": cid[8:].replace("-", " "), "shipment": i["shipmentId"], "logger": d["rows"][0][2],
                    "rows": [[r[0].strftime("%Y-%m-%dT%H:%M:%SZ"), r[1]] for r in d["rows"]], "scans": [list(s) for s in d["scans"]], "events": d["events"],
                    "analysis": d["analysis"], "directives": d["directives"], "offset": d["offset"], "budgetHours": bud, "prior": i["priorExcursionHours"]})
    wt(p("chart.html"), PAGE.replace("__DATA__", json.dumps(out, separators=(",", ":"))))
    print(f"chart: chart.html ({len(out)} cases, self-contained)")
