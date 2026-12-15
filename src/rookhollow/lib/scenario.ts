// Plays one case's list of calls against a freshly reset database and reports what the gateway really did.
// The tests and the evidence report both use this, so they cannot disagree.
import { loadCase, loadSeed } from "./data.js";
import { adminClient, asTenant, resetDatabase } from "./db.js";
import { createGateway, type Authorization, type Result } from "./gateway.js";
import { hashOf, mintApproval, mintSession, type Node, type Session } from "./tokens.js";

export type Step = { label: string; node: Node; tool: string; args: any; expect: string; auth?: any;
  reclaimFirst?: boolean; staleWorker?: boolean; shipFirst?: number };
export type StepResult = { label: string; node: Node; tool: string; args: any; expected: string; got: string;
  check: number | null; writeClass: string | null; permission: string };

export const outcomeOf = (r: Result) => (!r.ok ? r.code : r.replayed ? "replayed" : "ok");

export async function playCase(caseId: string) {
  const seed = loadSeed();
  const spec = loadCase(caseId);
  await resetDatabase(seed);
  const clock = Date.parse(seed.asOf);
  const gateway = createGateway({ now: () => clock });
  const { tenantId, environment, runId } = spec.session;

  // The steps a real control plane would take, done with the admin connection.
  const admin = async (sql: string, values: unknown[] = []) => {
    const db = await adminClient();
    await db.query("SET search_path = rook");
    const result = await db.query(sql, values);
    await db.end();
    return result;
  };
  if (spec.quarantine) await admin("UPDATE runs SET quarantined = true WHERE run_id = $1", [runId]);

  const permission = (auth: any): { authorization?: Authorization; words: string } => {
    if (!auth) return { words: "none" };
    if (auth.runbook) return { authorization: { kind: "delegation", policyId: auth.runbook }, words: `runbook ${auth.runbook}` };
    if (auth.token) return { authorization: { kind: "approval", token: auth.token }, words: "made-up token" };
    const a = auth.approval;
    const actions = planned.at(-1) ?? [];
    const token = mintApproval({ tenantId, approverId: a.approver, runId,
      planHash: hashOf(a.otherPlan ? [{ tool: "isolate_host", args: { hostId: "host-alf-07" } }] : actions),
      expiresAt: a.expired ? clock - 1000 : clock + 3600_000 });
    const name = seed.approvers.find((x: any) => x.approverId === a.approver).name;
    return { authorization: { kind: "approval", token }, words: `approval by ${name}${a.expired ? " (expired)" : a.otherPlan ? " (other plan)" : ""}` };
  };

  const planned: any[] = [];
  let fence = 1;
  const steps: StepResult[] = [];
  for (const step of spec.gatewayCalls as Step[]) {
    if (step.reclaimFirst) {
      fence += 1; // the queue hands the run to a second worker
      await admin("UPDATE runs SET fencing_token = $2 WHERE run_id = $1", [runId, fence]);
    }
    if (step.shipFirst) {
      await admin("UPDATE deploys SET current = false WHERE service_id = $1", [spec.serviceId]);
      await admin("INSERT INTO deploys VALUES ($1, $2, $3, true, true)", [tenantId, spec.serviceId, step.shipFirst]);
    }
    const session: Session = { tenantId, environment, runId, node: step.node, fencingToken: step.staleWorker ? fence - 1 : fence };
    const { authorization, words } = permission(step.auth);
    const result = await gateway.call(mintSession(session), step.tool, step.args, authorization);
    if (step.tool === "record_plan" && result.ok) planned.push(step.args.actions);
    steps.push({ label: step.label, node: step.node, tool: step.tool, args: step.args, expected: step.expect,
      got: outcomeOf(result), check: result.ok ? null : result.check, writeClass: result.ok ? result.writeClass : null, permission: words });
  }

  // What the pretend world looks like afterwards, read straight from the database.
  const world = await asTenant(gateway.pool, tenantId, async (db) => ({
    restarts: Object.fromEntries((await db.query("SELECT pod_id, restarts FROM pods ORDER BY pod_id")).rows.map((r) => [r.pod_id, r.restarts])),
    revision: Object.fromEntries((await db.query("SELECT service_id, revision FROM deploys WHERE current")).rows.map((r) => [r.service_id, r.revision])),
    writes: (await db.query("SELECT count(*)::int AS n FROM tool_calls")).rows[0].n,
    audit: (await db.query("SELECT seq, at, entry, hash FROM audit ORDER BY seq")).rows.map((r) => ({ seq: Number(r.seq), at: r.at.toISOString(), ...JSON.parse(r.entry), hash: r.hash })),
  }));
  // The other customer must be exactly as it started.
  const otherRestarts = (await admin("SELECT coalesce(sum(restarts), 0)::int AS n FROM pods WHERE tenant_id <> $1", [tenantId])).rows[0].n;
  await gateway.close();
  return { caseId, title: spec.title, story: spec.story, tenantId, expectedWorld: spec.expectedWorld, steps, world, otherRestarts };
}
