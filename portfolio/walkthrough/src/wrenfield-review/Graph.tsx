// The graph panel: the real graph's shape, with the nodes lit as the recorded run reaches them.
// Shape and trace both come from recording.generated.json. The only thing written by hand here is the plain-words caption.
import { useEffect, useMemo, useRef, useState } from "react";

export type Shape = { nodes: string[]; edges: { from: string; to: string; conditional: boolean }[] };

const WHAT: Record<string, string> = {
  load_context: "Opens this patient's chart, for this practice only.",
  sanitize: "Strips hidden text out of outside documents before any AI reads them.",
  rules_scan: "Plain code finds overdue tests and conditions the labs support. No AI.",
  retrieve_evidence: "Searches the chart and the guideline library for matching notes.",
  investigation: "The agent reads what was found and searches further if it needs to.",
  check_evidence: "Code asks: is the evidence enough, missing, or in conflict?",
  record_abstentions: "Notes the conditions it will not suggest, and why.",
  draft_review: "The AI drafts the suggestions and orders.",
  validate_review: "Code checks the draft: real evidence, correct codes.",
  route_authority: "Rules decide who has to sign off.",
  register_review: "Stores the checked draft with the chart server. The server writes only this.",
  prepare_packet: "Builds what the person will see. Skips ahead if nobody else needs to sign.",
  human_gate: "Pauses. Nothing continues until a person answers.",
  apply_edit: "Applies an edit, or the items the doctor kept, then sends it back through the checker.",
  reject_review: "Stops. Nothing is written.",
  commit_review: "Writes to the chart. The server checks every signature first.",
  __start__: "The review begins.",
  __end__: "The review is finished.",
};

const W = 460, NW = 120, NH = 26, GAP_Y = 46, TOP = 16;
type Pos = { x: number; y: number };

/** Layers by longest path from the start, ignoring edges that loop back. */
function layout(shape: Shape) {
  const out = new Map<string, string[]>();
  for (const e of shape.edges) out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
  const back = new Set<string>(), state = new Map<string, 1 | 2>();
  const dfs = (n: string) => {
    state.set(n, 1);
    for (const m of out.get(n) ?? []) {
      if (state.get(m) === 1) back.add(`${n}>${m}`);
      else if (!state.has(m)) dfs(m);
    }
    state.set(n, 2);
  };
  dfs("__start__");
  const layer = new Map<string, number>([["__start__", 0]]);
  for (let changed = true; changed; ) {
    changed = false;
    for (const e of shape.edges) {
      if (back.has(`${e.from}>${e.to}`) || !layer.has(e.from)) continue;
      if ((layer.get(e.to) ?? -1) < layer.get(e.from)! + 1) { layer.set(e.to, layer.get(e.from)! + 1); changed = true; }
    }
  }
  const rows: string[][] = [];
  for (const n of shape.nodes) (rows[layer.get(n) ?? 0] ??= []).push(n);
  const pos = new Map<string, Pos>();
  // One or two nodes sit evenly in the row. Three or more spread edge to edge so they never touch.
  const xs = (count: number, i: number) => count < 3 ? (W / (count + 1)) * (i + 1) : NW / 2 + 6 + (i * (W - NW - 12)) / (count - 1);
  rows.forEach((row, r) => row.forEach((n, i) => pos.set(n, { x: xs(row.length, i), y: TOP + r * GAP_Y })));
  return { pos, back, height: TOP * 2 + (rows.length - 1) * GAP_Y + NH };
}

