# Demo assets for the portfolio case studies

**Status (2026-12-04):** Larkmoor Pictures and Fellwright & Quist are done (see each one's `ASSETS.md`). Wrenfield Health is done too (added later, 2026-12-10). Brackwater Specialty is done too (2026-12-10). Corvane Cold Chain is done too (2026-12-11; see its `ASSETS.md`). The other four case studies in `portfolio/` have specs and test fixtures, but no demo assets yet.
**Branch:** `larkmoor-demo-assets`, commit `209e9c7` (branched from `main`; not pushed, no PR).
**Read next:** [portfolio/larkmoor-pictures/ASSETS.md](portfolio/larkmoor-pictures/ASSETS.md). It is the finished example of what "demo assets" means here.

---

## 1. What "demo assets" means

Each case study already had **test fixtures**: a `seed.json`, five `case-0X/` folders holding `email.txt`, `*.pdf.txt` text stubs and a `case.json` with expected results, and a `generate_fixtures.py` that writes them. Those are enough for Vitest but not for a demo. Nothing is a real file a viewer can open, the "database" is a JSON blob, and nothing shows what the agent produces.

For Larkmoor, the demo assets turn every fixture into the artifact it stands for. They live beside the fixtures and are derived from them:

| Fixture (frozen) | Became | Where |
|---|---|---|
| 17 one-sentence chunks | 150 multi-page contract PDFs + an ingest pipeline + a 2,451-chunk index | `fixtures/clm/`, `fixtures/index/` |
| `seed.json` avails, licensees, rate card | SQLite systems of record (112 titles) with empty deal tables for the MCP servers to fill | `fixtures/db/larkmoor.sqlite` |
| `seed.json` policy text | Rate card PDF, policy PDF, license template | `fixtures/reference/` |
| `email.txt` + `*.pdf.txt` | Real `.eml` files with real PDF attachments (case 4 has hidden HTML and a white-text payload) | `fixtures/inbox/` |
| `case.json` `expected` blocks | Golden outputs: license schedules, decision packets, notices, Slack posts, ledger, tool-call logs | `expected-outputs/` |
| — | Posters, and `explorer.html`, a browser view of retrieval | `posters/`, `explorer.html` + `explorer/` |

One command rebuilds everything in about 3 seconds: `portfolio/larkmoor-pictures/scripts/build_assets.sh`.

Hosted copy of the explorer (private to you): https://claude.ai/artifact/Dc1T1asHPWRwdRp6ojQ4ot

---

## 2. The rules that made it work (keep these for every company)

1. **The fixtures are the source of truth and stay frozen.** Asset scripts read `seed.json`, the corpus and `case.json`, and never write them or retype a fact they hold. Back up `fixtures/` before you start, and diff against the backup after every build:
   ```bash
   cp -R <co>/fixtures /tmp/<co>-fixtures-backup
   diff -r -x clm -x index -x db -x inbox -x reference /tmp/<co>-fixtures-backup <co>/fixtures && echo FROZEN-UNCHANGED
   ```
   First confirm that `generate_fixtures.py` reproduces today's fixtures byte-for-byte. If it doesn't, stop and find out why before building on top of it.
2. **Keep `generate_fixtures.py` stdlib-only.** It runs on plain `python3`, which is 3.15 here and has no reportlab wheels. All new code goes in `scripts/assets/`, run through `uv` with PEP 723 inline dependencies and `requires-python = ">=3.11,<3.14"`.
3. **Put every fixture string verbatim into the realistic file, and prove it.** The gold clause sits inside the PDF at exactly the position its ID encodes (`RIA-0412#c2` = clause 2). `ingest.py` re-extracts the PDFs and asserts it reproduces the original chunk text, sha256 and metadata. If someone edits a document, the build fails.
4. **Metadata comes from a reviewed sidecar, never from text.** `clm_metadata.json` is joined to extracted text at ingest. In the story it's the contracts admin's work, not the LLM's. In the ASSETS table, say plainly which files **stand in for an existing system or SaaS** (here, a CLM's clause abstraction) that the real company would already have, so nobody reads them as part of what the agent builds.
5. **Distractors must share the case's filter key.** Retrieval filters by `titleId` before ranking, so a distractor only tests anything if it's attached to a case title. None may carry metadata that changes a decision. `check.py` re-derives every case outcome to prove that.
6. **Make each trap a real file, and assert it.** The stale avails record (T-112 has no restriction row) is asserted in `build_db.py` and found by a reconciliation across the whole library in `check.py`. If the trap disappears, the build stops.
7. **Keep trusted and untrusted inputs in separate folders.** `fixtures/inbox/` (buyer email and attachments) is never ingested. Only `fixtures/clm/` is. That's the injection-defense story, made visible on disk.
8. **Verify golden outputs against `case.json`; don't just label them.** `build_outputs.verify_tool_logs()` checks MCP call counts, writes before the interrupt, replayed calls and resume point. A review caught a real bug this way: case 5's log replayed commit calls after the crash, which `case.json` forbids.
9. **Deterministic builds.** Use reportlab `rl_config.invariant = 1`, seeded RNGs, fixed MIME boundaries and sorted iteration, so a rebuild diffs cleanly in git.
10. **Any browser port gets a parity test.** `explorer/bm25.js` is checked against `retrieval.py` on 34 queries under Node on every build (order + scores within 1e-9).

