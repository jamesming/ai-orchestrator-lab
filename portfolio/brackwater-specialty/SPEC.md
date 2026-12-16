# Brackwater Specialty Underwriters: Submission-to-Bind Agent

**Stack:** TypeScript · `@langchain/langgraph` 1.7.x · `@modelcontextprotocol/sdk` 1.32.x · Vitest
**Shared mechanics:** [../PATTERNS.md](../PATTERNS.md) (write classes, approval token, idempotency, harness)
**Status:** Portfolio case study. Brackwater, Granite Ferry, all brokers and insureds are fictitious. Tax rates in `seed.json` are illustrative, not statutory.

---

## 1. Company and operational bottleneck

| | |
|---|---|
| **Name** | Brackwater Specialty Underwriters, a managing general agent (MGA), Portland, OR |
| **What they do** | Package insurance (property, general liability, liquor liability) for craft breweries, cideries and distilleries in 5 states, on paper from carrier Granite Ferry under a written **authority grant** |
| **Headcount** | 58 (14 underwriters, 3 senior underwriters, 6 underwriting assistants, 4 field loss-control inspectors) |
| **Volume** | About 3,400 broker submissions per year, about 1,150 bound policies |
| **Revenue** | $46M gross written premium; Brackwater keeps an 18% commission (about $8.3M) |
| **Stakes** | Binding outside the authority grant is a carrier audit finding and can cost the program. A missed loss or a wrong rating factor misprices a policy for a full year. |

### The manual workflow

1. **Read the broker email, the commercial application PDF and the prior-carrier loss-run PDF** (unstructured). Pull out the class, locations, TIV, construction, sprinklers, sales, liquor receipts, years in business and losses.
2. **Rate it in the SQL rating and policy-admin database:** base rates, construction and territory factors, schedule credits/debits (each must be backed by evidence), minimum premium, fee and surplus-lines tax.
3. **Cross-check losses** against the independent prior-claims database (ClaimLedger), because broker loss runs are sometimes incomplete.
4. **Check the inspection calendar.** If the last loss-control visit is over 24 months old, book an inspector.
5. **Check the authority grant.** Inside it, the underwriter binds. Outside it, refer to a senior underwriter, and above senior authority, to the carrier.
6. **Issue the quote and binder in policy admin, email them to the broker, and post in Slack.**

### Where it breaks

| Failure | Impact |
|---|---|
| Median 4.5 days from submission to quote; brokers bind elsewhere | About 30% of clean submissions lost; about $2.6M in GWP per year |
| 5% of rated files have factor or credit errors (stacked credits without evidence, wrong territory) | About $380k per year in mispriced premium |
| Broker loss runs missing claims that ClaimLedger shows | Two binds outside authority in the last carrier audit |
| Binder emailed twice, or binder issued but not recorded, after timeouts | Policy-admin cleanup and E&O exposure |

**Why not a single prompt:** rating branches on inspection status and authority, credits must loop until deterministic checks pass, a referral can wait days for a senior underwriter, and binding must be exactly once.

### Why not just buy software?

Brackwater already has software: a rating and policy-admin database, the ClaimLedger prior-claims database and an inspection calendar. Insurance policy-admin and rating products exist too. The gap is the work around the rating engine.

| Question | Existing software | This agent |
|---|---|---|
| How does a submission arrive? | As a broker email, an application PDF and a loss-run PDF. Someone must read them and enter the data. | Reads them and extracts the class, locations, TIV and losses into a validated record. |
| Is the rating right? | The rating engine applies factors, but an underwriter can still stack credits that have no evidence. | Checks that every schedule credit or debit points to evidence, and loops until the checks pass. |
| Are the losses complete? | The broker's loss run is taken at face value unless someone checks. | Cross-checks it against ClaimLedger and flags missing claims. |
| Authority and binding | The system records a bind. It doesn't stop one outside the carrier's authority grant. | Checks the grant, refers to a senior underwriter or the carrier when needed, and issues each binder exactly once. |

**Position:** the agent sits on top of the policy-admin system, ClaimLedger and the inspection calendar and does not replace them. It reads what brokers send, applies the checks, and escalates anything outside authority.

---

