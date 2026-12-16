// The diagram and the code, with no Remotion in them, so both the videos and the step pages use them.
import mermaid from "mermaid";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { edgeBetween, hopsFor, visitedFor, type Company } from "./company";
import { C } from "./theme";

/** The router that chose the arrow into this step, if it was a conditional one. */
export const routerFor = (c: Company, index: number) => {
  const [hop] = hopsFor(c, index);
  const name = hop && edgeBetween(c, hop[0], hop[1])?.router;
  return name ? c.graph.routers[name] : undefined;
};

mermaid.initialize({
  startOnLoad: false,
  theme: "base",
  deterministicIds: true,
  fontFamily: "Helvetica, Arial, sans-serif",
  flowchart: { useMaxWidth: false, nodeSpacing: 44, rankSpacing: 22, padding: 8 },
  themeVariables: { fontSize: "30px", primaryColor: C.card, primaryBorderColor: C.line, primaryTextColor: C.text, lineColor: "#8ea0c4" },
});

/** The eight jobs every company's graph has, under each company's name for them. */
export const COMMON = new Set([
  "load_context", "ingest",
  "sanitize",
  "draft_review", "draft_deal", "draft_invoice", "draft_rating", "draft_analysis", "plan_actions",
  "validate_review", "validate_deal", "validate_invoice", "validate_rating", "validate_analysis", "validate_plan",
  "route_authority", "route_submission", "route_disposition",
  "register_review", "register_deal", "register_invoice", "register_submission_state", "register_excursion_state", "register",
  "human_gate",
  "commit_review", "commit_deal", "commit_invoice", "commit_policy", "commit_disposition", "execute",
]);
export const COMMON_COLOURS = { fill: "#4c1d95", stroke: "#a78bfa" };

/** What a node does, and the nodes that do it, across all six graphs. */
export const KINDS = [
  { name: "load", fill: "#1d4ed8", stroke: "#60a5fa", nodes: "load_context ingest extract enrich" },
  { name: "clean", fill: "#0e7490", stroke: "#22d3ee", nodes: "sanitize" },
  { name: "retrieve", fill: "#4d7c0f", stroke: "#a3e635", nodes: "retrieve_evidence retrieve_rights retrieve_guidelines retrieve_references investigate run_tool chart_agent guideline_agent" },
  { name: "draft", fill: "#be185d", stroke: "#f472b6", nodes: "draft_review draft_deal draft_invoice draft_budget_request draft_rating draft_analysis plan_actions" },
  { name: "validate", fill: "#c2410c", stroke: "#fb923c", nodes: "validate_review validate_deal validate_invoice validate_rating validate_analysis validate_plan verify" },
  { name: "route", fill: "#854d0e", stroke: "#ca8a04", nodes: "route_authority route_submission route_disposition rights_route budget_route liability_route check_evidence supervisor" },
  { name: "wait for a person", fill: "#991b1b", stroke: "#ef4444", nodes: "human_gate await_lab" },
  { name: "act", fill: "#065f46", stroke: "#10b981", nodes: "register register_review register_deal register_invoice register_submission_state register_excursion_state commit_review commit_deal commit_invoice commit_policy commit_disposition execute place_tentative_slot send_counter send_budget_request send_documents notify finalize escalate decline reject_review reject_invoice reject_hold" },
  { name: "prep", fill: "#475569", stroke: "#94a3b8", nodes: "rules_scan record_abstentions record_carveouts prepare_packet build_decision_packet build_packet prepare_claim apply_edit apply_human_edit" },
];
const KIND_OF = new Map(KINDS.flatMap((k) => k.nodes.split(" ").map((n) => [n, k] as const)));
export type ColourBy = "common" | "kind";
/** A click on the key: go to the nth node of this kind, counting from the top. */
export type Seek = { kind: string; n: number };
const nameOf = (g: Element) => g.id.match(/flowchart-(.+)-\d+$/)?.[1] ?? "";

/** Screen pixels per diagram unit when zoomed: the 30px labels come out at about 18px. */
const ZOOMED = 0.6;

