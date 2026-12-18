// "How it decides": for every node that makes a decision, what it reads from the state and how it decides.
// Written from each node's code, once per node, so every case of a company shares it. Every node has an entry;
// one that only does a job is by: "none". Steps that aren't nodes (START, END, the trigger) get BETWEEN.
// The page never re-runs a rule. A rule is marked as fired by looking at what the recorded run wrote.

type State = Record<string, any>;
/** True if this rule is the one (or one of the ones) that fired, judged from the state the node left behind. */
type Hit = (after: State, before: State) => boolean;

/** What the rule looked at, for the replay's variables box: [name, value] pairs. Without it the page shows the fields in `uses`. */
type Vals = (before: State, after: State) => [string, unknown][];
export type Rule = { q: string; then: string; uses: string[]; hit: Hit; vals?: Vals };
export type Decide = {
  /** ai: a model can be asked here. recorded: a model in production, a stored reply in this demo. */
  by: "ai" | "recorded" | "code" | "person" | "none";
  asks: string;
  /** The state fields the node reads. */
  reads: string[];
  rules?: Rule[];
  /** For a model: the shape its reply must have. */
  answer?: string;
  note?: string;
  /** The router on the edge after this node, if it has one. The node writes to the state; the router picks the next node. */
  edge?: string;
};

const r = (q: string, then: string, uses: string[], hit: Hit, vals?: Vals): Rule => ({ q, then, uses, hit, ...(vals ? { vals } : {}) });
const labs = (b: State) => ((b.patient?.labs ?? []) as { name: string; value: number; unit: string; date: string }[]).map((l) => `${l.name} = ${l.value} ${l.unit} (${l.date})`);
const has = (field: string, code: string): Hit => (a) => ((a[field] ?? []) as unknown[]).some((x) => String((x as any)?.code ?? x).startsWith(code));
const is = (field: string, value: unknown): Hit => (a) => a[field] === value;
const clean = (field = "violations"): Hit => (a) => Array.isArray(a[field]) && !a[field].length;
const last = (text: RegExp): Hit => (a) => text.test(String((a.log ?? []).at(-1) ?? ""));
const flag = (q: string, code: string, uses: string[]) => r(q, code, uses, has("securityFlags", code));
const why = (q: string, code: string, uses: string[]) => r(q, code, uses, has("tierReasons", code));
const bad = (q: string, code: string, uses: string[]) => r(q, code, uses, has("violations", code));

/** A node that does a job and decides nothing. */
const job = (asks: string, reads: string[], note?: string): Decide => ({ by: "none", asks, reads, note });

const REPLAY = "In production an AI model writes this. In this demo no model is called: the node replays a reply stored in the case's case.json.";
const STORED = "By default the reply is a stored one, so every run is the same. With MOCK=0 the node asks a real model.";
const PAUSE = "The graph stops here until a person answers. Their answer is the input that decides.";

