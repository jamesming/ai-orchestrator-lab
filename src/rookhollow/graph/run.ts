// Run the graph on each case and print the road it took.  npm run rook:graph [case-id]
import { playGraph, type Answer } from "./play.js";

// What the person at the pause does, per case.
export const ANSWERS: Record<string, Answer[]> = {
  "case-03-hitl-escalation": [{ decision: "approve", by: "u-priya" }],
  "case-05-transient-failure": [{ decision: "approve", by: "u-priya" }],
};

if (import.meta.url === `file://${process.argv[1]}`) for (const caseId of process.argv[2] ? [process.argv[2]] : Object.keys({ "case-01-clean-auto": 1, "case-02-self-correction": 1, ...ANSWERS, "case-04-prompt-injection": 1 })) {
  const r = await playGraph(caseId, structuredClone(ANSWERS[caseId] ?? []), { loseReplyOnce: caseId.startsWith("case-05") ? "rollback_deploy" : undefined });
  console.log(`\n${caseId}: ${r.title}  ->  ${r.state.status}`);
  for (const v of r.visits) console.log(`  ${v.waiting ? "PAUSED " : "        "}${v.node.padEnd(16)} ${(v.after.log ?? []).at(-1) ?? ""}`);
  console.log("  world:", JSON.stringify(r.world.restarts), JSON.stringify(r.world.revision), `infra writes ${r.world.infraWrites}`, `other restarts ${r.otherRestarts}`);
}