/** Shows the whole graph, or a window with the lit node dead centre, gliding there from wherever it was. */
const frame = (el: SVGSVGElement, zoom: boolean, targets?: Element[]) => {
  const full = el.dataset.full!.split(" ").map(Number);
  const lit = (targets ?? [...el.querySelectorAll('g.node[data-on="true"]')]).map((g) => g.getBoundingClientRect());
  const screen = el.getScreenCTM();
  let to = full;
  if (zoom && lit.length && screen) {
    const at = (x: number, y: number) => new DOMPoint(x, y).matrixTransform(screen.inverse());
    const a = at(Math.min(...lit.map((r) => r.left)), Math.min(...lit.map((r) => r.top)));
    const b = at(Math.max(...lit.map((r) => r.right)), Math.max(...lit.map((r) => r.bottom)));
    // Two lit nodes can be far apart, so the window grows to hold both.
    const width = Math.max(el.clientWidth / ZOOMED, (b.x - a.x) * 1.1);
    const height = Math.max(el.clientHeight / ZOOMED, (b.y - a.y) * 1.1);
    to = [(a.x + b.x - width) / 2, (a.y + b.y - height) / 2, width, height];
  }
  el.setAttribute("preserveAspectRatio", zoom ? "xMidYMid meet" : "xMidYMin meet");
  const from = el.getAttribute("viewBox")!.split(" ").map(Number);
  const start = performance.now();
  let next = 0;
  const glide = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - start) / 350));
    const eased = 1 - (1 - t) ** 3;
    el.setAttribute("viewBox", to.map((v, i) => from[i] + (v - from[i]) * eased).join(" "));
    if (t < 1) next = requestAnimationFrame(glide);
  };
  next = requestAnimationFrame(glide);
  return () => cancelAnimationFrame(next);
};

/** The Mermaid diagram, scaled to fill whatever box it's in, or zoomed to the current node. */
export const Diagram = ({ company: c, index, onDrawn, zoom, colourBy = "common", seek, onFound, onRecentre }: { company: Company; index: number; onDrawn?: () => void; zoom?: boolean; colourBy?: ColourBy; seek?: Seek | null; onFound?: (at: number, of: number) => void; onRecentre?: () => void }) => {
  const [svg, setSvg] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState(false); // the reader has scrolled away from the current node
  const [again, setAgain] = useState(0);
  const stop = useRef(() => {}); // cancels whichever glide is running
  useEffect(() => {
    mermaid.render(`${c.id}-graph`, c.graph.mermaid).then((r) => setSvg(r.svg));
  }, [c]);

  useLayoutEffect(() => {
    const root = box.current;
    if (!svg || !root) return;
    if (!root.querySelector("svg")) root.innerHTML = svg;
    const el = root.querySelector("svg")!;
    el.setAttribute("width", "100%");
    el.setAttribute("height", "100%");
    el.dataset.full ??= el.getAttribute("viewBox")!;
    el.style.maxWidth = "none";
    el.style.display = "block";

    const step = c.path[index];
    const visited = visitedFor(c, index);
    el.querySelectorAll<SVGGElement>("g.node").forEach((g) => {
      const name = g.id.match(/flowchart-(.+)-\d+$/)?.[1];
      if (!name) return;
      const on = step.alt ? step.alt.includes(name) : name === step.node;
      // The videos never pass `zoom`; only the step pages mark the common nodes.
      const paint = zoom === undefined ? undefined : colourBy === "kind" ? KIND_OF.get(name) : COMMON.has(name) ? COMMON_COLOURS : undefined;
      const colour = on ? (step.alt ? C.red : C.amber) : visited.has(name) ? C.green : paint ? paint.stroke : C.line;
      g.dataset.on = String(on);
      g.querySelectorAll<SVGElement>("rect, path").forEach((shape) => {
        shape.style.setProperty("fill", on ? colour : paint ? paint.fill : C.card, "important");
        shape.style.setProperty("stroke", colour, "important");
        shape.style.setProperty("stroke-width", "3px", "important");
      });
      g.querySelectorAll<HTMLElement>(".nodeLabel, .nodeLabel *").forEach((t) => t.style.setProperty("color", on ? C.bg : C.text, "important"));
    });

    const live = hopsFor(c, index);
    for (const e of c.graph.edges) {
      const path = el.querySelector<SVGPathElement>(`[data-id="L_${e.from}_${e.to}_0"]`);
      if (!path) throw new Error(`Diagram edge not found: ${e.from} -> ${e.to}`);
      const on = live.some(([a, b]) => a === e.from && b === e.to);
      path.style.setProperty("stroke", on ? (step.alt ? C.red : C.amber) : "#8ea0c4", "important");
      path.style.setProperty("stroke-width", on ? (e.from === e.to ? "7px" : "5px") : "1.5px", "important");
    }
    onDrawn?.();
  }, [c, svg, index, onDrawn, zoom, colourBy]);

  // The videos never pass `zoom`, so their frames are left alone.
  useLayoutEffect(() => {
    const root = box.current;
    const el = root?.querySelector("svg");
    if (zoom === undefined || !root || !el) return;
    stop.current = frame(el, zoom);
    setMoved(false);
    const pan = (e: WheelEvent) => {
      if (!zoom || e.ctrlKey) return;
      e.preventDefault();
      stop.current();
      const full = el.dataset.full!.split(" ").map(Number);
      const [x, y, w, h] = el.getAttribute("viewBox")!.split(" ").map(Number);
      // Diagram units per screen pixel. A mouse wheel can report lines instead of pixels.
      const k = Math.max(w / el.clientWidth, h / el.clientHeight) * (e.deltaMode === 1 ? 16 : 1);
      let dx = e.deltaX, dy = e.deltaY;
      if (e.shiftKey && !dx) [dx, dy] = [dy, 0];
      // The middle of the window stays on the diagram, so it can't be scrolled off into nothing.
      const clamp = (v: number, size: number, from: number, length: number) => Math.min(from + length - size / 2, Math.max(from - size / 2, v));
      el.setAttribute("viewBox", [clamp(x + dx * k, w, full[0], full[2]), clamp(y + dy * k, h, full[1], full[3]), w, h].join(" "));
      setMoved(true);
    };
    root.addEventListener("wheel", pan, { passive: false });
    // Expanding or resizing the panel changes where the centre is.
    let size = `${root.clientWidth}x${root.clientHeight}`;
    const watch = new ResizeObserver(() => {
      const now = `${root.clientWidth}x${root.clientHeight}`;
      if (now === size) return;
      size = now;
      stop.current();
      stop.current = frame(el, zoom);
      setMoved(false);
    });
    watch.observe(root);
    return () => { stop.current(); watch.disconnect(); root.removeEventListener("wheel", pan); };
  }, [c, svg, index, zoom, again]);

  // After the effect above, so that when a click also switches zoom on, this glide is the one that wins.
  useLayoutEffect(() => {
    const el = box.current?.querySelector("svg");
    if (!el || !seek || !zoom) return;
    const found = [...el.querySelectorAll("g.node")]
      .filter((g) => KIND_OF.get(nameOf(g))?.name === seek.kind)
      .map((g) => ({ g, r: g.getBoundingClientRect() }))
      .sort((a, b) => Math.round(a.r.top) - Math.round(b.r.top) || a.r.left - b.r.left);
    if (!found.length) return;
    const at = seek.n % found.length;
    const { g } = found[at];
    stop.current();
    stop.current = frame(el, true, [g]);
    g.setAttribute("data-sought", "");
    setMoved(true);
    onFound?.(at + 1, found.length);
    return () => g.removeAttribute("data-sought");
  }, [svg, seek, zoom, onFound]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <div ref={box} style={{ width: "100%", height: "100%" }} />
      {zoom && moved && (
        <button className="recentre" onClick={(e) => { e.currentTarget.blur(); onRecentre?.(); setAgain((n) => n + 1); }}>◎ Back to current step</button>
      )}
    </div>
  );
};

