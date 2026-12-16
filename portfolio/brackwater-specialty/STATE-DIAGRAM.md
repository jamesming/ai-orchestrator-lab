# LangGraph shared state

This diagram accompanies [step 3 of Learn LangGraph with Brackwater](LEARN-LANGGRAPH.md#step-3-state--your-first-node).

```mermaid
flowchart TD
    Node["Node reads the current state"] --> Update["Node returns only the fields it changed"]
    Update --> Merge{"How is each returned field defined?"}

    Merge -->|"Plain Annotation"| Replace["Replace the previous value"]
    Merge -->|"appendList reducer"| Append["Append incoming items to the existing list"]

    Replace --> Fields["caseId, submissionId, receivedAt, email, attachments<br/>spec, claims, lastVisit, slot<br/>draft, attempt, violations, lastWriter<br/>riskTier, tierReasons, decision, patch<br/>packetHash, token, status"]
    Append --> Lists["log and securityFlags<br/>Both start as empty lists"]

    Fields --> State["Updated shared state"]
    Lists --> State
    Unchanged["Fields omitted from the update<br/>keep their current values"] --> State
    State --> Next["Next node reads the updated state"]
```

## Which node fills which field

| Node | Fields it returns | Step |
|---|---|---|
| `ingest` | `email`, `attachments` | 3 |

`submissionId` and `receivedAt` are not returned by a node. The run arrives with them: `lib/resolve.ts` looks the sender up in the broker table, takes the time from the email's `Date` header and mints the ID from the message's place in the mailbox's arrival order. `case.json` is only used by a test to check the lookup.

| `extract` | `spec` | 4 |
| `enrich` | `claims`, `lastVisit` | 5 |
| `retrieve_references` | `references` | 5b |
| `place_tentative_slot` | `slot` | 6 |
| `draft_rating` | `draft`, `attempt`, `lastWriter` | 7 |
| `validate_rating` | `violations` | 7 |
| `route_authority` | `riskTier`, `tierReasons`, `reasonSources` | 8 |
| `human_gate` | `decision`, `patch`, `token` | 9 |
| `apply_human_edit` | `draft`, `lastWriter` | 9 |
| `sanitize` | `email`, `attachments` (cleaned), `securityFlags` | 10 |
| `build_decision_packet` | `packetHash` | 13 |
| `commit_policy`, `decline` | `status` | 8 and 13 |

Every node also appends to `log`.

## Two things to notice

1. **`sanitize` replaces `email` and `attachments`.** Later nodes only ever see the cleaned text. That works because these fields have no reducer.
2. **`securityFlags` only grows.** No later node can remove a flag by returning an empty list.
