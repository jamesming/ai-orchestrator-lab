// One run of a company's real LangGraph graph, for the search panel. server.ts starts this as its own process, with a
// sandbox folder as the working directory: the graphs and their MCP servers write to relative paths like
// work/larkmoor-work.sqlite, so everything they write lands in the sandbox and your lesson databases are never touched.
// Prints one JSON object per line: {node, lines} for each node that finishes, then {outcome}.
import { MemorySaver } from "@langchain/langgraph";

const [company, caseId] = process.argv.slice(2);
const load = (path: string) => import(new URL(`../${company}/${path}`, import.meta.url).href);
const say = (value: unknown) => process.stdout.write(JSON.stringify(value) + "\n");

let close = async () => {};
try {
  const [{ buildGraph }, { startInput }, mcp] = await Promise.all([load("graph.ts"), load("lib/resolve.ts"), load("lib/mcp.ts")]);
  close = mcp.closeAll ?? (() => mcp.mcp.close());
  const graph = buildGraph(new MemorySaver());
  const config = { configurable: { thread_id: caseId } };
  for await (const chunk of await graph.stream(startInput(caseId), { ...config, streamMode: "updates" })) {
    for (const [node, update] of Object.entries(chunk as Record<string, any>)) {
      if (node !== "__interrupt__") say({ node, lines: update?.log ?? [] });
    }
  }
  const snap = await graph.getState(config);
  const waiting = snap.tasks.some((t: any) => t.interrupts.length);
  say({ outcome: { status: snap.values.status ?? "", waitingAt: waiting ? snap.next[0] : undefined } });
} catch (e: any) {
  say({ outcome: { status: "FAILED", error: String(e?.message ?? e) } });
} finally {
  await close().catch(() => {});
}
