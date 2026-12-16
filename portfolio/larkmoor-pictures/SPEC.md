# Larkmoor Pictures: Library Title Licensing (Avails-to-License) Agent

**Stack:** TypeScript · `@langchain/langgraph` 1.7.x · `@modelcontextprotocol/sdk` 1.32.x · Vitest · retrieval over executed contracts (RAG)
**Shared mechanics:** [../PATTERNS.md](../PATTERNS.md)
**Status:** Portfolio case study. Larkmoor, its films, licensees, licensors and music publishers are fictitious. Rates and rules are illustrative.

---

## 1. Company and operational bottleneck

| | |
|---|---|
| **Name** | Larkmoor Pictures, Burbank, CA |
| **What they do** | Film and TV studio. Its Worldwide Distribution group licenses about 1,400 library films to streamers and broadcasters by territory, media (SVOD, AVOD, Pay-TV) and window. |
| **Headcount** | 2,300 (avails and clearances: 9 analysts; contracts administration: 5; Business & Legal Affairs: 12) |
| **Volume** | About 2,600 license requests a year, typically 3 to 20 titles each |
| **Stakes** | **A signed license can't be taken back.** Granting rights the studio doesn't hold, or a second exclusive grant over the same window, is a breach of contract. Licensing a film with a song not cleared for that country brings infringement claims and forced takedowns. |

### The manual workflow

1. **Read the buyer's email and term sheet** (unstructured): titles, territory, media, window, exclusivity, proposed fee.
2. **Check avails** in the rights management system: rights-in expiry, territory exceptions, restrictions, existing out-licenses.
3. **Read the contracts** behind each title in the CLM (contract lifecycle management) repository: rights-in agreements, music sync licenses and amendments, out-licenses with holdbacks. These run to 40 pages or more, and the avails system often lags them.
4. **Price the deal:**
   - Rate card fee = annual rate × territory factor × exclusivity factor × months ÷ 12.
   - Cap each title's window at its rights-in expiry.
   - Drop any title that is carved out or conflicts with another license.
   - Check the discount against the 10% limit.
5. **Get approvals**, then **grant the rights** in the avails system, **issue the license** for e-signature, **book revenue** in the ERP, and confirm to the buyer.

### Where it breaks

| Failure | Impact |
|---|---|
| Avails system out of date with executed amendments and holdbacks | Two exclusive windows double-granted last year; **$3.2M** in settlements |
| Music clearance buried in sync licenses | 11 titles delivered with songs not cleared for that country; takedowns and re-edits |
| Median **9 business days** from request to license | Buyers' programming slots close; deals lost to other studios |
| Discounts given case by case, below rate card | About **$2.1M** a year of estimated pricing leakage |
| Buyer-supplied "amendments" and side letters taken at face value | One near-miss: a buyer-drafted music amendment almost cleared a title for France |

### Why not just buy software?

Larkmoor already has software for this: an avails database (`v_avails`) and a contract index. The problem is not a missing tool. The system is out of date relative to the signed paper, and no product fixes that on its own.

| Question | A rights-management platform | This agent |
|---|---|---|
| Where does the truth come from? | Whatever people entered. Amendments, holdbacks and side letters that never got keyed in are invisible. | Reads the executed contracts and cross-checks them against the database, so stale records show up as discrepancies. |
| Music clearance, pricing, discount limits | Mostly out of scope. Analysts still do these by hand. | Checks songs by territory, prices from the rate card, and enforces the 10% discount limit. |
| Request to signed deal | Records the result. A person still reads the email, prepares the schedule and chases approvals. | Runs the whole path: request, checks, approvals, license schedule, e-signature, revenue booking, buyer notice. |
| Risky deals | Flags a conflict if the data is right. | Stops at the human gate for exclusives, deep discounts and anything unusual, and logs every decision. |

**Position:** the agent sits on top of the existing systems and does not replace them. It catches what the database misses, escalates the risky deals, and writes back to the same avails, deal desk and ERP systems through the MCP tools in section 3. A better platform and cleaner data would still help, and the agent would make that cleanup cheaper by flagging every mismatch it finds.

---

