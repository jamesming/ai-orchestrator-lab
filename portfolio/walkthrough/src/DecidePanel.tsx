// The "How it decides" column. Closed it names the question and what fired; opened it shows the whole state before and after the node.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Company, StepState } from "./company";
import { COMES_FROM, KINDS, type Src } from "./comesFrom";
import { between, DECIDES, type Decide, type Rule } from "./decides";
import prompts from "./prompts.generated.json";
import CODE from "./code.generated.json";

type State = Record<string, unknown>;

const BADGE: Record<Decide["by"], { icon: string; label: string }> = {
  ai: { icon: "🤖", label: "AI decides" },
  recorded: { icon: "📼", label: "AI decides (recorded here)" },
  code: { icon: "⚙️", label: "Code decides" },
  person: { icon: "🧑", label: "A person decides" },
  none: { icon: "🔧", label: "No decision" },
};

export const decideFor = (c: Company, step: number): Decide | undefined => {
  const node = c.path[step].node;
  return DECIDES[c.id]?.[node] ?? (node.startsWith("__") ? between(node) : undefined);
};

export const decideTitle = (c: Company, step: number) => (decideFor(c, step)?.by === "none" ? "Before and after" : "How it decides");

/** The whole state on each side of a step. "Before" is the recorded "after" with this node's changes undone. */
const sides = (c: Company, step: number) => {
  const seen = c.state[step];
  if (seen?.whole) {
    const after = seen.whole;
    const before: State = { ...after };
    for (const [k, ch] of Object.entries(seen.changed ?? {})) {
      if ("added" in ch) {
        const list = (after[k] ?? []) as unknown[];
        before[k] = list.slice(0, list.length - (Array.isArray(ch.added) ? ch.added.length : 1));
      } else if (ch.before === undefined) delete before[k];
      else before[k] = ch.before;
    }
    return { before, after, recorded: true };
  }
  // A pause, or a step with nothing recorded: the state is whatever the last recorded step left.
  for (let i = step - 1; i >= 0; i--) {
    const w = c.state[i]?.whole;
    if (w) return { before: w, after: w, recorded: false };
  }
  return { before: {}, after: {}, recorded: false };
};

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";
const entriesOf = (v: Record<string, unknown>): [string, unknown][] => (Array.isArray(v) ? v.map((x, i) => [String(i), x]) : Object.entries(v));

type TreeProps = { name: string; value: unknown; path: string; open: Set<string>; toggle: (path: string) => void; addedFrom?: number };

