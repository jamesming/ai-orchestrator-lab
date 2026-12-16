// Step 30: run one review and send its trace to LangSmith. Synthetic data only.
//   npm run wren:trace -- case-03-hitl-escalation
import { Command, MemorySaver } from "@langchain/langgraph";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { buildGraph } from "./graph.js";
import { startInput } from "./lib/resolve.js";
import { closeAll } from "./lib/mcp.js";
import { signApproval } from "./lib/token.js";
import { client, project, tracer } from "./lib/tracing.js";

if (!process.env.LANGSMITH_API_KEY) throw new Error("Set LANGSMITH_API_KEY first (step 30)");
process.env.WREN_DB = "work/wrenfield-trace.sqlite";
rmSync(process.env.WREN_DB, { force: true });

const caseId = process.argv[2] ?? "case-02-self-correction";
const thread = `${caseId}-${Date.now()}`;
const graph = buildGraph(new MemorySaver());

// Each call to the graph is one TRACE. The same thread_id in metadata groups the traces into a THREAD.
const config = (runId: string, step: string) => ({
  configurable: { thread_id: thread },
  callbacks: [tracer()],
  runId,
  runName: `wrenfield ${step}`,
  metadata: { thread_id: thread, case_id: caseId },
  tags: [process.env.MOCK !== "0" ? "mock" : "qwen", process.env.AGENT ?? "loop"],
});

const first = randomUUID();
await graph.invoke(startInput(caseId), config(first, "review"));
let snap = await graph.getState({ configurable: { thread_id: thread } });
const packet = snap.tasks.flatMap((t) => t.interrupts)[0]?.value as { reviewId: string; packetHash: string } | undefined;

if (packet) {
  const decision = process.argv[3] ?? "approve"; // approve | reject
  const by = snap.values.session.clinicianId;
  const exp = Date.now() + 60 * 60 * 1000;
  const token = signApproval({ tenantId: snap.values.session.tenantId, approver: by, reviewId: packet.reviewId, hash: packet.packetHash, exp });
  await graph.invoke(new Command({ resume: { decision, by, exp, token } }), config(randomUUID(), decision));
  // The clinician's answer is the user's opinion of the draft. Attach it to the trace that made the draft.
  await client.awaitPendingTraceBatches();
  const { id: sessionId } = await client.readProject({ projectName: project }); // LangSmith calls a project a "session" here
  await client.createFeedback({ runId: first, sessionId, key: "clinician_accepted", score: decision === "approve" ? 1 : 0 });
  snap = await graph.getState({ configurable: { thread_id: thread } });
}

await client.awaitPendingTraceBatches();
await closeAll();
console.log(`status: ${snap.values.status}`);
console.log(`project "${project}", thread ${thread}`);
