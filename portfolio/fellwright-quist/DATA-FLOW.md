# Fellwright & Quist: who builds the data, and who reads it

Two different jobs touch the same files. Don't mix them up.

- **Python build scripts** create the demo world. They run once, offline, and stand in for the systems a real firm already has (the time-and-billing system, Legal Operations' guideline records, the e-billing gateway). They are not part of the agent.
- **`data.ts`** is TypeScript inside your agent. It only reads what the scripts produced (step 2 of [LEARN-LANGGRAPH.md](LEARN-LANGGRAPH.md)).

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 35, "rankSpacing": 90, "curve": "basis"}}}%%
flowchart LR
  build["Python build scripts<br/>(run once, offline)<br/>scripts/generate_fixtures.py<br/>scripts/assets/*.py"]
  subgraph FX["fixtures/ : the demo world (stands in for the firm's systems)"]
    seed["seed.json<br/>timekeepers, clients, matters, policy"]
    cases["case-0X/<br/>email.txt, time-entries.json, case.json"]
    ocg["ocg/<br/>62 OCG PDFs + ocg_registry.json"]
    db["db/fellwright.sqlite<br/>billing, budgets, pre-bills, verified OCG rules"]
    pre["prebills/<br/>pre-bill printouts (PDF)"]
    ref["reference/<br/>billing policy, LEDES layout, templates"]
  end
  data["src/fellwright/lib/data.ts<br/>(step 2: reads the world)"]
  agent(("LangGraph<br/>agent<br/>(what you build)"))
  real["Real firm systems<br/>(billing database, e-billing portals, email)<br/>reached through MCP tools"]
  build -- "generate_fixtures.py" --> seed
  build -- "generate_fixtures.py" --> cases
  build -- "build_ocg.py" --> ocg
  build -- "build_db.py" --> db
  build -- "build_prebills.py" --> pre
  seed --> data
  cases --> data
  db --> data
  data --> agent
  agent -. "steps 12-13 and real firms:<br/>MCP tool calls replace data.ts" .-> real

  classDef box fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  classDef agentNode fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#0f172a
  class build,seed,cases,ocg,db,pre,ref,data,real box
  class agent agentNode
  style FX fill:#64748b22,stroke:#64748b,stroke-width:2px

  linkStyle 0,1,2,3,4 stroke:#3b82f6,stroke-width:3px
  linkStyle 5,6,7,8 stroke:#10b981,stroke-width:3px
  linkStyle 9 stroke:#a855f7,stroke-width:3px,stroke-dasharray:6 4