/** One value. Both sides use the same paths, so opening a field on one side opens it on the other. */
const Tree = ({ name, value, path, open, toggle, addedFrom }: TreeProps) => {
  if (!isObject(value)) {
    return <div className="dleaf"><span className="k">{name}: </span><span className={`v-${typeof value}`}>{JSON.stringify(value)}</span></div>;
  }
  const entries = entriesOf(value);
  const [o, x] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
  if (!entries.length) return <div className="dleaf"><span className="k">{name}: </span>{o}{x}</div>;
  const isOpen = open.has(path);
  return (
    <div>
      <button type="button" className="dtoggle choose" onClick={(e) => { e.currentTarget.blur(); toggle(path); }}>
        <span className="caret">{isOpen ? "▾" : "▸"}</span><span className="k">{name}: </span>
        {isOpen ? o : <span className="dim">{o} {entries.length} {Array.isArray(value) ? (entries.length === 1 ? "item" : "items") : entries.length === 1 ? "field" : "fields"} {x}</span>}
      </button>
      {isOpen && (
        <>
          <div className="dkids">
            {entries.map(([k, v], i) => (
              <div key={k} className={addedFrom !== undefined && i >= addedFrom ? "dadded" : ""}>
                <Tree name={k} value={v} path={`${path}.${k}`} open={open} toggle={toggle} />
              </div>
            ))}
          </div>
          <div>{x}</div>
        </>
      )}
    </div>
  );
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Every openable path under a value. */
const paths = (value: unknown, path: string, into: Set<string>) => {
  if (!isObject(value)) return into;
  into.add(path);
  for (const [k, v] of entriesOf(value)) paths(v, `${path}.${k}`, into);
  return into;
};

type Call = NonNullable<NonNullable<StepState>["calls"]>[number];

/** A recorded value on a line or two. Plumbing (the idempotency key, the signed approval) is left out. */
const brief = (value: unknown) => {
  const text = JSON.stringify(value, (k, v) => (k === "idempotencyKey" || k === "authorization" ? undefined : v)) ?? "";
  return text.length > 420 ? text.slice(0, 420) + " …" : text;
};

const gotBack = (call: Call) => {
  if (call.error !== undefined) return `refused: ${call.error}`;
  const r = call.result;
  if (Array.isArray(r) && isObject(r[0]) && typeof r[0].text === "string") return `${r.length} ${r.length === 1 ? "result" : "results"}. The first: “${r[0].text}”`;
  return brief(r);
};

const sourcesFor = (c: Company, step: number): Src[] | undefined => {
  const node = c.path[step].node;
  return COMES_FROM[c.id]?.[node] ?? (node.startsWith("__") ? undefined : []);
};

const Source = ({ s, calls }: { s: Src; calls: Call[] }) => {
  const mine = calls.filter((call) => s.tools?.includes(call.tool));
  return (
    <li className={`dsrc k-${s.kind}`}>
      <p className="dkind">{KINDS[s.kind].icon} {KINDS[s.kind].label}{s.write && <em>writes to</em>}</p>
      <p className="dwhere">{s.where}</p>
      <p className="ddoes">{s.does}</p>
      {mine.length > 0 && (
        <details open={mine.length === 1}>
          <summary>{mine.length === 1 ? "In this run" : `In this run: ${mine.length} calls`}</summary>
          {mine.map((call, i) => (
            <div key={i} className="dcall">
              <p className="dtool">{call.tool}</p>
              <p><b>{s.write ? "Sent" : "Asked"}</b> {brief(call.args)}</p>
              <p><b>Got back</b> {gotBack(call)}</p>
            </div>
          ))}
        </details>
      )}
    </li>
  );
};

const Sources = ({ c, step }: { c: Company; step: number }) => {
  const list = sourcesFor(c, step);
  if (!list) return null;
  const calls = c.state[step]?.calls ?? [];
  return (
    <>
      <p className="dhead">Where the data comes from</p>
      {list.length
        ? <ol className="dsources">{list.map((s, i) => <Source key={`${step}.${i}`} s={s} calls={calls} />)}</ol>
        : <p className="dnote">Nothing from outside. It only uses the state.</p>}
    </>
  );
};

/** A short, readable form of a value, one level deep. */
const peek = (v: unknown, deep = 1): string => {
  if (v === undefined) return "(not set yet)";
  if (v === null) return "null";
  if (typeof v === "string") return v.length > 70 ? JSON.stringify(v.slice(0, 70) + "…") : JSON.stringify(v);
  if (typeof v !== "object") return String(v);
  if (Array.isArray(v)) return !v.length ? "[ ] (empty)" : (deep > 0 && v.length <= 4) || (v.length <= 6 && v.every((x) => typeof x === "string")) ? "[ " + v.map((x) => peek(x, deep - 1)).join(", ") + " ]" : `[ ${v.length} items ]`;
  const keys = Object.keys(v);
  return deep > 0 && keys.length <= 4 ? "{ " + keys.map((k) => `${k}: ${peek((v as any)[k], deep - 1)}`).join(", ") + " }" : `{ ${keys.length} fields }`;
};

type Code = { rows: { n: number; text: string; file?: string }[]; rules: [number, number][][] };
const codeFor = (id: string, node: string): Code | undefined => (CODE as unknown as Record<string, Record<string, Code>>)[id]?.[node];

const WORDS = /\b(const|let|var|if|else|for|of|in|return|function|async|await|export|new|throw|try|catch|typeof|true|false|null|undefined|import|from|type|as)\b/;
/** Just enough colour to read TypeScript: comments, strings, numbers, keywords. */
const paint = (text: string): ReactNode[] => {
  const out: ReactNode[] = [];
  const re = /(\/\/.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b\d[\d_.]*\b)|(\b[A-Za-z_]\w*\b)/g;
  let at = 0, m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > at) out.push(text.slice(at, m.index));
    const cls = m[1] ? "tc" : m[2] ? "ts" : m[3] ? "tn" : WORDS.test(m[4]) ? "tk" : "";
    out.push(cls ? <span key={m.index} className={cls}>{m[0]}</span> : m[0]);
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
};

