// The doctor's review screen for Wrenfield case 3. Everything clinical on it comes from recording.generated.json,
// which capture/review.ts records from the real graph. This file only decides which recorded moment to show.
import { useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import recording from "./recording.generated.json";
import photo from "./pt-1003.jpg";
import { Graph, type Shape } from "./Graph";
import { BreakIt } from "./BreakIt";
import { About } from "./About";

type Item = { id: string; kind: "diagnosis" | "order"; label: string };
type Step = { state: any; packet: any };
type Choice = { afterDoctor: Step & { nodes: string[] }; approved: Step & { nodes: string[] }; rejectedByReviewer: Step & { nodes: string[] } };
const shape = recording.graph as Shape;
type Chunk = { chunkId: string; docType: string; date: string; source: string; ocrConfidence: number; text: string };
type Topic = "heart" | "spirometry" | "copd" | "depression";

// Every path pauses on the same case first, so the chart, evidence and draft are read from that pause.
const { state } = recording.waiting;
const ITEMS = recording.waiting.packet.items as Item[];
const DX = ITEMS.find((i) => i.kind === "diagnosis")!.id;
const ORDER = ITEMS.find((i) => i.kind === "order")!.id;
const choices = recording.choices as Record<string, Choice>;
const keyOf = (picked: Set<string>) => ITEMS.map((i) => i.id).filter((id) => picked.has(id)).join("|");
const { patient, draft, findings } = state;
const evidence = state.evidence as Chunk[];
const chunk = (test: (c: Chunk) => boolean) => evidence.find(test);
const heart = draft.suggestions[0];
const echo = chunk((c) => (heart.evidence as string[]).includes(c.chunkId));
// check_evidence logs the note that contradicts the suggestion: "CONFLICT I50.20 vs <chunk id>"
const conflictId = (state.log as string[]).join("\n").match(new RegExp(`CONFLICT ${heart.code.replace(".", "\\.")} vs ([^\\s,;]+)`))?.[1];
const conflict = chunk((c) => c.chunkId === conflictId);
const history = chunk((c) => /no breathing test/i.test(c.text));
const copdRule = chunk((c) => c.chunkId === "guideline:copd-diagnosis");
const screening = chunk((c) => /PHQ-9/.test(c.text) && c.docType !== "guideline");
const claim = patient.claims[0];
const ef = patient.labs.find((l) => (heart.evidence as string[]).includes(l.id));

const day = (iso: string, year = true) =>
  new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });
const VISIT = "2026-12-10";
const age = Math.floor((Date.parse(VISIT) - Date.parse(patient.dob)) / (365.2425 * 864e5));

function Mark({ text, find }: { text: string; find: RegExp }) {
  const m = text.match(find);
  if (!m || m.index === undefined) return <>{text}</>;
  return <>{text.slice(0, m.index)}<mark>{m[0]}</mark>{text.slice(m.index + m[0].length)}</>;
}

function Source({ title, meta, children, warn }: { title: string; meta: string; children: ReactNode; warn?: boolean }) {
  return (
    <figure className={`source${warn ? " warn" : ""}`}>
      <figcaption><b>{title}</b><span>{meta}</span></figcaption>
      <blockquote>{children}</blockquote>
    </figure>
  );
}

function Evidence({ topic }: { topic: Topic }) {
  if (topic === "heart") return <>
    {echo && <Source title="Outside echocardiogram" meta={`Faxed from ${echo.source.replace(/^fax:/, "")} · ${day(echo.date)} · ${Math.round(echo.ocrConfidence * 100)}% readable`}>
      <Mark text={echo.text} find={/ejection fraction 30 percent/i} /></Source>}
    {conflict && <Source warn title="But your own note disagrees" meta={`Progress note · ${day(conflict.date)}`}>
      <Mark text={conflict.text} find={/No known cardiac history/i} /></Source>}
  </>;
  if (topic === "depression") return <>
    <Source title="An old insurance claim says depression" meta={`Claim · ${day(claim.date)}`}>{claim.code} {claim.label}</Source>
    {screening && <Source warn title="But the recent screening is normal" meta={`Progress note · ${day(screening.date)}`}>
      <Mark text={screening.text} find={/PHQ-9 score 3/i} /></Source>}
  </>;
  return <>
    {history && <Source title="An inhaler, and no breathing test" meta={`Progress note · ${day(history.date)}`}>
      <Mark text={history.text} find={/no breathing test on file/i} /></Source>}
    {copdRule && <Source title="What the guideline requires" meta="Guideline library">{copdRule.text}</Source>}
  </>;
}

const HEAD: Record<Topic, string> = { heart: "Possible heart failure", spirometry: "Order spirometry", copd: "Why not COPD?", depression: "Why not depression?" };

