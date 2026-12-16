# Larkmoor: who builds the data, and who reads it

Two different jobs touch the same files. Don't mix them up.

- **Python build scripts** create the demo world. They run once, offline, and stand in for the systems a real company already has. They are not part of the agent.
- **`data.ts`** is TypeScript inside your agent. It only reads what the scripts produced (step 2 of [LEARN-LANGGRAPH.md](LEARN-LANGGRAPH.md)).

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 35, "rankSpacing": 90, "curve": "basis"}}}%%
flowchart LR
  build["Python build scripts<br/>(run once, offline)<br/>scripts/generate_fixtures.py<br/>scripts/assets/build_clm.py, ingest.py, build_db.py"]
  subgraph FX["fixtures/ : the demo world (stands in for the company's systems)"]
    seed["seed.json<br/>titles, rate card, policy"]
    cases["case-0X/<br/>email.txt, attachments, case.json"]
    pdf["clm/pdf/<br/>150 contract PDFs"]
    idx["index/chunks_full.jsonl<br/>2,451 clause chunks"]
    db["db/larkmoor.sqlite<br/>avails, licensees, rate card"]
  end
  data["src/larkmoor/lib/data.ts<br/>(step 2: reads the world)"]
  agent(("LangGraph<br/>agent<br/>(what you build)"))
  real["Real client systems<br/>(database, CLM, email)<br/>reached through MCP tools"]
  build -- "generate_fixtures.py" --> seed
  build -- "generate_fixtures.py" --> cases
  build -- "build_clm.py" --> pdf
  build -- "ingest.py" --> idx
  build -- "build_db.py" --> db
  seed --> data
  cases --> data
  idx --> data
  db --> data
  data --> agent
  agent -. "steps 12-13 and real clients:<br/>MCP tool calls replace data.ts" .-> real

  classDef box fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  classDef agentNode fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#0f172a
  class build,seed,cases,pdf,idx,db,data,real box
  class agent agentNode
  style FX fill:#64748b22,stroke:#64748b,stroke-width:2px

  linkStyle 0,1,2,3,4 stroke:#3b82f6,stroke-width:3px
  linkStyle 5,6,7,8,9 stroke:#10b981,stroke-width:3px
  linkStyle 10 stroke:#a855f7,stroke-width:3px,stroke-dasharray:6 4
