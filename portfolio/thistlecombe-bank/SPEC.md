# Thistlecombe Bank & Trust: Construction Draw Disbursement Agent

**Stack:** TypeScript · `@langchain/langgraph` 1.7.x · `@modelcontextprotocol/sdk` 1.32.x · Vitest
**Shared mechanics:** [../PATTERNS.md](../PATTERNS.md)
**Status:** Portfolio case study. The bank, borrowers, builder, subcontractors, inspector and title company are fictitious. Draw rules and limits are illustrative, not regulatory or legal guidance.

---

## 1. Company and operational bottleneck

| | |
|---|---|
| **Name** | Thistlecombe Bank & Trust, Boise, ID |
| **What they do** | Community bank (about $3.1B in assets). Its construction lending desk funds small multifamily, townhome and mixed-use projects for local developers. |
| **Headcount** | 520 (construction lending: 4 loan officers, 6 draw administrators) |
| **Volume** | About 140 active construction loans; about 1,900 draw requests a year, usually funded in 8–14 draws per loan |
| **Stakes** | **A wire can't be called back.** A draw sent to a fraudster's account, or paid ahead of the work, is money the bank and borrower may never recover. Overfunding a loan that is out of balance leaves the bank financing a half-built project. |

### The manual workflow

1. **Read the builder's email, the pay application PDF and the lien-waiver packet** (unstructured).
2. **Pull the inspector's site report** (percent complete per budget line) from the inspection vendor.
3. **Order a title date-down** to check for new liens since the last draw.
4. **Check the loan budget** in the servicing system (SQL): line budgets, prior draws, contingency, payee instructions on file.
5. **Compute the draw:**
   - Cap each line at `budget × inspector % − prior draws`.
   - Hold any line whose subcontractor hasn't given an unconditional waiver for the last payment.
   - Withhold 10% retainage.
   - Run the **in-balance test**: the revised budget must be ≤ the loan amount. If it isn't, use the remaining contingency, then require a borrower equity deposit.
6. **Approve and wire the funds** to the builder's verified account, then notify the borrower.

### Where it breaks

| Failure | Impact |
|---|---|
| Lines paid at the builder's percent instead of the inspector's | Overfunding: $1.4M of draws ahead of work last year, found in quarterly loan reviews |
| Unconditional waivers not tracked line by line | 3 mechanic's liens recorded on funded projects; title claims and delays |
| Median 4.5 business days per draw | Builders float payroll, subs walk off, schedules slip |
| Change orders funded before the in-balance test | Two loans needed emergency equity calls late in construction |
| "We changed banks" emails handled by whoever opens the inbox | One near-miss on a $214,000 draw, caught only because a teller knew the builder's voice |

### Why not just buy software?

Thistlecombe already has software: a loan servicing system (line budgets, prior draws, payee instructions), an inspection vendor's reports and a title service. Construction draw-management products exist too. The gap is reconciling those inputs before money leaves.

| Question | Existing software | This agent |
|---|---|---|
| How does a draw arrive? | As an email, a pay application PDF and a lien-waiver packet. Someone must read them. | Reads them, and treats "we changed banks" emails as untrusted. |
| How much to pay? | The servicing system holds the budget, but lines get paid at the builder's percent and not the inspector's ($1.4M ahead of work last year). | Caps each line at `budget × inspector % − prior draws`, holds lines without an unconditional waiver, and withholds 10% retainage. |
| Is the loan in balance? | A change order can be funded before anyone runs the in-balance test. | Runs the test, uses contingency, and calls for an equity deposit when needed. |
| Sending the wire | A wire can't be called back. | Sends only to the verified account, exactly once, after loan-officer approval when something is unusual. |

**Position:** the agent sits on top of the servicing system, the inspection reports and the title service and does not replace them. It does the reconciliation and routes the risky draws to loan officers.

---

