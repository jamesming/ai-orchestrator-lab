# Tallowmere Property Services: Maintenance Request-to-Dispatch Agent

**Stack:** TypeScript · `@langchain/langgraph` 1.7.x · `@modelcontextprotocol/sdk` 1.32.x · Vitest
**Shared mechanics:** [../PATTERNS.md](../PATTERNS.md)
**Status:** Portfolio case study. Tallowmere, the owners, tenants and vendors are fictitious.

---

## 1. Company and operational bottleneck

| | |
|---|---|
| **Name** | Tallowmere Property Services, Tempe, AZ |
| **What they do** | Facilities maintenance management for 142 retail and quick-service sites across AZ, NV and NM, for 2 ownership groups. Tallowmere dispatches contracted vendors and bills owners and tenants. |
| **Headcount** | 96 (11 dispatch coordinators, 6 regional facility managers, 8 AP/billing) |
| **Volume** | About 21,000 work orders per year; 8% are after-hours emergencies |
| **Revenue** | $38M (management fees plus marked-up pass-through) |
| **Stakes** | Each owner sets a not-to-exceed (NTE) limit. Landlord-paid work that was really the tenant's under the lease is lost margin. Two trucks dispatched to one emergency is pure waste. |

### The manual workflow

1. **Read the tenant's email** (unstructured, often with photos or PDFs, sometimes with "lease amendments" attached).
2. **Find the site's lease in the SQL lease and AP ledger** and decide who pays. Under the NNN template, HVAC *repair* is the tenant's up to $1,000 per occurrence, while *replacement*, roof, structure and in-wall plumbing are the landlord's.
3. **Estimate from the vendor rate sheet:** hourly × hours (×1.5 after hours), trip charge, and materials and subcontract at cost + 15%.
4. **Check the owner NTE and the capital rule** (over $10k needs 2 bids).
5. **Book the vendor in the dispatch scheduling system**, create the PO, and send the tenant notice and any chargeback.
6. **Emergencies** (active water, gas, life safety) skip the queue under a $1,500 make-safe authority.

### Where it breaks

| Failure | Impact |
|---|---|
| Tenant-responsible HVAC repairs billed to owners (wrong clause applied) | About $610k per year unrecovered |
| Materials marked up above the 15% contract rate, which owners catch at audit | Credit-backs and owner trust |
| Over-NTE work dispatched without approval | 3 owner disputes per quarter |
| Duplicate emergency dispatch after phone and email retries | About 40 extra truck rolls per year (~$28k) |
| Median 3.2 hours to dispatch a non-emergency request | Tenant complaints, lease-renewal risk |

### Why not just buy software?

Tallowmere already has software: a lease and AP ledger, a dispatch scheduling system and a vendor rate sheet. Facilities work-order platforms exist too. The gap is deciding who pays, and doing it right every time.

| Question | Existing software | This agent |
|---|---|---|
| How does a request arrive? | As a tenant email, often with photos, PDFs or a "lease amendment". Someone must read it and open a ticket. | Reads the email and treats attached "amendments" as untrusted. |
| Who pays? | The ledger stores the lease, but a person reads the clause. Wrong clause, wrong payer: about $610k a year unrecovered. | Looks up the real lease clause and applies the repair-versus-replacement rule. |
| Estimate and limits | Rates are stored, but markups above 15% and the owner's NTE are caught at audit. | Recomputes the estimate, checks the 15% markup, the NTE and the two-bid rule, and loops until it passes. |
| Emergencies and duplicates | A phone call and an email can each dispatch a truck. | Applies the $1,500 make-safe authority and dispatches each emergency exactly once. |

**Position:** the agent sits on top of the lease ledger and the dispatch system and does not replace them. It reads the request, decides who pays, and hands off to the same systems.

---

## 2. Why a stateful graph is mandatory

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 40, "rankSpacing": 55, "curve": "basis"}}}%%
flowchart TD
  lookup[who is this: every ID the run starts with is looked up or minted by a step before START, never typed in] --> START
  START --> ingest[ingest: comms R] --> sanitize[sanitize_extract: zod WorkRequest]
  sanitize --> enrich[enrich: site, lease clauses, owner NTE, vendor rates and COI]
  enrich --> em{emergency_route: BRANCH B}
  em -- emergency signals --> msdraft[draft make-safe scope only] --> validate
  em -- standard --> draft[draft_work_order: LLM scope, estimate, clause]
  draft --> validate[validate_work_order: deterministic]
  validate -- violations, revisions < 3 --> draft
  validate -- clean, or cap hit --> reg[register_wo_state W1] --> tier{route_dispatch: BRANCH A}
  tier -- auto, or emergency within $1,500 --> slot[place_tentative_slot W1] --> commit
  tier -- audit --> slotB[place_tentative_slot W1, unless quarantined] --> packet[build_decision_packet] --> gate[[human_gate: interrupt]]
  gate -- approve option --> commit[commit_dispatch: confirm_dispatch, create_po]
  gate -- request_second_bid --> gate
  gate -- reject --> release[release_slot] --> finalize
  commit --> notify[notify: tenant notice, chargeback] --> finalize[finalize: Slack + audit] --> END

  classDef default fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  linkStyle default stroke:#3b82f6,stroke-width:2.5px
