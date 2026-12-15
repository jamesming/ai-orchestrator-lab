-- Rookhollow: the pretend servers and the permission ledger, in one Postgres schema.
-- Every table holds one tenant's rows apart from the others with row-level security.
DROP SCHEMA IF EXISTS rook CASCADE;
CREATE SCHEMA rook;
SET search_path = rook;

CREATE TABLE tenants  (tenant_id text PRIMARY KEY, name text NOT NULL);
CREATE TABLE clusters (cluster_id text PRIMARY KEY, tenant_id text NOT NULL, name text NOT NULL, environment text NOT NULL);
CREATE TABLE services (service_id text PRIMARY KEY, tenant_id text NOT NULL, cluster_id text NOT NULL REFERENCES clusters,
                       name text NOT NULL, replicas int NOT NULL);
CREATE TABLE pods     (pod_id text PRIMARY KEY, tenant_id text NOT NULL, service_id text NOT NULL REFERENCES services,
                       status text NOT NULL, restarts int NOT NULL);
CREATE TABLE deploys  (tenant_id text NOT NULL, service_id text NOT NULL REFERENCES services, revision int NOT NULL,
                       healthy boolean NOT NULL, current boolean NOT NULL, PRIMARY KEY (service_id, revision));
CREATE TABLE credentials    (credential_id text PRIMARY KEY, tenant_id text NOT NULL, cluster_id text NOT NULL REFERENCES clusters, name text NOT NULL, state text NOT NULL);
CREATE TABLE firewall_rules (rule_id text PRIMARY KEY, tenant_id text NOT NULL, cluster_id text NOT NULL REFERENCES clusters, name text NOT NULL, action text NOT NULL);
CREATE TABLE hosts          (host_id text PRIMARY KEY, tenant_id text NOT NULL, cluster_id text NOT NULL REFERENCES clusters, name text NOT NULL, state text NOT NULL);

CREATE TABLE approvers (approver_id text NOT NULL, tenant_id text NOT NULL, name text NOT NULL, service_ids text[] NOT NULL,
                        PRIMARY KEY (tenant_id, approver_id));
CREATE TABLE runbooks  (policy_id text PRIMARY KEY, tenant_id text NOT NULL, service_id text NOT NULL REFERENCES services,
                        actions text[] NOT NULL, max_pods int NOT NULL, max_replicas int NOT NULL, signed_by text NOT NULL,
                        signed_at timestamptz NOT NULL, expires_at timestamptz NOT NULL);
CREATE TABLE runs (
  run_id        text PRIMARY KEY,
  tenant_id     text NOT NULL,
  service_id    text NOT NULL REFERENCES services,
  fingerprint   text NOT NULL,
  status        text NOT NULL CHECK (status IN ('queued','running','waiting_approval','done','escalated','killed')),
  fencing_token bigint NOT NULL,
  quarantined   boolean NOT NULL DEFAULT false,
  -- The queue: a run is a job. The control plane (never the graph's database role) writes these.
  payload       jsonb,
  lease_owner   text,
  lease_expires timestamptz,
  attempts      int NOT NULL DEFAULT 0,
  packet        jsonb,   -- what a waiting run is showing its approver
  answer        jsonb,   -- the approver's answer, waiting for a worker to resume with it
  final_status  text
);
CREATE SEQUENCE run_seq START 1001;
CREATE TABLE controls (tenant_id text PRIMARY KEY, paused boolean NOT NULL DEFAULT false);
CREATE UNIQUE INDEX one_open_run ON runs (tenant_id, fingerprint) WHERE status IN ('queued','running','waiting_approval');

CREATE TABLE plans (run_id text PRIMARY KEY REFERENCES runs, tenant_id text NOT NULL, actions jsonb NOT NULL, plan_hash text NOT NULL);
CREATE TABLE tool_calls (
  idempotency_key text PRIMARY KEY,
  run_id          text NOT NULL REFERENCES runs,
  tenant_id       text NOT NULL,
  tool            text NOT NULL,
  write_class     text NOT NULL,
  fencing_token   bigint NOT NULL,
  args            jsonb NOT NULL,
  response        jsonb NOT NULL,
  created_at      timestamptz NOT NULL
);
CREATE TABLE notes (idempotency_key text PRIMARY KEY, tenant_id text NOT NULL, service_id text NOT NULL, kind text NOT NULL, text text NOT NULL);
CREATE TABLE audit (
  tenant_id text NOT NULL, seq bigint NOT NULL, run_id text NOT NULL, at timestamptz NOT NULL,
  entry text NOT NULL, prev_hash text NOT NULL, hash text NOT NULL, PRIMARY KEY (tenant_id, seq)
);

-- The application role owns nothing, so it cannot skip the policies.
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'rook' LOOP
    EXECUTE format('ALTER TABLE rook.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY own_tenant ON rook.%I USING (tenant_id = nullif(current_setting(''app.tenant_id'', true), ''''))', t);
  END LOOP;
END $$;

GRANT USAGE ON SCHEMA rook TO rook_app;
GRANT SELECT ON ALL TABLES IN SCHEMA rook TO rook_app;
GRANT UPDATE ON services, pods, deploys, credentials, firewall_rules, hosts, plans TO rook_app;
GRANT UPDATE (status) ON runs TO rook_app; -- enough to lock the row; quarantine and the fencing token stay out of reach
GRANT INSERT ON plans, tool_calls, notes, audit TO rook_app;
-- No UPDATE or DELETE on audit: the application can add to the record but never change it.
