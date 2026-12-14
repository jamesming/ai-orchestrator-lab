CREATE TABLE skus (sku TEXT PRIMARY KEY, name TEXT, unit_value REAL, low_c REAL, high_c REAL, budget_hours REAL, is_case_sku INTEGER);
CREATE TABLE customers (customer_id TEXT PRIMARY KEY, name TEXT, service_fee_credit_on_loss INTEGER, is_case_customer INTEGER);
CREATE TABLE carriers (carrier_id TEXT PRIMARY KEY, name TEXT);
CREATE TABLE carrier_domains (carrier_id TEXT, domain TEXT, PRIMARY KEY (carrier_id, domain));   -- the ONLY verified sender domains
CREATE TABLE contracts (contract_id TEXT PRIMARY KEY, carrier_id TEXT, sla_event_minutes INTEGER, sla_amount REAL, liability_cap REAL, claim_window_days INTEGER);
CREATE TABLE loggers (logger_id TEXT PRIMARY KEY, cert_id TEXT, cert_valid_through TEXT, offset_c REAL);  -- the only source of a calibration offset
CREATE TABLE shipments (shipment_id TEXT PRIMARY KEY, sku TEXT, units INTEGER, lot TEXT, customer_id TEXT, service_fee REAL,
                        prior_excursion_hours REAL, logger_id TEXT, carrier_id TEXT, origin_dc TEXT, first_reading TEXT, is_case_shipment INTEGER);
CREATE TABLE custody_scans (shipment_id TEXT, seq INTEGER, custodian TEXT, from_ts TEXT, to_ts TEXT, scan_event TEXT, PRIMARY KEY (shipment_id, seq));
CREATE TABLE delegation_policy (policy_id TEXT PRIMARY KEY, sop TEXT, signed_by TEXT, consumed_pct_max REAL, max_chargeback REAL, max_customer_credit REAL);
-- operational tables: EMPTY until the agent's tools write to them
CREATE TABLE excursion_state (shipment_id TEXT PRIMARY KEY, analysis_json TEXT, security_flags TEXT, quarantine INTEGER, registered_at TEXT);
CREATE TABLE lot_status (lot TEXT PRIMARY KEY, status TEXT, updated_at TEXT);          -- HOLD, RELEASED, DESTROYED
CREATE TABLE dispositions (disposition_id INTEGER PRIMARY KEY AUTOINCREMENT, shipment_id TEXT, lot TEXT, disposition TEXT, authorization TEXT, idempotency_key TEXT, at TEXT);
CREATE TABLE deviations (deviation_id TEXT PRIMARY KEY, shipment_id TEXT, kind TEXT, opened_at TEXT);
CREATE TABLE chargebacks (shipment_id TEXT, amount REAL, idempotency_key TEXT, at TEXT);
CREATE TABLE claims (shipment_id TEXT, amount REAL, idempotency_key TEXT, at TEXT);
CREATE TABLE credits (shipment_id TEXT, amount REAL, idempotency_key TEXT, at TEXT);
CREATE TABLE replacements (hold_id TEXT PRIMARY KEY, shipment_id TEXT, ship_date TEXT, status TEXT);
CREATE TABLE decision_packets (shipment_id TEXT, packet_hash TEXT, packet_json TEXT, at TEXT);
CREATE TABLE notifications (shipment_id TEXT, template TEXT, idempotency_key TEXT, at TEXT);
CREATE TABLE slack_posts (channel TEXT, text TEXT, idempotency_key TEXT, at TEXT);
CREATE TABLE logger_locks (logger_id TEXT, shipment_id TEXT, sha256 TEXT, at TEXT);
CREATE TABLE idempotency_keys (idempotency_key TEXT PRIMARY KEY, tool TEXT, response_json TEXT, at TEXT);
CREATE TABLE audit_log (at TEXT, actor TEXT, action TEXT, detail TEXT);
CREATE VIEW v_open_lots AS SELECT s.lot, s.shipment_id, s.sku, s.units, COALESCE(l.status, 'IN_QUARANTINE_PENDING_REVIEW') AS status
  FROM shipments s LEFT JOIN lot_status l ON l.lot = s.lot;
