// "Your job as the developer": one entry per node, because a node's code is the same in every case.
// The words are written by hand in src/<company>/dev.ts. Field types, append or replace, the function
// signature, the graph wiring and the files to paste are read from the lesson's own code.
import type { Company, Step } from "./company";

export type Dev = {
  /** The task in one line. */
  job: string;
  /** What you do, in order. */
  do: string[];
  /** Where the data comes from. */
  read: string[];
  /** State fields the node reads, space separated. */
  in: string;
  /** State fields the node returns, and how to fill each. `log` is added for you. */
  out: Record<string, string>;
  /** How the graph chooses what runs next, when it has a choice. */
  next?: string;
  rules: string[];
  test: string;
  /** Set when the task is a script you write, not the node itself (rewinding a run, say). */
  script?: string;
};

export type DevNotes = { about: string; nodes: Record<string, Dev> };

const stateFile = (c: Company) => c.files[Object.keys(c.files).find((p) => p.endsWith("/state.ts"))!];

/** One field of the state: its line in state.ts, and whether a returned value is added to what's there. */
export function field(c: Company, name: string) {
  const m = stateFile(c).match(new RegExp(`^  ${name}: ([^\\n]*)`, "m"));
  if (!m) throw new Error(`${c.id}: the developer notes name a state field "${name}" that state.ts doesn't have`);
  const decl = m[1].replace(/\s*\/\/.*$/, "").replace(/,$/, "");
  const unique = decl.startsWith("uniqueChunks");
  const append = unique || decl.startsWith("appendList");
  const type = unique ? "Chunk[]" : append ? `${decl.match(/appendList<(.*)>\(\)/)![1]}[]` : decl.replace(/^Annotation<([\s\S]*)>$/, "$1");
  return { name, type, mode: unique ? "add to the list; a repeat is kept once" : append ? "add to the list: return only the new items" : "replace the old value" };
}

/** The type declarations in state.ts that these fields use. */
function typesFor(c: Company, types: string[]) {
  const src = stateFile(c);
  const all = new Map<string, string>();
  for (const m of src.matchAll(/^export type (\w+) =[^\n]*(?:\n(?![\n/]|export|const)[^\n]*)*/gm)) if (m[1] !== "S") all.set(m[1], m[0]);
  const used = new Set<string>();
  const look = (text: string) => {
    for (const [name, decl] of all) if (!used.has(name) && new RegExp(`\\b${name}\\b`).test(text)) { used.add(name); look(decl); }
  };
  types.forEach(look);
  return [...used].map((n) => all.get(n)!);
}

export function wiring(c: Company, node: string) {
  const from = [...new Set(c.graph.edges.filter((e) => e.to === node).map((e) => e.from))];
  const to = [...new Set(c.graph.edges.filter((e) => e.from === node).map((e) => e.to))];
  const router = c.graph.edges.find((e) => e.from === node && e.router)?.router;
  return { from, to, router };
}

/** The first line of the node's function, as the lesson writes it. */
function signature(c: Company, node: string) {
  const s = c.scripts[node];
  if (!s) return "";
  const line = c.files[s.file]?.split("\n").find((l) => new RegExp(`^export (async )?function ${s.fn}\\(`).test(l));
  if (!line) return `${s.fn}(state: S) => Partial<S>   (made by a helper in this file)`;
  return line.replace(/\s*\{.*$/, "");
}

export function promptFor(c: Company, about: string, node: string, d: Dev) {
  const list = (items: string[]) => items.map((x) => `- ${x}`).join("\n");
  const inputs = d.in.split(" ").filter(Boolean).map((n) => field(c, n));
  const outputs = Object.keys(d.out).map((n) => ({ ...field(c, n), how: d.out[n] }));
  const { from, to, router } = wiring(c, node);
  const s = c.scripts[node];
  const paste = filesFor(c, node, d);
  const send = paste.length ? `\nThese files are included under this message: ${paste.join(", ")}` : "";
  const stack = `I'm building an agent in TypeScript with LangGraph.js. ${about}`;
  if (d.script || node === "__start__" || node === "__end__") {
    return [stack, "", d.script ? `Write ${d.script}. This is a script that drives the graph, not a new node.` : "", `Task: ${d.job}`, "", "Steps:", list(d.do), "", "Use:", list(d.read), "",
      "Rules:", list(d.rules), "", `Finally, write a test (vitest) that checks: ${d.test}`, send].join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  const types = typesFor(c, [...inputs, ...outputs].map((f) => f.type));
  return [
    stack, "",
    `Write one graph node named "${node}"${s ? ` in ${s.file}` : ""}.`,
    signature(c, node) && `Signature: ${signature(c, node)}`,
    "", `Task: ${d.job}`, "", "Steps:", list(d.do), "",
    "Data you may use (don't invent other sources):", list(d.read), "",
    "State it reads:", list(inputs.map((f) => `${f.name}: ${f.type}`)), "",
    "Return only the fields it changes. LangGraph merges them into the state; never edit `state` in place.",
    list(outputs.map((f) => `${f.name}: ${f.type} (${f.mode}). ${f.how}`)),
    "- log: string[] (add to the list: return only the new items). One line saying what this node did.", "",
    types.length ? `Types from state.ts:\n\n${types.join("\n\n")}\n` : "",
    `Graph wiring: it runs after ${from.join(" or ") || "START"}. Next: ${to.join(" or ") || "the node picks with a Command"}.` +
      (d.next ? ` ${d.next}${router ? ` Write this as the edge function ${router}(state), which only reads state and returns a node name.` : ""}` : ""),
    "", "Rules:", list(d.rules), "",
    `Also write a test (vitest) that checks: ${d.test}`,
    send,
  ].join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** The task at one step: the node's entry, with what this step changes about it. */
export const devFor = (notes: DevNotes, step: Step): Dev => ({ ...notes.nodes[step.node], ...step.dev });

/** The lesson files to send with a prompt: what the node imports, plus any file the notes point at. */
export function filesFor(c: Company, node: string, d: Dev) {
  const s = d.script ? undefined : c.scripts[node];
  const named = Object.keys(c.files).filter((p) => p !== s?.file && p !== d.script && d.read.join(" ").includes(p.replace(/^src\/\w+\//, "")));
  const state = Object.keys(c.files).find((p) => p.endsWith("/state.ts"))!;
  return [...new Set([...(s?.uses.map((u) => u.path) ?? []), ...named, ...(s ? [state] : [])])].filter((p) => c.files[p]);
}

/** The prompt with those files under it, which is what Copy puts on the clipboard. */
export const withFiles = (c: Company, prompt: string, files: string[]) =>
  [prompt, ...files.map((p) => `===== ${p} =====\n${c.files[p]}`)].join("\n\n");

/** Fail loudly if a walk has a node with no notes, or a note names a field that isn't there. */
export function checkDev(c: Company, notes: DevNotes) {
  for (const node of new Set(c.path.map((p) => p.node))) {
    if (!notes.nodes[node]) throw new Error(`${c.id}: no developer notes for node "${node}"`);
  }
  for (const step of c.path) {
    const d = devFor(notes, step);
    [...d.in.split(" ").filter(Boolean), ...Object.keys(d.out)].forEach((n) => field(c, n));
  }
  return c;
}
