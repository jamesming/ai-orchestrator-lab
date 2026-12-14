# LangGraph shared state

This diagram accompanies [step 3 of Learn LangGraph with Wrenfield](LEARN-LANGGRAPH.md#step-3-state--your-first-node).

```mermaid
flowchart TD
    Node["Node reads the current state"] --> Update["Node returns only the fields it changed"]
    Update --> Merge{"How is each returned field defined?"}

    Merge -->|"Plain Annotation"| Replace["Replace the previous value"]
    Merge -->|"appendList reducer"| Append["Append incoming items to the existing list"]
    Merge -->|"uniqueChunks reducer"| Unique["Append only chunks not already there"]

    Replace --> Fields["caseId, reviewId, session, patient, inbound, findings<br/>draft, schemaRejected, attempt, violations, lastWriter<br/>riskTier, tierReasons, decision, approvals<br/>turns, toolCalls, pending, status"]
    Append --> Lists["log, securityFlags and limits<br/>All start as empty lists"]
    Unique --> Evidence["evidence"]

    Fields --> State["Updated shared state"]
    Lists --> State
    Evidence --> State
    Unchanged["Fields omitted from the update<br/>keep their current values"] --> State
    State --> Next["Next node reads the updated state"]
```

## Which node fills which field

| Node | Fields it returns |
|---|---|
| `load_context` | `reviewId`, `session`, `patient`, `inbound` |
| `sanitize` | `inbound` (cleaned), `securityFlags` |
| `rules_scan` | `findings` |
| `retrieve_evidence` | `evidence` |
| `investigate` | `turns`, `pending`, `limits` |
| `run_tool` | `toolCalls`, `evidence`, `pending`, `limits` |
| `check_evidence` | `findings` |
| `record_abstentions` | only `log` |
| `draft_review` | `draft`, `attempt`, `schemaRejected`, `lastWriter` |
| `validate_review` | `violations` |
| `route_authority` | `riskTier`, `tierReasons` |
| `register_review` | only `log` |
| `prepare_packet` | `status` |
| `human_gate` | `decision`, `approvals` |
| `apply_edit` | `draft`, `lastWriter`, `approvals` (emptied) |
| `reject_review` | `status` |
| `commit_review` | `status` |

Every node also adds to `log`. This is the final graph, after the last lesson step that changes each node.

## Two things to notice

1. **`approvals` has no reducer.** That is why `apply_edit` can empty it: returning `[]` replaces the list.
2. **`securityFlags` only grows.** No later node can remove a flag by returning an empty list.
