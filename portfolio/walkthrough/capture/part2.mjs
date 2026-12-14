// Applies Wrenfield's "Part 2" (lesson Steps 18–22) to the files of the core build, following the lesson's own instructions.
// Part 2 gives some files whole and others as "replace this line" fragments, so the last-full-version rule can't rebuild it.
// Every replacement fails loudly if the lesson or the core files no longer match.

export function applyPart2(core, lesson) {
  const part = lesson.split("\n## Part 2:")[1]?.split("\n## Part 3:")[0].split("\n## You're done")[0];
  if (!part) throw new Error("part 2: the lesson has no Part 2");
  const blocks = [...part.matchAll(/^```ts\n([\s\S]*?)^```/gm)].map((m) => ({ lead: part.slice(0, m.index).trimEnd().split("\n").at(-1), code: m[1].trimEnd() }));
  const found = (test, what) => {
    const hit = blocks.find(test);
    if (!hit) throw new Error(`part 2: no block for ${what}`);
    return hit.code;
  };
  const after = (words) => found((b) => b.lead.includes(words), words);
  const starts = (words) => found((b) => b.code.startsWith(words), words);

  const files = { ...core };
  const at = (name) => `src/wrenfield/${name}`;
  const put = (name, code) => (files[at(name)] = code);
  /** Replaces from `from` up to (not including) `to`. With no `to`, replaces just `from`. */
  const swap = (name, from, to, code) => {
    const text = files[at(name)];
    const i = text?.indexOf(from) ?? -1;
    const j = i < 0 ? -1 : to === null ? i + from.length : to === "" ? text.length : text.indexOf(to, i);
    if (j < 0) throw new Error(`part 2: ${name} has no "${from}"`);
    files[at(name)] = text.slice(0, i) + code + text.slice(j);
  };

  // Step 18
  put("nodes/retrieve.ts", after("replace `src/wrenfield/nodes/retrieve.ts`"));
  swap("graph.ts", 'import { retrieveEvidence } from "./nodes/retrieve.js";', null, starts("import { planSearches"));
  swap("graph.ts", '.addEdge("rules_scan", "retrieve_evidence")', null, starts("    .addConditionalEdges(\"rules_scan\"").trim().replace(/\s*\/\/.*$/, ""));
  swap("lib/mcp.ts", "const open = new Map", "// callTool(session", after("down to the end of `connect`") + "\n\n");
  swap("lib/mcp.ts", "for (const { mcp } of open.values()) await mcp.close();", null, after("replace the loop inside `closeAll`").trim());
  // Step 19
  swap("graph.ts", 'import { afterInvestigate, investigate, runToolNode } from "./nodes/investigate.js";', null, 'import { investigation } from "./nodes/investigation.js";');
  swap("graph.ts", '.addNode("investigate", investigate)\n    .addNode("run_tool", runToolNode)', null, '.addNode("investigation", investigation)');
  swap("graph.ts", '    .addEdge("retrieve_evidence", "investigate")', '    .addConditionalEdges("check_evidence"', starts('    .addEdge("retrieve_evidence", "investigation")') + "\n");
  // Step 20
  put("history.ts", after("create `src/wrenfield/history.ts`"));
  // Step 21
  put("lib/store.ts", after("create `src/wrenfield/lib/store.ts`"));
  put("lib/memory.ts", after("Create `src/wrenfield/lib/memory.ts`"));
  swap("state.ts", "  decision: Annotation", "  approvals: Annotation", starts("  decision: Annotation") + "\n");
  swap("nodes/gate.ts", 'import { interrupt } from "@langchain/langgraph";', null, starts("import { interrupt, type"));
  swap("nodes/gate.ts", "export function humanGate", "  const approvals = state.approvals", starts("export async function humanGate") + "\n");
  swap("nodes/gate.ts", "export function rejectReview", "", starts("export async function rejectReview"));
  swap("graph.ts", 'import { END, START, StateGraph, type BaseCheckpointSaver } from "@langchain/langgraph";', null, starts("import { END, START"));
  swap("graph.ts", "export function buildGraph(checkpointer?: BaseCheckpointSaver) {", null, starts("export function buildGraph"));
  swap("graph.ts", ".compile({ checkpointer });", null, starts("    .compile({ checkpointer, store").trim());
  put("visits.ts", after("Create `src/wrenfield/visits.ts`"));
  // Step 22
  put("nodes/investigation.ts", after("replace `src/wrenfield/nodes/investigation.ts`"));
  swap("lib/model.ts", "export async function askTool", '    type: "function" as const,', starts("export async function askTool") + "\n");
  files[at("lib/model.ts")] = files[at("lib/model.ts")].trimEnd() + "\n\n" + after("and add at the bottom");
  put("test/part2.test.ts", after("Create `src/wrenfield/test/part2.test.ts`"));
  return files;
}
