-- ============ rights management system (rights-mcp reads; W1 tools write holds/discrepancies) ============
CREATE TABLE titles (
  title_id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, year INTEGER, tier TEXT CHECK (tier IN ('A','B','C')),
  genre TEXT, director TEXT, runtime_min INTEGER, poster_path TEXT, is_demo_case_title INTEGER NOT NULL DEFAULT 0);
CREATE TABLE rights_in (            -- what Larkmoor holds. expiry NULL = perpetual (owned outright)
  title_id TEXT PRIMARY KEY REFERENCES titles, chain TEXT CHECK (chain IN ('OWN','ACQUIRED')), licensor TEXT,
  territory TEXT NOT NULL DEFAULT 'WORLDWIDE', media TEXT NOT NULL, expiry TEXT, source_doc_id TEXT,
  last_reconciled_with_clm TEXT);   -- when an avails analyst last compared this record with CLM
CREATE TABLE territory_exceptions ( -- a territory/media whose rights end earlier than rights_in.expiry
  title_id TEXT REFERENCES titles, territory TEXT, media TEXT /* JSON array */, expiry TEXT, source_doc_id TEXT);
CREATE TABLE restrictions (         -- e.g. a song not cleared in a territory. T-112 is MISSING on purpose.
  restriction_id INTEGER PRIMARY KEY, title_id TEXT REFERENCES titles, type TEXT, cue TEXT,
  excluded_territories TEXT /* JSON array */, source_doc_id TEXT);
CREATE TABLE out_licenses (         -- rights Larkmoor has already granted to others
  out_license_id TEXT PRIMARY KEY, title_id TEXT REFERENCES titles, licensee TEXT, territory TEXT,
  media TEXT /* JSON */, exclusive INTEGER, start_date TEXT, end_date TEXT, holdback_media TEXT /* JSON */);
CREATE TABLE avails_holds (
  hold_id TEXT PRIMARY KEY, deal_id TEXT, title_id TEXT, territory TEXT, media TEXT, start_date TEXT, end_date TEXT,
  status TEXT CHECK (status IN ('HELD','RELEASED','CONVERTED')), created_at TEXT);
CREATE TABLE avails_discrepancies ( -- rights.flag_avails_discrepancy writes here
  ticket_id TEXT PRIMARY KEY, title_id TEXT, found_in_doc TEXT, detail TEXT, status TEXT, created_at TEXT);
CREATE TABLE grants (               -- rights.grant_license: one row per granted title line
  grant_id TEXT PRIMARY KEY, deal_id TEXT, title_id TEXT, territory TEXT, media TEXT, exclusive INTEGER,
  start_date TEXT, end_date TEXT, authorization_kind TEXT, idempotency_key TEXT, created_at TEXT);

-- ============ contract repository index (CLM) ============
CREATE TABLE clm_documents (
  doc_id TEXT PRIMARY KEY, doc_type TEXT, status TEXT CHECK (status IN ('EXECUTED','DRAFT')), doc_title TEXT,
  title_ids TEXT /* JSON */, counterparty TEXT, dated TEXT, pdf_path TEXT, file_sha256 TEXT);

-- ============ deal desk (deals-mcp) ============
CREATE TABLE licensees (
  licensee_id TEXT PRIMARY KEY, name TEXT, home_territory TEXT, mla_id TEXT, credit_limit REAL, contact_on_file TEXT);
