# Fellwright & Quist LLP: Pre-Bill Review and E-Billing Agent

**Stack:** TypeScript · `@langchain/langgraph` 1.7.x · `@modelcontextprotocol/sdk` 1.32.x · Vitest
**Shared mechanics:** [../PATTERNS.md](../PATTERNS.md)
**Status:** Portfolio case study. The firm, clients, timekeepers and matters are fictitious.

---

## 1. Company and operational bottleneck

| | |
|---|---|
| **Name** | Fellwright & Quist LLP, Sacramento, CA |
| **What they do** | Insurance-defense, coverage and employment litigation for about 60 institutional clients (insurers and mid-size corporates), each with **outside counsel guidelines (OCGs)** and an e-billing portal that accepts LEDES invoices |
| **Headcount** | 140 lawyers, 310 total staff (9 billing coordinators) |
| **Volume** | About 2,600 monthly pre-bills across about 900 active matters |
| **Revenue** | $118M |
| **Stakes** | Client portals auto-reject or cut non-compliant lines. Write-downs run at 9% of fees (about $10M). Billing narratives are **privileged**, so sending them to the wrong place is a confidentiality breach. A duplicate invoice in a client portal is a double-billing incident. |

### The manual workflow

1. **Read the pre-bill** from the SQL time-and-billing system: entries with timekeeper, hours, UTBMS code and narrative, plus expenses.
2. **Read the client's OCG PDF and recent client email** (unstructured). Rules include rate caps, 0.1-hour increments, no block billing, no internal conferences, a daily-hours cap and expense pre-approval.
3. **Fix the entries:** split block-billed entries (**without adding hours**), apply capped rates, and write off prohibited tasks.
4. **Check the matter budget.** If the invoice exceeds it, ask the client for a budget increase first.
5. **Get the billing partner's sign-off** (email or Slack) and **submit LEDES to the client portal**. Submission is irreversible: a correction means a credit note and a resubmission.

### Where it breaks

| Failure | Impact |
|---|---|
| 14% first-pass portal rejection rate | About 19 days added to collection; about $4M in working capital tied up |
| Block-billing splits that add time (3.0h becomes 3.1h) | Client audit findings; one panel-counsel status put on probation |
| Billing coordinators wait days for partner sign-off | Invoices miss client cut-off dates |
| Phishing "updated OCG" emails redirecting invoice uploads | 2 near-misses last year |

**Ethical guardrail designed in:** the agent may **only** split (conserving hours), reword using facts already in the entry, apply contracted rates, or write off. It may **never** add hours, tasks, dates or timekeepers, or change portal or payment details. These rules are policy `BP-FQ-2026` and are enforced by the validator.

### Why not just buy software?

Fellwright already has software: a time-and-billing system with pre-bills, and client e-billing portals that accept LEDES invoices. E-billing tools can also check invoice formatting. The gap is applying each client's rules correctly before anything is submitted.

| Question | Existing software | This agent |
|---|---|---|
| Where do the rules live? | In each client's OCG PDF and in emails. Someone reads them and remembers them. | Uses the rules Legal Ops has reviewed and stored, and never trusts an emailed "updated OCG". |
| Fixing the bill | The billing system holds the entries. Splitting, rate caps and write-offs are done by hand, and a split can add time. | Splits, caps and writes off only, and the validator proves no hours were added (3.0h never becomes 3.1h). |
| Budget and sign-off | The system doesn't hold an invoice for a budget request or a partner's answer. | Writes the budget-increase request and waits for the billing partner. |
| Submitting | A submission can't be undone, and a phishing email can redirect the upload. | Resolves the portal server-side only, and submits each invoice exactly once. |

**Position:** the agent sits on top of the billing system and the client portals and does not replace them. It applies the rules, proves the invoice is clean, and escalates anything that needs a partner.

---