---

## 3. Playbook for the next company

Do the steps in order. Each step's output feeds the next.

1. **Read** `<co>/SPEC.md` §1 (bottleneck), §2 (graph + MCP tools), §4 (dataset and cases table), plus `generate_fixtures.py` and all five `case.json` files. List each case's trap and which fixture file carries it.
2. **Back up and verify reproduction** (rule 1).
3. **Inventory the documents the business really handles.** For each MCP R-tool in SPEC §3, ask: what system of record or document set does it read? That list is your asset list.
4. **`library.py`:** define every document as data. Embed fixture strings verbatim. Add filler entities, generated with a seeded RNG and with no name collisions, so it looks like a real business rather than five rows. Add near-misses on the case entities.
5. **`build_docs.py`** (Larkmoor: `build_clm.py`): render the PDFs and write the registry and metadata sidecar.
6. **`ingest.py`** (only if the agent retrieves over the documents): extract, chunk, join metadata, and assert the gold round trip.
   Whether or not the agent retrieves, the company's `SPEC.md` gets a **Where RAG fits** section saying which of the two it is: **built** (what it filters on, how it searches, how citations are checked) or **design only** (the corpus, where retrieval would plug in, the filter first, and what stays in code). The prose documents you just made (guidelines, contracts, manuals) are the corpus. See `portfolio/LEARN-RAG.md`.
7. **`build_db.py`:** turn `seed.json` plus filler into SQLite, with operational tables empty. Assert the trap.
8. **`build_reference.py`:** turn the policy, rate tables and templates into PDFs or text.
9. **`build_inbox.py`:** turn `email.txt` and `*.pdf.txt` into `.eml` files with real attachments. Put attack payloads where a real attacker would.
10. **`check.py`:** re-derive every case's decision from the DB plus the documents, and compare it to `case.json`. Add retrieval recall if there's an index.
11. **`build_outputs.py`:** render the golden outputs from the `expected` blocks, with `verify_tool_logs()`.
12. **Posters or equivalent key art, and an explorer page,** if the company has something worth browsing.
13. **`ASSETS.md`:** walk each case through its files ("open this, then this; the trap is here"). Add a short asset section to SPEC §4. This is the deliverable people actually read.
14. **Run** `scripts/build_assets.sh`, run the frozen diff, and commit on a branch. Force-add any `.sqlite` file (see section 6).

---

## 4. What to reuse from Larkmoor

All paths are under `portfolio/larkmoor-pictures/scripts/assets/`.

