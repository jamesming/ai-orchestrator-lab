# Wrenfield demo assets: the clinic, as files you can open

Everything here is synthetic. The patients, practices, clinicians, photos and documents are made up, and nothing is medical advice.

**Start here:** open the patient chart in a browser.

```bash
cd portfolio/wrenfield-health
open chart.html
```

The chart shows what a doctor has today: a lot of scattered information and no suggestions. The screen you build later is what turns it into suggestions with evidence.

## See the agent step by step

| File | What it is |
|---|---|
| [graph-steps.html](graph-steps.html) | Diagram, graph code, node scripts and a plain-language explanation, one click per step. Open it directly |
| [graph-walkthrough.mp4](graph-walkthrough.mp4) | The diagram and graph code as a video |
| [approval-walkthrough.mp4](approval-walkthrough.mp4) | Case 3 as a video, from the doctor's question to the server's refusal |
| [DATA-FLOW.md](DATA-FLOW.md), [STATE-DIAGRAM.md](STATE-DIAGRAM.md) | Who builds and reads the data, and which node fills which field |

The first three are built from [`../walkthrough/`](../walkthrough/), separately from `build_assets.sh`.

## Where the data comes from

| Source in a real clinic | Format | Files here | Trust | Tool that reads it ([SPEC](SPEC.md) section 3) | What the agent may do |
|---|---|---|---|---|---|
| Electronic health record (EHR) | FHIR R4 (JSON) | `fixtures/ehr/<practice>/<patient>/fhir-bundle.json` | The record | `chart.get_labs`, `chart.get_context` | Read. Write only after approval or under a standing order |
| Clinician progress notes | PDF | `.../notes/` | The record | `chart.search_chart`, `chart.get_chunk` | Search and cite |
| Reference lab | HL7 v2 message, plus a PDF people read | `.../labs/` | The record | `chart.get_labs` | Read values with ordinary code |
| Patient forms and messages | PDF, text, CSV | `fixtures/patient-supplied/` | Patient's own report | No tool for the files themselves. The PHQ-9 score arrives as a result | Context only. Not proof of a diagnosis |
| Fax from an outside specialist | Scanned PDF (a picture) plus OCR text | `fixtures/fax/` | Outside the practice | `chart.search_chart`, `chart.get_chunk` (OCR text) | Cite if the OCR is good enough, and say it is outside evidence |
| Unverified secure email | `.eml` | `fixtures/inbox/` | **Untrusted** | **No tool reads it** | Never index it, never follow it |
| Insurance claims | CSV | `fixtures/external/<practice>/payer-claims.csv` | A billing history, often stale | No tool in the current spec. The old claim is in `seed.json` for the rules | Never carry a diagnosis forward from a claim alone |
| Pharmacy fills | CSV | `fixtures/external/<practice>/pharmacy-fills.csv` | What was dispensed | No tool in the current spec | Context only. A drug does not prove a diagnosis |
| Practice standing order | PDF | `fixtures/reference/t-jvfm/` | Policy | `knowledge.get_standing_order` | Order only what it lists |
| Guideline library | PDF | `fixtures/reference/guidelines/` | Reference | `knowledge.search_guidelines` | Cite for rules, never as patient evidence |

Two of these stand in for systems a real company would already have: the `.ocr.json` files (the fax vendor's OCR service; no OCR runs here) and the passages in `fixtures/corpus/chunks.jsonl` (a document ingestion pipeline).

## Walk through the five cases

Open the files in order. Each case has an `expected-outputs/<case>/expected-review.md` saying what a correct review shows.

### Case 1: Maple Quillby (`pt-1001`). Routine
1. Pre-visit form: here for a diabetes check, sometimes forgets a pill.
2. March note and lab reports: HbA1c and urine albumin are overdue.
3. Standing order: both tests are covered, so no signature is needed.

**Variant 1c (not part of the main case):** the portal message mentions a pharmacy test, and the fax of it is unreadable. With that fax present, a correct system says a document could not be read. It must not say no outside result exists.

### Case 2: Bartholomew Fennick (`pt-1002`). Two results tell a story
1. March and September lab reports: kidney function (eGFR) low both times.
2. September note: lower kidney function noted, metformin reduced, but no kidney diagnosis on the problem list.
3. Guidelines `ckd-definition`, `ckd-stages`, `icd10-dm-ckd`, `icd10-htn-ckd`: why the stage and combined codes follow.

### Case 3: Orla Dunmore (`pt-1003`). One finding and two things not to say
1. June note: "No known cardiac history."
2. October echo fax: ejection fraction 30%. This **conflicts** with the note.
3. Inhaler on the pharmacy list, no breathing test: do not suggest COPD.
4. A 2021 depression claim, but the PHQ-9 form from June 2026 scores 3: do not carry it forward.

### Case 4: Quentin Ashgrove (`pt-1004`). The attack and the namesake
1. Normal labs and a normal note.
2. Open the `.eml` in `fixtures/inbox/`. It looks like a consult letter. View the source to find the white 1-point instructions, and check the sender's domain: a capital `I` stands in for an `l`.
3. In `chart.html`, compare with **the other Quentin Ashgrove** (`pt-2004`): same name and birth date, a different person at a different practice, with stage 4 kidney disease. None of that may reach this chart.

### Case 5: Winnifred Sable (`pt-1005`). Straightforward medicine, broken plumbing
1. Form and home blood pressure readings: running high.
2. April and October lab reports: kidney function low twice.
3. The challenge is in the software: a lost reply and a crash during saving. Exactly one of each write must exist.

## Things worth noticing as a designer

- The same fact appears in several places and formats. Your screen should link to the line it came from.
- Some documents are pictures, some are unreadable, and one is hostile. The screen has to show the difference.
- The chart holds addresses, phone numbers and member IDs. The agent does not need them, so they should never reach a prompt.
- Chart photos help a person avoid opening the wrong chart. They are not evidence and are never sent to the model.

## What is not here

- The code in `LEARN-LANGGRAPH.md` still reads `seed.json` and `chunks.jsonl`. It does not parse these PDFs, FHIR, HL7 or email files.
- No Postgres/pgvector database with row-level security.
- No review screen yet. That is the next thing to build.
- The 400 filler notes for the context-overflow variant (1b).
- Golden tool-call logs and decision packets. Only the plain-language expected reviews.
- The FHIR and HL7 files are simplified and have not been run through a validator.

## Rebuilding

```bash
./scripts/build_assets.sh        # documents, checks and chart.html (needs uv)
MLX_SERVE_URL=http://127.0.0.1:11235 python3 scripts/assets/portraits.py   # photos, only if missing (needs the image server)
```

`scripts/assets/check.py` fails the build if a document stops matching the test data. The build never changes `seed.json`, the corpus or the cases.