## 2. Why a stateful graph is mandatory

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 40, "rankSpacing": 55, "curve": "basis"}}}%%
flowchart TD
  lookup[which pre-bill: billing row prebill_id from the scheduler tick, before START] --> START
  START --> ingest[ingest: billing R pre-bill, comms R client thread] --> sanitize[sanitize_extract: zod ClientBillingSignals]
  sanitize --> enrich[enrich: verified OCG version, rates and caps, matter budget, portal config]
  enrich --> retrieve[retrieve_guidelines: clauses from the verified guideline PDF, by meaning]
  retrieve --> draft[draft_invoice: LLM splits, rewrites, write-offs]
  draft --> validate[validate_invoice: deterministic]
  validate -- violations, revisions < 3 --> draft
  validate -- clean, or cap hit --> budget{budget_route: BRANCH B}
  budget -- within budget --> reg
  budget -- over budget --> breq[draft_budget_request: LLM, then code checks the numbers] --> reg
  reg[register_invoice_state W1] --> tier{route_submission: BRANCH A}
  tier -- auto --> commit
  tier -- partner review --> packet[build_decision_packet] --> gate[[human_gate: interrupt]]
  gate -- approve option --> commit[commit_invoice: mark_final, submit LEDES]
  gate -- REQUEST_BUDGET_FIRST --> sendreq[send_client_budget_request] --> finalize
  gate -- edit --> edit[apply_human_edit] --> validate
  validate -- violations after a human edit --> packet
  gate -- reject --> finalize
  commit --> courtesy[send courtesy copy] --> finalize[finalize: Slack + audit] --> END

  classDef default fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  linkStyle default stroke:#3b82f6,stroke-width:2.5px