| File | Reuse | Notes |
|---|---|---|
| `common.py` | **As is** | Paths, loaders, `normalize()`, reportlab styles, `build_pdf()` with running heads and watermark, `table()`. Change `CASES` and `TERRITORY_NAMES`. The running-head text in `header_footer()` says "LARKMOOR PICTURES"; `ingest.py` strips it by regex, so change both together. |
| `retrieval.py`, `search.py` | **As is** | BM25 with the filter applied first. Change `standard_query()` and the filter key. |
| `ingest.py` | Mostly | The clause-heading regex assumes `N. HEADING IN CAPS` on its own line and `SCHEDULE X - ...`. Keep headings short and all caps. |
| `build_inbox.py` | Mostly | The `.eml` builder, deterministic boundary and hidden white-text PDF trick are generic. |
| `build_outputs.py` | Pattern | `tool_log()`, `verify_tool_logs()`, `notice()` and the idempotency-key scheme are generic. The per-case functions aren't. |
| `build_all.py`, `../build_assets.sh` | **As is** | Change the `STEPS` list. |
| `explorer.html`, `explorer/app.js`, `explorer/bm25.js`, `build_explorer.py` | Pattern | `bm25.js` and the parity test are generic. The views are Larkmoor-specific. |
| `library.py`, `check.analyze()`, `build_db.py` schema, `build_posters.py` | **Rewrite** | Domain-specific. |

I'd copy the folder into the next company and adapt it. Once two companies are done and the shared parts are clear, factor them into `portfolio/scripts/assets_common/`, not before.

---

## 5. The case studies other than Larkmoor, at a glance

Only Larkmoor and Wrenfield are built around RAG with a retrieval corpus. So for most of the others, the demo value is in real inbound documents, a real database and golden outputs, not an index. Add a corpus only where the SPEC's story benefits, and if you do, add it to SPEC and `case.json` first.

These are starting points from the seed keys and attachments. Check each against the company's SPEC before building.

| Company | Agent | Fixture inputs today | Likely assets |
|---|---|---|---|
| `wrenfield-health` **(done 2026-12-10: see its ASSETS.md; no database or index build, passages are checked against the documents)** | Chronic condition review inside an EHR (RAG over patient charts) | `request.json` and `case.json` per case, one hostile `consult-letter.html.txt`; seed: rules, practices, synthetic patients; `corpus/chunks.jsonl` | Built: FHIR bundles, HL7 and PDF labs, note PDFs, patient forms, scanned faxes (one unreadable), inbox `.eml`, claims and pharmacy CSVs, standing order, guidelines, Krea patient photos, `chart.html`, expected reviews. Not built: Postgres/pgvector, clinician sidebar, tool logs. |
| `brackwater-specialty` **(done 2026-12-10: see its ASSETS.md; no index or explorer, a `desk.html` view instead)** | Submission-to-bind for craft-beverage insurance under a carrier authority grant | `application.pdf.txt`, `loss-run.pdf.txt` per case; seed: rating tables, authority grant, brokers, claim ledger, inspections | Application and loss-run PDFs, authority-grant PDF, SQLite (brokers, claims, inspections, rating tables), golden binders/quotes |
| `corvane-cold-chain` **(done: see its ASSETS.md; no retrieval corpus)** | Temperature-excursion disposition for 2–8 °C biologics | `logger.csv` per case, one `stability-summary.pdf.txt`; seed: SKUs, logger calibration, disposition rules, carrier contract | Logger CSVs plus a chart in the explorer, stability-summary and carrier-contract PDFs, SQLite (SKUs, calibration, shipments), golden disposition records and claims |
| `fellwright-quist` **(done: see its ASSETS.md; no retrieval corpus, OCGs are looked up by ID)** | Pre-bill review and e-billing for a law firm | `time-entries.json` per case, one `ocg-update.pdf.txt`; seed: timekeepers, clients, matters, UTBMS codes, billing policy | Outside counsel guideline PDFs per client (a natural retrieval corpus if wanted), LEDES/e-bill files, SQLite (matters, timekeepers, rates), golden pre-bills. Narratives are privileged, so keep the trusted/untrusted split strict. |
| `kestrel-dubworks` | Localization order-to-commit | `delivery-spec.pdf.txt` per case; seed: rate card, clients, vendors, delegation | **No `generate_fixtures.py` exists.** Either write one that reproduces the current fixtures byte-for-byte first, or treat the fixture files themselves as the frozen source. Then: delivery-spec PDFs, rate card, vendor SQLite, golden purchase orders. |
| `tallowmere-property` | Maintenance request-to-dispatch for 142 retail sites | one `lease-amendment.pdf.txt`, one `vendor-assessment.pdf.txt`; seed: owners, vendors, lease template, sites | Lease and amendment PDFs (who pays: landlord vs tenant), vendor-assessment PDF, SQLite (sites, vendors, not-to-exceed limits), golden work orders |
| `thistlecombe-bank` | Construction draw disbursement | `pay-application.pdf.txt`, `lien-waivers.pdf.txt` per case, one `title-datedown.json`; seed: bank, general contractor, draw rules | AIA-style pay-application PDFs, lien-waiver PDFs, title date-down report, SQLite (loan budget lines, draws), golden draw approvals and wire instructions. The fraud case should use a real `.eml` with changed wire details. |

