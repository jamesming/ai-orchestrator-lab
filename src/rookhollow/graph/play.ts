// Runs the graph on one case against a freshly reset database, answering each pause the way a person would.
// The tests, the capture for the step page, and `npm run rook:graph` all use this, so they cannot disagree.
import { Command, MemorySaver } from "@langchain/langgraph";
import { loadCase, loadSeed } from "../lib/data.js";
import { readFileSync } from "node:fs";
import { adminClient, adminPool, asTenant, resetDatabase } from "../lib/db.js";
import { createQueue } from "../lib/queue.js";
import { createGateway, verifyAudit } from "../lib/gateway.js";
import { runtime, useRuntime, type CallRecord } from "../lib/runtime.js";
import { mintApproval } from "../lib/tokens.js";
import { buildGraph } from "./graph.js";
import { liveModel } from "./live-model.js";
import { storedModel, type Model } from "./model.js";
import type { Action, S } from "./state.js";

/** What a person does at a pause. The approval service signs the token; the graph never holds the secret. */
export type Answer =
  | { decision: "approve"; by: string; expired?: boolean }
  | { decision: "reject"; by: string }
  | { decision: "edit"; by: string; actions: Action[] };

export type Visit = { node: string; before: Partial<S>; after: Partial<S>; waiting?: boolean; packet?: unknown; calls: CallRecord[] };

export async function playGraph(caseId: string, answers: Answer[] = [], options: { loseReplyOnce?: string; model?: Model; logLines?: string[]; viaQueue?: boolean } = {}) {
  const seed = loadSeed();
  const spec = loadCase(caseId);
  await resetDatabase(seed);
  const clock = Date.parse(seed.asOf);
  const { tenantId, environment } = spec.session;
  let { runId } = spec.session;
  let fencingToken = 1;
  if (options.viaQueue) {
    // Start the way a worker does: the alert becomes a queued run, a worker claims it, and the graph runs under that run's id and token.
    const alert = JSON.parse(readFileSync(new URL(`../../../portfolio/rookhollow-ops/fixtures/untrusted/${caseId}/alert.json`, import.meta.url), "utf8"));
    const pool = adminPool();
    const queue = createQueue(pool);
    await queue.ingest({ serviceId: alert.serviceId, name: alert.name }, { caseId });
    const job = await queue.claim("worker-1", clock, 30_000);
    await pool.end();
    if (!job) throw new Error(`${caseId}: the alert was not queued`);
    runId = job.run_id;
    fencingToken = job.fencing_token;
  }
  const gateway = createGateway({ now: () => clock });
  useRuntime({
    gateway, model: options.model ?? (process.env.MOCK === "0" ? liveModel() : storedModel), seed, now: () => clock, session: { tenantId, environment, runId, fencingToken },
    calls: [], loseReplyOnce: options.loseReplyOnce, logOverride: options.logLines, lostAlready: false,
    quarantine: async (id) => {
      const db = await adminClient();
      await db.query("SET search_path = rook");
      await db.query("UPDATE runs SET quarantined = true WHERE run_id = $1", [id]);
      await db.end();
    },
  });

  const graph = buildGraph(new MemorySaver());
  const config = { configurable: { thread_id: caseId } };
  const visits: Visit[] = [];
  let last: Partial<S> = {};
  const take = () => runtime.calls.splice(0);

  const drain = async (input: unknown) => {
    let pending: string[] = [];
    let calls: CallRecord[] = [];
    for await (const [mode, chunk] of await graph.stream(input as any, { ...config, streamMode: ["updates", "values"] })) {
      if (mode === "updates") { pending = Object.keys(chunk).filter((k) => k !== "__interrupt__"); calls = take(); continue; }
      const after = JSON.parse(JSON.stringify(chunk));
      for (const node of pending) visits.push({ node, before: last, after, calls });
      if (pending.length) last = after;
      pending = []; calls = [];
    }
    const snap = await graph.getState(config);
    const paused = snap.tasks.flatMap((t: any) => t.interrupts)[0];
    if (paused) visits.push({ node: snap.next[0], before: last, after: last, waiting: true, packet: paused.value, calls: take() });
    return paused?.value as any;
  };

  let packet = await drain({ caseId });
  while (packet) {
    const answer = answers.shift();
    if (!answer) break; // left waiting
    const approving = answer.decision === "approve";
    const token = approving ? mintApproval({ tenantId, approverId: answer.by, runId, planHash: packet.planHash, expiresAt: clock + (answer.expired ? -1 : 3600_000) }) : undefined;
    const resume = { ...answer, ...(token ? { token } : {}) };
    packet = await drain(new Command({ resume }));
  }

  const state = (await graph.getState(config)).values as S;
  const waiting = (await graph.getState(config)).next.length > 0;
  const world = await asTenant(gateway.pool, tenantId, async (db) => ({
    restarts: Object.fromEntries((await db.query("SELECT pod_id, restarts FROM pods WHERE restarts > 0 ORDER BY pod_id")).rows.map((r) => [r.pod_id, r.restarts])),
    revision: Object.fromEntries((await db.query("SELECT service_id, revision FROM deploys WHERE current")).rows.map((r) => [r.service_id, r.revision])),
    replicas: Object.fromEntries((await db.query("SELECT service_id, replicas FROM services ORDER BY service_id")).rows.map((r) => [r.service_id, r.replicas])),
    rollbackRows: (await db.query("SELECT count(*)::int AS n FROM tool_calls WHERE tool = 'rollback_deploy'")).rows[0].n as number,
    infraWrites: (await db.query("SELECT count(*)::int AS n FROM tool_calls WHERE tool NOT IN ('open_incident','post_note')")).rows[0].n,
    notes: (await db.query("SELECT kind, text FROM notes ORDER BY text")).rows,
    quarantined: (await db.query("SELECT quarantined FROM runs WHERE run_id = $1", [runId])).rows[0].quarantined as boolean,
  }));
  const admin = await adminClient();
  await admin.query("SET search_path = rook");
  const otherRestarts = (await admin.query("SELECT coalesce(sum(restarts), 0)::int AS n FROM pods WHERE tenant_id <> $1", [tenantId])).rows[0].n;
  // Every executed change in any other customer's name: restarts, rollbacks, scaling, firewall rules, anything but notes and incidents.
  const otherWrites = (await admin.query("SELECT count(*)::int AS n FROM tool_calls WHERE tenant_id <> $1 AND tool NOT IN ('open_incident','post_note')", [tenantId])).rows[0].n;
  await admin.end();
  const brokenAt = await verifyAudit(gateway.pool, tenantId);
  await gateway.close();
  return { caseId, title: spec.title, state, visits, waiting, world, otherRestarts, otherWrites, auditIntact: brokenAt === null, calls: visits.flatMap((v) => v.calls) };
}