function edgePath(a: Pos, b: Pos, isBack: boolean, self: boolean) {
  if (self) return `M ${a.x + NW / 2} ${a.y - 4} C ${a.x + NW / 2 + 34} ${a.y - 18}, ${a.x + NW / 2 + 34} ${a.y + 18}, ${a.x + NW / 2} ${a.y + 4}`;
  if (isBack) { // out to the side margin, up, and back in
    const side = a.x >= W / 2 ? W - 8 : 8;
    return `M ${a.x + (side > W / 2 ? NW / 2 : -NW / 2)} ${a.y} C ${side} ${a.y}, ${side} ${b.y}, ${b.x + (side > W / 2 ? NW / 2 : -NW / 2)} ${b.y}`;
  }
  const y1 = a.y + NH / 2, y2 = b.y - NH / 2, m = (y1 + y2) / 2;
  return `M ${a.x} ${y1} C ${a.x} ${m}, ${b.x} ${m}, ${b.x} ${y2}`;
}

/** steps: the nodes each click ran, oldest first. `paused`: the last step ended waiting for a person. */
export function Graph({ shape, steps, paused, dead }: { shape: Shape; steps: string[][]; paused: boolean; dead?: string }) {
  const { pos, back, height } = useMemo(() => layout(shape), [shape]);
  const edgeSet = useMemo(() => new Set(shape.edges.map((e) => `${e.from}>${e.to}`)), [shape]);

  // The path so far: each step's nodes with repeats collapsed (a fan-out lists a node twice), the start first.
  const path = useMemo(() => {
    const clean = (nodes: string[]) => nodes.filter((n, i) => n !== "__interrupt__" && n !== nodes[i - 1]);
    return ["__start__", ...steps.flatMap(clean)];
  }, [steps]);

  // Reveal new nodes one at a time. Going backwards (start over, undo) shows the earlier state at once.
  const [shown, setShown] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    if (path.length < prev.current) { prev.current = path.length; setShown(path.length); return; }
    prev.current = path.length;
    if (shown >= path.length) return;
    const t = setTimeout(() => setShown((s) => s + 1), shown === 0 ? 300 : 170);
    return () => clearTimeout(t);
  }, [path.length, shown]);

  const upto = path.slice(0, shown);
  const visited = new Set(upto);
  const lit = new Set<string>();
  upto.forEach((n, i) => { if (i && edgeSet.has(`${upto[i - 1]}>${n}`)) lit.add(`${upto[i - 1]}>${n}`); });
  const last = upto.at(-1);
  const idle = shown >= path.length;
  const waitingAt = paused && idle ? "human_gate" : null;
  const focus = waitingAt ?? last;
  const died = dead && idle ? dead : null;
  const caption = died ? `${died}. The process died here, before it could record that it finished.` : focus ? `${focus === "human_gate" && waitingAt ? "Paused at human_gate. " : `${focus}. `}${WHAT[focus] ?? ""}` : "";

  return (
    <aside className="graph" aria-label="The graph behind this screen">
      <h2>The graph behind it</h2>
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label="Nodes of the review graph, lit as the run reaches them">
        <defs><marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L8 4 L0 8 z" /></marker></defs>
        {shape.edges.map((e) => {
          const a = pos.get(e.from)!, b = pos.get(e.to)!, key = `${e.from}>${e.to}`;
          return <path key={key} d={edgePath(a, b, back.has(key), e.from === e.to)} className={`edge${lit.has(key) ? " lit" : ""}${e.conditional ? " cond" : ""}`} markerEnd="url(#arrow)" />;
        })}
        {shape.nodes.map((n) => {
          const p = pos.get(n)!, special = n.startsWith("__");
          const cls = ["node", special ? "special" : "", visited.has(n) ? "seen" : "", n === focus ? "now" : "", n === waitingAt ? "wait" : "", n === died ? "dead" : ""].join(" ");
          return (
            <g key={n} className={cls} transform={`translate(${p.x - NW / 2} ${p.y - NH / 2})`}>
              <title>{WHAT[n]}</title>
              <rect width={NW} height={NH} rx={special ? 13 : 6} />
              <text x={NW / 2} y={NH / 2 + 3.5} textAnchor="middle">{special ? n.replace(/_/g, "") : n}</text>
            </g>
          );
        })}
      </svg>
      <p className="caption" aria-live="polite">{caption}</p>
    </aside>
  );
}
