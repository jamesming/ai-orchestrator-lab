// "Where the data comes from": what each node reads from outside the state, and where it writes to, in order.
// Written from each node's code and the server or library behind it. An empty list means the node only uses the state.
// `tools` are the tool calls this source accounts for: the page shows what the recorded run asked and got back.

export type Kind = "sql" | "keyword" | "vector" | "file" | "model" | "person" | "memory";
export type Src = { kind: Kind; where: string; does: string; write?: boolean; tools?: string[] };

export const KINDS: Record<Kind, { icon: string; label: string }> = {
  sql: { icon: "🗄️", label: "SQL database" },
  keyword: { icon: "🔤", label: "Keyword search" },
  vector: { icon: "🧭", label: "Vector search" },
  file: { icon: "📄", label: "File" },
  model: { icon: "🤖", label: "AI model" },
  person: { icon: "🧑", label: "A person" },
  memory: { icon: "🧠", label: "Long-term memory" },
};

const src = (kind: Kind, where: string, does: string, tools?: string[]): Src => ({ kind, where, does, ...(tools ? { tools } : {}) });
const to = (kind: Kind, where: string, does: string, tools?: string[]): Src => ({ ...src(kind, where, does, tools), write: true });

const extractor = (what: string) => [
  src("model", "Qwen, when MOCK=0", `Reads the ${what} and fills in a fixed set of fields.`),
  src("file", "case.json", "By default no model is called. The reply is one saved here."),
];
const replay = src("file", "case.json", "The saved reply that stands in for the AI model in this demo.");
const person = src("person", "The answer to the pause", "Whatever the person clicked. The graph waits until it arrives.");

const bm25 = "BM25 (Best Matching 25) ranks by how well the words match. No vectors and no AI.";

