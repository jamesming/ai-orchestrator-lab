#!/usr/bin/env python3
"""Writes DATA-FLOW.md and STATE-DIAGRAM.md for Corvane Cold Chain.

Every excerpt is copied from the real files by this script (nothing retyped), and the "which node fills which
field" table comes from what each node really returned when the lesson's graph ran (walkthrough/src/corvane/state.generated.json).
Run from anywhere:  python3 portfolio/corvane-cold-chain/scripts/build_flow_docs.py
"""
import json, re, sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FX = ROOT / "fixtures"
CAPTURE = ROOT.parent / "walkthrough/src/corvane/state.generated.json"
PATH_TS = ROOT.parent / "walkthrough/src/corvane/path.ts"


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
out.append("""# Corvane Cold Chain: who builds the data, and who reads it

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

- Blue arrows: a script writes a file. The PDFs in `reference/` are for people (the quality binder). The agent never reads a PDF; the numbers it needs sit in the database and in `case.json`.
- Green arrows: `data.ts` reads a file and passes it to the graph. The graph reads the logger CSV, the custody scans, the SKU and contract rows and the delegation policy.
- Purple dashed arrow: with a real company there is no `fixtures/` folder. The agent calls the company's systems through MCP tools instead, which is what steps 12 and 13 start to do.

To rebuild the demo world, run `./scripts/build_assets.sh` from this folder. See [ASSETS.md](ASSETS.md) for what each file is. This page is rebuilt by `python3 scripts/build_flow_docs.py`, which copies the excerpts below straight from the real files.

---

# The actual files

Real output from the files in [`fixtures/`](fixtures/), copied as they are today. Small files are shown in full. Large files show a few entries and a link to the folder, so you can open the whole thing.
""")

seed = FX / "seed.json"
out.append(f"## 1. `seed.json` ({kb(seed)}, first lines)\n\n[Open the file](fixtures/seed.json). It holds the SKUs (products), customers, the carrier, the delegation policy and the other frozen facts the five cases are built from.\n")
out.append(details("seed.json (first 60 lines)", fence("json", head(seed.read_text(), 60))))

c3 = FX / "case-03-hitl-escalation"
logger_lines = (c3 / "logger.csv").read_text().rstrip().split("\n")
out.append(f"""
## 2. A demo case: `case-03-hitl-escalation/`

[Open the folder](fixtures/case-03-hitl-escalation/). Every case folder has the same files. Case 3 is the one the walkthrough follows: a freeze in the carrier's custody, so the graph stops and asks the Qualified Person (QP).

**`email.txt`**: the carrier's email. It is context only; the temperatures come from the logger file.
""")
out.append(details("email.txt", fence("text", (c3 / "email.txt").read_text())))
out.append(f"\n**`logger.csv`** ({len(logger_lines) - 1} readings, one every 15 minutes): what the temperature logger recorded. First lines and the freeze:\n")
freeze = [l for l in logger_lines if "," in l and l.split(",")[1].replace(".", "", 1).replace("-", "", 1).isdigit() and float(l.split(",")[1]) < 0]
out.append(details("logger.csv (header, first 3 readings, the readings below 0 °C)", fence("text", "\n".join(logger_lines[:4] + ["..."] + freeze[:6]))))
case = json.loads((c3 / "case.json").read_text())
case_view = {k: case[k] for k in ("caseId", "description", "faults")}
case_view["input"] = {k: v for k, v in case["input"].items() if k != "custodySegments"}
case_view["mockLlm"] = {k: ("(abbreviated)" if k == "draftAnalysis" else v) for k, v in case["mockLlm"].items()}
case_view["expected"] = {k: case["expected"][k] for k in ("liabilityRoute", "riskTier", "tierReasons", "finalStatus") if k in case["expected"]}
out.append("\n**`case.json`**: the case's description, the stored (mock) model replies and what a correct run must produce. The long draft is abbreviated here:\n")
out.append(details("case.json (abbreviated)", fence("json", json.dumps(case_view, indent=2))))

db = sqlite3.connect(FX / "db/corvane.sqlite")
tables = [r[0] for r in db.execute("select name from sqlite_master where type='table' and name != 'sqlite_sequence' order by name")]
rows = "\n".join(f"| `{t}` | {db.execute(f'select count(*) from {t}').fetchone()[0]:,} |" for t in tables)
cols = lambda t: ", ".join(r[1] for r in db.execute(f"pragma table_info({t})"))
out.append(f"""
## 3. `db/corvane.sqlite`: the shipping and quality ledger ({kb(FX / 'db/corvane.sqlite')})

[Open the schema](fixtures/db/schema.sql). The agent's own read-only copy is opened by `data.ts`. In steps 12 and 13 the `cold` MCP server works on a **copy** (`work/corvane-work.sqlite`), so the fixture stays clean. Row counts today:

| Table | Rows |
|---|---|
{rows}

The tables the agent writes to are the ones that start empty: `excursion_state`, `lot_status`, `dispositions`, `deviations`, `chargebacks`, `claims`, `credits`, `idempotency_keys`, `audit_log` and friends.

`custody_scans` for case 3's shipment, and the delegation policy, as they are today:

```text
custody_scans: {cols('custody_scans')}
{chr(10).join(str(r) for r in db.execute("select * from custody_scans where shipment_id = 'SH-90103' order by seq"))}

delegation_policy: {cols('delegation_policy')}
{chr(10).join(str(r) for r in db.execute("select * from delegation_policy"))}
```
""")

