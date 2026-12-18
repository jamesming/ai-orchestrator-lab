// The step-through page: four panels driven by one step number.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Chat } from "./Chat";
import type { Company, Intake, StepState } from "./company";
import { CodeLines, COMMON_COLOURS, Diagram, KINDS, routerFor, type ColourBy, type Seek } from "./graph-view";
import { Compare } from "./Compare";
import { answerOf, HumanScreen, type Choose, type Decision } from "./HumanScreen";
import { ScriptPanel } from "./ScriptPanel";
import { originOf } from "./origin";
import { serverNote, sourceOf } from "./source";
import { DecideBody, decideFor, decideTitle } from "./DecidePanel";
import { DevTask } from "./DevPanel";
import { RagTask } from "./RagPanel";
import { SearchPanel } from "./SearchPanel";
import ragPicture from "./what-is-rag.jpg";
import { documentsIn } from "./documents";
import asksModel from "./asks-model.jpg";
import prompts from "./prompts.generated.json";

type Id = "story" | "diagram" | "graph" | "script" | "compare";
type PanelProps = { id: Id; title: ReactNode; full: Id | null; setFull: (id: Id | null) => void; stepper: ReactNode; children: ReactNode };

/** Expanding only changes a class, so nothing inside is redrawn or loses its place. */
const Panel = ({ id, title, full, setFull, stepper, children }: PanelProps) => (
  <article id={id} className={full === id ? "full" : ""}>
    <header>
      <h2>{title}</h2>
      {full === id && stepper}
      <button className="size" title={full === id ? "Shrink (Esc)" : "Expand"} onClick={() => setFull(full === id ? null : id)}>
        {full === id ? "⤡ Shrink" : "⤢"}
      </button>
    </header>
    {children}
  </article>
);

type Col = "dev" | "rag" | "kid" | "what" | "why" | "out" | "from" | "decide" | "proof";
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

/** JSON text with its names, words and numbers colored. */
const colored = (json: string) => json.split(/("(?:\\.|[^"\\])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g).map((part, i) => {
  if (!(i % 2)) return part; // the brackets and commas between
  const kind = part.startsWith('"') ? (part.endsWith(":") ? "k" : "v-string") : /^-?\d/.test(part) ? "v-number" : "v-boolean";
  return <span key={i} className={kind}>{part}</span>;
});

/** The whole state as the real JSON object, indented. The fields this node changed are highlighted. */
const StateJson = ({ whole, changed }: { whole: Record<string, unknown>; changed: Record<string, unknown> }) => {
  const [copied, setCopied] = useState("");
  const entries = Object.entries(whole).filter(([, v]) => v !== undefined);
  const copy = () => {
    navigator.clipboard.writeText(JSON.stringify(whole, null, 2)).then(() => setCopied("Copied ✓"), () => setCopied("Select the text and copy it"));
    setTimeout(() => setCopied(""), 2500);
  };
  return (
    <div className="json">
      <p className="fields">The state after this node, as JSON. <span className="flag">Highlighted</span> fields were changed by it. <button className="choose" onClick={copy}>{copied || "Copy JSON"}</button></p>
      <pre>
        {"{\n"}
        {entries.map(([k, v], i) => (
          <span key={k} className={k in changed ? "line flag" : "line"}>
            {colored(`  ${JSON.stringify(k)}: ${JSON.stringify(v, null, 2).replace(/\n/g, "\n  ")}${i < entries.length - 1 ? "," : ""}`)}
          </span>
        ))}
        {"}"}
      </pre>
    </div>
  );
};

/** The fields every company's state has, grouped by the question they answer. Rookhollow says plan, revisions, tier and approval. */
const COMMON_STATE = [
  { name: "Identity", asks: "Which case is this?", keys: ["caseId"] },
  { name: "Safety", asks: "Did anything look hostile?", keys: ["securityFlags"] },
  { name: "Proposal", asks: "What does the AI want to do?", keys: ["draft", "plan", "attempt", "revisions"] },
  { name: "Check", asks: "What's wrong with it?", keys: ["violations"] },
  { name: "Authority", asks: "How risky is it, and why?", keys: ["riskTier", "tier", "tierReasons"] },
  { name: "Human", asks: "What did the person say?", keys: ["decision", "approval"] },
  { name: "Bookkeeping", asks: "Where are we, what happened?", keys: ["status", "log"] },
];

