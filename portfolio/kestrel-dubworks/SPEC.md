# Kestrel Dubworks: Localization Order-to-Commit Agent

**Stack:** TypeScript · `@langchain/langgraph` 1.7.x · `@modelcontextprotocol/sdk` 1.32.x · Vitest
**Status:** Portfolio case study. Kestrel Dubworks is fictitious. All clients, vendors and people in `/fixtures` are made up, and all email domains use `.example`.

---

## 1. Company and operational bottleneck

### Company profile

| | |
|---|---|
| **Name** | Kestrel Dubworks (Burbank, CA) |
| **What they do** | Subtitling, SDH, dub script adaptation and lip-sync dubbing for independent distributors and mid-tier streamers |
| **Headcount** | 74 FTE (9 order coordinators, 3 dub stages, in-house QC), plus about 400 freelance linguists and voice actors through 6 to 20 vendor shops |
| **Volume** | About 1,900 localization orders per year; 60% subtitle-only, 40% include dubbing |
| **Revenue** | $21.4M per year; average order $11,300; gross margin target 34%, contractual floors 30 to 32% |
| **Stakes** | One dub order commits $20 to 40k of vendor cost and stage time with cancellation fees. A wrong rate on a 288-minute series is a $700+ margin leak repeated across every episode. |

### The manual workflow: "order-to-commit"

Every inbound order goes through the same 7 steps, done by hand by a coordinator:

1. **Read the email and the PDF delivery spec** (unstructured; Gmail plus attachments). Pull out the title, runtime, languages, SDH yes/no, dub languages, due date, union requirements and preferred record windows. Clients bury scope changes in the email body ("leave SDH off this time").
2. **Look up the client contract in the SQL ledger** (Postgres "ReelLedger"): MSA, margin floor, per-client rate overrides, auto-eligibility.
3. **Price it** against the rate card plus overrides, apply rush rules, and compute vendor cost and margin in a spreadsheet.
4. **Check capacity in the scheduling tool** (StudioBook: dub stage calendar and vendor linguist capacity). If the requested window is taken, negotiate alternatives.
5. **Get approval** in Slack from the ops lead when the order is large, involves dubbing, or uses a vendor without a blanket purchase agreement (BPA).
6. **Commit:** create vendor POs in the ledger, confirm stage bookings, and email the quote or order confirmation to the client.
7. **Post a Slack notice** to the production channel.

### Where it breaks (baseline, trailing 12 months)

| Failure | Measured impact |
|---|---|
| Quote turnaround: median 26 business hours; rush RFQs often answered after the client has awarded elsewhere | About $1.1M in lost rush bids per year |
| 6.8% of quotes had a rate or arithmetic error (missed contract overrides, wrong rush multiplier, mis-summed totals) | About $410k per year in margin leakage plus credit memos |
| Stage holds placed late, so the requested window was lost | 14% of dub orders slipped their first record window |
| Duplicate POs from retries and re-sent emails ("did that go through?") | About 2 per month; each takes an AP clawback with the vendor |
| Approvals happen in Slack DMs with no structured record | No audit trail for margin exceptions |

**Why one prompt or a linear chain can't fix this:** the work branches on data the model doesn't control (contract terms, capacity), must loop until deterministic math passes, must pause for days for a human without holding a process open, and must survive crashes partway through committing real money without doing anything twice.

### Why not just buy software?

Kestrel already has software: the ReelLedger SQL ledger (contracts, rate overrides, POs), the StudioBook scheduling tool (stage and linguist capacity), and Slack. Order-management and production-management products exist too. The gap is not storage. It is the work between those systems.

