// The job queue and the controls around it: ingress (dedupe), leases, fencing tokens, approvals, pause, kill, drain.
// This is the control plane. It uses the admin connection and never calls a model. The graph's database role cannot
// touch any of these columns, so a worker cannot extend its own lease, raise its own fencing token, or lift a lock.
import type pg from "pg";
import { mintApproval } from "./tokens.js";

export type Job = {
  run_id: string; tenant_id: string; service_id: string; environment: "prod" | "staging"; payload: { caseId?: string; workflow?: string; input?: Record<string, unknown> };
  fencing_token: number; attempts: number; resume_answer: any | null;
};

export const createQueue = (pool: pg.Pool) => {
  const one = async (sql: string, values: unknown[] = []) => (await pool.query(sql, values)).rows[0];

  return {
    /** An alert arrives. 200 alerts for one fault open one run: the database refuses a second open run with the same fingerprint. */
    async ingest(alert: { serviceId: string; name: string }, payload: { caseId?: string; workflow?: string; input?: Record<string, unknown> }) {
      const svc = await one("SELECT tenant_id FROM services WHERE service_id = $1", [alert.serviceId]);
      if (!svc) return { runId: null, deduped: false, rejected: "UNKNOWN_SERVICE" as const };
      const fingerprint = `${alert.serviceId}:${alert.name}`;
      const made = await one(
        `INSERT INTO runs (run_id, tenant_id, service_id, fingerprint, status, fencing_token, payload)
         VALUES ('run-' || nextval('run_seq'), $1, $2, $3, 'queued', 0, $4)
         ON CONFLICT (tenant_id, fingerprint) WHERE status IN ('queued','running','waiting_approval') DO NOTHING RETURNING run_id`,
        [svc.tenant_id, alert.serviceId, fingerprint, JSON.stringify(payload)]);
      if (made) return { runId: made.run_id as string, deduped: false };
      const open = await one("SELECT run_id FROM runs WHERE tenant_id = $1 AND fingerprint = $2 AND status IN ('queued','running','waiting_approval')", [svc.tenant_id, fingerprint]);
      return { runId: open.run_id as string, deduped: true };
    },

    /**
     * Take the next job. SKIP LOCKED means two workers asking at once get different jobs, never the same one.
     * A job whose lease ran out is up for grabs again. Taking a job raises its fencing token, so the old holder's writes are refused.
     */
    async claim(workerId: string, now: number, leaseMs: number): Promise<Job | null> {
      return (await one(
        `WITH pick AS (
           SELECT r.run_id, r.answer FROM runs r
           WHERE (r.status = 'queued' OR (r.status = 'running' AND r.lease_expires < to_timestamp($2 / 1000.0)))
             AND NOT EXISTS (SELECT 1 FROM controls c WHERE c.paused AND c.tenant_id IN (r.tenant_id, '*'))
           ORDER BY r.run_id FOR UPDATE SKIP LOCKED LIMIT 1)
         UPDATE runs r SET status = 'running', lease_owner = $1, lease_expires = to_timestamp(($2 + $3) / 1000.0),
                fencing_token = r.fencing_token + 1, attempts = r.attempts + 1, answer = NULL, packet = NULL
         FROM pick, services s, clusters c
         WHERE r.run_id = pick.run_id AND s.service_id = r.service_id AND c.cluster_id = s.cluster_id
         RETURNING r.run_id, r.tenant_id, r.service_id, c.environment, r.payload, r.fencing_token::int AS fencing_token, r.attempts, pick.answer AS resume_answer`,
        [workerId, now, leaseMs])) ?? null;
    },

    /** Only the current holder of the lease can finish a run. */
    async finish(runId: string, workerId: string, status: "done" | "escalated", finalStatus: string) {
      const r = await pool.query("UPDATE runs SET status = $3, final_status = $4, lease_owner = NULL, lease_expires = NULL WHERE run_id = $1 AND lease_owner = $2 AND status = 'running'", [runId, workerId, status, finalStatus]);
      return r.rowCount === 1;
    },

    /** The graph paused for a person: park the run and show the approver what it is asking. */
    async park(runId: string, workerId: string, packet: unknown) {
      const r = await pool.query("UPDATE runs SET status = 'waiting_approval', packet = $3, lease_owner = NULL, lease_expires = NULL WHERE run_id = $1 AND lease_owner = $2 AND status = 'running'", [runId, workerId, JSON.stringify(packet)]);
      return r.rowCount === 1;
    },

    /** The approval service. It signs a token for the exact plan the run is showing, then queues the run to resume with it. */
    async approve(runId: string, approverId: string, now: number, options: { expired?: boolean } = {}) {
      const run = await one("SELECT tenant_id, packet FROM runs WHERE run_id = $1 AND status = 'waiting_approval'", [runId]);
      if (!run) return false;
      const token = mintApproval({ tenantId: run.tenant_id, approverId, runId, planHash: run.packet.planHash, expiresAt: now + (options.expired ? -1 : 3600_000) });
      return this.answer(runId, { decision: "approve", by: approverId, token });
    },
    async answer(runId: string, answer: unknown) {
      const r = await pool.query("UPDATE runs SET status = 'queued', answer = $2 WHERE run_id = $1 AND status = 'waiting_approval'", [runId, JSON.stringify(answer)]);
      return r.rowCount === 1;
    },

    /** The kill switch for one run. The gateway refuses its writes from then on (RUN_KILLED). */
    async kill(runId: string) {
      const r = await pool.query("UPDATE runs SET status = 'killed', lease_owner = NULL, lease_expires = NULL, final_status = 'KILLED' WHERE run_id = $1 AND status IN ('queued','running','waiting_approval')", [runId]);
      return r.rowCount === 1;
    },
    /** Pause one customer, or '*' for everyone (drain: running jobs finish, nothing new starts). */
    async pause(tenantId: string, paused = true) {
      await pool.query("INSERT INTO controls VALUES ($1, $2) ON CONFLICT (tenant_id) DO UPDATE SET paused = $2", [tenantId, paused]);
    },

    async list() {
      return (await pool.query(`SELECT run_id, tenant_id, service_id, fingerprint, status, fencing_token::int, attempts, lease_owner, final_status, packet, payload
                                FROM runs WHERE run_id >= 'run-1001' ORDER BY run_id`)).rows;
    },
    async controls() { return (await pool.query("SELECT tenant_id, paused FROM controls ORDER BY tenant_id")).rows as { tenant_id: string; paused: boolean }[]; },
  };
};
export type Queue = ReturnType<typeof createQueue>;