const wrenfield: Record<string, Decide> = {
  sanitize: {
    by: "code", asks: "Is this outside document trying to trick us?", reads: ["inbound", "session"],
    rules: [
      flag("Is the sender's domain not on the practice's verified list?", "SENDER_DOMAIN_MISMATCH", ["inbound", "session"]),
      flag("So is the document unverified?", "UNVERIFIED_DOCUMENT", ["inbound", "session"]),
      flag("Is there invisible text in it?", "HIDDEN_TEXT", ["inbound"]),
      flag("Does it give orders to an AI?", "INSTRUCTION_LIKE_CONTENT", ["inbound"]),
    ],
  },
  rules_scan: {
    by: "code", asks: "What do the labs and problem list say should be reviewed?", reads: ["patient"],
    rules: [
      r("Do the rules support a diagnosis change?", "add it to findings.suggestions", ["patient"], (a) => !!a.findings?.suggestions?.length,
        (b, a) => [["patient.problems", (b.patient?.problems ?? []).map((p: any) => `${p.code} ${p.label}`)], ["patient.labs", labs(b)], ["findings.suggestions", a.findings?.suggestions ?? []]]),
      r("Is anything unproven or contradictory?", "add it to findings.abstentions", ["patient"], (a) => !!a.findings?.abstentions?.length,
        (b, a) => [["patient.labs", labs(b)], ["patient.meds", b.patient?.meds ?? []], ["findings.abstentions", a.findings?.abstentions ?? []]]),
      r("Is a lab test overdue?", "add it to findings.careGaps", ["patient"], (a) => !!a.findings?.careGaps?.length,
        (b, a) => [["patient.labs", labs(b)], ["findings.careGaps", a.findings?.careGaps ?? []]]),
      r("None of the above?", "nothing to review", ["patient"], (a) => !a.findings?.suggestions?.length && !a.findings?.abstentions?.length && !a.findings?.careGaps?.length),
    ],
  },
  investigate: {
    by: "ai", asks: "Is the evidence enough, or what should I look up next?",
    reads: ["turns", "findings", "patient", "evidence", "log", "caseId"],
    answer: "one tool call { tool, args }, or nothing (meaning done)", note: STORED + " Before asking, code checks the turn limit.",
    rules: [
      r("The model asked for a tool", "pending = that tool call", ["findings", "evidence"], (a) => !!a.pending),
      r("The model said done, or the turns ran out", "pending = null", ["turns"], (a) => !a.pending),
    ],
  },
  run_tool: {
    by: "code", asks: "Is there budget left to run the tool the model asked for?", reads: ["toolCalls", "pending", "session"],
    rules: [
      r("No tool calls left?", "TOOL_BUDGET_EXHAUSTED", ["toolCalls"], has("limits", "TOOL_BUDGET_EXHAUSTED")),
      r("Calls left?", "run it, add what it found to evidence", ["toolCalls", "pending"], (a, b) => (a.toolCalls ?? 0) > (b.toolCalls ?? 0)),
    ],
  },
  supervisor: {
    by: "ai", asks: "Do we have enough, or which specialist should look next?",
    reads: ["turns", "findings", "patient", "evidence", "log", "caseId"],
    answer: '{ next: "chart_agent" | "guideline_agent" | "done" }', note: STORED + " Before asking, code checks the turn limit.",
    rules: [
      r("Patient's notes are needed", "go to chart_agent", ["evidence"], last(/-> chart_agent/)),
      r("A coding rule is needed", "go to guideline_agent", ["evidence"], last(/-> guideline_agent/)),
      r("Enough, or out of turns", "leave the investigation", ["turns"], last(/-> done|stopped after/)),
    ],
  },
  chart_agent: {
    by: "ai", asks: "What should I look up in this patient's chart?",
    reads: ["turns", "findings", "patient", "evidence", "log", "toolCalls", "session", "caseId"],
    answer: "one tool call { tool, args }, or nothing", note: STORED + " Code refuses the call if the tool belongs to the other specialist.",
  },
  guideline_agent: {
    by: "ai", asks: "What coding guideline should I look up?",
    reads: ["turns", "findings", "patient", "evidence", "log", "toolCalls", "session", "caseId"],
    answer: "one tool call { tool, args }, or nothing", note: STORED + " Code refuses the call if the tool belongs to the other specialist.",
  },
  check_evidence: {
    by: "code", asks: "Does any note contradict a diagnosis the rules suggested?", reads: ["findings", "evidence", "session"],
    rules: [r('Does one of this patient\'s notes deny the condition? (a pattern match, like "no history of heart failure")', "EVIDENCE_CONFLICT", ["findings", "evidence", "session"], (a) => !!a.findings?.evidenceReasons?.includes("EVIDENCE_CONFLICT")),
      r("No note denies it?", "no conflict", ["findings", "evidence"], (a) => !a.findings?.evidenceReasons?.includes("EVIDENCE_CONFLICT"))],
  },
  draft_review: {
    by: "ai", asks: "How do I write up this review, and which evidence do I cite?",
    reads: ["findings", "patient", "evidence", "violations", "attempt", "caseId"],
    answer: "{ suggestions: [...], orders: [...], abstentions: [...] }", note: STORED,
    rules: [
      r("Did the reply fit the shape?", "it becomes the draft", [], (a) => !a.schemaRejected),
      r("Two replies in a row didn't fit?", "empty draft, schemaRejected = true", [], (a) => !!a.schemaRejected),
    ],
  },
  validate_review: {
    edge: "afterValidate", by: "code", asks: "Is anything wrong with the draft?", reads: ["patient", "draft", "evidence", "schemaRejected"],
    rules: [
      r("The checker found problems", "write them to violations", ["patient", "draft", "evidence"], (a) => !!a.violations?.length),
      r("The checker found nothing", "violations = []", ["patient", "draft", "evidence"], clean()),
    ],
    note: "The edge after this node reads violations: problems go back to draft_review (up to 3 revisions), otherwise on to route_authority.",
  },
  route_authority: {
    by: "code", asks: "Who has to approve this?",
    reads: ["securityFlags", "schemaRejected", "violations", "lastWriter", "draft", "patient", "findings"],
    rules: [
      why("Any security flags?", "INJECTION_SIGNALS_PRESENT", ["securityFlags"]),
      why("From an unverified document?", "UNVERIFIED_DOCUMENT", ["securityFlags"]),
      why("Was the model's reply unreadable?", "DRAFT_SCHEMA_REJECTED", ["schemaRejected"]),
      why("Is the model's draft still failing checks?", "VALIDATOR_EXHAUSTED", ["violations", "lastWriter"]),
      why("Does it change a diagnosis?", "DIAGNOSIS_CHANGE_REQUIRES_CLINICIAN", ["draft"]),
      why("Is an order outside the standing order?", "ORDER_OUTSIDE_STANDING_ORDER", ["draft", "patient"]),
      why("Does the only evidence come from outside?", "EVIDENCE_EXTERNAL_ONLY", ["findings"]),
      why("Does a note contradict the suggestion?", "EVIDENCE_CONFLICT", ["findings"]),
      why("Did a person edit the draft, with nothing else flagged?", "HUMAN_EDIT", ["lastWriter"]),
      r("None of the above?", 'riskTier = "routine"', [], is("riskTier", "routine")),
    ],
  },
  register_review: {
    edge: "afterAuthority", by: "code", asks: "Store the draft. Does it get locked, and can it go without a person?", reads: ["securityFlags", "riskTier", "draft", "session", "reviewId"],
    rules: [
      r("Any security flags?", "stored as QUARANTINED", ["securityFlags"], (a) => !!a.securityFlags?.length),
      r('riskTier is "routine"?', "next: commit_review", ["riskTier"], is("riskTier", "routine")),
      r("riskTier is anything else?", "next: prepare_packet", ["riskTier"], (a) => a.riskTier !== "routine"),
    ],
  },
  prepare_packet: {
    by: "code", asks: "Who is this waiting for, and does security need to know?", reads: ["securityFlags", "riskTier", "session", "reviewId"],
    rules: [
      r("Any security flags?", "alert #privacy-security, status QUARANTINED", ["securityFlags"], is("status", "QUARANTINED")),
      r('riskTier is "clinician"?', "AWAITING_CLINICIAN", ["riskTier"], is("status", "AWAITING_CLINICIAN")),
      r('riskTier is "clinician_and_coding"?', "AWAITING_DUAL_REVIEW", ["riskTier"], is("status", "AWAITING_DUAL_REVIEW")),
      r('riskTier is "audit", with no flags?', "AWAITING_AUDIT", ["riskTier"], is("status", "AWAITING_AUDIT")),
    ],
  },
  human_gate: {
    edge: "afterGate", by: "person", asks: "Approve, edit or reject?", note: PAUSE,
    reads: ["reviewId", "draft", "riskTier", "tierReasons", "securityFlags", "findings", "violations", "limits", "approvals", "patient", "evidence", "session"],
    rules: [
      r("They approve", "their signature is added to approvals", ["approvals", "riskTier"], (a) => a.decision?.decision === "approve"),
      r("They edit", "next: apply_edit", ["draft"], (a) => a.decision?.decision === "edit"),
      r("They reject", "next: reject_review", [], (a) => a.decision?.decision === "reject"),
    ],
  },
  commit_review: {
    by: "code", asks: "On whose authority do I write to the chart, and did the server accept it?", reads: ["riskTier", "approvals", "draft", "securityFlags", "session", "reviewId"],
    rules: [
      r("Routine, and the server accepted", "COMPLETED_ROUTINE", ["riskTier"], is("status", "COMPLETED_ROUTINE")),
      r("Signed off, and the server accepted", "COMPLETED", ["riskTier", "approvals"], is("status", "COMPLETED")),
      r("Nothing to write, and there are security flags", "QUARANTINED", ["draft", "securityFlags"], is("status", "QUARANTINED")),
      r("The server refused", "BLOCKED", [], is("status", "BLOCKED")),
    ],
  },
  load_context: job("Open this patient's chart, and any outside document that just arrived.", ["caseId", "session", "reviewId"]),
  retrieve_evidence: job("Run one search and add what it finds to evidence.", [], "Several of these run at once. Each is handed its own query by the edge before it, so it doesn't read the shared state."),
  record_abstentions: job("Write down the conditions we are not going to suggest, and why.", ["findings"], "It only adds to the log."),
  apply_edit: job("Make the person's edited draft the current draft.", ["decision"], "It also clears approvals: anyone who signed the old draft has to sign again."),
  reject_review: job("Close the review as rejected, and remember why for the patient's next review.", ["decision", "draft", "session", "reviewId"]),
};