/** The right-hand panel's other face: the whole state after this node. Revised fields show the old value struck out above the new one,
 *  added list items are marked +, and it opens scrolled to the first change. */
const StatePane = ({ seen }: { seen: StepState | undefined }) => {
  const box = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = box.current, f = first.current;
    if (b) b.scrollTop = f ? f.offsetTop - 8 : 0;
  }, [seen]);
  if (!seen?.whole) return <div className="statepane"><p className="none">{seen?.waiting ? "Nothing changes yet: the graph is paused, waiting for a person." : "No state was recorded for this step."}</p></div>;
  const changed = seen.changed ?? {};
  const json = (v: unknown, pad: string) => JSON.stringify(v, null, 2).replace(/\n/g, "\n" + pad);
  const entries = Object.entries(seen.whole).filter(([, v]) => v !== undefined);
  // Fields stay in their own order. Neighbours from the same group share a box.
  const runs: { group: (typeof COMMON_STATE)[number] | undefined; entries: typeof entries }[] = [];
  for (const e of entries) {
    const group = COMMON_STATE.find((g) => g.keys.includes(e[0]));
    const last = runs[runs.length - 1];
    if (last && last.group === group) last.entries.push(e);
    else runs.push({ group, entries: [e] });
  }
  const firstKey = entries.find(([k]) => k in changed)?.[0];
  return (
    <div className="statepane" ref={box}>
      <p className="fields">State after this node. <span className="add">+ added</span> <span className="now">new value</span> <span className="was">old value</span> <span className="shared">in all six graphs</span>{!Object.keys(changed).length && " · nothing changed here"}</p>
      <div className="stateobj">
        <div>{"{"}</div>
        {runs.map((run) => (
          <div key={run.entries[0][0]} className={run.group ? "sgroup common" : undefined}>
            {run.group && <p className="shead"><b>{run.group.name}</b> {run.group.asks}</p>}
            {run.entries.map(([k, v]) => {
          const c = changed[k];
          const ref = k === firstKey ? first : undefined;
          const name = JSON.stringify(k);
          if (!c) return <div key={k} className="sline fieldline same">{colored(`  ${name}: ${json(v, "  ")},`)}</div>;
          if ("added" in c && Array.isArray(v)) {
            const n = Array.isArray(c.added) ? c.added.length : 1;
            return (
              <div key={k} ref={ref} className="sblock">
                <div className="sline fieldline">{colored(`  ${name}: [`)} <span className="tag">{n} added</span></div>
                {v.map((item, i) => <div key={i} className={`sline ${i >= v.length - n ? "add" : "same"}`}>{colored(`${i >= v.length - n ? "+ " : "  "}  ${json(item, "    ")}${i < v.length - 1 ? "," : ""}`)}</div>)}
                <div className="sline">{"  ],"}</div>
              </div>
            );
          }
          const hadBefore = c.before !== undefined;
          return (
            <div key={k} ref={ref} className="sblock">
              {hadBefore && <div className="sline fieldline was">{colored(`- ${name}: ${json(c.before, "  ")}`)}</div>}
              <div className="sline fieldline now">{colored(`+ ${name}: ${json(v, "  ")},`)} {!hadBefore && <span className="tag">new field</span>}</div>
            </div>
          );
            })}
          </div>
        ))}
        <div>{"}"}</div>
      </div>
    </div>
  );
};

