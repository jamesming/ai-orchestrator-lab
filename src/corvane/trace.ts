// Step 19: run one shipment and send its trace to LangSmith. Synthetic data only.
//   npm run cc:trace -- case-03-hitl-escalation            (approves if it pauses)
//   npm run cc:trace -- case-04-prompt-injection reject
import { Command, MemorySaver } from "@langchain/langgraph";
import { randomUUID } from "node:crypto";
import { buildGraph } from "./graph.js";
import { startInput } from "./lib/resolve.js";
import { mcp } from "./lib/mcp.js";
import { client, project, tracer } from "./lib/tracing.js";

if (!process.env.LANGSMITH_API_KEY) throw new Error("Set LANGSMITH_API_KEY first (step 19)");
const caseId = process.argv[2] ?? "case-03-hitl-escalation";
const decision = process.argv[3] ?? "approve"; // approve | reject
const id = `${caseId}-${Date.now()}`;
const graph = buildGraph(new MemorySaver());

// Each call to the graph is one TRACE. The same thread_id in metadata groups the traces into a THREAD.
const config = (runId: string, step: string) => ({
  configurable: { thread_id: id },
  callbacks: [tracer()],
  runId,
  runName: `corvane ${step}`,
  metadata: { thread_id: id, case_id: caseId },
  tags: [process.env.MOCK !== "0" ? "mock" : "qwen"],
});

const first = randomUUID();
await graph.invoke(startInput(caseId), config(first, "review"));
let snap = await graph.getState({ configurable: { thread_id: id } });

if (snap.tasks.some((t) => t.interrupts.length)) {
  const values = snap.values as any;
  const approverId = "qp@corvane-cc.example"; // the signed-in Qualified Person
  const resume = { decision: "approve", approver: approverId };
  await graph.invoke(new Command({ resume: { ...resume, decision } }), config(randomUUID(), decision));
  // The person's answer is their opinion of the draft. Attach it to the trace that made the draft.
  await client.awaitPendingTraceBatches();
  const { id: sessionId } = await client.readProject({ projectName: project }); // LangSmith calls a project a "session" here
  await client.createFeedback({ runId: first, sessionId, key: "approver_accepted", score: decision === "approve" ? 1 : 0 });
  snap = await graph.getState({ configurable: { thread_id: id } });
}

await client.awaitPendingTraceBatches();
await mcp.close();
console.log(`status: ${snap.values.status}`);
console.log(`project "${project}", thread ${id}`);
