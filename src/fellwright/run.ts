// Run one Fellwright case.
//   npm run fq -- case-01-clean-auto
//   npm run fq -- case-03-hitl-escalation                          (pauses at the human gate)
//   npm run fq -- case-03-hitl-escalation approve REQUEST_BUDGET_FIRST
//   npm run fq -- case-03-hitl-escalation edit E12                 (write E12 off, then re-check)
//   npm run fq -- case-03-hitl-escalation reject
//   RESET=1 npm run fq -- case-03-hitl-escalation                   (forget the saved run and start over)
//   FAULT=crash npm run fq -- case-05-transient-failure               (dies after submitting; run again to resume)
import { Command } from "@langchain/langgraph";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import { buildGraph } from "./graph.js";
import { startInput } from "./lib/resolve.js";
import { mcp } from "./lib/mcp.js";

const caseId = process.argv[2] ?? "case-01-clean-auto";
const decision = process.argv[3];  // approve | edit | reject
const arg = process.argv[4];       // approve: an option id. edit: entries to write off, e.g. E12 or E3,E4

const checkpointer = SqliteSaver.fromConnString("checkpoints-fellwright.sqlite");
const graph = buildGraph(checkpointer);
const config = { configurable: { thread_id: caseId } };

mkdirSync("diagrams", { recursive: true });
writeFileSync("diagrams/fellwright-graph.md", "# Fellwright graph\n\n```mermaid\n" + (await graph.getGraphAsync()).drawMermaid() + "```\n");

let snap = await graph.getState(config);       // the first read also creates the checkpoint tables
if (process.env.RESET) {
  await checkpointer.deleteThread(caseId);
  snap = await graph.getState(config);
}

const pausedAtGate = snap.tasks.some((t) => t.interrupts.length > 0);
if (snap.next.length && !pausedAtGate) {
  // Step 14: the last run died mid-way (no interrupt is waiting). Pick up from the last saved step.
  console.log(`Resuming ${caseId} after a crash, at ${snap.next.join(", ")}\n`);
  await graph.invoke(null, config);
} else if (snap.next.length && decision) {
  const options: string[] = snap.tasks.flatMap((t) => t.interrupts)[0].value.options;
  if (decision === "approve" && arg && !options.includes(arg)) {
    console.log(`"${arg}" is not an option here. Choose one of: ${options.join(", ")}`);
    process.exit(1);
  }
  console.log(`Resuming ${caseId} with decision: ${decision} ${arg ?? ""}\n`);
  const approver = snap.values.billingPartner;  // in real life: whoever signed in to the approval screen
  const resume = decision === "edit" ? { decision, entries: (arg ?? "").split(",").filter(Boolean), approver }
                                     : { decision, option: arg, approver };
  await graph.invoke(new Command({ resume }), config);
} else if (snap.next.length) {
  console.log(`${caseId} is paused at ${snap.next.join(", ")}. Add a decision: approve <option> | edit <entries> | reject\n`);
} else if (snap.values.status) {
  console.log(`${caseId} already finished (${snap.values.status}). Use RESET=1 to run it again.\n`);
} else {
  await graph.invoke(startInput(caseId), config);
}

snap = await graph.getState(config);
for (const line of snap.values.log ?? []) console.log("  " + line);
const waiting = snap.tasks.flatMap((t) => t.interrupts);
if (waiting.length) {
  console.log("\nPAUSED for the billing partner. Decision packet:\n" + JSON.stringify(waiting[0].value, null, 2));
  console.log(`\nDecide with: npm run fq -- ${caseId} approve <option>   (or edit <entries>, reject)`);
} else {
  console.log(`\nfinal status: ${snap.values.status}`);
}
await mcp.close(); // stop the billing-mcp server we started
