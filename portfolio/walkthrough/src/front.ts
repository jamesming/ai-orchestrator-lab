// Steps before the graph: what wakes it. The graph never starts itself; an event happens, something receives it,
// decides whether it counts, and hands the graph one run to do. These steps sit in front of START, and a chain of boxes
// leads into START in the diagram. Each one has a real script, and the page quotes a real run of it.
import type { Company, Step } from "./company";
import type { Dev } from "./dev";

export type Front = {
  /** In order. Each node must be a name no graph node uses, such as "__trigger__". */
  steps: Step[];
  /** The label each node gets in the diagram. */
  labels: Record<string, string>;
  /** The developer's task for each node. */
  dev: Record<string, Dev>;
  /** Written by sync-front.mjs: the files and scripts these steps show, and a quote from a real run of each case. */
  generated?: { files: Company["files"]; scripts: Company["scripts"]; evidence: Record<string, Company["evidence"]> };
};

/** The quotes for one case's front steps (3 is the main walk). */
export const frontEvidence = (f: Front, n: number): Company["evidence"] => f.generated?.evidence[String(n)] ?? {};

/** Turns the diagram's text into a chain: the front boxes, then START. */
const prependChain = (mermaid: string, nodes: string[], labels: Record<string, string>) => {
  const lines = mermaid.split("\n");
  const boxes = nodes.map((n) => `  ${n}["${labels[n]}"]`);
  const arrows = [...nodes, "__start__"].slice(0, -1).map((n, i) => `  ${n} --> ${[...nodes, "__start__"][i + 1]}`);
  return [lines[0], ...boxes, ...lines.slice(1), ...arrows, `  classDef outside stroke-dasharray: 4 3;`, `  class ${nodes.join(",")} outside;`].join("\n");
};

/** The company with its front steps added. `state` gets one empty entry for each, because no graph node has run yet. */
export const withFront = (c: Company, f: Front, path: Step[] = c.path, state: Company["state"] = c.state): Company => {
  const nodes = f.steps.map((s) => s.node);
  const chain = [...nodes, "__start__"];
  return {
    ...c,
    path: [...f.steps, ...path],
    state: [...f.steps.map(() => null), ...state],
    scripts: { ...f.generated?.scripts, ...c.scripts },
    files: { ...c.files, ...f.generated?.files },
    evidence: { ...frontEvidence(f, 3), ...c.evidence },
    dev: c.dev && { ...c.dev, nodes: { ...f.dev, ...c.dev.nodes } },
    graph: {
      ...c.graph,
      mermaid: prependChain(c.graph.mermaid, nodes, f.labels),
      edges: [...chain.slice(0, -1).map((from, i) => ({ from, to: chain[i + 1] })), ...c.graph.edges],
    },
  };
};

/** For another case on a company that already has its front added: the front steps in front of that case's own route. */
export const frontIn = (f: Front, path: Step[], state: Company["state"]) => ({
  path: [...f.steps, ...path],
  state: [...f.steps.map(() => null), ...state],
});