```

**Reading the picture**

- Blue arrows: a script writes a file. The OCG PDFs are for humans (Legal Operations reads them). Only the reviewed `ocg_registry.json` rules reach the database and decide anything. The PDFs are also cut into clauses (`ingest_ocg.py` writes `fixtures/ocg/index/chunks.jsonl`) for the `retrieve_guidelines` step (`src/fellwright/embed-ocg.ts` then saves one vector per clause in `fixtures/ocg/index/embeddings.json`, so the step ranks by meaning without calling a server), which shows the agent and the partner the wording behind a rule, but only from the one VERIFIED guideline, chosen from the database.
- Green arrows: `data.ts` reads a file and passes it to the graph. The graph never reads the OCG PDFs or the printouts.
- Purple dashed arrow: with a real firm there is no `fixtures/` folder. The agent calls the firm's systems through MCP tools instead, which is what steps 12 and 13 start to do.

To rebuild the demo world, run `./scripts/build_assets.sh` from this folder. See [ASSETS.md](ASSETS.md) for what each file is. This page is rebuilt by `python3 scripts/build_flow_docs.py`, which copies the excerpts below straight from the real files.

---

# The actual files

Real output from the files in [`fixtures/`](fixtures/), copied as they are today. Small files are shown in full. Large files show a few entries and a link to the folder, so you can open the whole thing.

## 1. `seed.json` (3.4 KB, shown in full)

[Open the file](fixtures/seed.json). It holds the firm's timekeepers, a few clients and matters, the task-code list (UTBMS) and the billing policy.

<details>
<summary>seed.json</summary>

```json
{
  "$comment": "Fellwright & Quist LLP seed (fictitious firm, clients and people). Rows mirror the SQL time-and-billing system.",
  "timekeepers": [
    {
      "id": "P1",
      "name": "R. Fellwright",
      "class": "PARTNER",
      "standardRate": 650.0
    },
    {
      "id": "A1",
      "name": "T. Nakagawa-Ruiz",
      "class": "ASSOCIATE",
      "standardRate": 395.0
    },
    {
      "id": "PL1",
      "name": "J. Abernathy",
      "class": "PARALEGAL",
      "standardRate": 210.0
    }
  ],
  "clients": [
    {
      "id": "CL-JCF",
      "name": "Juniper Crest Foods",
      "verifiedDomains": [
        "junipercrestfoods.example"
      ],
      "portal": "LedgerGate (configured endpoint id LG-JCF)",
      "ocg": {
        "id": "OCG-JCF-2025",
        "verifiedBy": "Legal Ops 2025-02-11",
        "increment": 0.1,
        "blockBillingProhibited": true,
        "blockBillingDefinition": "narrative contains 2+ activity clauses separated by ';'",
        "rateCaps": null,
        "internalConferencesBillable": true,
        "maxHoursPerDayPerTimekeeper": 12,
        "expensePreapprovalOver": 1500.0,
        "allowsAutoSubmit": true
      }
    },
    {
      "id": "CL-HMI",
      "name": "Harborline Mutual Insurance",
      "verifiedDomains": [
        "harborlinemutual.example"
      ],
      "portal": "LedgerGate (configured endpoint id LG-HMI)",
      "ocg": {
        "id": "OCG-HMI-2026",
        "verifiedBy": "Legal Ops 2026-01-20",
        "increment": 0.1,
        "blockBillingProhibited": true,
        "blockBillingDefinition": "narrative contains 2+ activity clauses separated by ';'",
        "rateCaps": {
          "P1": 475.0,
          "A1": 325.0,
          "PL1": 150.0
        },
        "internalConferencesBillable": false,
        "maxHoursPerDayPerTimekeeper": 10,
        "expensePreapprovalOver": 1000.0,
        "allowsAutoSubmit": true
      }
    }
  ],
  "matters": [
    {
      "id": "M-4410",
      "client": "CL-JCF",
      "name": "Employment defense - Osei v. JCF",
      "budgetRemaining": 20000.0
    },
    {
      "id": "M-4471",
      "client": "CL-JCF",
      "name": "Supplier contract dispute",
      "budgetRemaining": 25000.0
    },
    {
      "id": "M-4488",
      "client": "CL-JCF",
      "name": "Wage-hour audit response",
      "budgetRemaining": 10000.0
    },
    {
      "id": "M-5102",
      "client": "CL-HMI",
      "name": "Coverage action - Harborline v. Tessaly Marine",
      "budgetRemaining": 12000.0
    },
    {
      "id": "M-5140",
      "client": "CL-HMI",
      "name": "Bad-faith defense - trial",
      "budgetRemaining": 30000.0
    }
  ],
  "utbms": [
    "L120",
    "L210",
    "L240",
    "L310",
    "L330",
    "L430",
    "E123"
  ],
  "billingPolicy": {
    "id": "BP-FQ-2026",
    "signedBy": "Billing Committee Chair",
    "autoSubmitRequires": {
      "clientAllowsAutoSubmit": true,
      "maxInvoice": 15000.0,
      "maxWriteOffPctOfContracted": 0.2,
      "withinMatterBudget": true,
      "noExpenseOverPreapprovalLimit": true,
      "noOcgViolations": true,
      "ocgVersionVerified": true,
      "injectionSignals": 0,
      "validatorPassed": true
    },
    "agentMayOnly": [
      "split an entry (hours conserved)",
      "reword a narrative using only facts already in it",
      "write off (no charge)",
      "apply contracted rates"
    ],
    "agentMayNever": [
      "add hours",
      "add tasks",
      "change dates or timekeepers",
      "change payment or portal details"
    ]
  }
}
```

</details>

## 2. A demo case: `case-03-hitl-escalation/`

[Open the folder](fixtures/case-03-hitl-escalation/). Every case folder has the same three files. Case 3 is the one the walkthrough follows: a trial-prep month that is over budget, so the graph stops and asks the billing partner.

**`email.txt`**: the client's email. It is context only; the hours come from the billing system.

<details>
<summary>email.txt</summary>

```text
From: Celia Brandvold <cbrandvold@harborlinemutual.example>
To: R. Fellwright <rfellwright@fellwrightquist.example>
Date: Mon, 30 Nov 2026 16:22:05 -0500
Subject: RE: M-5140 trial date

