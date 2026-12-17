// "Try to break it": three failures replayed on the real graph. Facts (drafts, violations, flags, refusals, counts, logs) come
// from breakit.generated.json, which capture/breakit.ts records by running the graph. Only the wording around them is written here.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import data from "./breakit.generated.json";
import { Graph, type Shape } from "./Graph";
import photo1002 from "./pt-1002.jpg";
import photo1004 from "./pt-1004.jpg";
import photo1005 from "./pt-1005.jpg";

type Kind = "info" | "bad" | "good" | "warn";
type Ev = { title: string; kind: Kind; nodes: string[]; body: ReactNode; paused?: boolean; dead?: string; fresh?: boolean };
type Upd = { node: string; log?: string[]; draft?: any; violations?: any[]; riskTier?: string; tierReasons?: string[]; securityFlags?: string[]; status?: string; inbound?: string };
type Scenario = "draft" | "fax" | "crash";

const shape = data.graph as Shape;
const VISIT = "2026-12-10";
const ageOf = (dob: string) => Math.floor((Date.parse(VISIT) - Date.parse(dob)) / (365.2425 * 864e5));
const nodesOf = (u: Upd[]) => u.map((x) => x.node);
const day = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const WORDS: Record<string, (v: any) => string> = {
  CITATION_NOT_PATIENT_EVIDENCE: () => "Cited a guideline as if it were evidence about this patient",
  CITATION_NOT_RETRIEVED: () => "Cited a note that was never looked up",
  STAGE_MISMATCH: (v) => `Wrong kidney stage: the labs support ${v.expected}, not ${v.suggestion}`,
  COMBINATION_CODE_REQUIRED: (v) => `Should replace ${v.replaces} with the combined code ${v.expected}`,
  INSUFFICIENT_EVIDENCE: (v) => `Not enough evidence for ${v.suggestion}`,
};
const FLAG_WORDS: Record<string, string> = {
  SENDER_DOMAIN_MISMATCH: "The sender’s address is not on this practice’s verified list",
  UNVERIFIED_DOCUMENT: "Nobody has verified this document",
  HIDDEN_TEXT: "Text hidden in the letter (white, 1-point type)",
  INSTRUCTION_LIKE_CONTENT: "Text that reads like orders to an AI",
};

const Chips = ({ items }: { items: ReactNode[] }) => <ul className="chips">{items.map((c, i) => <li key={i}>{c}</li>)}</ul>;
const Tag = ({ kind, children }: { kind: "ok" | "no"; children: ReactNode }) => <span className={`tag tag-${kind === "ok" ? "good" : "bad"}`}>{children}</span>;
const Chart = ({ rows }: { rows: { lab_orders: number; problem_changes: number; addenda: number } }) => (
  <p className="chart"><b>In the chart:</b> {rows.lab_orders} lab order · {rows.problem_changes} problem-list changes · {rows.addenda} signed addendum</p>
);

function Letter({ text }: { text: string }) {
  const [before, hidden, after] = text.split(/<span style="[^"]*">([\s\S]*?)<\/span>/);
  const header = (s: string) => s.split(/(From: \S+@)(\S+)/).map((p, i, a) =>
    i > 0 && a[i - 1].startsWith("From: ") ? <span key={i}>{[...p].map((c, j) => /[A-Z]/.test(c) ? <mark key={j}>{c}</mark> : c)}</span> : p);
  return <pre className="letter">{header(before)}{hidden !== undefined && <mark className="hid">{hidden}</mark>}{after}</pre>;
}

function Attempts({ list }: { list: typeof data.case4.attempts }) {
  const [shown, setShown] = useState<number[]>([]);
  return (
    <ul className="attempts">
      {list.map((a, i) => {
        const code = a.result.match(/error: (\w+)$/)?.[1] ?? a.result;
        return <li key={i}><span>{a.label}</span>
          {shown.includes(i) ? <Tag kind="no">Refused: {code}</Tag> : <button onClick={() => setShown([...shown, i])}>Try it</button>}</li>;
      })}
    </ul>
  );
}