/** A few colours are enough for these snippets, and it has to be synchronous. */
export const paint = (line: string) =>
  line.split(/(\/\/.*$|"[^"]*"|\.\w+(?=\()|\b(?:START|END)\b|\b(?:export|function|return|new|const|import|from|async|await|if)\b)/).map((part, i) => {
    const color = part.startsWith("//") ? C.dim : part.startsWith('"') ? C.green : part.startsWith(".") ? C.blue
      : /^(START|END)$/.test(part) ? C.amber : /^(export|function|return|new|const|import|from|async|await|if)$/.test(part) ? "#c4b5fd" : undefined;
    return <span key={i} style={{ color }}>{part}</span>;
  });

const lineHas = (c: Company, line: string, from: string, to: string) => {
  const q = (n: string) => (n === "__start__" ? "START" : n === "__end__" ? "END" : `"${n}"`);
  if (line.includes(".addEdge(")) return line.includes(`.addEdge(${q(from)}, ${q(to)})`);
  return !!edgeBetween(c, from, to)?.router && line.includes(`.addConditionalEdges("${from}"`);
};

/** The graph script, with the current node's line and the arrow just taken lit up. */
export const CodeLines = ({ company: c, index }: { company: Company; index: number }) => {
  const step = c.path[index];
  const nodes = step.alt ?? [step.node];
  const hops = hopsFor(c, index);
  return (
    <>
      {c.graph.code.split("\n").map((line, i) => {
        const isNode = nodes.some((n) => line.includes(`.addNode("${n}"`));
        const isEdge = hops.some(([a, b]) => lineHas(c, line, a, b));
        const mark = step.alt ? C.red : isNode ? C.amber : C.blue;
        const on = isNode || isEdge;
        return (
          <div key={i} data-on={on} style={{ whiteSpace: "pre-wrap", padding: "0 16px 0 44px", textIndent: -24, borderLeft: `5px solid ${on ? mark : "transparent"}`, background: on ? `${mark}33` : undefined }}>
            {paint(line)}
          </div>
        );
      })}
    </>
  );
};
