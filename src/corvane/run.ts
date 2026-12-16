// Run one Corvane case.
//   npm run cc -- case-01-clean-auto
//   npm run cc -- case-03-hitl-escalation                         (pauses at the human gate)
//   npm run cc -- case-03-hitl-escalation approve                 (or: approve <option>)
//   npm run cc -- case-03-hitl-escalation lab                     (request a lab assessment; pauses again)
//   npm run cc -- case-03-hitl-escalation reject "QP disagrees"
//   RESET=1 npm run cc -- case-03-hitl-escalation                 (forget the saved run and start over)
//   FAULT=crash npm run cc -- case-05-transient-failure           (dies after the customer notice; run again to resume)
import { Command } from "@langchain/langgraph";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import { buildGraph } from "./graph.js";
import { mcp } from "./lib/mcp.js";
import { startInput } from "./lib/resolve.js";

const caseId = process.argv[2] ?? "case-01-clean-auto";
const word = process.argv[3];     // approve | lab | reject
const arg = process.argv[4];      // approve: an option (RELEASE or DESTROY). reject: a reason.

const checkpointer = SqliteSaver.fromConnString(process.env.CHECKPOINTS ?? "checkpoints-corvane.sqlite");
const graph = buildGraph(checkpointer);
const config = { configurable: { thread_id: caseId } };

mkdirSync("diagrams", { recursive: true });
writeFileSync("diagrams/corvane-graph.md", "# Corvane graph\n\n```mermaid\n" + (await graph.getGraphAsync()).drawMermaid() + "```\n");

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
} else if (snap.next.length && word) {
  const options: string[] = snap.tasks.flatMap((t) => t.interrupts)[0].value.options;
  if (word === "approve" && arg && !options.includes(arg)) {
    console.log(`"${arg}" is not an option here. Choose one of: ${options.join(", ")}`);
    process.exit(1);
  }
  if (word === "approve" && !arg && options.length > 1) {
    console.log(`Say which one: approve ${options.join(" | approve ")}`);
    process.exit(1);
  }
  console.log(`Resuming ${caseId} with decision: ${word} ${arg ?? ""}\n`);
  const approver = "qp@corvane-cc.example";     // in real life: whoever signed in to the approval screen
  const resume = word === "approve" ? { decision: "approve", option: arg, approver }
               : word === "lab" ? { decision: "request_lab_assessment", approver }
               : { decision: "reject", reason: arg, approver };
  await graph.invoke(new Command({ resume }), config);
} else if (snap.next.length) {
  console.log(`${caseId} is paused at ${snap.next.join(", ")}. Add a decision: approve [option] | lab | reject [reason]\n`);
} else if (snap.values.status) {
  console.log(`${caseId} already finished (${snap.values.status}). Use RESET=1 to run it again.\n`);
} else {
  await graph.invoke(startInput(caseId), config);
}

snap = await graph.getState(config);
for (const line of snap.values.log ?? []) console.log("  " + line);
const waiting = snap.tasks.flatMap((t) => t.interrupts);
if (waiting.length) {
  console.log("\nPAUSED for the Qualified Person. Decision packet:\n" + JSON.stringify(waiting[0].value, null, 2));
  console.log(`\nDecide with: npm run cc -- ${caseId} approve   (or lab, reject)`);
} else {
  console.log(`\nfinal status: ${snap.values.status}`);
}

await mcp.close(); // stop the corvane-mcp server we started