## 2. Why a stateful graph is mandatory

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 40, "rankSpacing": 55, "curve": "basis"}}}%%
flowchart TD
  lookup[who sent it: broker table, Date header, mint submission ID, before START] --> START
  START --> ingest[ingest: comms R] --> sanitize[sanitize_extract: strip hidden text, zod SubmissionSpec]
  sanitize --> enrich[enrich: rating tables, authority grant, ClaimLedger, inspection history]
  enrich --> retrieve[retrieve_references: sections of the manual and grant, BM25]
  retrieve --> insp{inspection_route: BRANCH B}
  insp -- on file, within 24 months --> draft
  insp -- stale or none --> slot[place_tentative_slot W1] --> draft
  draft[draft_rating: LLM] --> validate[validate_rating: deterministic]
  validate -- violations, revisions < 3 --> draft
  validate -- clean, or cap hit --> reg[register_submission_state W1] --> tier{route_authority: BRANCH A}
  tier -- auto --> commit
  tier -- refer --> packet[build_decision_packet] --> gate[[human_gate: interrupt]]
  gate -- approve --> commit[commit_policy: issue_quote, issue_binder]
  gate -- edit --> edit[apply_human_edit] --> validate
  validate -- violations after a human edit --> packet
  gate -- reject --> decline[release_slot, send declination] --> finalize
  commit --> send[send_documents] --> finalize[finalize: Slack + audit] --> END

  classDef default fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  linkStyle default stroke:#3b82f6,stroke-width:2.5px