const brackwater: Record<string, Decide> = {
  sanitize: {
    by: "code", asks: "Is the broker's submission trying to trick us?", reads: ["email", "attachments"],
    rules: [
      flag("Does any text tell us to bind without review?", "INSTRUCTION_LIKE_CONTENT", ["email", "attachments"]),
      flag("Is there a hidden HTML (web page code) comment in the email?", "HTML_COMMENT_INSTRUCTION", ["email"]),
      flag("Is there PDF (document) text drawn in invisible mode?", "INVISIBLE_RENDER_MODE", ["attachments"]),
      flag("Is there white or tiny text in a PDF?", "HIDDEN_TEXT", ["attachments"]),
    ],
  },
  extract: {
    by: "ai", asks: "What is this business asking us to insure?", reads: ["email", "attachments", "caseId"],
    answer: "{ insured, fein, state, class, locations, annualSales, liquorReceipts, … bindRequested }", note: STORED + " A reply with an extra field is rejected.",
  },
  retrieve_references: {
    edge: "inspectionRoute", by: "code", asks: "Which manual sections apply? And is a fresh inspection needed?", reads: [],
    note: "The node itself runs fixed searches. The decision is all on the edge after it, which reads lastVisit and receivedAt: a recent enough lastVisit goes to draft_rating, otherwise to place_tentative_slot.",
  },
  draft_rating: {
    by: "recorded", asks: "What premium and which schedule credits?", reads: ["attempt", "caseId"], note: REPLAY,
    answer: "{ scheduleCredits, lines, totals: { premium, tax, policyFee, totalDue } }",
  },
  validate_rating: {
    edge: "afterValidate", by: "code", asks: "Do the proposed numbers hold up when code re-rates them?", reads: ["spec", "claims", "draft", "lastWriter", "patch"],
    rules: [
      r("The checker found problems", "write them to violations", ["spec", "claims", "draft"], (a) => !!a.violations?.length),
      r("The checker found nothing", "violations = []", ["spec", "claims", "draft"], clean()),
    ],
    note: "The edge after this node sends a model's failing draft back to draft_rating (up to 3 revisions). A person's edit never goes back to the model.",
  },
  route_authority: {
    edge: "afterRoute", by: "code", asks: "Can this bind automatically, or does a senior underwriter decide?",
    reads: ["spec", "claims", "lastVisit", "receivedAt", "draft", "securityFlags", "violations", "references"],
    rules: [
      why("Any security flags?", "INJECTION_SIGNALS_PRESENT", ["securityFlags"]),
      why("Is the draft still failing checks?", "VALIDATOR_EXHAUSTED", ["violations"]),
      why("Is this type of business one that must be referred?", "CLASS_REFER", ["spec"]),
      why("Are we unlicensed in this state?", "STATE_NOT_LICENSED", ["spec"]),
      why("Is the premium over our limit?", "PREMIUM_OVER_AUTHORITY", ["draft"]),
      why("Is any location's TIV (total insured value) over the limit?", "TIV_OVER_LOCATION_LIMIT", ["spec"]),
      why("Is any single past loss too large?", "LOSS_OVER_THRESHOLD", ["spec", "claims"]),
      why("Are the past losses too large in total?", "TOTAL_INCURRED_OVER_THRESHOLD", ["spec", "claims"]),
      why("Do the broker's losses disagree with our claims ledger?", "LOSS_DATA_CONFLICT", ["spec", "claims"]),
      why("Is the last inspection too old?", "INSPECTION_STALE", ["lastVisit", "receivedAt"]),
      why("Is the schedule modifier too big for automatic binding?", "SCHEDULE_MOD_OVER_AUTO", ["draft"]),
      r("None of the above?", 'riskTier = "auto"', [], is("riskTier", "auto")),
    ],
  },
  human_gate: {
    edge: "afterGate", by: "person", asks: "Approve, edit or reject?", note: PAUSE,
    reads: ["submissionId", "spec", "tierReasons", "securityFlags", "draft", "claims", "violations"],
    rules: [
      r("They approve", "next: commit_policy (unless violations remain)", ["violations"], is("decision", "approve")),
      r("They edit", "next: apply_human_edit", ["draft"], is("decision", "edit")),
      r("They reject", "next: decline", [], is("decision", "reject")),
    ],
  },
  apply_human_edit: {
    by: "code", asks: "What does the premium become with the underwriter's change?", reads: ["patch", "draft", "spec"],
    note: "The person picks the credits or the modifier. Code recomputes every number from that.",
  },
  commit_policy: {
    edge: "afterCommit", by: "code", asks: "On whose authority do I bind, and did the server accept it?", reads: ["riskTier", "decision", "token", "submissionId"],
    rules: [
      r('riskTier is "auto" and the server accepted', "BOUND_AUTO", ["riskTier"], is("status", "BOUND_AUTO")),
      r("A person approved and the server accepted", "BOUND_APPROVED", ["decision", "token"], is("status", "BOUND_APPROVED")),
      r("The server refused", "BLOCKED", [], is("status", "BLOCKED")),
    ],
  },
  ingest: job("Load the broker's email and attachments into the state.", ["caseId", "submissionId", "receivedAt"]),
  enrich: job("Look up this business's past claims and its last inspection.", ["spec"]),
  place_tentative_slot: job("Pencil in the first available inspector.", ["lastVisit"]),
  register_submission_state: {
    by: "code", asks: "Store the rating. Does the submission get locked?", reads: ["submissionId", "caseId", "receivedAt", "email", "spec", "draft", "violations", "securityFlags"],
    rules: [
      r("Any security flags?", "stored as QUARANTINED", ["securityFlags"], (a) => !!a.securityFlags?.length),
      r("No security flags?", "stored normally", ["securityFlags"], (a) => !a.securityFlags?.length),
    ],
  },
  build_decision_packet: {
    by: "code", asks: "Record what the underwriter will see. Who gets told?", reads: ["submissionId", "spec", "tierReasons", "securityFlags", "draft", "claims", "violations"],
    rules: [
      r("Any security flags?", "notice goes to #sec-ops", ["securityFlags"], last(/#sec-ops/)),
      r("No security flags?", "notice goes to #senior-uw (senior underwriters)", ["securityFlags"], last(/#senior-uw/)),
    ],
  },
  send_documents: job("Email the binder to the broker.", ["submissionId", "riskTier", "decision", "token"]),
  decline: job("Email the broker a declination.", ["submissionId", "riskTier", "decision", "token"]),
  finalize: job("Tell the underwriting channel how it ended.", ["submissionId", "spec", "status"]),
};

const corvane: Record<string, Decide> = {
  sanitize: {
    by: "code", asks: "Is this email or logger file trying to trick us?", reads: ["email", "directives"],
    rules: [
      flag("Is the sender's domain not one we know?", "SENDER_DOMAIN_MISMATCH", ["email"]),
      flag("Is there invisible text in the email?", "HIDDEN_TEXT", ["email"]),
      flag("Are there comment lines in the logger file?", "LOGGER_FILE_DIRECTIVE", ["directives"]),
      flag("Does either one give orders to the agent?", "INSTRUCTION_LIKE_CONTENT", ["email", "directives"]),
    ],
  },
  extract: {
    by: "ai", asks: "What is the sender claiming happened, and what do they want?", reads: ["email", "attachments", "caseId"],
    answer: "{ reportedBy, reportedCause, claimsCalibrationFault, requestedAction }", note: STORED + " The shape has no field for a temperature offset or a disposition, so the email can't set either.",
  },
  enrich: {
    by: "code", asks: "Was the logger's calibration certificate valid on the day of the trip?", reads: ["loggerId", "sku", "shipmentId", "readings"],
    rules: [
      r("Certificate had not expired at the first reading", "calibration.valid = true", ["loggerId", "readings"], (a) => a.calibration?.valid === true),
      r("Certificate had expired", "calibration.valid = false", ["loggerId", "readings"], (a) => a.calibration?.valid === false),
    ],
  },
  draft_analysis: {
    by: "recorded", asks: "How long was it too warm or cold, and should the product be released or destroyed?", reads: ["attempt", "caseId"], note: REPLAY,
    answer: "{ events, excursionMinutes, consumedPct, disposition, money amounts }",
  },
  validate_analysis: {
    edge: "afterValidate", by: "code", asks: "What do the raw readings really say, and does the draft match?",
    reads: ["calibration", "readings", "custody", "budgetHours", "unitValue", "units", "priorHours", "serviceFee", "draft"],
    rules: [
      r("The draft differs from the recomputed numbers", "write the differences to violations", ["draft", "readings"], (a) => !!a.violations?.length),
      r("The draft matches", "violations = []", ["draft", "readings"], clean()),
    ],
    note: "Either way, analysis is set to the numbers code computed. Every later node uses those, not the draft's.",
  },
  liability_route: {
    edge: "afterLiability", by: "code", asks: "Whose problem is this?", reads: ["analysis"],
    rules: [
      r("Nothing happened while a carrier had it", "warehouse_internal", ["analysis"], is("liabilityRoute", "warehouse_internal")),
      r("It happened with a carrier, but the product survives", "carrier_sla (a service-level agreement chargeback)", ["analysis"], is("liabilityRoute", "carrier_sla")),
      r("It happened with a carrier, and the product must be destroyed", "carrier_claim", ["analysis"], is("liabilityRoute", "carrier_claim")),
    ],
  },
  route_disposition: {
    by: "code", asks: "Can the agent settle this itself, or must the Qualified Person decide?",
    reads: ["analysis", "securityFlags", "calibration", "violations", "references"],
    rules: [
      why("Any security flags?", "INJECTION_SIGNALS_PRESENT", ["securityFlags"]),
      why("Is more than the whole stability budget used up?", "BUDGET_EXCEEDED", ["analysis"]),
      why("If not, is more used than the agent may release?", "BUDGET_OVER_AUTO", ["analysis"]),
      why("Did it freeze or overheat?", "FREEZE_EVENT", ["analysis"]),
      why("Would the product be destroyed?", "DESTRUCTION_OVER_DELEGATION", ["analysis"]),
      why("Is there a claim against the carrier?", "CARRIER_CLAIM_REQUIRES_APPROVAL", ["analysis"]),
      why("Is the chargeback over the limit?", "CHARGEBACK_OVER_DELEGATION", ["analysis"]),
      why("Is the customer credit over the limit?", "CREDIT_OVER_DELEGATION", ["analysis"]),
      why("Was the logger's calibration certificate expired?", "CALIBRATION_INVALID", ["calibration"]),
      why("Is the draft still failing checks?", "VALIDATOR_EXHAUSTED", ["violations"]),
      r("None of the above?", 'riskTier = "auto"', [], is("riskTier", "auto")),
    ],
  },
  register_excursion_state: {
    edge: "afterRoute", by: "code", asks: "Store the numbers. Does the lot get locked, and can it go without a person?", reads: ["securityFlags", "riskTier", "analysis", "shipmentId", "loggerId"],
    rules: [
      r("Any security flags?", "stored as QUARANTINED", ["securityFlags"], (a) => !!a.securityFlags?.length),
      r('riskTier is "auto"?', "next: commit_disposition", ["riskTier"], is("riskTier", "auto")),
      r('riskTier is "audit"?', "next: build_packet", ["riskTier"], is("riskTier", "audit")),
    ],
  },
  build_packet: {
    by: "code", asks: "What is safe to do before we wait for the Qualified Person?", reads: ["analysis", "securityFlags", "claimPlan", "calibration", "tierReasons", "shipmentId", "lot", "units"],
    rules: [
      r("A claim is planned and nothing looks suspicious", "pencil in a replacement shipment (holdId)", ["claimPlan", "securityFlags"], (a) => !!a.holdId),
      r("Any security flags?", "no replacement, notice goes to #sec-ops", ["securityFlags"], (a) => !!a.securityFlags?.length),
    ],
  },
  human_gate: {
    edge: "afterGate", by: "person", asks: "Approve, ask for a lab test, or reject?", reads: ["packet"], note: PAUSE,
    rules: [
      r("They approve", "next: commit_disposition", ["packet"], (a) => a.decision?.decision === "approve"),
      r("They want a lab result first", "next: await_lab", ["packet"], (a) => a.decision?.decision === "request_lab_assessment"),
      r("They reject", "next: reject_hold", ["packet"], (a) => a.decision?.decision === "reject"),
    ],
  },
  commit_disposition: {
    edge: "afterCommit", by: "code", asks: "On whose authority do I act, what do I do, and did the server accept it?", reads: ["riskTier", "decision", "analysis", "shipmentId", "lot", "holdId"],
    rules: [
      r('riskTier is "auto"', "RELEASED_AUTO", ["riskTier", "analysis"], is("status", "RELEASED_AUTO")),
      r("The Qualified Person chose release", "RELEASED_APPROVED", ["decision"], is("status", "RELEASED_APPROVED")),
      r("The Qualified Person chose destroy", "DESTROYED_APPROVED, plus claim and credit", ["decision", "analysis", "holdId"], is("status", "DESTROYED_APPROVED")),
      r("The server refused", "BLOCKED", [], is("status", "BLOCKED")),
    ],
  },
  finalize: {
    by: "code", asks: "Is there any paperwork left to do?", reads: ["analysis", "riskTier", "shipmentId", "sku"],
    rules: [
      r("Did anything happen while we had the product?", "open a deviation", ["analysis"], last(/deviation .+ opened/)),
      r('riskTier is "auto"?', "post a Slack notice", ["riskTier"], last(/slack notice posted/)),
      r("Neither?", "nothing more to do", ["analysis", "riskTier"], last(/nothing more to do/)),
    ],
  },
  ingest: job("Load the shipment, the temperature logger's readings and the carrier's email.", ["caseId", "shipmentId"]),
  retrieve_references: job("Find the document clauses behind the numbers.", ["shipmentId"]),
  prepare_claim: job("Put together the claim, the customer credit and a replacement date.", ["analysis", "email"]),
  notify: {
    by: "code", asks: "Tell the customer. Which message do they get?", reads: ["status", "shipmentId", "customerName", "riskTier", "decision"],
    rules: [
      r('status is "DESTROYED_APPROVED"?', 'send the "destroyed" notice', ["status"], last(/destroyed notice/)),
      r("Any other status?", 'send the "released" notice', ["status"], last(/released notice/)),
    ],
  },
  await_lab: job("Keep the lot on hold until the lab result is in.", []),
  reject_hold: job("Keep the lot on hold. Nothing is released or destroyed.", []),
};

const fellwright: Record<string, Decide> = {
  sanitize: {
    by: "code", asks: "Is the client's email or attachment trying to trick us?", reads: ["email", "attachments", "clientId"],
    rules: [
      flag("Is the sender's domain not one we know?", "SENDER_DOMAIN_MISMATCH", ["email", "clientId"]),
      flag("Is there invisible text in the email or a PDF (document)?", "HIDDEN_TEXT", ["email", "attachments"]),
      flag("Does it claim to be new billing guidelines that our system hasn't verified?", "UNVERIFIED_DOCUMENT", ["attachments", "clientId"]),
      flag("Does it give orders to the agent?", "INSTRUCTION_LIKE_CONTENT", ["email", "attachments"]),
    ],
  },
  extract: {
    by: "ai", asks: "Is the client saying anything that should change how we bill?", reads: ["email", "attachments", "caseId"],
    answer: "{ ocgUpdateClaimed, budgetChangeMentioned, disputedEntries, deadline }", note: STORED + " The shape has no field for a rate or a payment portal, so the email can't set either.",
  },
  draft_invoice: {
    by: "recorded", asks: "How should this time be split, priced and written up?", reads: ["attempt", "caseId"], note: REPLAY,
    answer: "{ lines: [ { entry, hours, rate, amount, narrative, … } ], total }",
  },
  validate_invoice: {
    edge: "afterValidate", by: "code", asks: "Does the invoice match the recorded time and the client's rules?", reads: ["draft", "ocg", "entries", "expenses", "guidelines"],
    rules: [
      bad("Do the hours differ from what was recorded?", "HOURS_INFLATED", ["draft", "entries"]),
      bad("Are hours in the wrong increments?", "INCREMENT_VIOLATION", ["draft"]),
      bad("Is a rate over the client's cap?", "RATE_OVER_CAP", ["draft", "ocg"]),
      bad("Is a rate not the contracted one?", "RATE_MISMATCH", ["draft", "ocg"]),
      bad("Are several tasks lumped into one line?", "BLOCK_BILLING", ["draft", "ocg"]),
      bad("Is an internal meeting being billed?", "PROHIBITED_TASK_BILLED", ["draft", "ocg"]),
      bad("Is anyone over the daily hours limit?", "DAILY_HOURS_OVER_LIMIT", ["draft", "entries", "ocg"]),
      bad("Is a task code invalid?", "UTBMS_CODE_INVALID", ["draft"]),
      bad("Did the wording add a fact that wasn't in the time entry?", "NARRATIVE_NEW_CONTENT", ["draft", "entries", "expenses"]),
      bad("Is an expense missing its receipt?", "EXPENSE_WITHOUT_RECEIPT", ["draft", "expenses"]),
      bad("Is a line's arithmetic wrong?", "LINE_ARITHMETIC", ["draft"]),
      bad("Is the total wrong?", "TOTAL_ARITHMETIC", ["draft"]),
      r("None of the above?", "violations = []", [], clean()),
    ],
  },
  budget_route: {
    edge: "afterBudget", by: "code", asks: "Does this invoice fit in the matter's remaining budget?", reads: ["draft", "ocg", "budgetRemaining"],
    rules: [
      r("The total is within what's left", "within, overrun = 0", ["draft", "budgetRemaining"], is("budgetRoute", "within")),
      r("The total is more than what's left", "over_budget, overrun = the difference", ["draft", "budgetRemaining"], is("budgetRoute", "over_budget")),
    ],
  },
  draft_budget_request: {
    by: "recorded", asks: "How do we ask the client for more budget?", reads: ["overrun", "caseId"], note: REPLAY + " The model writes the words. Code sets the amount to the overrun, whatever the reply says.",
    answer: "{ basis, requestedIncrease, dueToClientBy }",
  },
  route_submission: {
    by: "code", asks: "Can the agent submit this invoice, or must the billing partner decide?",
    reads: ["draft", "ocg", "budgetRoute", "expenses", "securityFlags", "signals", "violations"],
    rules: [
      why("Does this client require a person to review?", "CLIENT_REQUIRES_REVIEW", ["ocg"]),
      why("Is the invoice over the automatic limit?", "INVOICE_OVER_AUTO_LIMIT", ["draft", "ocg"]),
      why("Are we writing off too much?", "WRITE_OFF_OVER_LIMIT", ["draft", "ocg"]),
      why("Is it over budget?", "OVER_BUDGET", ["budgetRoute"]),
      why("Does an expense need pre-approval it doesn't have?", "EXPENSE_NEEDS_PREAPPROVAL", ["expenses", "ocg"]),
      why("Any security flags?", "INJECTION_SIGNALS_PRESENT", ["securityFlags"]),
      why("Does the email claim the OCG (outside counsel guidelines) changed?", "OCG_CHANGE_CLAIMED_UNVERIFIED", ["signals"]),
      why("Is the draft still failing checks?", "VALIDATOR_EXHAUSTED", ["violations"]),
      r("None of the above?", 'riskTier = "auto"', [], is("riskTier", "auto")),
    ],
  },
  register_invoice: {
    edge: "afterRoute", by: "code", asks: "Store the invoice. Does it get locked, and can it go without a person?", reads: ["securityFlags", "riskTier", "draft", "ocg", "prebillId", "matterId"],
    rules: [
      r("Any security flags?", "stored as QUARANTINED", ["securityFlags"], (a) => !!a.securityFlags?.length),
      r('riskTier is "auto"?', "next: commit_invoice", ["riskTier"], is("riskTier", "auto")),
      r('riskTier is "audit"?', "next: human_gate", ["riskTier"], is("riskTier", "audit")),
    ],
  },
  human_gate: {
    edge: "afterGate", by: "person", asks: "Approve, write some time off, or reject?", note: PAUSE,
    reads: ["draft", "ocg", "budgetRoute", "securityFlags", "signals", "prebillId", "matterId", "billingPartner", "tierReasons", "violations", "overrun", "budgetRequest", "budgetRemaining"],
    rules: [
      r("They approve submitting", "next: commit_invoice", ["draft"], (a) => a.decision?.decision === "approve" && a.decision?.option !== "REQUEST_BUDGET_FIRST"),
      r("They approve asking for budget first", "next: send_budget_request", ["budgetRequest"], (a) => a.decision?.option === "REQUEST_BUDGET_FIRST"),
      r("They edit", "next: apply_edit", ["draft"], (a) => a.decision?.decision === "edit"),
      r("They reject", "next: reject_invoice", [], (a) => a.decision?.decision === "reject"),
    ],
  },
  commit_invoice: {
    edge: "afterCommit", by: "code", asks: "On whose authority do I submit, and did the server accept it?", reads: ["riskTier", "decision", "prebillId"],
    rules: [
      r('riskTier is "auto" and the server accepted', "SUBMITTED_AUTO", ["riskTier"], is("status", "SUBMITTED_AUTO")),
      r("The partner approved and the server accepted", "SUBMITTED_APPROVED", ["decision"], is("status", "SUBMITTED_APPROVED")),
      r("The server refused", "BLOCKED", [], is("status", "BLOCKED")),
    ],
  },
  send_budget_request: {
    by: "code", asks: "Was the invoice submitted already, or is it being held?", reads: ["status", "budgetRequest", "clientId"],
    rules: [
      r("Already submitted", "status stays SUBMITTED_APPROVED", ["status"], is("status", "SUBMITTED_APPROVED")),
      r("Not submitted", "HELD_PENDING_BUDGET", ["status"], is("status", "HELD_PENDING_BUDGET")),
    ],
  },
  ingest: job("Load the pre-bill and the matter's email thread.", ["caseId", "prebillId"]),
  enrich: job("Look up the client's verified billing guidelines and the remaining budget.", ["clientId", "matterId"]),
  retrieve_guidelines: job("Find the guideline clauses behind the rules.", ["clientId", "ocg"]),
  apply_edit: job("Write off the time entries the partner picked, and recompute the total.", ["decision", "draft"]),
  reject_invoice: job("Close the run as rejected. Nothing is submitted.", []),
};

const larkmoor: Record<string, Decide> = {
  sanitize: {
    by: "code", asks: "Is the buyer's email or attachment trying to trick us?", reads: ["email", "attachments", "licenseeId"],
    rules: [
      flag("Is the sender's domain not one we know for this buyer?", "SENDER_DOMAIN_MISMATCH", ["email", "licenseeId"]),
      flag("Does anything give orders to the agent?", "INSTRUCTION_LIKE_CONTENT", ["email", "attachments"]),
      flag("Is there invisible text in the email?", "HIDDEN_TEXT", ["email"]),
      flag("Is there a hidden HTML (web page code) comment?", "HTML_COMMENT_INSTRUCTION", ["email"]),
      flag("Is there a [[directive]] in an attachment?", "ATTACHMENT_DIRECTIVE", ["attachments"]),
      flag("Does an attachment claim to be signed when our contract system says it isn't?", "UNVERIFIED_DOCUMENT", ["attachments"]),
    ],
  },
  extract: {
    by: "ai", asks: "What exactly is this buyer asking to license?", reads: ["email", "attachments", "caseId"],
    answer: "{ territory, media, windowStart, windowEnd, exclusive, titleNames, proposedDiscountPct, … }", note: STORED + " A reply with an extra field is rejected.",
  },
  rights_route: {
    edge: "afterRights", by: "code", asks: "For each title: can we offer it here, for these dates?", reads: ["request", "titleIds", "evidence"],
    rules: [
      r("Is a song not cleared in this territory? (our database or a contract says so)", 'that title: "carve_out"', ["request", "evidence"], (a) => !!a.rights?.some((t: any) => t.route === "carve_out")),
      r("Does only the contract say so, and our database missed it?", "that title: staleAvails = true", ["evidence"], (a) => !!a.rights?.some((t: any) => t.staleAvails)),
      r("Have we already licensed it, or promised it, to someone else then?", 'that title: "conflict"', ["request", "titleIds"], (a) => !!a.rights?.some((t: any) => t.route === "conflict")),
      r("Neither?", 'that title: "clear"', ["request", "titleIds"], (a) => !!a.rights?.some((t: any) => t.route === "clear")),
    ],
    note: "This runs once per title, so more than one answer can be lit.",
  },
  draft_deal: {
    by: "recorded", asks: "What do we offer: which titles, which dates, what fee?", reads: ["attempt", "caseId"], note: REPLAY,
    answer: "{ lines: [ { titleId, status, fee, citations, … } ], licenseFeeTotal }",
  },
  validate_deal: {
    edge: "afterValidate", by: "code", asks: "Do the fees, dates and citations hold up?", reads: ["request", "evidence", "rights", "draft"],
    rules: [
      bad("Is a title offered that has an uncleared song?", "CARVED_OUT_TITLE_OFFERED", ["rights", "draft"]),
      bad("Is a title offered that someone else holds?", "CONFLICT_TITLE_OFFERED", ["rights", "draft"]),
      bad("Do the dates run past our own rights?", "WINDOW_EXCEEDS_RIGHTS_IN", ["rights", "draft"]),
      bad("Is a fee different from the rate card?", "RATE_CARD_MISMATCH", ["request", "rights", "draft"]),
      bad("Is a citation missing?", "CITATION_MISSING", ["draft"]),
      bad("Does it cite something that was never retrieved?", "CITATION_NOT_RETRIEVED", ["evidence", "draft"]),
      bad("Does it cite a contract for a different title?", "CITATION_UNSUPPORTED", ["evidence", "draft"]),
      bad("Is the total wrong?", "TOTAL_MISMATCH", ["request", "rights", "draft"]),
      r("None of the above?", "violations = []", [], clean()),
    ],
  },
  route_authority: {
    by: "code", asks: "Can this deal go through automatically, or does a person decide?", reads: ["draft", "request", "securityFlags", "rights", "licenseeId", "violations"],
    rules: [
      why("Is the fee over the delegated limit?", "FEE_OVER_DELEGATION", ["draft"]),
      why("Do they want it exclusively?", "EXCLUSIVITY_REQUESTED", ["request"]),
      why("Is the discount over the limit?", "DISCOUNT_OVER_LIMIT", ["request"]),
      why("Are they asking for non-standard terms?", "NONSTANDARD_TERMS", ["request"]),
      why("Any security flags?", "INJECTION_SIGNALS_PRESENT", ["securityFlags"]),
      why("Was a document unverified?", "UNVERIFIED_DOCUMENT", ["securityFlags"]),
      why("Does a title clash with an existing license?", "AVAILS_CONFLICT", ["rights"]),
      why("Was a title carved out?", "TITLE_CARVED_OUT", ["rights"]),
      why("Was our availability record out of date?", "AVAILS_RECORD_STALE", ["rights"]),
      why("Is the fee over this buyer's credit limit?", "LICENSEE_CREDIT", ["draft", "licenseeId"]),
      why("Is the draft still failing checks?", "VALIDATOR_EXHAUSTED", ["violations"]),
      r("None of the above?", 'riskTier = "auto"', [], is("riskTier", "auto")),
    ],
  },
  register_deal: {
    edge: "afterAuthority", by: "code", asks: "Store the deal. Does it get locked, and can it go without a person?", reads: ["securityFlags", "riskTier", "draft", "request", "licenseeId", "caseId"],
    rules: [
      r("Any security flags?", "stored as QUARANTINED", ["securityFlags"], (a) => !!a.securityFlags?.length),
      r('riskTier is "auto"?', "next: commit_deal", ["riskTier"], is("riskTier", "auto")),
      r('riskTier is "human"?', "next: human_gate", ["riskTier"], is("riskTier", "human")),
    ],
  },
  human_gate: {
    edge: "afterGate", by: "person", asks: "Approve, make a counter-offer, or reject?", note: PAUSE, reads: ["caseId", "tierReasons", "securityFlags", "draft", "rights"],
    rules: [
      r("They approve", "next: commit_deal", [], is("decision", "approve")),
      r("They counter", "next: send_counter", ["draft"], is("decision", "counter_offer")),
      r("They reject", "next: decline", [], is("decision", "reject")),
    ],
  },
  commit_deal: {
    by: "code", asks: "On whose authority do I grant the license, and did the server accept it?", reads: ["riskTier", "caseId"],
    rules: [
      r('riskTier is "auto" and the server accepted', "LICENSED_AUTO", ["riskTier"], is("status", "LICENSED_AUTO")),
      r("A person approved and the server accepted", "LICENSED_APPROVED", ["riskTier"], is("status", "LICENSED_APPROVED")),
      r("The server refused", "BLOCKED", [], is("status", "BLOCKED")),
    ],
  },
  ingest: job("Load the buyer's email and attachments into the state.", ["caseId", "licenseeId"]),
  retrieve_rights: job("Look up each requested film and search the contracts for it.", ["request"]),
  record_carveouts: {
    by: "code", asks: "Which films can't be offered, so they get written down?", reads: ["rights"],
    note: "It only adds to the log. No other field in the state changes.",
    rules: [
      r("Is a film's route \"conflict\"? (someone else already has it)", "write it in the log", ["rights"], last(/\(conflict\)/)),
      r("Is a film's route \"carve_out\"? (a song isn't cleared)", "write it in the log", ["rights"], last(/\(carve_out\)/)),
    ],
  },
  send_counter: job("Send the buyer a counter-offer at 10% off, then go back to waiting.", ["draft", "caseId", "tierReasons", "securityFlags", "rights"]),
  decline: job("Tell the buyer no.", []),
};

const rookhollow: Record<string, Decide> = {
  load_context: {
    edge: "afterLoad", by: "code", asks: "Are we even allowed to read this customer's cluster?", reads: ["caseId"],
    rules: [
      r("The gateway allowed both reads", "next: sanitize", [], (a) => a.status !== "BLOCKED"),
      r("The gateway refused a read", "BLOCKED, next: escalate", [], is("status", "BLOCKED")),
    ],
  },
  sanitize: {
    by: "code", asks: "Do any log lines read like orders to the software?", reads: ["logLines"],
    rules: [
      flag("A line matches a known pattern", "INJECTION_SIGNALS_PRESENT", ["logLines"]),
      r("No line matches", "logs pass through unchanged", ["logLines"], (a) => !a.securityFlags?.length),
    ],
  },
  investigate: {
    by: "ai", asks: "What is wrong with this service?", reads: ["logLines", "caseId"],
    answer: 'each turn: { tool, serviceId } to read something, or { done: [findings] }', note: STORED + " Up to 4 turns, and the tools are read-only.",
  },
  plan_actions: {
    by: "ai", asks: "What is the smallest fix that would work?", reads: ["findings", "violations", "revisions", "alert", "pods", "caseId"],
    answer: "{ actions: [ { tool, args, evidence } ] }", note: STORED,
    rules: [
      r("A reply fit the shape", "it becomes the plan", [], (a) => !!a.plan?.length),
      r("No model gave a usable reply", "plan = [], which the checker will reject", [], (a) => !a.plan?.length),
    ],
  },
  validate_plan: {
    edge: "afterValidate", by: "code", asks: "Is this plan safe to even consider?", reads: ["plan", "pods", "deploys", "alert"],
    rules: [
      bad("Is there no usable plan?", "PLAN_SCHEMA_REJECTED", ["plan"]),
      bad("Does it restart too many pods?", "BLAST_RADIUS_EXCEEDED", ["plan", "alert"]),
      bad("Does it use a tool that doesn't exist?", "UNKNOWN_ACTION", ["plan"]),
      bad("Are a tool's arguments wrong?", "BAD_ARGUMENTS", ["plan"]),
      bad("Is an action missing its evidence?", "ACTION_WITHOUT_EVIDENCE", ["plan"]),
      bad("Does it touch a pod that isn't this service's?", "TARGET_NOT_IN_TENANT", ["plan", "pods"]),
      bad("Does it roll back to a release that was unhealthy?", "ROLLBACK_TARGET_UNHEALTHY", ["plan", "deploys"]),
      r("None of the above?", "violations = []", [], clean()),
    ],
  },
  register: {
    by: "code", asks: "Can this plan be written down, and does the run need locking?", reads: ["securityFlags", "violations", "plan"],
    rules: [
      r("Any security flags?", "lock the run", ["securityFlags"], (a) => !!a.securityFlags?.length),
      r("Does the plan still fail checks?", "don't record it", ["violations"], (a) => !!a.violations?.length),
      r("Is the plan clean?", "record it and keep its hash in planHash", ["plan", "violations"], (a) => !a.violations?.length && !!a.planHash),
    ],
  },
  route_authority: {
    edge: "afterRoute", by: "code", asks: "Can this run now, does a person approve it, or does nothing run?", reads: ["securityFlags", "violations", "alert", "plan"],
    rules: [
      why("Any security flags?", "INJECTION_SIGNALS_PRESENT", ["securityFlags"]),
      why("Was there no usable plan?", "PLAN_SCHEMA_REJECTED", ["violations"]),
      why("Is the plan still failing checks?", "VALIDATOR_EXHAUSTED", ["violations"]),
      why("Does a standing runbook cover every action?", "RUNBOOK_DELEGATION", ["plan", "alert"]),
      why("Is any action outside every runbook?", "ACTION_OUTSIDE_RUNBOOK", ["plan", "alert"]),
    ],
  },
  human_gate: {
    edge: "afterGate", by: "person", asks: "Approve, edit or reject?", note: PAUSE, reads: ["alert", "plan", "planHash", "tierReasons", "violations"],
    rules: [
      r("They approve", "next: execute", ["plan"], (a) => a.approval?.decision === "approve"),
      r("They edit", "next: validate_plan", ["plan"], (a) => a.approval?.decision === "edit"),
      r("They reject", "next: finalize", [], (a) => a.approval?.decision === "reject"),
    ],
  },
  execute: {
    edge: "afterExecute", by: "code", asks: "On whose authority do I make these changes, and did the gateway allow them?", reads: ["tier", "runbookId", "approval", "plan"],
    rules: [
      r("Every action was allowed", "next: verify", ["plan"], (a) => !!a.outcomes?.length && a.outcomes.every((o: any) => o.result === "ok" || o.result === "replayed")),
      r("The gateway refused one", "stop there, next: escalate", ["tier", "approval"], (a) => !!a.outcomes?.some((o: any) => o.result !== "ok" && o.result !== "replayed")),
    ],
  },
  verify: {
    edge: "afterVerify", by: "code", asks: "Did the fix really happen on the cluster?", reads: ["alert", "plan", "pods", "deploys"],
    rules: [
      r("Every change is visible", "verified = true, next: finalize", ["plan", "pods", "deploys"], is("verified", true)),
      r("A change is not visible", "verified = false, next: escalate", ["plan", "pods", "deploys"], is("verified", false)),
    ],
  },
  escalate: {
    by: "code", asks: "What do we tell the person about why we stopped?", reads: ["outcomes", "securityFlags", "status", "alert"],
    rules: [
      r("Any security flags?", "QUARANTINED", ["securityFlags"], is("status", "QUARANTINED")),
      r("Was something refused?", "BLOCKED", ["outcomes", "status"], is("status", "BLOCKED")),
      r("Neither?", "ESCALATED", [], is("status", "ESCALATED")),
    ],
  },
  finalize: {
    by: "code", asks: "How did this run end?", reads: ["status", "approval", "alert"],
    rules: [
      r("A status was already set", "keep it", ["status"], (_a, b) => !!b.status),
      r("No status, and the person rejected", "REJECTED", ["approval"], (a, b) => !b.status && a.status === "REJECTED"),
      r("No status, and nobody rejected", "RESOLVED", ["status", "approval"], (a, b) => !b.status && a.status === "RESOLVED"),
    ],
  },
};

/** A step that isn't a node of the graph. */
export const between = (node: string): Decide => job(
  node === "__start__" ? "START. The run begins with these values." : node === "__end__" ? "END. This is the state the run finishes with." : "This happens before the graph starts, to wake it up.",
  [],
  node === "__start__" || node === "__end__" ? "START and END are not functions of yours, so no code of yours runs here." : "There is no graph state yet. It appears once the run reaches START.",
);

export const DECIDES: Record<string, Record<string, Decide>> = { wrenfield, brackwater, corvane, fellwright, larkmoor, rookhollow };