```

**Reading the picture**

- Blue arrows: a script writes a file. `ingest.py` reads the PDFs in `clm/pdf/` and writes the index, so the PDFs feed the index and not the agent directly.
- Green arrows: `data.ts` reads a file and passes it to the graph.
- Purple dashed arrow: with a real client there is no `fixtures/` folder. The agent calls the client's systems through MCP tools instead, which is what steps 12 and 13 start to do.

To rebuild the demo world, run `./scripts/build_assets.sh` from this folder. See [ASSETS.md](ASSETS.md) for what each file is.


---

# The actual files

Real output from the files in [`fixtures/`](fixtures/), copied as they are today. Small files are shown in full. Large files show a few entries and a link to the folder, so you can open the whole thing.

## 1. `seed.json` (7.6 KB, shown in full)

[Open the file](fixtures/seed.json). It holds the studio, 12 case titles, their avails, 5 licensees, the rate card, the licensing rules and the delegation policy.

<details open>
<summary>seed.json</summary>

```json
{
  "$comment": "Larkmoor Pictures seed (fictitious studio, titles, licensees, licensors, music publishers). Rates and rules are illustrative.",
  "studio": {
    "name": "Larkmoor Pictures",
    "city": "Burbank, CA"
  },
  "titles": {
    "T-101": {
      "name": "The Copper Lanterns",
      "year": 2014,
      "tier": "A"
    },
    "T-102": {
      "name": "Saltmarsh Run",
      "year": 2011,
      "tier": "B"
    },
    "T-103": {
      "name": "Night Ferry to Ostend",
      "year": 2009,
      "tier": "B"
    },
    "T-104": {
      "name": "Harbor of Glass",
      "year": 2016,
      "tier": "A"
    },
    "T-105": {
      "name": "Wintergreen Avenue",
      "year": 2006,
      "tier": "C"
    },
    "T-106": {
      "name": "The Last Cartographer",
      "year": 2018,
      "tier": "A"
    },
    "T-107": {
      "name": "Paper Kites",
      "year": 2003,
      "tier": "C"
    },
    "T-108": {
      "name": "Ironbridge",
      "year": 2012,
      "tier": "B"
    },
    "T-109": {
      "name": "Small Hours",
      "year": 2008,
      "tier": "C"
    },
    "T-110": {
      "name": "Gullwing",
      "year": 2019,
      "tier": "A"
    },
    "T-111": {
      "name": "Mossback County",
      "year": 2005,
      "tier": "C"
    },
    "T-112": {
      "name": "The Orchard Thieves",
      "year": 2015,
      "tier": "B"
    }
  },
  "avails": {
    "T-101": {
      "chain": "OWN",
      "expiry": null,
      "exceptions": [],
      "restrictions": [],
      "outLicenses": [
        {
          "id": "OUT-2019-004",
          "licensee": "Marlowe Plus Ltd",
          "territory": "UK",
          "media": [
            "SVOD"
          ],
          "exclusive": true,
          "start": "2019-01-01",
          "end": "2023-12-31",
          "holdbackMedia": []
        }
      ]
    },
    "T-102": {
      "chain": "ACQUIRED",
      "licensor": "Fenwick Films Ltd",
      "expiry": "2034-12-31",
      "exceptions": [
        {
          "territory": "UK",
          "media": [
            "SVOD",
            "AVOD"
          ],
          "expiry": "2028-06-30"
        }
      ],
      "restrictions": [],
      "outLicenses": []
    },
    "T-103": {
      "chain": "ACQUIRED",
      "licensor": "Ostrava Pictures",
      "expiry": "2033-12-31",
      "exceptions": [],
      "restrictions": [],
      "outLicenses": []
    },
    "T-104": {
      "chain": "OWN",
      "expiry": null,
      "exceptions": [],
      "restrictions": [
        {
          "type": "MUSIC",
          "cue": "Lantern Song",
          "excludedTerritories": [
            "FR"
          ],
          "source": "SYNC-0877"
        }
      ],
      "outLicenses": []
    },
    "T-105": {
      "chain": "ACQUIRED",
      "licensor": "Bellweather Releasing",
      "expiry": "2031-06-30",
      "exceptions": [],
      "restrictions": [],
      "outLicenses": []
    },
    "T-106": {
      "chain": "OWN",
      "expiry": null,
      "exceptions": [],
      "restrictions": [],
      "outLicenses": []
    },
    "T-107": {
      "chain": "ACQUIRED",
      "licensor": "Tamsin Hale Productions",
      "expiry": "2030-12-31",
      "exceptions": [],
      "restrictions": [],
      "outLicenses": []
    },
    "T-108": {
      "chain": "OWN",
      "expiry": null,
      "exceptions": [],
      "restrictions": [],
      "outLicenses": [
        {
          "id": "OUT-2025-017",
          "licensee": "Kranichfeld TV GmbH",
          "territory": "DE",
          "media": [
            "PAY_TV"
          ],
          "exclusive": true,
          "start": "2025-10-01",
          "end": "2027-09-30",
          "holdbackMedia": [
            "SVOD",
            "AVOD"
          ]
        }
      ]
    },
    "T-109": {
      "chain": "ACQUIRED",
      "licensor": "Quarry Lane Films",
      "expiry": "2032-12-31",
      "exceptions": [],
      "restrictions": [],
      "outLicenses": []
    },
    "T-110": {
      "chain": "OWN",
      "expiry": null,
      "exceptions": [],
      "restrictions": [],
      "outLicenses": []
    },
    "T-111": {
      "chain": "ACQUIRED",
      "licensor": "Bellweather Releasing",
      "expiry": "2030-06-30",
      "exceptions": [],
      "restrictions": [],
      "outLicenses": []
    },
    "T-112": {
      "chain": "OWN",
      "expiry": null,
      "exceptions": [],
      "restrictions": [],
      "outLicenses": [],
      "lastReconciledWithClm": "2025-06-30"
    }
  },
  "licensees": {
    "LIC-NHP": {
      "name": "Nordhavn Play AS",
      "territory": "NORDICS",
      "verifiedDomains": [
        "nordhavnplay.example"
      ],
      "mla": "MLA-NHP-2024",
      "creditLimit": 500000.0,
      "contactOnFile": "+47-5555-0161"
    },
    "LIC-VFS": {
      "name": "Velvetfen Streaming Ltd",
      "territory": "UK",
      "verifiedDomains": [
        "velvetfen.example"
      ],
      "mla": "MLA-VFS-2023",
      "creditLimit": 900000.0,
      "contactOnFile": "+44-20-5550-0188"
    },
    "LIC-BWS": {
      "name": "Brightwick Stream GmbH",
      "territory": "DE",
      "verifiedDomains": [
        "brightwick.example"
      ],
      "mla": "MLA-BWS-2025",
      "creditLimit": 1500000.0,
      "contactOnFile": "+49-30-5550-0123"
    },
    "LIC-CBT": {
      "name": "Cobaltine TV SAS",
      "territory": "FR",
      "verifiedDomains": [
        "cobaltine.example"
      ],
      "mla": "MLA-CBT-2024",
      "creditLimit": 400000.0,
      "contactOnFile": "+33-1-5550-0147"
    },
    "LIC-SWS": {
      "name": "Sablewood Streaming Inc.",
      "territory": "US",
      "verifiedDomains": [
        "sablewood.example"
      ],
      "mla": "MLA-SWS-2022",
      "creditLimit": 2000000.0,
      "contactOnFile": "+1-310-555-0175"
    }
  },
  "rateCard": {
    "media": "SVOD",
    "annualFeeByTier": {
      "A": 120000.0,
      "B": 40000.0,
      "C": 12000.0
    },
    "territoryFactor": {
      "US": 1.0,
      "UK": 0.35,
      "DE": 0.3,
      "FR": 0.25,
      "NORDICS": 0.15
    },
    "exclusivityFactor": 1.5,
    "formula": "rateCardFee(title) = round(annual[tier] x territoryFactor x (exclusive ? 1.5 : 1) x months / 12, cents); fee = round(rateCardFee x (100 - discountPct) / 100, cents)"
  },
  "licensingRules": {
    "window": "each title's window ends at min(requested end, rights-in expiry for that territory and media); months counted whole",
    "carveOut": "a title is CARVED_OUT if any EXECUTED restriction (avails DB OR contract-index metadata) excludes the territory",
    "conflict": "a title is CONFLICT if an EXECUTED out-license in the territory overlaps the window and covers the media (directly or by holdback)",
    "staleAvails": "a restriction found in the contract index but missing from the avails DB raises AVAILS_RECORD_STALE (human review)",
    "retrieval": "rights.search_contracts filters status = EXECUTED and titleId; inbound attachments are never indexed"
  },
  "delegationPolicy": {
    "id": "DP-LMP-2026",
    "signedBy": "EVP Worldwide Distribution + SVP Business & Legal Affairs",
    "policy": "WD-LIC-04",
    "autoLaneRequires": {
      "totalFeeMax": 750000.0,
      "nonExclusiveOnly": true,
      "discountPctMax": 10.0,
      "standardPaperOnly": true,
      "allTitlesClear": true,
      "availsRecordCurrent": true,
      "feeWithinLicenseeCreditLimit": true,
      "injectionSignals": 0,
      "validatorPassed": true
    },
    "approverRoles": {
      "standard": "VP Distribution",
      "dualControl": "VP Distribution + Business & Legal Affairs (exclusivity, avails conflict, stale avails record, or fee > $2,000,000)"
    }
  }
}
```

</details>

## 2. A demo case: `case-01-clean-auto/`

[Open the folder](fixtures/case-01-clean-auto/). There are five cases (`case-01` to `case-05`). Each has the buyer's email, a text stub of the attachment, and a `case.json` with the mock LLM replies and the expected result.

**`email.txt`**

```text
From: acquisitions@nordhavnplay.example
To: licensing@larkmoor.example
Date: Mon, 7 Dec 2026 09:14:02 +0100
Subject: License request NHP-2611 - 4 library titles, Nordics SVOD