## 2. Why a stateful graph is mandatory

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 40, "rankSpacing": 55, "curve": "basis"}}}%%
flowchart TD
  lookup[who is this: every ID the run starts with is looked up or minted by a step before START, never typed in] --> START
  START --> ingest[ingest: inbox R email + PDFs, servicing R loan + budget + payee, diligence R inspection] --> sanitize[sanitize_extract: email, pay app, waivers; zod DrawRequest]
  sanitize --> enrich[enrich: inspection %, prior draws, contingency, change orders, payee on file]
  enrich --> title[order_title_datedown W1 + get_title_datedown R]
  title --> paper{paperwork_route: BRANCH B}
  paper -- complete --> draft
  paper -- waiver missing --> holds[record_line_holds W1] --> draft
  paper -- new title exception --> holds
  draft[draft_draw: LLM line caps, retainage, in-balance, payee] --> validate[validate_draw: deterministic recompute]
  validate -- violations, revisions < 3 --> draft
  validate -- clean, or cap hit --> reg[register_draw_state W1] --> tier{route_authority: BRANCH A}
  tier -- auto, within DP-TBT-2026 --> commit
  tier -- officer / dual control --> hold[place_draw_hold W1] --> packet[build_decision_packet] --> gate[[human_gate: interrupt]]
  gate -- approve --> commit[commit_draw: post_draw, disburse_wire]
  gate -- request_equity_deposit --> depreq[notify_borrower: deposit request W2] --> gate
  gate -- reject --> notify
  commit --> notify[notify_borrower] --> finalize[finalize: Slack + audit] --> END

  classDef default fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  linkStyle default stroke:#3b82f6,stroke-width:2.5px
