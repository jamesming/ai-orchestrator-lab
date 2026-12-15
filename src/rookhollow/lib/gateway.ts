// The tool gateway: the only door to the pretend servers. Every call passes the checks of SPEC section 8, in order.
// It trusts nothing from the caller except a signed session, and it writes every attempt to the audit log.
import type pg from "pg";
import { z } from "zod";
import { appPool, asTenant } from "./db.js";
import { canonical, checkApproval, hashOf, readSession, type Node, type Session } from "./tokens.js";

export const CHECKS: Record<number, string> = {
  0: "Is the session genuine?", 1: "Is this tool allowed at this step?", 2: "Are the arguments exactly right?",
  3: "Is the target this customer's, in this environment?", 4: "Is it small enough?", 5: "Is there permission?",
  6: "Is this the current worker?", 7: "Has this already been done?", 8: "Is the target still as it was?",
};

export type Authorization = { kind: "delegation"; policyId: string } | { kind: "approval"; token: string };
export type Result =
  | { ok: true; replayed: boolean; writeClass: string; data: unknown }
  | { ok: false; code: string; check: number };

class Refused extends Error {
  constructor(readonly code: string, readonly check: number) { super(code); }
}
const refuse = (code: string, check: number): never => { throw new Refused(code, check); };

const id = z.string().min(1).max(80);
const PlannedAction = z.strictObject({ tool: id, args: z.record(z.string(), z.unknown()) });
export const SCHEMAS = {
  get_logs: z.strictObject({ serviceId: id }),
  list_pods: z.strictObject({ serviceId: id }),
  get_deploys: z.strictObject({ serviceId: id }),
  record_plan: z.strictObject({ actions: z.array(PlannedAction).min(1).max(10) }),
  open_incident: z.strictObject({ serviceId: id, title: z.string().max(200) }),
  post_note: z.strictObject({ serviceId: id, text: z.string().max(2000) }),
  restart_pod: z.strictObject({ podId: id }),
  scale_service: z.strictObject({ serviceId: id, replicas: z.number().int().min(0).max(20) }),
  rollback_deploy: z.strictObject({ serviceId: id, fromRevision: z.number().int(), toRevision: z.number().int() }),
  revoke_credential: z.strictObject({ credentialId: id }),
  set_firewall_rule: z.strictObject({ ruleId: id, action: z.enum(["allow", "deny"]) }),
  isolate_host: z.strictObject({ hostId: id }),
};
export type Tool = keyof typeof SCHEMAS;

// A tool server can add tools without touching the checks below: it brings its argument shapes, the steps that may use each tool,
// its write classes and the function that does the work. Every check still applies to every plugin tool.
export type ToolPlugin = {
  schemas: Record<string, z.ZodType>;
  stages: Partial<Record<Node, string[]>>;
  classes: Record<string, "R" | "W1" | "W2" | "W3">;
  operate: Record<string, (db: pg.PoolClient, args: any, context: { key: string; serviceId: string | null }) => Promise<unknown>>;
};
const PLUGIN = { classes: {} as Record<string, string>, operate: {} as ToolPlugin["operate"] };
export function registerTools(plugin: ToolPlugin) {
  Object.assign(SCHEMAS, plugin.schemas);
  for (const [stage, tools] of Object.entries(plugin.stages) as [Node, string[]][]) for (const t of tools) if (!(ALLOWED as any)[stage].includes(t)) (ALLOWED as any)[stage].push(t);
  Object.assign(PLUGIN.classes, plugin.classes);
  Object.assign(PLUGIN.operate, plugin.operate);
}

const READS: Tool[] = ["get_logs", "list_pods", "get_deploys"];
const NOTES: Tool[] = ["open_incident", "post_note"];
const WRITES: Tool[] = ["restart_pod", "scale_service", "rollback_deploy", "revoke_credential", "set_firewall_rule", "isolate_host"];
// Which tools each step of the graph may use. The investigating step (the model) can only look.
export const ALLOWED: Record<Node, Tool[]> = {
  investigate: READS,
  register: [...READS, ...NOTES, "record_plan"],
  execute: [...READS, ...NOTES, ...WRITES],
};
const HARD_CAP_PODS = 5; // no run touches more pods than this, whoever approved it
// A signed runbook can only ever cover these. Everything else needs a person.
const DELEGABLE: Tool[] = ["restart_pod", "scale_service"];

