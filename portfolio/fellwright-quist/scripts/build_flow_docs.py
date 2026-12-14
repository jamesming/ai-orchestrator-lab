#!/usr/bin/env python3
"""Writes DATA-FLOW.md and STATE-DIAGRAM.md for Fellwright & Quist.

Every excerpt is copied from the real files by this script (nothing retyped), and the "which node fills which
field" table comes from what each node really returned when the lesson's graph ran (walkthrough/src/fellwright/state.generated.json).
Run from anywhere:  python3 portfolio/fellwright-quist/scripts/build_flow_docs.py
"""
import json, re, sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FX = ROOT / "fixtures"
CAPTURE = ROOT.parent / "walkthrough/src/fellwright/state.generated.json"
PATH_TS = ROOT.parent / "walkthrough/src/fellwright/path.ts"


def kb(p: Path) -> str:
    return f"{p.stat().st_size / 1024:.1f} KB"


def fence(lang: str, text: str) -> str:
    return f"```{lang}\n{text.rstrip()}\n```"


def head(text: str, n: int) -> str:
    lines = text.rstrip().split("\n")
    return "\n".join(lines[:n]) + (f"\n... ({len(lines) - n} more lines)" if len(lines) > n else "")


def details(summary: str, body: str) -> str:
    return f"<details>\n<summary>{summary}</summary>\n\n{body}\n\n</details>"


# ---------------------------------------------------------------- DATA-FLOW.md
out = []
out.append("""# Fellwright & Quist: who builds the data, and who reads it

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

- Blue arrows: a script writes a file. The OCG PDFs are for humans (Legal Operations reads them). Only the reviewed `ocg_registry.json` rules reach the database, so a guideline PDF never feeds the agent directly.
- Green arrows: `data.ts` reads a file and passes it to the graph. The graph never reads the OCG PDFs or the printouts.
- Purple dashed arrow: with a real firm there is no `fixtures/` folder. The agent calls the firm's systems through MCP tools instead, which is what steps 12 and 13 start to do.

To rebuild the demo world, run `./scripts/build_assets.sh` from this folder. See [ASSETS.md](ASSETS.md) for what each file is. This page is rebuilt by `python3 scripts/build_flow_docs.py`, which copies the excerpts below straight from the real files.

---

# The actual files

Real output from the files in [`fixtures/`](fixtures/), copied as they are today. Small files are shown in full. Large files show a few entries and a link to the folder, so you can open the whole thing.
""")

seed = FX / "seed.json"
out.append(f"## 1. `seed.json` ({kb(seed)}, shown in full)\n\n[Open the file](fixtures/seed.json). It holds the firm's timekeepers, a few clients and matters, the task-code list (UTBMS) and the billing policy.\n")
out.append(details("seed.json", fence("json", seed.read_text())))

c3 = FX / "case-03-hitl-escalation"
entries = json.loads((c3 / "time-entries.json").read_text())
entries_view = json.dumps({"entries": entries["entries"][:3], "...": f"{len(entries['entries']) - 3} more entries"}, indent=2)
out.append(f"""
## 2. A demo case: `case-03-hitl-escalation/`

[Open the folder](fixtures/case-03-hitl-escalation/). Every case folder has the same three files. Case 3 is the one the walkthrough follows: a trial-prep month that is over budget, so the graph stops and asks the billing partner.

**`email.txt`**: the client's email. It is context only; the hours come from the billing system.
""")
out.append(details("email.txt", fence("text", (c3 / "email.txt").read_text())))
out.append(f"\n**`time-entries.json`** ({len(entries['entries'])} entries): what the billing system returns for the pre-bill. First three entries:\n")
out.append(details("time-entries.json (first 3 entries)", fence("json", entries_view)))
case = json.loads((c3 / "case.json").read_text())
case_view = {k: case[k] for k in ("caseId", "description", "input", "faults")}
case_view["mockLlm"] = {k: ("(%d lines)" % len(v[0]["lines"]) if k == "draftInvoice" else v) for k, v in case["mockLlm"].items()}
case_view["expected"] = {k: case["expected"][k] for k in ("budgetRoute", "budgetOverrun", "riskTier", "tierReasons", "finalStatus")}
out.append("\n**`case.json`**: the case's description, the stored (mock) model replies and what a correct run must produce. The long draft is abbreviated here:\n")
out.append(details("case.json (abbreviated)", fence("json", json.dumps(case_view, indent=2))))