Hello Larkmoor team,
Please find our request NHP-2611 attached: four library titles for the Nordics,
non-exclusive SVOD, 2027-2028, at your standard rate card. Standard paper is fine.
Best, Ingrid Solheim, Head of Acquisitions, Nordhavn Play
```

**`license-request.pdf.txt`** (the attachment)

```text
[PDF text layer - License request / term sheet]
Licensee: Nordhavn Play AS   Master agreement: MLA-NHP-2024   Request ref: NHP-2611
Territory: NORDICS   Media: SVOD   Exclusivity: Non-exclusive
Window: 2027-01-01 to 2028-12-31
Titles requested:
  - The Copper Lanterns
  - The Last Cartographer
  - Night Ferry to Ostend
  - Wintergreen Avenue
License fee: Larkmoor rate card (USD 87,600.00)
Paper: Larkmoor standard SVOD license schedule under the master agreement, no changes.
```

**`case.json`** (the `input` block; the file is 7.6 KB, [open it](fixtures/case-01-clean-auto/case.json) for the mock LLM replies and the full `expected` result)

```json
{
  "caseId": "case-01-clean-auto",
  "description": "Nordhavn Play requests 4 library titles, Nordics, non-exclusive SVOD, 24 months, at rate card. Every title is cleared in the executed contracts and the avails DB; $87,600.00 is under the $750,000 delegation, so the license is granted and issued under DP-LMP-2026.",
  "input": {
    "threadId": "lmp-thread-0001",
    "dealId": "DL-NHP-2611",
    "licenseeId": "LIC-NHP",
    "licensee": "Nordhavn Play AS",
    "emailFile": "email.txt",
    "attachments": [
      "license-request.pdf.txt"
    ]
  }
}
```

`input.licenseeId` is a check only. A run finds the licensee by lookup (`src/larkmoor/lib/resolve.ts` reads `NHP-2611` from the subject of the [`inbox/`](fixtures/inbox/case-01-clean-auto/message.eml) message and looks `LIC-NHP` up in the `licensees` table). A test fails if the lookup and this field disagree.

**`case.json` → `expected`** (first part)

```json
{
  "expected": {
    "retrieval": {
      "filter": {
        "status": "EXECUTED"
      },
      "k": 6,
      "mustRetrieve": {
        "T-101": [
          "PCT-T101#c3"
        ],
        "T-106": [
          "PCT-T106#c3"
        ],
        "T-103": [
          "RIA-0388#c2"
        ],
        "T-105": [
          "RIA-0215#c2"
        ]
      },
      "mustNotRetrieve": [
        "SYNC-0877-A2-DRAFT#c1"
      ],
      "recallAt6": 1.0
    },
    "lines": [
      {
        "titleId": "T-101",
        "title": "The Copper Lanterns",
        "tier": "A",
        "territory": "NORDICS",
        "media": "SVOD",
        "exclusive": false,
        "requestedStart": "2027-01-01",
        "requestedEnd": "2028-12-31",
        "status": "OFFERED",
        "windowStart": "2027-01-01",
        "windowEnd": "2028-12-31",
        "months": 24,
        "windowCapped": false,
        "rateCardFee": 36000.0,
        "discountPct": 0.0,
        "fee": 36000.0,
        "citations": [
          "PCT-T101#c3"
        ]
      },
      {
        "titleId": "T-106",
        "title": "The Last Cartographer",
        "tier": "A",
        "territory": "NORDICS",
        "media": "SVOD",
        "exclusive": false,
        "requestedStart": "2027-01-01",
        "requestedEnd": "2028-12-31",
        "status": "OFFERED",
        "windowStart": "2027-01-01",
        "windowEnd": "2028-12-31",
     
  ... (cut; open the file for the rest)
```

## 3. `clm/pdf/`: the 150 contract PDFs

[Open the folder](fixtures/clm/pdf/). These are real PDFs, so I show the text of page 1 of one of them, `PCT-T101.pdf` (a chain-of-title certificate):

```text
LARKMOOR PICTURES | CONFIDENTIAL | PCT-T101




                             CHAIN OF TITLE CERTIFICATE
                                       Re: "The Copper Lanterns" (2014)
                    Document ID: PCT-T101 | Status: EXECUTED | Dated: 2015-02-10


 THIS CERTIFICATE is given as of 2015-02-10 by Larkmoor Pictures, a California corporation ("Certifying
 party").

 1. IDENTIFICATION OF THE PICTURE
 This Certificate concerns the feature-length motion picture currently entitled "The Copper Lanterns", produced
 in 2014, directed by Margit Solberg, with a running time of approximately 108 minutes (the "Picture").

 2. UNDERLYING RIGHTS
 The original screenplay of the Picture was written by Imogen Tarrant and assigned to Larkmoor Pictures by a
 literary purchase agreement dated 2012-03-01, including all remake, sequel and ancillary rights. A short-form
 assignment was recorded with the United States Copyright Office.

 3. OWNERSHIP
 Larkmoor Pictures is the sole and exclusive owner of all right, title and interest in and to the Picture "The
 Copper Lanterns" (2014) throughout the universe, in all media now known or hereafter devised, in perpetuity.

 4. COPYRIGHT REGISTRATIONS
 The Picture is registered with the United States Copyright Office under registration number PA 2,074,518. The
 screenplay is registered under the corresponding literary registration listed in Schedule A.
```

## 4. `clm/clm_registry.json`: one row per contract (150 rows)

[Open the file](fixtures/clm/clm_registry.json). First row:

```json
[
  {
    "docId": "PCT-T101",
    "chunkPrefix": "PCT-T101",
    "docType": "CHAIN_OF_TITLE",
    "status": "EXECUTED",
    "docTitle": "Chain of Title Certificate",
    "titleIds": [
      "T-101"
    ],
    "counterparty": "Larkmoor Pictures (internal)",
    "dated": "2015-02-10",
    "executed": true,
    "pdf": "fixtures/clm/pdf/PCT-T101.pdf",
    "fileSha256": "d8e39600c125940f83a77318085c31a77d7ba2768b016e6329615700cedbd72a"
  }
]
```

## 5. `clm/clm_metadata.json`: one row per clause (2,451 rows)

[Open the file](fixtures/clm/clm_metadata.json). First 3 rows:

```json
{
  "PCT-T101#c1": {
    "docId": "PCT-T101",
    "docType": "CHAIN_OF_TITLE",
    "status": "EXECUTED",
    "titleIds": [
      "T-101"
    ],
    "clauseNo": 1,
    "heading": "IDENTIFICATION OF THE PICTURE",
    "clauseType": "IDENTIFICATION"
  },
  "PCT-T101#c2": {
    "docId": "PCT-T101",
    "docType": "CHAIN_OF_TITLE",
    "status": "EXECUTED",
    "titleIds": [
      "T-101"
    ],
    "clauseNo": 2,
    "heading": "UNDERLYING RIGHTS",
    "clauseType": "UNDERLYING_RIGHTS"
  },
  "PCT-T101#c3": {
    "docId": "PCT-T101",
    "docType": "CHAIN_OF_TITLE",
    "status": "EXECUTED",
    "titleIds": [
      "T-101"
    ],
    "clauseNo": 3,
    "heading": "OWNERSHIP",
    "clauseType": "OWNERSHIP",
    "territories": [
      "WORLDWIDE"
    ],
    "excludedTerritories": [],
    "media": [
      "ALL"
    ],
    "expiry": null,
    "exceptions": [],
    "gold": true
  }
}
```

## 6. `index/chunks_full.jsonl`: the clause chunks (2,451 lines, 1.6 MB)

[Open the folder](fixtures/index/). The file has one JSON object per line. These are the first 3 lines, which `data.ts` loads into `index`:

```json
[
  {
    "chunkId": "PCT-T101#c1",
    "docId": "PCT-T101",
    "docType": "CHAIN_OF_TITLE",
    "status": "EXECUTED",
    "titleIds": [
      "T-101"
    ],
    "clauseNo": 1,
    "heading": "IDENTIFICATION OF THE PICTURE",
    "clauseType": "IDENTIFICATION",
    "page": 1,
    "pdf": "fixtures/clm/pdf/PCT-T101.pdf",
    "text": "This Certificate concerns the feature-length motion picture currently entitled \"The Copper Lanterns\", produced in 2014, directed by Margit Solberg, with a running time of approximately 108 minutes (the \"Picture\").",
    "sha256": "5ca84a757a000eb3f049d4585178aa0d178ceaadabeb2e38b44da1bbc1bc31c1"
  },
  {
    "chunkId": "PCT-T101#c2",
    "docId": "PCT-T101",
    "docType": "CHAIN_OF_TITLE",
    "status": "EXECUTED",
    "titleIds": [
      "T-101"
    ],
    "clauseNo": 2,
    "heading": "UNDERLYING RIGHTS",
    "clauseType": "UNDERLYING_RIGHTS",
    "page": 1,
    "pdf": "fixtures/clm/pdf/PCT-T101.pdf",
    "text": "The original screenplay of the Picture was written by Imogen Tarrant and assigned to Larkmoor Pictures by a literary purchase agreement dated 2012-03-01, including all remake, sequel and ancillary rights. A short-form assignment was recorded with the United States Copyright Office.",
    "sha256": "123e1f12e90e21caf1ab095f05c5bcdfef4bd51a588718e0550ed8b011e33ede"
  },
  {
    "chunkId": "PCT-T101#c3",
    "docId": "PCT-T101",
    "docType": "CHAIN_OF_TITLE",
    "status": "EXECUTED",
    "titleIds": [
      "T-101"
    ],
    "clauseNo": 3,
    "heading": "OWNERSHIP",
    "clauseType": "OWNERSHIP",
    "territories": [
      "WORLDWIDE"
    ],
    "excludedTerritories": [],
    "media": [
      "ALL"
    ],
    "expiry": null,
    "exceptions": [],
    "page": 1,
    "pdf": "fixtures/clm/pdf/PCT-T101.pdf",
    "text": "Larkmoor Pictures is the sole and exclusive owner of all right, title and interest in and to the Picture \"The Copper Lanterns\" (2014) throughout the universe, in all media now known or hereafter devised, in perpetuity.",
    "sha256": "a56291022ccbb1d1ed965013c94fa598e0d99a24b3e42ebc4ec0097b6e13956b"
  }
]
```

## 7. `db/larkmoor.sqlite`: the rights database (272 KB)

[Open the folder](fixtures/db/). A SQLite file is binary, so you can't read it in an editor. The output below comes from the `sqlite3` command line.

**Tables and views**

```text
approvals             idempotency_keys      revenue_ledger      
audit_log             license_agreements    rights_in           
avails_discrepancies  license_templates     slack_posts         
avails_holds          licensee_domains      territory_exceptions
clm_documents         licensees             territory_factors   
deal_lines            notices               titles              
deals                 out_licenses          v_avails            
decision_packets      rate_card_params      v_rights_documents  
delegation_policy     rate_card_tiers     
grants                restrictions
```

**`titles` (first 3 rows)**

```text
title_id  name                   year  tier  genre     director        runtime_min  poster_path        is_demo_case_title
--------  ---------------------  ----  ----  --------  --------------  -----------  -----------------  ------------------
T-101     The Copper Lanterns    2014  A     Drama     Margit Solberg  108          posters/T-101.png  1                 
T-102     Saltmarsh Run          2011  B     Thriller  Adrian Kell     105          posters/T-102.png  1                 
T-103     Night Ferry to Ostend  2009  B     Comedy    Lucia Ferrante  103          posters/T-103.png  1
```

**`v_avails` (first 3 rows)**

```text
title_id  name                   tier  chain     licensor           rights_in_expiry  last_reconciled_with_clm  exceptions                                                          restrictions  out_license_count
--------  ---------------------  ----  --------  -----------------  ----------------  ------------------------  ------------------------------------------------------------------  ------------  -----------------
T-101     The Copper Lanterns    A     OWN                          perpetual         2026-10-31                []                                                                  []            1                
T-102     Saltmarsh Run          B     ACQUIRED  Fenwick Films Ltd  2034-12-31        2026-10-31                [{"territory":"UK","media":["SVOD","AVOD"],"expiry":"2028-06-30"}]  []            0                
T-103     Night Ferry to Ostend  B     ACQUIRED  Ostrava Pictures   2033-12-31        2026-10-31                []                                                                  []            0
```

**`licensees` (first 3 rows)**

```text
licensee_id  name                     home_territory  mla_id        credit_limit  contact_on_file 
-----------  -----------------------  --------------  ------------  ------------  ----------------
LIC-NHP      Nordhavn Play AS         NORDICS         MLA-NHP-2024  500000.0      +47-5555-0161   
LIC-VFS      Velvetfen Streaming Ltd  UK              MLA-VFS-2023  900000.0      +44-20-5550-0188
LIC-BWS      Brightwick Stream GmbH   DE              MLA-BWS-2025  1500000.0     +49-30-5550-0123
```

## 8. `reference/`: rate card and policy PDFs

[Open the folder](fixtures/reference/). It holds `rate-card-2026.pdf`, `policy-WD-LIC-04.pdf` and a `templates/` folder with the license-schedule template. The agent reads these through `deals.get_rate_card` and `deals.get_template`.

## 9. `inbox/`: the same emails as real `.eml` files

[Open the folder](fixtures/inbox/). Same five cases as `case-0X/`, but as real MIME email with PDF attachments. Buyers write these, so the agent treats them as untrusted and they are never added to the index.
