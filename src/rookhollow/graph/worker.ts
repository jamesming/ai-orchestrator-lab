// A worker: take a job from the queue, run the graph for it, then park it, finish it, or leave it for someone else.
// Any worker can resume any run, because the graph's progress is saved under the run's id, not kept in the worker.
import { Command, MemorySaver } from "@langchain/langgraph";
import { createGateway } from "../lib/gateway.js";
import type { Queue } from "../lib/queue.js";
import { withRuntime, type Runtime } from "../lib/runtime.js";
import { WORKFLOWS } from "./workflows.js";
import "./triage/graph.js";
import type { Model } from "./model.js";

export const LEASE_MS = 30_000;

export type Platform = {
  queue: Queue; gateway: ReturnType<typeof createGateway>; model: Model; seed: any; now: () => number;
  /** Saved progress. In memory here, so "any worker" means any worker in this process; a Postgres saver is the real version. */
  checkpointer: MemorySaver; quarantine: (runId: string) => Promise<void>;
};

const FINISH: Record<string, "done" | "escalated"> = { RESOLVED: "done", REJECTED: "done", PRS_OPENED: "done", NOTHING_TO_PATCH: "done" };

/** One turn of a worker's loop. Returns what it did, or null when there was nothing to take. */
export async function workOnce(p: Platform, workerId: string, faults: { dieAfter?: string; loseReplyOnce?: string } = {}) {
  const job = await p.queue.claim(workerId, p.now(), LEASE_MS);
  if (!job) return null;
  const rt: Runtime = {
    gateway: p.gateway, model: p.model, seed: p.seed, now: p.now, calls: [], quarantine: p.quarantine, ...faults,
    session: { tenantId: job.tenant_id, environment: job.environment, runId: job.run_id, fencingToken: job.fencing_token },
  };
  return withRuntime(rt, async () => {
    const workflow = (job.payload as any).workflow ?? "remediation";
    const graph = WORKFLOWS[workflow](p.checkpointer);
    const config = { configurable: { thread_id: job.run_id } };
    const saved = await graph.getState(config);
    // An answer means resume the pause. Saved steps still waiting means a worker died: carry on from its last checkpoint.
    const input = job.resume_answer ? new Command({ resume: job.resume_answer }) : saved.next.length ? null : workflow === "remediation" ? { caseId: job.payload.caseId } : { ...job.payload.input, serviceId: job.service_id };
    await graph.invoke(input as any, config);
    const after = await graph.getState(config);
    const paused = after.tasks.flatMap((t: any) => t.interrupts)[0];
    if (paused) {
      await p.queue.park(job.run_id, workerId, paused.value);
      return { runId: job.run_id, outcome: "parked" as const, fence: job.fencing_token };
    }
    const status = (after.values as any).status as string;
    await p.queue.finish(job.run_id, workerId, FINISH[status] ?? "escalated", status);
    return { runId: job.run_id, outcome: status, fence: job.fencing_token };
  });
}