CREATE TABLE licensee_domains (licensee_id TEXT REFERENCES licensees, domain TEXT, PRIMARY KEY (licensee_id, domain));
CREATE TABLE rate_card_tiers (tier TEXT PRIMARY KEY, media TEXT, annual_fee_usd REAL);
CREATE TABLE territory_factors (territory TEXT PRIMARY KEY, factor REAL, description TEXT);
CREATE TABLE rate_card_params (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE delegation_policy (policy_id TEXT, rule_key TEXT, rule_value TEXT, PRIMARY KEY (policy_id, rule_key));
CREATE TABLE license_templates (template_id TEXT PRIMARY KEY, version TEXT, media TEXT, path TEXT, approved INTEGER);
CREATE TABLE deals (
  deal_id TEXT PRIMARY KEY, licensee_id TEXT REFERENCES licensees, request_ref TEXT, thread_id TEXT, territory TEXT, media TEXT,
  exclusive INTEGER, window_start TEXT, window_end TEXT, rate_card_total REAL, discount_pct REAL, license_fee_total REAL,
  schedule_hash TEXT, risk_tier TEXT, tier_reasons TEXT /* JSON */, security_flags TEXT /* JSON */, quarantined INTEGER DEFAULT 0,
  status TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE deal_lines (
  deal_id TEXT REFERENCES deals, title_id TEXT, status TEXT CHECK (status IN ('OFFERED','CARVED_OUT','CONFLICT')),
  window_start TEXT, window_end TEXT, months INTEGER, rate_card_fee REAL, fee REAL, reason TEXT, citations TEXT /* JSON */,
  PRIMARY KEY (deal_id, title_id));
CREATE TABLE decision_packets (deal_id TEXT, packet_hash TEXT PRIMARY KEY, packet_json TEXT, created_at TEXT);
CREATE TABLE approvals (deal_id TEXT, approver TEXT, role TEXT, decision TEXT, token_hash TEXT, decided_at TEXT);
CREATE TABLE license_agreements (envelope_id TEXT PRIMARY KEY, deal_id TEXT UNIQUE, template_id TEXT, status TEXT, idempotency_key TEXT, issued_at TEXT);
CREATE TABLE revenue_ledger (       -- ERP: one row per title line booked
  entry_id TEXT PRIMARY KEY, deal_id TEXT, title_id TEXT, licensee_id TEXT, amount_usd REAL, recognize_from TEXT, recognize_to TEXT,
  idempotency_key TEXT, booked_at TEXT);

-- ============ comms + platform ============
CREATE TABLE notices (notice_id TEXT PRIMARY KEY, deal_id TEXT, template TEXT, to_address TEXT, idempotency_key TEXT, sent_at TEXT);
CREATE TABLE slack_posts (post_id TEXT PRIMARY KEY, channel TEXT, text TEXT, idempotency_key TEXT, posted_at TEXT);
CREATE TABLE idempotency_keys (idempotency_key TEXT PRIMARY KEY, tool TEXT, response_json TEXT, created_at TEXT);
CREATE TABLE audit_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, deal_id TEXT, node TEXT, tool TEXT, write_class TEXT,
  idempotency_key TEXT, replayed INTEGER, prompt_version TEXT, detail TEXT, at TEXT);

-- ============ handy views for exploring ============
CREATE VIEW v_avails AS
  SELECT t.title_id, t.name, t.tier, r.chain, r.licensor, COALESCE(r.expiry, 'perpetual') AS rights_in_expiry, r.last_reconciled_with_clm,
         (SELECT json_group_array(json_object('territory', e.territory, 'media', json(e.media), 'expiry', e.expiry))
            FROM territory_exceptions e WHERE e.title_id = t.title_id) AS exceptions,
         (SELECT json_group_array(json_object('cue', x.cue, 'excluded', json(x.excluded_territories)))
            FROM restrictions x WHERE x.title_id = t.title_id) AS restrictions,
         (SELECT COUNT(*) FROM out_licenses o WHERE o.title_id = t.title_id) AS out_license_count
  FROM titles t JOIN rights_in r USING (title_id);
CREATE VIEW v_rights_documents AS
  SELECT t.title_id, t.name, d.doc_id, d.doc_type, d.status, d.dated, d.pdf_path
  FROM titles t JOIN clm_documents d ON EXISTS (SELECT 1 FROM json_each(d.title_ids) j WHERE j.value = t.title_id);