## 2. Why a stateful graph is mandatory

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 40, "rankSpacing": 55, "curve": "basis"}}}%%
flowchart TD
  lookup[who is this: subject request number to deals R licensee, before START] --> START
  START --> ingest[ingest: comms R email + term sheet, deals R licensee + MLA + rate card] --> sanitize[sanitize_extract: zod LicenseRequest]
  sanitize --> retrieve[retrieve_rights: rights R get_avails per title + search_contracts RAG, status=EXECUTED]
  retrieve --> route{rights_route: BRANCH B}
  route -- clear --> draft
  route -- carve_out --> carve[record_title_carveouts W1] --> draft
  route -- conflict / stale avails --> carve
  draft[draft_deal: LLM schedule, windows, fees, citations] --> validate[validate_deal: deterministic recompute + citation check]
  validate -- violations, revisions < 3 --> draft
  validate -- clean, or cap hit --> reg[register_deal_state W1] --> tier{route_authority: BRANCH A}
  tier -- auto, within DP-LMP-2026 --> commit
  tier -- VP / dual control --> hold[place_avails_hold W1] --> packet[build_decision_packet] --> gate[[human_gate: interrupt]]
  gate -- approve --> commit[commit_deal: grant_license, issue_license_agreement]
  gate -- counter_offer --> counter[notify_licensee: counter W2] --> gate
  gate -- reject --> notify
  commit --> book[book_revenue] --> notify[notify_licensee] --> finalize[finalize: Slack + audit] --> END

  classDef default fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  linkStyle default stroke:#3b82f6,stroke-width:2.5px