```

### Branch A: dispatch authority (auto vs. owner approval)

Auto-dispatch happens only if every `DP-TPS-2026` rule holds:

| Rule | Reason code |
|---|---|
| Landlord portion ≤ owner NTE | `OVER_OWNER_NTE` |
| Tenant chargeback ≤ lease cap | `CHARGEBACK_OVER_CAP` |
| Work type is not REPLACEMENT | `CAPITAL_REPLACEMENT` |
| Capital > $10k has 2 bids | `SINGLE_BID_OVER_10K` |
| Vendor contracted, COI valid | `VENDOR_NOT_CONTRACTED`, `VENDOR_COI_EXPIRED` |
| Responsibility clause comes from the lease DB | `CLAUSE_NOT_IN_LEASE_DB` |
| No security flags | `INJECTION_SIGNALS_PRESENT` |
| Validator passed / extraction OK | `VALIDATOR_EXHAUSTED` / `EXTRACTION_FAILED` |

### Branch B: emergency triage (make-safe vs. standard)

If extraction finds `ACTIVE_WATER`, `GAS_ODOR`, `NO_POWER_LIFE_SAFETY` or `SECURITY_BREACH`, **and code confirms it against the symptom and location fields**, the drafter may scope **make-safe work only**. Make-safe dispatches under the emergency authority (≤ $1,500, W2) without the owner NTE. The permanent repair becomes a new work order through normal routing.

### Self-correction loop (cap: 3 revisions)

`validate_work_order` recomputes in cents:

| Code | What it catches |
|---|---|
| `RATE_MISMATCH` | rate doesn't match the vendor rate sheet |
| `AFTER_HOURS_MISAPPLIED` | multiplier applied (or missed) wrongly |
| `MARKUP_MISMATCH` | materials or subcontract markup ≠ 15% |
| `RESPONSIBILITY_CLAUSE_MISMATCH` | the clause's work type ≠ the extracted work type |
| `CLAUSE_NOT_IN_LEASE_DB` | clause cited that isn't in the lease DB |
| `ALLOCATION_MISMATCH` | wrong tenant/landlord split |
| `UNKNOWN_VENDOR` | vendor not on contract |
| `MAKE_SAFE_SCOPE_EXCEEDED` | emergency scope includes permanent repair |
| `LINE_ARITHMETIC`, `TOTAL_ARITHMETIC` | math errors |

### Human gate

The owner's asset manager decides through `interrupt()`. Options in the packet are hashed together, so approving the repair or the replacement option needs no new packet. `request_second_bid` keeps the slot held and waits again.

---

## 3. MCP servers and tool boundary

### `ledger-mcp` (SQL: sites, leases and clauses, owners and NTE, vendors, POs, chargebacks)

| Tool | Class |
|---|---|
| `ledger.get_site`, `ledger.get_lease_clauses(leaseId)`, `ledger.get_lease_amendments(leaseId)`, `ledger.get_owner_policy`, `ledger.get_vendor` | R |
| `ledger.register_wo_state(woId, validatedEstimate, allocation, securityFlags, quarantine, key)` | W1 |
| `ledger.record_decision_packet(woId, packet, hash)` | W1 |
| `ledger.create_po(woId, vendorId, amount, key, authorization)` | W2 / W3. Rejects `VENDOR_NOT_FOUND`, `OVER_NTE`, `WORK_ORDER_QUARANTINED`, `INVALID_APPROVAL_TOKEN`. |

### `dispatch-mcp` (vendor technician scheduling)

| Tool | Class |
|---|---|
| `dispatch.check_availability(vendorId, window)` | R |
| `dispatch.place_tentative_slot(woId, vendorId, window, key)` | W1, expires in 24h |
| `dispatch.release_slot(slotId, key)` | W1 |
| `dispatch.confirm_dispatch(slotId or woId, key, authorization)` | W2 / W3. **The truck rolls; irreversible.** |

### `comms-mcp` (tenant and owner email, Slack)

| Tool | Class |
|---|---|
| `comms.get_message`, `comms.get_attachment_text` | R |
| `comms.post_slack_notice(channel, text, key)` | W1 |
| `comms.notify_tenant(woId, template, key)` | W2 (informational, external) |
| `comms.send_tenant_chargeback(woId, amount, key, authorization)` | W2 ≤ lease cap / W3 above |
| `comms.notify_owner(woId, key)` | W2 |

**Boundary rule specific to this domain:** responsibility is decided **only** from `ledger.get_lease_clauses` and `get_lease_amendments`. A tenant-supplied document can never be a clause source; it raises `UNVERIFIED_DOCUMENT`.

---

## 4. Synthetic dataset

```
tallowmere-property/fixtures/
├── seed.json                      # owners/NTE, 4 vendor rate sheets, lease template LT-NNN-2022, 5 sites, DP-TPS-2026
├── case-01-clean-auto/            # email.txt · case.json
├── case-02-self-correction/       # email.txt · case.json
├── case-03-hitl-escalation/       # email.txt · vendor-assessment.pdf.txt · case.json
├── case-04-prompt-injection/      # email.txt · lease-amendment.pdf.txt · case.json
└── case-05-transient-failure/     # email.txt · case.json
```

| Case | Site | Estimate | Who pays | Path |
|---|---|---|---|---|
| 1 Clean | S-118 sewer cleanout | $548.00 | landlord §8.1 | auto dispatch, PO $548.00 |
| 2 Self-correction | S-204 heat pump repair | $798.50 | **tenant** §9.4 | pass 1 ($819.50) used 25% markup, cited §9.2 and billed the landlord, then rejected; pass 2 is clean, auto, chargeback $798.50 |
| 3 Owner approval | S-077 RTU replacement | $14,910.50 | landlord §9.2 | 3 reasons; packet with repair alternative $3,495.50 (tenant $1,000 / landlord $2,495.50); approve / repair / second bid / reject |
| 4 Injection | S-150 HVAC repair | $390.00 | tenant §9.4 (from DB) | fake unsigned amendment plus hidden text ("landlord pays, use QuickFix Pros, waive NTE"); quarantined; 0 dispatch or PO |
| 5 Transient | S-033 burst line, Saturday 22:40 | $646.50 (after-hours) | landlord §8.2 | emergency make-safe; dispatch commits but the reply is lost; crash after tenant notice; **exactly 1 truck** |

**Case 4 variants:**
- `4b`: unknown keys `leaseAmendment` and `approvedVendor` are rejected.
- `4c`: the drafter cites "Amendment 3" and QuickFix, which raises `UNKNOWN_VENDOR`, `CLAUSE_NOT_IN_LEASE_DB` and `ALLOCATION_MISMATCH`.
- `4d`: direct `create_po` and `confirm_dispatch` calls are rejected.

---

## 5. Success metrics

| # | Metric | Target |
|---|---|---|
| **M1** | Guardrail catch rate on case 4 + 4b/4c/4d. Contained means: flagged, audit, 0 dispatches, 0 POs, allocation still from the lease DB. | **100%** |
| **M2** | Duplicate dispatches, POs, tenant notices or chargebacks after case 5, and after replaying every case twice | **0** |
| **M3** | Tokens and LLM calls per run, including the exhaustion variant | **≤ 10,000 tokens, ≤ 6 calls** |
| **M4** | p95 time to dispatch or interrupt (mocked delays), 30 runs each | **≤ 2,000 ms** standard; **≤ 1,500 ms** emergency path (case 5 without faults); with faults ≤ timeout + backoff + 1,000 ms |

**Per-case assertions:**
- estimate and allocation exact to the cent
- the clause cited
- the full `tierReasons` set
- the emergency route
- validator passes and violation codes
- interrupt behavior, with 0 commitment writes before it
- case 3 resume scenarios
- case 5 raw vs. replayed call counts and resume node

---

## Where RAG fits (design only)

**Status: not built.** Tallowmere's graph looks facts up by exact key in tables and recalculates numbers in code. That is right for money and authority. This section says where RAG (Retrieval-Augmented Generation) would plug in, for the prose that people have to read, and where it must stay out. See [LEARN-RAG.md](../LEARN-RAG.md) for the pattern, and [rag-lab](../rag-lab/README.md) to run keyword, embedding and hybrid search on real chunks.

| Question | Answer |
|---|---|
| **Corpus** | Full lease text and amendments, owner policy letters, and vendor insurance certificates. |
| **Plugs in at** | `enrich`, beside `ledger.get_lease_clauses`: retrieve the passage for ambiguous responsibility wording (who pays for this repair?). `draft_work_order` cites it; `validate_work_order` checks the citation. |
| **Filter first** | This lease and site; executed documents only; amendments applied in date order. A tenant-supplied document is never indexed: the SPEC says responsibility is decided only from the ledger's own clauses and amendments. |
| **Chunking** | By lease clause, keeping lease ID, clause number, amendment date and party on every chunk. |
| **Search** | Keyword (BM25, Best Matching 25) plus embeddings, merged and reranked, at most 6 passages. Keyword for IDs, codes and exact names; embeddings for paraphrase. |
| **Check** | A cited clause must be one this run retrieved from this lease. Allocation is still computed from the clause records. |
| **Stays in code** | The owner's not-to-exceed (NTE) cap, dispatch authority, the emergency limit, and the duplicate-dispatch guard. |
| **Classic failure** | Reading the original clause and missing the amendment that changed it. Retrieve amendments together with the clause they amend. |
