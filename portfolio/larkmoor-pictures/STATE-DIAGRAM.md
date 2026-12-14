# LangGraph shared state

This diagram accompanies Step 3 in [Learn LangGraph with Larkmoor](LEARN-LANGGRAPH.md#step-3-state--your-first-node).

```mermaid
flowchart TD
    Node["Node reads the current state"] --> Update["Node returns only the fields it changed"]
    Update --> Merge{"How is each returned field defined?"}

    Merge -->|"Plain Annotation"| Replace["Replace the previous value"]
    Merge -->|"appendList reducer"| Append["Append incoming items to the existing list"]

    Replace --> Fields["caseId, licenseeId, email, attachments<br/>request, titleIds, evidence, rights<br/>draft, attempt, violations, riskTier<br/>tierReasons, decision, status"]
    Append --> Lists["log and securityFlags<br/>Both start as empty lists"]

    Fields --> State["Updated shared state"]
    Lists --> State
    Unchanged["Fields omitted from the update<br/>keep their current values"] --> State
    State --> Next["Next node reads the updated state"]
```

## How the Step 3 program runs

1. **`state.ts` defines the shared state.** `Annotation.Root(...)` gives LangGraph the field names and their update rules. `LicenseRequest`, `TitleRights`, and the imported `Chunk` type describe the data that later steps will put into the state. `S` gives node functions the TypeScript type of the state. The `import type` for `Chunk` disappears at runtime.
2. **`run.ts` starts the graph with a case ID.** The tutorial's `lark` script runs `src/larkmoor/run.ts`. The runner takes the first command-line argument or defaults to `case-01-clean-auto`. It calls `buildGraph().invoke({ caseId })`.
3. **`graph.ts` wires one node.** `new StateGraph(State)` uses the schema from `state.ts`. The two edges form `START → ingest → END`. Calling `.compile()` makes the graph runnable. Step 3 calls `buildGraph()` without a checkpointer.
4. **`ingest.ts` loads the selected case.** It passes `state.caseId` to `loadCase()` from Step 2's `lib/data.ts`. The helper parses `case.json`, reads each file named in `input.attachments` as UTF-8 text, and reads `email.txt`. The node returns four fields: `licenseeId`, `email`, `attachments`, and a one-line `log`. Each attachment becomes an object with `name` and `text`.
5. **LangGraph applies the update.** It keeps the input `caseId`, sets the three fields loaded from the fixture, and appends the ingest message to `log`. The `securityFlags` list starts empty. Fields such as `request`, `rights`, and `status` get their values in later steps.
6. **`run.ts` prints the result.** The graph reaches `END` immediately after ingestion. The runner prints the log and uses `(none yet)` as the fallback for the unset `status`.

For `case-01-clean-auto`, the tutorial shows this output:

```text
  ingest: Nordhavn Play AS, 1 attachment(s)

final status: (none yet)
```

The TypeScript examples for this sequence are in [Step 3](LEARN-LANGGRAPH.md#step-3-state--your-first-node). The shared loader is in [Step 2](LEARN-LANGGRAPH.md#step-2-the-plumbing-read-the-demo-files-no-langgraph-yet).

## Input assets for the first run

The command runs from the repository root. The case ID selects a folder under [`fixtures/`](fixtures/). For the default case, all three files are in [`fixtures/case-01-clean-auto/`](fixtures/case-01-clean-auto/).

| Input asset | What Step 3 uses |
| --- | --- |
| [`case.json`](fixtures/case-01-clean-auto/case.json) | `input.licenseeId` is `LIC-NHP`. `input.licensee` supplies `Nordhavn Play AS` for the log. `input.attachments` names the file to read. The mock replies and expected results are for later steps. |
| [`email.txt`](fixtures/case-01-clean-auto/email.txt) | The buyer's message becomes the `email` string in state. |
| [`license-request.pdf.txt`](fixtures/case-01-clean-auto/license-request.pdf.txt) | The term sheet is already plain text in the fixture. The loader stores its filename and contents in `attachments`. |

## Shared assets loaded by `data.ts`

The runtime import of `loadCase` also runs the top-level code in `data.ts`. Step 3 needs these assets to be available during startup. Later nodes use their contents.

| Shared asset | What `data.ts` does on import |
| --- | --- |
| [`fixtures/seed.json`](fixtures/seed.json) | Parses the demo catalog, licensees, rate card, and delegation policy. |
| [`fixtures/db/larkmoor.sqlite`](fixtures/db/larkmoor.sqlite) | Opens the demo rights database in read-only mode. |
| [`fixtures/index/chunks_full.jsonl`](fixtures/index/chunks_full.jsonl) | Parses the contract index one line at a time. The [source contract PDFs](fixtures/clm/pdf/) are inputs to the offline index build. |

See [DATA-FLOW.md](DATA-FLOW.md) for how the Python scripts produce the shared assets, and [ASSETS.md](ASSETS.md) for the full demo asset inventory.

## Step 3 sample code

These are the Step 3 examples from the tutorial. The ingest node uses `loadCase()` from [Step 2](LEARN-LANGGRAPH.md#step-2-the-plumbing-read-the-demo-files-no-langgraph-yet).

### `src/larkmoor/state.ts`

```ts
// Step 3: the STATE. Think of it as the deal folder that travels from node to node.
// Each node reads what it needs and returns only the fields it changes.
import { Annotation } from "@langchain/langgraph";
import type { Chunk } from "./lib/data.js";

// What extract pulls out of the buyer's email + term sheet (step 4).
export type LicenseRequest = {
  territory: string; media: string; windowStart: string; windowEnd: string; exclusive: boolean;
  titleNames: string[]; proposedDiscountPct: number; nonstandardTerms: string[];
  claimsRightsAmendment: boolean; requestedAction: string;
};

// One requested title after rights_route (step 6) decides what Larkmoor can offer.
export type TitleRights = {
  titleId: string; title: string; tier: string;
  route: "clear" | "carve_out" | "conflict";
  reason?: string; windowEnd: string; staleAvails: boolean;
};

// Appends instead of replacing: every node can add to these lists.
const appendList = <T>() => Annotation<T[]>({ reducer: (old, add) => old.concat(add), default: () => [] });

export const State = Annotation.Root({
  caseId: Annotation<string>,
  licenseeId: Annotation<string>,
  email: Annotation<string>,
  attachments: Annotation<{ name: string; text: string }[]>,
  request: Annotation<LicenseRequest>,                       // step 4
  titleIds: Annotation<string[]>,                            // step 5
  evidence: Annotation<Record<string, Chunk[]>>,             // step 5: retrieved chunks per title
  rights: Annotation<TitleRights[]>,                         // step 6
  draft: Annotation<any>,                                    // step 7: the LLM's proposed deal
  attempt: Annotation<number>,                               // step 7
  violations: Annotation<string[]>,                          // step 7
  riskTier: Annotation<"auto" | "human">,                    // step 8
  tierReasons: Annotation<string[]>,                         // step 8
  decision: Annotation<string>,                              // step 9
  securityFlags: appendList<string>(),                       // step 10
  status: Annotation<string>,
  log: appendList<string>(),                                 // every node: one line about what it did
});
export type S = typeof State.State;
```

### `src/larkmoor/nodes/ingest.ts`

```ts
// Step 3: the first node. Loads the buyer's email and attachments into the state.
import { loadCase } from "../lib/data.js";
import type { S } from "../state.js";

export function ingest(state: S) {
  const { caseJson, email, attachments } = loadCase(state.caseId);
  return {
    licenseeId: caseJson.input.licenseeId,
    email,
    attachments,
    log: [`ingest: ${caseJson.input.licensee}, ${attachments.length} attachment(s)`],
  };
}
```

### `src/larkmoor/graph.ts`

```ts
// The Larkmoor licensing graph. Each step of LEARN-LANGGRAPH.md adds a node or an edge here.
import { END, START, StateGraph, type BaseCheckpointSaver } from "@langchain/langgraph";
import { State } from "./state.js";
import { ingest } from "./nodes/ingest.js";

export function buildGraph(checkpointer?: BaseCheckpointSaver) {
  return new StateGraph(State)
    .addNode("ingest", ingest)
    .addEdge(START, "ingest")
    .addEdge("ingest", END)
    .compile({ checkpointer });
}
```

### `src/larkmoor/run.ts`

```ts
// Simple runner for steps 3-8:  npm run lark -- case-01-clean-auto
import { buildGraph } from "./graph.js";

const caseId = process.argv[2] ?? "case-01-clean-auto";
const final = await buildGraph().invoke({ caseId });
for (const line of final.log) console.log("  " + line);
console.log(`\nfinal status: ${final.status ?? "(none yet)"}`);
```

### `package.json`

Add this entry under `scripts` in the tutorial:

```json
"lark": "tsx src/larkmoor/run.ts"
```