const Replay = ({ rules, before, after, setHot, code, idx }: { idx: number[]; rules: Rule[]; before: Record<string, any>; after: Record<string, any>; setHot: (keys: string[]) => void; code?: Code }) => {
  const n = rules.length;
  const [at, setAt] = useState(n); // 0 = nothing checked yet, k = rule k is being checked, n = finished
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    if (at >= n) { setPlaying(false); return; }
    const t = setTimeout(() => setAt(at + 1), 1100);
    return () => clearTimeout(t);
  }, [playing, at, n]);
  const go = (k: number) => { setPlaying(false); setAt(Math.max(0, Math.min(n, k))); };
  const play = () => { if (at >= n) setAt(0); setPlaying(true); };
  const verdicts = rules.map((rule) => rule.hit(after, before));
  const now = at >= 1 ? rules[at - 1] : undefined;
  useEffect(() => { setHot(now?.uses ?? []); return () => setHot([]); }, [now, setHot]);
  const paneRef = useRef<HTMLPreElement>(null);
  const lines = useMemo(() => {
    // For each line of real code: which condition lit it last (passed or current) and what it decided.
    const mark = new Map<number, { rule: number; first: boolean }>();
    if (code) rules.forEach((_, i) => { if (i < at) for (const [from, to] of code.rules[idx[i]] ?? []) for (let l = from; l <= to; l++) mark.set(l, { rule: i, first: l === from }); });
    return mark;
  }, [code, rules, at]);
  const curFirst = code && at >= 1 ? code.rules[idx[at - 1]]?.[0]?.[0] : undefined;
  useEffect(() => {
    const pane = paneRef.current;
    const row = curFirst === undefined ? null : pane?.querySelector<HTMLElement>(`[data-l="${curFirst}"]`);
    if (pane && row) pane.scrollTo({ top: Math.max(0, row.offsetTop - 70), behavior: "smooth" });
  }, [curFirst, at]);
  const vals: [string, unknown][] = now ? (now.vals ? now.vals(before, after) : now.uses.map((k) => [k, before[k]] as [string, unknown])) : [];
  return (
    <div className="replay">
      <div className="rbar">
        <button type="button" className="choose" onClick={(e) => { e.currentTarget.blur(); go(at - 1); }} disabled={at <= 0} aria-label="Previous condition">◀</button>
        <button type="button" className="choose rplay" onClick={(e) => { e.currentTarget.blur(); playing ? setPlaying(false) : play(); }}>{playing ? "❚❚ Pause" : at >= n ? "↻ Replay" : "▶ Play"}</button>
        <button type="button" className="choose" onClick={(e) => { e.currentTarget.blur(); go(at + 1); }} disabled={at >= n} aria-label="Next condition">▶</button>
        <span className="rcount">{at === 0 ? `Start: ${n} conditions` : at >= n && !playing ? `All ${n} checked` : `Condition ${at} of ${n}`}</span>
      </div>
      <div className="rtrack">
        <input type="range" min={0} max={n} value={at} onChange={(e) => go(Number(e.target.value))} aria-label="Scrub through the conditions" />
        <div className="rticks">{rules.map((_, i) => <i key={i} className={i < at ? (verdicts[i] ? "yes" : "no") : i === at - 1 ? "now" : ""} onClick={() => go(i + 1)} />)}</div>
      </div>
      {now && <p className="rplain">In plain words, condition {at}: <b>{now.q}</b></p>}
      {code ? (
        <pre className="rcode real" ref={paneRef}>{code.rows.map((row, l) => {
          const m = lines.get(l);
          const cur = m !== undefined && m.rule === at - 1;
          const ok = m ? verdicts[m.rule] : false;
          return (
            <span key={l} data-l={l} className={`rline${row.file ? " head" : ""}${m ? (cur ? " cur" : ok ? " yes" : " no") : ""}`}
              onClick={m ? () => go(m.rule + 1) : undefined}>
              {row.file && <span className="rfile">{row.file}</span>}
              <b className="gut">{m?.first ? (cur ? "▶" : ok ? "✓" : "✗") : " "}</b><i className="ln">{row.n || ""}</i>{paint(row.text)}{"\n"}
            </span>
          );
        })}</pre>
      ) : (
        <pre className="rcode">{rules.map((rule, i) => {
          const done = i < at;
          const cur = i === at - 1;
          return (
            <span key={i} className={`rline${cur ? " cur" : ""}${done ? (verdicts[i] ? " yes" : " no") : ""}`} onClick={() => go(i + 1)}>
              <b className="gut">{done ? (verdicts[i] ? "✓" : "✗") : cur ? "▶" : " "}</b>{`if (${rule.q.replace(/\?$/, "")}) {\n`}
              <b className="gut"> </b>{`    ${rule.then}\n`}
              <b className="gut"> </b>{`}\n`}
            </span>
          );
        })}</pre>
      )}
      <div className="rvars">
        {now ? (
          <>
            <p className="rtitle">Variables for condition {at}</p>
            <table><tbody>
              {vals.map(([k, v], i) => <tr key={i}><td>{k}</td><td>{peek(v)}</td></tr>)}
              {vals.length === 0 && <tr><td colSpan={2}>It reads nothing of its own: it asks whether the others all came out no.</td></tr>}
            </tbody></table>
            <p className={`rresult ${verdicts[at - 1] ? "yes" : "no"}`}>{verdicts[at - 1] ? `✓ true, so: ${now.then}` : "✗ false, so it does nothing here and moves to the next condition"}</p>
          </>
        ) : <p className="dim dsmall">{at === 0 ? "Press ▶ Play, or drag the slider, to check the conditions one at a time. The state fields each one reads light up on the left." : "Pick a condition, or press ↻ Replay."}</p>}
      </div>
    </div>
  );
};

