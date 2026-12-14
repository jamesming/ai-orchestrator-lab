-- ============ firm + people ============
CREATE TABLE firm (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE timekeepers (
  timekeeper_id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, class TEXT CHECK (class IN ('PARTNER','ASSOCIATE','PARALEGAL')),
  standard_rate REAL NOT NULL, office TEXT, is_case_timekeeper INTEGER NOT NULL DEFAULT 0);

-- ============ clients, verified OCGs and portals ============
CREATE TABLE clients (client_id TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT NOT NULL UNIQUE, industry TEXT, is_case_client INTEGER NOT NULL DEFAULT 0);
CREATE TABLE client_domains (client_id TEXT REFERENCES clients, domain TEXT, PRIMARY KEY (client_id, domain));
CREATE TABLE client_contacts (      -- the contact ON FILE: the only address a courtesy copy or budget request may go to
  client_id TEXT PRIMARY KEY REFERENCES clients, name TEXT, title TEXT, email TEXT, phone TEXT);
CREATE TABLE client_portals (       -- read ONLY inside ebilling-mcp. No tool takes a URL; the endpoint comes from here.
  client_id TEXT PRIMARY KEY REFERENCES clients, portal_name TEXT, endpoint_id TEXT UNIQUE, endpoint_url TEXT, ledes_format TEXT);
CREATE TABLE ocgs (
  ocg_id TEXT PRIMARY KEY, client_id TEXT REFERENCES clients, status TEXT CHECK (status IN ('VERIFIED','SUPERSEDED')),
  verified_by TEXT, effective TEXT, superseded_by TEXT, increment REAL, block_billing_prohibited INTEGER, block_billing_definition TEXT,
  internal_conferences_billable INTEGER, max_hours_per_day REAL, expense_preapproval_over REAL, allows_auto_submit INTEGER,
  pdf_path TEXT, file_sha256 TEXT);
CREATE UNIQUE INDEX one_verified_ocg_per_client ON ocgs (client_id) WHERE status = 'VERIFIED';
CREATE TABLE ocg_rate_caps (ocg_id TEXT REFERENCES ocgs, timekeeper_class TEXT, cap REAL, PRIMARY KEY (ocg_id, timekeeper_class));
CREATE TABLE utbms_codes (code TEXT PRIMARY KEY, description TEXT, kind TEXT CHECK (kind IN ('TASK','EXPENSE')));
CREATE TABLE billing_policy (policy_id TEXT, rule_key TEXT, rule_value TEXT, PRIMARY KEY (policy_id, rule_key));

-- ============ matters and the November pre-bills (system of record) ============
CREATE TABLE matters (
  matter_id TEXT PRIMARY KEY, client_id TEXT REFERENCES clients, name TEXT, billing_partner TEXT REFERENCES timekeepers,
  responsible_attorney TEXT REFERENCES timekeepers, opened_on TEXT, status TEXT, is_case_matter INTEGER NOT NULL DEFAULT 0);
CREATE TABLE matter_budgets (matter_id TEXT PRIMARY KEY REFERENCES matters, budget_remaining REAL, as_of TEXT);
CREATE TABLE prebills (
  prebill_id TEXT PRIMARY KEY, matter_id TEXT REFERENCES matters, period TEXT, status TEXT, generated_at TEXT, is_case_prebill INTEGER NOT NULL DEFAULT 0);
CREATE TABLE time_entries (
  prebill_id TEXT REFERENCES prebills, entry_id TEXT, entry_date TEXT, timekeeper_id TEXT REFERENCES timekeepers, hours REAL,
  utbms TEXT REFERENCES utbms_codes, narrative TEXT, PRIMARY KEY (prebill_id, entry_id));
CREATE TABLE expenses (
  prebill_id TEXT REFERENCES prebills, entry_id TEXT, entry_date TEXT, utbms TEXT REFERENCES utbms_codes, amount REAL, narrative TEXT,
  receipt TEXT, preapproved INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (prebill_id, entry_id));

-- ============ written by the agent (empty at build) ============
CREATE TABLE invoices (
  prebill_id TEXT PRIMARY KEY REFERENCES prebills, matter_id TEXT, invoice_number TEXT UNIQUE, fees REAL, expenses REAL, total REAL,
  contracted_value REAL, write_off REAL, invoice_hash TEXT, ocg_id TEXT, risk_tier TEXT, tier_reasons TEXT /* JSON */,
  security_flags TEXT /* JSON */, quarantined INTEGER NOT NULL DEFAULT 0, status TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE invoice_lines (
  prebill_id TEXT REFERENCES invoices, line_no INTEGER, entry_id TEXT, source_entry_id TEXT, timekeeper_id TEXT, hours REAL, rate REAL,
  amount REAL, no_charge INTEGER, reason TEXT, utbms TEXT, narrative TEXT, PRIMARY KEY (prebill_id, line_no));
CREATE TABLE decision_packets (prebill_id TEXT, packet_hash TEXT PRIMARY KEY, packet_json TEXT, created_at TEXT);
CREATE TABLE approvals (prebill_id TEXT, approver TEXT, decision TEXT, option_id TEXT, packet_hash TEXT, decided_at TEXT);
CREATE TABLE portal_submissions (   -- one row = one invoice in a CLIENT's portal. UNIQUE(prebill_id): never two.
  submission_id TEXT PRIMARY KEY, prebill_id TEXT UNIQUE REFERENCES invoices, invoice_number TEXT, endpoint_id TEXT,
  ledes_sha256 TEXT, status TEXT, idempotency_key TEXT, submitted_at TEXT);
CREATE TABLE client_emails (email_id TEXT PRIMARY KEY, prebill_id TEXT, kind TEXT CHECK (kind IN ('COURTESY_COPY','BUDGET_REQUEST')),
  to_address TEXT, amount REAL, idempotency_key TEXT, sent_at TEXT);
CREATE TABLE slack_posts (post_id TEXT PRIMARY KEY, channel TEXT, text TEXT, idempotency_key TEXT, posted_at TEXT);
CREATE TABLE idempotency_keys (idempotency_key TEXT PRIMARY KEY, tool TEXT, response_json TEXT, created_at TEXT);
CREATE TABLE audit_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, prebill_id TEXT, node TEXT, tool TEXT, write_class TEXT,
  idempotency_key TEXT, replayed INTEGER, detail TEXT, at TEXT);

-- ============ handy views ============
CREATE VIEW v_prebill AS
  SELECT p.prebill_id, m.matter_id, m.name AS matter, c.client_id, c.name AS client, e.entry_id, e.entry_date, e.timekeeper_id,
         t.name AS timekeeper, t.class, e.hours, t.standard_rate, e.utbms, e.narrative
  FROM prebills p JOIN matters m USING (matter_id) JOIN clients c USING (client_id)
  JOIN time_entries e USING (prebill_id) JOIN timekeepers t USING (timekeeper_id);
CREATE VIEW v_verified_ocg AS
  SELECT o.*, (SELECT json_group_object(timekeeper_class, cap) FROM ocg_rate_caps r WHERE r.ocg_id = o.ocg_id) AS rate_caps
  FROM ocgs o WHERE o.status = 'VERIFIED';
CREATE VIEW v_daily_hours AS
  SELECT timekeeper_id, entry_date, ROUND(SUM(hours), 1) AS hours FROM time_entries GROUP BY timekeeper_id, entry_date;
