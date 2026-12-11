// The step-through page: four panels driven by one step number.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Company, StepState } from "./company";
import { CodeLines, Diagram, routerFor } from "./graph-view";
import { ScriptPanel } from "./ScriptPanel";
import { originOf } from "./origin";
import { serverNote, sourceOf } from "./source";

type Id = "story" | "diagram" | "graph" | "script";
type PanelProps = { id: Id; title: ReactNode; full: Id | null; setFull: (id: Id | null) => void; stepper: ReactNode; children: ReactNode };

/** Expanding only changes a class, so nothing inside is redrawn or loses its place. */
const Panel = ({ id, title, full, setFull, stepper, children }: PanelProps) => (
  <article id={id} className={full === id ? "full" : ""}>
    <header onDoubleClick={() => setFull(full === id ? null : id)}>
      <h2>{title}</h2>
      {full === id && stepper}
      <button className="size" title={full === id ? "Shrink (Esc)" : "Expand"} onClick={() => setFull(full === id ? null : id)}>
        {full === id ? "⤡ Shrink" : "⤢"}
      </button>
    </header>
    {children}
  </article>
);

type Col = "what" | "why" | "out" | "from" | "proof";
type ColProps = { id: Col; title: ReactNode; big: Col | null; setBig: (id: Col | null) => void; stepper: ReactNode; className?: string; children: ReactNode };

/** One column of the strip. Like the panels, expanding only changes a class, so nothing is redrawn. */
const Column = ({ id, title, big, setBig, stepper, className = "", children }: ColProps) => (
  <div className={`${className}${big === id ? " colfull" : ""}`}>
    <div className="colhead">
      <h3>{title}</h3>
      {big === id && stepper}
      <button className="size" title={big === id ? "Shrink (Esc)" : "Expand"} onClick={() => setBig(big === id ? null : id)}>{big === id ? "⤡ Shrink" : "⤢"}</button>
    </div>
    {children}
  </div>
);

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";

/** A value as a tree you can open and close, like the browser's dev tools. Nothing is cut short. */
const ValueTree = ({ name, value, open = false, mark = false }: { name?: string; value: unknown; open?: boolean; mark?: boolean }) => {
  const key = name !== undefined && <span className="k">{name}: </span>;
  if (value === undefined) return <div className="leaf">{key}<span className="dim">(nothing yet)</span></div>;
  if (!isObject(value)) return <div className="leaf">{key}<span className={`v-${typeof value}`}>{typeof value === "string" ? value : String(value)}</span></div>;
  const entries: [string, unknown][] = Array.isArray(value) ? value.map((v, i) => [String(i), v]) : Object.entries(value);
  const shape = Array.isArray(value) ? `[ ${entries.length} ]` : `{ ${entries.length} }`;
  if (!entries.length) return <div className="leaf">{key}<span className="dim">{Array.isArray(value) ? "[ ]" : "{ }"}</span></div>;
  const hint = !open && entries.every(([, v]) => !isObject(v)) ? entries.map(([k, v]) => (Array.isArray(value) ? String(v) : `${k}: ${String(v)}`)).join(", ") : "";
  return (
    <details open={open} className={mark ? "mark" : ""}>
      <summary>{key}<span className="dim">{shape}</span>{hint && <span className="hint"> {hint.length > 70 ? hint.slice(0, 70) + "…" : hint}</span>}</summary>
      <div className="kids">{entries.map(([k, v]) => <ValueTree key={k} name={k} value={v} />)}</div>
    </details>
  );
};

