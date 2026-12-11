// What a company has to supply to get the videos and the step page.
export type Step = {
  node: string;
  /** Key into the company's evidence: the real record behind this step. */
  proof: string;
  frames: number;
  say: string;
  /** The same step in everyday terms, for the "In real life" strip. */
  who: string;
  what: string;
  why: string;
  /** What the node hands to the next one, in everyday words. */
  out?: string;
  /** A road not taken: these nodes light up in red. */
  alt?: string[];
  /** Starts a second run at this node, so no arrow leads into it. */
  jump?: boolean;
};

/** What one node changed in the shared state, recorded by running the real lesson graph (`npm run capture`). */
export type StepState = {
  node: string; run?: string; waiting?: boolean; failed?: string; ended?: boolean;
  /** What a person is shown while the graph waits for them. */
  packet?: unknown;
  /** The tool calls this node made, recorded from the real run. */
  calls?: { server: string; tool: string; args?: unknown; result?: unknown; error?: string }[];
  changed?: Record<string, { before?: unknown; after?: unknown; added?: unknown }>;
  /** The whole shared state after this node. */
  whole?: Record<string, unknown>;
} | null;

/** The saved file keeps each distinct whole state once, and each step points to its state by number. */
export const resolveState = (saved: { steps: unknown[]; states: unknown[] }): StepState[] =>
  saved.steps.map((s: any) => (s && s.whole !== undefined ? { ...s, whole: saved.states[s.whole] } : s));

export type Company = {
  id: string;
  title: string;
  brand: string;
  path: Step[];
  graph: { code: string; mermaid: string; edges: { from: string; to: string; router?: string }[]; routers: Record<string, string> };
  scripts: Record<string, { file: string; note: string; fn: string; uses: { path: string; names: string[] }[] }>;
  /** Every file the lesson writes, by path. */
  files: Record<string, string>;
  evidence: Record<string, { file: string; text: string; also?: string }>;
  who: Record<string, { label: string; color: string }>;
  /** One entry per step of `path`, in the same order. */
  state: StepState[];
};

export const edgeBetween = (c: Company, from: string, to: string) => c.graph.edges.find((e) => e.from === from && e.to === to);

/** The arrows a step has just travelled. */
export const hopsFor = (c: Company, index: number): string[][] => {
  const step = c.path[index];
  if (step.alt) return step.alt.slice(1).map((to, i) => [step.alt![i], to]);
  return index && !step.jump ? [[c.path[index - 1].node, step.node]] : [];
};

/** Nodes already passed. A second run starts over from where it picks up. */
export const visitedFor = (c: Company, index: number) => {
  let from = index;
  while (from > 0 && !c.path[from].jump) from--;
  const before = from ? c.path.findIndex((s) => s.node === c.path[from].node) : 0;
  return new Set([...c.path.slice(0, before), ...c.path.slice(from, index)].map((s) => s.node));
};

/** Fail loudly if a hand-written path takes an arrow the code doesn't have. */
export const checked = (c: Company) => {
  if (c.state.length !== c.path.length) throw new Error(`${c.id}: state.generated.json has ${c.state.length} steps, the path has ${c.path.length}. Run npm run capture`);
  c.path.forEach((step, i) => {
    const seen = c.state[i];
    if (seen && seen.node !== step.node) throw new Error(`${c.id}: step ${i + 1} is ${step.node}, but the captured run has ${seen.node}. Run npm run capture`);
    if (!c.evidence[step.proof]) throw new Error(`${c.id}: no evidence "${step.proof}"`);
    for (const [a, b] of hopsFor(c, i)) if (!edgeBetween(c, a, b)) throw new Error(`${c.id}: no edge ${a} -> ${b}`);
  });
  return c;
};