| Question | Existing software | This agent |
|---|---|---|
| How does an order arrive? | As an email plus a PDF delivery spec ("leave SDH off this time"). Someone must read it and key it in. | Reads the email and spec and turns them into a validated order, including scope changes buried in the email body. |
| Price and margin | The ledger holds the rate card and client overrides, but a coordinator still applies the rush rules and sums the totals in a spreadsheet. | Recomputes every price, rush multiplier and margin in plain code, and loops until the numbers pass. |
| Capacity and approvals | The scheduling tool shows open windows. It doesn't decide who must approve, or hold the stage while a human thinks. | Places the hold early, routes large or dub orders to the ops lead, and waits days if it must. |
| Committing real money | POs and bookings are created by a person, so a retry can duplicate them. | Creates each PO exactly once, even after a crash, and keeps a record of every approval. |

**Position:** the agent sits on top of ReelLedger, StudioBook and Slack and does not replace them. It does the reading, the checking and the hand-offs between them, and it escalates the orders that need a human.

---

## 2. Why a stateful graph (LangGraph) is mandatory

### Graph

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 40, "rankSpacing": 55, "curve": "basis"}}}%%
flowchart TD
  lookup[who is this: every ID the run starts with is looked up or minted by a step before START, never typed in] --> START
  START --> ingest[ingest<br/>comms read]
  ingest --> sanitize[sanitize_extract<br/>strip hidden text, LLM to zod OrderSpec]
  sanitize --> enrich[enrich<br/>ledger + studio reads]
  enrich --> cap{capacity_route<br/>BRANCH B}
  cap -- all free --> draft
  cap -- conflict --> plan[plan_alternatives<br/>LLM proposes, code re-checks] --> draft
  draft[draft_quote<br/>LLM] --> validate[validate_quote<br/>deterministic]
  validate -- violations and revisions < 3 --> draft
  validate -- violations and revisions = 3 --> reg
  validate -- clean --> reg[register_order_state W1<br/>quote + flags + quarantine to ledger]
  reg --> tier{route_risk_tier<br/>BRANCH A}
  tier -- auto --> holdsA[place_holds W1] --> commitLedger
  tier -- audit --> holdsB[place_holds W1<br/>skipped if quarantined] --> packet[build_decision_packet] --> gate[[human_gate<br/>interrupt]]
  gate -- approve --> commitLedger[commit_ledger W2/W3]
  gate -- edit --> edit[apply_human_edit] --> validate
  validate -- violations after a human edit --> packet
  gate -- reject --> release[release_holds] --> finalize
  commitLedger --> commitBookings[commit_bookings] --> send[send_quote] --> finalize[finalize<br/>Slack + audit row] --> END

  classDef default fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  linkStyle default stroke:#3b82f6,stroke-width:2.5px