const Middle = ({ c, step, d, sidesNow, hot, setHot }: { c: Company; step: number; d: Decide | undefined; sidesNow: ReturnType<typeof sides>; hot: string[]; setHot: (keys: string[]) => void }) => {
  const node = c.path[step].node;
  const seen: StepState | undefined = c.state[step];
  if (!d) return <div className="dmid"><p className="dim">This step makes no decision.</p><p className="dim">You can still compare the state on either side, or keep pressing ▶ to reach the next one that does.</p></div>;
  const sent = (prompts as Record<string, Record<string, { ask: string; file: string; text: string; extra: string }>>)[c.id]?.[node];
  const badge = BADGE[d.by];
  const ran = sidesNow.recorded && !seen?.waiting; // at a second pause the last person's answer is still in the state
  const item = (rule: NonNullable<Decide["rules"]>[number], i: number) => {
    const fired = ran && rule.hit(sidesNow.after, sidesNow.before);
    return (
      <li key={i} className={fired ? "fired" : ""} onMouseEnter={() => setHot(rule.uses)} onMouseLeave={() => setHot([])}>
        <span className="mark">{fired ? "▶" : "·"}</span>
        <span><span className="q">{rule.q}</span><span className="then">→ {rule.then}</span></span>
      </li>
    );
  };
  const code = codeFor(c.id, node);
  // With real code on show, the replay goes in the order the code checks things: top to bottom.
  const here = (d.rules ?? []).filter((rule) => !rule.then.startsWith("next:"))
    .map((rule, k) => ({ rule, k, line: code?.rules[(d.rules ?? []).indexOf(rule)]?.[0]?.[0] ?? Infinity }))
    .sort((a, b) => (code ? a.line - b.line || a.k - b.k : a.k - b.k)).map((x) => x.rule);
  const onward = (d.rules ?? []).filter((rule) => rule.then.startsWith("next:"));
  return (
    <div className={`dmid by-${d.by}`}>
      <p className="dbadge">{badge.icon} {badge.label}</p>
      <p className="dasks">{d.asks}</p>
      {d.note && <p className="dnote">{d.note}</p>}
      <Sources c={c} step={step} />
      {d.answer && <><p className="dhead">{d.by === "recorded" ? "The reply looks like" : "It must answer as"}</p><p className="dshape">{d.answer}</p></>}
      {here.length > 0 && (
        <>
          <p className="dhead">{d.by === "person" ? "Their choices" : d.by === "code" ? "The conditions" : "What can happen"}</p>
          {d.by === "code" && ran
            ? <Replay key={`${c.id}.${step}`} code={codeFor(c.id, node)} idx={here.map((rule) => (d.rules ?? []).indexOf(rule))} rules={here} before={sidesNow.before} after={sidesNow.after} setHot={setHot} />
            : <ul className="drules">{here.map(item)}</ul>}
        </>
      )}
      {d.edge && (
        <>
          <p className="dhead">Then the edge picks the next node</p>
          <p className="dnote">The node only writes to the state. Where the run goes next is decided by <code>{d.edge}</code>, a function on the edge after it, which reads the state.</p>
          {onward.length > 0 && <ul className="drules">{onward.map(item)}</ul>}
        </>
      )}
      {d.rules && <p className="dim dsmall">{d.by === "code" && ran ? "The replay is rebuilt from what this run wrote to the state, not re-run. " : ran ? "▶ is what happened in this run. " : seen?.waiting ? "Nothing is lit: the graph is waiting for a person to answer. " : ""}Point at a line to see which fields it looks at.</p>}
      {sent && (
        <details>
          <summary>The prompt that is sent</summary>
          <pre>{sent.text}</pre>
          <p className="dim dsmall">‹ › marks where the run's own data goes. {sent.extra}</p>
        </details>
      )}
      {hot.length > 0 && <p className="dim dsmall">Looking at: {hot.join(", ")}</p>}
    </div>
  );
};

