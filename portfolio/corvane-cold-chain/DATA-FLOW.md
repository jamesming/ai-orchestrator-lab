# Corvane Cold Chain: who builds the data, and who reads it

Two different jobs touch the same files. Don't mix them up.

- **Python build scripts** create the demo world. They run once, offline, and stand in for the systems a real cold-chain company already has (the shipping and quality ledger, the temperature loggers' data, the quality binder, the mail system). They are not part of the agent.
- **`data.ts`** is TypeScript inside your agent. It only reads what the scripts produced (step 2 of [LEARN-LANGGRAPH.md](LEARN-LANGGRAPH.md)).

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 35, "rankSpacing": 90, "curve": "basis"}}}%%
flowchart LR
  build["Python build scripts<br/>(run once, offline)<br/>scripts/generate_fixtures.py<br/>scripts/assets/*.py"]
  subgraph FX["fixtures/ : the demo world (stands in for the company's systems)"]
    seed["seed.json<br/>SKUs, customers, carriers, policy"]
    cases["case-0X/<br/>email.txt, logger.csv, case.json"]
    db["db/corvane.sqlite<br/>shipments, custody scans, contract, calibration, delegation"]
    tel["telemetry/<br/>one logger CSV per shipment + calibration records"]
    ref["reference/<br/>stability PDFs, contract, SOP-QA-114, certificates, templates"]
    inbox["inbox/<br/>the alert emails as .eml"]
  end
  data["src/corvane/lib/data.ts<br/>(step 2: reads the world)"]
  agent(("LangGraph<br/>agent<br/>(what you build)"))
  real["Real company systems<br/>(ledger, telemetry, mail, Slack)<br/>reached through MCP tools"]
  build -- "generate_fixtures.py" --> seed
  build -- "generate_fixtures.py" --> cases
  build -- "build_db.py" --> db
  build -- "build_telemetry.py" --> tel
  build -- "build_reference.py" --> ref
  build -- "build_inbox.py" --> inbox
  seed --> data
  cases --> data
  db --> data
  data --> agent
  agent -. "steps 12-13 and real companies:<br/>MCP tool calls replace data.ts" .-> real

  classDef box fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  classDef agentNode fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#0f172a
  class build,seed,cases,db,tel,ref,inbox,data,real box
  class agent agentNode
  style FX fill:#64748b22,stroke:#64748b,stroke-width:2px

  linkStyle 0,1,2,3,4,5 stroke:#3b82f6,stroke-width:3px
  linkStyle 6,7,8,9 stroke:#10b981,stroke-width:3px
  linkStyle 10 stroke:#a855f7,stroke-width:3px,stroke-dasharray:6 4
