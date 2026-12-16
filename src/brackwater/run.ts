// Step 9 runner.
//   npm run bw -- case-03-hitl-escalation                      (runs until END or until it needs a person)
//   npm run bw -- case-03-hitl-escalation approve              (resumes the paused run)
//   npm run bw -- case-03-hitl-escalation reject
//   npm run bw -- case-03-hitl-escalation edit OLD_WIRING      (add a debit)
//   npm run bw -- case-03-hitl-escalation override 0.10        (set the modifier by hand, with your name on it)
//   RESET=1 forgets the saved run first.
import { rmSync } from "node:fs";
import { Command } from "@langchain/langgraph";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { buildGraph } from "./graph.js";
import { startInput } from "./lib/resolve.js";
import { mintToken } from "./lib/approval.js";
import { mcp } from "./lib/mcp.js";

const [caseId = "case-01-clean-auto", decision, value] = process.argv.slice(2);
const DB = "checkpoints-brackwater.sqlite";
if (process.env.RESET) for (const f of [DB, `${DB}-wal`, `${DB}-shm`]) rmSync(f, { force: true });

const graph = buildGraph(SqliteSaver.fromConnString(DB));
const config = { configurable: { thread_id: caseId } }; // the thread_id is the save slot

const resume =
  decision === "edit" ? { decision, patch: { scheduleCredits: [value] } }
  : decision === "override" ? { decision: "edit", patch: { scheduleMod: Number(value), source: "OVR-HUMAN-senior-uw", reason: "underwriter judgment" } }
  : { decision };

let snap = await graph.getState(config);
const pausedForHuman = snap.tasks.some((t) => t.interrupts.length);
if (snap.next.length && !pausedForHuman) {
  console.log(`${caseId} stopped mid-run at ${snap.next.join(", ")} (a crash?). Resuming from the last checkpoint.\n`);
  await graph.invoke(null, config); // null = "carry on from where you stopped"
} else if (snap.next.length && decision) {
  // The runner plays the approval service: the token is tied to this run, this submission and this exact packet.
  const token = mintToken(caseId, snap.values.submissionId, snap.values.packetHash);
  await graph.invoke(new Command({ resume: { ...resume, token } }), config);
} else if (snap.next.length) {
  console.log(`${caseId} is already waiting for a decision.\n`);
} else if (snap.values.log?.length) {
  console.log(`${caseId} already finished. Use RESET=1 to run it again.\n`);
} else {
  await graph.invoke(startInput(caseId), config);
}

snap = await graph.getState(config);
for (const line of snap.values.log) console.log("  " + line);
const waiting = snap.tasks.flatMap((t) => t.interrupts);
if (waiting.length) {
  console.log("\nWAITING FOR A SENIOR UNDERWRITER. Decision packet:");
  console.log(JSON.stringify(waiting[0].value, null, 2));
} else {
  console.log(`\nfinal status: ${snap.values.status ?? "(none yet)"}`);
}
await mcp.close(); // stop the MCP server we started, or the program never exits