const Full = ({ c, step }: { c: Company; step: number }) => {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [hot, setHot] = useState<string[]>([]);
  const now = useMemo(() => sides(c, step), [c, step]);
  const d = decideFor(c, step);
  const toggle = (path: string) => setOpen((was) => {
    const next = new Set(was);
    if (!next.delete(path)) next.add(path);
    return next;
  });
  const changed = c.state[step]?.changed ?? {};
  const keys = [...new Set([...Object.keys(now.after), ...Object.keys(now.before)])];
  const expandAll = () => {
    const all = new Set<string>();
    for (const k of keys) { paths(now.before[k], k, all); paths(now.after[k], k, all); }
    setOpen(all);
  };
  const node = c.path[step].node;
  return (
    <div className="dfull">
      <div className="dbar">
        <b>{node}</b>
        <button type="button" className="choose" onClick={(e) => { e.currentTarget.blur(); expandAll(); }}>Expand all</button>
        <button type="button" className="choose" onClick={(e) => { e.currentTarget.blur(); setOpen(new Set()); }}>Collapse all</button>
        <span className="dkey"><i className="read">●</i> this node reads it</span>
        <span className="dkey"><i className="add" /> added</span>
        <span className="dkey"><i className="rev" /> revised</span>
      </div>
      {keys.length === 0 && <p className="dim">The graph hasn't started yet, so there is no state.</p>}
      <div className="dgrid" key={step} style={{ gridTemplateRows: `auto repeat(${keys.length}, auto) 1fr` }}>
        <h4 style={{ gridColumn: 1, gridRow: 1 }}>State before</h4>
        <h4 style={{ gridColumn: 3, gridRow: 1 }}>State after</h4>
        <div className="dmidcell" style={{ gridColumn: 2, gridRow: `1 / span ${keys.length + 2}` }}>
          <Middle c={c} step={step} d={d} sidesNow={now} hot={hot} setHot={setHot} />
        </div>
        {keys.map((k, i) => {
          const inBefore = k in now.before && now.before[k] !== undefined;
          const inAfter = k in now.after && now.after[k] !== undefined;
          const ch = changed[k];
          const added = !inBefore || (ch && "added" in ch);
          const revised = !added && ch && !same(now.before[k], now.after[k]);
          const kind = !ch ? "same" : added ? "added" : revised ? "revised" : "same";
          const read = d?.reads.includes(k);
          const lit = hot.includes(k) ? " hot" : "";
          return [
            <div key={`b.${k}`} className={`dcell before${read ? " read" : ""}${kind === "same" ? " same" : ""}${lit}`} style={{ gridColumn: 1, gridRow: i + 2 }}>
              <span className="dot">{read ? "●" : ""}</span>
              {inBefore ? <Tree name={k} value={now.before[k]} path={k} open={open} toggle={toggle} /> : <div className="dmissing">{k} doesn't exist yet</div>}
            </div>,
            <div key={`a.${k}`} className={`dcell after ${kind}`} style={{ gridColumn: 3, gridRow: i + 2 }}>
              <span className="dot">{kind === "added" ? "+" : kind === "revised" ? "~" : ""}</span>
              {inAfter ? <Tree name={k} value={now.after[k]} path={k} open={open} toggle={toggle} addedFrom={ch && "added" in ch ? (now.before[k] as unknown[] | undefined)?.length : undefined} /> : <div className="dmissing">{k} is gone</div>}
            </div>,
          ];
        })}
      </div>
    </div>
  );
};

export const DecideBody = ({ c, step, full, openFull }: { c: Company; step: number; full: boolean; openFull: () => void }): ReactNode => {
  if (full) return <Full c={c} step={step} />;
  const d = decideFor(c, step);
  if (!d) return null;
  const now = sides(c, step);
  const fired = now.recorded && !c.state[step]?.waiting ? (d.rules ?? []).filter((rule) => rule.hit(now.after, now.before)) : [];
  const wrote = Object.keys(c.state[step]?.changed ?? {}).filter((k) => k !== "log");
  return (
    <div className="dshort">
      <p className={`dbadge by-${d.by}`}>{BADGE[d.by].icon} {BADGE[d.by].label}</p>
      <p className="dasks">{d.asks}</p>
      <p><button type="button" className="choose dopen" onClick={(e) => { e.currentTarget.blur(); openFull(); }}>See full state</button></p>
      {fired.slice(0, 3).map((rule, i) => <p key={i} className="dfired">▶ {rule.then}</p>)}
      {fired.length > 3 && <p className="dfired">▶ and {fired.length - 3} more</p>}
      {d.reads.length > 0 && <p className="dio"><b>Reads</b> {d.reads.join(", ")}</p>}
      {(sourcesFor(c, step) ?? []).length > 0 && <p className="dio"><b>Data</b> {[...new Set(sourcesFor(c, step)!.map((s) => `${KINDS[s.kind].icon} ${KINDS[s.kind].label}`))].join(" · ")}</p>}
      {wrote.length > 0 && <p className="dio"><b>Writes</b> {wrote.join(", ")}</p>}
    </div>
  );
};