/** The shared state, before and after this node: only what changed, or the whole object with the changes marked. */
const StateChange = ({ seen }: { seen: StepState | undefined }) => {
  const [view, setView] = useState<"changed" | "whole">("changed");
  if (!seen) return null;
  const changed = seen.changed ?? {};
  const fields = Object.entries(changed);
  const note = seen.waiting ? "Nothing changes yet: the graph is paused, waiting for a person."
    : seen.failed ? "The server refused. The graph's state shows what it did next."
    : seen.ended ? "The run ends here. Nothing more changes."
    : fields.length ? "" : "Nothing in the shared state changes.";
  return (
    <div className="state">
      <div className="views2">
        <button className={view === "changed" ? "on" : ""} onClick={() => setView("changed")}>Changed fields ({fields.length})</button>
        <button className={view === "whole" ? "on" : ""} onClick={() => setView("whole")} disabled={!seen.whole}>Whole state</button>
      </div>
      {note && <p className="fields">{note}</p>}
      {view === "changed" && fields.length > 0 && (
        <table>
          <thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead>
          <tbody>
            {fields.map(([key, c]) => (
              <tr key={key}>
                <th><code>{key}</code></th>
                {"added" in c
                  ? <><td className="dim">(list so far)</td><td><b>+ added:</b><ValueTree value={c.added} open /></td></>
                  : <><td><ValueTree value={c.before} /></td><td><ValueTree value={c.after} open /></td></>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {view === "whole" && seen.whole && (
        <div className="whole">
          <p className="fields">Every field after this node. <span className="flag">Highlighted</span> fields were changed by it.</p>
          {Object.entries(seen.whole).map(([k, v]) => <ValueTree key={k} name={k} value={v} open={k in changed} mark={k in changed} />)}
        </div>
      )}
    </div>
  );
};

/** Where the step's data comes from: the tool call (really recorded), or what the node does when it calls none. */
const Source = ({ company, node, seen, evidenceOrigin }: { company: string; node: string; seen: StepState | undefined; evidenceOrigin?: string }) => {
  const calls = seen?.calls ?? [];
  const { lead, real, perCall } = sourceOf(company, node, calls);
  return (
    <div className="source">
      <p className="short"><b>{lead}</b> {real.join(" ")}</p>
      <div className="more state">
        {perCall.map((p) => <p key={p.name}><b>{p.name}</b>, called through {serverNote(p.server)}. <span className="real">{p.real}</span></p>)}
        {!perCall.length && <p><b>{lead}</b> <span className="real">{real.join(" ")}</span></p>}
        {evidenceOrigin && <p><b>The evidence file: </b><span className="real">{evidenceOrigin}</span></p>}
        {calls.map((c, i) => <ValueTree key={i} name={`${c.server}.${c.tool}`} value={{ arguments: c.args, ...("error" in c ? { refused: c.error } : { returned: c.result }) }} open />)}
      </div>
    </div>
  );
};

/** A packet shown to a person, one field per line. Nothing is cut: the strip clamps it with CSS and the expanded view shows all. */
const packetText = (packet: unknown) => {
  const flat = (v: unknown): string => (Array.isArray(v) ? v.map(flat).join("; ") : v && typeof v === "object" ? JSON.stringify(v) : String(v));
  return Object.entries(packet as Record<string, unknown>).filter(([, v]) => v !== null && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => `${k}: ${flat(v)}`).join("\n");
};

/** Steps whose evidence was a tutorial's printed output use what the real run logged instead, so nothing points at a tutorial. */
const realRun = (seen: StepState | undefined, file: string) => {
  if (!seen || !file.endsWith("LEARN-LANGGRAPH.md")) return undefined;
  const log = seen.changed?.log;
  const lines = log && (log.added ?? log.after);
  if (Array.isArray(lines) && lines.length) return { file: "run-log", text: lines.join("\n") };
  if (seen.waiting && seen.packet) return { file: "run-packet", text: packetText(seen.packet) };
  if (seen.ended && seen.whole?.status) return { file: "run-status", text: `status: ${seen.whole.status}` };
  return undefined;
};

/** Where an excerpt comes from, so a viewer knows how much weight to give it. */
const kind = ({ file, text }: { file: string; text: string }) =>
  file === "run-log" ? "The agent's run log"
  : file === "run-packet" ? "What the person is shown"
  : file === "run-status" ? "Where the run ends"
  : file.startsWith("fixtures/") ? "Case file"
  : file.startsWith("expected-outputs/") ? "Expected result"
  : text.includes("expect(") ? "Lesson's test"
  : "Lesson's recorded run";

const App = ({ company: c }: { company: Company }) => {
  const PATH = c.path;
  const clamp = useCallback((i: number) => Math.max(0, Math.min(PATH.length - 1, i)), [PATH]);
  const [step, setStep] = useState(() => clamp(Number(location.hash.match(/step=(\d+)/)?.[1] ?? 1) - 1));
  const [playing, setPlaying] = useState(false);
  const [full, setFull] = useState<Id | null>(null);
  const [bigCol, setBigCol] = useState<Col | null>(null); // a column of the strip filling the window
  const code = useRef<HTMLDivElement>(null);
  const at = useRef(step);
  at.current = step;

  const go = useCallback((i: number) => {
    setPlaying(false);
    at.current = clamp(i); // so a fast clicker never reads a stale step
    setStep(at.current);
  }, [clamp]);

  useEffect(() => history.replaceState(null, "", `#step=${step + 1}`), [step]);

  // Play keeps the video's timing.
  useEffect(() => {
    if (!playing) return;
    if (step === PATH.length - 1) return setPlaying(false);
    const timer = setTimeout(() => setStep(step + 1), (PATH[step].frames / 30) * 1000);
    return () => clearTimeout(timer);
  }, [playing, step, PATH]);

  // Keep the lit code line on screen when the panel is too short for the whole script.
  useEffect(() => {
    code.current?.querySelector('[data-on="true"]')?.scrollIntoView({ block: "nearest" });
  }, [step, full]);

  useEffect(() => {
    // Presentation clickers send PageDown and PageUp.
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const dir = ["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key) ? 1
        : ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key) ? -1 : 0;
      if (!dir && !["Home", "End", "Escape"].includes(e.key)) return;
      e.preventDefault();
      if (e.key === "Escape") { setFull(null); setBigCol(null); }
      else go(e.key === "Home" ? 0 : e.key === "End" ? PATH.length - 1 : at.current + dir);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [go, PATH]);

  const pick = (e: React.MouseEvent) => {
    const target = e.target as Element;
    // Either a box in the diagram or an .addNode line in the code.
    const name = target.closest("g.node")?.id.match(/flowchart-(.+)-\d+$/)?.[1]
      ?? target.closest("div[data-on]")?.textContent?.match(/^\s*\.addNode\("(\w+)"/)?.[1];
    // A node can be visited more than once: stay if already there, else the next visit, else the first.
    const here = PATH.findIndex((p, i) => i >= at.current && p.node === name);
    const found = here >= 0 ? here : PATH.findIndex((p) => p.node === name);
    if (found < 0) return;
    go(found);
  };

  const s = PATH[step];
  const node = s.node;
  const script = c.scripts[node];
  const router = routerFor(c, step);
  const written = c.evidence[s.proof];
  const proof = { ...written, ...realRun(c.state[step], written.file) };
  const origin = originOf(c.id, proof.file);
  const stepper = (
    <span className="stepper">
      <button onClick={() => go(step - 1)} disabled={step === 0}>◀</button>
      {step + 1} / {PATH.length}
      <button onClick={() => go(step + 1)} disabled={step === PATH.length - 1}>▶</button>
    </span>
  );
  const panel = { full, setFull, stepper };
  const col = { big: bigCol, setBig: setBigCol, stepper };

  return (
    <main>
      <div className="top">
      <section>
        <Panel id="story" title={<>In real life · <em>{c.brand}</em></>} {...panel}>
          <div className="story">
            <div className="who" style={{ color: c.who[s.who].color }}>{c.who[s.who].label}</div>
            <Column id="what" title="What's happening" {...col}><p>{s.what}</p></Column>
            <Column id="why" title="Why it matters" {...col}><p>{s.why}</p></Column>
            <Column id="out" title="What comes out" {...col}>
              {s.out && <p>{s.out}</p>}
              <StateChange seen={c.state[step]} />
            </Column>
            <Column id="from" title="Where it comes from" {...col}>
              <Source company={c.id} node={s.node} seen={c.state[step]} evidenceOrigin={origin} />
            </Column>
            <Column id="proof" className="proof" title={<>The evidence · {kind(proof)}</>} {...col}>
              <pre>{proof.text}</pre>
              {[proof.file, ...(proof.also ? [proof.also] : [])].filter((f) => !f.startsWith("run-")).map((f) => (
                <a key={f} href={f} target="_blank" rel="noreferrer" title={f}>{f.split("/").pop()} ↗</a>
              ))}
            </Column>
          </div>
        </Panel>
        <div className="views">
          <Panel id="diagram" title="Diagram" {...panel}>
            <div className="body" onClick={pick}><Diagram company={c} index={step} /></div>
            <p className="say">{s.say}</p>
          </Panel>
          <Panel id="graph" title="Graph code" {...panel}>
            <div className="body code" ref={code} onClick={pick}><CodeLines company={c} index={step} /></div>
            {router && <p className="router">{router}</p>}
          </Panel>
        </div>
      </section>
      <Panel id="script" title={<>{node === "__start__" ? "START" : node === "__end__" ? "END" : node}
          <small>{script ? `${script.file}${script.note ? ` · ${script.note}` : ""}` : "no script"}</small></>} {...panel}>
          <ScriptPanel company={c} node={node} />
      </Panel>
      </div>
      <footer>
        <nav>
          <button onClick={() => go(step - 1)} disabled={step === 0}>◀ Back</button>
          <button onClick={() => go(step + 1)} disabled={step === PATH.length - 1}>Next ▶</button>
          <button onClick={() => { if (!playing && step === PATH.length - 1) go(0); setPlaying(!playing); }}>{playing ? "⏸ Pause" : "▶ Play"}</button>
        </nav>
        <ol>
          {PATH.map((p, i) => (
            <li key={i}>
              <button className={i === step ? "on" : ""} title={`${p.node}: ${p.say}`} onClick={() => go(i)}>{i + 1}</button>
            </li>
          ))}
        </ol>
      </footer>
    </main>
  );
};

export const mount = (company: Company) => createRoot(document.getElementById("app")!).render(<App company={company} />);
