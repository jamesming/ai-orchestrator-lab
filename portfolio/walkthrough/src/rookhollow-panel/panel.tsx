// Rookhollow's control panel: what is running, what is waiting for a person, and the switches that stop things.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

type Run = { run_id: string; tenant_id: string; service_id: string; fingerprint: string; status: string; fencing_token: number; attempts: number; lease_owner: string | null; final_status: string | null; packet: any };
type State = {
  runs: Run[]; controls: { tenant_id: string; paused: boolean }[]; approvers: { id: string; name: string; tenant: string; services: string[] }[];
  tenants: { tenantId: string; name: string }[]; scenarios: { id: string; label: string }[];
  audit: { tenant: string; intact: boolean; rows: any[] }[];
};

const post = (name: string, body: object = {}) => fetch(`/api/${name}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
const COLOR: Record<string, string> = { queued: "#94a3b8", running: "#fbbf24", waiting_approval: "#60a5fa", done: "#34d399", escalated: "#f87171", killed: "#f87171" };
const css = `
body{margin:0;background:#0b1020;color:#e5e7eb;font:14px/1.45 Helvetica,Arial,sans-serif}
h1{font-size:18px;margin:0}h2{font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#9fb0d0;margin:0 0 8px}
header{display:flex;justify-content:space-between;align-items:center;padding:14px 20px;border-bottom:1px solid #263154}
.dim{color:#8ea0c4}main{display:grid;grid-template-columns:320px 1fr;gap:16px;padding:16px 20px}
.card{background:#121a33;border:1px solid #263154;border-radius:10px;padding:12px;margin-bottom:14px}
button{background:#1b2750;color:#e5e7eb;border:1px solid #33437a;border-radius:6px;padding:5px 10px;cursor:pointer;font:inherit}
button:hover{background:#243367}button.go{background:#14532d;border-color:#22c55e}button.stop{background:#5b1a1a;border-color:#ef4444}
button:disabled{opacity:.4;cursor:default}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:5px 8px;border-bottom:1px solid #1f2a4d;font-size:13px}th{color:#9fb0d0;font-weight:600}
.chip{display:inline-block;padding:1px 8px;border-radius:99px;font-size:12px;color:#0b1020;font-weight:700}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0}
code{background:#0b1020;padding:1px 5px;border-radius:4px;font-size:12px}
.ok{color:#34d399}.bad{color:#f87171}select{background:#0b1020;color:#e5e7eb;border:1px solid #33437a;border-radius:6px;padding:4px}
.scroll{max-height:220px;overflow:auto}
`;

const Chip = ({ s }: { s: string }) => <span className="chip" style={{ background: COLOR[s] ?? "#94a3b8" }}>{s.replace("_", " ")}</span>;

function Approval({ run, s }: { run: Run; s: State }) {
  const eligible = s.approvers.filter((a) => a.tenant === run.tenant_id && a.services.includes(run.service_id));
  const [who, setWho] = useState(eligible[0]?.id ?? "");
  const pk = run.packet;
  return (
    <div className="card" style={{ borderColor: "#60a5fa" }}>
      <h2>Waiting for a person · {run.run_id} · {run.service_id}</h2>
      <div className="dim">Reasons: {pk.reasons?.join(", ")}. Nothing has changed on the cluster while it waits.</div>
      <ul>{pk.plan.map((a: any, i: number) => <li key={i}><code>{a.tool}</code> {JSON.stringify(a.args)}<div className="dim">{a.evidence}</div></li>)}</ul>
      <div className="row">
        <select value={who} onChange={(e) => setWho(e.target.value)}>{s.approvers.map((a) => <option key={a.id} value={a.id}>{a.name}{eligible.includes(a) ? "" : " (not on call here)"}</option>)}</select>
        <button className="go" onClick={() => post("approve", { runId: run.run_id, approverId: who })}>Approve this exact plan</button>
        <button className="stop" onClick={() => post("reject", { runId: run.run_id, approverId: who })}>Reject</button>
      </div>
    </div>
  );
}

function App() {
  const [s, setS] = useState<State | null>(null);
  const [tab, setTab] = useState(0);
  useEffect(() => { const t = setInterval(() => fetch("/api/state").then((r) => r.json()).then(setS), 800); fetch("/api/state").then((r) => r.json()).then(setS); return () => clearInterval(t); }, []);
  if (!s) return <p style={{ padding: 20 }}>Loading…</p>;
  const paused = (t: string) => s.controls.find((c) => c.tenant_id === t)?.paused;
  const name = (t: string) => s.tenants.find((x) => x.tenantId === t)?.name ?? t;
  const waiting = s.runs.filter((r) => r.status === "waiting_approval");
  const audit = s.audit[tab];
  return (
    <>
      <style>{css}</style>
      <header><h1>Rookhollow control panel</h1><span className="dim">FICTITIOUS company, customers and incidents · all servers are simulated</span></header>
      <main>
        <div>
          <div className="card"><h2>Raise an alert</h2>
            {s.scenarios.map((x) => <div className="row" key={x.id}><button onClick={() => post("ingest", { scenario: x.id })}>{x.label}</button></div>)}
            <div className="dim">Raising the same alert twice while a run is open joins the open run.</div>
          </div>
          <div className="card"><h2>Switches</h2>
            {s.tenants.map((t) => <div className="row" key={t.tenantId}>
              <span style={{ flex: 1 }}>{t.name}</span>
              <button className={paused(t.tenantId) ? "go" : "stop"} onClick={() => post("pause", { tenantId: t.tenantId, paused: !paused(t.tenantId) })}>{paused(t.tenantId) ? "Resume" : "Pause"}</button>
            </div>)}
            <div className="row"><span style={{ flex: 1 }}>Everyone (drain)</span>
              <button className={paused("*") ? "go" : "stop"} onClick={() => post("pause", { tenantId: "*", paused: !paused("*") })}>{paused("*") ? "Resume" : "Drain"}</button></div>
            <div className="dim">Pause: nothing new starts for that customer. Drain: nothing new starts for anyone; running jobs finish.</div>
          </div>
        </div>
        <div>
          {waiting.map((r) => <Approval key={r.run_id} run={r} s={s} />)}
          <div className="card"><h2>Runs</h2>
            <table><thead><tr><th>Run</th><th>Customer</th><th>Service</th><th>Fault</th><th>Status</th><th>Result</th><th title="Which attempt, and the fencing token the gateway checks">Try / token</th><th>Held by</th><th /></tr></thead>
              <tbody>{s.runs.length === 0 && <tr><td colSpan={9} className="dim">Nothing yet. Raise an alert.</td></tr>}
                {s.runs.map((r) => <tr key={r.run_id}><td>{r.run_id}</td><td>{name(r.tenant_id)}</td><td>{r.service_id}</td><td>{r.fingerprint.split(":")[1]}</td><td><Chip s={r.status} /></td><td>{r.final_status ?? ""}</td><td>{r.attempts} / {r.fencing_token}</td><td>{r.lease_owner ?? ""}</td>
                  <td>{["queued", "running", "waiting_approval"].includes(r.status) && <button className="stop" onClick={() => post("kill", { runId: r.run_id })}>Kill</button>}</td></tr>)}</tbody></table>
          </div>
          <div className="card"><h2>Audit record</h2>
            <div className="row">{s.audit.map((a, i) => <button key={a.tenant} disabled={i === tab} onClick={() => setTab(i)}>{name(a.tenant)}</button>)}
              <span className={audit.intact ? "ok" : "bad"}>{audit.intact ? "chain intact" : "CHAIN BROKEN"}</span></div>
            <div className="scroll"><table><thead><tr><th>#</th><th>Run</th><th>Step</th><th>Tool</th><th>Outcome</th></tr></thead>
              <tbody>{audit.rows.map((r) => <tr key={r.seq}><td>{r.seq}</td><td>{r.run}</td><td>{r.node}</td><td>{r.tool}</td><td className={r.outcome === "ok" || r.outcome === "replayed" ? "ok" : "bad"}>{r.outcome}{r.check ? ` (check ${r.check})` : ""}</td></tr>)}</tbody></table></div>
          </div>
        </div>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