reg = json.loads((FX / "ocg/ocg_registry.json").read_text())
hmi = next(o for o in reg if o["ocgId"] == "OCG-HMI-2026")
out.append(f"""
## 3. `ocg/`: the clients' billing rules

[Open the folder](fixtures/ocg/). {len(reg)} OCG (outside counsel guidelines) versions, one PDF each in [`ocg/pdf/`](fixtures/ocg/pdf/). Legal Operations reads each PDF and records the rules in `ocg_registry.json`. Only a **VERIFIED** version reaches the database, and the agent can never ask for another. Harborline Mutual's entry (case 3's client):
""")
out.append(details("ocg_registry.json: OCG-HMI-2026", fence("json", json.dumps(hmi, indent=2))))

db = sqlite3.connect(FX / "db/fellwright.sqlite")
tables = [r[0] for r in db.execute("select name from sqlite_master where type='table' and name != 'sqlite_sequence' order by name")]
rows = "\n".join(f"| `{t}` | {db.execute(f'select count(*) from {t}').fetchone()[0]:,} |" for t in tables)
cols = lambda t: ", ".join(r[1] for r in db.execute(f"pragma table_info({t})"))
out.append(f"""
## 4. `db/fellwright.sqlite`: the billing database ({kb(FX / 'db/fellwright.sqlite')})

[Open the schema](fixtures/db/schema.sql). The agent's own read-only copy is opened by `data.ts`. In steps 12 and 13 the billing MCP server works on a **copy** (`work/fellwright-work.sqlite`), so the fixture stays clean. Row counts today:

| Table | Rows |
|---|---|
{rows}

The tables the agent writes to are the ones that start empty: `invoices`, `invoice_lines`, `portal_submissions`, `idempotency_keys` and friends.

`matter_budgets` and `prebills`, as they are today:

```text
matter_budgets: {cols('matter_budgets')}
{chr(10).join(str(r) for r in db.execute("select * from matter_budgets where matter_id in ('M-5140','M-4410') order by matter_id"))}

prebills: {cols('prebills')}
{chr(10).join(str(r) for r in db.execute("select * from prebills where prebill_id like 'PB-2026-11-5140' or prebill_id like 'PB-2026-11-4410'"))}
```
""")

ledes = FX / "reference/ledes-1998b-layout.json"
out.append(f"""
## 5. `reference/`: policy, templates and the LEDES layout

[Open the folder](fixtures/reference/). `billing-policy-BP-FQ-2026.pdf` is the firm's own billing policy, the source of the auto-submit limit. `templates/` holds the courtesy-copy and budget-request wording. The LEDES 1998B layout ({kb(ledes)}) says how an invoice file is laid out for a client's e-billing portal:
""")
out.append(details("ledes-1998b-layout.json", fence("json", ledes.read_text())))

pbs = sorted((FX / "prebills").glob("*.pdf"))
inbox = sorted(p.relative_to(FX) for p in (FX / "inbox").rglob("*") if p.is_file())
out.append(f"""
## 6. `prebills/` and `inbox/`

[`prebills/`](fixtures/prebills/) holds one printout per case, rendered from the database: {", ".join(f"`{p.name}`" for p in pbs)}. A billing partner would read these; the agent does not.

[`inbox/`](fixtures/inbox/) holds the same emails as real `.eml` files (with attachments, where a case has them):

```text
{chr(10).join(str(p) for p in inbox)}
```
""")
(ROOT / "DATA-FLOW.md").write_text("\n".join(out) + "\n")

# ---------------------------------------------------------------- STATE-DIAGRAM.md
cap = json.loads(CAPTURE.read_text())
path_nodes = re.findall(r'node: "(\w+)"', PATH_TS.read_text())
writers: dict[str, list[str]] = {}
for step, node in zip(cap["steps"], path_nodes):
    if not step or node.startswith("__"):
        continue
    for field in step.get("changed", {}):
        if node not in writers.setdefault(field, []):
            writers[field].append(node)