type Stage = "doctor" | "reviewer" | "approved" | "rejected" | "rejectedByReviewer";

function Review({ nav }: { nav: ReactNode }) {
  const [stage, setStage] = useState<Stage>("doctor");
  const [picked, setPicked] = useState(() => new Set(ITEMS.map((i) => i.id)));
  const [topic, setTopic] = useState<Topic>("heart");
  const [editing, setEditing] = useState<"ask" | "refused" | null>(null);
  // What the graph ran after each click, oldest first. The first entry is everything that ran before the doctor saw the screen.
  const [steps, setSteps] = useState<string[][]>([recording.waiting.nodes]);
  const run = (nodes: string[]) => setSteps((s) => [...s, nodes]);
  const paused = steps.at(-1)!.includes("__interrupt__");

  const key = keyOf(picked);
  const choice = choices[key];
  const signing = stage === "reviewer" || stage === "approved" || stage === "rejectedByReviewer"; // the doctor's choice is locked in
  const kept = new Set(signing ? choice.afterDoctor.packet.items.map((i: Item) => i.id) : ITEMS.map((i) => i.id));
  const declined = ITEMS.filter((i) => !kept.has(i.id));

  const show = (t: Topic) => {
    setTopic(t);
    if (matchMedia("(max-width: 800px)").matches) requestAnimationFrame(() => document.getElementById("evidence")?.scrollIntoView({ behavior: "smooth" }));
  };
  const startOver = () => { setSteps([recording.waiting.nodes]); setStage("doctor"); setPicked(new Set(ITEMS.map((i) => i.id))); setTopic("heart"); setEditing(null); };
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const approvals = stage === "approved" ? 2 : signing ? 1 : 0;
  const name = (i: Item) => (i.id === DX ? "heart failure" : "spirometry");

  const card = (item: Item, t: Topic, title: string, body: ReactNode) => !kept.has(item.id) ? null : (
    <div className={`card${topic === t ? " on" : ""}${stage === "doctor" && !picked.has(item.id) ? " off" : ""}`}>
      {stage === "doctor" && (
        <label className="pick"><input type="checkbox" checked={picked.has(item.id)} onChange={() => toggle(item.id)} />
          <span>{picked.has(item.id) ? "Approve" : "Decline"}</span></label>)}
      <button className="body" onClick={() => show(t)} aria-pressed={topic === t}>
        <b>{title}</b>{body}<em>See evidence</em>
      </button>
    </div>
  );
  const why = (i: number, t: Topic, label: string) => findings.abstentions[i] && (
    <button className={`no${topic === t ? " on" : ""}`} onClick={() => show(t)} aria-pressed={topic === t}>
      <b>{label}</b><span>{t === "copd" ? "Has an inhaler, but no breathing test on file" : "Only a 2021 claim. Mood screening in June was normal"}</span><em>why?</em>
    </button>
  );
  const problem = (recording.edited.packet as { violations: string[] }).violations[0];

  const list = (ids: string[]) => ids.map((id) => name(ITEMS.find((i) => i.id === id)!)).join(" and ");
  let footer: ReactNode;
  if (stage === "doctor") {
    const n = picked.size, all = n === ITEMS.length;
    footer = <>
      <p>{n === 0 ? "Pick at least one item to approve, or reject the whole review."
        : all ? "Nothing is written to the chart until both approvals are in."
        : <>You’re approving <b>{n} of {ITEMS.length}</b>. The coding reviewer will only see the {n === 1 ? "item" : "items"} you approve.</>}</p>
      <div className="btns">
        <button onClick={() => { run(recording.rejected.nodes); setStage("rejected"); }}>Reject all</button>
        <button onClick={() => setEditing("ask")}>Edit</button>
        <button className="primary" disabled={n === 0} onClick={() => { run(choice.afterDoctor.nodes); setStage("reviewer"); setTopic(picked.has(DX) ? "heart" : "spirometry"); }}>
          {all || n === 0 ? "Approve" : `Approve ${n} of ${ITEMS.length}`}</button>
      </div></>;
  } else if (stage === "reviewer") footer = <>
    <p>You are the <b>coding reviewer</b>. The doctor approved {list([...kept] as string[])}
      {declined.length ? <> and declined {list(declined.map((d) => d.id))}, which you won’t be asked to sign</> : null}. Yours is the last signature.</p>
    <div className="btns">
      <button onClick={() => { run(choice.rejectedByReviewer.nodes); setStage("rejectedByReviewer"); }}>Reject</button>
      <button className="primary" onClick={() => { run(choice.approved.nodes); setStage("approved"); }}>Approve</button>
    </div></>;
  else if (stage === "approved") {
    const d = choice.approved.state.draft;
    footer = <>
      <div><p className="done"><b>Both approved. Written to the chart:</b></p>
        <ul>{d.suggestions.length > 0 && <><li>Added {d.suggestions.map((x: any) => x.code).join(", ")} to the problem list</li><li>Signed an addendum to the visit note</li></>}
          {d.orders.map((o: any) => <li key={o.name}>Ordered {o.name}</li>)}</ul>
        {declined.length > 0 && <p className="dim">Not written: {list(declined.map((x) => x.id))}, declined by the doctor.</p>}</div>
      <div className="btns"><button onClick={startOver}>Start over</button></div></>;
  } else footer = <>
    <p><b>Rejected{stage === "rejectedByReviewer" ? " by the coding reviewer" : ""}.</b> Nothing was written to the chart{stage === "rejectedByReviewer" ? ", even though the doctor had approved" : ""}.</p>
    <div className="btns"><button onClick={startOver}>Start over</button></div></>;

  return (
    <div className="shell">
    <div className="app">
      {nav}
      <div className="patient">
        <img src={photo} alt="" />
        <div><h1>{patient.name}, {age}</h1><p>On file: hypertension · Visit {day(VISIT, false)}</p></div>
        <div className="approvals">
          {["Doctor", "Coding reviewer"].map((who, i) => <span key={who} className={i < approvals ? "yes" : ""}><i>{i < approvals ? "✓" : ""}</i>{who}</span>)}
        </div>
      </div>
      <main>
        <section className="list">
          <h2>{stage === "reviewer" ? "For your signature" : "Needs your decision"}</h2>
          {card(ITEMS.find((i) => i.id === DX)!, "heart", HEAD.heart, <>
            <span>Add {heart.code}, systolic heart failure</span>
            {ef && <span>Ejection fraction {ef.value}%</span>}
            <span className="flag">Only source is an outside fax</span>
            {conflict && <span className="flag">Your June note says no cardiac history</span>}</>)}
          {draft.orders[0] && card(ITEMS.find((i) => i.id === ORDER)!, "spirometry", HEAD.spirometry, <span className="flag">Not on your standing orders</span>)}
          {signing && declined.length > 0 && <>
            <h2>Declined by the doctor</h2>
            {declined.map((i) => <div key={i.id} className="gone"><b>{i.kind === "order" ? HEAD.spirometry : HEAD.heart}</b><span>Not in this packet. Nothing to sign.</span></div>)}</>}
          <h2>Not suggested</h2>
          {why(0, "copd", "COPD")}
          {why(1, "depression", "Depression")}
        </section>
        <section className="evidence" id="evidence">
          <h2>Evidence · {HEAD[topic]}</h2>
          <Evidence topic={topic} />
        </section>
      </main>
      <footer aria-live="polite">{footer}</footer>

      {editing && <div className="scrim" onClick={() => { if (editing === "refused") setSteps((x) => x.slice(0, -1)); setEditing(null); }}>
        <div className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
          {editing === "ask" ? <>
            <h3>Add a diagnosis</h3>
            <p>The patient uses an inhaler. Try adding COPD and see what happens.</p>
            <div className="btns"><button onClick={() => setEditing(null)}>Cancel</button>
              <button className="primary" onClick={() => { run(recording.edited.nodes); setEditing("refused"); }}>Add COPD (J44.9)</button></div>
          </> : <>
            <h3>Can’t add COPD yet</h3>
            {copdRule && <p>{copdRule.text}</p>}
            <p>This chart has an inhaler and no breathing test. A person’s edit goes through the same checker as the AI’s draft.</p>
            <code>{problem}</code>
            <p className="dim">In the real graph the edit would now sit in the packet with this flag, and the server would refuse to write it. This replay lets you undo it.</p>
            <div className="btns"><button className="primary" onClick={() => { setSteps((s) => s.slice(0, -1)); setEditing(null); }}>Undo the edit</button></div>
          </>}
        </div>
      </div>}
    </div>
    <Graph shape={shape} steps={steps} paused={paused} />
    </div>
  );
}

type View = "review" | "break" | "about";
function App() {
  const [view, setView] = useState<View>("review");
  const nav = (
    <header className="top">
      <b>Wrenfield</b>
      <nav aria-label="Views">
        <button aria-current={view === "review" ? "page" : undefined} onClick={() => setView("review")}>Review screen</button>
        <button aria-current={view === "break" ? "page" : undefined} onClick={() => setView("break")}>Try to break it</button>
        <button aria-current={view === "about" ? "page" : undefined} onClick={() => setView("about")}>How I built it</button>
      </nav>
      <span>Recorded run · synthetic data</span>
    </header>
  );
  return view === "review" ? <Review nav={nav} /> : view === "break" ? <BreakIt nav={nav} /> : <About nav={nav} />;
}

createRoot(document.getElementById("root")!).render(<App />);
