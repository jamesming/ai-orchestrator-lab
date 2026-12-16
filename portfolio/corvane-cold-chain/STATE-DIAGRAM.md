# LangGraph shared state

This diagram accompanies Step 3 in [Learn LangGraph with Corvane Cold Chain](LEARN-LANGGRAPH.md#step-3-state--your-first-node).

```mermaid
flowchart TD
    Node["Node reads the current state"] --> Update["Node returns only the fields it changed"]
    Update --> Merge{"How is each returned field defined?"}

    Merge -->|"Plain Annotation"| Replace["Replace the previous value"]
    Merge -->|"appendList reducer"| Append["Append incoming items to the existing list"]

    Replace --> Fields["caseId, shipmentId, lot, sku,<br/>units, loggerId, customerName, serviceFee,<br/>priorHours, email, attachments, readings,<br/>directives, report, custody, budgetHours,<br/>unitValue, calibration, draft, attempt,<br/>analysis, violations, liabilityRoute, claimPlan,<br/>riskTier, tierReasons, holdId, packet,<br/>decision, status"]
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
| `caseId` | replaces | the run input |
| `shipmentId` | replaces | the run input (`lib/resolve.ts` looked it up in the shipment ledger from the email's subject; `ingest` checks it arrived) |
| `lot` | replaces | `ingest` |
| `sku` | replaces | `ingest` |
| `units` | replaces | `ingest` |
| `loggerId` | replaces | `ingest` |
| `customerName` | replaces | `ingest` |
| `serviceFee` | replaces | `ingest` |
| `priorHours` | replaces | `ingest` |
| `email` | replaces | `ingest` |
| `attachments` | replaces | `ingest` |
| `readings` | replaces | `ingest` |
| `directives` | replaces | `ingest` |
| `report` | replaces | `extract` |
| `custody` | replaces | `enrich` |
| `budgetHours` | replaces | `enrich` |
| `unitValue` | replaces | `enrich` |
| `calibration` | replaces | `enrich` |
| `references` | replaces | `retrieve_references` |
| `draft` | replaces | `draft_analysis` |
| `attempt` | replaces | `draft_analysis` |
| `analysis` | replaces | `validate_analysis` |
| `violations` | replaces | `validate_analysis` |
| `liabilityRoute` | replaces | `liability_route` |
| `claimPlan` | replaces | `prepare_claim` |
| `riskTier` | replaces | `route_disposition` |
| `tierReasons` | replaces | `route_disposition` |
| `reasonSources` | replaces | `route_disposition` (the clause behind each reason; explanation only) |
| `holdId` | replaces | `build_packet` |
| `packet` | replaces | `build_packet` |
| `decision` | replaces | human_gate (after the Qualified Person answers) |
| `securityFlags` | appends (reducer) | sanitize (only when it finds something) |
| `status` | replaces | `build_packet`, `commit_disposition`, `await_lab`, `reject_hold` |
| `log` | appends (reducer) | `ingest`, `sanitize`, `extract`, `enrich`, `retrieve_references`, `draft_analysis`, `validate_analysis`, `liability_route`, `prepare_claim`, `route_disposition`, `register_excursion_state`, `build_packet`, `commit_disposition`, `notify`, `finalize`, `await_lab`, `reject_hold`, `human_gate` |

Two things to notice:

- `analysis` is **recomputed** by `validate_analysis`. The model's `draft` is kept, but every later node (`liability_route`, `route_disposition`, `commit_disposition`) reads `analysis`, never `draft`.
- `securityFlags` is only ever added to, by `sanitize`. Nothing can remove a flag, and any flag quarantines the lot.

## How a node updates the state

1. **A node returns only what it changed.** `enrich` returns `custody`, `budgetHours`, `unitValue`, `calibration` and a `log` line. It does not return `readings`, so `readings` keeps its value.
2. **Plain fields are replaced.** When the drafter runs again, `attempt` goes from 1 to 2 and `draft` is replaced.
3. **Reducer fields are appended.** Every node adds one line to `log`, and none erases another's.
4. **A node that throws saves nothing.** The failed attempt's `log` line disappears. Only the retry's line is kept (step 14 of the lesson).

See it for real: [graph-steps.html](graph-steps.html) shows, for every step, the fields the node changed and the whole state after it.
