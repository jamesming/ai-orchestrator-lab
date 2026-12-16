// The search panel: keyword vs vector search on the same documents, and the company's real LangGraph agent running node by node.
// One page for all five companies (?company=larkmoor&case=3). Served by src/search-panel/server.ts; `npm run search:panel` builds and starts it.
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

type ColumnInfo = { title: string; how: string; none: string };
type Company = {
  id: string; name: string; badge: string; agent: string;
  targets: { id: string; label: string }[];
  examples: { label: string; target: string; query: string }[];
  columns: { keyword: ColumnInfo; vector: ColumnInfo };
  cases: { caseId: string; target: string; query: string }[];
};
type Row = { chunkId: string; score: number; text: string };
type Side = { rows: Row[]; ms: number } | { error: string };
type Results = { keyword: Side; vector: Side; visible: number; total: number };
type Run = { id: string; done: boolean; events: { node: string; lines: string[] }[]; outcome?: { status: string; waitingAt?: string; error?: string } };

const post = async (path: string, body: unknown) => {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
};

function Column({ kind, info, side }: { kind: "keyword" | "vector"; info: ColumnInfo; side?: Side }) {
  const rows = side && "rows" in side ? side.rows : [];
  const top = Math.max(...rows.map((r) => r.score), 0);
  return (
    <section className={`col ${kind}`} data-testid={kind}>
      <header>
        <h3>{info.title}</h3>
        <p>{info.how}</p>
        {side && "ms" in side && <span className="ms">{side.ms} ms</span>}
      </header>
      {!side && <p className="empty">Search to see results.</p>}
      {side && "error" in side && <p className="error">{side.error}</p>}
      {side && "rows" in side && !rows.length && <p className="nomatch">{info.none}</p>}
      {rows.map((r, i) => {
        const width = kind === "vector" ? Math.max(0, r.score) : top ? r.score / top : 0;
        return (
          <article key={r.chunkId} className="hit">
            <div className="meta">
              <span className="rank">{i + 1}</span>
              <code>{r.chunkId}</code>
              <span className="score">{r.score.toFixed(2)}</span>
            </div>
            <p>{r.text}</p>
            <div className="bar"><i style={{ width: `${width * 100}%` }} /></div>
          </article>
        );
      })}
    </section>
  );
}

const caseLabel = (caseId: string) => caseId.replace(/^case-0(\d)-/, "Case $1: ").replace(/-/g, " ").replace("hitl", "human in the loop:");
if (window.parent !== window) window.addEventListener("keydown", (e) => { if (e.key === "Escape") window.parent.postMessage("search-panel:close", "*"); });