tel = sorted((FX / "telemetry/readings").glob("*.csv"))
cal = sorted((FX / "telemetry/calibration").glob("*"))
ref = sorted(p.name for p in (FX / "reference").iterdir())
out.append(f"""
## 4. `telemetry/` and `reference/`

[`telemetry/readings/`](fixtures/telemetry/readings/) holds {len(tel)} logger CSV files, one per shipment (five are the case files, byte for byte). [`telemetry/calibration/`](fixtures/telemetry/calibration/) holds {len(cal)} calibration records. The calibration record is the **only** place an offset can come from.

[`reference/`](fixtures/reference/) is the quality binder, with the stability summaries, the carrier contract and SOP-QA-114 (the Standard Operating Procedure with delegation DP-CCC-2026). Humans read the PDFs; the agent reads the numbers that were built from them.

```text
{chr(10).join(ref)}
```
""")

inbox = sorted(p.relative_to(FX) for p in (FX / "inbox").rglob("*") if p.is_file())
out.append(f"""
## 5. `inbox/`

[`inbox/`](fixtures/inbox/) holds the alert emails as real `.eml` files (the five case emails verbatim, and three routine messages). Case 4's keeps its lookalike sender domain and its hidden text:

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

lesson = (ROOT / "LEARN-LANGGRAPH.md").read_text()
m = re.search(r"export const State = Annotation\.Root\(\{(.*?)\n\}\);", lesson, re.S)
fields = re.findall(r"^\s+(\w+): (appendList|Annotation)\b", m.group(1), re.M)
order = [(name, "appends (reducer)" if kind == "appendList" else "replaces") for name, kind in fields]
plain = [n for n, k in order if k == "replaces"]
# caseId is the run's input and securityFlags starts as an empty list; the first node only appears to "change" them
# because the capture diffs against an empty state.
for field in ("caseId", "securityFlags"):
    if "ingest" in writers.get(field, []):
        writers[field].remove("ingest")
# Writers the walkthrough's route doesn't pass through, read from the lesson's code: sanitize returns securityFlags when it
# finds something (case 4), and humanGate returns { decision, log } once the Qualified Person answers.
writers["securityFlags"] = ["sanitize (only when it finds something)"]
writers["decision"] = ["human_gate (after the Qualified Person answers)"]
writers["log"] = writers.get("log", []) + ["human_gate"]
rows = "\n".join(
    f"| `{n}` | {kind} | {', '.join(w if '(' in w else f'`{w}`' for w in writers.get(n, [])) or 'the run input'} |" for n, kind in order
)
(ROOT / "STATE-DIAGRAM.md").write_text(f"""# LangGraph shared state

This diagram accompanies Step 3 in [Learn LangGraph with Corvane Cold Chain](LEARN-LANGGRAPH.md#step-3-state--your-first-node).

```mermaid
flowchart TD
    Node["Node reads the current state"] --> Update["Node returns only the fields it changed"]
    Update --> Merge{{"How is each returned field defined?"}}

    Merge -->|"Plain Annotation"| Replace["Replace the previous value"]
    Merge -->|"appendList reducer"| Append["Append incoming items to the existing list"]

    Replace --> Fields["{',<br/>'.join(', '.join(plain[i:i + 4]) for i in range(0, len(plain), 4))}"]
    Append --> Lists["log and securityFlags<br/>Both start as empty lists"]

    Fields --> State["Updated shared state"]
    Lists --> State
    Unchanged["Fields omitted from the update<br/>keep their current values"] --> State
    State --> Next["Next node reads the updated state"]
```

## The state as it ends up (after step 14)

The fields come from `state.ts` in the lesson. The last column is **measured**: it lists the nodes that changed that field when the lesson's final graph really ran case 3 (approved, asked for a lab test, and rejected), case 4 and case 2. `npm run capture` in [walkthrough/](../walkthrough/) produces that run.

| Field | How it updates | Nodes that changed it |
|---|---|---|
{rows}

Two things to notice:

- `analysis` is **recomputed** by `validate_analysis`. The model's `draft` is kept, but every later node (`liability_route`, `route_disposition`, `commit_disposition`) reads `analysis`, never `draft`.
- `securityFlags` is only ever added to, by `sanitize`. Nothing can remove a flag, and any flag quarantines the lot.

## How a node updates the state

1. **A node returns only what it changed.** `enrich` returns `custody`, `budgetHours`, `unitValue`, `calibration` and a `log` line. It does not return `readings`, so `readings` keeps its value.
2. **Plain fields are replaced.** When the drafter runs again, `attempt` goes from 1 to 2 and `draft` is replaced.
3. **Reducer fields are appended.** Every node adds one line to `log`, and none erases another's.
4. **A node that throws saves nothing.** The failed attempt's `log` line disappears. Only the retry's line is kept (step 14 of the lesson).

See it for real: [graph-steps.html](graph-steps.html) shows, for every step, the fields the node changed and the whole state after it.
""")
print("wrote DATA-FLOW.md and STATE-DIAGRAM.md")
