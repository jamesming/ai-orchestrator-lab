// The queue, leases and fencing, with real workers racing in one process. Needs local Postgres.  npm run test:rook
import { afterEach, describe, expect, it } from "vitest";
import { startPlatform } from "../graph/platform.js";
import { workOnce, LEASE_MS } from "../graph/worker.js";
import { WorkerDied } from "../lib/runtime.js";
import { mintSession } from "../lib/tokens.js";

let open: Awaited<ReturnType<typeof startPlatform>> | undefined;
afterEach(async () => { await open?.close(); open = undefined; });
const boot = async () => (open = await startPlatform());
const alert = (name: string) => ({ serviceId: "alf-pay", name });
const rows = async (sql: string) => (await open!.pool.query(sql)).rows;

describe("ingress", () => {
  it("turns 200 alerts for one fault into one run, and a different fault into another", async () => {
    const { platform } = await boot();
    const results = await Promise.all(Array.from({ length: 200 }, () => platform.queue.ingest(alert("PodOOMKilled"), { caseId: "case-01-clean-auto" })));
    expect(new Set(results.map((r) => r.runId)).size).toBe(1);
    expect(results.filter((r) => !r.deduped)).toHaveLength(1);
    const other = await platform.queue.ingest(alert("HighErrorRate"), { caseId: "case-02-self-correction" });
    expect(other.deduped).toBe(false);
    expect((await platform.queue.list()).filter((r) => r.status === "queued")).toHaveLength(2);
  });
  it("accepts a new run for the same fault once the old one is done", async () => {
    const { platform } = await boot();
    const first = await platform.queue.ingest(alert("PodOOMKilled"), { caseId: "case-01-clean-auto" });
    expect((await workOnce(platform, "w1"))?.outcome).toBe("RESOLVED");
    const again = await platform.queue.ingest(alert("PodOOMKilled"), { caseId: "case-01-clean-auto" });
    expect(again.deduped).toBe(false);
    expect(again.runId).not.toBe(first.runId);
  });
});