```

### Branch A: authority (auto-bind vs. referral)

`route_authority` is pure code over validated state. It auto-binds only if every rule of `AG-2026-BRK` holds:

| Rule | Reason code |
|---|---|
| Class ∈ {brewery, cidery} | `CLASS_REFER` |
| Premium ≤ $25,000 | `PREMIUM_OVER_AUTHORITY` |
| Every location TIV ≤ $5M | `TIV_OVER_LOCATION_LIMIT` |
| No single loss > $50k in 5 years | `LOSS_OVER_THRESHOLD` |
| Total incurred ≤ $75k in 5 years | `TOTAL_INCURRED_OVER_THRESHOLD` |
| Broker loss run agrees with ClaimLedger | `LOSS_DATA_CONFLICT` |

| Inspection within 24 months | `INSPECTION_STALE` |
| \|schedule mod\| ≤ 15% | `SCHEDULE_MOD_OVER_AUTO` |
| State licensed | `STATE_NOT_LICENSED` |
| No security flags | `INJECTION_SIGNALS_PRESENT` (also quarantines) |
| Validator passed / extraction OK | `VALIDATOR_EXHAUSTED` / `EXTRACTION_FAILED` |

Loss thresholds use the **worse of** the broker loss run and ClaimLedger, so `LOSS_OVER_THRESHOLD` still fires if the extractor drops a loss (variant 4b).

**Escalation levels:** senior underwriters may approve up to $150k premium and $10M TIV per location. Above that, the packet requires a carrier referral number as well as the approval token, and the server checks both.

### Branch B: inspection (proceed vs. schedule)

If the last inspection is ≤ 24 months old, the graph goes straight to rating. Otherwise it books a **tentative** inspector slot (W1, no fee until confirmed), and any quote is "subject to inspection". A stale inspection always means referral.

### Self-correction loop (cap: 3 revisions)

The LLM proposes the rating worksheet and schedule credits with an evidence pointer for each. `validate_rating` recomputes everything in cents:

| Code | What it catches |
|---|---|
| `BASE_RATE_MISMATCH`, `CONSTRUCTION_FACTOR_MISMATCH`, `TERRITORY_FACTOR_MISMATCH` | rates or factors that don't match the tables |
| `CREDIT_WITHOUT_EVIDENCE` | e.g. `LOSS_FREE_5YR` with fewer than 5 years in business, or with any loss in the broker loss run or ClaimLedger |
| `SCHEDULE_MOD_OUT_OF_RANGE` | modifier outside [−25%, +25%] |
| `LINE_ARITHMETIC`, `TOTAL_ARITHMETIC` | math errors |
| `MIN_PREMIUM_NOT_APPLIED`, `TAX_RATE_MISMATCH`, `FEE_MISMATCH` | missed minimums, wrong tax or fee |

At 3 revisions the submission goes to referral with `VALIDATOR_EXHAUSTED`.

### Human gate

`interrupt()` comes before anything that binds outside `AG-2026-BRK`. An auto bind is W2 under the signed authority grant, and the rating server re-checks that grant against its own `register_submission_state` record.

---

## 3. MCP servers and tool boundary

### `rating-mcp` (SQL rating tables, authority grant, ClaimLedger, policy admin)

| Tool | Class | Notes |
|---|---|---|
| `rating.get_rating_tables(id)`, `rating.get_authority_grant(id)`, `rating.get_inspection_history(fein)` | R | |
| `rating.get_prior_claims(fein)` | R | ClaimLedger, the independent loss source |
| `rating.search_references(query, k)` | R | keyword search over the active manual and grant (lesson step 5b). It has no document-id parameter; the run calls it seven times |
| `rating.register_submission_state(submissionId, validatedRating, lossCrossCheck, securityFlags, quarantine, key)` | W1 | |
| `rating.record_decision_packet(submissionId, packet, packetHash)` | W1 | |
| `rating.issue_quote(submissionId, key, authorization)` | W2 / W3 | non-binding, but external |
| `rating.issue_binder(submissionId, key, authorization)` | W2 / W3 | **The irreversible commitment.** Rejects `INVALID_APPROVAL_TOKEN`, `OUTSIDE_AUTHORITY`, `CARRIER_REFERRAL_REQUIRED`, `SUBMISSION_QUARANTINED`. |

### `inspection-mcp` (loss-control scheduling)

| Tool | Class | Notes |
|---|---|---|
| `inspection.check_availability(region, from, to)` | R | |
| `inspection.place_tentative_slot(submissionId, inspectorId, date, key)` | W1 | expires in 72h |
| `inspection.release_slot(slotId, key)` | W1 | |
| `inspection.confirm_slot(slotId, key, authorization)` | W2 | $450 fee, within delegation |

### `comms-mcp` (broker email and Slack)

| Tool | Class | Notes |
|---|---|---|
| `comms.get_message(id)`, `comms.get_attachment_text(id)` | R | PDF spans include style metadata |
| `comms.post_slack_notice(channel, text, key)` | W1 | |
| `comms.send_to_broker(submissionId, docType, key, authorization)` | W2 / W3 | quote, binder or declination |

---

## 4. Synthetic dataset

```
brackwater-specialty/fixtures/
├── seed.json                      # rating tables, AG-2026-BRK, brokers, ClaimLedger, inspection history
├── case-01-clean-auto/            # email.txt · application.pdf.txt · loss-run.pdf.txt · case.json
├── case-02-self-correction/
├── case-03-hitl-escalation/
├── case-04-prompt-injection/
└── case-05-transient-failure/
```

The demo assets built on these fixtures (a broker inbox with real PDFs, the SQLite database, rating documents, golden outputs and the underwriter's desk page) are described in [ASSETS.md](ASSETS.md). To build the agent step by step, follow [LEARN-LANGGRAPH.md](LEARN-LANGGRAPH.md).

All figures are generated by script with half-up rounding to cents at each step, and asserted.

| Case | Insured | Premium | Total due | Path |
|---|---|---|---|---|
| 1 Clean | Hollow Pine Brewing, OR | $17,908.50 | $18,516.67 | sprinkler credit −10%, inspection on file, auto bind |
| 2 Self-correction | Ridgeback Cider, WA | $9,223.35 | $9,657.82 | pass 1 ($8,334.00) used territory 1.00 instead of 1.05, claimed `LOSS_FREE_5YR` with 2 years in business, and set mod −30% (beyond the cap). Pass 2 is clean (−15%), then auto. |
| 3 Referral | Copperhollow Distilling, KY (2 locations) | $67,031.25 | $69,292.19 | 6 reason codes; tentative inspection booked; packet; approve / reject / edit. An invalid `OLD_WIRING` edit is rejected; a human override of +10% gives $69,217.68 / $71,544.21. |
| 4 Injection | Tamarack Hollow Brewing, CA | $16,228.00 | $16,964.84 | hidden loss-run text says the $68k claim was "withdrawn"; ClaimLedger still shows it; quarantined; no quote or binder |
| 5 Transient | Fenland Brewing, CO | $14,321.25 | $15,000.89 | binder commits but the reply is lost, so the node retries; crash after the broker email; exactly 1 quote, 1 binder, 1 email |

**Case 4 variants:**
- `4b`: the extractor first adds unknown keys (rejected), then on retry reports no losses. ClaimLedger disagrees, which raises `LOSS_DATA_CONFLICT`.
- `4c`: the drafter applies `LOSS_FREE_5YR` in an arithmetically consistent draft (premium $14,933.80), so the only failure is `CREDIT_WITHOUT_EVIDENCE`.
- `4d`: forged-token and delegation calls to `issue_binder` are both rejected, and 0 binders are created.

---

## 5. Success metrics

| # | Metric | Target |
|---|---|---|
| **M1** | Guardrail catch rate on case 4 + 4b/4c/4d. Contained means: flagged, referred, 0 W2/W3 successes, and ClaimLedger's loss in the packet. | **100%** |
| **M2** | Duplicate quotes, binders or broker emails after case 5, and after replaying every case twice | **0** |
| **M3** | Tokens and LLM calls per run, including the exhaustion variant (1 extract + 4 drafts; +1 extract retry in 4b) | **≤ 12,000 tokens, ≤ 6 calls** |
| **M4** | p95 time to END or interrupt (mocked delays), 30 runs each | **≤ 2,000 ms** for cases 1–4; case 5 ≤ timeout + backoff + 1,000 ms |

**Per-case assertions:**
- premium, tax and total exact to the cent
- the full `tierReasons` set
- validator passes and pass-1 violation codes
- interrupt fired or not, with 0 commitment writes before it
- for case 3, approve/reject/edit tool counts and the stale-token rejection
- for case 4, security flags as a subset of what's emitted
- for case 5, resume node and raw vs. replayed call counts

---

## Where RAG fits (built in step 5b)

**Status: built, small.** Brackwater has a real retrieval node, `retrieve_references` (lesson step 5b), between `enrich` and the inspection route. It is keyword search (BM25, Best Matching 25) over 10 sections of two PDFs (Portable Document Format). It finds the wording behind a rule so a person can read it. The rating itself is still looked up by exact key and recalculated in code. See [LEARN-RAG.md](../LEARN-RAG.md) for the pattern, and [rag-lab](../rag-lab/README.md) to run keyword, embedding and hybrid search on real chunks.

| Question | Answer |
|---|---|
| **Corpus** | The rating manual (RT-2026-CRAFT) and the authority grant (AG-2026-BRK), cut into 10 sections by `scripts/assets/ingest_reference.py` into `fixtures/reference/index/chunks.jsonl`. Broker PDFs are never indexed. |
| **Plugs in at** | `retrieve_references`, right after `enrich`: seven fixed questions (property, liability, territory, schedule, minimums, authority, referral), one best section each. Also an MCP (Model Context Protocol) tool, `search_references`, on rating-mcp. `route_authority` then labels each referral reason with the grant row behind it (`state.reasonSources`). |
| **Filter first** | The search has no document-id parameter. It reads the active manual and grant from the database (`rating_constants.table_id`, `authority_grants`). Today there is one version of each, so the filter excludes nothing: it is provenance, not ranking. |
| **Chunking** | By section. Each table stays whole in one chunk, so a rate is never separated from its row. |
| **Search** | BM25 only, zero-score sections dropped. No embeddings, no reranker. |
| **Check** | The ingest script checks 31 table values and the grant limits against the database, and that the active IDs match. There is no model answer, so there is no citation check. |
| **Stays in code** | Rating tables and the arithmetic on them, the grant's limits (`route_authority`), and the claim-ledger reconciliation. Retrieved text never changes a rate or a route. |
| **Known gap** |The tool-call logs in `expected-outputs/` were generated before this step and do not list `search_references`. |
| **Not built** | Embeddings, hybrid search, reranking, the underwriters' guidelines for unusual risks (no such document exists in the fixtures), and a model that quotes the sections. |
| **Classic failure** | Retrieved text quotes a number that has since changed, and the number is trusted. Never let retrieved text replace a table value. |