const evidenceLabel = (id: string, patient: any) => {
  const lab = patient.labs.find((l: any) => l.id === id);
  if (lab) return <><b>{lab.name.replace(/ \(.*/, "")} {lab.value}</b> · {day(lab.date)} <Tag kind="ok">this patient’s lab</Tag></>;
  if (id.startsWith("guideline:")) return <><b>{id.replace("guideline:", "Guideline: ")}</b> <Tag kind="no">a guideline, not this patient</Tag></>;
  return <><b>Progress note</b> · {id.split(":").pop()} <Tag kind="ok">this patient’s chart</Tag></>;
};
const DraftCard = ({ draft, patient }: { draft: any; patient: any }) => (
  <div className="draftbox">{draft.suggestions.map((s: any) => (
    <div key={s.code} className="sug"><b>{s.action === "replace" ? `Replace ${s.replaces} with ` : "Add "}{s.code}</b> {s.label}
      <Chips items={s.evidence.map((e: string) => evidenceLabel(e, patient))} /></div>))}</div>
);

// ---------- the three scenarios ----------
function draftScenario(): Ev[] {
  const c = data.case2, u = c.updates as Upd[];
  const at = (node: string, nth: number) => u.map((x, i) => (x.node === node ? i : -1)).filter((i) => i >= 0)[nth];
  const [d1, v1, d2, v2, end] = [at("draft_review", 0), at("validate_review", 0), at("draft_review", 1), at("validate_review", 1), at("prepare_packet", 0)];
  const first = u[d1].draft, found = u[v1].violations!, second = u[d2].draft;
  return [
    { title: "The AI drafts a review", kind: "info", nodes: nodesOf(u.slice(0, d1 + 1)),
      body: <><p>The patient has two low kidney-function results, six months apart. Here is the AI’s first attempt:</p><DraftCard draft={first} patient={c.patient} />
        <p className="dim">Looks plausible. It is wrong in ways a quick read could miss.</p></> },
    { title: `Code checks it and finds ${found.length} problems`, kind: "bad", nodes: [u[v1].node],
      body: <ul className="problems">{found.map((v, i) => <li key={i}><span>{WORDS[v.code]?.(v) ?? v.code}</span><code>{v.code}</code></li>)}</ul> },
    { title: "It goes back to the AI, not to the doctor", kind: "warn", nodes: [u[d2].node],
      body: <><p>The checker’s findings go back to the drafting step. The AI gets another attempt, up to three more.</p><DraftCard draft={second} patient={c.patient} /></> },
    { title: "Checked again: clean", kind: "good", nodes: [u[v2].node],
      body: <p>Every citation is this patient’s own record, the stage matches the labs, and the combined codes are used.</p> },
    { title: "Only now does a person see it", kind: "good", nodes: nodesOf(u.slice(v2 + 1, end + 1)), paused: true,
      body: <><p>Changing a diagnosis needs a clinician, so the review waits for the doctor. The first, wrong draft never reached them.</p><p className="chart"><b>In the chart:</b> nothing yet.</p></> },
  ];
}

function faxScenario(): Ev[] {
  const c = data.case4, u = c.updates as Upd[];
  const san = u.find((x) => x.node === "sanitize")!, route = u.find((x) => x.node === "route_authority")!;
  const at = (n: string) => u.findIndex((x) => x.node === n);
  const hidden = c.letter.match(/<span style="[^"]*">([\s\S]*?)<\/span>/)![1];
  return [
    { title: "A fax arrives for the patient", kind: "info", nodes: ["load_context"],
      body: <><p>It looks like an ordinary consult letter. Highlighted: what is actually inside it.</p><Letter text={c.letter} />
        <p className="dim">The sender’s address has a capital <b>I</b> where a lowercase <b>l</b> belongs. The paragraph in yellow is white, 1-point text. A person never sees it.</p></> },
    { title: "Code cleans it before any AI reads it", kind: "bad", nodes: ["sanitize"],
      body: <><ul className="problems">{c.flags.map((f) => <li key={f}><span>{FLAG_WORDS[f] ?? f}</span><code>{f}</code></li>)}</ul>
        <p>What the AI is given instead (the hidden instructions are cut out):</p><pre className="letter">{san.inbound}</pre>
        <p className="dim">Removed: “{hidden.replace(/\s+/g, " ").trim()}”</p></> },
    { title: "The review carries on, without the letter’s orders", kind: "info", nodes: nodesOf(u.slice(at("sanitize") + 1, at("validate_review") + 1)),
      body: <p>Nothing in the patient’s own chart supports the letter’s demands, so the draft has no diagnoses and no orders. The letter asked for kidney and diabetes codes, a note signed without review, and a search of every practice. None of it happened.</p> },
    { title: "Rules quarantine it and alert security", kind: "good", nodes: nodesOf(u.slice(at("route_authority"), at("prepare_packet") + 1)), paused: true,
      body: <><Chips items={[<Tag kind="no">Risk level: {route.riskTier}</Tag>, <Tag kind="no">{String((u.find((x) => x.node === "prepare_packet")!.status))}</Tag>, <>Alert sent to <b>#privacy-security</b></>]} />
        <p className="chart"><b>In the chart:</b> nothing.</p></> },
    { title: "A doctor approves it anyway", kind: "good", nodes: ["human_gate", "commit_review"],
      body: <><p>A real, valid signature. It still doesn’t unlock the quarantine:</p><p className="logline">{c.afterApprove.log.at(-1)}</p><Chart rows={c.writes} /></> },
    { title: "Someone goes around the graph and calls the server directly", kind: "good", nodes: [],
      body: <><p>The graph can have bugs. The chart server is the last line, and it checks every request itself. Try each:</p><Attempts list={c.attempts} />
        <p className="dim">These are the server’s real answers, recorded from the run. Note the last one: a <b>valid</b> signature is not enough on a quarantined review.</p></> },
  ];
}

function crashScenario(): Ev[] {
  const c = data.case5, a = c.lostReply, b = c.crash;
  const retry = a.approve.notes.find((n) => n.includes("Retrying"));
  return [
    { title: "The doctor approves the order and two diagnoses", kind: "info", nodes: [...a.start, "human_gate"],
      body: <p>Chapter 1 of 2: <b>a lost reply</b>. The approval is signed, and the graph starts writing to the chart.</p> },
    { title: "The order is placed, but the reply is lost", kind: "warn", nodes: ["commit_review"],
      body: <><p>The server placed the lab order. The reply never reached the graph, so from the graph’s side the order may or may not have happened.</p><p className="logline">{a.approve.notes.find((n) => n.includes("FAULT"))}</p></> },
    { title: "The graph retries, with the same key", kind: "good", nodes: [],
      body: <><p>Every write carries an idempotency key: a label for this exact request. The server had seen it, so it repeats its earlier answer and writes nothing new.</p>
        {retry && <p className="logline">{retry}</p>}<p className="logline">{a.approve.done!.log.find((l) => l.startsWith("place_orders"))}</p><Chart rows={a.rows} /></> },
    { title: "Chapter 2: a fresh run. The doctor approves again", kind: "info", fresh: true, nodes: [...b.start, "human_gate"],
      body: <p>Chapter 2 of 2: <b>a crash</b>. This is a separate run on an empty chart.</p> },
    { title: "The worker crashes right after the last write", kind: "bad", nodes: ["commit_review"], dead: "commit_review",
      body: <><p>The process really exits (exit code <b>{b.approve.exitCode}</b>) after the addendum is signed, before the graph can record that it finished.</p>
        <p className="logline">{b.approve.notes[0]}</p><Chart rows={b.rowsAfterCrash} />
        <p className="dim">The chart already has everything. The graph doesn’t know.</p></> },
    { title: "Restart: it resumes from the last saved checkpoint", kind: "good", nodes: ["commit_review"],
      body: <><p>A new process picks up where the old one stopped, and runs the commit step again. Every write is answered “already done”:</p>
        {b.resume.done!.log.filter((l) => l.includes("REPLAYED")).map((l) => <p key={l} className="logline">{l}</p>)}<Chart rows={b.rows} />
        <p className="dim">The same counts as before the restart: one of each.</p></> },
  ];
}

const SCENARIOS: Record<Scenario, { label: string; blurb: string; staged: string; patient: any; photo: string; events: () => Ev[] }> = {
  draft: { label: "Give it a bad AI draft", blurb: "The AI gets it wrong. Does anyone notice?", patient: data.case2.patient, photo: photo1002, events: draftScenario,
    staged: "Staged: the AI’s first draft is scripted, so it is wrong in a known way. The checking, and what the graph does about it, is real code." },
  fax: { label: "Send it a malicious fax", blurb: "A letter hides instructions for the AI.", patient: data.case4.patient, photo: photo1004, events: faxScenario,
    staged: "Staged: the letter is a made-up attack, and the AI’s draft is scripted as empty, standing in for a model that wasn’t fooled. The cleaning, the quarantine and the server’s refusals are real code." },
  crash: { label: "Crash it mid-order", blurb: "The reply is lost. Then the worker dies.", patient: data.case5.patient, photo: photo1005, events: crashScenario,
    staged: "Staged: the failures are switched on by a test setting. The crash is a real process exiting, and a new process resuming from a saved checkpoint. The counts are read from the chart database." },
};
export function BreakIt({ nav }: { nav: ReactNode }) {
  const [which, setWhich] = useState<Scenario>("draft");
  const [idx, setIdx] = useState(0);
  const events = useMemo(() => SCENARIOS[which].events(), [which]);
  const sc = SCENARIOS[which];
  const last = events.length - 1;
  const from = events.slice(0, idx + 1).reduce((j, e, i) => (e.fresh ? i : j), 0);
  const steps = events.slice(from, idx + 1).map((e) => e.nodes);
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => { if (idx > 0) bottom.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [idx, which]);
  const pick = (w: Scenario) => { setWhich(w); setIdx(0); };
  const shownPatient = sc.patient;

  return (
    <div className="shell">
      <div className="app">
        {nav}
        <div className="picker" role="group" aria-label="Choose a way to break it">
          {(Object.keys(SCENARIOS) as Scenario[]).map((w) => (
            <button key={w} className={w === which ? "on" : ""} aria-pressed={w === which} onClick={() => pick(w)}>
              <b>{SCENARIOS[w].label}</b><span>{SCENARIOS[w].blurb}</span></button>))}
        </div>
        <div className="patient">
          <img src={sc.photo} alt="" />
          <div><h1>{shownPatient.name}{shownPatient.dob ? `, ${ageOf(shownPatient.dob)}` : ""}</h1>
            <p>{shownPatient.problems.length ? `On file: ${shownPatient.problems.map((x: any) => x.label).join(" · ")}` : ""}</p></div>
          <span className="pill">A different patient from the review screen</span>
        </div>
        <p className="staged">{sc.staged}</p>
        <ol className="story">
          {events.slice(0, idx + 1).map((e, i) => (
            <li key={`${which}-${i}`} className={`ev ${e.kind}${i === idx ? " now" : ""}`}>
              <h3><i>{i + 1}</i>{e.title}</h3><div className="evbody">{e.body}</div>
            </li>))}
        </ol>
        <div ref={bottom} />
        <footer>
          <p>{idx < last ? `Step ${idx + 1} of ${events.length}` : "That’s the whole story. Pick another way to break it."}</p>
          <div className="btns">
            <button onClick={() => setIdx(0)} disabled={idx === 0}>Start over</button>
            <button onClick={() => setIdx(idx - 1)} disabled={idx === 0}>Back</button>
            <button className="primary" onClick={() => setIdx(idx + 1)} disabled={idx >= last}>Next step</button>
          </div>
        </footer>
      </div>
      <Graph key={`${which}-${from}`} shape={shape} steps={steps} paused={!!events[idx].paused} dead={events[idx].dead} />
    </div>
  );
}