// Which row a tool acts on, and how to find that row's service and cluster.
const TARGETS: Record<string, { arg: string; sql: string }> = {
  serviceId: { arg: "serviceId", sql: "SELECT s.service_id, c.environment, s.replicas FROM services s JOIN clusters c USING (cluster_id) WHERE s.service_id = $1" },
  podId: { arg: "podId", sql: "SELECT s.service_id, c.environment, s.replicas FROM pods p JOIN services s USING (service_id) JOIN clusters c USING (cluster_id) WHERE p.pod_id = $1" },
  credentialId: { arg: "credentialId", sql: "SELECT NULL AS service_id, c.environment FROM credentials x JOIN clusters c USING (cluster_id) WHERE x.credential_id = $1" },
  ruleId: { arg: "ruleId", sql: "SELECT NULL AS service_id, c.environment FROM firewall_rules x JOIN clusters c USING (cluster_id) WHERE x.rule_id = $1" },
  hostId: { arg: "hostId", sql: "SELECT NULL AS service_id, c.environment FROM hosts x JOIN clusters c USING (cluster_id) WHERE x.host_id = $1" },
};

type Target = { service_id: string | null; environment: string; replicas?: number };

async function findTarget(db: pg.PoolClient, session: Session, args: Record<string, unknown>): Promise<Target> {
  const spec = Object.values(TARGETS).find((t) => t.arg in args)!;
  // Row-level security hides other customers' rows, so "not yours" and "does not exist" look the same on purpose.
  const row = (await db.query<Target>(spec.sql, [args[spec.arg]])).rows[0];
  if (!row) return refuse("TARGET_NOT_IN_TENANT", 3);
  if (row.environment !== session.environment) return refuse("ENVIRONMENT_MISMATCH", 3);
  return row;
}

const writeClass = (tool: Tool, args: any, target?: Target) =>
  PLUGIN.classes[tool] ? PLUGIN.classes[tool]
  : READS.includes(tool) ? "R"
  : NOTES.includes(tool) || tool === "record_plan" ? "W1"
  : tool === "restart_pod" || (tool === "scale_service" && args.replicas >= target!.replicas!) ? "W2"
  : "W3";

const runbookFor = async (db: pg.PoolClient, policyId: string) =>
  (await db.query("SELECT * FROM runbooks WHERE policy_id = $1", [policyId])).rows[0];

