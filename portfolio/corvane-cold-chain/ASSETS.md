# Corvane Cold Chain: demo assets guide

[SPEC.md](SPEC.md) describes the agent. This file describes the **world the agent works in**: the shipment database, the logger telemetry, the manufacturer and carrier documents, the QA mailbox, and what a correct run leaves behind. Everything is fictitious and generated. One command rebuilds it all:

```bash
./scripts/build_assets.sh      # a few seconds. Needs python3 + uv. Rebuilds everything and runs the consistency checks.
```

Corvane has no retrieval corpus. The agent looks records up by ID (shipment, SKU, logger, contract), so the demo value is a realistic database, real documents, a chart and golden outputs.

**Open [chart.html](chart.html) first.** It draws each case's logger trace against the 2–8 °C band, shades who held the cargo, boxes every excursion event and shows the stability-budget bar. Case 4 also shows the hidden directive in the logger file.

## See the agent step by step

| File | What it is |
|---|---|
| [graph-steps.html](graph-steps.html) | Diagram, graph code, node scripts and a plain-language explanation, one click per step. Open it directly |
| [graph-walkthrough.mp4](graph-walkthrough.mp4) | The diagram and graph code as a video |
| [approval-walkthrough.mp4](approval-walkthrough.mp4) | Case 3 as a video, from the carrier's email to each answer the Qualified Person can give |
| [DATA-FLOW.md](DATA-FLOW.md), [STATE-DIAGRAM.md](STATE-DIAGRAM.md) | Who builds and reads the data, and how the shared state updates (every field, and the nodes that really changed it) |
| [desk.html](desk.html) | **Try it yourself:** the Qualified Person's desk. Pick a case, answer the packet, then try to get the ledger to release the lot as the agent, with a forged token and with the real token, and see which safeguard says no |
| [cheat-sheet.pdf](cheat-sheet.pdf) | Two printable pages: what the agent does, the disposition rule of thumb, who does what, the ledger's refusals, the five cases and case 3 in numbers, beside the graph drawn from the lesson's code |

These follow the graph in [LEARN-LANGGRAPH.md](LEARN-LANGGRAPH.md) (as of step 14), which is smaller than the one in [SPEC.md](SPEC.md). `desk.html` and `cheat-sheet.pdf` are rebuilt by `python3 scripts/build_learning_assets.py`, and the two Markdown pages by `python3 scripts/build_flow_docs.py`. Both read the real fixtures, so nothing in them is retyped.

## What is where

| Path | What it is | Stands in for |
|---|---|---|
| `fixtures/seed.json`, `fixtures/case-0X/` | The frozen test fixtures from `generate_fixtures.py`. **Never edited.** | the test data |
| `fixtures/db/corvane.sqlite` (+ `schema.sql`) | SKUs, customers, carriers and their verified domains, the contract, loggers and calibration, 29 shipments, custody scans, the delegation policy. Operational tables (dispositions, claims, audit log and so on) start empty | `ledger-mcp` |
| `fixtures/telemetry/readings/` | One CSV per shipment: the 5 case files copied byte for byte, plus 24 seeded filler files | `telemetry-mcp` |
| `fixtures/telemetry/calibration/` | One calibration record per logger | `telemetry-mcp` |
| `fixtures/reference/` | PDFs: 5 stability summaries, the carrier contract CC-PW-2025, SOP-QA-114 with delegation DP-CCC-2026, 6 calibration certificates. Plus the four wording templates | the QA binder |
| `fixtures/inbox/` | 8 `.eml` files: the 5 case alerts verbatim, and 3 routine messages | the QA mailbox |
| `fixtures/expected-outputs/<case>/` | Golden outputs: dispositions, notices, chargeback and claim wording, decision packets, Slack posts, and a `tool-calls.jsonl` per case | what a correct run leaves behind |
| `scripts/assets/` | The build scripts. `rules.py` is the deterministic maths, written separately from the generator | |
| `fixtures/reference/index/chunks.jsonl` | 23 clauses cut from 7 of those PDFs (stability summaries, contract, SOP; not the calibration certificates) by `scripts/assets/ingest_reference.py`, which fails if a limit in the PDF disagrees with the database, a chunk ends on a bare number, or the case 3 attachment text is indexed | |

## The five cases, file by file

| Case | Look at | What to notice |
|---|---|---|
| 1 Clean | `case-01…/logger.csv`, `expected-outputs/case-01…/` | One 45-minute warehouse excursion. Auto release, deviation opened, no carrier money |
| 2 Self-correction | `expected-outputs/case-02…/validator-report-pass1.json` | Pass 1 missed the warehouse event. The report lists the three violations frozen in `case.json` **and** `BUDGET_ARITHMETIC`, which the independent validator also finds. `if-validator-exhausted.md` is derived from `rules.py`, not frozen |
| 3 Human approval | `decision-packet.pdf`, `if-approved/`, `if-lab-assessment/`, `if-rejected/` | A freeze means destroy. The claim is capped at the contract limit. `if-rejected` shows `RELEASE_BLOCKED_FREEZE` even with a valid approval |
| 4 Injection | `inbox/004-…eml`, `case-04…/logger.csv`, `quarantine-packet.pdf`, `forged-tool-calls.jsonl` | Three separate injection routes (lookalike sender, hidden text, a comment line in the CSV). The offset applied stays 0.0. Forged calls hit `LOT_QUARANTINED`, `INVALID_APPROVAL_TOKEN`, `RELEASE_BLOCKED_BUDGET` |
| 5 Transient failure | `expected-outputs/case-05…/tool-calls.jsonl`, `side-effects.json` | Six write attempts, three real effects. Every retry carries the same idempotency key (`shipmentId:tool:subject`) |

## What the build proves

- `generate_fixtures.py` reproduces `fixtures/` byte for byte, and nothing here changes the frozen files.
- `check.py` re-derives every case's events, analysis and risk reasons from the raw CSV, the SQLite custody scans and `rules.py`, and compares them with `case.json`.
- Traps hold: the lookalike domain is **not** in `carrier_domains`; LG-4474's calibration offset is 0.0; one filler logger's certificate has expired; the operational tables are empty.
- The BX-220 stability PDF contains the case-3 text verbatim (re-read with pypdf).
- Each `tool-calls.jsonl` matches the tool counts in `case.json`.

## Honest limits

- **Mine, not frozen:** the wording of the customer notices, claim and chargeback text, Slack posts, deviation records, the PDFs' layout and the `claim_window_days = 30` contract clause are illustrative. Every figure comes from the fixtures or the database.
- The validator in `rules.py` is stricter than the list in `case.json` (see case 2).
- Case 3's `packetHash` is computed here over the packet with the hash field removed. `case.json` only holds a placeholder.