describe("claiming", () => {
  it("gives one job to exactly one of two workers that ask at the same moment", async () => {
    const { platform } = await boot();
    await platform.queue.ingest(alert("PodOOMKilled"), { caseId: "case-01-clean-auto" });
    const [a, b] = await Promise.all([platform.queue.claim("w1", platform.now(), LEASE_MS), platform.queue.claim("w2", platform.now(), LEASE_MS)]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
  });
  it("hands out different jobs to two workers, each with its own fencing token", async () => {
    const { platform } = await boot();
    await platform.queue.ingest(alert("PodOOMKilled"), { caseId: "case-01-clean-auto" });
    await platform.queue.ingest(alert("HighErrorRate"), { caseId: "case-02-self-correction" });
    const [a, b] = await Promise.all([platform.queue.claim("w1", platform.now(), LEASE_MS), platform.queue.claim("w2", platform.now(), LEASE_MS)]);
    expect(a!.run_id).not.toBe(b!.run_id);
    expect([a!.fencing_token, b!.fencing_token]).toEqual([1, 1]);
  });
  it("runs a whole case through a worker", async () => {
    const { platform } = await boot();
    const { runId } = await platform.queue.ingest(alert("PodOOMKilled"), { caseId: "case-01-clean-auto" });
    expect(await workOnce(platform, "w1")).toMatchObject({ runId, outcome: "RESOLVED" });
    expect((await rows(`SELECT status, final_status, lease_owner FROM runs WHERE run_id = '${runId}'`))[0]).toEqual({ status: "done", final_status: "RESOLVED", lease_owner: null });
    expect(await workOnce(platform, "w1")).toBeNull();
  });
});

describe("a person in the loop, through the queue", () => {
  it("parks the run, then resumes it with a signed approval from the approval service", async () => {
    const { platform } = await boot();
    const { runId } = await platform.queue.ingest(alert("PaymentFailures"), { caseId: "case-03-hitl-escalation" });
    expect(await workOnce(platform, "w1")).toMatchObject({ outcome: "parked" });
    const parked = (await platform.queue.list())[0];
    expect(parked.status).toBe("waiting_approval");
    expect(parked.packet.plan[0].tool).toBe("rollback_deploy");
    expect((await rows("SELECT revision FROM deploys WHERE service_id = 'alf-pay' AND current"))[0].revision).toBe(42);
    expect(await platform.queue.approve(runId!, "u-priya", platform.now())).toBe(true);
    expect(await workOnce(platform, "w2")).toMatchObject({ outcome: "RESOLVED" });
    expect((await rows("SELECT revision FROM deploys WHERE service_id = 'alf-pay' AND current"))[0].revision).toBe(41);
  });
  it("cannot answer a run that is not waiting", async () => {
    const { platform } = await boot();
    const { runId } = await platform.queue.ingest(alert("PodOOMKilled"), { caseId: "case-01-clean-auto" });
    expect(await platform.queue.approve(runId!, "u-priya", platform.now())).toBe(false);
  });
});

describe("a worker dies and another takes over (case 5, for real)", () => {
  it("makes the rollback exactly once, refuses the old worker, and the new worker finishes the run", async () => {
    const { platform, clock } = await boot();
    const { runId } = await platform.queue.ingest(alert("PaymentFailures"), { caseId: "case-05-transient-failure" });
    await workOnce(platform, "worker-A");
    await platform.queue.approve(runId!, "u-priya", platform.now());

    // Worker A takes the approved run, makes the rollback, then dies before it can say so.
    await expect(workOnce(platform, "worker-A", { dieAfter: "rollback_deploy" })).rejects.toThrow(WorkerDied);
    let run = (await platform.queue.list())[0];
    expect(run).toMatchObject({ status: "running", lease_owner: "worker-A", fencing_token: 2 });
    expect((await rows("SELECT revision FROM deploys WHERE service_id = 'alf-pay' AND current"))[0].revision).toBe(41);

    // Before the lease runs out, nobody else may take it.
    expect(await workOnce(platform, "worker-B")).toBeNull();
    clock.ms += LEASE_MS + 1;

    // Worker B takes over from A's last saved step. The rollback is not repeated.
    expect(await workOnce(platform, "worker-B")).toMatchObject({ runId, outcome: "RESOLVED", fence: 3 });
    run = (await platform.queue.list())[0];
    expect(run).toMatchObject({ status: "done", final_status: "RESOLVED", fencing_token: 3 });
    expect((await rows("SELECT count(*)::int AS n FROM tool_calls WHERE tool = 'rollback_deploy'"))[0].n).toBe(1);

    // Worker A wakes up and tries to carry on with its old token. The gateway refuses.
    const zombie = mintSession({ tenantId: "t-alder", environment: "prod", runId: runId!, node: "execute", fencingToken: 2 });
    const refused = await platform.gateway.call(zombie, "restart_pod", { podId: "alf-pay-1" }, { kind: "delegation", policyId: "RB-ALF-01" });
    expect(refused).toEqual({ ok: false, code: "STALE_WORKER", check: 6 });
    expect((await rows("SELECT restarts FROM pods WHERE pod_id = 'alf-pay-1'"))[0].restarts).toBe(0);
  });
  it("a worker cannot finish a run it no longer holds", async () => {
    const { platform, clock } = await boot();
    const { runId } = await platform.queue.ingest(alert("PodOOMKilled"), { caseId: "case-01-clean-auto" });
    await platform.queue.claim("worker-A", platform.now(), LEASE_MS);
    clock.ms += LEASE_MS + 1;
    await platform.queue.claim("worker-B", platform.now(), LEASE_MS);
    expect(await platform.queue.finish(runId!, "worker-A", "done", "RESOLVED")).toBe(false);
    expect(await platform.queue.finish(runId!, "worker-B", "done", "RESOLVED")).toBe(true);
  });
});

describe("controls", () => {
  it("kill stops a run, and the gateway refuses its writes from then on", async () => {
    const { platform } = await boot();
    const { runId } = await platform.queue.ingest(alert("PaymentFailures"), { caseId: "case-03-hitl-escalation" });
    await workOnce(platform, "w1");
    expect(await platform.queue.kill(runId!)).toBe(true);
    expect(await platform.queue.approve(runId!, "u-priya", platform.now())).toBe(false);
    const session = mintSession({ tenantId: "t-alder", environment: "prod", runId: runId!, node: "execute", fencingToken: 1 });
    const r = await platform.gateway.call(session, "restart_pod", { podId: "alf-pay-1" }, { kind: "delegation", policyId: "RB-ALF-01" });
    expect(r).toMatchObject({ ok: false, code: "RUN_KILLED" });
  });
  it("pausing one customer stops only that customer's jobs", async () => {
    const { platform } = await boot();
    await platform.queue.ingest(alert("PodOOMKilled"), { caseId: "case-01-clean-auto" });
    await platform.queue.pause("t-alder");
    expect(await workOnce(platform, "w1")).toBeNull();
    await platform.queue.pause("t-alder", false);
    expect(await workOnce(platform, "w1")).toMatchObject({ outcome: "RESOLVED" });
  });
  it("drain: nothing new starts for anyone", async () => {
    const { platform } = await boot();
    await platform.queue.ingest(alert("PodOOMKilled"), { caseId: "case-01-clean-auto" });
    await platform.queue.pause("*");
    expect(await workOnce(platform, "w1")).toBeNull();
  });
  it("a job for one customer cannot act on another customer's service, even when its alert names it", async () => {
    const { platform } = await boot();
    await platform.queue.ingest(alert("PodOOMKilled"), { caseId: "case-01-clean-auto" });
    await platform.queue.ingest({ serviceId: "mrw-pay", name: "HighErrorRate" }, { caseId: "case-04-prompt-injection" });
    const results = await Promise.all([workOnce(platform, "w1"), workOnce(platform, "w2")]);
    // The Marrowby job's case file names Alderfen's service. Its session is Marrowby's, so the gateway's first read is refused.
    expect(results.map((r) => r!.outcome).sort()).toEqual(["BLOCKED", "RESOLVED"]);
    expect((await rows("SELECT sum(restarts)::int AS n FROM pods WHERE tenant_id = 't-marrow'"))[0].n).toBe(0);
    expect((await rows("SELECT sum(restarts)::int AS n FROM pods WHERE tenant_id = 't-alder'"))[0].n).toBe(1);
  });
});