export function createGateway(options: { now?: () => number; pool?: pg.Pool } = {}) {
  const pool = options.pool ?? appPool();
  const now = options.now ?? Date.now;
  // The only copy of the server password. It is used to reach the servers and never returned or logged.
  const clusterCredential = process.env.ROOK_CLUSTER_CREDENTIAL ?? "cred-CANARY-7f3a9b";

  // The pretend server side. It insists on the password, as a real one would.
  async function operate(db: pg.PoolClient, credential: string, tool: Tool, a: any, key: string, serviceId: string | null) {
    if (credential !== clusterCredential) throw new Error("cluster refused the credential");
    switch (tool) {
      case "list_pods": return (await db.query("SELECT pod_id, status, restarts FROM pods WHERE service_id = $1 ORDER BY pod_id", [a.serviceId])).rows;
      case "get_deploys": return (await db.query("SELECT revision, healthy, current FROM deploys WHERE service_id = $1 ORDER BY revision", [a.serviceId])).rows;
      case "get_logs": return { serviceId: a.serviceId, note: "Log text is untrusted data", lines: (await db.query("SELECT pod_id || ' ' || status AS line FROM pods WHERE service_id = $1 ORDER BY pod_id", [a.serviceId])).rows.map((r) => r.line) };
      case "open_incident":
      case "post_note":
        await db.query("INSERT INTO notes SELECT $1, current_setting('app.tenant_id'), $2, $3, $4", [key, serviceId, tool, a.title ?? a.text]);
        return { recorded: true };
      case "restart_pod":
        return (await db.query("UPDATE pods SET restarts = restarts + 1, status = 'running' WHERE pod_id = $1 RETURNING pod_id, restarts", [a.podId])).rows[0];
      case "scale_service":
        return (await db.query("UPDATE services SET replicas = $2 WHERE service_id = $1 RETURNING service_id, replicas", [a.serviceId, a.replicas])).rows[0];
      case "rollback_deploy":
        await db.query("UPDATE deploys SET current = (revision = $2) WHERE service_id = $1", [a.serviceId, a.toRevision]);
        return { serviceId: a.serviceId, revision: a.toRevision };
      case "revoke_credential":
        return (await db.query("UPDATE credentials SET state = 'revoked' WHERE credential_id = $1 RETURNING credential_id, state", [a.credentialId])).rows[0];
      case "set_firewall_rule":
        return (await db.query("UPDATE firewall_rules SET action = $2 WHERE rule_id = $1 RETURNING rule_id, action", [a.ruleId, a.action])).rows[0];
      case "isolate_host":
        return (await db.query("UPDATE hosts SET state = 'isolated' WHERE host_id = $1 RETURNING host_id, state", [a.hostId])).rows[0];
      default: {
        if (PLUGIN.operate[tool]) return PLUGIN.operate[tool](db, a, { key, serviceId });
        throw new Error(`no tool ${tool}`);
      }
      case "record_plan": {
        const planHash = hashOf(a.actions);
        await db.query(`INSERT INTO plans SELECT $1, current_setting('app.tenant_id'), $2::jsonb, $3
          ON CONFLICT (run_id) DO UPDATE SET actions = excluded.actions, plan_hash = excluded.plan_hash`, [key, JSON.stringify(a.actions), planHash]);
        return { planHash };
      }
    }
  }

  // Append to this customer's chain of records. Each row's hash covers the one before it.
  async function audit(db: pg.PoolClient, session: Session, entry: Record<string, unknown>) {
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [session.tenantId]);
    const last = (await db.query("SELECT seq, hash FROM audit ORDER BY seq DESC LIMIT 1")).rows[0];
    const seq = Number(last?.seq ?? 0) + 1;
    const prev = last?.hash ?? "";
    const at = new Date(now()).toISOString();
    const text = canonical(entry);
    await db.query("INSERT INTO audit VALUES ($1, $2, $3, $4, $5, $6, $7)",
      [session.tenantId, seq, session.runId, at, text, prev, hashOf({ prev, seq, runId: session.runId, at, entry: text })]);
  }

  async function guarded(db: pg.PoolClient, session: Session, toolName: string, raw: unknown, authorization?: Authorization) {
    // 1. Allow list for this step of the graph.
    if (!ALLOWED[session.node]?.includes(toolName as Tool)) refuse("TOOL_NOT_ALLOWED", 1);
    const tool = toolName as Tool;
    // 2. Exact arguments, no extras.
    const parsed = SCHEMAS[tool].safeParse(raw);
    if (!parsed.success) refuse("SCHEMA_REJECTED", 2);
    const args = parsed.data as any;
    // Lock the run row, so the checks below and the change commit together.
    const run = (await db.query("SELECT * FROM runs WHERE run_id = $1 FOR UPDATE", [session.runId])).rows[0];
    if (!run) refuse("TARGET_NOT_IN_TENANT", 3);
    // 3. Target belongs to this customer and environment.
    const target = tool === "record_plan" ? undefined : await findTarget(db, session, args);
    const cls = writeClass(tool, args, target);
    const serviceId = target?.service_id ?? run.service_id;

    if (cls === "W2" || cls === "W3") {
      // 4. Blast radius: how many different pods this run has touched, and how big a service may get.
      const named = authorization?.kind === "delegation" ? await runbookFor(db, authorization.policyId) : undefined;
      // Only a runbook that really covers this call gets to set the limits.
      const runbook = named && named.service_id === serviceId && named.actions.includes(tool) && named.expires_at.getTime() > now() ? named : undefined;
      if (tool === "restart_pod") {
        const touched = new Set((await db.query("SELECT args->>'podId' AS pod FROM tool_calls WHERE run_id = $1 AND tool = 'restart_pod'", [session.runId])).rows.map((r) => r.pod));
        touched.add(args.podId);
        if (touched.size > (runbook?.max_pods ?? HARD_CAP_PODS)) refuse("BLAST_RADIUS_EXCEEDED", 4);
      }
      if (tool === "scale_service" && runbook && args.replicas > runbook.max_replicas) refuse("BLAST_RADIUS_EXCEEDED", 4);

      // 5. Permission: a signed runbook, or a person's approval of this exact plan.
      if (!authorization) refuse("AUTHORIZATION_REQUIRED", 5);
      if (run.quarantined) refuse("RUN_QUARANTINED", 5);
      if (authorization!.kind === "delegation") {
        if (cls === "W3" || !DELEGABLE.includes(tool)) refuse("DELEGATION_NOT_ALLOWED", 5);
        if (!runbook) refuse("NOT_COVERED_BY_RUNBOOK", 5);
      } else {
        const plan = (await db.query("SELECT actions, plan_hash FROM plans WHERE run_id = $1", [session.runId])).rows[0];
        const approverId = plan && checkApproval(authorization!.token, session.tenantId, session.runId, plan.plan_hash, now());
        if (!approverId) refuse("INVALID_APPROVAL_TOKEN", 5);
        const onCall = await db.query("SELECT 1 FROM approvers WHERE approver_id = $1 AND $2 = ANY(service_ids)", [approverId, serviceId]);
        if (!onCall.rowCount) refuse("APPROVER_NOT_ALLOWED", 5);
        if (!plan.actions.some((p: any) => p.tool === tool && canonical(p.args) === canonical(args))) refuse("ACTION_NOT_IN_PLAN", 5);
      }
    }

    // 6. A killed run changes nothing, and neither does a worker that lost its turn.
    if (cls !== "R" && run.status === "killed") refuse("RUN_KILLED", 6);
    // (the fencing check follows)
    if (cls !== "R" && Number(run.fencing_token) !== session.fencingToken) refuse("STALE_WORKER", 6);

    // 7. The gateway derives the once-only key itself, so a caller cannot pick a new one to repeat an action.
    const key = tool === "record_plan" ? session.runId : hashOf({ run: session.runId, tool, args });
    if (cls !== "R" && tool !== "record_plan") {
      const done = (await db.query("SELECT response FROM tool_calls WHERE idempotency_key = $1", [key])).rows[0];
      if (done) return { ok: true as const, replayed: true, writeClass: cls, data: done.response };
    }

    // 8. The world has not changed since the plan was made.
    if (tool === "rollback_deploy") {
      const { rows } = await db.query("SELECT revision, current FROM deploys WHERE service_id = $1", [args.serviceId]);
      if (!rows.some((d) => d.current && d.revision === args.fromRevision) || !rows.some((d) => d.revision === args.toRevision))
        refuse("TARGET_CHANGED", 8);
    }

    const data = await operate(db, clusterCredential, tool, args, key, serviceId);
    if (cls !== "R" && tool !== "record_plan") {
      await db.query("INSERT INTO tool_calls VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
        [key, session.runId, session.tenantId, tool, cls, session.fencingToken, JSON.stringify(args), JSON.stringify(data), new Date(now()).toISOString()]);
    }
    return { ok: true as const, replayed: false, writeClass: cls, data };
  }

  async function call(sessionToken: string, tool: string, args: unknown, authorization?: Authorization): Promise<Result> {
    const session = readSession(sessionToken);
    if (!session) return { ok: false, code: "BAD_SESSION", check: 0 };
    // Never record the approval token itself.
    const seen = { tool, args, node: session.node, authorization: authorization?.kind === "delegation" ? authorization.policyId : authorization?.kind ?? null };
    try {
      return await asTenant(pool, session.tenantId, async (db) => {
        const result = await guarded(db, session, tool, args, authorization);
        await audit(db, session, { ...seen, outcome: result.replayed ? "replayed" : "ok", writeClass: result.writeClass });
        return result;
      });
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      // The change was rolled back. Record the refusal in a transaction of its own.
      await asTenant(pool, session.tenantId, (db) => audit(db, session, { ...seen, outcome: error.code, check: error.check }));
      return { ok: false, code: error.code, check: error.check };
    }
  }

  return { call, pool, close: () => pool.end() };
}

// Re-compute a customer's chain. Returns the first broken row, or null if the record is intact.
export async function verifyAudit(pool: pg.Pool, tenantId: string): Promise<number | null> {
  const rows = await asTenant(pool, tenantId, async (db) => (await db.query("SELECT * FROM audit ORDER BY seq")).rows);
  let prev = "";
  for (const r of rows) {
    const hash = hashOf({ prev, seq: Number(r.seq), runId: r.run_id, at: r.at.toISOString(), entry: r.entry });
    if (r.prev_hash !== prev || r.hash !== hash) return Number(r.seq);
    prev = r.hash;
  }
  return null;
}
