// Run one Larkmoor case.
//   npm run lark -- case-01-clean-auto
//   npm run lark -- case-03-hitl-escalation            (pauses at the human gate)
//   npm run lark -- case-03-hitl-escalation approve    (resumes the paused run with your decision)
//   RESET=1 npm run lark -- case-03-hitl-escalation     (forget the saved run and start over)
import { Command } from "@langchain/langgraph";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import { buildGraph } from "./graph.js";
import { startInput } from "./lib/resolve.js";
import { mcp } from "./lib/mcp.js";

const caseId = process.argv[2] ?? "case-01-clean-auto";
const decision = process.argv[3]; // approve | counter_offer | reject

const checkpointer = SqliteSaver.fromConnString("checkpoints-larkmoor.sqlite");
const graph = buildGraph(checkpointer);
const config = { configurable: { thread_id: caseId } };

mkdirSync("diagrams", { recursive: true });
writeFileSync("diagrams/larkmoor-graph.md", "# Larkmoor graph\n\n```mermaid\n" + (await graph.getGraphAsync()).drawMermaid() + "```\n");

let snap = await graph.getState(config);       // the first read also creates the checkpoint tables
if (process.env.RESET) {
  await checkpointer.deleteThread(caseId);
  snap = await graph.getState(config);
}

const pausedForHuman = snap.tasks.some((t) => t.interrupts.length);
if (snap.next.length && !pausedForHuman) {
  console.log(`${caseId} stopped mid-run at ${snap.next.join(", ")} (a crash?). Resuming from the last checkpoint.\n`);
  await graph.invoke(null, config);            // null = "carry on from where you stopped"
} else if (snap.next.length && decision) {
  console.log(`Resuming ${caseId} with decision: ${decision}\n`);
  await graph.invoke(new Command({ resume: { decision } }), config);
} else if (snap.next.length) {
  console.log(`${caseId} is paused at ${snap.next.join(", ")}. Add a decision: approve | counter_offer | reject\n`);
} else if (snap.values.status) {
  console.log(`${caseId} already finished (${snap.values.status}). Use RESET=1 to run it again.\n`);
} else {
  await graph.invoke(startInput(caseId), config);
}

snap = await graph.getState(config);
for (const line of snap.values.log ?? []) console.log("  " + line);
const waiting = snap.tasks.flatMap((t) => t.interrupts);
if (waiting.length) {
  console.log("\nPAUSED for a human. Decision packet:\n" + JSON.stringify(waiting[0].value, null, 2));
  console.log(`\nDecide with: npm run lark -- ${caseId} approve   (or counter_offer, reject)`);
} else {
  console.log(`\nfinal status: ${snap.values.status}`);
}
await mcp.close(); // stop the rights-mcp server we started