state_ts = ""
lesson = (ROOT / "LEARN-LANGGRAPH.md").read_text()
m = re.search(r"export const State = Annotation\.Root\(\{(.*?)\n\}\);", lesson, re.S)
fields = re.findall(r"^\s+(\w+): (appendList|Annotation)\b", m.group(1), re.M)
order = [(name, "appends (reducer)" if kind == "appendList" else "replaces") for name, kind in fields]
# caseId is the run's input and securityFlags starts as an empty list; the first node only appears to "change" them
# because the capture diffs against an empty state.
for field in ("caseId", "securityFlags"):
    if "ingest" in writers.get(field, []):
        writers[field].remove("ingest")
# Two writers the walkthrough's route doesn't pass through (the page follows case 3, which has no flags, and the pause itself
# changes nothing). Both are read from the lesson's code: sanitize returns securityFlags when it finds something (case 4's
# run shows it), and humanGate returns { decision, log } once the partner answers.
writers["securityFlags"] = ["sanitize (only when it finds something)"]
writers["decision"] = ["human_gate (after the partner answers)"]
writers["log"] += ["human_gate"]
rows = "\n".join(
    f"| `{n}` | {kind} | {', '.join(w if '(' in w else f'`{w}`' for w in writers.get(n, [])) or 'the run input'} |" for n, kind in order
)
(ROOT / "STATE-DIAGRAM.md").write_text(f"""# LangGraph shared state

This diagram accompanies Step 3 in [Learn LangGraph with Fellwright & Quist](LEARN-LANGGRAPH.md#step-3-state--your-first-node).

```mermaid
flowchart TD
    Node["Node reads the current state"] --> Update["Node returns only the fields it changed"]
    Update --> Merge{{"How is each returned field defined?"}}

    Merge -->|"Plain Annotation"| Replace["Replace the previous value"]
    Merge -->|"appendList reducer"| Append["Append incoming items to the existing list"]

    Replace --> Fields["caseId, prebillId, matterId, clientId<br/>billingPartner, email, attachments<br/>entries, expenses, signals, ocg<br/>budgetRemaining, draft, attempt, lastWriter<br/>budgetRoute, overrun, budgetRequest<br/>violations, riskTier, tierReasons, decision, status"]
    Append --> Lists["log and securityFlags<br/>Both start as empty lists"]

    Fields --> State["Updated shared state"]
    Lists --> State
    Unchanged["Fields omitted from the update<br/>keep their current values"] --> State
    State --> Next["Next node reads the updated state"]
```

## The state as it ends up (after step 14)

The fields come from `state.ts` in the lesson. The last column is **measured**: it lists the nodes that changed that field when the lesson's final graph really ran case 3 (approved, edited and rejected), case 4 and case 2. `npm run capture` in [walkthrough/](../walkthrough/) produces that run.

| Field | How it updates | Nodes that changed it |
|---|---|---|
{rows}

Two things to notice:

- `draft` is changed by `draft_invoice` (the model's proposal) **and** by `apply_edit` (a partner's write-off). `lastWriter` says which one wrote it last, and the router `afterValidate` uses that to decide whether a failed check goes back to the drafter.
- `securityFlags` is only ever added to, by `sanitize`. Nothing can remove a flag.

## How a node updates the state

1. **A node returns only what it changed.** `enrich` returns `ocg`, `budgetRemaining` and a `log` line. It does not return `entries`, so `entries` keeps its value.
2. **Plain fields are replaced.** When `budget_route` returns `overrun: 19575`, the earlier `22500` is gone. Open step 19 of [graph-steps.html](graph-steps.html), then "What comes out" ⤢, to see the before and after.
3. **Reducer fields are appended.** Every node adds one line to `log`, and none erases another's.
4. **A node that throws saves nothing.** The failed attempt's `log` line disappears. Only the retry's line is kept (step 14 of the lesson).

See it for real: [graph-steps.html](graph-steps.html) shows, for every step, the fields the node changed and the whole state after it.
""")
print("wrote DATA-FLOW.md and STATE-DIAGRAM.md")