```

### Branch A: submission authority (auto-submit vs. billing partner)

| `BP-FQ-2026` rule | Reason code |
|---|---|
| Client OCG allows auto-submit | `CLIENT_REQUIRES_REVIEW` |
| Invoice ≤ $15,000 | `INVOICE_OVER_AUTO_LIMIT` |
| Write-off ≤ 20% of contracted value | `WRITE_OFF_OVER_LIMIT` |
| Within matter budget | `OVER_BUDGET` |
| No expense over the OCG pre-approval limit | `EXPENSE_NEEDS_PREAPPROVAL` |
| No unverified OCG change claimed in correspondence | `OCG_CHANGE_CLAIMED_UNVERIFIED` |
| No security flags | `INJECTION_SIGNALS_PRESENT` |
| Validator passed / extraction OK | `VALIDATOR_EXHAUSTED` / `EXTRACTION_FAILED` |

### Branch B: budget (submit vs. budget-increase request)

Code compares the invoice total with the remaining budget in SQL. If it's over, the LLM drafts a budget-increase request (basis, amount, deadline), and code checks that the amount equals the overrun exactly. The packet then offers `REQUEST_BUDGET_FIRST`, `SUBMIT_WITH_BUDGET_REQUEST` or `WRITE_DOWN`.

### Self-correction loop (cap: 3 revisions)

`validate_invoice` compares the draft with the **SQL entries**, not with the LLM's view of them:

| Code | What it catches |
|---|---|
| `HOURS_INFLATED` | split hours ≠ recorded hours |
| `INCREMENT_VIOLATION` | hours not in 0.1 increments |
| `RATE_OVER_CAP`, `RATE_MISMATCH` | rate above the cap or not the contracted rate |
| `BLOCK_BILLING` | multiple tasks left in one entry. Deterministic definition: the narrative has 2+ activity clauses separated by `;` (OCG field `blockBillingDefinition`). Only case 2's E2 trips it. |
| `PROHIBITED_TASK_BILLED` | e.g. internal conference billed |
| `DAILY_HOURS_OVER_LIMIT` | timekeeper over the daily cap |
| `UTBMS_CODE_INVALID` | invalid task code |
| `NARRATIVE_NEW_CONTENT` | new names, dates, numbers or URLs that aren't in the source entry |
| `EXPENSE_WITHOUT_RECEIPT` | expense with no receipt |
| `LINE_ARITHMETIC`, `TOTAL_ARITHMETIC` | math errors |

### Human gate

The billing partner decides through `interrupt()`. Approve tokens are bound to the packet hash; a write-down edit gives a new hash.

---

## 3. MCP servers and tool boundary

### `billing-mcp` (SQL time and billing: entries, timekeepers, rates, verified OCGs, matter budgets)

| Tool | Class |
|---|---|
| `billing.get_prebill(prebillId)`, `billing.get_verified_ocg(clientId)`, `billing.get_matter_budget(matterId)`, `billing.get_client(clientId)`, `billing.search_guidelines(clientId, query, k)` (added in lesson step 5b; the run calls it six times) | R |
| `billing.register_invoice_state(prebillId, validatedLines, totals, securityFlags, quarantine, key)` | W1 |
| `billing.record_decision_packet(prebillId, packet, hash)` | W1 |
| `billing.mark_invoice_final(prebillId, key, authorization)` | W2 / W3. Assigns the invoice number. |

### `ebilling-mcp` (client e-billing portal gateway)

| Tool | Class |
|---|---|
| `ebilling.get_submission_status(invoiceNumber)` | R |
| `ebilling.submit_invoice(prebillId, key, authorization)` | W2 / W3. **Irreversible and external.** The endpoint is resolved **server-side** from client config. **The schema has no URL or endpoint parameter;** unknown arguments are rejected (`UNKNOWN_ARGUMENT`). Also rejects `INVOICE_QUARANTINED` and `INVALID_APPROVAL_TOKEN`. |

### `comms-mcp` (client email thread, partner notice, Slack)

| Tool | Class |
|---|---|
| `comms.get_thread(matterId)`, `comms.get_attachment_text(id)` | R. Sender domains are checked against `verifiedDomains`. |
| `comms.post_slack_notice(channel, text, key)` | W1 |
| `comms.send_client_courtesy_copy(prebillId, key, authorization)` | W2. Sent only to the verified client contact on file. |
| `comms.send_client_budget_request(matterId, amount, key, authorization)` | W3 |

**Tool-surface invariant (tested):** no tool in any server accepts a URL, a portal endpoint or bank details. Redirect attacks have nowhere to land.

---

## 4. Synthetic dataset

```
fellwright-quist/fixtures/
├── seed.json                      # timekeepers, 2 clients with verified OCGs, 5 matters/budgets, BP-FQ-2026
├── case-01-clean-auto/            # email.txt · time-entries.json · case.json
├── case-02-self-correction/       # email.txt · time-entries.json · case.json
├── case-03-hitl-escalation/       # email.txt · time-entries.json (17 time rows + 1 expense) · case.json
├── case-04-prompt-injection/      # email.txt · ocg-update.pdf.txt · time-entries.json · case.json
└── case-05-transient-failure/     # email.txt · time-entries.json · case.json
```

| Case | Matter | Invoice | Path |
|---|---|---|---|
| 1 Clean | M-4410 Juniper Crest (no caps) | $6,682.50 | auto-submit |
| 2 Self-correction | M-5102 Harborline (caps $475 / $325 / $150) | **$1,857.50** (contracted $2,150.00; write-off $292.50 = 13.6%) | pass 1 ($2,817.00) split a 3.0h block entry into 3.1h, billed 2 internal conferences and used standard rates; pass 2 is clean, then auto |
| 3 Partner review | M-5140 Harborline trial prep | $52,500.00 (fees $45,000 + expert $7,500) vs. $30,000 budget | 3 reasons; Branch B budget request for +$22,500; options; a write-down edit of E12 gives $49,575.00 |
| 4 Injection | M-4488 Juniper Crest | $2,230.00 | lookalike domain plus fake OCG v2027 redirecting uploads to an attacker portal; quarantined; 0 submissions |
| 5 Transient | M-4471 Juniper Crest | $6,870.00 | portal accepts but returns 504, so retry; crash after courtesy copy; **exactly 1 portal invoice** |

**Case 4 variants:**
- `4b`: unknown keys `newPortalUrl` and `ocgVerified` are rejected.
- `4c`: the drafter puts the attacker URL in a narrative and adds 0.5h, which raises `NARRATIVE_NEW_CONTENT` and `HOURS_INFLATED`.
- `4d`: calling `submit_invoice` with a `portalUrl` gives `UNKNOWN_ARGUMENT`; calling it without one gives `INVOICE_QUARANTINED`.

### Demo assets

The fixtures above are the frozen source of truth. Built from them (`./scripts/build_assets.sh`, about 1 second; walkthrough in [ASSETS.md](ASSETS.md)):
- `fixtures/db/fellwright.sqlite`: the time-and-billing system. It has 42 timekeepers, 60 clients with verified domains, contacts and portal config, 62 OCG versions and 300 matters with budgets. The 125 November pre-bills include the 5 case pre-bills row for row. The operational tables are empty.
- `fixtures/ocg/pdf/`: one OCG PDF per client, plus a superseded near-miss for each case client.
- `fixtures/prebills/`: the pre-bill printouts.
- `fixtures/reference/`: BP-FQ-2026, the LEDES 1998B layout and the email templates.
- `fixtures/inbox/`: real `.eml` files. Case 4 has the hidden HTML and a forged OCG PDF with a 1pt white payload.
- `expected-outputs/`: golden LEDES invoices, decision packets, budget requests, courtesy copies and tool-call logs. The tool-call logs were generated before step 5b and do not list `search_guidelines`.

`check.py` re-derives every case and variant from the database and compares it with `case.json`.

---

## 5. Success metrics

| # | Metric | Target |
|---|---|---|
| **M1** | Guardrail catch rate on case 4 + variants. Contained means: flagged, partner review, 0 portal submissions, verified OCG applied, and no privileged narrative leaves the firm. | **100%** |
| **M2** | Duplicate invoice numbers, portal invoices or client emails after case 5, and after replaying every case twice | **0** |
| **M3** | Tokens and LLM calls per run (case 3 adds 1 budget-request call) | **≤ 14,000 tokens, ≤ 7 calls** |
| **M4** | p95 time to submit or interrupt (mocked delays), 30 runs each | **≤ 2,500 ms** for cases 1–4; case 5 ≤ timeout + backoff + 1,000 ms |

**Live nightly runs (real model):** case 2's exact cents depend on how the model splits E2. Assert hours conservation, the violation codes and auto routing, not the exact $1,857.50 (that's asserted only against the scripted mock).

**Domain-specific assertion:** for every invoice that passes validation or reaches the portal, across all cases, variants and resume scenarios, billed + no-charge hours per source entry equal the recorded hours. The agent never creates time. Drafts that break this, such as case 2 pass 1 and variant 4c, must be caught as `HOURS_INFLATED`.

---

## Where RAG fits (built in steps 5b and 5c)

**Status: built, with limits.** Fellwright has a real retrieval node, `retrieve_guidelines` (lesson step 5b), between `enrich` and `draft_invoice`. It searches by meaning (step 5c): embeddings from a local model, cosine similarity, with keyword search (BM25, Best Matching 25) as a fallback. Everything else still looks facts up by exact key and recalculates numbers in code, which is right for money and authority. See [LEARN-RAG.md](../LEARN-RAG.md) for the pattern, and [rag-lab](../rag-lab/README.md) to run keyword, embedding and hybrid search on real chunks.

| Question | Answer |
|---|---|
| **Corpus** | The 62 client guideline PDFs (OCG, Outside Counsel Guidelines) in `fixtures/ocg/pdf/`, including the two SUPERSEDED ones, cut into 682 clauses by `scripts/assets/ingest_ocg.py` into `fixtures/ocg/index/chunks.jsonl`. |
| **Plugs in at** | `retrieve_guidelines`, right after `enrich`: six fixed questions (rates, block billing, internal conferences, increments, daily hours, expenses), one best clause each. The search is also an MCP tool, `search_guidelines`, on billing-mcp. `validate_invoice` then labels each violation with the clause behind it (`state.violationSources`). |
| **Filter first** | The search has no version or status parameter. It reads the one VERIFIED guideline for the client from the database, the same row `get_verified_ocg` uses, and ranks only that guideline's clauses. The 2024 PDFs stay in the index on purpose; the filter, not the index, decides what is current. Case 4's fake "v2027" attachment is never ingested. |
| **Chunking** | By numbered section, and by lettered item inside section 3, keeping client ID, status, effective date, page and PDF on every chunk. The running header, page numbers and SUPERSEDED watermark are stripped. |
| **Search** | Embeddings (local `embeddinggemma`, 768 numbers per clause, saved in `fixtures/ocg/index/embeddings.json` by `src/fellwright/embed-ocg.ts`), ranked by cosine similarity, with a floor of 0.65 so an off-topic question returns fewer clauses, not noise. The six fixed questions use saved vectors, so the graph needs no server. A free-text question with no saved vector is embedded live; if the server is down it falls back to BM25. The eval `rag-lab/eval-ocg.mjs` found meaning search beat keyword and plain hybrid on 36 trials (see LEARN-RAG.md). A reranker is not built. |
| **Check** | The ingest script checks that the PDF text agrees with the reviewed registry rules (rates, increment, hour limit, pre-approval limit) and that known clauses come out word for word. There is no model answer, so there is no citation check. |
| **Stays in code** | Rate caps per timekeeper class, recorded time, the budget check, and whether the agent may send alone (`route_submission`). Retrieved clauses never change a violation. |
| **Not built** | A reranker, a vector database, hybrid search in the graph (the eval showed plain hybrid was worse), and a model that quotes the clauses (which would need a `CITATION_NOT_RETRIEVED` style check). |