/** The shared state, before and after this node: only what changed, or the whole object with the changes marked. */
const StateChange = ({ seen }: { seen: StepState | undefined }) => {
  const [picked, setView] = useState<"changed" | "whole" | "json">("json");
  if (!seen) return null;
  const view = seen.whole ? picked : "changed"; // a step with no whole state has only the changes to show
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
        <button className={view === "json" ? "on" : ""} onClick={() => setView("json")} disabled={!seen.whole}>JSON</button>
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
      {view === "json" && seen.whole && <StateJson whole={seen.whole} changed={changed} />}
      {view === "whole" && seen.whole && (
        <div className="whole">
          <p className="fields">Every field after this node. <span className="flag">Highlighted</span> fields were changed by it.</p>
          {Object.entries(seen.whole).map(([k, v]) => <ValueTree key={k} name={k} value={v} open={k in changed} mark={k in changed} />)}
        </div>
      )}
    </div>
  );
};

/** The real email and its attachments, shown in place. PDFs open in the browser's own viewer from an in-memory copy, so no server or second window is needed. */
const IntakeView = ({ intake }: { intake: Intake }) => {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const made = intake.attachments.map((a) => URL.createObjectURL(new Blob([Uint8Array.from(atob(a.b64), (ch) => ch.charCodeAt(0))], { type: a.type })));
    setUrls(made);
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, [intake]);
  return (
    <div className="intake">
      {intake.headers && (
        <>
          <p className="storyhead">The real email, as it arrived <span className="dim">({intake.file})</span></p>
          <div className="mail">
            {(["From", "To", "Date", "Subject"] as const).map((k) => <div key={k} className="hdr"><b>{k}</b><span>{intake.headers![k]}</span></div>)}
            <pre className="mailbody">{intake.body}</pre>
          </div>
        </>
      )}
      {intake.attachments.map((a, i) => (
        <div key={a.name} className="attach">
          <p className="storyhead">{a.label ?? "Attachment"} <span className="dim">({a.name})</span> {urls[i] && <a href={urls[i]} download={a.name}>download</a>}</p>
          {urls[i] && <iframe title={a.name} src={urls[i]} />}
        </div>
      ))}
      {intake.extras.map((x) => (
        <div key={x.name} className="attach">
          <p className="storyhead">{x.label ?? "File"} <span className="dim">({x.name})</span></p>
          <pre className="mailbody">{x.text}</pre>
        </div>
      ))}
    </div>
  );
};