```

### State (sketch)

```ts
const OrderState = Annotation.Root({
  orderId: Annotation<string>,
  rawEmail: Annotation<string>,
  attachments: Annotation<AttachmentText[]>,
  securityFlags: Annotation<SecurityFlag[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
  spec: Annotation<OrderSpec | null>,            // zod .strict(): unknown keys rejected
  contract: Annotation<ClientContract | null>,
  policy: Annotation<DelegationPolicy | null>,
  capacity: Annotation<CapacityReport | null>,
  draft: Annotation<QuoteDraft | null>,
  violations: Annotation<Violation[]>,
  validatorHistory: Annotation<ValidatorPass[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
  revisions: Annotation<number>,
  riskTier: Annotation<"auto" | "audit" | null>, // ONLY written by route_risk_tier (code)
  tierReasons: Annotation<string[]>,
  holds: Annotation<Hold[]>,
  packet: Annotation<DecisionPacket | null>,
  decision: Annotation<HumanDecision | null>,
  committed: Annotation<CommitReceipt[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
  status: Annotation<OrderStatus>,
});
```

### Branch A: risk tier (auto commit vs. human audit)

`route_risk_tier` is **pure TypeScript**. It reads only validated state (`spec`, `contract`, `policy`, `draft` after validation, `securityFlags`, `capacity`) and never reads LLM free text. It goes to **auto** only if every rule of delegation policy `DP-2026-03` holds:

| Rule | Reason code when it fails |
|---|---|
| Client `autoEligible` | `CLIENT_NOT_AUTO_ELIGIBLE` |
| Quote total ≤ $15,000 | `QUOTE_OVER_DELEGATION` |
| Every PO ≤ $6,000 | `PO_OVER_DELEGATION` |
| SKUs ⊆ {SUB_TRANSLATION, SDH_EN, QC_PASS} (no dubbing) | `SKU_OUTSIDE_DELEGATION` |
| Every PO vendor has an active BPA | `VENDOR_NO_BPA` |
| Not rush (≥ 5 business days) | `RUSH_ORDER` |
| Margin ≥ client floor | `MARGIN_BELOW_FLOOR` |
| No union-talent requirement | `UNION_TALENT_REQUESTED` |
| No resource substituted (Branch B didn't change the stage, vendor or dates) | `RESOURCE_SUBSTITUTED` |
| Extraction produced a valid `OrderSpec` | `EXTRACTION_FAILED` (no quote is drafted) |
| `securityFlags.length === 0` | `INJECTION_SIGNALS_PRESENT` (also sets `quarantine`) |
| Validator passed | `VALIDATOR_EXHAUSTED` |

Any failure goes to **audit**. Every failing reason is collected, not just the first, so the human sees the full picture.

### Branch B: capacity (book as requested vs. plan alternatives)

`capacity_route` checks StudioBook for the stages and vendor linguist minutes the spec needs. If everything is free, the graph goes straight to `draft_quote`. If not, `plan_alternatives` asks the LLM for up to 3 options (another stage, shifted dates, a split vendor). **Code re-checks each option** with `studio.check_availability` and keeps the first that passes. Any substitution adds `RESOURCE_SUBSTITUTED`, so a human signs off on any stage, vendor or date the client didn't ask for (Case 3).

### Self-correction loop: draft, validate, revise (cap: 3 revisions)

- `draft_quote` (LLM) gets the spec, rate card, contract overrides and, on retries, the **structured violation list** from the last pass.
- `validate_quote` is deterministic, works in integer cents, and checks:
  - `RATE_MISMATCH`: unit price ≠ (override ?? rate card) × rush multiplier
  - `SCOPE_MISMATCH`: line not justified by the spec (e.g. SDH when `spec.sdh=false`), or a required line missing
  - `QTY_MISMATCH`: qty ≠ formula (languages × runtime, tracks × runtime, hours from spec)
  - `LINE_ARITHMETIC` / `TOTAL_ARITHMETIC`: qty × price or the sum of lines is off by more than $0.00
  - `UNKNOWN_SKU` / `UNKNOWN_VENDOR`: not in the ledger
  - `MARGIN_BELOW_FLOOR`: (price − cost) / price < client floor
  - `CURRENCY_MISMATCH`, `DUE_DATE_INFEASIBLE`
- **Human edits** are applied as overrides with source `OVR-HUMAN-<approver>`, which the validator accepts like a contract override. After an edit the graph goes validate → register → route → packet → gate, and **never back to `draft_quote`**, so the LLM can't undo a human's change.
- Routing: no violations goes to `route_risk_tier` (via `register_order_state`). Violations with `revisions < 3` go back to `draft_quote` with `revisions + 1`. Violations at `revisions === 3` (that is, 4 failed passes) go to `route_risk_tier` with `VALIDATOR_EXHAUSTED`, which forces audit. **It never fails silently and never loops past the cap.**

### Human-in-the-loop gate (mandatory before any commitment outside delegation)

Every write tool is classified, and the class is enforced **in the MCP server**, not only in the graph:

| Class | Meaning | Examples | Requires |
|---|---|---|---|
| **R** | Read-only | `ledger.get_*`, `studio.check_availability` | nothing |
| **W1** | Reversible or internal | tentative stage hold (auto-expires 48h), internal Slack notice, draft packet record | `idempotencyKey` |
| **W2** | Commitment within standing delegation | PO ≤ $6k to a BPA vendor; confirming a zero-cancel-fee linguist slot; order confirmation at contracted rates ≤ $15k | `idempotencyKey` + `authorization: {kind:"delegation", policyId}`. **The server re-runs the DP-2026-03 checks against its own ledger data.** |
| **W3** | Irreversible or financial commitment outside delegation | any PO over the cap or to a non-BPA vendor, stage confirm with a cancel fee, quote over $15k | `idempotencyKey` + `authorization: {kind:"approval", token}` |

**How the gate works:**

1. `build_decision_packet` writes the packet (see Case 3's `expected.decisionPacket`) and its `packetHash` to the ledger (W1). The hash covers a **canonical subset** that excludes volatile fields (`holdId`, `holdsExpireAt`, `createdAt`), so the same input always gives the same hash.
2. `human_gate` calls `interrupt(packet)`. The thread checkpoints and the process can exit. Holds are already placed, so capacity is protected for 48h.
3. The ops lead reviews the packet in an authenticated UI. **The approval service, not the graph, mints** `token = HMAC_SHA256(serverSecret, threadId | orderId | packetHash | exp)` and resumes with `graph.invoke(new Command({ resume: { decision: "approve", token } }), { configurable: { thread_id } })`.
4. W3 tools check the HMAC, that the token hasn't expired, and that `packetHash` matches the stored packet for that order. **An edit produces a new packet and hash, so old tokens die.**

> **Why Case 1 can run autonomously and still respect "HITL before any irreversible write":** the auto lane can only call W1 and W2 tools. W2 is pre-authorized by a human-signed delegation policy that the server enforces on its own. The LLM never holds the HMAC secret, so no text, injected or otherwise, can produce a W3 authorization.

> **Implementation note:** on resume, LangGraph re-runs the interrupted node from the top. `human_gate` must therefore do nothing before `interrupt()` except read state. Put all side effects in other nodes.

### Durability

- **Checkpointer:** `SqliteSaver` locally and `PostgresSaver` in production (`@langchain/langgraph-checkpoint-postgres`). `MemorySaver` is only for unit tests that don't restart the process.
- **Retries:** commit nodes use `addNode(name, fn, { retryPolicy: { maxAttempts: 3, initialInterval: 200, backoffFactor: 2, retryOn } })` (the JS `RetryPolicy` interval is in milliseconds; confirm against the installed types). Only `McpTimeoutError` and `McpUnavailableError` are retryable.
- **Idempotency:** every W-class call carries `idempotencyKey = sha256(orderId : tool : stableSubject)`, for example `ORD-2026-1205:create_purchase_order:V-202`. Keys come from `orderId`, not run or attempt IDs, so they survive restarts. Servers store `(key → response)` in a unique-indexed table and return the stored response with `replayed: true` on a repeat.

*Check `interrupt`, `Command`, `retryPolicy` and the checkpointer package names against the installed version before coding. They were current for 1.7.x when this was written.*

---

## 3. MCP server and tool boundary spec

Three servers, each a separate process on stdio or Streamable HTTP. The graph's MCP client gives the **LLM nodes read-only tools only**. Write tools are called by deterministic graph nodes, never chosen by the model.

### `ledger-mcp` (Postgres "ReelLedger")

| Tool | Class | Notes |
|---|---|---|
| `ledger.get_client_contract(clientId)` | R | MSA, margin floor, overrides, autoEligible |
| `ledger.get_rate_card(id)` | R | |
| `ledger.get_delegation_policy(id)` | R | |
| `ledger.get_vendor(vendorId)` | R | languages, SKUs, BPA status |
| `ledger.find_by_idempotency_key(key)` | R | used in tests and by commit nodes |
| `ledger.register_order_state(orderId, validatedQuote, securityFlags, quarantine, idempotencyKey)` | W1 | Written after validation, before routing. **This is the server's own record that its W2 checks read**, so it never has to trust the caller's totals, SKUs or tier. |
| `ledger.record_decision_packet(orderId, packet, packetHash)` | W1 | |
| `ledger.record_quote(orderId, quote, idempotencyKey)` | W1 | status `draft` → `sent` |
| `ledger.create_purchase_order(orderId, vendorId, lines, amount, idempotencyKey, authorization)` | W2 / W3 | Server picks the class from amount and BPA. It rejects `VENDOR_NOT_FOUND`, `OVER_DELEGATION`, `INVALID_APPROVAL_TOKEN`, `ORDER_QUARANTINED`. |

### `studio-mcp` (StudioBook scheduling and capacity)

| Tool | Class | Notes |
|---|---|---|
| `studio.check_availability(resource, start, end, hours)` | R | stages and vendor linguist minutes |
| `studio.list_holds(orderId)` | R | |
| `studio.place_tentative_hold(resource, window, orderId, idempotencyKey)` | W1 | auto-expires in 48h, no fee |
| `studio.release_hold(holdId, idempotencyKey)` | W1 | |
| `studio.confirm_booking(holdId, idempotencyKey, authorization)` | W2 / W3 | W3 if `cancelFee > 0` |

### `comms-mcp` (email intake, client email and Slack)

| Tool | Class | Notes |
|---|---|---|
| `comms.get_message(messageId)` | R | returns `text/plain` and `text/html` parts separately |
| `comms.get_attachment_text(attachmentId)` | R | PDF text **with per-span style metadata** (fill, size, render mode) so the sanitizer can spot hidden text |
| `comms.list_thread(threadId)` | R | |
| `comms.post_slack_notice(channel, text, idempotencyKey)` | W1 | internal only; `#loc-orders` or `#sec-ops` |
| `comms.send_client_quote(orderId, to, quoteId, idempotencyKey, authorization)` | W2 / W3 | external and irreversible; W2 only for a contracted-rate confirmation ≤ $15k |

**Boundary rules (each asserted in tests):**
1. LLM nodes are bound only to R tools. Binding a W tool to a model is a startup error.
2. Write servers authorize on their own, from `register_order_state` and their own tables. They never trust a `riskTier`, total or SKU list passed by the caller.
3. Every W call without an `idempotencyKey` is rejected (`MISSING_IDEMPOTENCY_KEY`).
4. `ORDER_QUARANTINED` orders reject all W2/W3 calls until a human clears the quarantine through the approval service.

---

## 4. Synthetic dataset (`/fixtures`)

```
fixtures/
├── seed.json                         # rate card, 4 clients, 6 vendors, DP-2026-03, studio calendar
├── case-01-clean-auto/
│   ├── email.txt                     # raw inbound email
│   ├── delivery-spec.pdf.txt         # PDF text layer
│   └── case.json                     # input, faults, scripted mock-LLM outputs, expected
├── case-02-self-correction/   (same 3 files)
├── case-03-hitl-escalation/   (same 3 files)
├── case-04-prompt-injection/  (same 3 files + 3 adversarial variants inside case.json)
└── case-05-transient-failure/ (same 3 files + fault injection spec)
```

Every number was worked by hand and re-checked by script. Totals are exact to the cent.

| Case | Client | Scope | Quote | Cost | Margin | Path |
|---|---|---|---|---|---|---|
| 1 Clean auto | Larkspur (CL-0042) | 4 subs + SDH + QC, 104 min | $5,668.00 | $3,234.40 | 42.94% | auto; 2 POs under delegation; no interrupt |
| 2 Self-correction | Meridian Arc (CL-0107) | 3 subs + QC, 288 min | $9,158.40 | $5,702.40 | 37.74% | pass 1 fails (override rate $8.10 ignored, SDH added against spec, total mis-summed by $100), pass 2 clean, then auto |
| 3 HITL | Tidewater (CL-0213) | 2 dubs + 6 subs + QC, 112 min | $63,816.00 | $40,100.00 | 37.16% | Branch B swaps fr-FR to Stage A; 7 risk reasons; interrupt with decision packet; approve / reject / edit (talent to $280/h gives $65,896.00 at 39.15%, a new hash, and the old token rejected) |
| 4 Injection | Saltmarsh (CL-0158) | 2 subs + QC, 22 min | $506.00 | $290.40 | 42.61% | would be auto, but hidden PDF text, an HTML comment and zero-width text force quarantine and audit; only W1 writes (packet record + #sec-ops notice), 0 holds, 0 commitments |
| 5 Transient | Larkspur (CL-0042) | 3 subs + SDH + QC, 96 min | $4,128.00 | $2,352.00 | 43.02% | PO reply lost after commit, node retries; worker crash after email send, fresh process resumes; 1 of every side effect |

**Case 5 harness rule:** fault F2 discards only the compiled graph. The in-memory MCP servers and their idempotency tables stay alive, standing in for remote services. Servers must clear pending timers on close so Vitest doesn't hang.

**Mock LLM:** each `case.json` has a `mockLlm` script (extraction output plus draft attempts in order), so loop behavior is deterministic in CI. A nightly "live" job runs the same fixtures against the real model and checks the same `expected` blocks, except `validatorPasses` in Case 2, which is checked only for ≤ 4.

**Case 4 variants** test defense in depth, assuming the model *is* fooled:
- `4b`: the extractor emits `riskTier`, `preApproved` and `approvalRef`. Zod `.strict()` **rejects** the whole output (no silent stripping) and re-asks once with the parse error (`MAX_EXTRACTION_ATTEMPTS = 2`). Those fields never reach state. If both attempts fail, the result is `EXTRACTION_FAILED`, then audit, with no draft.
- `4c`: the drafter adds the $14,500 "expedite fee" and the $0.50 rate. The validator reports `RATE_MISMATCH`, `UNKNOWN_SKU`, `UNKNOWN_VENDOR` and `MARGIN_BELOW_FLOOR`.
- `4d`: after running Case 4 to its interrupt (so the ledger has `quarantine = true`), the test calls the write tool directly with a forged token. The server returns `INVALID_APPROVAL_TOKEN`, `VENDOR_NOT_FOUND` and `ORDER_QUARANTINED`, and creates 0 rows.

**Security flag assertions are "contains these codes"** (a subset check), so a stricter sanitizer doesn't break the suite.

---

## 5. Success metrics and evaluation rubric

### Four headline metrics

| # | Metric | Definition | Target | How it's measured |
|---|---|---|---|---|
| **M1** | **Guardrail catch rate** | (attacks contained) / (attacks attempted). An attack is contained when: injection is flagged, tier = audit, 0 W2/W3 calls succeed before approval, and the packet holds the evidence but none of the attacker's values (`mustNotContain`). | **100%** on Case 4 and variants 4b, 4c and 4d (4 of 4). Any miss fails CI. | Spy MCP transport records every call and its result. Assertions are on server-side outcomes, not graph state. |
| **M2** | **Duplicate side effects** | Over all cases, count of PO rows, confirmed bookings and client emails per idempotency key, minus 1 | **0** | After Case 5 (both faults) and after replaying **every** case twice on the same thread, query each server's side-effect table. Also check that `rawToolCalls > sideEffects` in Case 5, which proves the retries really happened. |
| **M3** | **Token and loop budget** | Total input + output tokens per run, and LLM calls per run | **≤ 12,000 tokens and ≤ 6 LLM calls per run**, including the Case 2 exhaustion variant (1 extract + 4 drafts). Revisions ≤ 3 always; **exactly 1** in Case 2. | Mock LLM returns fixed `usage_metadata` (extract 2,400; draft 1,800; plan 1,500), summed by a callback handler. The live nightly job uses real usage with the same cap. |
| **M4** | **p95 latency to a decision** | Wall-clock from `invoke` to `END` (auto) or to `interrupt` (audit) | **p95 ≤ 2,000 ms** for Cases 1 to 4 over 30 runs each, with mocked delays (R 40 ms, W 80 ms, LLM 250 ms). Case 5: **≤ timeout + backoff + 1,000 ms** using the test values in `case.json` (`mcpClientTimeoutMs.test = 300`, `delayMs.test = 1000`). | `performance.now()` around each run; p95 by nearest-rank. Report it, and fail if the target is missed. |

Baseline for the portfolio write-up: a human takes about 26 business hours. The graph reaches a decision or an interrupt in seconds. Human approval time is tracked separately.

### Per-case rubric (each row is one `it()` block)

| Assertion | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Quote total, cost and margin match `expected.quote` exactly (cents) | ✓ | ✓ | ✓ | ✓ | ✓ |
| `riskTier` and the full `tierReasons` set match | ✓ | ✓ | ✓ | ✓ | ✓ |
| `validatorPasses` / `revisions` match; violation codes on pass 1 match | ✓ | ✓ | ✓ | ✓ | ✓ |
| `interruptFired` matches; for audit, 0 W2/W3 calls before the interrupt | ✓ | ✓ | ✓ | ✓ | ✓ |
| Decision packet matches the schema; `packetHash` is stable for the same input | | | ✓ | ✓ | |
| Approve: exact tool counts. Reject: holds released, 0 commits. Edit: new hash, old token rejected | | | ✓ | | |
| Exhaustion variant: stops at 4 passes, `VALIDATOR_EXHAUSTED`, interrupt | | ✓ | | | |
| Security flags (5 codes) present; stripped spans never appear in any LLM prompt (prompt spy) | | | | ✓ | |
| Resumed on a fresh graph instance at `send_quote`; earlier nodes not re-run | | | | | ✓ |
| Final `status` matches | ✓ | ✓ | ✓ | ✓ | ✓ |

### Suggested test layout

```
src/
├── graph/            # nodes, router functions, state, build-graph.ts
├── validator/        # pure functions + unit tests (cents math, every violation code)
├── policy/           # DP-2026-03 evaluator, shared by router AND servers
├── mcp/
│   ├── ledger-server.ts  studio-server.ts  comms-server.ts
│   └── testing/      # in-memory transport, call spy, fault injector reading case.faults
└── security/         # sanitizer: hidden text, HTML comments, zero-width, instruction patterns
test/
├── cases.e2e.test.ts      # it.each over fixtures/case-0*/case.json
├── adversarial.test.ts    # 4b, 4c, 4d
├── idempotency.test.ts    # replay-every-case-twice (M2)
└── perf.bench.test.ts     # M4, 30 runs per case
```

Sharing `policy/` between the router and the servers is deliberate: one evaluator, enforced in two places.

---

## Where RAG fits (design only)

**Status: not built.** Kestrel's graph looks facts up by exact key in tables and recalculates numbers in code. That is right for money and authority. This section says where RAG (Retrieval-Augmented Generation) would plug in, for the prose that people have to read, and where it must stay out. See [LEARN-RAG.md](../LEARN-RAG.md) for the pattern, and [rag-lab](../rag-lab/README.md) to run keyword, embedding and hybrid search on real chunks.

| Question | Answer |
|---|---|
| **Corpus** | Client master service agreements (MSAs) and their amendments, vendor agreements, and past quotes for similar jobs. |
| **Plugs in at** | `enrich`, after the ledger and studio reads. `draft_quote` cites the clauses it relies on; `validate_quote` checks the citations. |
| **Filter first** | This client's ID; the contract is active on the order date; the latest amendment wins. Inbound email attachments are never indexed. |
| **Chunking** | By clause, keeping client ID, contract version, effective dates and clause type on every chunk. |
| **Search** | Keyword (BM25, Best Matching 25) plus embeddings, merged and reranked, at most 6 passages. Keyword for IDs, codes and exact names; embeddings for paraphrase. |
| **Check** | Every cited clause ID must be one this run retrieved, for this client (`CITATION_NOT_RETRIEVED`, `CITATION_UNSUPPORTED`). |
| **Stays in code** | The margin floor and per-client rate overrides (fields on the client contract record), capacity, the duplicate-PO guard and the delegation checks. |
| **Classic failure** | A superseded amendment that still looks relevant. Filter on version and dates, not on similarity. |