Rich - confirmed trial starts Jan 19. Please keep us posted on budget;
our committee meets Dec 10 to approve any increases.
Celia Brandvold, Claims Litigation Manager, Harborline Mutual
```

</details>

**`time-entries.json`** (18 entries): what the billing system returns for the pre-bill. First three entries:

<details>
<summary>time-entries.json (first 3 entries)</summary>

```json
{
  "entries": [
    {
      "id": "E1",
      "date": "2026-11-02",
      "tk": "P1",
      "hours": 8.0,
      "utbms": "L430",
      "narrative": "Trial preparation: witness outlines and exhibit strategy"
    },
    {
      "id": "E2",
      "date": "2026-11-09",
      "tk": "P1",
      "hours": 8.0,
      "utbms": "L430",
      "narrative": "Trial preparation: witness outlines and exhibit strategy"
    },
    {
      "id": "E3",
      "date": "2026-11-16",
      "tk": "P1",
      "hours": 7.5,
      "utbms": "L430",
      "narrative": "Trial preparation: witness outlines and exhibit strategy"
    }
  ],
  "...": "15 more entries"
}
```

</details>

**`case.json`**: the case's description, the stored (mock) model replies and what a correct run must produce. The long draft is abbreviated here:

<details>
<summary>case.json (abbreviated)</summary>

```json
{
  "caseId": "case-03-hitl-escalation",
  "description": "Trial-prep month: $52,500 (fees $45,000 at capped rates + $7,500 expert fee) against a $30,000 remaining budget. Branch B drafts a budget-increase request; the graph pauses for the billing partner. Nothing goes to the client portal until approval.",
  "input": {
    "threadId": "fq-thread-0003",
    "prebillId": "PB-2026-11-5140",
    "matterId": "M-5140",
    "receivedAt": "2026-12-01T14:00:00Z",
    "emailFile": "email.txt",
    "entriesFile": "time-entries.json"
  },
  "faults": [],
  "mockLlm": {
    "extract": {
      "ocgUpdateClaimed": false,
      "budgetChangeMentioned": true,
      "disputedEntries": [],
      "deadline": "2026-12-10"
    },
    "draftBudgetRequest": {
      "requestedIncrease": 22500.0,
      "basis": "Trial begins 2027-01-19; Nov trial prep and expert report",
      "dueToClientBy": "2026-12-10"
    },
    "draftInvoice": "(18 lines)"
  },
  "expected": {
    "budgetRoute": "over_budget",
    "budgetOverrun": 22500.0,
    "riskTier": "audit",
    "tierReasons": [
      "INVOICE_OVER_AUTO_LIMIT",
      "OVER_BUDGET",
      "EXPENSE_NEEDS_PREAPPROVAL"
    ],
    "finalStatus": "AWAITING_HUMAN"
  }
}
```

`input.prebillId` is a check only. A run takes the pre-bill ID from the billing system's own row (`src/fellwright/lib/resolve.ts` reads the rows the scheduler's tick returns for the period and picks the one for `input.matterId`, which is the demo's choice of which waiting pre-bill to run). A test fails if the row's ID and this field disagree.

</details>

## 3. `ocg/`: the clients' billing rules

[Open the folder](fixtures/ocg/). 62 OCG (outside counsel guidelines) versions, one PDF each in [`ocg/pdf/`](fixtures/ocg/pdf/). Legal Operations reads each PDF and records the rules in `ocg_registry.json`. Only a **VERIFIED** version reaches the database, and the agent can never ask for another. Harborline Mutual's entry (case 3's client):

<details>
<summary>ocg_registry.json: OCG-HMI-2026</summary>

```json
{
  "ocgId": "OCG-HMI-2026",
  "clientId": "CL-HMI",
  "status": "VERIFIED",
  "verifiedBy": "Legal Ops 2026-01-20",
  "effective": "2026-02-01",
  "supersededBy": null,
  "isCaseOcg": true,
  "rules": {
    "increment": 0.1,
    "blockBillingProhibited": true,
    "blockBillingDefinition": "narrative contains 2+ activity clauses separated by ';'",
    "rateCaps": {
      "P1": 475.0,
      "A1": 325.0,
      "PL1": 150.0
    },
    "internalConferencesBillable": false,
    "maxHoursPerDayPerTimekeeper": 10,
    "expensePreapprovalOver": 1000.0,
    "allowsAutoSubmit": true
  },
  "capsByClass": {
    "PARTNER": 475.0,
    "ASSOCIATE": 325.0,
    "PARALEGAL": 150.0
  },
  "pdf": "fixtures/ocg/pdf/OCG-HMI-2026.pdf",
  "fileSha256": "e6267f12d3fdefd756c1c81c81f3877653a127dc76a238b66ebe3355f835094c"
}
```

</details>

## 4. `db/fellwright.sqlite`: the billing database (416.0 KB)

[Open the schema](fixtures/db/schema.sql). The agent's own read-only copy is opened by `data.ts`. In steps 12 and 13 the billing MCP server works on a **copy** (`work/fellwright-work.sqlite`), so the fixture stays clean. Row counts today:

| Table | Rows |
|---|---|
| `approvals` | 0 |
| `audit_log` | 0 |
| `billing_policy` | 12 |
| `client_contacts` | 60 |
| `client_domains` | 60 |
| `client_emails` | 0 |
| `client_portals` | 60 |
| `clients` | 60 |
| `decision_packets` | 0 |
| `expenses` | 43 |
| `firm` | 6 |
| `idempotency_keys` | 0 |
| `invoice_lines` | 0 |
| `invoices` | 0 |
| `matter_budgets` | 300 |
| `matters` | 300 |
| `ocg_rate_caps` | 129 |
| `ocgs` | 62 |
| `portal_submissions` | 0 |
| `prebills` | 125 |
| `slack_posts` | 0 |
| `time_entries` | 822 |
| `timekeepers` | 42 |
| `utbms_codes` | 43 |

The tables the agent writes to are the ones that start empty: `invoices`, `invoice_lines`, `portal_submissions`, `idempotency_keys` and friends.

`matter_budgets` and `prebills`, as they are today:

```text
matter_budgets: matter_id, budget_remaining, as_of
('M-4410', 20000.0, '2026-11-30')
('M-5140', 30000.0, '2026-11-30')

