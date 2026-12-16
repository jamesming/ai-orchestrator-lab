// Step 16: run a case up to the human gate, then have the assistant write the note.
//   npm run lark:brief
//   MOCK=0 AGENT=deep npm run lark:brief
import { MemorySaver } from "@langchain/langgraph";
import { buildGraph } from "./graph.js";
import { startInput } from "./lib/resolve.js";
import { brief } from "./lib/briefing.js";
import { mcp } from "./lib/mcp.js";

const caseId = process.argv[2] ?? "case-03-hitl-escalation";
const graph = buildGraph(new MemorySaver());
const config = { configurable: { thread_id: caseId } };
await graph.invoke(startInput(caseId), config);
const snap = await graph.getState(config);
const packet = snap.tasks.flatMap((t) => t.interrupts)[0]?.value;

if (!packet) {
  console.log(`${caseId} didn't pause for a person, so there is nothing to brief.`);
} else {
  const result = await brief(snap.values as typeof snap.values & Parameters<typeof brief>[0], packet);
  for (const c of result.calls) console.log(`  tool: ${c}`);
  console.log(`model calls: ${result.modelCalls}, input tokens: ${result.inputTokens || "(mock: none)"}`);
  console.log(`\nNOTE\n${result.note}`);
}
await mcp.close();
