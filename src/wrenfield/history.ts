// Step 20: time travel. Look back through a run's checkpoints, run part of it again, or try a "what if".
//   npm run wren:history
import { Command, MemorySaver, type StateSnapshot } from "@langchain/langgraph";
import { rmSync } from "node:fs";
import { buildGraph } from "./graph.js";
import { startInput } from "./lib/resolve.js";
import { closeAll } from "./lib/mcp.js";
import { signApproval } from "./lib/token.js";

// Its own database. Going back in time runs REAL nodes, and they really write.
process.env.WREN_DB = "work/wrenfield-history.sqlite";
rmSync(process.env.WREN_DB, { force: true });

const graph = buildGraph(new MemorySaver());
const config = { configurable: { thread_id: "history" } };

// First, a normal run: case 3, approved by both people.
await graph.invoke(startInput("case-03-hitl-escalation"), config);
for (const by of ["c-jvfm-01", "r-jvfm-02"]) {
  const snap = await graph.getState(config);
  const packet = snap.tasks.flatMap((t) => t.interrupts)[0].value as { reviewId: string; packetHash: string };
  const exp = Date.now() + 60_000;
  const token = signApproval({ tenantId: snap.values.session.tenantId, approver: by, reviewId: packet.reviewId, hash: packet.packetHash, exp });
  await graph.invoke(new Command({ resume: { decision: "approve", by, exp, token } }), config);
}

// 1. Every checkpoint that was saved. getStateHistory gives the NEWEST first.
const history: StateSnapshot[] = [];
for await (const snap of graph.getStateHistory(config)) history.push(snap);
console.log(`1. ${history.length} checkpoints, oldest first:`);
for (const snap of [...history].reverse()) {
  console.log(`   step ${String(snap.metadata?.step).padStart(2)}  next: ${snap.next.join(", ") || "(done)"}`);
}
const before = (node: string) => history.find((s) => s.next[0] === node)!;

// 2. REPLAY: run again from just before the writes. Same state, so the same writes are sent.
console.log("\n2. Replay from before commit_review:");
const replayed = await graph.invoke(null, before("commit_review").config);
for (const line of replayed.log.slice(-3)) console.log("   " + line);

// 3. FORK: go back to before routing, change one fact, and see where the graph goes now.
console.log("\n3. What if the sanitizer had raised a flag?");
const past = before("route_authority");
const fork = await graph.updateState(past.config, { securityFlags: ["INSTRUCTION_LIKE_CONTENT"] }, "validate_review");
const after = await graph.invoke(null, fork);
console.log(`   then:  ${before("register_review").values.riskTier}`);
console.log(`   now:   ${after.riskTier} (${after.tierReasons.join(", ")}), status ${after.status}`);

await closeAll();