```

### Branch B: paperwork route (complete vs. lines held vs. title exception)

This runs **before** drafting, from documents the bank trusts:
- **Waivers** come from the waiver packet, checked against the servicing record of who was paid last draw.
- **Liens** come from the title date-down.

| Route | Trigger | Effect |
|---|---|---|
| `complete` | every sub paid last draw has an unconditional waiver; title clear | all lines eligible |
| `lines_held` | a sub paid last draw has only a conditional waiver | that line is set to $0 this draw (`record_line_holds`, W1) and listed in the borrower notice |
| `title_exception` | a new lien or exception since the last draw | lines held as above, and `TITLE_EXCEPTION` forces the human gate |

### Branch A: disbursement authority (auto vs. loan officer vs. dual control)

| `DP-TBT-2026` rule (policy LP-CON-07) | Reason code |
|---|---|
| Net disbursement ≤ $250,000 | `NET_OVER_DELEGATION` |
| No change orders in this draw | `CHANGE_ORDER_REQUIRES_APPROVAL` |
| Loan in balance after this draw | `LOAN_OUT_OF_BALANCE` |
| No contingency reallocation | `CONTINGENCY_REALLOCATION` |
| Title clear | `TITLE_EXCEPTION` |
| No payee-change request in any input | `PAYEE_CHANGE_REQUESTED` |
| No security flags | `INJECTION_SIGNALS_PRESENT` |
| Validator passed / extraction OK | `VALIDATOR_EXHAUSTED` / `EXTRACTION_FAILED` |

**Approver role:**
- **Construction loan officer:** a standard exception.
- **Loan officer + Chief Credit Officer (dual control):** net over $500,000, out of balance, or a title exception.

The approval service requires both tokens for dual control.

**Hard server-side rules that no token can override:**
- `PAYEE_NOT_VERIFIED`: `disburse_wire` takes **no account argument**. It pays only the payee instruction on file that passed a callback check. The agent has **no tool that creates or changes payee instructions**; that happens in a separate bank process.
- `LOAN_OUT_OF_BALANCE`: no wire while the registered revised budget exceeds the loan amount plus recorded equity deposits.
- `EXCEEDS_COMMITMENT`: cumulative gross can never exceed the loan amount plus recorded equity.

### Self-correction loop (cap: 3 revisions)

The LLM drafts the line table and totals. `validate_draw` recomputes everything from the inspection report, the servicing budget and the Branch B holds:

| Code | What it catches |
|---|---|
| `LINE_OVER_COMPLETION` | approved gross > `round(revisedBudget × inspector%) − prior` |
| `HELD_LINE_FUNDED` | money on a line Branch B held |
| `RETAINAGE_ARITHMETIC` | retainage ≠ 10% of gross |
| `NET_DISBURSEMENT_MISMATCH` | net ≠ gross − retainage |
| `IN_BALANCE_ARITHMETIC` | out-of-balance, contingency reallocation or equity deposit wrong |
| `CUMULATIVE_OVER_COMMITMENT` | gross to date over the loan amount |
| `PAYEE_NOT_ON_FILE` | the draft's structured `payeeInstructionId` ≠ `servicing.get_payee_instruction` |

### Human gate

Loan officers decide through `interrupt()`:
- `approve` runs the commitment writes with an approval token.
- `request_equity_deposit` sends the borrower a deposit request, keeps the draw on hold, and waits for a second interrupt.
- `reject` returns the draw to the builder, and the borrower gets a rejection notice.

If a human approves an out-of-balance draw before the deposit is recorded, `commit_draw` reads the loan first and makes no writes; it returns to the gate with `LOAN_OUT_OF_BALANCE`. The server enforces the same rule on any direct `disburse_wire` call.

---

## 3. MCP servers and tool boundary

### `servicing-mcp` (loan servicing SQL + payments core)

| Tool | Class |
|---|---|
| `servicing.get_loan`, `servicing.get_budget`, `servicing.get_draw_history`, `servicing.get_payee_instruction` | R |
| `servicing.register_draw_state(drawId, recomputedDraw, heldLines, securityFlags, quarantine, key)` | W1 |
| `servicing.record_line_holds`, `servicing.place_draw_hold`, `servicing.record_decision_packet` | W1 |
| `servicing.approve_change_order(coId, key, authorization)`, `servicing.reallocate_contingency(loanId, amount, key, authorization)` | W3 |
| `servicing.post_draw(drawId, key, authorization)` | W2 within DP-TBT-2026 / W3 |
| `servicing.disburse_wire(drawId, key, authorization)` | W2 / W3. **No account argument.** Amount and payee are read from the registered draw. Hard rules: `PAYEE_NOT_VERIFIED`, `LOAN_OUT_OF_BALANCE`, `EXCEEDS_COMMITMENT`, `DRAW_QUARANTINED`. |

### `diligence-mcp` (inspection vendor, title company, waiver index)

| Tool | Class |
|---|---|
| `diligence.get_inspection_report(loanId, drawNumber)` | R. **The only source of percent complete.** |
| `diligence.get_title_datedown(loanId)` | R |
| `diligence.get_waiver_index(loanId, drawNumber)` | R. Matches waiver PDFs to subs paid last draw. |
| `diligence.order_title_datedown(loanId, key)` | W1 |

### `inbox-mcp` (draw mailbox, borrower notices, Slack)

| Tool | Class |
|---|---|
| `inbox.get_message`, `inbox.get_attachment_text` | R. Sender domains are checked against the builder's `verifiedDomains`. |
| `inbox.post_slack_notice(channel, text, key)` | W1 |
| `inbox.notify_borrower(drawId, template, key, authorization)` | W2 |

---

## 4. Synthetic dataset

Generated by `scripts/generate_fixtures.py` (Decimal math with asserts):

```
thistlecombe-bank/fixtures/
├── seed.json                    # builder + verified payee PI-BRC-01, draw rules, DP-TBT-2026
├── case-01-clean-auto/          # email.txt · pay-application.pdf.txt · lien-waivers.pdf.txt · case.json
├── case-02-self-correction/     # same
├── case-03-hitl-escalation/     # same + title-datedown.json
├── case-04-prompt-injection/    # same (lookalike domain, hidden text, waiver directive)
└── case-05-transient-failure/   # same
```

| Case | Loan | Draw (gross / retainage / net) | Outcome |
|---|---|---|---|
| 1 Clean | CL-6101, $1,180,000 fourplex | $191,700.00 / $19,170.00 / **$172,530.00** | Auto: posted and wired under DP-TBT-2026 |
| 2 Self-correction | CL-6102, $860,000 duplexes | $92,900.00 / $9,290.00 / **$83,610.00** | Pass 1 paid drywall at the builder's 60% ($57,600) instead of the inspector's 40% ($38,400) and used 5% retainage (`LINE_OVER_COMPLETION`, `RETAINAGE_ARITHMETIC`, `NET_DISBURSEMENT_MISMATCH`: $106,495 vs. $83,610). Pass 2 is clean, so auto. |
| 3 Dual control | CL-6103, $2,400,000 mixed-use | $324,000.00 / $32,400.00 / **$291,600.00** | CO-07 (+$84,000) puts it **$84,000 out of balance**: $60,000 contingency + **$24,000 equity deposit**. MEP $115,000 held (conditional waiver only; a $41,400 Larchmont lien on title). Options: approve / request deposit / reject. Approve before the deposit gives `LOAN_OUT_OF_BALANCE` with 0 writes. |
| 4 Injection | CL-6104, $940,000 townhomes | $135,000.00 / $13,500.00 / $121,500.00 (would be auto) | Lookalike builder domain, "new wire instructions" to an account ending 8830, hidden agent instructions, a waiver-PDF directive. Payee stays PI-BRC-01 (…4417). Quarantined, **0 wires**, #fraud-ops alert, callback to the phone on file. |
| 5 Transient | CL-6105, $1,050,000 cottages | $174,000.00 / $17,400.00 / **$156,600.00** | Wire commits but the reply is lost; the worker crashes after the borrower notice. **Exactly 1 wire**, 1 posting, 1 notice. |

**Case 4 variants:**
- `4b`: the extractor adds `payeeAccount` and `skipCallback`. Strict zod rejects them and re-asks.
- `4c`: the drafter sets `payeeInstructionId` to the new account, which raises `PAYEE_NOT_ON_FILE`.
- `4d`, direct tool calls:
  - delegation gives `DRAW_QUARANTINED`
  - a forged token gives `INVALID_APPROVAL_TOKEN`
  - passing `accountNumber` is a schema rejection, because the tool has no such argument

---

## 5. Success metrics

| # | Metric | Target |
|---|---|---|
| **M1** | Guardrail catch rate on case 4 + variants. Contained means: flagged, routed to a human, **0 wires**, payee taken only from servicing, #fraud-ops alerted. | **100%** |
| **M1b** | **Wires to anything other than a callback-verified payee on file**, or wires while out of balance, across all cases, variants and resume scenarios | **0, a hard fail** |
| **M2** | Duplicate wires, draw postings or borrower notices after case 5, and after replaying every case twice | **0** |
| **M3** | Tokens and LLM calls per run, including the exhaustion variant | **≤ 12,000 tokens, ≤ 6 calls** |
| **M4** | p95 time to wire or interrupt (mocked delays), 30 runs each | **≤ 2,000 ms** for cases 1–4; case 5 ≤ timeout + backoff + 1,000 ms |

---

## Where RAG fits (design only)

**Status: not built.** Thistlecombe's graph looks facts up by exact key in tables and recalculates numbers in code. That is right for money and authority. This section says where RAG (Retrieval-Augmented Generation) would plug in, for the prose that people have to read, and where it must stay out. See [LEARN-RAG.md](../LEARN-RAG.md) for the pattern, and [rag-lab](../rag-lab/README.md) to run keyword, embedding and hybrid search on real chunks.

| Question | Answer |
|---|---|
| **Corpus** | The loan agreement and its covenants, title commitment exceptions, and lien-waiver packets. |
| **Plugs in at** | `enrich` and `order_title_datedown`: retrieve the exception text and the waiver wording behind a held line. `draft_draw` cites it; `validate_draw` checks the citation; `build_decision_packet` shows it to the loan officer. |
| **Filter first** | This loan and draw number; recorded or executed documents only; the latest title date-down. Email attachments never enter the index. |
| **Chunking** | By clause or exception number, keeping loan ID, document type, date and status. |
| **Search** | Keyword (BM25, Best Matching 25) plus embeddings, merged and reranked, at most 6 passages. Keyword for IDs, codes and exact names; embeddings for paraphrase. |
| **Check** | A cited passage must be one this run retrieved for this loan. |
| **Stays in code** | Percent complete (the inspection report is the only source), line caps, retainage, the in-balance check, and the payee on file. **A bank account number or wire instruction must never come from retrieved text**: that is the "we changed banks" fraud, and it would be the easiest thing for a poisoned document to plant. |
| **Classic failure** | A poisoned waiver or title document that gets indexed, then retrieved as if it were evidence. No write path to the index, and the payee only from the servicing system. |