export const COMES_FROM: Record<string, Record<string, Src[]>> = {
  wrenfield: {
    load_context: [
      src("file", "seed.json", "The patient's problems, medications and labs, looked up by practice and patient ID. In a real clinic this would be a SQL database or the records system."),
      src("file", "the case's folder", "An outside document, if one just arrived."),
    ],
    sanitize: [src("file", "seed.json", "The practice's list of verified sender domains.")],
    rules_scan: [src("file", "seed.json", "The clinical thresholds the rules compare the labs against.")],
    retrieve_evidence: [
      src("vector", "Qdrant, with embeddings from Ollama (nomic-embed-text)", "Turns the query into a vector and finds the notes or guidelines closest in meaning. Chart searches are filtered to this practice and this patient first. Vectors fit here because a clinician might write “weak heart” where the query says “heart failure”.", ["search_chart", "search_guidelines"]),
      src("file", "chunks.jsonl", "Qdrant answers with IDs only. The text of each line is read from here."),
    ],
    investigate: [
      src("model", "Qwen, when MOCK=0", "Picks the next tool call, or says it has enough."),
      src("file", "case.json", "By default no model is called. The tool choices are saved here."),
    ],
    run_tool: [
      src("vector", "Qdrant, with embeddings from Ollama", "If the tool is a search: finds chart notes or guidelines closest in meaning to the query.", ["search_chart", "search_guidelines"]),
      src("file", "chunks.jsonl", "The text of each line found. get_chunk reads one line from here by ID, with no search at all.", ["get_chunk"]),
    ],
    supervisor: [
      src("model", "Qwen, when MOCK=0", "Picks which specialist goes next, or says done."),
      src("file", "case.json", "By default no model is called. The choice follows a saved script."),
    ],
    chart_agent: [
      src("model", "Qwen, when MOCK=0 (a saved script by default)", "Writes the search to run."),
      src("vector", "Qdrant, with embeddings from Ollama", "Finds this patient's chart notes closest in meaning to that search.", ["search_chart", "get_chunk"]),
    ],
    guideline_agent: [
      src("model", "Qwen, when MOCK=0 (a saved script by default)", "Writes the search to run."),
      src("vector", "Qdrant, with embeddings from Ollama", "Finds coding guidelines closest in meaning to that search. Guidelines contain no patient data.", ["search_guidelines"]),
    ],
    check_evidence: [],
    record_abstentions: [],
    draft_review: [
      src("model", "Qwen, when MOCK=0", "Writes the draft from the findings, the chart facts and the evidence already in the state. It does no searching of its own."),
      src("file", "case.json", "By default no model is called. The draft is one saved here."),
    ],
    validate_review: [src("file", "seed.json", "The same clinical thresholds, so code can re-derive the answer and compare.")],
    route_authority: [src("file", "seed.json", "The practice's standing order: which lab tests may be ordered without asking.")],
    register_review: [to("sql", "SQLite, table reviews", "Stores the draft and its risk tier before anyone acts on it.", ["register_review"])],
    prepare_packet: [to("sql", "SQLite, table alerts", "Only if there are security flags: writes an alert for the privacy team.", ["post_alert"])],
    human_gate: [person, src("memory", "LangGraph store", "Part 2 only: earlier rejections for this same patient, to show the person.")],
    apply_edit: [],
    reject_review: [to("memory", "LangGraph store", "Part 2 only: remembers what was rejected and why, for this patient's next review.")],
    commit_review: [
      src("file", "seed.json", "The ID of the standing order, when no person is needed."),
      to("sql", "SQLite, tables lab_orders, problem_changes, addenda", "Places the orders, updates the problem list and signs the note. The server re-checks the approval first.", ["place_orders", "update_problem_list", "sign_addendum"]),
    ],
  },

  brackwater: {
    ingest: [src("file", "email.txt and the attachments", "The broker's email, the application and the loss run.")],
    sanitize: [],
    extract: extractor("email and attachments"),
    enrich: [src("sql", "SQLite, tables claim_ledger and inspection_history", "Exact lookups by the business's tax ID. SQL fits because there is one right answer.", ["get_prior_claims", "get_inspection_history"])],
    retrieve_references: [src("keyword", "Sections of the rating manual and the authority grant", `SQL says which manual and grant are active, then ${bm25} Keywords fit because manuals repeat the same exact terms.`, ["search_references"])],
    place_tentative_slot: [src("sql", "SQLite, table inspector_slots", "The earliest open slot.")],
    draft_rating: [replay],
    validate_rating: [src("file", "seed.json", "The rate tables, so code can recompute the premium and compare.")],
    register_submission_state: [to("sql", "SQLite, table submissions", "Stores the rating before anyone decides who approves it.", ["register_submission_state"])],
    route_authority: [src("file", "seed.json", "The authority grant: the limits for binding without a person.")],
    build_decision_packet: [
      to("sql", "SQLite, table decision_packets", "Records a fingerprint of exactly what the underwriter will be shown.", ["record_decision_packet"]),
      to("sql", "SQLite, table slack_posts", "Stands in for posting to Slack.", ["post_slack_notice"]),
    ],
    human_gate: [person],
    apply_human_edit: [src("file", "seed.json", "The rate tables, to re-rate with the underwriter's change.")],
    commit_policy: [to("sql", "SQLite, tables quotes and binders", "Issues the quote and the binder. The server reads the registered rating and re-checks the authority first.", ["issue_quote", "issue_binder"])],
    send_documents: [to("sql", "SQLite, table broker_messages", "Stands in for emailing the broker. The address comes from the registered submission.", ["send_to_broker"])],
    decline: [to("sql", "SQLite, table broker_messages", "Stands in for emailing the broker a declination.", ["send_to_broker"])],
    finalize: [to("sql", "SQLite, table slack_posts", "Stands in for posting to Slack.", ["post_slack_notice"])],
  },

  corvane: {
    ingest: [
      src("file", "the email and the logger's CSV (comma-separated values) file", "The carrier's message and the raw temperature readings."),
      src("sql", "SQLite, tables shipments and customers", "The shipment's facts, looked up by shipment ID."),
    ],
    sanitize: [src("sql", "SQLite, table carrier_domains", "The sender domains we trust.")],
    extract: extractor("email and attachments"),
    enrich: [
      src("sql", "SQLite, table loggers", "The logger's calibration certificate. This is the only place a temperature offset can come from.", ["get_calibration"]),
      src("sql", "SQLite, tables skus and custody_scans", "How much heat this product tolerates, its value, and who was holding it when."),
    ],
    retrieve_references: [src("keyword", "Clauses from stability summaries, the carrier contract and a procedure document", `SQL first looks up which product and contract this shipment has, then ${bm25}`, ["search_references"])],
    draft_analysis: [replay],
    validate_analysis: [src("sql", "SQLite, table contracts", "The carrier contract's terms, so code can recompute the money. The readings themselves are already in the state.")],
    liability_route: [],
    prepare_claim: [],
    route_disposition: [src("sql", "SQLite, table delegation_policy", "The limits for what the agent may settle without a person.")],
    register_excursion_state: [
      to("sql", "SQLite, table excursion_state", "Stores the recomputed numbers before anything irreversible can happen.", ["register_excursion_state"]),
      src("file", "the logger's CSV (comma-separated values) file", "Read once more to take its fingerprint."),
      to("sql", "SQLite, table logger_locks", "Stores that fingerprint, so a later edit to the file can be detected.", ["lock_logger_record"]),
    ],
    build_packet: [
      to("sql", "SQLite, table lot_status", "Puts the lot on hold.", ["hold_lot"]),
      to("sql", "SQLite, table replacements", "Pencils in a replacement shipment, if there is a claim and nothing looks suspicious.", ["place_tentative_replacement"]),
      to("sql", "SQLite, table decision_packets", "Stores exactly what the Qualified Person will be shown.", ["record_decision_packet"]),
      to("sql", "SQLite, table slack_posts", "Stands in for posting to Slack.", ["post_slack_notice"]),
    ],
    human_gate: [person],
    await_lab: [],
    reject_hold: [],
    commit_disposition: [to("sql", "SQLite, tables dispositions, lot_status and the claim tables", "Releases or destroys the lot, and files any chargeback, claim or credit.", ["set_disposition", "file_carrier_chargeback", "file_carrier_claim", "issue_customer_credit", "confirm_replacement_shipment"])],
    notify: [to("sql", "SQLite, table notifications", "Stands in for emailing the customer.", ["notify_customer"])],
    finalize: [
      to("sql", "SQLite, table deviations", "Opens a deviation report, if the problem happened while we had the product.", ["open_deviation"]),
      to("sql", "SQLite, table slack_posts", "Stands in for posting to Slack, when no person was involved.", ["post_slack_notice"]),
    ],
  },

  fellwright: {
    ingest: [
      src("sql", "SQLite, tables prebills, matters, time_entries and expenses", "The pre-bill and every hour recorded on it."),
      src("file", "the matter's email and attachments", "What the client wrote."),
    ],
    sanitize: [src("sql", "SQLite, tables client_domains, clients and ocgs", "The sender domains we trust, and which versions of the client's billing guidelines are verified.")],
    extract: extractor("email and attachments"),
    enrich: [
      src("sql", "SQLite, tables ocgs and ocg_rate_caps", "The client's verified OCG (outside counsel guidelines): rate caps and billing rules.", ["get_verified_ocg"]),
      src("sql", "SQLite, table matter_budgets", "How much budget is left on this matter."),
    ],
    retrieve_guidelines: [
      src("vector", "Embeddings saved in embeddings.json", "Ranks the client's guideline clauses by how close they are in meaning to the question (cosine similarity). Filtered to this client's verified guidelines first. There is no vector database: with this few clauses, the vectors fit in a file.", ["search_guidelines"]),
      src("keyword", "Fallback only", `If a question has no saved vector and the embedding server is down, it uses ${bm25} Each result says which way it was found (via).`),
    ],
    draft_invoice: [replay],
    validate_invoice: [src("sql", "SQLite, tables timekeepers and utbms_codes", "Each lawyer's class and rate, and the list of valid task codes. The recorded hours are already in the state.")],
    budget_route: [],
    draft_budget_request: [replay],
    route_submission: [src("file", "seed.json", "The billing policy: the limits for submitting without a person.")],
    register_invoice: [to("sql", "SQLite, tables invoices and invoice_lines", "Stores the invoice before anyone can submit it.", ["register_invoice_state"])],
    human_gate: [person],
    apply_edit: [],
    commit_invoice: [to("sql", "SQLite, tables invoices and portal_submissions", "Stands in for submitting to the client's portal. Which portal comes from the database, never from the email.", ["submit_invoice"])],
    send_budget_request: [src("sql", "SQLite, table client_contacts", "Who to send the budget request to. Sending it is pretend.")],
    reject_invoice: [],
  },

  larkmoor: {
    ingest: [
      src("file", "the buyer's email and attachments", "The message and the term sheet."),
      src("file", "seed.json", "The buyer's name, to check it's a licensee we know."),
    ],
    sanitize: [
      src("file", "seed.json", "The sender domains we trust for this buyer."),
      src("sql", "SQLite, table clm_documents", "Whether a contract an attachment calls signed is really signed."),
    ],
    extract: extractor("email and term sheet"),
    retrieve_rights: [
      src("sql", "SQLite, table titles", "First: each film's name becomes its ID. SQL fits because a name has exactly one right ID. This has to come first, because the search below filters by that ID."),
      src("keyword", "2,451 clauses cut from 150 contracts", `Second: filters to signed contracts for that one film, then ${bm25} Keywords fit because contracts are full of exact terms like a territory or a song title.`, ["search_contracts"]),
    ],
    rights_route: [src("sql", "SQLite, tables titles, rights_in, territory_exceptions, restrictions and out_licenses", "How long we hold each film, where a song isn't cleared, and who else already has it. The contract clauses it also checks are already in the state.")],
    record_carveouts: [],
    draft_deal: [replay],
    validate_deal: [
      src("file", "seed.json", "The rate card, so code can recompute every fee."),
      src("file", "chunks_full.jsonl", "The contract clauses, to check that each citation is about the right film."),
    ],
    route_authority: [src("file", "seed.json", "The delegation policy, and this buyer's credit limit.")],
    register_deal: [to("sql", "SQLite, tables deals and deal_lines", "Stores the deal before anyone approves it.", ["register_deal_state"])],
    human_gate: [person, src("file", "seed.json", "Which job title has to approve.")],
    send_counter: [],
    decline: [],
    commit_deal: [to("sql", "SQLite, table grants", "Grants the license. The server reads the registered deal and re-checks the approval first.", ["grant_license"])],
  },

  rookhollow: {
    load_context: [
      src("file", "alert.json and log.txt", "What the monitor sent. It comes from outside, so none of it is trusted yet."),
      src("sql", "Postgres, tables pods and deploys", "The current pods and releases, read through the gateway. In a real company this would be the Kubernetes API (application programming interface).", ["list_pods", "get_deploys"]),
    ],
    sanitize: [],
    investigate: [
      src("model", "a real model when MOCK=0 (saved replies by default)", "Decides what to read next, then writes the findings."),
      src("sql", "Postgres, read-only, through the gateway", "Whatever it asks to read: pods, releases or logs.", ["list_pods", "get_deploys", "get_logs"]),
    ],
    plan_actions: [src("model", "a real model when MOCK=0 (saved replies by default)", "Proposes the fix from the findings already in the state.")],
    validate_plan: [src("file", "the seed data's runbooks", "How many pods may be restarted at once for this service.")],
    register: [to("sql", "Postgres, tables plans and runs", "Records the plan and its fingerprint, and locks the run if there are security flags.", ["record_plan"])],
    route_authority: [src("file", "the seed data's runbooks", "Which fixes this customer has already said may run without asking.")],
    human_gate: [person],
    execute: [to("sql", "Postgres, through the gateway", "Makes the change. Here that means updating rows that stand in for the cluster.", ["restart_pod", "scale_service", "rollback_deploy", "revoke_credential", "set_firewall_rule", "isolate_host"])],
    verify: [src("sql", "Postgres, tables pods and deploys", "Reads the cluster again, to see whether the fix really happened.", ["list_pods", "get_deploys"])],
    escalate: [to("sql", "Postgres, table notes", "Opens an incident for a person.", ["open_incident"])],
    finalize: [
      to("sql", "Postgres, table notes", "Posts how the run ended.", ["post_note"]),
      src("sql", "Postgres, table audit", "Re-checks that the audit log hasn't been tampered with."),
    ],
  },
};