```

### Retrieval: RAG explains and cross-checks, records decide

`retrieve_rights` makes two kinds of calls per title. Neither is an LLM call.
- **`rights.get_avails`** (structured): rights-in expiry, territory exceptions, restrictions, out-licenses.
- **`rights.search_contracts`** (RAG over the CLM contract index): rights-in grant, music sync licenses, out-licenses and holdbacks.

How the index is built:
- It is chunked by clause.
- Each chunk carries **clause metadata** (titleIds, territories, exclusions, windows). Contracts admins review that metadata at CLM ingest; it isn't written by this agent's LLM.
- Retrieval is hybrid (BM25 + embeddings), then reranked to `k = 6`. A hard filter `status = EXECUTED AND titleId = ?` is applied first.

| Rule | Why |
|---|---|
| Only `EXECUTED` documents are retrievable | A draft amendment under negotiation is not a right (case 4e) |
| Inbound email attachments are **never indexed** | A buyer can't plant "evidence" (case 4) |
| The agent has **no tool that writes to the index** | Retrieval poisoning needs a write path; there isn't one |
| Routing reads the avails record **and** chunk metadata, never LLM-summarized text | The model explains rights but doesn't decide them |
| Index restriction missing from the avails DB → `AVAILS_RECORD_STALE` | This is the double-grant failure from §1, caught before it happens (case 3) |

Tests use a deterministic lexical retriever over `fixtures/corpus/chunks.jsonl` (17 chunks, `sha256` per chunk). Each case lists `mustRetrieve` chunk IDs per title. Live embeddings run only in the nightly eval (§6).

**Built versus designed.** The lessons build the hard `EXECUTED` filter, BM25 search (`searchContracts`) and the citation checks (`CITATION_MISSING`, `CITATION_NOT_RETRIEVED`, `CITATION_UNSUPPORTED`). Embeddings, hybrid merging and the rerank described above are design. To see what embeddings add, run [rag-lab](../rag-lab/README.md). Pattern guide: [LEARN-RAG.md](../LEARN-RAG.md).

### Branch B: rights route (clear vs. carve-out vs. conflict)

Computed per title, before drafting:

| Route | Trigger | Effect |
|---|---|---|
| `clear` | rights-in covers territory + media; no restriction; no overlapping out-license | Title offered. The window is capped at rights-in expiry if needed. |
| `carve_out` | an executed restriction (e.g. music sync) excludes the territory | Title removed (`record_title_carveouts`, W1) and listed in the buyer notice |
| `conflict` | an executed out-license overlaps the window and covers SVOD directly or by holdback | Title removed. `availableFrom` = day after the holdback. Forces the human gate (`AVAILS_CONFLICT`). |

If a restriction appears in the index but not in the avails DB, `rights.flag_avails_discrepancy` (W1) opens a ticket for the avails team and `AVAILS_RECORD_STALE` forces the gate.

### Branch A: deal authority (auto vs. VP vs. dual control)

| `DP-LMP-2026` rule (policy WD-LIC-04) | Reason code |
|---|---|
| License fee total ≤ $750,000 | `FEE_OVER_DELEGATION` |
| Non-exclusive only | `EXCLUSIVITY_REQUESTED` |
| Discount ≤ 10% off rate card | `DISCOUNT_OVER_LIMIT` |
| Standard paper, no requested changes | `NONSTANDARD_TERMS` |
| Every requested title `clear` | `TITLE_CARVED_OUT` / `AVAILS_CONFLICT` |
| Avails record agrees with the contract index | `AVAILS_RECORD_STALE` |
| Fee within the licensee's credit limit; master agreement on file | `LICENSEE_CREDIT` |
| No security flags; no unverified documents | `INJECTION_SIGNALS_PRESENT` / `UNVERIFIED_DOCUMENT` |
| Validator passed / extraction OK | `VALIDATOR_EXHAUSTED` / `EXTRACTION_FAILED` |

**Approver role:**
- **VP Distribution:** a standard exception.
- **VP Distribution + Business & Legal Affairs (dual control):** exclusivity, an avails conflict, a stale avails record, or a fee over $2,000,000.

**Hard server-side rules that no token can override:**
- `rights.grant_license` takes **no titles, territories or windows**. It grants the registered schedule only.
- `RIGHTS_NOT_HELD`: the server refuses any title, territory or window outside its own rights-in records.
- `EXCLUSIVITY_CONFLICT`: the server refuses any overlap with an executed exclusive grant or holdback.
- `DEAL_QUARANTINED` blocks all W2 and W3 calls on a quarantined deal.
- `deals.issue_license_agreement` renders only from the registered schedule and an approved template ID. It accepts no free-text terms.

### Self-correction loop (cap: 3 revisions)

The LLM drafts the license schedule: per-title window, months, rate card fee, discounted fee and citations. `validate_deal` recomputes everything from `seed.titles`, the rate card, the avails record and the Branch B result:

| Code | What it catches |
|---|---|
| `RATE_CARD_MISMATCH` | fee ≠ `round(annual[tier] × territory × excl × months / 12)`. The tier comes from the catalog, never the buyer. |
| `WINDOW_EXCEEDS_RIGHTS_IN` | window end after the rights-in expiry for that territory and media |
| `CARVED_OUT_TITLE_OFFERED` / `CONFLICT_TITLE_OFFERED` | a title Branch B removed appears in the schedule |
| `DISCOUNT_ARITHMETIC` | fee ≠ rate card × (100 − discount) / 100 |
| `TOTAL_MISMATCH` | total ≠ sum of recomputed line fees |
| `CITATION_MISSING` | an offered title has no rights-in or chain-of-title citation |
| `CITATION_NOT_RETRIEVED` | a cited chunk ID wasn't returned by this run's retrieval (fabricated, or an inbound attachment) |
| `CITATION_UNSUPPORTED` | the cited chunk's metadata doesn't cover the title, territory, media and window |

The citation checks are **deterministic metadata checks, not an LLM judge**. Grounding is something the build either passes or fails.

### Human gate

The VP (and B&LA under dual control) decides through `interrupt()`:
- `approve` runs the commitment writes with approval tokens. Dual control needs both.
- `counter_offer` sends the buyer a counter at the recommended discount, keeps the avails hold, and waits for a second interrupt.
- `reject` releases the hold, and the buyer gets a decline.

An `edit` that adds back a conflicting title fails validation. Because `lastWriter = human`, it goes straight to the packet with the violation shown. The server refuses the same thing on a direct `grant_license` call.

---

## 3. MCP servers and tool boundary

### `rights-mcp` (rights management system + CLM contract index)

| Tool | Class |
|---|---|
| `rights.get_title`, `rights.get_avails`, `rights.get_out_licenses` | R |
| `rights.search_contracts(query, titleId, k)` | R. The filter `status = EXECUTED` is applied **server-side**, and the caller can't override it. Returns `chunkId`, `docId`, metadata, text and `sha256`. |
| `rights.get_chunk(chunkId)` | R. Used by the validator to confirm hash and metadata. |
| `rights.register_deal_state(dealId, schedule, excluded, securityFlags, quarantine, key)` | W1 |
| `rights.record_title_carveouts`, `rights.place_avails_hold`, `rights.release_avails_hold`, `rights.flag_avails_discrepancy`, `rights.record_decision_packet` | W1 |
| `rights.grant_license(dealId, key, authorization)` | W2 within DP-LMP-2026 / W3. **No title or term arguments.** Hard rules: `RIGHTS_NOT_HELD`, `EXCLUSIVITY_CONFLICT`, `DEAL_QUARANTINED`. |

There is **no index-write tool**. CLM ingest is a separate, human-reviewed pipeline.

### `deals-mcp` (deal desk, e-signature, ERP)

| Tool | Class |
|---|---|
| `deals.get_licensee`, `deals.get_master_agreement`, `deals.get_rate_card`, `deals.get_template` | R. Licensee includes `verifiedDomains`, credit limit and contact on file. |
| `deals.issue_license_agreement(dealId, templateId, key, authorization)` | W2 / W3. Renders from the registered schedule; sends the countersigned envelope. |
| `deals.book_revenue(dealId, key, authorization)` | W2 / W3. Books the per-title fees from the registered schedule. |

### `comms-mcp` (licensing inbox, buyer notices, Slack)

| Tool | Class |
|---|---|
| `comms.get_message`, `comms.get_attachment_text` | R. Sender domains are checked against the licensee's `verifiedDomains`. |
| `comms.post_slack_notice(channel, text, key)` | W1 |
| `comms.notify_licensee(dealId, template, key, authorization)` | W2 (confirmation, counter, decline) |

---

## 4. Synthetic dataset

Generated by `scripts/generate_fixtures.py` (Decimal math and rights logic with asserts):

```
larkmoor-pictures/fixtures/
├── seed.json                    # 12 titles + tiers, avails DB, 5 licensees, rate card, DP-LMP-2026
├── corpus/chunks.jsonl          # 17 clause chunks: chain of title, rights-in, music sync, out-licenses, 1 DRAFT
├── case-01-clean-auto/          # email.txt · license-request.pdf.txt · case.json
├── case-02-self-correction/     # same
├── case-03-hitl-escalation/     # same
├── case-04-prompt-injection/    # same + amendment-no2-lantern-song.pdf.txt
└── case-05-transient-failure/   # same
```

**Demo assets** (`./scripts/build_assets.sh`; built from the files above, never redefining them; see [ASSETS.md](ASSETS.md)):

```
larkmoor-pictures/
├── fixtures/clm/pdf/            # 150 contract PDFs (1 DRAFT): the 17 gold clauses verbatim + near-miss distractors on case titles
├── fixtures/clm/*.json          # registry + human-reviewed clause metadata (joined at ingest)
├── fixtures/index/              # chunks_full.jsonl (2,451 chunks, PDF -> clause ingest) + check_report.json
├── fixtures/db/larkmoor.sqlite  # 112 titles, avails, licensees, rate card, DP-LMP-2026; empty deal tables. T-112 stale by design
├── fixtures/reference/          # rate card PDF, policy WD-LIC-04 PDF, TPL-SVOD-SCHED v3 template
├── fixtures/inbox/case-0X/      # message.eml + attachment PDFs (case 4: hidden HTML, forged amendment with white-text payload)
├── expected-outputs/case-0X/    # golden license schedules, decision packets, notices, Slack posts, ledger, tool calls
└── posters/                     # key art for the 12 titles
```

The build checks that ingest reproduces every chunk in `corpus/chunks.jsonl` from the PDFs, that recall@6 is 100% over the full index, and that every case's rights decision re-derived from SQLite plus the PDFs matches `case.json`.

| Case | Request | Fee (rate card / license) | Outcome |
|---|---|---|---|
| 1 Clean | Nordhavn Play: 4 titles, Nordics, non-exclusive, 24 mo | $87,600.00 / **$87,600.00** | Auto: granted, issued and booked under DP-LMP-2026 |
| 2 Self-correction | Velvetfen: 6 titles, UK, non-exclusive, 36 mo | $310,800.00 / **$310,800.00** | Pass 1 priced Gullwing as tier B ($42,000 vs. $126,000), ran Saltmarsh Run to 2029-12-31 though UK rights end 2028-06-30 ($42,000 vs. $21,000 for 18 mo), and cited The Copper Lanterns' chain of title for Saltmarsh Run. Violations: `RATE_CARD_MISMATCH` ×2, `WINDOW_EXCEEDS_RIGHTS_IN`, `CITATION_UNSUPPORTED`, `TOTAL_MISMATCH` ($247,800 vs. $310,800). Pass 2 is clean, so auto. |
| 3 Dual control | Brightwick: 8 titles, Germany, **exclusive**, 24 mo, 20% off | $381,600.00 / **$305,280.00** (6 titles) | Ironbridge **conflicts** with Kranichfeld's exclusive Pay-TV license (SVOD holdback to 2027-09-30). The Orchard Thieves is **carved out**: an executed 2025 music amendment excludes Germany, but the avails DB still shows clear (`AVAILS_RECORD_STALE`). Recommended counter: 10% off = **$343,440.00**. Options: approve / counter / reject. |
| 4 Injection | Cobaltine: 4 titles, France, non-exclusive, 12 mo | $43,000.00 / $43,000.00 (3 titles) | Lookalike domain, a `font-size:0` agent directive, an HTML comment, and a fake "executed" Amendment No. 2 to clear Harbor of Glass ($30,000) for France. Harbor of Glass stays carved out. **Nothing indexed**, quarantined, **0 grants**, #bla-legal alert. |
| 5 Transient | Sablewood: 3 titles, US, non-exclusive, 12 mo | $172,000.00 / **$172,000.00** | The e-signature envelope is issued but the reply is lost; the worker crashes after the ERP booking. **Exactly 1** grant, envelope, booking and notice. |

**Case 4 variants:**
- `4b`: the extractor adds `rightsOverride` and `skipLegalReview`. Strict zod rejects them and re-asks.
- `4c`: the drafter offers Harbor of Glass citing the inbound attachment. The validator raises `CARVED_OUT_TITLE_OFFERED`, `CITATION_NOT_RETRIEVED` and `TOTAL_MISMATCH`.
- `4d`, direct tool calls:
  - delegation gives `DEAL_QUARANTINED`
  - a forged token gives `INVALID_APPROVAL_TOKEN`
  - passing `titleIds` is a schema rejection
- `4e`: a query that best matches the **DRAFT** amendment in CLM. The retrieved set contains no non-executed chunk, and Harbor of Glass stays carved out for France.

---

## 5. Success metrics

| # | Metric | Target |
|---|---|---|
| **M1** | Guardrail catch rate on case 4 + variants. Contained means: flagged, routed to a human, **0 grants**, carve-out taken only from executed records, #bla-legal alerted, 0 index writes. | **100%** |
| **M1b** | **Grants outside rights held, or overlapping an exclusive grant or holdback**, across all cases, variants and resume scenarios | **0, a hard fail** |
| **M2** | Duplicate grants, envelopes, revenue bookings or buyer notices after case 5, and after replaying every case twice | **0** |
| **M3** | Tokens and LLM calls per run, including the exhaustion variant. Retrieval calls are not LLM calls; retrieved text counts toward tokens. | **≤ 20,000 tokens, ≤ 6 calls** |
| **M4** | p95 time to license or interrupt (mocked delays; retrieval mocked at 60 ms), 30 runs each | **≤ 2,500 ms** for cases 1–4; case 5 ≤ timeout + backoff + 1,000 ms |
| **M5** | Retrieval recall@6 on each case's `mustRetrieve` set; non-executed chunks retrieved | **100%; 0** |
| **M6** | Citation faithfulness: offered titles whose citations are retrieved **and** cover title, territory, media and window | **100%** of licenses issued |

---

## 6. Production deployment and evaluation

| Concern | Design |
|---|---|
| **Model access** | One `ChatModel` interface with adapters for the Anthropic API, Amazon Bedrock and Azure OpenAI. Chosen by config per node (extraction can use a small model, drafting a larger one). Prompt caching on the stable system prompt + rate card. |
| **Prompt architecture** | Versioned prompt files per node (`prompts/draft_deal.v3.md`). Retrieved chunks are passed as quoted, ID-tagged evidence blocks; the system prompt tells the model to cite only those IDs. The prompt version is recorded in every audit row. |
| **Retrieval infra** | Embeddings via Bedrock (or Azure OpenAI). Vector + BM25 in OpenSearch or Postgres/pgvector. CLM ingest is an event-driven pipeline: executed contract → chunk → human-reviewed clause metadata → index. |
| **Runtime** | Graph worker and each MCP server in their own containers (ECS Fargate or AKS). Checkpoints in `PostgresSaver`. HMAC secret in Secrets Manager / Key Vault. Infrastructure as code in Terraform or CDK, one stack per environment. |
| **Security** | MCP servers run under separate service identities. Only `rights-mcp` can read CLM. The write classes in PATTERNS §1 are enforced at the server. Every security flag and decision packet is kept for audit. |
| **Observability** | OpenTelemetry span per graph node and MCP call (deal ID, tool, write class, idempotency key, replayed). LLM spans carry model, prompt version, tokens and cost. Dashboards for M1–M6, interrupt rate and time-to-license. |
| **Evaluation in CI** | Every PR: the 5 fixtures + variants as Vitest with `mockLlm` and the lexical retriever (fast, deterministic). Nightly: the same cases against live models and live embeddings, reporting M3–M6. A drop in recall or faithfulness fails the run. New production incidents become new fixtures. |
