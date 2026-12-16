// Step 21: the same patient, visit after visit. Each run of this script is one visit.
//   npm run wren:visit -- "waiting for a cardiology opinion"   (reject, with a reason)
//   npm run wren:visit                                (just look at the packet)
import { Command, MemorySaver } from "@langchain/langgraph";
import { buildGraph } from "./graph.js";
import { startInput } from "./lib/resolve.js";
import { loadCase } from "./lib/data.js";
import { closeAll } from "./lib/mcp.js";
import { FileStore } from "./lib/store.js";

process.env.WREN_DB ??= "work/wrenfield-visits.sqlite";

const caseId = "case-03-hitl-escalation";
const reason = process.argv[2];

const store = await FileStore.open("work/wrenfield-memory.json");
const graph = buildGraph(new MemorySaver(), store); // a fresh checkpointer: no thread survives, only the store does
const config = { configurable: { thread_id: "visit" } };

await graph.invoke(startInput(caseId), config);
const waiting = (await graph.getState(config)).tasks.flatMap((t) => t.interrupts);
const packet = waiting[0].value as { suggestions: { code: string }[]; previouslyRejected?: string[] };
console.log(`suggested now:      ${packet.suggestions.map((s) => s.code).join(", ")}`);
console.log(`previouslyRejected: ${packet.previouslyRejected?.join(" | ") ?? "nothing"}`);

if (reason) {
  const by = startInput(caseId).session.clinicianId;
  const done = await graph.invoke(new Command({ resume: { decision: "reject", by, reason } }), config);
  console.log(`final status:       ${done.status}`);
}
await closeAll();
