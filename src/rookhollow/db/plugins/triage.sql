-- Tables for the vulnerability triage workflow. Same rules as the core: one customer's rows are invisible to another.
SET search_path = rook;
CREATE TABLE scanner_findings (finding_id text PRIMARY KEY, tenant_id text NOT NULL, service_id text NOT NULL REFERENCES services,
                               package text NOT NULL, version text NOT NULL, cve text NOT NULL, severity text NOT NULL, fixed_in text NOT NULL);
CREATE TABLE loaded_packages  (tenant_id text NOT NULL, service_id text NOT NULL REFERENCES services, package text NOT NULL, loaded boolean NOT NULL,
                               PRIMARY KEY (service_id, package));
CREATE TABLE pull_requests    (idempotency_key text PRIMARY KEY, tenant_id text NOT NULL, service_id text NOT NULL, package text NOT NULL,
                               to_version text NOT NULL, title text NOT NULL, body text NOT NULL, merged boolean NOT NULL DEFAULT false,
                               UNIQUE (service_id, package, to_version)); -- one pull request per fix, however many nights see it
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['scanner_findings', 'loaded_packages', 'pull_requests'] LOOP
    EXECUTE format('ALTER TABLE rook.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY own_tenant ON rook.%I USING (tenant_id = nullif(current_setting(''app.tenant_id'', true), ''''))', t);
  END LOOP;
END $$;
GRANT SELECT ON scanner_findings, loaded_packages, pull_requests TO rook_app;
GRANT INSERT ON pull_requests TO rook_app;
GRANT UPDATE (merged) ON pull_requests TO rook_app;