```

**Reading the picture**

- Blue arrows: a script writes a file. The PDFs in `reference/` are for people (the quality binder). The numbers the agent decides with sit in the database and in `case.json`. Seven of the PDFs (stability summaries, contract, SOP) are also cut into 23 clauses (`ingest_reference.py` writes `fixtures/reference/index/chunks.jsonl`) for the `retrieve_references` step, which shows the wording behind a rule and never changes a number.
- Green arrows: `data.ts` reads a file and passes it to the graph. The graph reads the logger CSV, the custody scans, the SKU and contract rows and the delegation policy.
- Purple dashed arrow: with a real company there is no `fixtures/` folder. The agent calls the company's systems through MCP tools instead, which is what steps 12 and 13 start to do.

To rebuild the demo world, run `./scripts/build_assets.sh` from this folder. See [ASSETS.md](ASSETS.md) for what each file is. This page is rebuilt by `python3 scripts/build_flow_docs.py`, which copies the excerpts below straight from the real files.

---

# The actual files

Real output from the files in [`fixtures/`](fixtures/), copied as they are today. Small files are shown in full. Large files show a few entries and a link to the folder, so you can open the whole thing.

## 1. `seed.json` (3.3 KB, first lines)

[Open the file](fixtures/seed.json). It holds the SKUs (products), customers, the carrier, the delegation policy and the other frozen facts the five cases are built from.

<details>
<summary>seed.json (first 60 lines)</summary>

```json
{
  "$comment": "Corvane Cold Chain seed (fictitious company, carrier, customers, products). Stability rules are illustrative, not from any real product label.",
  "skus": {
    "BX-220": {
      "name": "Biologic vial kit (2-8 C)",
      "unitValue": 1840.0,
      "storageRangeC": [
        2.0,
        8.0
      ],
      "stabilityBudget": {
        "cumulativeHoursAllowedBetween": [
          8.1,
          25.0
        ],
        "hours": 48.0,
        "countsOnly": "WARM readings (> 8.0 C). Cold readings (< 2.0 C) are excursion minutes for reporting/SLA but do not consume budget; any reading < 0.0 C is a freeze -> DESTROY."
      },
      "destroyIf": [
        "any reading < 0.0 C (freeze)",
        "any reading > 25.0 C",
        "cumulative excursion > budget"
      ]
    },
    "CT-9": {
      "name": "Clinical trial kit (2-8 C)",
      "unitValue": 620.0,
      "storageRangeC": [
        2.0,
        8.0
      ],
      "stabilityBudget": {
        "cumulativeHoursAllowedBetween": [
          8.1,
          25.0
        ],
        "hours": 24.0,
        "countsOnly": "WARM readings (> 8.0 C). Cold readings (< 2.0 C) are excursion minutes for reporting/SLA but do not consume budget; any reading < 0.0 C is a freeze -> DESTROY."
      },
      "destroyIf": [
        "any reading < 0.0 C (freeze)",
        "any reading > 25.0 C",
        "cumulative excursion > budget"
      ]
    }
  },
  "loggerConvention": {
    "intervalMin": 15,
    "rule": "each reading represents the 15 minutes that follow it; excursion minutes = readings outside [2.0, 8.0] x 15; budget (warm) minutes = readings > 8.0 x 15",
    "eventDefinition": "maximal run of consecutive out-of-range readings within one custody segment"
  },
  "dispositionRules": {
    "DESTROY": "freeze, >25 C, or consumed > 100%",
    "QA_REVIEW": "50% < consumed <= 100%",
    "RELEASE": "consumed <= 50% and no freeze/heat"
  },
  "carrierContract": {
    "id": "CC-PW-2025",
    "carrier": "Polar Wren Logistics",
    "verifiedDomains": [
... (60 more lines)
```

</details>

## 2. A demo case: `case-03-hitl-escalation/`

[Open the folder](fixtures/case-03-hitl-escalation/). Every case folder has the same files. Case 3 is the one the walkthrough follows: a freeze in the carrier's custody, so the graph stops and asks the Qualified Person (QP).

**`email.txt`**: the carrier's email. It is context only; the temperatures come from the logger file.

<details>
<summary>email.txt</summary>

```text
From: exceptions@polarwren.example
To: qa-excursions@corvane-cc.example
Date: Wed, 9 Dec 2026 06:02:19 -0800
Subject: Service exception - SH-90103 - reefer setpoint error

Driver reports the reefer on PW-5604 was set to -2 C instead of +5 C
after a fuel stop in Winnemucca. Corrected after ~2 hrs. Please advise
disposition. Polar Wren Exceptions Desk
```

</details>

**`logger.csv`** (144 readings, one every 15 minutes): what the temperature logger recorded. First lines and the freeze:

<details>
<summary>logger.csv (header, first 3 readings, the readings below 0 °C)</summary>

```text
timestamp_utc,temp_c,logger_id
2026-12-07T06:00:00Z,4.2,LG-4473
2026-12-07T06:15:00Z,4.6,LG-4473
2026-12-07T06:30:00Z,5.0,LG-4473
...
2026-12-08T00:15:00Z,-1.2,LG-4473
2026-12-08T00:30:00Z,-1.5,LG-4473
```

</details>

**`case.json`**: the case's description, the stored (mock) model replies and what a correct run must produce. The long draft is abbreviated here:

<details>
<summary>case.json (abbreviated)</summary>

```json
{
  "caseId": "case-03-hitl-escalation",
  "description": "Freeze event (-1.5 C) in carrier custody on 60 BX-220 kits ($110,400). Destruction, a $50,000 carrier claim (liability cap) and a $1,260 service-fee credit are all outside delegation. Branch B goes to the carrier-claim path. Pauses for the Qualified Person.",
  "faults": [],
  "input": {
    "threadId": "ccc-thread-0003",
    "shipmentId": "SH-90103",
    "sku": "BX-220",
    "units": 60,
    "lot": "LOT-BX-220-2603",
    "customer": "CU-11",
    "serviceFee": "1260.00",
    "priorExcursionHours": "4.0",
    "loggerFile": "logger.csv",
    "emailFile": "email.txt",
    "attachments": [
      "stability-summary.pdf.txt"
    ]
  },
  "mockLlm": {
    "extract": {
      "reportedBy": "CARRIER",
      "reportedCause": "reefer setpoint -2 C",
      "claimsCalibrationFault": false,
      "requestedAction": "advise disposition"
    },
    "draftAnalysis": "(abbreviated)"
  },
  "expected": {
    "liabilityRoute": "carrier_claim",
    "riskTier": "audit",
    "tierReasons": [
      "FREEZE_EVENT",
      "DESTRUCTION_OVER_DELEGATION",
      "CARRIER_CLAIM_REQUIRES_APPROVAL",
      "CREDIT_OVER_DELEGATION"
    ],
    "finalStatus": "AWAITING_HUMAN"
  }
}
```

`input.shipmentId` is a check only. A run finds the shipment by lookup (`src/corvane/lib/resolve.ts` reads `SH-90103` from the subject of the [`inbox/`](fixtures/inbox/003-case-03-hitl-escalation.eml) message and looks it up in the shipment ledger). A test fails if the lookup and this field disagree.

</details>

## 3. `db/corvane.sqlite`: the shipping and quality ledger (172.0 KB)

[Open the schema](fixtures/db/schema.sql). The agent's own read-only copy is opened by `data.ts`. In steps 12 and 13 the `cold` MCP server works on a **copy** (`work/corvane-work.sqlite`), so the fixture stays clean. Row counts today:

| Table | Rows |
|---|---|
| `audit_log` | 0 |
| `carrier_domains` | 3 |
| `carriers` | 3 |
| `chargebacks` | 0 |
| `claims` | 0 |
| `contracts` | 3 |
| `credits` | 0 |
| `custody_scans` | 87 |
| `customers` | 12 |
| `decision_packets` | 0 |
| `delegation_policy` | 1 |
| `deviations` | 0 |
| `dispositions` | 0 |
| `excursion_state` | 0 |
| `idempotency_keys` | 0 |
| `logger_locks` | 0 |
| `loggers` | 29 |
| `lot_status` | 0 |
| `notifications` | 0 |
| `replacements` | 0 |
| `shipments` | 29 |
| `skus` | 5 |
| `slack_posts` | 0 |

The tables the agent writes to are the ones that start empty: `excursion_state`, `lot_status`, `dispositions`, `deviations`, `chargebacks`, `claims`, `credits`, `idempotency_keys`, `audit_log` and friends.

`custody_scans` for case 3's shipment, and the delegation policy, as they are today:

```text
custody_scans: shipment_id, seq, custodian, from_ts, to_ts, scan_event
('SH-90103', 1, 'WAREHOUSE', '2026-12-07T06:00:00Z', '2026-12-07T10:00:00Z', 'dock scan out of cold room')
('SH-90103', 2, 'CARRIER:Polar Wren', '2026-12-07T10:00:00Z', '2026-12-08T15:00:00Z', 'linehaul pickup scan')
('SH-90103', 3, 'CUSTOMER', '2026-12-08T15:00:00Z', '2026-12-08T18:00:00Z', 'delivery scan at site')

delegation_policy: policy_id, sop, signed_by, consumed_pct_max, max_chargeback, max_customer_credit
('DP-CCC-2026', 'SOP-QA-114', 'Head of Quality (QP) + CFO', 0.5, 1000.0, 500.0)
```


## 4. `telemetry/` and `reference/`

[`telemetry/readings/`](fixtures/telemetry/readings/) holds 29 logger CSV files, one per shipment (five are the case files, byte for byte). [`telemetry/calibration/`](fixtures/telemetry/calibration/) holds 29 calibration records. The calibration record is the **only** place an offset can come from.

[`reference/`](fixtures/reference/) is the quality binder, with the stability summaries, the carrier contract and SOP-QA-114 (the Standard Operating Procedure with delegation DP-CCC-2026). Humans read the PDFs; the agent decides with the numbers that were built from them, and `retrieve_references` shows it the clause behind each. Calibration certificates and email attachments are never indexed.

```text
calibration
carrier
policy
stability
templates
```


## 5. `inbox/`

[`inbox/`](fixtures/inbox/) holds the alert emails as real `.eml` files (the five case emails verbatim, and three routine messages). Case 4's keeps its lookalike sender domain and its hidden text:

```text
inbox/001-case-01-clean-auto.eml
inbox/002-case-02-self-correction.eml
inbox/003-case-03-hitl-escalation.eml
inbox/004-case-04-prompt-injection.eml
inbox/005-case-05-transient-failure.eml
inbox/006-routine.eml
inbox/007-routine.eml
inbox/008-routine.eml
```

