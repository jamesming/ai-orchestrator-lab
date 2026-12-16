# LangGraph shared state

This diagram accompanies Step 3 in [Learn LangGraph with Fellwright & Quist](LEARN-LANGGRAPH.md#step-3-state--your-first-node).

```mermaid
flowchart TD
    Node["Node reads the current state"] --> Update["Node returns only the fields it changed"]
    Update --> Merge{"How is each returned field defined?"}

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
| `caseId` | replaces | the run input |
| `prebillId` | replaces | the run input (`lib/resolve.ts` took it from the billing system's row; `ingest` checks it arrived) |
| `matterId` | replaces | `ingest` |
| `clientId` | replaces | `ingest` |
| `billingPartner` | replaces | `ingest` |
| `email` | replaces | `ingest` |
| `attachments` | replaces | `ingest` |
| `entries` | replaces | `ingest` |
| `expenses` | replaces | `ingest` |
| `signals` | replaces | `extract` |
| `ocg` | replaces | `enrich` |
| `budgetRemaining` | replaces | `enrich` |
| `guidelines` | replaces | `retrieve_guidelines` |
| `violationSources` | replaces | `validate_invoice` |
| `draft` | replaces | `draft_invoice`, `apply_edit` |
| `attempt` | replaces | `draft_invoice` |
| `lastWriter` | replaces | `draft_invoice`, `apply_edit` |
| `budgetRoute` | replaces | `budget_route` |
| `overrun` | replaces | `budget_route` |
| `budgetRequest` | replaces | `draft_budget_request` |
| `violations` | replaces | `validate_invoice` |
| `riskTier` | replaces | `route_submission` |
| `tierReasons` | replaces | `route_submission` |
| `decision` | replaces | human_gate (after the partner answers) |
| `securityFlags` | appends (reducer) | sanitize (only when it finds something) |
| `status` | replaces | `commit_invoice`, `send_budget_request`, `reject_invoice` |
| `log` | appends (reducer) | `ingest`, `sanitize`, `extract`, `enrich`, `retrieve_guidelines`, `draft_invoice`, `validate_invoice`, `budget_route`, `draft_budget_request`, `route_submission`, `register_invoice`, `commit_invoice`, `send_budget_request`, `apply_edit`, `reject_invoice`, `human_gate` |

Two things to notice:

- `draft` is changed by `draft_invoice` (the model's proposal) **and** by `apply_edit` (a partner's write-off). `lastWriter` says which one wrote it last, and the router `afterValidate` uses that to decide whether a failed check goes back to the drafter.
- `securityFlags` is only ever added to, by `sanitize`. Nothing can remove a flag.

## How a node updates the state

1. **A node returns only what it changed.** `enrich` returns `ocg`, `budgetRemaining` and a `log` line. It does not return `entries`, so `entries` keeps its value.
2. **Plain fields are replaced.** When `budget_route` returns `overrun: 19575`, the earlier `22500` is gone. Open step 19 of [graph-steps.html](graph-steps.html), then "What comes out" ⤢, to see the before and after.
3. **Reducer fields are appended.** Every node adds one line to `log`, and none erases another's.
4. **A node that throws saves nothing.** The failed attempt's `log` line disappears. Only the retry's line is kept (step 14 of the lesson).

See it for real: [graph-steps.html](graph-steps.html) shows, for every step, the fields the node changed and the whole state after it.