/** Where the step's data comes from: the tool call (really recorded), or what the node does when it calls none. */
const Source = ({ company, node, seen, evidenceOrigin, intake, noStory }: { company: string; node: string; seen: StepState | undefined; evidenceOrigin?: string; intake?: Intake; noStory?: boolean }) => {
  const calls = seen?.calls ?? [];
  const found = sourceOf(company, node, calls);
  const { lead, perCall } = found;
  // The long story was written for one case; another case gets the short note without pointing at it.
  const story = noStory ? [] : found.story;
  const real = noStory ? found.real.map((t) => t.replace(/ The story( and the files are| is) under ⤢\./, "")) : found.real;
  const sent = (prompts as Record<string, Record<string, { ask: string; file: string; text: string; extra: string }>>)[company]?.[node];
  return (
    <div className="source">
      {/* Painted with Krea 2 Turbo, which cannot letter, so the words are added here. */}
      {lead === "Asks the AI model." && (
        <figure className="asks">
          <img src={asksModel} alt="A robot sends a stack of pages to an AI model, and one page comes back" />
          <figcaption>Your code sends a <b>prompt</b> → the model reads it → a <b>reply</b> comes back</figcaption>
        </figure>
      )}
      <p className="short"><b>{lead}</b> {real.length > 1 ? "What each one stands for is under ⤢." : real.join(" ")}</p>
      {sent && !calls.length && <p className="closed dim">The prompt is under ⤢.</p>}
      <div className="more state">
        {sent && (
          <>
            <p className="storyhead">The prompt, from <code>{sent.ask}</code> in <code>{sent.file}</code></p>
            <pre className="prompt">{sent.text}</pre>
            <p className="dim">‹ › marks where the run's own data goes. {sent.extra}</p>
          </>
        )}
        {perCall.map((p) => <p key={p.name}><b>{p.name}</b>, called through {serverNote(p.server)}. <span className="real">{p.real}</span></p>)}
        {!perCall.length && <p><b>{lead}</b> <span className="real">{real.join(" ")}</span></p>}
        {story.length > 0 && <><p className="storyhead">The story, step by step</p><ol className="steps">{story.slice(0, -1).map((t, i) => <li key={i}>{t}</li>)}</ol><p className="demo"><b>In this demo: </b>{story[story.length - 1].replace(/^In this demo,? ?/, "")}</p></>}
        {story.length > 0 && intake && <IntakeView intake={intake} />}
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
  : file.startsWith("evidence/") ? "Recorded run"
  : text.includes("expect(") ? "Lesson's test"
  : "Lesson's recorded run";

/** Wrenfield needs two signers: show who has signed by this step. */
const withSigners = (packet: unknown, company: string, step: number, c: Company, answer: { by?: string }) => {
  const p = packet as Record<string, any>;
  if (company !== "wrenfield" || !answer.by) return packet;
  const signed = new Set<string>();
  for (let i = step; i >= 0 && !c.state[i]?.waiting; i--) {
    const by = (c.state[i]?.whole?.decision as any)?.by;
    if (by) signed.add(by);
  }
  return { ...p, approvedBy: [...signed] };
};

/** The pictures whose subject this step talks about. */
const mentionedIn = (words: string, pictures: NonNullable<Company["pictures"]>) =>
  pictures.filter((p) => p.mentioned.some((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(words)));

/** Where to open a walk reached by switching case: the same node, on the same visit, so the two can be compared. */
const landing = (path: Company["path"]) => {
  const hash = location.hash.match(/at=(\w+)\.(\d+)&trail=([\w,]*)/);
  if (!hash) return { step: Number(location.hash.match(/step=(\d+)/)?.[1] ?? 1) - 1, missed: "", carry: "" };
  const [carry, node, visit, trail] = hash; // carried on, so a walk that lacks the node doesn't lose your place
  const visits = (name: string) => path.flatMap((p, i) => (p.node === name ? [i] : []));
  const same = visits(node);
  if (same.length) return { step: same[Math.min(Number(visit), same.length) - 1], missed: "", carry: same.length < Number(visit) ? carry : "" };
  // This walk never gets there: open the closest node before it that both walks have.
  const before = trail.split(",").find((name) => visits(name).length) ?? path[0].node;
  return { step: visits(before)[0] ?? 0, missed: `This one never reaches ${node}, so here is ${before}, the closest step before it.`, carry };
};

const App = ({ company: c }: { company: Company }) => {
  const PATH = c.path;
  const clamp = useCallback((i: number) => Math.max(0, Math.min(PATH.length - 1, i)), [PATH]);
  const [start] = useState(() => landing(PATH));
  const [step, setStep] = useState(() => clamp(start.step));
  const [playing, setPlaying] = useState(false);
  const [full, setFull] = useState<Id | null>(null);
  const [bigCol, setBigCol] = useState<Col | null>(() => (location.hash.match(/big=(\w+)/)?.[1] as Col) ?? null); // a column of the strip filling the window
  const [picked, setPicked] = useState<{ from: number; at: number } | null>(null); // the pause the viewer answered
  const [showCode, setShowCode] = useState(false); // on a comparing step, show the diagram and code instead
  const [showState, setShowState] = useState(() => { try { return localStorage.getItem("script-show-state") === "yes"; } catch { return false; } });
  const [colourBy, setColourBy] = useState<ColourBy>(() => { try { return localStorage.getItem("diagram-colour") === "kind" ? "kind" : "common"; } catch { return "common"; } });
  const pickColour = (v: ColourBy) => {
    setColourBy(v);
    try { localStorage.setItem("diagram-colour", v); } catch { /* not remembered */ }
  };
  const [seek, setSeek] = useState<Seek | null>(null);
  const [found, setFound] = useState("");
  const onFound = useCallback((at: number, of: number) => setFound(`${at}/${of}`), []);
  const onRecentre = useCallback(() => setSeek(null), []);
  useEffect(() => setSeek(null), [c, step, colourBy]);
  const goToKind = (kind: string) => {
    setCloseUp(true); // there is nowhere to scroll to while the whole graph is showing
    setSeek((was) => ({ kind, n: was?.kind === kind ? was.n + 1 : 0 }));
  };
  const [closeUp, setCloseUp] = useState(() => { try { return localStorage.getItem("diagram-close-up") === "yes"; } catch { return false; } });
  const [chatOpen, setChatOpen] = useState(() => { if (!location.protocol.startsWith("http")) return false; try { return localStorage.getItem("chat-open") !== "no"; } catch { return true; } });
  const [zoom, setZoom] = useState<string | null>(null); // a picture filling the window
  const [searching, setSearching] = useState(false); // the live search panel is open
  const searchOpen = useRef(false);
  searchOpen.current = searching;
  const closeSearch = useCallback(() => setSearching(false), []);
  useEffect(() => setZoom(null), [step]);
  const code = useRef<HTMLDivElement>(null);
  const at = useRef(step);
  at.current = step;

  const go = useCallback((i: number) => {
    setPlaying(false);
    setPicked((p) => (p && clamp(i) === p.from ? null : p)); // back at the pause: choose again
    at.current = clamp(i); // so a fast clicker never reads a stale step
    setStep(at.current);
  }, [clamp]);

  useEffect(() => history.replaceState(null, "", `#step=${step + 1}${bigCol ? `&big=${bigCol}` : ""}`), [step, bigCol]);

  // The full-window views stop at the chat's edge, so you can keep asking while one is open.
  useEffect(() => {
    document.body.classList.toggle("chat-shut", !chatOpen);
    if (location.protocol.startsWith("http")) try { localStorage.setItem("chat-open", chatOpen ? "yes" : "no"); } catch { /* not remembered */ }
  }, [chatOpen]);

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
      if (searchOpen.current) { if (e.key === "Escape") setSearching(false); return; } // no page turning behind the search panel
      if (e.key !== "Escape" && (e.target as Element).closest?.("#chat")) return; // typing in the chat must not turn pages
      if ((e.key === "Enter" || e.key === " ") && (e.target as Element).closest?.(".choose")) return; // pressing a choice
      const dir = ["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key) ? 1
        : ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key) ? -1 : 0;
      if (!dir && !["Home", "End", "Escape"].includes(e.key)) return;
      e.preventDefault();
      if (e.key === "Escape") { setFull(null); setBigCol(null); setZoom(null); }
      else go(e.key === "Home" ? 0 : e.key === "End" ? PATH.length - 1 : at.current + dir);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [go, PATH]);

  // Double-click anywhere in a panel expands it, and again shrinks it, by pressing the panel's own button.
  // Controls are left out, so pressing ▶ twice quickly only turns pages, and picking a file in the tree only picks it.
  useEffect(() => {
    const toggle = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target.closest('button, a, input, textarea, select, summary, .handle, [title^="Show "]')) return;
      const find = (from: Element | null, title: string) => from?.querySelector<HTMLButtonElement>(`button[title="${title}"]`);
      // The chat hides. Anything expanded shrinks. Otherwise the smallest box around the pointer that can expand does.
      let button = find(target.closest("#chat"), "Hide chat") || find(target.closest(".colfull, .sect.full, article.full"), "Shrink (Esc)");
      for (let box = target.closest(".story > div, .sect, article"); !button && box; box = box.parentElement!.closest(".story > div, .sect, article"))
        button = find(box, "Expand");
      if (!button) return;
      getSelection()?.removeAllRanges();
      button.click();
    };
    document.addEventListener("dblclick", toggle);
    return () => document.removeEventListener("dblclick", toggle);
  }, []);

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
  // Brackwater's first two nodes read the broker's two attachments, whatever their log happens to quote.
  const sub = c.id === "brackwater" && /^(ingest|extract)$/.test(s.node) ? c.pictures?.[0]?.mentioned.find((m) => m.startsWith("SUB-")) : undefined;
  // The record behind this step, then any document its log or tool results name. Two PDFs are shown; more become links.
  const files = [...new Set([proof.file, proof.also, ...documentsIn(c.id, [sub && `application-${sub} loss-run-${sub}`, proof.text, s.out], c.state[step])])]
    .filter((f): f is string => !!f && !f.startsWith("run-"));
  const pdfs = files.filter((f) => /\.pdf$/i.test(f)).slice(0, 2);
  const pictures = mentionedIn([s.kid, s.say, s.what, s.why, s.out, proof.text].join("\n"), c.pictures ?? []);
  // A pause shows the screen as the person saw it. The step right after a gate shows the same screen with the button they clicked.
  const here = c.state[step];
  const lastGate = (() => { for (let i = step - 1; i >= 0; i--) { const q = c.state[i]; if (q?.waiting && q.packet) return q; } return undefined; })();
  const answer = step > 0 && PATH[step - 1].node === "human_gate" ? answerOf(here?.whole) : undefined;
  const clicked = picked?.at === step ? c.state[picked.from] : undefined; // arrived here by pressing a button
  const shown = here?.waiting && here.packet ? { packet: here.packet, chosen: undefined }
    : clicked?.packet && answerOf(here?.whole) ? { packet: withSigners(clicked.packet, c.id, step, c, answerOf(here?.whole)!), chosen: answerOf(here?.whole) }
    : answer && lastGate ? { packet: withSigners(lastGate.packet, c.id, step, c, answer), chosen: answer } : undefined;
  const choose: Choose | undefined = c.decide && s.choices ? {
    can: Object.keys(s.choices),
    pick: (d: Decision) => {
      const to = PATH.findIndex((p) => p.id === s.choices![d]);
      go(to);
      setPicked({ from: step, at: to });
    },
  } : undefined;
  const original = s.compare ? c.state[PATH.findIndex((p) => p.id === s.compare)] : undefined;
  const changed = s.compare ? c.state.slice(step).find((q) => q?.waiting && q.packet) : undefined;
  const comparing = original?.packet && changed?.packet ? { original, changed } : undefined;
  /** A link to another case or walk that carries the node being looked at. */
  const switchTo = (w: { label: string; href: string; on: boolean }) => {
    const visit = PATH.slice(0, step + 1).filter((p) => p.node === s.node).length;
    const trail = [...new Set(PATH.slice(0, step).map((p) => p.node).reverse())];
    // Until you move, a stand-in step passes on what you were really looking at.
    const place = start.carry && step === clamp(start.step) ? start.carry : `at=${s.node}.${visit}&trail=${trail.join(",")}`;
    const href = `${w.href}#${place}${bigCol ? `&big=${bigCol}` : ""}`;
    // Pressing the walk already open would only change the address, so it does nothing.
    const open = (e: React.MouseEvent) => { if (new URL(w.href, location.href).search === location.search) e.preventDefault(); };
    return <a key={w.label} className={w.on ? "walk on" : "walk"} href={href} onClick={open}>{w.label}</a>;
  };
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
    <>
    <main>
      <div className="top">
      <section>
        <Panel id="story" title={<>In real life · <em><b className="at">{node === "__start__" ? "START" : node === "__end__" ? "END" : node.replace(/^__(\w+)__$/, "$1")}</b> · {c.brand}</em></>} {...panel}>
          <div className="story">
            {s.kid && <Column id="kid" className="kid" title="Explain it like I'm five" {...col}><p>{s.kid}</p></Column>}
            {c.dev && <Column id="dev" className="dev" title="Your job as the developer" {...col}><DevTask c={c} step={step} /></Column>}
            {c.rag && <Column id="rag" className="rag" title="Where RAG fits" {...col}><RagTask c={c} step={step} picture={() => setZoom(ragPicture)} /></Column>}
            <div className="who" style={{ color: c.who[s.who].color }}>
              {c.who[s.who].label}
              {pictures.length > 0 && (
                <div className={`pics${pictures.length > 1 ? " many" : ""}`}>
                  {pictures.map((p) => (
                    <button key={p.src} className="choose" title={`${p.name}: click to enlarge`} onClick={() => setZoom(p.src)}>
                      <img src={p.src} alt={p.name} />
                      <small>{p.name}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Column id="what" title="What's happening" {...col}><p>{s.what}</p></Column>
            <Column id="why" title="Why it matters" {...col}><p>{s.why}</p></Column>
            <Column id="from" title="Where it comes from" {...col}>
              <Source company={c.id} node={s.node} seen={c.state[step]} evidenceOrigin={origin} intake={c.intake} noStory={c.noStory} />
            </Column>
            {(decideFor(c, step) || bigCol === "decide") && (
              <Column id="decide" className="decide" title={decideTitle(c, step)} {...col}>
                <DecideBody c={c} step={step} full={bigCol === "decide"} openFull={() => setBigCol("decide")} />
              </Column>
            )}
            <Column id="out" title="What comes out" {...col}>
              {s.out && <p>{s.out}</p>}
              <StateChange seen={c.state[step]} />
            </Column>
            {shown ? (
              <Column id="proof" className="proof screen" title={shown.chosen ? "What the person clicked (mock screen)" : "What the person sees (mock screen)"} {...col}>
                <HumanScreen company={c.id} packet={shown.packet} chosen={shown.chosen} choose={choose} />
              </Column>
            ) : (
            <Column id="proof" className="proof" title={<>The evidence · {kind(proof)}</>} {...col}>
              <pre>{proof.text}</pre>
              {/* A PDF is shown right here; other files open from a link. */}
              {files.map((f) => (
                pdfs.includes(f)
                  ? <figure key={f} className="pdf"><figcaption>📄 {f.split("/").pop()} <a href={f} target="_blank" rel="noreferrer">open ↗</a></figcaption><iframe title={f} src={`${f}#toolbar=0&navpanes=0&view=FitH`} /></figure>
                  : <a key={f} href={f} target="_blank" rel="noreferrer" title={f}>{f.split("/").pop()} ↗</a>
              ))}
            </Column>
            )}
          </div>
        </Panel>
        {comparing && !showCode ? (
          <div className="views one">
            <Panel id="compare" title={<>Side by side · <button className="swap choose" onClick={() => setShowCode(true)}>Show diagram and code</button></>} {...panel}>
              <p className="say">{s.say}</p>
              <Compare {...comparing} />
            </Panel>
          </div>
        ) : (
        <div className="views">
          <Panel id="diagram" title={<>Diagram · <button className="swap choose" onClick={() => {
              setCloseUp(!closeUp);
              try { localStorage.setItem("diagram-close-up", closeUp ? "no" : "yes"); } catch { /* not remembered */ }
            }}>{closeUp ? "Whole graph" : "Zoom in"}</button>
            <span className="colourby">
              {([["common", "In all six"], ["kind", "What it does"]] as const).map(([v, label]) => (
                <button key={v} className={colourBy === v ? "on" : ""} aria-pressed={colourBy === v} onClick={(e) => { pickColour(v); e.currentTarget.blur(); }}>{label}</button>
              ))}
              <span className="keys">
                {colourBy === "kind" ? KINDS.map((k) => {
                  const has = k.nodes.split(" ").some((n) => c.graph.mermaid.includes(` ${n}["`));
                  const on = seek?.kind === k.name;
                  return (
                    <button key={k.name} className={on ? "key on" : "key"} disabled={!has}
                      title={has ? `Go to the ${k.name} nodes. Click again for the next one.` : `This graph has no ${k.name} node`}
                      onClick={(e) => { e.currentTarget.blur(); goToKind(k.name); }}>
                      <i style={{ background: k.fill, borderColor: k.stroke }} />{k.name}{on && found && <b>{found}</b>}
                    </button>
                  );
                }) : <span><i style={{ background: COMMON_COLOURS.fill, borderColor: COMMON_COLOURS.stroke }} />in all six graphs</span>}
              </span>
            </span>
            {comparing && <> <button className="swap choose" onClick={() => setShowCode(false)}>Back to side by side</button></>}</>} {...panel}>
            <div className="body" onClick={pick}><Diagram company={c} index={step} zoom={closeUp} colourBy={colourBy} seek={seek} onFound={onFound} onRecentre={onRecentre} /></div>
            <p className="say">{s.say}</p>
          </Panel>
          <Panel id="graph" title="Graph code" {...panel}>
            <div className="body code" ref={code} onClick={pick}><CodeLines company={c} index={step} /></div>
            {router && <p className="router">{router}</p>}
          </Panel>
        </div>
        )}
      </section>
      <Panel id="script" title={<>{node === "__start__" ? "START" : node === "__end__" ? "END" : node.replace(/^__(\w+)__$/, "$1")}
          <small>{showState ? "the state after this node" : script ? `${script.file}${script.note ? ` · ${script.note}` : ""}` : "no script"}</small>
          {" "}<button className="swap choose" onClick={() => {
            setShowState(!showState);
            try { localStorage.setItem("script-show-state", showState ? "no" : "yes"); } catch { /* not remembered */ }
          }}>{showState ? "Show script" : "Show state"}</button></>} {...panel}>
          <ScriptPanel company={c} node={node} hidden={showState} />
          {showState && <StatePane seen={c.state[step]} />}
      </Panel>
      </div>
      <footer>
        <nav>
          <button onClick={() => go(step - 1)} disabled={step === 0}>◀ Back</button>
          <button onClick={() => go(step + 1)} disabled={step === PATH.length - 1}>Next ▶</button>
          <button onClick={() => { if (!playing && step === PATH.length - 1) go(0); setPlaying(!playing); }}>{playing ? "⏸ Pause" : "▶ Play"}</button>
          {c.walks?.map(switchTo)}
          {c.id.startsWith("wrenfield") && <a className="evallink" href="eval.html">📊 Eval</a>}
          {c.search && <button className="trysearch" onClick={(e) => { e.currentTarget.blur(); setSearching(true); }}>🔍 Try the search</button>}
        </nav>
        {c.cases && <nav aria-label="Test case">{c.cases.map(switchTo)}</nav>}
        {start.missed && step === clamp(start.step) && <p className="missed" role="status">{start.missed}</p>}
        {choose && (
          <div className="choices">
            <b>Your call:</b>
            {(["approve", "edit", "reject"] as const).map((d) => (
              <button key={d} className={`choose ${d}`} disabled={!choose.can.includes(d)} title={choose.can.includes(d) ? "Follow this recorded run" : "No recorded run for this choice"} onClick={() => choose.pick(d)}>
                {d === "approve" ? "Approve" : d === "edit" ? "Edit" : "Reject"}
              </button>
            ))}
            {!(["approve", "edit", "reject"] as const).every((d) => choose.can.includes(d)) && <small>Greyed out: no run was recorded for it.</small>}
          </div>
        )}
        {picked && picked.from !== step && (
          <div className="choices"><button className="choose" onClick={() => go(picked.from)}>↩ Back to the choice (step {picked.from + 1})</button></div>
        )}
        <ol>
          {PATH.map((p, i) => (
            <li key={i}>
              <button className={i === step ? "on" : ""} title={`${p.node}: ${p.say}`} onClick={() => go(i)}>{i + 1}</button>
            </li>
          ))}
        </ol>
      </footer>
    </main>
    {zoom && (
      <div className={zoom === ragPicture ? "zoom tall" : "zoom"} onClick={() => setZoom(null)}>
        <img src={zoom} alt={zoom === ragPicture ? "What RAG is" : c.pictures?.find((p) => p.src === zoom)?.name} />
        <p>{zoom === ragPicture ? "What RAG is, in one picture" : c.pictures?.find((p) => p.src === zoom)?.name} · click or press Esc to close</p>
      </div>
    )}
    {c.search && <SearchPanel info={c.search} open={searching} close={closeSearch} />}
    <Chat company={c} step={step} go={go} open={chatOpen} setOpen={setChatOpen} />
    </>
  );
};

export const mount = (company: Company) => createRoot(document.getElementById("app")!).render(<App company={company} />);