function Panel({ c, firstCase }: { c: Company; firstCase: string }) {
  const first = c.cases.find((x) => x.caseId === firstCase) ?? c.cases[2];
  const [target, setTarget] = useState(first.target);
  const [query, setQuery] = useState(first.query);
  const [results, setResults] = useState<Results | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [caseId, setCaseId] = useState(first.caseId);
  const [run, setRun] = useState<Run | null>(null);
  const [shown, setShown] = useState(0);
  const [runError, setRunError] = useState("");
  const latest = useRef(0);

  const search = async (t = target, q = query) => {
    if (!q.trim()) return;
    const mine = ++latest.current;
    setTarget(t); setQuery(q); setBusy(true); setError(""); setResults(null);
    try {
      const out = await post("/api/search", { company: c.id, target: t, query: q });
      if (mine === latest.current) setResults(out);
    } catch (e: any) { if (mine === latest.current) setError(e.message); }
    if (mine === latest.current) setBusy(false);
  };

  const start = async () => {
    setRunError(""); setRun(null); setShown(0);
    try {
      const { id } = await post("/api/run", { company: c.id, caseId });
      setRun({ id, done: false, events: [] });
    } catch (e: any) { setRunError(e.message); }
  };

  useEffect(() => {
    if (!run || run.done) return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/run/${run.id}`);
        if (!res.ok) throw new Error(await res.text());
        setRun(await res.json());
      } catch (e: any) { setRunError(`Lost the run: ${e.message}`); setRun(null); }
    }, 300);
    return () => clearTimeout(t);
  }, [run]);

  // The graph finishes in a second or two. Show one node at a time, slowly enough to follow.
  const total = run?.events.length ?? 0;
  useEffect(() => {
    if (shown >= total) return;
    const t = setTimeout(() => setShown(shown + 1), 550);
    return () => clearTimeout(t);
  }, [shown, total]);

  const running = !!run && (!run.done || shown < total);
  const outcome = run?.done && shown >= total ? run.outcome : undefined;

  return (
    <>
      <h1>{c.name} <span>{c.badge}</span></h1>

      <div className="card">
        <h2>1. Search</h2>
        <form onSubmit={(e) => { e.preventDefault(); search(); }}>
          {c.targets.length > 1 && (
            <label>Search in
              <select value={target} onChange={(e) => { latest.current++; setBusy(false); setTarget(e.target.value); setResults(null); }}>
                {c.targets.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
          )}
          <label className="grow">{c.targets.length > 1 ? "For" : `Search ${c.targets[0].label.replace(/^The/, "the")} for`}
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Type it in your own words" />
          </label>
          <button disabled={busy || !query.trim()}>{busy ? "Searching…" : "Search"}</button>
        </form>
        <div className="examples">Try:
          {c.examples.map((x) => <button key={x.label} type="button" onClick={() => search(x.target, x.query)}>{x.label}</button>)}
        </div>
        {error && <p className="error">{error}</p>}
        {results && <p className="pool">{results.visible < results.total
          ? <>The filter ran first: this search was allowed to see <b>{results.visible} of {results.total}</b> chunks.</>
          : <>This search looks at all <b>{results.total}</b> sections.</>}</p>}
        <div className="cols">
          <Column kind="keyword" info={c.columns.keyword} side={results?.keyword} />
          <Column kind="vector" info={c.columns.vector} side={results?.vector} />
        </div>
      </div>

      <div className="card">
        <h2>2. Run the agent</h2>
        <form onSubmit={(e) => { e.preventDefault(); start(); }}>
          <label className="grow">Test case
            <select value={caseId} disabled={running} onChange={(e) => { setCaseId(e.target.value); setRun(null); }}>
              {c.cases.map((x) => <option key={x.caseId} value={x.caseId}>{caseLabel(x.caseId)}</option>)}
            </select>
          </label>
          <button disabled={running}>{running ? "Running…" : "Run the agent"}</button>
        </form>
        <p className="note">This runs the real LangGraph graph, in a throwaway copy: nothing is saved to your lesson databases. {c.agent} The model’s replies are the recorded ones from the test case{caseId === "case-05-transient-failure" ? ", and case 5 runs here without its injected failure" : ""}.</p>
        {runError && <p className="error">{runError}</p>}
        <ol className="events" data-testid="events">
          {run?.events.slice(0, shown).map((e, i) => (
            <li key={i} className={e.node.startsWith("retrieve") ? "retrieval" : ""}>
              <b>{e.node}</b>
              {e.lines.map((l, j) => <code key={j}>{l}</code>)}
            </li>
          ))}
          {running && <li className="working">working…</li>}
        </ol>
        {outcome && (
          <div className={`outcome ${outcome.error ? "bad" : outcome.waitingAt ? "wait" : "end"}`} data-testid="outcome">
            {outcome.error ? <><b>The run failed.</b> {outcome.error}</>
              : outcome.status === "QUARANTINED" ? <><b>Quarantined.</b> An outside letter tried to give the agent instructions. The agent has stopped for a person to look at it, and even an approval can’t write anything to the chart.</>
              : outcome.waitingAt ? <><b>Paused at {outcome.waitingAt}.</b> The agent has stopped and is waiting for a person to decide.{outcome.status && ` Status: ${outcome.status}`}</>
              : <><b>Finished.</b> Status: {outcome.status}</>}
          </div>
        )}
      </div>
    </>
  );
}

// The step page says which company and which of its test cases is open: ?company=larkmoor&case=3
const asked = new URLSearchParams(location.search);
function App() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [id, setId] = useState(asked.get("company") ?? "wrenfield");
  useEffect(() => { fetch("/api/companies").then((r) => r.json()).then(setCompanies); }, []);
  const c = companies.find((x) => x.id === id) ?? companies[0];
  if (!c) return null;
  const n = Number(asked.get("case") ?? 3);
  return (
    <main>
      <style>{CSS}</style>
      {window.parent === window && (
        <nav>{companies.map((x) => <button key={x.id} type="button" className={x.id === c.id ? "on" : ""} onClick={() => setId(x.id)}>{x.name}</button>)}</nav>
      )}
      <Panel key={c.id} c={c} firstCase={c.cases[n - 1]?.caseId ?? ""} />
    </main>
  );
}

const CSS = `
* { box-sizing: border-box; }
body { margin: 0; background: #0b1220; color: #dbe4f3; font: 16px/1.5 system-ui, sans-serif; }
main { max-width: 1180px; margin: 0 auto; padding: 28px 20px 80px; }
h1 { font-size: 26px; margin: 0 0 20px; } h1 span { font-weight: 400; font-size: 16px; color: #8ea2c2; margin-left: 10px; }
h2 { font-size: 18px; margin: 0 0 14px; }
nav { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 18px; }
nav button { background: transparent; color: #a9c5f5; border: 1px solid #3a5380; height: 34px; padding: 0 13px; font-weight: 400; font-size: 14px; border-radius: 99px; }
nav button.on { background: #293d5e; color: #fff; }
.card { background: #111c30; border: 1px solid #293d5e; border-radius: 14px; padding: 20px; margin-bottom: 20px; }
form { display: flex; gap: 12px; align-items: end; flex-wrap: wrap; }
label { display: flex; flex-direction: column; gap: 5px; font-size: 13px; color: #8ea2c2; min-width: 250px; }
label.grow { flex: 1; }
select, input { background: #0b1220; color: #dbe4f3; border: 1px solid #3a5380; border-radius: 9px; padding: 10px 12px; font-size: 16px; height: 44px; }
button { background: #f2c14e; color: #111; border: 0; border-radius: 9px; padding: 0 20px; height: 44px; font-weight: 600; font-size: 15px; cursor: pointer; }
button:disabled { opacity: .45; cursor: default; }
.examples { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 12px; font-size: 13px; color: #8ea2c2; }
.examples button { background: transparent; color: #a9c5f5; border: 1px solid #3a5380; height: 30px; padding: 0 11px; font-weight: 400; font-size: 13px; border-radius: 99px; }
.examples button:hover { background: #1a2b48; }
.pool { font-size: 14px; color: #6fe0b5; margin: 16px 0 0; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 14px; }
@media (max-width: 800px) { .cols { grid-template-columns: 1fr; } }
.col { background: #0b1220; border: 1px solid #293d5e; border-radius: 11px; padding: 14px; min-height: 120px; }
.col.vector { border-color: #2a6b5a; }
.col header { position: relative; margin-bottom: 10px; } .col h3 { margin: 0; font-size: 15px; }
.col header p { margin: 2px 0 0; font-size: 13px; color: #8ea2c2; }
.ms { position: absolute; top: 0; right: 0; font-size: 12px; color: #6d81a1; }
.empty { color: #6d81a1; font-size: 14px; }
.nomatch { background: #3a2430; border: 1px solid #7c3d52; border-radius: 9px; padding: 10px; font-size: 14px; margin: 0 0 10px; }
.hit { background: #15233c; border-radius: 9px; padding: 10px; margin-top: 8px; }
.hit p { margin: 7px 0; font-size: 15px; overflow-wrap: anywhere; }
.meta { display: flex; gap: 8px; align-items: center; font-size: 12px; }
.meta code { color: #8ea2c2; overflow-wrap: anywhere; min-width: 0; }
.rank { background: #293d5e; border-radius: 6px; min-width: 22px; text-align: center; }
.score { margin-left: auto; color: #f2c14e; white-space: nowrap; }
.bar { height: 4px; background: #0b1220; border-radius: 9px; overflow: hidden; }
.bar i { display: block; height: 100%; background: #f2c14e; }
.vector .bar i { background: #4fd1a5; } .vector .score { color: #4fd1a5; }
.error { color: #ff9aa9; font-size: 14px; overflow-wrap: anywhere; }
.note { font-size: 13px; color: #8ea2c2; }
.events { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 7px; }
.events li { background: #0b1220; border: 1px solid #293d5e; border-left: 4px solid #3a5380; border-radius: 9px; padding: 9px 12px; display: flex; flex-direction: column; gap: 3px; animation: in .3s ease-out; }
.events li.retrieval { border-left-color: #4fd1a5; background: #0e2226; }
.events code { font-size: 12.5px; color: #a9bddc; overflow-wrap: anywhere; }
.events li.working { color: #6d81a1; border-style: dashed; animation: pulse 1.2s infinite; }
@keyframes in { from { opacity: 0; transform: translateY(4px); } }
@keyframes pulse { 50% { opacity: .45; } }
.outcome { margin-top: 12px; border-radius: 10px; padding: 12px 14px; }
.outcome.wait { background: #3a3114; border: 1px solid #8a7124; }
.outcome.end { background: #10301f; border: 1px solid #2a6b5a; }
.outcome.bad { background: #3a1820; border: 1px solid #7c3d52; overflow-wrap: anywhere; }
`;

createRoot(document.getElementById("root")!).render(<App />);
