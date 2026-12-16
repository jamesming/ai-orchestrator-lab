// Run one Wrenfield review.
//   npm run wren -- case-01-clean-auto
//   npm run wren -- case-03-hitl-escalation                        (pauses at the human gate)
//   npm run wren -- case-03-hitl-escalation approve                (the treating clinician)
//   npm run wren -- case-03-hitl-escalation approve r-jvfm-02      (someone else)
//   npm run wren -- case-03-hitl-escalation edit                   (the edit stored in case.json)
//   RESET=1 npm run wren -- case-03-hitl-escalation                (forget the saved run and start over)
import { Command } from "@langchain/langgraph";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import { buildGraph } from "./graph.js";
import { startInput } from "./lib/resolve.js";
import { loadCase } from "./lib/data.js";
import { closeAll } from "./lib/mcp.js";
import { signApproval } from "./lib/token.js";

const caseId = process.argv[2] ?? "case-01-clean-auto";
const decision = process.argv[3]; // approve | edit | reject
const by = process.argv[4] ?? startInput(caseId).session.clinicianId;

const checkpointer = SqliteSaver.fromConnString("checkpoints-wrenfield.sqlite");
const graph = buildGraph(checkpointer);
const config = { configurable: { thread_id: caseId } };

mkdirSync("diagrams", { recursive: true });
writeFileSync("diagrams/wrenfield-graph.md", "# Wrenfield graph\n\n```mermaid\n" + (await graph.getGraphAsync()).drawMermaid() + "```\n");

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
  console.log(`Resuming ${caseId}: ${decision} by ${by}\n`);
  const edit = decision === "edit" ? loadCase(caseId).expected.editThatAddsUnsupportedCode.edit : undefined;
  // Playing the APPROVAL SERVICE: sign what the person was shown. The graph can't do this.
  const packet = snap.tasks.flatMap((t) => t.interrupts)[0].value as { reviewId: string; packetHash: string };
  const exp = Date.now() + 60 * 60 * 1000;
  const token = signApproval({ tenantId: snap.values.session.tenantId, approver: by, reviewId: packet.reviewId, hash: packet.packetHash, exp });
  await graph.invoke(new Command({ resume: { decision, by, edit, exp, token } }), config);
} else if (snap.next.length) {
  console.log(`${caseId} is paused at ${snap.next.join(", ")}. Add a decision: approve | edit | reject\n`);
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
  console.log(`\nstatus: ${snap.values.status}`);
  console.log(`Decide with: npm run wren -- ${caseId} approve [approverId]   (or edit, reject)`);
} else {
  console.log(`\nfinal status: ${snap.values.status}`);
}

await closeAll(); // stop the chart-mcp servers we started
