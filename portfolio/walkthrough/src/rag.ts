// "Where RAG fits": notes keyed by node, like dev.ts, so every case and every walk of a company picks them up.
// RAG (Retrieval-Augmented Generation) is a pattern, not a LangGraph feature: it is some nodes and edges around a search.
// These notes say, for each node, which part of the pattern it is, or is not, and whether the lesson really builds it.
import type { Company } from "./company";

/** The pipeline, in order. The first three happen before any question; the rest happen for every question. */
export const STAGES = [
  { id: "chunk", name: "Chunk", phase: "before", hint: "split documents into passages" },
  { id: "embed", name: "Embed", phase: "before", hint: "turn each passage into numbers" },
  { id: "index", name: "Index", phase: "before", hint: "store them so they can be searched" },
  { id: "filter", name: "Filter", phase: "each", hint: "decide who may see what, before ranking" },
  { id: "retrieve", name: "Retrieve", phase: "each", hint: "find the best passages" },
  { id: "assemble", name: "Assemble", phase: "each", hint: "put them in the prompt, within a budget" },
  { id: "generate", name: "Generate", phase: "each", hint: "answer from them, citing each" },
  { id: "check", name: "Check", phase: "each", hint: "prove the citations are real" },
] as const;
export type Stage = (typeof STAGES)[number]["id"];

/**
 * built: the lesson really does this at this node.
 * fit:   the lesson does not retrieve here, but this is where RAG would plug in (a design, not working code).
 * not:   not a RAG step. Code and records decide here, and that is on purpose.
 */
export type RagKind = "built" | "fit" | "not";

export type Rag = {
  kind: RagKind;
  /** Which pipeline stages this node is (or would be). */
  stages?: Stage[];
  /** One line for the closed band. */
  line: string;
  /** What happens here, in RAG terms. */
  what?: string[];
  /** What goes wrong here, or what to check. */
  watch?: string[];
  /** A sentence you could say in an interview. */
  say?: string;
  /** A page you can open to try this step yourself. The href is relative to the company's graph-steps.html. */
  demo?: { label: string; href: string };
};

export type RagNotes = {
  /** The company's RAG story in two or three sentences: what the documents are, and whether the lesson retrieves from them. */
  about: string;
  /** Applies to every node with no entry of its own. */
  rest: Rag;
  nodes: Record<string, Rag>;
};

/** The first and last steps are about the run, not about any one company, so they get their own default. A company can still write its own. */
export const ragFor = (notes: RagNotes, node: string): Rag => {
  const own = notes.nodes[node];
  if (own) return own;
  const retrieves = Object.values(notes.nodes).some((n) => n.kind === "built");
  if (node !== "__end__" && /^__\w+__$/.test(node)) return { kind: "not", line: retrieves ? "Nothing is retrieved yet. The documents were indexed before this run; the search happens later in the graph." : "Nothing is retrieved here, and this graph has no search step. The case comes in as a typed request." };
  if (node === "__end__") return { kind: "not", line: retrieves ? "The run is over. What was retrieved is kept in the saved record (the checkpoint), so a reviewer can see what the agent saw." : "The run is over. This graph retrieved nothing; its record shows the facts it looked up." };
  return notes.rest;
};

/** Fail loudly if a note is for a node the graph doesn't have, or claims "built" with no stage. */
export function checkRag(c: Company, notes: RagNotes) {
  const real = new Set(c.graph.edges.flatMap((e) => [e.from, e.to]));
  for (const [node, r] of Object.entries(notes.nodes)) {
    if (!real.has(node)) throw new Error(`${c.id}: RAG notes for "${node}", which isn't a node of the graph`);
    if (r.kind !== "not" && !r.stages?.length) throw new Error(`${c.id}: RAG note for "${node}" is ${r.kind} but names no stage`);
  }
  return c;
}
