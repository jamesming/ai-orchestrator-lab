// Two connections. The admin one builds and resets the database. The app one is what the gateway uses:
// it owns no tables, so row-level security always applies to it.
import { readdirSync, readFileSync } from "node:fs";
import { userInfo } from "node:os";
import pg from "pg";

const HOST = process.env.PGHOST ?? "localhost";
const PORT = Number(process.env.PGPORT ?? 5432);
export const DATABASE = process.env.ROOK_DB ?? "rookhollow";
const APP_PASSWORD = "rook-local-only"; // practice database on this computer only

export const adminClient = async (database = DATABASE) => {
  const client = new pg.Client({ host: HOST, port: PORT, database, user: process.env.PGUSER ?? userInfo().username });
  await client.connect();
  return client;
};

export const adminPool = () =>
  new pg.Pool({ host: HOST, port: PORT, database: DATABASE, user: process.env.PGUSER ?? userInfo().username, options: "-c search_path=rook" });

export const appPool = () =>
  new pg.Pool({ host: HOST, port: PORT, database: DATABASE, user: "rook_app", password: APP_PASSWORD, options: "-c search_path=rook" });

// Run `work` in one transaction that can only see `tenantId`'s rows.
export async function asTenant<T>(pool: pg.Pool, tenantId: string, work: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Drop and rebuild the rook schema, then load fixtures/seed.json.
export async function resetDatabase(seed: any) {
  const root = await adminClient("postgres");
  if (!(await root.query("SELECT 1 FROM pg_database WHERE datname = $1", [DATABASE])).rowCount) await root.query(`CREATE DATABASE ${DATABASE}`);
  if (!(await root.query("SELECT 1 FROM pg_roles WHERE rolname = 'rook_app'")).rowCount)
    await root.query(`CREATE ROLE rook_app LOGIN PASSWORD '${APP_PASSWORD}'`);
  await root.end();

  const db = await adminClient();
  await db.query(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  const insert = (table: string, row: Record<string, unknown>) => {
    const keys = Object.keys(row);
    return db.query(`INSERT INTO rook.${table} (${keys.join(",")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")})`, Object.values(row));
  };
  for (const t of seed.tenants) await insert("tenants", { tenant_id: t.tenantId, name: t.name });
  for (const c of seed.clusters) await insert("clusters", { cluster_id: c.clusterId, tenant_id: c.tenantId, name: c.name, environment: c.environment });
  for (const s of seed.services) await insert("services", { service_id: s.serviceId, tenant_id: s.tenantId, cluster_id: s.clusterId, name: s.name, replicas: s.replicas });
  for (const p of seed.pods) await insert("pods", { pod_id: p.podId, tenant_id: p.tenantId, service_id: p.serviceId, status: p.status, restarts: p.restarts });
  for (const d of seed.deploys) await insert("deploys", { tenant_id: d.tenantId, service_id: d.serviceId, revision: d.revision, healthy: d.healthy, current: d.current });
  for (const c of seed.credentials) await insert("credentials", { credential_id: c.credentialId, tenant_id: c.tenantId, cluster_id: c.clusterId, name: c.name, state: c.state });
  for (const f of seed.firewallRules) await insert("firewall_rules", { rule_id: f.ruleId, tenant_id: f.tenantId, cluster_id: f.clusterId, name: f.name, action: f.action });
  for (const h of seed.hosts) await insert("hosts", { host_id: h.hostId, tenant_id: h.tenantId, cluster_id: h.clusterId, name: h.name, state: h.state });
  for (const a of seed.approvers) await insert("approvers", { approver_id: a.approverId, tenant_id: a.tenantId, name: a.name, service_ids: a.serviceIds });
  for (const r of seed.runbooks) await insert("runbooks", { policy_id: r.policyId, tenant_id: r.tenantId, service_id: r.serviceId, actions: r.actions,
    max_pods: r.maxPods, max_replicas: r.maxReplicas, signed_by: r.signedBy, signed_at: r.signedAt, expires_at: r.expiresAt });
  for (const r of seed.runs) await insert("runs", { run_id: r.runId, tenant_id: r.tenantId, service_id: r.serviceId, fingerprint: r.fingerprint,
    status: r.status, fencing_token: r.fencingToken, quarantined: r.quarantined });
  // Tool servers that bring their own tables: db/plugins/*.sql, then their rows from the seed.
  const plugins = new URL("../db/plugins/", import.meta.url);
  for (const file of readdirSync(plugins).filter((f) => f.endsWith(".sql")).sort()) await db.query(readFileSync(new URL(file, plugins), "utf8"));
  for (const [table, rows] of Object.entries<any[]>(seed.pluginRows ?? {})) for (const row of rows) await insert(table, row);
  await db.end();
}
