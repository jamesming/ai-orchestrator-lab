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

/** The Mermaid diagram, scaled to fill whatever box it's in. */
export const Diagram = ({ company: c, index, onDrawn }: { company: Company; index: number; onDrawn?: () => void }) => {
  const [svg, setSvg] = useState("");
  const box = useRef<HTMLDivElement>(null);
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
    el.setAttribute("preserveAspectRatio", "xMidYMin meet");
    el.style.maxWidth = "none";
    el.style.display = "block";

    const step = c.path[index];
    const visited = visitedFor(c, index);
    el.querySelectorAll<SVGGElement>("g.node").forEach((g) => {
      const name = g.id.match(/flowchart-(.+)-\d+$/)?.[1];
      if (!name) return;
      const on = step.alt ? step.alt.includes(name) : name === step.node;
      const colour = on ? (step.alt ? C.red : C.amber) : visited.has(name) ? C.green : C.line;
      g.dataset.on = String(on);
      g.querySelectorAll<SVGElement>("rect, path").forEach((shape) => {
        shape.style.setProperty("fill", on ? colour : C.card, "important");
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
  }, [c, svg, index, onDrawn]);

  return <div ref={box} style={{ width: "100%", height: "100%" }} />;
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