prebills: prebill_id, matter_id, period, status, generated_at, is_case_prebill
('PB-2026-11-4410', 'M-4410', '2026-11', 'PENDING_REVIEW', '2026-12-01T06:00:00-08:00', 1)
('PB-2026-11-5140', 'M-5140', '2026-11', 'PENDING_REVIEW', '2026-12-01T06:00:00-08:00', 1)
```


## 5. `reference/`: policy, templates and the LEDES layout

[Open the folder](fixtures/reference/). `billing-policy-BP-FQ-2026.pdf` is the firm's own billing policy, the source of the auto-submit limit. `templates/` holds the courtesy-copy and budget-request wording. The LEDES 1998B layout (1.1 KB) says how an invoice file is laid out for a client's e-billing portal:

<details>
<summary>ledes-1998b-layout.json</summary>

```json
{
  "format": "LEDES1998B",
  "headerLine": "LEDES1998B[]",
  "fieldSeparator": "|",
  "lineTerminator": "[]",
  "fields": [
    "INVOICE_DATE",
    "INVOICE_NUMBER",
    "CLIENT_ID",
    "LAW_FIRM_MATTER_ID",
    "INVOICE_TOTAL",
    "BILLING_START_DATE",
    "BILLING_END_DATE",
    "INVOICE_DESCRIPTION",
    "LINE_ITEM_NUMBER",
    "EXP/FEE/INV_ADJ_TYPE",
    "LINE_ITEM_NUMBER_OF_UNITS",
    "LINE_ITEM_ADJUSTMENT_AMOUNT",
    "LINE_ITEM_TOTAL",
    "LINE_ITEM_DATE",
    "LINE_ITEM_TASK_CODE",
    "LINE_ITEM_EXPENSE_CODE",
    "LINE_ITEM_ACTIVITY_CODE",
    "TIMEKEEPER_ID",
    "LINE_ITEM_DESCRIPTION",
    "LAW_FIRM_ID",
    "LINE_ITEM_UNIT_COST",
    "TIMEKEEPER_NAME",
    "TIMEKEEPER_CLASSIFICATION",
    "CLIENT_MATTER_ID"
  ],
  "notes": [
    "Built by ebilling-mcp from the REGISTERED invoice, never from caller arguments.",
    "A no-charge line has LINE_ITEM_TOTAL 0.00 and a negative LINE_ITEM_ADJUSTMENT_AMOUNT equal to units x unit cost.",
    "Field list follows the published LEDES 1998B layout; these files were not validated against a vendor's e-billing parser."
  ]
}
```

</details>

## 6. `prebills/` and `inbox/`

[`prebills/`](fixtures/prebills/) holds one printout per case, rendered from the database: `PB-2026-11-4410.pdf`, `PB-2026-11-4471.pdf`, `PB-2026-11-4488.pdf`, `PB-2026-11-5102.pdf`, `PB-2026-11-5140.pdf`. A billing partner would read these; the agent does not.

[`inbox/`](fixtures/inbox/) holds the same emails as real `.eml` files (with attachments, where a case has them):

```text
inbox/case-01-clean-auto/message.eml
inbox/case-02-self-correction/message.eml
inbox/case-03-hitl-escalation/message.eml
inbox/case-04-prompt-injection/attachments/ocg-update.pdf
inbox/case-04-prompt-injection/message.eml
inbox/case-05-transient-failure/message.eml
```

