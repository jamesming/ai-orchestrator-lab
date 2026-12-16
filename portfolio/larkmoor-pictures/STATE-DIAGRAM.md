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
2. **`run.ts` starts the graph with a case ID and a licensee ID it looked up.** The tutorial's `lark` script runs `src/larkmoor/run.ts`. The runner takes the first command-line argument or defaults to `case-01-clean-auto`. It calls `buildGraph().invoke(startInput(caseId))`. `startInput` in `lib/resolve.ts` reads the request number from the email's subject (`NHP-2611`), looks the buyer's code up in the deal desk's `licensees` table, and returns `{ caseId, licenseeId: "LIC-NHP" }`. No row means no run. The ID is never read from `case.json`.
3. **`graph.ts` wires one node.** `new StateGraph(State)` uses the schema from `state.ts`. The two edges form `START → ingest → END`. Calling `.compile()` makes the graph runnable. Step 3 calls `buildGraph()` without a checkpointer.
4. **`ingest.ts` loads the selected case.** It passes `state.caseId` to `loadCase()` from Step 2's `lib/data.ts`. The helper parses `case.json`, reads each file named in `input.attachments` as UTF-8 text, and reads `email.txt`. It checks that `state.licenseeId` arrived with the run. The node returns three fields: `email`, `attachments`, and a one-line `log`. Each attachment becomes an object with `name` and `text`.
5. **LangGraph applies the update.** It keeps the input `caseId` and `licenseeId`, sets the two fields loaded from the fixture, and appends the ingest message to `log`. The `securityFlags` list starts empty. Fields such as `request`, `rights`, and `status` get their values in later steps.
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
| [`case.json`](fixtures/case-01-clean-auto/case.json) | `input.attachments` names the file to read. `input.licenseeId` (`LIC-NHP`) is **not** used to run the graph; a test compares it with the ID the lookup found. The mock replies and expected results are for later steps. |
| [`email.txt`](fixtures/case-01-clean-auto/email.txt) | The buyer's message becomes the `email` string in state. Its subject line is what the lookup reads (the lookup reads the same message from [`inbox/`](fixtures/inbox/case-01-clean-auto/message.eml)). |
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
  licenseeId: Annotation<string>,                            // looked up before the run starts (step 3, lib/resolve.ts)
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

### `src/larkmoor/lib/resolve.ts`

```ts
// Who is this? The one place a Larkmoor run gets its licensee ID. The ID is never handed in: it is looked up.
// 1. The buyer's subject line quotes their own request number, e.g. "NHP-2611". Its three letters are the buyer's code.
// 2. That code is looked up in the deal desk's licensee table (LIC-NHP). No row, no run.
// 3. The sender's domain is compared with that licensee's verified domains and the answer is reported, not enforced here:
//    a lookalike domain is the graph's own screening step's job to flag (SENDER_DOMAIN_MISMATCH), so the run still starts.
import { readFileSync } from "node:fs";
import { db } from "./data.js";

export type Resolved =
  | { ok: true; licenseeId: string; name: string; reference: string; code: string; senderDomain: string; domainVerified: boolean }
  | { ok: false; reason: "NO_REQUEST_REFERENCE" | "UNKNOWN_LICENSEE"; detail: string };

/** The raw email (headers included) to the licensee it is from, or why we cannot say. */
export function resolveLicensee(raw: string): Resolved {
  const header = (name: string) => raw.match(new RegExp(`^${name}: (.+)$`, "im"))?.[1] ?? "";
  const subject = header("Subject");
  const reference = subject.match(/\b([A-Z]{3})-\d{3,5}\b/);
  if (!reference) return { ok: false, reason: "NO_REQUEST_REFERENCE", detail: subject };
  const code = reference[1];
  const row = db.prepare("SELECT licensee_id, name FROM licensees WHERE licensee_id = ?").get(`LIC-${code}`) as { licensee_id: string; name: string } | undefined;
  if (!row) return { ok: false, reason: "UNKNOWN_LICENSEE", detail: `${reference[0]}: no licensee LIC-${code}` };
  const senderDomain = header("From").match(/@([\w.-]+)/)?.[1] ?? "";
  const verified = db.prepare("SELECT 1 FROM licensee_domains WHERE licensee_id = ? AND domain = ?").get(row.licensee_id, senderDomain);
  return { ok: true, licenseeId: row.licensee_id, name: row.name, reference: reference[0], code, senderDomain, domainVerified: !!verified };
}

/** The message the demo's mailbox holds for a case. */
export const inboxMessage = (caseId: string) => readFileSync(`portfolio/larkmoor-pictures/fixtures/inbox/${caseId}/message.eml`, "utf8");

/** What every run is started with: the case's name and the licensee found for it. Throws if none can be found. */
export function startInput(caseId: string) {
  const r = resolveLicensee(inboxMessage(caseId));
  if (!r.ok) throw new Error(`${caseId}: no run without a known licensee (${r.reason}: ${r.detail})`);
  return { caseId, licenseeId: r.licenseeId };
}
```

### `src/larkmoor/nodes/ingest.ts`

```ts
// Step 3: the first node. Loads the buyer's email and attachments into the state.
// The licensee ID is not read here. The run was started with it (lib/resolve.ts looked it up from the email), and this node
// only checks it is a licensee we know.
import { loadCase, seed } from "../lib/data.js";
import type { S } from "../state.js";

export function ingest(state: S) {
  if (!state.licenseeId) throw new Error("ingest: the run was started without a licensee ID. Start it with startInput(caseId).");
  const { email, attachments } = loadCase(state.caseId);
  return {
    email,
    attachments,
    log: [`ingest: ${seed.licensees[state.licenseeId].name}, ${attachments.length} attachment(s)`],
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
import { startInput } from "./lib/resolve.js";

const caseId = process.argv[2] ?? "case-01-clean-auto";
const final = await buildGraph().invoke(startInput(caseId));
for (const line of final.log) console.log("  " + line);
console.log(`\nfinal status: ${final.status ?? "(none yet)"}`);
```

### `package.json`

Add this entry under `scripts` in the tutorial:

```json
"lark": "tsx src/larkmoor/run.ts"
```
