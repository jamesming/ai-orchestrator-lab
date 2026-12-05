"""Build fixtures/db/larkmoor.sqlite: the systems of record that rights-mcp and deals-mcp sit on.

Reference tables are built from seed.json (case titles) + filler_catalog.json (the rest of the library).
Operational tables (deals, holds, grants, revenue, audit, idempotency) start EMPTY: the agent writes them.

The deliberate defect: T-112 (The Orchard Thieves) has NO restriction row, although executed amendment
SYNC-1190-A1 excludes Germany. That's the "avails system lags the contracts" failure from SPEC section 1, and
the reason the agent reads the contract index as well as this database.
"""
import json, os, sqlite3
from common import *

SCHEMA = """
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
"""


def main(root):
    init(root)
    seed = load_seed()
    filler = json.load(open(p("fixtures", "clm", "filler_catalog.json")))
    registry = json.load(open(p("fixtures", "clm", "clm_registry.json")))
    path = p("fixtures", "db", "larkmoor.sqlite")
    ensure_dir(os.path.dirname(path))
    if os.path.exists(path): os.remove(path)
    wt(p("fixtures", "db", "schema.sql"), SCHEMA.strip() + "\n")
    db = sqlite3.connect(path); db.executescript(SCHEMA)
    J = json.dumps
    src_doc = {}   # title -> its rights document
    for r in registry:
        if r["docType"] in ("CHAIN_OF_TITLE", "RIGHTS_IN"):
            for t in r["titleIds"]: src_doc[t] = r["docId"]

    from library import case_title_meta
    meta = case_title_meta(seed)
    for tid, t in seed["titles"].items():
        av = seed["avails"][tid]; m = meta[tid]
        db.execute("INSERT INTO titles VALUES (?,?,?,?,?,?,?,?,1)", (tid, t["name"], t["year"], t["tier"], m["genre"], m["director"], m["runtimeMin"],
                                                                    f"posters/{tid}.png"))
        db.execute("INSERT INTO rights_in VALUES (?,?,?,?,?,?,?,?)", (tid, av["chain"], av.get("licensor"), "WORLDWIDE",
                   "ALL" if av["chain"] == "OWN" else "ALL_TV_DIGITAL", av["expiry"], src_doc[tid], av.get("lastReconciledWithClm", "2026-10-31")))
        for e in av["exceptions"]:
            db.execute("INSERT INTO territory_exceptions VALUES (?,?,?,?,?)", (tid, e["territory"], J(e["media"]), e["expiry"], src_doc[tid]))
        for x in av["restrictions"]:
            db.execute("INSERT INTO restrictions (title_id,type,cue,excluded_territories,source_doc_id) VALUES (?,?,?,?,?)",
                       (tid, x["type"], x["cue"], J(x["excludedTerritories"]), x["source"]))
        for o in av["outLicenses"]:
            db.execute("INSERT INTO out_licenses VALUES (?,?,?,?,?,?,?,?,?)", (o["id"], tid, o["licensee"], o["territory"], J(o["media"]),
                       int(o["exclusive"]), o["start"], o["end"], J(o["holdbackMedia"])))
    for f in filler:
        tid = f["titleId"]
        db.execute("INSERT INTO titles VALUES (?,?,?,?,?,?,?,?,0)", (tid, f["name"], f["year"], f["tier"], f["genre"], f["director"], f["runtimeMin"], None))
        db.execute("INSERT INTO rights_in VALUES (?,?,?,?,?,?,?,?)", (tid, f["chain"], f.get("licensor"), "WORLDWIDE",
                   "ALL" if f["chain"] == "OWN" else "ALL_TV_DIGITAL", f["expiry"], f["docId"], "2026-10-31"))
        for x in f["restrictions"]:
            db.execute("INSERT INTO restrictions (title_id,type,cue,excluded_territories,source_doc_id) VALUES (?,?,?,?,?)",
                       (tid, x["type"], x["cue"], J(x["excludedTerritories"]), x["source"]))
        for o in f["outLicenses"]:
            db.execute("INSERT INTO out_licenses VALUES (?,?,?,?,?,?,?,?,?)", (o["id"], tid, o["licensee"], o["territory"], J(o["media"]),
                       int(o["exclusive"]), o["start"], o["end"], J(o["holdbackMedia"])))
    for r in registry:
        db.execute("INSERT INTO clm_documents VALUES (?,?,?,?,?,?,?,?,?)", (r["docId"], r["docType"], r["status"], r["docTitle"], J(r["titleIds"]),
                   r["counterparty"], r["dated"], r["pdf"], r["fileSha256"]))
    for lid, l in seed["licensees"].items():
        db.execute("INSERT INTO licensees VALUES (?,?,?,?,?,?)", (lid, l["name"], l["territory"], l["mla"], l["creditLimit"], l["contactOnFile"]))
        for dom in l["verifiedDomains"]:
            db.execute("INSERT INTO licensee_domains VALUES (?,?)", (lid, dom))
    rc = seed["rateCard"]
    for tier, fee in rc["annualFeeByTier"].items():
        db.execute("INSERT INTO rate_card_tiers VALUES (?,?,?)", (tier, rc["media"], fee))
    for terr, fac in rc["territoryFactor"].items():
        db.execute("INSERT INTO territory_factors VALUES (?,?,?)", (terr, fac, TERRITORY_NAMES[terr]))
    db.execute("INSERT INTO rate_card_params VALUES ('exclusivity_factor', ?)", (str(rc["exclusivityFactor"]),))
    db.execute("INSERT INTO rate_card_params VALUES ('formula', ?)", (rc["formula"],))
    dp = seed["delegationPolicy"]
    for k, v in dp["autoLaneRequires"].items():
        db.execute("INSERT INTO delegation_policy VALUES (?,?,?)", (dp["id"], k, J(v)))
    for k, v in dp["approverRoles"].items():
        db.execute("INSERT INTO delegation_policy VALUES (?,?,?)", (dp["id"], f"approver.{k}", v))
    db.execute("INSERT INTO license_templates VALUES ('TPL-SVOD-SCHED','v3','SVOD','fixtures/reference/templates/TPL-SVOD-SCHED-v3.txt',1)")
    db.commit()

    # ---- the defect must exist, and must be the only one of its kind
    n = db.execute("SELECT COUNT(*) FROM restrictions WHERE title_id='T-112'").fetchone()[0]
    assert n == 0, "T-112's stale-avails defect has disappeared"
    counts = {t: db.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ["titles", "restrictions", "out_licenses", "clm_documents", "licensees"]}
    db.close()
    print(f"db: {counts}; T-112 restriction row absent (stale avails, by design)")


if __name__ == "__main__":
    import sys; main(sys.argv[1])