`portfolio/scripts/` holds the shared illustration scripts (`kids_art.py` and friends) for KIDS.md images. They use a local mlx-serve image model at `127.0.0.1:11234`, which wasn't running this session, so Larkmoor's posters are procedural (PIL). Start the server if you want generated art instead.

---

## 6. Gotchas I hit, so you don't

- **`.gitignore` contains `*.sqlite`.** Demo databases need `git add -f`. Once tracked, rebuilds show up in `git status` as normal.
- **The root `package.json` has `"type": "module"`**, so Node treats any `.js` under the repo as ESM and `require()` fails. The parity test loads browser scripts with `vm.runInContext` instead, the same way a browser does.
- **Python `set` iteration order for strings is randomized per process.** It changed BM25 float sums in the last bits. Query terms are now iterated `sorted(...)` in both Python and JS.
- **`pypdf` text extraction.** Join lines and collapse whitespace with one shared `normalize()`. Strip running heads, page numbers and watermarks by exact regex. Use plain ASCII quotes in gold text.
- **Chunk IDs are part of the test contract.** Adding a clause before a gold clause renumbers it and breaks every `case.json` that cites it. `build_clm.py` raises a `KeyError` immediately if a gold clause lands in the wrong place.
- **CSS:** `display: flex` on an element overrides the `hidden` attribute. Add `[hidden] { display: none; }` for any element you toggle.
- **Playwright screenshots** write a `.playwright-mcp/` folder into the repo root. Delete it after visual checks.
- **Artifacts (hosted pages) refuse PDFs.** The explorer's hosted copy uses a different `explorer/config.js` (`pdfBase: null`) and rebuilds documents from chunks instead. The local copy links to the real PDFs.
- **`uv` is required** for the asset build. It fetches reportlab, pypdf and pillow into a cached environment on first run.

---

## 7. Open items

- `larkmoor-demo-assets` isn't pushed, and there's no PR.
- `portfolio/larkmoor-pictures/SPEC.md` links to `../PATTERNS.md`, which isn't committed, so the link is broken on the branch.
- The Larkmoor contracts are 2–6 pages; SPEC §1 says "40 pages or more". Lengthen them by adding boilerplate *after* the gold clauses.
- No MCP server reads `larkmoor.sqlite` or the index yet. The deal tables are empty, waiting for `rights-mcp` and `deals-mcp`. That's the natural next step for the flagship build in `TODO_STEPS.md`.
- Every company in section 5 not marked done.

## 8. Commands

```bash
cd portfolio/larkmoor-pictures
./scripts/build_assets.sh                                          # rebuild everything + checks
uv run -q scripts/assets/build_all.py . check build_explorer       # run selected steps only
python3 scripts/assets/search.py --case case-03-hitl-escalation    # retrieval in the terminal
open explorer.html                                                 # retrieval in the browser
sqlite3 -header -column fixtures/db/larkmoor.sqlite "SELECT * FROM v_avails WHERE title_id='T-112';"
```
