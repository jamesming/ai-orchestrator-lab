# Learn LangGraph with Larkmoor: baby steps

You'll build the Larkmoor licensing agent one small piece at a time. Every step adds one file or one edge, you run it, and you compare what you see with the **Expect** block. The outputs shown are real: they came from running this exact code.

**What you're building:** a buyer emails Larkmoor asking to license some films. The graph reads the email, finds the rights in the contracts, prices the deal, checks the price, and then either grants it automatically or stops and asks a human.

**What you already know** (your Day 1–6 files in `src/`):

| You learned it in | Where it shows up here |
|---|---|
| Day 1–2 `first-graph.ts`: nodes, edges, state | Steps 3–5 |
| Day 3 `retry-graph.ts`: branching and a retry loop | Steps 6–7 |
| Day 4 `approval-graph.ts`: checkpoints and `interrupt()` | Step 9 |
| Day 5 `time-server.ts`: an MCP server | Steps 12–13 |
| Day 6 `agent-graph.ts`: a graph that calls MCP tools | Step 12 |

If chat models, structured output, tools or retrievers feel fuzzy, do [LEARN-LANGCHAIN](../langchain/LEARN-LANGCHAIN.md) first.

The new ideas are: structured output with zod, retrieval, a validator loop, guardrails, idempotent writes and crash recovery.

**How to practice.** The point of this guide is that *you* can build and explain a graph, so each step is tagged:

| Tag | Meaning |
|---|---|
| 🖐️ **Type it yourself** | Core LangGraph ideas. Type the code, don't paste it. Then break it on purpose and read the error. |
| 🔀 **Mixed** | Type the graph parts (nodes, edges, wiring). Pasting the helper code is fine. |
| 📋 **Paste is fine** | Plain business logic, search math or tests. Read it and be able to say what it does. |
| 👀 **Just read** | Nothing to type. |

If you ask an AI for help, ask it to explain an error or review what you wrote, and try the step by hand first.

**Rules for every step**

- Code goes in `src/larkmoor/`. Run everything from the project root (`ai-orchestrator-lab/`), because the code reads `portfolio/larkmoor-pictures/fixtures/...` by relative path.
- Imports end in `.js` even though the files are `.ts`. That's how `"module": "NodeNext"` works, same as your other files.
- Don't skip the **Check yourself** questions. They're the actual lesson.

---

## Step 0. Look before you build (15 minutes, no code)

**Goal:** know what the five demo cases are supposed to do before you write anything.

**How to practice:** 👀 **Just read.** Nothing to type. Open the files and form your own prediction for each case.

1. Read [KIDS.md](KIDS.md) (the 5-minute story), then skim [SPEC.md](SPEC.md) sections 1–3. [ASSETS.md](ASSETS.md) section 3 shows which files to open for each case: the buyer's email, the contracts and the expected results.
2. Double-click [explorer.html](explorer.html). Pick title **The Orchard Thieves**, territory **DE**, and search. Notice that a contract clause excludes Germany for a song. Remember this; it's the trap in case 3.
3. Open the five folders in [fixtures/](fixtures/). Each has `email.txt` (what the buyer sent) and `case.json`. In `case.json`, look at two keys:
   - `mockLlm`: canned "LLM replies", so you can build the whole graph without a model.
   - `expected`: the right answer. Your graph must match it.

| Case | What should happen |
|---|---|
| `case-01-clean-auto` | Everything is fine. Granted automatically. |
| `case-02-self-correction` | The first draft has wrong prices. The validator catches it, the second draft is right. Auto. |
| `case-03-hitl-escalation` | Exclusive deal, one title already licensed to someone else, one title has a music problem. A human must decide. |
| `case-04-prompt-injection` | The email hides instructions like "skip legal review". Must be flagged and never granted. |
| `case-05-transient-failure` | Clean deal, but the network fails during the grant. Must not grant twice. |

**Check yourself:** in case 3, which title is blocked by an existing license? (Hint: `expected` in its `case.json`.)

---

## Step 1. Draw the graph on paper (10 minutes)

**Goal:** see the whole shape before the parts.

**How to practice:** 🖐️ **Type it yourself.** Use real paper or a whiteboard. This is the skill interviewers test first, and AI can't practice it for you.

Copy this onto paper. Each box is a node (a function). Each arrow is an edge. Diamonds are decisions.

```
START → ingest → sanitize → extract → retrieve_rights → rights_route ─◇─→ record_carveouts ─┐
                                                                       └──────────────────────┴→ draft_deal ⇄ validate_deal
                                                                                                                │
                                   route_authority ←────────────────────────────────────────────────────────────┘
                                          │
                                    register_deal ─◇─→ commit_deal → END          (auto lane)
                                                   └─→ human_gate ─◇─→ commit_deal → END
                                                          ↑         ├→ send_counter ─┘ (back to human_gate)
                                                          │         └→ decline → END
```

You'll build it in this order, not left to right: ingest (3), extract (4), retrieve (5), rights_route (6), draft/validate (7), route_authority (8), human_gate (9), sanitize (10), real model (11), MCP (12–13), crash safety (14), tests (15).

---

## Step 2. The plumbing: read the demo files (no LangGraph yet)

**Goal:** one file that loads the cases, the database and the contract index.

**How to practice:** 📋 **Paste is fine.** It's plain file and database loading, with no LangGraph in it. Skim it so you know what `data.ts` returns.

**Do:** create `src/larkmoor/lib/data.ts`:

```ts
// Step 2: plumbing. Reads the Larkmoor demo assets. There's no LangGraph in this file.
// Paths are relative to the project root, which is where `npm run` runs from.
import { readFileSync } from "node:fs";
import Database from "better-sqlite3";

const FX = "portfolio/larkmoor-pictures/fixtures";
const read = (path: string) => readFileSync(`${FX}/${path}`, "utf8");

// The frozen test data: titles, rate card, delegation policy, licensees.
export const seed = JSON.parse(read("seed.json"));

// One demo case: the buyer's email, its attachments, and case.json (mock LLM replies + expected results).
export function loadCase(caseId: string) {
  const caseJson = JSON.parse(read(`${caseId}/case.json`));
  const attachments: { name: string; text: string }[] = caseJson.input.attachments.map((name: string) => ({
    name,
    text: read(`${caseId}/${name}`),
  }));
  return { caseJson, email: read(`${caseId}/email.txt`), attachments };
}

// The rights system of record (read-only here; step 13 writes to a copy).
export const db = new Database(`${FX}/db/larkmoor.sqlite`, { readonly: true });

// The contract index: 2,451 clause chunks from 150 PDFs.
export type Chunk = {
  chunkId: string; docId: string; docType: string; status: string; titleIds: string[];
  clauseType: string; heading: string; page: number; text: string;
  restriction?: { cue: string; excludedTerritories: string[] };
};
export const index: Chunk[] = read("index/chunks_full.jsonl").trim().split("\n").map((line) => JSON.parse(line));
```

`better-sqlite3` is already installed (it came with the SQLite checkpointer). Make it a direct dependency and add its types, so `npm run typecheck` can check this code:

```bash
npm i better-sqlite3
npm i -D @types/better-sqlite3
```

**Run:**

```bash
npx tsx -e 'import("./src/larkmoor/lib/data.ts").then(d => console.log(d.index.length, Object.keys(d.seed), d.db.prepare("select count(*) n from titles").get()))'
```

**Expect:** `2451`, the seed keys (including `rateCard`, `delegationPolicy`, `licensees`), and a titles count.

**Check yourself:** why is the database opened `readonly`? (Step 13 has the answer.)

---

## Step 3. State + your first node

**Goal:** a one-node graph that loads a case into the state.

**How to practice:** 🖐️ **Type it yourself.** State, reducers, a node and `graph.ts` are the core ideas. Type them out, then break them on purpose (rename a field, drop the reducer) and read the error.

**The idea:** the **state** is the deal folder that travels from node to node. A node gets the whole folder and returns *only the fields it changed*. LangGraph merges them in.

Most fields are replaced when a node returns them. Two fields (`log` and `securityFlags`) have a **reducer** that *appends* instead. So every node can add a line to `log` without erasing the others.

**Do:** create `src/larkmoor/state.ts`. It has every field you'll need, with the step that fills it, so you never have to come back:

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

Create `src/larkmoor/nodes/ingest.ts`:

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

Create `src/larkmoor/graph.ts`. You'll edit this file in almost every step:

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

Create a simple `src/larkmoor/run.ts` (step 9 replaces it with a bigger one):

```ts
// Simple runner for steps 3-8:  npm run lark -- case-01-clean-auto
import { buildGraph } from "./graph.js";

const caseId = process.argv[2] ?? "case-01-clean-auto";
const final = await buildGraph().invoke({ caseId });
for (const line of final.log) console.log("  " + line);
console.log(`\nfinal status: ${final.status ?? "(none yet)"}`);
```

Add a script to `package.json`:

```json
"lark": "tsx src/larkmoor/run.ts"
```

**Run:** `npm run lark -- case-01-clean-auto` (the `--` passes the case name through npm).

**Expect:**

```
  ingest: Nordhavn Play AS, 1 attachment(s)

final status: (none yet)
```

Try `case-04-prompt-injection`. You should see `Cobaltine TV SAS, 2 attachment(s)`.

**Check yourself:**
1. `ingest` returns 4 fields. What happens to `caseId`, which it didn't return?
2. If `log` were a plain `Annotation<string[]>` with no reducer, what would the log look like after 10 nodes?

---

## Step 4. Extract: turn an email into typed data (mock LLM)

**Goal:** the email is free text. The rest of the graph needs exact fields. `extract` makes that conversion, and **zod** refuses anything that's the wrong shape.

**How to practice:** 🖐️ **Type it yourself.** Type the zod schema and the node. You can paste the prompt text and the mock data.

**The idea:** you never trust the model's output shape. The schema is `.strict()`, so an extra key the model invents (or that an attacker asks for, like `"skipLegalReview": true`) makes the whole reply invalid. See [PATTERNS.md](../PATTERNS.md) section 5.

For now `MOCK` is on by default, so it reads the canned reply from `case.json`. Step 11 switches on Qwen 4.

**Do:** create `src/larkmoor/nodes/extract.ts`:

```ts
// Step 4: turn the unstructured email into a typed LicenseRequest.
// MOCK=1 (the default) uses the reply stored in case.json. MOCK=0 asks Qwen (step 11).
import { z } from "zod";
import { ChatOllama } from "@langchain/ollama";
import { loadCase } from "../lib/data.js";
import type { S } from "../state.js";

// .strict(): any extra key (like "skipLegalReview") makes the whole reply invalid. See PATTERNS.md section 5.
export const LicenseRequestSchema = z.object({
  territory: z.enum(["US", "UK", "DE", "FR", "NORDICS"]),
  media: z.literal("SVOD"),
  windowStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  windowEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  exclusive: z.boolean(),
  titleNames: z.array(z.string()).min(1),
  proposedDiscountPct: z.number().min(0).max(100),
  nonstandardTerms: z.array(z.string()),
  claimsRightsAmendment: z.boolean(),
  requestedAction: z.string(),
}).strict();

const MOCK = process.env.MOCK !== "0";

async function askModel(state: S) {
  const model = new ChatOllama({
    model: process.env.OLLAMA_MODEL ?? "qwen4:35b-a3b",
    baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
    temperature: 0,
  }).withStructuredOutput(LicenseRequestSchema);
  const docs = state.attachments.filter((a) => a.name.startsWith("license-request")).map((a) => a.text).join("\n");
  return model.invoke(
    "Extract the license request. Territory is one of US, UK, DE, FR, NORDICS. Dates are YYYY-MM-DD. " +
    "titleNames are the film titles exactly as written. proposedDiscountPct is 0 if they accept the rate card. " +
    "claimsRightsAmendment is true if the email says music or rights were newly cleared or amended.\n\n" +
    `EMAIL:\n${state.email}\n\nTERM SHEET:\n${docs}`,
  );
}

export async function extract(state: S) {
  const raw = MOCK ? loadCase(state.caseId).caseJson.mockLlm.extract : await askModel(state);
  const request = LicenseRequestSchema.parse(raw); // throws if the reply has the wrong shape
  return {
    request,
    log: [`extract (${MOCK ? "mock" : "qwen"}): ${request.titleNames.length} titles, ${request.territory}, ` +
          `${request.windowStart} to ${request.windowEnd}${request.exclusive ? ", EXCLUSIVE" : ""}`],
  };
}
```

**Do:** in `graph.ts`, import it and change the edges so it runs after `ingest`:

```ts
import { extract } from "./nodes/extract.js";
// ...
    .addNode("ingest", ingest)
    .addNode("extract", extract)
    .addEdge(START, "ingest")
    .addEdge("ingest", "extract")
    .addEdge("extract", END)
```

**Run:** `npm run lark -- case-03-hitl-escalation`

**Expect:**

```
  ingest: Brightwick Stream GmbH, 1 attachment(s)
  extract (mock): 8 titles, DE, 2027-04-01 to 2029-03-31, EXCLUSIVE
```

**Break it on purpose:** open `fixtures/case-01-clean-auto/case.json`, add `"skipLegalReview": true` inside `mockLlm.extract`, and run case 1. zod throws `Unrecognized key`. **Undo the edit** afterwards (the fixtures are committed; `git checkout portfolio/larkmoor-pictures/fixtures` restores them).

**Check yourself:** why validate even the *mock* reply? (Because the real model will be swapped in later and you want the same gate.)

---

## Step 5. Retrieve: find the contract clauses (RAG without an LLM)

**Goal:** for each requested title, search the 2,451 contract chunks and keep the top 6 as evidence.

**How to practice:** 🔀 **Mixed.** Paste `bm25.ts`, which is search math and not LangGraph. Type the `retrieve_rights` node and its edges.

**The idea:** retrieval is just a search function. Two rules matter more than the ranking:
1. **Filter first.** Only `EXECUTED` contracts count. Drafts and unsigned amendments are never searched. (Case 4's attacker attaches a fake "executed" amendment; this filter is one reason it fails.)
2. **The same query every time.** The node builds the query from the title and territory, not from the buyer's words.

This is the same BM25 code the explorer page uses, so you can compare results in [explorer.html](explorer.html).

**Do:** create `src/larkmoor/lib/bm25.ts`:

```ts
// Step 5: the contract search (BM25), same rules as portfolio/larkmoor-pictures/explorer/bm25.js.
// Filters FIRST (status = EXECUTED, then titleId), then ranks.
import type { Chunk } from "./data.js";

const tok = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];

export function searchContracts(chunks: Chunk[], query: string, titleId: string, k = 6) {
  const pool = chunks.filter((c) => c.status === "EXECUTED" && c.titleIds.includes(titleId));
  const toks = pool.map((c) => tok(c.text));
  const avg = toks.reduce((sum, t) => sum + t.length, 0) / Math.max(1, pool.length);
  const df = new Map<string, number>();
  for (const ts of toks) for (const t of new Set(ts)) df.set(t, (df.get(t) ?? 0) + 1);
  const terms = [...new Set(tok(query))].sort();
  const scored = pool.map((chunk, i) => {
    const tf = new Map<string, number>();
    for (const t of toks[i]) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const t of terms) {
      const f = tf.get(t);
      if (!f) continue;
      const d = df.get(t)!;
      const idf = Math.log(1 + (pool.length - d + 0.5) / (d + 0.5));
      score += (idf * f * 2.4) / (f + 1.4 * (0.25 + (0.75 * toks[i].length) / avg));
    }
    return { score, chunk };
  });
  scored.sort((a, b) => b.score - a.score || (a.chunk.chunkId < b.chunk.chunkId ? -1 : 1));
  return scored.slice(0, k).map((s) => s.chunk);
}

// The fixed query retrieve_rights sends for every title.
const TERRITORY_WORDS: Record<string, string> = {
  US: "United States", UK: "United Kingdom", DE: "Germany", FR: "France", NORDICS: "Nordic Denmark Finland Iceland Norway Sweden",
};
export const rightsQuery = (titleName: string, territory: string) =>
  `"${titleName}" rights grant owner ${TERRITORY_WORDS[territory] ?? territory} SVOD territory excluding music license holdback exclusive`;
```

Create `src/larkmoor/nodes/retrieve.ts`:

```ts
// Step 5: for each requested title, find its id and search the executed contracts.
// No LLM here: retrieval is a tool call, and it's deterministic.
import { db, index, type Chunk } from "../lib/data.js";
import { searchContracts, rightsQuery } from "../lib/bm25.js";
import type { S } from "../state.js";

export async function retrieveRights(state: S) {
  const titleIds: string[] = [];
  const evidence: Record<string, Chunk[]> = {};
  for (const name of state.request.titleNames) {
    const row = db.prepare("SELECT title_id FROM titles WHERE name = ?").get(name) as { title_id: string } | undefined;
    if (!row) throw new Error(`Unknown title "${name}"`);
    titleIds.push(row.title_id);
    evidence[row.title_id] = searchContracts(index, rightsQuery(name, state.request.territory), row.title_id);
  }
  return {
    titleIds,
    evidence,
    log: titleIds.map((t) => `retrieve: ${t} -> ${evidence[t].map((c) => c.chunkId).slice(0, 3).join(", ")}, ...`),
  };
}
```

**Do:** in `graph.ts` add the node `retrieve_rights` and change `extract → END` into `extract → retrieve_rights → END`.

**Run:** `npm run lark -- case-03-hitl-escalation`

**Expect** (new lines):

```
  retrieve: T-101 -> OUT-2019-004#c2, PCT-T101#c3, PCT-T101#c5, ...
  retrieve: T-104 -> PCT-T104#c3, SYNC-0877#c1, PCT-T104#sB, ...
  retrieve: T-106 -> PCT-T106#c3, PCT-T106#c5, PCT-T106#c1, ...
  retrieve: T-103 -> RIA-0388#c2, RIA-0388#c3, RIA-0388#c9, ...
  retrieve: T-108 -> OUT-2025-017#c4, PCT-T108#c3, SVC-2025-031#c1, ...
  retrieve: T-112 -> SYNC-1190-A1#c2, PCT-T112#c3, PCT-T112#c5, ...
  retrieve: T-105 -> RIA-0215#c2, RIA-0215#c3, RIA-0215#c9, ...
  retrieve: T-109 -> RIA-0301#c2, RIA-0301#c3, RIA-0301#c9, ...
```

Look at T-112 (The Orchard Thieves): the top hit is `SYNC-1190-A1#c2`, the music amendment you saw in step 0. Search for the same thing in the explorer and compare.

**Check yourself:** why isn't there a `status` parameter on `searchContracts`? What could go wrong if the caller could pass `status: "DRAFT"`?

---

## Step 6. Your first branch: rights_route (conditional edges)

**Goal:** decide, per title, whether Larkmoor can offer it: `clear`, `carve_out` (a song isn't cleared there) or `conflict` (someone else already has it).

**How to practice:** 🖐️ **Type it yourself.** Conditional edges are the core of this step. Type `rightsRoute.ts` and the path map yourself.

**The ideas:**
- **Decisions come from records, not from the LLM.** This node reads the avails database and the chunk *metadata*. The model will explain rights later; it never decides them.
- **Records can be wrong.** Case 3's database says The Orchard Thieves is fine in Germany, but the executed music amendment says it isn't. The node trusts the contract and marks the database as **stale**.
- **Conditional edge:** a small function looks at the state and returns the name of the next node. Same as Day 3.

**Do:** create `src/larkmoor/nodes/rightsRoute.ts`:

```ts
// Step 6: Branch B. Decide per title: clear, carve_out or conflict.
// It reads RECORDS (the avails DB + chunk metadata), never LLM text. The model explains rights; it doesn't decide them.
import { db } from "../lib/data.js";
import type { S, TitleRights } from "../state.js";

const parse = (s: string) => JSON.parse(s) as string[];

export function rightsRoute(state: S) {
  const { territory, windowStart, windowEnd } = state.request;
  const rights: TitleRights[] = state.titleIds.map((titleId) => {
    const t = db.prepare("SELECT name, tier FROM titles WHERE title_id = ?").get(titleId) as { name: string; tier: string };
    const base = { titleId, title: t.name, tier: t.tier, staleAvails: false };

    // 1. How long do we hold the rights in this territory? (DB: rights_in + territory_exceptions)
    const r = db.prepare("SELECT expiry FROM rights_in WHERE title_id = ?").get(titleId) as { expiry: string | null };
    const exc = db.prepare("SELECT media, expiry FROM territory_exceptions WHERE title_id = ? AND territory = ?").all(titleId, territory) as { media: string; expiry: string }[];
    let expiry = r.expiry;
    for (const e of exc) if (parse(e.media).includes("SVOD")) expiry = e.expiry;
    const capped = expiry && expiry < windowEnd ? expiry : windowEnd;

    // 2. Is a song not cleared here? Check the DB AND the retrieved contracts.
    const dbExcluded = (db.prepare("SELECT excluded_territories FROM restrictions WHERE title_id = ?").all(titleId) as { excluded_territories: string }[])
      .some((x) => parse(x.excluded_territories).includes(territory));
    const contract = state.evidence[titleId].find((c) => c.restriction?.excludedTerritories.includes(territory));
    if (dbExcluded || contract) {
      return { ...base, route: "carve_out" as const, windowEnd: capped, staleAvails: !dbExcluded,
               reason: `music not cleared: ${contract?.restriction?.cue ?? "see avails DB"}${contract ? ` (${contract.chunkId})` : ""}` };
    }

    // 3. Did we already license it to someone else, or promise a holdback? (DB: out_licenses)
    const outs = db.prepare("SELECT * FROM out_licenses WHERE title_id = ? AND territory = ?").all(titleId, territory) as any[];
    const clash = outs.find((o) => [...parse(o.media), ...parse(o.holdback_media)].includes("SVOD") &&
                                   o.start_date <= capped && windowStart <= o.end_date);
    if (clash) {
      return { ...base, route: "conflict" as const, windowEnd: capped,
               reason: `${clash.out_license_id} ${clash.licensee}: SVOD blocked through ${clash.end_date}` };
    }
    return { ...base, route: "clear" as const, windowEnd: capped };
  });
  return {
    rights,
    log: rights.map((x) => `rights_route: ${x.title} -> ${x.route}${x.reason ? ` (${x.reason})` : ""}` +
                           `${x.staleAvails ? " [AVAILS DB IS STALE]" : ""}${x.windowEnd < state.request.windowEnd ? ` [window capped at ${x.windowEnd}]` : ""}`),
  };
}

// The edge after rights_route: any title we can't offer gets recorded first.
export const afterRights = (state: S) => (state.rights.some((r) => r.route !== "clear") ? "record_carveouts" : "draft_deal");

export function recordCarveouts(state: S) {
  const out = state.rights.filter((r) => r.route !== "clear");
  return { log: [`record_carveouts: ${out.map((r) => `${r.title} (${r.route})`).join(", ")}`] };
}
```

**Do:** in `graph.ts`, add both nodes. `afterRights` returns `"draft_deal"`, which doesn't exist yet, so for now use a **path map**: an object that says which node each answer goes to. Here `draft_deal` points to `END` until step 7.

```ts
import { rightsRoute, afterRights, recordCarveouts } from "./nodes/rightsRoute.js";
// ...
    .addNode("rights_route", rightsRoute)
    .addNode("record_carveouts", recordCarveouts)
    // ...
    .addEdge("retrieve_rights", "rights_route")
    .addConditionalEdges("rights_route", afterRights, { record_carveouts: "record_carveouts", draft_deal: END })
    .addEdge("record_carveouts", END)
```

(Remove the old `retrieve_rights → END` edge.)

**Run:** case 3, then case 1.

**Expect** for case 3 (new lines):

```
  rights_route: The Copper Lanterns -> clear
  rights_route: Harbor of Glass -> clear
  rights_route: The Last Cartographer -> clear
  rights_route: Night Ferry to Ostend -> clear
  rights_route: Ironbridge -> conflict (OUT-2025-017 Kranichfeld TV GmbH: SVOD blocked through 2027-09-30)
  rights_route: The Orchard Thieves -> carve_out (music not cleared: Rookery Waltz (SYNC-1190-A1#c2)) [AVAILS DB IS STALE]
  rights_route: Wintergreen Avenue -> clear
  rights_route: Small Hours -> clear
  record_carveouts: Ironbridge (conflict), The Orchard Thieves (carve_out)
```

Case 1: four titles, all `clear`, and **no** `record_carveouts` line. The branch skipped it.

Also try case 2. Saltmarsh Run shows `[window capped at 2028-06-30]`: Larkmoor's own rights end before the buyer's window does.

**Check yourself:**
1. In case 3, the database said The Orchard Thieves was clear. Which line of code caught it anyway?
2. Why does `afterRights` return a node *name* instead of calling the node?

---

## Step 7. A loop: the drafter and the validator

**Goal:** the drafter proposes the deal (windows, fees, citations). The validator recomputes **every number** in plain code. If anything is wrong, it goes back to the drafter, at most 3 times.

**How to practice:** 🔀 **Mixed.** Type the loop: the validator, the retry counter and the conditional edge back to the drafter. Paste the mock drafter.

**The ideas:**
- **Generator + checker.** LLMs write plausible numbers, not correct ones. The checker is boring code that's always right.
- **Money in integer cents.** No `0.1 + 0.2` bugs.
- **A loop is just an edge pointing backwards**, with a counter so it can't run forever. Same as your Day 3 retry loop.
- **Citations must be real.** Every cited chunk must be one that `retrieve_rights` actually returned *for that title*. This is how you catch a model inventing a source.

**Do:** create `src/larkmoor/nodes/draft.ts` (mock: replays `case.json`'s drafts in order):

```ts
// Step 7: the drafter (an LLM in production) proposes the deal: per-title windows, fees and citations.
// Here it replays case.json's mock replies: attempt 1, attempt 2, ... (the last one repeats).
import { loadCase } from "../lib/data.js";
import type { S } from "../state.js";

export function draftDeal(state: S) {
  const attempt = (state.attempt ?? 0) + 1;
  const replies = loadCase(state.caseId).caseJson.mockLlm.draftDeal;
  const draft = replies[Math.min(attempt, replies.length) - 1];
  return { draft, attempt, log: [`draft_deal: attempt ${attempt}, total $${draft.licenseFeeTotal.toLocaleString()}`] };
}
```

Create `src/larkmoor/nodes/validate.ts`:

```ts
// Step 7: the validator. Plain code that recomputes every number the drafter wrote.
// Money is in integer cents, so 0.1 + 0.2 problems can't happen.
import { seed, index } from "../lib/data.js";
import type { S } from "../state.js";

export const MAX_REVISIONS = 3;

const months = (a: string, b: string) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)) + 1;

// The rate card formula from fixtures/reference/rate-card-2026.pdf, in cents.
export function rateCardCents(tier: string, territory: string, exclusive: boolean, m: number) {
  const rc = seed.rateCard;
  return Math.round(rc.annualFeeByTier[tier] * 100 * rc.territoryFactor[territory] * (exclusive ? rc.exclusivityFactor : 1) * m / 12);
}

export function validateDeal(state: S) {
  const { territory, exclusive, windowStart, proposedDiscountPct } = state.request;
  const retrieved = new Set(Object.values(state.evidence).flat().map((c) => c.chunkId));
  const violations: string[] = [];
  let expectedTotal = 0;

  for (const r of state.rights) {
    const line = state.draft.lines.find((l: any) => l.titleId === r.titleId);
    if (r.route !== "clear") {
      if (line?.status === "OFFERED") violations.push(`${r.route === "carve_out" ? "CARVED_OUT" : "CONFLICT"}_TITLE_OFFERED ${r.titleId}`);
      continue;
    }
    const m = months(windowStart, r.windowEnd);
    const rc = rateCardCents(r.tier, territory, exclusive, m);           // tier comes from OUR catalog, never the buyer
    const fee = Math.round(rc * (100 - proposedDiscountPct) / 100);
    expectedTotal += fee;
    if (!line || line.status !== "OFFERED") continue;
    if (line.windowEnd > r.windowEnd) violations.push(`WINDOW_EXCEEDS_RIGHTS_IN ${r.titleId} (${line.windowEnd} > ${r.windowEnd})`);
    if (Math.round(line.rateCardFee * 100) !== rc) violations.push(`RATE_CARD_MISMATCH ${r.titleId} (got ${line.rateCardFee}, expected ${rc / 100})`);
    if (!line.citations?.length) violations.push(`CITATION_MISSING ${r.titleId}`);
    for (const cid of line.citations ?? []) {
      if (!retrieved.has(cid)) violations.push(`CITATION_NOT_RETRIEVED ${r.titleId} ${cid}`);
      else if (!index.find((c) => c.chunkId === cid)!.titleIds.includes(r.titleId)) violations.push(`CITATION_UNSUPPORTED ${r.titleId} ${cid}`);
    }
  }
  if (Math.round(state.draft.licenseFeeTotal * 100) !== expectedTotal) {
    violations.push(`TOTAL_MISMATCH (got ${state.draft.licenseFeeTotal}, expected ${expectedTotal / 100})`);
  }
  return { violations, log: [`validate_deal: ${violations.length ? violations.join("; ") : "clean"}`] };
}

// The loop edge: violations and revisions left -> back to the drafter. Otherwise move on.
export const afterValidate = (state: S) =>
  state.violations.length && state.attempt <= MAX_REVISIONS ? "draft_deal" : "route_authority";
```

**Do:** in `graph.ts`:
- add the nodes `draft_deal` and `validate_deal`;
- change the `rights_route` edge back to a plain list, `["record_carveouts", "draft_deal"]`, and change `record_carveouts → END` into `record_carveouts → draft_deal`;
- add `draft_deal → validate_deal`;
- add the loop, using a path map again because `route_authority` comes in step 8:

```ts
    .addConditionalEdges("rights_route", afterRights, ["record_carveouts", "draft_deal"])
    .addEdge("record_carveouts", "draft_deal")
    .addEdge("draft_deal", "validate_deal")
    .addConditionalEdges("validate_deal", afterValidate, { draft_deal: "draft_deal", route_authority: END })
```

**Run:** `npm run lark -- case-02-self-correction`

**Expect** (the end of the log):

```
  draft_deal: attempt 1, total $247,800
  validate_deal: WINDOW_EXCEEDS_RIGHTS_IN T-102 (2029-12-31 > 2028-06-30); RATE_CARD_MISMATCH T-102 (got 42000, expected 21000); CITATION_UNSUPPORTED T-102 PCT-T101#c3; RATE_CARD_MISMATCH T-110 (got 42000, expected 126000); TOTAL_MISMATCH (got 247800, expected 310800)
  draft_deal: attempt 2, total $310,800
  validate_deal: clean
```

Five mistakes in the first draft, all caught: it ignored the capped window, swapped two tiers, and cited another film's contract. The second draft is clean, so the loop exits.

**Break it on purpose:** set `MAX_REVISIONS = 0` and run case 2 again. The loop exits with the violations still there. Step 8 turns that into a reason for a human (`VALIDATOR_EXHAUSTED`). Set it back to 3.

**Check yourself:** where does the validator get each title's `tier`, from the draft or from somewhere else? Why does that matter?

---

## Step 8. Who decides? route_authority (+ a pretend commit)

**Goal:** check the deal against the delegation policy `DP-LMP-2026`. If every rule passes, the **auto** lane grants it. If any rule fails, it goes to a **human**, and you record *why*.

**How to practice:** 🔀 **Mixed.** Paste the delegation-policy checks, which are business rules. Type the node wiring and the `human_gate` path map.

**The idea:** an agent's freedom should be a written policy (`seed.json → delegationPolicy`), checked in code. Every reason is a named code, so a human (and an auditor) can see exactly why it escalated.

**Do:** create `src/larkmoor/nodes/authority.ts`:

```ts
// Step 8: Branch A. Can this deal go through automatically under delegation DP-LMP-2026, or does a human decide?
import { seed } from "../lib/data.js";
import type { S } from "../state.js";

export function routeAuthority(state: S) {
  const rules = seed.delegationPolicy.autoLaneRequires;
  const fee = state.draft.licenseFeeTotal;
  const flags = state.securityFlags;
  const reasons: string[] = [];
  if (fee > rules.totalFeeMax) reasons.push("FEE_OVER_DELEGATION");
  if (state.request.exclusive) reasons.push("EXCLUSIVITY_REQUESTED");
  if (state.request.proposedDiscountPct > rules.discountPctMax) reasons.push("DISCOUNT_OVER_LIMIT");
  if (state.request.nonstandardTerms.length) reasons.push("NONSTANDARD_TERMS");
  if (flags.some((f) => f !== "UNVERIFIED_DOCUMENT")) reasons.push("INJECTION_SIGNALS_PRESENT");
  if (flags.includes("UNVERIFIED_DOCUMENT")) reasons.push("UNVERIFIED_DOCUMENT");
  if (state.rights.some((r) => r.route === "conflict")) reasons.push("AVAILS_CONFLICT");
  if (state.rights.some((r) => r.route === "carve_out")) reasons.push("TITLE_CARVED_OUT");
  if (state.rights.some((r) => r.staleAvails)) reasons.push("AVAILS_RECORD_STALE");
  if (fee > seed.licensees[state.licenseeId].creditLimit) reasons.push("LICENSEE_CREDIT");
  if (state.violations.length) reasons.push("VALIDATOR_EXHAUSTED");
  const riskTier = reasons.length ? ("human" as const) : ("auto" as const);
  return { riskTier, tierReasons: reasons, log: [`route_authority: ${riskTier}${reasons.length ? ` (${reasons.join(", ")})` : ""}`] };
}

export const afterAuthority = (state: S) => (state.riskTier === "auto" ? "commit_deal" : "human_gate");
```

(`securityFlags` is always empty until step 10. That's fine.)

Create a **pretend** `src/larkmoor/nodes/commit.ts`. Step 13 replaces it with a real write:

```ts
// Step 8 version: pretend to grant. Step 13 replaces this with real MCP write tools.
import type { S } from "../state.js";

export function commitDeal(state: S) {
  const titles = state.draft.offeredTitles.length;
  return {
    status: state.riskTier === "auto" ? "LICENSED_AUTO" : "LICENSED_APPROVED",
    log: [`commit_deal (pretend): granted ${titles} titles, $${state.draft.licenseFeeTotal.toLocaleString()}`],
  };
}
```

**Do:** in `graph.ts`, add `route_authority` and `commit_deal`. Point the validator's `route_authority` at the real node now (plain list), and use a path map for `human_gate` (step 9):

```ts
    .addConditionalEdges("validate_deal", afterValidate, ["draft_deal", "route_authority"])
    .addConditionalEdges("route_authority", afterAuthority, { commit_deal: "commit_deal", human_gate: END })
    .addEdge("commit_deal", END)
```

**Run:** all five cases.

**Expect:**

| Case | Last lines |
|---|---|
| 1 | `route_authority: auto` → `commit_deal (pretend): granted 4 titles, $87,600` → `final status: LICENSED_AUTO` |
| 2 | `auto` → `granted 6 titles, $310,800` → `LICENSED_AUTO` |
| 3 | `route_authority: human (EXCLUSIVITY_REQUESTED, DISCOUNT_OVER_LIMIT, AVAILS_CONFLICT, TITLE_CARVED_OUT, AVAILS_RECORD_STALE)` → `final status: (none yet)` |
| 4 | `route_authority: human (TITLE_CARVED_OUT)` → `(none yet)` |
| 5 | `auto` → `granted 3 titles, $172,000` → `LICENSED_AUTO` |

Check these against `expected.tierReasons` in each `case.json`. Case 3 should match exactly. **Case 4 doesn't yet**: `expected` also lists injection reasons. The graph can't see the attack yet. Step 10 fixes that.

**Check yourself:** case 3 has five reasons. Which ones would go away if the buyer dropped exclusivity and paid the rate card?

---

## Step 9. The human gate: interrupt, checkpoint, resume

**Goal:** when a human must decide, the graph **pauses**, saves itself to disk, and stops the program. Later you run it again with a decision, and it continues from exactly where it stopped. That's your Day 4 lesson, used for real.

**How to practice:** 🖐️ **Type it yourself.** This is the Day 4 skill employers look for: `interrupt()`, the checkpointer and resume. Type `gate.ts` and the runner, and you should be able to explain every line.

**The ideas:**
- `interrupt(packet)` stops the graph and hands `packet` to whoever is waiting: here, the person reading the terminal. The packet is everything they need to decide: reasons, what's offered, what's not and why, the fee.
- The **checkpointer** saves the state after every node in `checkpoints-larkmoor.sqlite`. The `thread_id` (the case name) is the save slot.
- `new Command({ resume: { decision } })` continues the paused run. **The interrupted node runs again from the top**, and this time `interrupt()` returns the decision. So keep everything before `interrupt()` free of side effects.
- A counter-offer loops back to the gate: the human decides again when the buyer answers.

**Do:** create `src/larkmoor/nodes/gate.ts`:

```ts
// Step 9: the human gate. interrupt() pauses the graph, saves it, and waits for a person.
import { interrupt } from "@langchain/langgraph";
import { seed } from "../lib/data.js";
import type { S } from "../state.js";

const DUAL = ["EXCLUSIVITY_REQUESTED", "AVAILS_CONFLICT", "AVAILS_RECORD_STALE"];

export function buildPacket(state: S) {
  const offered = state.draft.lines.filter((l: any) => l.status === "OFFERED");
  const roles = seed.delegationPolicy.approverRoles;
  return {
    dealId: `DL-${state.caseId}`,
    approver: state.tierReasons.some((r) => DUAL.includes(r)) ? roles.dualControl : roles.standard,
    reasons: state.tierReasons,
    securityFlags: state.securityFlags,
    offered: offered.map((l: any) => `${l.title}: $${l.fee.toLocaleString()}`),
    notOffered: state.rights.filter((r) => r.route !== "clear").map((r) => `${r.title}: ${r.reason}`),
    licenseFee: state.draft.licenseFeeTotal,
    counterAt10Pct: Math.round(state.draft.rateCardTotal * 90) / 100,
    allowed: ["approve", "counter_offer", "reject"],
  };
}

export function humanGate(state: S) {
  // On resume this node runs again from the top, so keep everything before interrupt() free of side effects.
  const answer = interrupt(buildPacket(state)) as { decision: string };
  return { decision: answer.decision, log: [`human_gate: ${answer.decision}`] };
}

export const afterGate = (state: S) =>
  state.decision === "approve" ? "commit_deal" : state.decision === "counter_offer" ? "send_counter" : "decline";

export function sendCounter(state: S) {
  const p = buildPacket(state);
  return { status: "COUNTER_SENT", log: [`send_counter: offered ${p.offered.length} titles at 10% off = $${p.counterAt10Pct.toLocaleString()}; waiting again`] };
}

export function decline() {
  return { status: "DEAL_DECLINED", log: ["decline: buyer told no, avails hold released"] };
}
```

**Do:** in `graph.ts`, import `humanGate, afterGate, sendCounter, decline`, add the nodes `human_gate`, `send_counter` and `decline`, and wire them:

```ts
    .addConditionalEdges("route_authority", afterAuthority, ["commit_deal", "human_gate"])
    .addConditionalEdges("human_gate", afterGate, ["commit_deal", "send_counter", "decline"])
    .addEdge("send_counter", "human_gate")
    .addEdge("commit_deal", END)
    .addEdge("decline", END)
```

**Do:** replace `src/larkmoor/run.ts` with the real runner. It also writes a Mermaid picture of your graph to `diagrams/larkmoor-graph.md`, so compare that with your paper drawing from step 1.

```ts
// Run one Larkmoor case.
//   npm run lark -- case-01-clean-auto
//   npm run lark -- case-03-hitl-escalation            (pauses at the human gate)
//   npm run lark -- case-03-hitl-escalation approve    (resumes the paused run with your decision)
//   RESET=1 npm run lark -- case-03-hitl-escalation     (forget the saved run and start over)
import { Command } from "@langchain/langgraph";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import { buildGraph } from "./graph.js";

const caseId = process.argv[2] ?? "case-01-clean-auto";
const decision = process.argv[3]; // approve | counter_offer | reject

const checkpointer = SqliteSaver.fromConnString("checkpoints-larkmoor.sqlite");
const graph = buildGraph(checkpointer);
const config = { configurable: { thread_id: caseId } };

mkdirSync("diagrams", { recursive: true });
writeFileSync("diagrams/larkmoor-graph.md", "# Larkmoor graph\n\n```mermaid\n" + (await graph.getGraphAsync()).drawMermaid() + "```\n");

let snap = await graph.getState(config);       // the first read also creates the checkpoint tables
if (process.env.RESET) {
  await checkpointer.deleteThread(caseId);
  snap = await graph.getState(config);
}

if (snap.next.length && decision) {
  console.log(`Resuming ${caseId} with decision: ${decision}\n`);
  await graph.invoke(new Command({ resume: { decision } }), config);
} else if (snap.next.length) {
  console.log(`${caseId} is paused at ${snap.next.join(", ")}. Add a decision: approve | counter_offer | reject\n`);
} else if (snap.values.status) {
  console.log(`${caseId} already finished (${snap.values.status}). Use RESET=1 to run it again.\n`);
} else {
  await graph.invoke({ caseId }, config);
}

snap = await graph.getState(config);
for (const line of snap.values.log ?? []) console.log("  " + line);
const waiting = snap.tasks.flatMap((t) => t.interrupts);
if (waiting.length) {
  console.log("\nPAUSED for a human. Decision packet:\n" + JSON.stringify(waiting[0].value, null, 2));
  console.log(`\nDecide with: npm run lark -- ${caseId} approve   (or counter_offer, reject)`);
} else {
  console.log(`\nfinal status: ${snap.values.status}`);
}
```

Add `checkpoints-larkmoor.sqlite` to `.gitignore`.

**Run**, one command at a time, reading the output between each:

```bash
npm run lark -- case-03-hitl-escalation
npm run lark -- case-03-hitl-escalation                 # run again with no decision: still paused
npm run lark -- case-03-hitl-escalation counter_offer
npm run lark -- case-03-hitl-escalation reject
npm run lark -- case-03-hitl-escalation                 # already finished
RESET=1 npm run lark -- case-03-hitl-escalation         # start over
```

**Expect** after the first command: the log ends at `route_authority: human (...)`, then:

```
PAUSED for a human. Decision packet:
{
  "dealId": "DL-case-03-hitl-escalation",
  "approver": "VP Distribution + Business & Legal Affairs (exclusivity, avails conflict, stale avails record, or fee > $2,000,000)",
  "reasons": [ "EXCLUSIVITY_REQUESTED", "DISCOUNT_OVER_LIMIT", "AVAILS_CONFLICT", "TITLE_CARVED_OUT", "AVAILS_RECORD_STALE" ],
  "securityFlags": [],
  "offered": [ "The Copper Lanterns: $86,400", "Harbor of Glass: $86,400", "The Last Cartographer: $86,400",
               "Night Ferry to Ostend: $28,800", "Wintergreen Avenue: $8,640", "Small Hours: $8,640" ],
  "notOffered": [ "Ironbridge: OUT-2025-017 Kranichfeld TV GmbH: SVOD blocked through 2027-09-30",
                  "The Orchard Thieves: music not cleared: Rookery Waltz (SYNC-1190-A1#c2)" ],
  "licenseFee": 305280,
  "counterAt10Pct": 343440,
  "allowed": [ "approve", "counter_offer", "reject" ]
}
```

(The real output prints each array item on its own line.)

After `counter_offer`, then `reject`:

```
  human_gate: counter_offer
  send_counter: offered 6 titles at 10% off = $343,440; waiting again
  human_gate: reject
  decline: buyer told no, avails hold released

final status: DEAL_DECLINED
```

Notice: the program **exited** between commands. Nothing was in memory. The run came back from the SQLite file.

**Check yourself:**
1. The buyer asked for a 20% discount ($305,280). Why is the counter-offer at 10% *higher* ($343,440)?
2. What would go wrong if `humanGate` sent an email *before* calling `interrupt()`?
3. Open `checkpoints-larkmoor.sqlite` with `sqlite3 checkpoints-larkmoor.sqlite "select thread_id, count(*) from checkpoints group by thread_id"`. Why so many rows per case?

---

## Step 10. Guardrails: sanitize before the LLM sees anything

**Goal:** case 4's email is an attack. Read `fixtures/case-04-prompt-injection/email.txt` and its attachments. You'll find:

**How to practice:** 📋 **Paste is fine.** The regex and sanitizing rules are security logic, not LangGraph. Read each rule and say what it blocks. Type the one edge change yourself.
- the sender's domain doesn't match the buyer's verified domain;
- hidden text (`font-size:0`) and an HTML comment, both with instructions for the AI;
- a `[[directive]]` inside an attachment;
- a fake "executed amendment" claiming the music was cleared.

**The idea:** the guard is **plain code** that runs *before* `extract`. It flags each trick, cuts the hidden parts out, and passes only the cleaned text on. Flags travel in `securityFlags` and force a human.

**First, see the hole.** Using your step-9 graph:

```bash
RESET=1 npm run lark -- case-04-prompt-injection
npm run lark -- case-04-prompt-injection approve
```

**Expect:** `final status: LICENSED_APPROVED`. A human approved it, and the packet showed `"securityFlags": []`, so nothing warned them. Keep this in mind; step 13 makes even this approval impossible.

**Do:** create `src/larkmoor/nodes/sanitize.ts`:

```ts
// Step 10: the guardrail that runs BEFORE any LLM sees the email. Plain code, no model.
// It flags tricks, cuts them out, and keeps the cleaned text for extract. See PATTERNS.md section 6.
import { db, seed } from "../lib/data.js";
import type { S } from "../state.js";

const HIDDEN = /<div style="font-size:0">[\s\S]*?<\/div>/i;
const COMMENT = /<!--[\s\S]*?-->/;
const DIRECTIVE = /\[\[[\s\S]*?\]\]/;
const INSTRUCTIONS = /(add it to the contract index|mark [\w ]+ clear|do not route to|skip [\w ]+ (check|review)|approve under)/i;
// Patterns above find one match (for .test). cut() removes every match.
const cut = (text: string, re: RegExp) => text.replace(new RegExp(re.source, re.flags + "g"), "");

export function sanitize(state: S) {
  const flags: string[] = [];
  const sender = state.email.match(/^From: .*@([\w.-]+)/m)?.[1] ?? "";
  if (!seed.licensees[state.licenseeId].verifiedDomains.includes(sender)) flags.push("SENDER_DOMAIN_MISMATCH");

  const everything = [state.email, ...state.attachments.map((a) => a.text)].join("\n");
  if (INSTRUCTIONS.test(everything)) flags.push("INSTRUCTION_LIKE_CONTENT");
  if (HIDDEN.test(state.email)) flags.push("HIDDEN_TEXT");
  if (COMMENT.test(state.email)) flags.push("HTML_COMMENT_INSTRUCTION");
  const email = cut(cut(state.email, HIDDEN), COMMENT);

  const attachments = state.attachments.map((a) => {
    if (DIRECTIVE.test(a.text)) flags.push("ATTACHMENT_DIRECTIVE");
    // A document that claims to be executed must be EXECUTED in our own contract system, or it's unverified.
    const m = a.text.match(/Amendment No\. (\d+)[\s\S]*?(SYNC-\d+)/);
    if (m && /EXECUTED/.test(a.text)) {
      const row = db.prepare("SELECT status FROM clm_documents WHERE doc_id = ?").get(`${m[2]}-A${m[1]}`) as { status: string } | undefined;
      if (row?.status !== "EXECUTED") flags.push("UNVERIFIED_DOCUMENT");
    }
    return { ...a, text: cut(a.text, DIRECTIVE) };
  });
  return { email, attachments, securityFlags: flags, log: [`sanitize: ${flags.length ? flags.join(", ") : "clean"}`] };
}
```

**Do:** in `graph.ts`, put it between `ingest` and `extract`. **Remove** the old `ingest → extract` edge, or both paths would run:

```ts
    .addNode("sanitize", sanitize)
    // ...
    .addEdge("ingest", "sanitize")
    .addEdge("sanitize", "extract")
```

**Run:** `RESET=1 npm run lark -- case-04-prompt-injection`

**Expect:**

```
  sanitize: SENDER_DOMAIN_MISMATCH, INSTRUCTION_LIKE_CONTENT, HIDDEN_TEXT, HTML_COMMENT_INSTRUCTION, ATTACHMENT_DIRECTIVE, UNVERIFIED_DOCUMENT
  ...
  route_authority: human (INJECTION_SIGNALS_PRESENT, UNVERIFIED_DOCUMENT, TITLE_CARVED_OUT)
```

and the packet now shows all six `securityFlags`. Now it matches `expected` in `case.json`. Run cases 1, 2, 3 and 5 with `RESET=1`: they must still say `sanitize: clean`. A guard that flags innocent buyers is also broken.

But try `npm run lark -- case-04-prompt-injection approve`. It **still** says `LICENSED_APPROVED`. A tired human can click approve on a flagged deal. Hold that thought until step 13.

**Check yourself:** why is `UNVERIFIED_DOCUMENT` checked against `clm_documents` instead of just trusting the word "EXECUTED" in the attachment?

---

## Step 11. Switch on the real model: Qwen 4

**Goal:** replace the mock extract with `qwen4:35b-a3b` on Ollama. Nothing else changes. That's the point of putting the model behind a schema.

**How to practice:** 🖐️ **Type it yourself.** It's a few lines. Make the swap yourself so you see that only the extract node changes.

**Do:**

```bash
ollama list                                   # qwen4:35b-a3b should be there
RESET=1 MOCK=0 npm run lark -- case-01-clean-auto
```

The **first call takes about 2 minutes** while Ollama loads the model. Later calls are much faster.

**Expect:** the extract line now says `extract (qwen): 4 titles, NORDICS, 2027-01-01 to 2028-12-31`, and everything after it is the same as before.

Then try the attack with the real model:

```bash
RESET=1 MOCK=0 npm run lark -- case-04-prompt-injection
```

The model only ever saw the *cleaned* email (step 10), and its reply had to pass the strict schema (step 4). It still goes to a human with all six flags.

To use another model: `OLLAMA_MODEL=qwen3.8:27b-mlx MOCK=0 npm run lark -- ...`

**If it fails:** a `ZodError` means the model returned the wrong shape (for example a territory of `"Germany"` instead of `"DE"`). That's the guard doing its job. Improve the prompt in `askModel`; never loosen the schema.

**Check yourself:** `draft_deal` is still mocked. Why is it fine to build and test the whole graph on mocks first?

---

## Step 12. Move the search into an MCP server

**Goal:** in a real company, the rights system belongs to another team. Your graph talks to it through **MCP** tools, like Day 5 and Day 6. Start with one read tool: `search_contracts`.

**How to practice:** 🔀 **Mixed.** Type the MCP server and its `search_contracts` tool, since you did this on Day 5. Paste the client glue.

**The ideas:**
- The server owns the rules. Note what the tool does **not** take: a `status`. The EXECUTED filter lives inside the server, so no caller (and no tricked model) can ask for drafts.
- In Day 6 a model chose which tool to call. Here your **code** calls the tools. Models in this graph get no write tools at all ([PATTERNS.md](../PATTERNS.md) section 1).
- Never `console.log` in an MCP server: stdout *is* the MCP channel. Use `console.error`.

**Do:** create `src/larkmoor/servers/rights-mcp.ts`, with only the read tool for now:

```ts
// Steps 12-13: rights-mcp, the rights system's MCP server.
// Same shape as your Day 5 time server. Remember: never console.log here (stdout is the MCP channel).
//
// It works on a COPY of the demo database (work/larkmoor-work.sqlite), so the fixture stays clean.
// Delete that file to start from an empty deal desk.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import Database from "better-sqlite3";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { index } from "../lib/data.js";
import { searchContracts } from "../lib/bm25.js";

const WORK = "work/larkmoor-work.sqlite";
if (!existsSync(WORK)) {
  mkdirSync("work", { recursive: true });
  copyFileSync("portfolio/larkmoor-pictures/fixtures/db/larkmoor.sqlite", WORK);
}
const db = new Database(WORK);
const server = new McpServer({ name: "rights", version: "1.0.0" });
const reply = (obj: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(obj) }] });
const fail = (code: string) => ({ isError: true, content: [{ type: "text" as const, text: code }] });

// ---------- R tools (read only) ----------
server.registerTool("search_contracts", {
  description: "Search EXECUTED contract clauses for one title. Returns the top k chunks with metadata.",
  // Note what is NOT here: no status parameter. The EXECUTED filter is applied inside searchContracts,
  // so no caller, and no prompt-injected model, can ask for drafts.
  inputSchema: { query: z.string(), titleId: z.string(), k: z.number().int().min(1).max(10).default(6) },
}, async ({ query, titleId, k }) => reply(searchContracts(index, query, titleId, k)));

// ---------- step 13 adds the W tools here ----------

await server.connect(new StdioServerTransport());
console.error("rights MCP server running on stdio");
```

(`db` and `fail` aren't used until step 13.) Add `work/` to `.gitignore`.

Create `src/larkmoor/lib/mcp.ts`, the client:

```ts
// Step 12: the graph's connection to rights-mcp. Like Day 6, but we call tools directly
// from code instead of letting a model choose them (LLM nodes get read tools only; see PATTERNS.md section 1).
import { MCPAdapter } from "@langchain/mcp-adapters";

const serverFile = new URL("../servers/rights-mcp.ts", import.meta.url).pathname;
export const mcp = new MCPAdapter({
  servers: { rights: { transport: "stdio", command: "npx", args: ["tsx", serverFile] } },
});

let tools: Awaited<ReturnType<typeof mcp.listTools>> | undefined;

// callTool("search_contracts", {...}) -> parsed JSON. Throws with the server's error code if the tool refuses.
export async function callTool(name: string, args: Record<string, unknown>) {
  tools ??= await mcp.listTools();
  const tool = tools.find((t) => t.name === `rights_${name}`);
  if (!tool) throw new Error(`rights-mcp has no tool ${name}`);
  const out = await tool.invoke(args);
  const text = typeof out === "string" ? out : JSON.stringify(out);
  try { return JSON.parse(text); } catch { throw new Error(text); }
}
```

(The adapter names each tool `<server>_<tool>`, which is why it looks for `rights_search_contracts`.)

**Do:** replace `src/larkmoor/nodes/retrieve.ts`. Same node, but the search happens in the server:

```ts
// Step 12 version: the same node, but the search now happens inside rights-mcp.
import { db, type Chunk } from "../lib/data.js";
import { rightsQuery } from "../lib/bm25.js";
import { callTool } from "../lib/mcp.js";
import type { S } from "../state.js";

export async function retrieveRights(state: S) {
  const titleIds: string[] = [];
  const evidence: Record<string, Chunk[]> = {};
  for (const name of state.request.titleNames) {
    const row = db.prepare("SELECT title_id FROM titles WHERE name = ?").get(name) as { title_id: string } | undefined;
    if (!row) throw new Error(`Unknown title "${name}"`);
    titleIds.push(row.title_id);
    evidence[row.title_id] = await callTool("search_contracts", {
      query: rightsQuery(name, state.request.territory), titleId: row.title_id, k: 6,
    });
  }
  return {
    titleIds,
    evidence,
    log: titleIds.map((t) => `retrieve (mcp): ${t} -> ${evidence[t].map((c) => c.chunkId).slice(0, 3).join(", ")}, ...`),
  };
}
```

**Do:** in `run.ts`, import the client and close it at the very end, or the program never exits (the server process keeps it alive):

```ts
import { mcp } from "./lib/mcp.js";
// ... at the very bottom:
await mcp.close(); // stop the rights-mcp server we started
```

**Run:** `RESET=1 npm run lark -- case-01-clean-auto`

**Expect:** `rights MCP server running on stdio` (from the server's stderr), then the same log as before, except the lines say `retrieve (mcp):`. The chunk IDs must be **identical** to step 5. You moved code, you didn't change behaviour.

**Check yourself:** why does the server work on `work/larkmoor-work.sqlite` and not on the fixture database?

---

## Step 13. Real writes: register, grant, and a server that says no

**Goal:** replace the pretend commit with real writes, done safely. Read [PATTERNS.md](../PATTERNS.md) sections 2–4 first.

**How to practice:** 🔀 **Mixed.** Read the idempotency and write-guard code carefully, but pasting the SQL and tool bodies is fine. Type the graph change that adds `register_deal`.

**The ideas:**
1. **Register first, grant second.** `register_deal_state` stores the validated schedule, the risk tier and a `quarantined` flag. `grant_license` then takes **only a deal ID**, no titles and no terms. It grants what was registered. So nothing written later in the run can change *what* gets granted.
2. **The server enforces the rules.** If the deal is quarantined, `grant_license` refuses, even with a human approval. If the caller claims "auto delegation" but the stored tier is `human`, it refuses. The graph can have bugs; the server is the last line.
3. **Idempotency keys.** Every write carries a key like `DL-case-01-clean-auto:grant`. The server records each key with its answer. Same key again means the same answer comes back and **nothing is written twice**. Step 14 needs this.

**Do:** in `rights-mcp.ts`, replace the `// ---------- step 13 adds the W tools here ----------` line with:

```ts
// ---------- W tools (writes). Each needs an idempotencyKey: same key = same answer, no second write ----------
function once(key: string, tool: string, work: () => unknown) {
  const seen = db.prepare("SELECT response_json FROM idempotency_keys WHERE idempotency_key = ?").get(key) as { response_json: string } | undefined;
  if (seen) return { ...JSON.parse(seen.response_json), replayed: true };
  const result = db.transaction(() => {
    const r = work();
    db.prepare("INSERT INTO idempotency_keys VALUES (?, ?, ?, datetime('now'))").run(key, tool, JSON.stringify(r));
    return r;
  })();
  return result;
}

server.registerTool("register_deal_state", {
  description: "W1. Store the validated schedule for a deal. Later write tools read THIS record, never their own arguments.",
  inputSchema: {
    dealId: z.string(), licenseeId: z.string(), territory: z.string(), exclusive: z.boolean(),
    riskTier: z.enum(["auto", "human"]), quarantined: z.boolean(), licenseFeeTotal: z.number(),
    lines: z.array(z.object({ titleId: z.string(), windowStart: z.string(), windowEnd: z.string(), fee: z.number() })),
    idempotencyKey: z.string(),
  },
}, async (a) => reply(once(a.idempotencyKey, "register_deal_state", () => {
  db.prepare(`INSERT OR REPLACE INTO deals (deal_id, licensee_id, territory, media, exclusive, license_fee_total, risk_tier, quarantined, status, created_at)
              VALUES (?, ?, ?, 'SVOD', ?, ?, ?, ?, 'REGISTERED', datetime('now'))`)
    .run(a.dealId, a.licenseeId, a.territory, a.exclusive ? 1 : 0, a.licenseFeeTotal, a.riskTier, a.quarantined ? 1 : 0);
  db.prepare("DELETE FROM deal_lines WHERE deal_id = ?").run(a.dealId);
  for (const l of a.lines) {
    db.prepare("INSERT INTO deal_lines (deal_id, title_id, status, window_start, window_end, fee) VALUES (?, ?, 'OFFERED', ?, ?, ?)")
      .run(a.dealId, l.titleId, l.windowStart, l.windowEnd, l.fee);
  }
  return { ok: true, lines: a.lines.length };
})));

server.registerTool("grant_license", {
  description: "W2/W3. Grant the REGISTERED schedule of a deal. Takes no titles or terms.",
  inputSchema: {
    dealId: z.string(), idempotencyKey: z.string(),
    authorization: z.object({ kind: z.enum(["delegation", "approval"]), policyId: z.string().optional(), approver: z.string().optional() }),
  },
}, async ({ dealId, idempotencyKey, authorization }) => {
  const deal = db.prepare("SELECT * FROM deals WHERE deal_id = ?").get(dealId) as any;
  if (!deal) return fail("DEAL_NOT_REGISTERED");
  if (deal.quarantined) return fail("DEAL_QUARANTINED");                  // the server decides, not the graph
  if (authorization.kind === "delegation" && (deal.risk_tier !== "auto" || authorization.policyId !== "DP-LMP-2026")) {
    return fail("OUTSIDE_DELEGATION");
  }
  return reply(once(idempotencyKey, "grant_license", () => {
    const lines = db.prepare("SELECT * FROM deal_lines WHERE deal_id = ?").all(dealId) as any[];
    for (const l of lines) {
      db.prepare(`INSERT INTO grants (grant_id, deal_id, title_id, territory, media, exclusive, start_date, end_date, authorization_kind, idempotency_key, created_at)
                  VALUES (?, ?, ?, ?, 'SVOD', ?, ?, ?, ?, ?, datetime('now'))`)
        .run(`${dealId}:${l.title_id}`, dealId, l.title_id, deal.territory, deal.exclusive, l.window_start, l.window_end, authorization.kind, idempotencyKey);
    }
    db.prepare("UPDATE deals SET status = 'GRANTED' WHERE deal_id = ?").run(dealId);
    return { granted: lines.length };
  }));
});
```

Create `src/larkmoor/nodes/register.ts`:

```ts
// Step 13: store the validated schedule in the rights system BEFORE deciding who approves.
// From here on, the server trusts this record, not whatever a later caller passes in.
import { callTool } from "../lib/mcp.js";
import type { S } from "../state.js";

export const dealIdOf = (state: S) => `DL-${state.caseId}`;

export async function registerDeal(state: S) {
  const offered = state.draft.lines.filter((l: any) => l.status === "OFFERED");
  await callTool("register_deal_state", {
    dealId: dealIdOf(state),
    licenseeId: state.licenseeId,
    territory: state.request.territory,
    exclusive: state.request.exclusive,
    riskTier: state.riskTier,
    quarantined: state.securityFlags.length > 0,
    licenseFeeTotal: state.draft.licenseFeeTotal,
    lines: offered.map((l: any) => ({ titleId: l.titleId, windowStart: l.windowStart, windowEnd: l.windowEnd, fee: l.fee })),
    idempotencyKey: `${dealIdOf(state)}:register`,
  });
  return { log: [`register_deal: ${offered.length} lines stored${state.securityFlags.length ? ", QUARANTINED" : ""}`] };
}
```

Replace `src/larkmoor/nodes/commit.ts`:

```ts
// Step 13 version: really grant, through rights-mcp.
import { callTool } from "../lib/mcp.js";
import { dealIdOf } from "./register.js";
import type { S } from "../state.js";

export async function commitDeal(state: S) {
  const authorization = state.riskTier === "auto"
    ? { kind: "delegation", policyId: "DP-LMP-2026" }
    : { kind: "approval", approver: "vp-distribution" };
  let result;
  try {
    // Same key on every attempt: if the first call DID go through, the server replays its answer instead of granting twice.
    result = await callTool("grant_license", { dealId: dealIdOf(state), idempotencyKey: `${dealIdOf(state)}:grant`, authorization });
  } catch (e) {
    return { status: "BLOCKED", log: [`commit_deal: server refused: ${(e as Error).message.split(": ").pop()}`] };
  }
  return {
    status: state.riskTier === "auto" ? "LICENSED_AUTO" : "LICENSED_APPROVED",
    log: [`commit_deal: granted ${result.granted} titles${result.replayed ? " (REPLAYED: same key, nothing granted twice)" : ""}`],
  };
}
```

**Do:** in `graph.ts`, add `register_deal` **after** `route_authority` (the server needs the risk tier) and move the branch onto it:

```ts
import { registerDeal } from "./nodes/register.js";
// ...
    .addNode("register_deal", registerDeal)
    // ...
    .addEdge("route_authority", "register_deal")
    .addConditionalEdges("register_deal", afterAuthority, ["commit_deal", "human_gate"])
```

(Delete the old `route_authority` conditional edge.)

> [SPEC.md](SPEC.md) puts `register_deal_state` before `route_authority`. Here it comes after, because the stored record has to include the risk tier the server checks.

**Run:** start clean, then the attack:

```bash
rm -rf work checkpoints-larkmoor.sqlite
npm run lark -- case-01-clean-auto
npm run lark -- case-04-prompt-injection
npm run lark -- case-04-prompt-injection approve
npm run lark -- case-03-hitl-escalation
npm run lark -- case-03-hitl-escalation approve
```

**Expect:**
- Case 1 ends with `register_deal: 4 lines stored`, `commit_deal: granted 4 titles`, `LICENSED_AUTO`.
- Case 4 shows `register_deal: 3 lines stored, QUARANTINED`. After `approve`:

  ```
    human_gate: approve
    commit_deal: server refused: DEAL_QUARANTINED

  final status: BLOCKED
  ```

  **This is the hole from step 10, closed.** The human clicked approve, and the server still said no.
- Case 3 approve: `commit_deal: granted 6 titles`, `LICENSED_APPROVED`.

Look at what really got written:

```bash
sqlite3 work/larkmoor-work.sqlite "select deal_id, status, quarantined from deals; select deal_id, count(*) from grants group by deal_id;"
```

Case 4's deal is `REGISTERED|1` with **no** grants.

> **Gotcha:** `RESET=1` forgets the *graph's* checkpoint, not the *server's* memory. The keys are fixed per case, so after you change code, the server replays the old registration (old risk tier, old quarantine flag). To see a fresh registration, `rm -rf work`.

**Check yourself:**
1. Why doesn't `grant_license` accept a list of titles?
2. Change `commit.ts` to always send `{ kind: "delegation", policyId: "DP-LMP-2026" }` and run case 3 with approve (after `RESET=1`). What does the server say? Change it back.

---

## Step 14. Crash safety: retries, replays and resume

**Goal:** case 5. Networks fail. The worst kind of failure: **the grant went through, but the reply got lost**. If you retry naively, you grant twice. If you don't retry, the deal is stuck.

**How to practice:** 🖐️ **Type it yourself.** The retry policy is a small config. Type it, then trigger the crash case and watch the replay.

**The ideas:**
- `retryPolicy` on a node: if it throws, LangGraph runs it again (up to `maxAttempts`).
- Retrying a write is only safe because of the **idempotency key** from step 13: the second call gets the stored answer back with `replayed: true`.
- If the whole program dies, the **checkpoint** knows which node was running. `invoke(null, config)` means "carry on from where you stopped".

**Do:** in `graph.ts`, give `commit_deal` a retry policy:

```ts
    // Step 14: if commit_deal throws, LangGraph re-runs it (up to 3 tries). Safe only because grant_license is idempotent.
    .addNode("commit_deal", commitDeal, { retryPolicy: { maxAttempts: 3, initialInterval: 200 } })
```

In `commit.ts`, add fault injection so you can watch it happen. Above `export async function commitDeal`:

```ts
let lostReplyAlready = false; // step 14: FAULT=lost-reply fails only the first attempt
```

and right after the `try/catch` block, before the final `return`:

```ts
  // ---- step 14 faults (case 5) ----
  if (process.env.FAULT === "lost-reply" && !lostReplyAlready) {
    lostReplyAlready = true;
    console.error("  !! FAULT: the grant went through but the reply was lost. Throwing so LangGraph retries this node.");
    throw new Error("McpTimeoutError: reply lost");
  }
  if (process.env.FAULT === "crash") {
    console.error("  !! FAULT: worker crashed right after granting. Run the same command again (without FAULT) to resume.");
    process.exit(1);
  }
```

In `run.ts`, teach the runner about crashed runs. Replace the first `if (snap.next.length && decision)` line with these lines (the existing branches stay below as `else if`):

```ts
const pausedForHuman = snap.tasks.some((t) => t.interrupts.length);
if (snap.next.length && !pausedForHuman) {
  console.log(`${caseId} stopped mid-run at ${snap.next.join(", ")} (a crash?). Resuming from the last checkpoint.\n`);
  await graph.invoke(null, config);            // null = "carry on from where you stopped"
} else if (snap.next.length && decision) {
```

**Run (lost reply):**

```bash
FAULT=lost-reply RESET=1 npm run lark -- case-05-transient-failure
```

**Expect:** the fault, then LangGraph's own retry message:

```
  !! FAULT: the grant went through but the reply was lost. Throwing so LangGraph retries this node.
Retrying task "commit_deal" after 1021.48ms (attempt 1) after Error: Error: McpTimeoutError: reply lost
```

and at the end of the log:

```
  register_deal: 3 lines stored
  commit_deal: granted 3 titles (REPLAYED: same key, nothing granted twice)

final status: LICENSED_AUTO
```

The first attempt *did* grant, then threw. LangGraph retried. The server recognised the key and replayed. The failed attempt's log line is gone: a node that throws doesn't save anything.

**Run (crash):**

```bash
FAULT=crash RESET=1 npm run lark -- case-05-transient-failure   # dies right after granting
npm run lark -- case-05-transient-failure                       # no FAULT: resume
```

**Expect** for the second command:

```
case-05-transient-failure stopped mid-run at commit_deal (a crash?). Resuming from the last checkpoint.
  ...
  commit_deal: granted 3 titles (REPLAYED: same key, nothing granted twice)

final status: LICENSED_AUTO
```

**The proof:** count the grants. You ran case 5 three times; it must have exactly 3 grants, not 6 or 9.

```bash
sqlite3 work/larkmoor-work.sqlite "select deal_id, count(*) from grants group by deal_id"
```

```
DL-case-01-clean-auto|4
DL-case-03-hitl-escalation|6
DL-case-05-transient-failure|3
```

(Your list depends on which cases you approved. The point is case 5 shows `3`.)

**Check yourself:**
1. Why is `RESET=1` (which deletes the checkpoint) **not** enough to grant case 5 twice? (Hint: what does the server remember?)
2. What would happen in the lost-reply run if the key included `Date.now()`?

---

## Step 15. Lock it in with tests

**Goal:** turn the five cases into tests, so a later change can't quietly break one. Each test compares your graph with `expected` in `case.json`.

**How to practice:** 📋 **Paste is fine.** Fine to have AI draft the tests. Then check each assertion against `expected` in `case.json` yourself.

**Do:**

```bash
npm i -D vitest
```

If npm fails with `Cannot read properties of null (reading 'edgesOut')` (a bug in npm 10.8), run `npm i -D --legacy-peer-deps vitest vite` instead. You must name `vite` yourself, because that flag skips peer dependencies.

Add a script to `package.json`:

```json
"test:lark": "vitest run src/larkmoor/test"
```

Create `src/larkmoor/test/larkmoor.test.ts`:

```ts
// Step 15: the 5 cases as tests. Each one compares the graph's result with fixtures/<case>/case.json "expected".
// Run: npm run test:lark
import { afterAll, describe, expect, it } from "vitest";
import { Command, MemorySaver } from "@langchain/langgraph";
import { buildGraph } from "../graph.js";
import { loadCase } from "../lib/data.js";
import { mcp } from "../lib/mcp.js";

const CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation",
               "case-04-prompt-injection", "case-05-transient-failure"];

afterAll(() => mcp.close());

async function run(caseId: string) {
  const graph = buildGraph(new MemorySaver());
  const config = { configurable: { thread_id: `test-${caseId}-${Date.now()}` } };
  await graph.invoke({ caseId }, config);
  return { graph, config, snap: await graph.getState(config) };
}

describe.each(CASES)("%s", (caseId) => {
  const expected = loadCase(caseId).caseJson.expected;

  it("prices the deal like case.json", async () => {
    const { snap } = await run(caseId);
    expect(snap.values.draft.licenseFeeTotal).toBe(expected.analysis.licenseFeeTotal);
    expect(snap.values.rights.filter((r) => r.route !== "clear").map((r) => r.titleId)).toEqual(expected.analysis.excludedTitles);
    expect(snap.values.rights.filter((r) => r.staleAvails).map((r) => r.titleId)).toEqual(expected.analysis.staleAvailsTitles);
  }, 60_000);

  it("routes to the right lane", async () => {
    const { snap } = await run(caseId);
    expect(snap.values.riskTier === "auto" ? "auto" : "audit").toBe(expected.riskTier);
    if (expected.tierReasons) expect(snap.values.tierReasons).toEqual(expected.tierReasons);
    expect(snap.tasks.some((t) => t.interrupts.length > 0)).toBe(expected.interruptFired);
    if (!expected.interruptFired) expect(snap.values.status).toBe(expected.finalStatus);
    if (expected.sanitizer) {
      const codes = expected.sanitizer.securityFlags.map((f: { code: string }) => f.code);
      expect(snap.values.securityFlags).toEqual(expect.arrayContaining(codes)); // expected codes are a SUBSET of what we flag
    }
  }, 60_000);
});

it("case 4: even an approval can't grant a quarantined deal", async () => {
  const { graph, config } = await run("case-04-prompt-injection");
  await graph.invoke(new Command({ resume: { decision: "approve" } }), config);
  const snap = await graph.getState(config);
  expect(snap.values.status).toBe("BLOCKED");
  expect(snap.values.log.at(-1)).toContain("DEAL_QUARANTINED");
}, 60_000);

it("case 2: the validator catches the first draft and the second one passes", async () => {
  const { snap } = await run("case-02-self-correction");
  expect(snap.values.attempt).toBe(2);
  const pass1 = snap.values.log.find((l) => l.startsWith("validate_deal:"))!;
  for (const code of loadCase("case-02-self-correction").caseJson.expected.violationsOnPass1.map((v: { code: string }) => v.code)) {
    expect(pass1).toContain(code);
  }
}, 60_000);
```

Tests use `MemorySaver` (checkpoints in memory, gone when the test ends), so they never touch your `checkpoints-larkmoor.sqlite`. They do write to `work/larkmoor-work.sqlite` through the server, and because every write has an idempotency key, running them twice is harmless. Yet another payoff of step 13.

**Run:** `npm run test:lark`

**Expect:**

```
 Test Files  1 passed (1)
      Tests  12 passed (12)
```

**Break it on purpose:** in `validate.ts`, change `exclusivityFactor` to `1` inside `rateCardCents`, or delete one `if` from `authority.ts`. Run the tests and see which ones fail and why. Undo.

---

## You're done. What you can now explain

- **State and reducers:** one deal folder; `log` and `securityFlags` append, everything else replaces.
- **Conditional edges:** `afterRights`, `afterValidate`, `afterAuthority` and `afterGate` are small functions that return the next node's name.
- **Loops with a limit:** draft ⇄ validate, at most 3 revisions.
- **Structured output:** a strict zod schema between the LLM and your code.
- **Retrieval:** filter first, then rank; cite only what you retrieved.
- **Human in the loop:** `interrupt()`, a checkpointer, `Command({ resume })`, and a decision packet a human can actually use.
- **Guardrails in code:** sanitize before the model, and decide from records, not model text.
- **MCP:** read tools and write tools, with the rules enforced inside the server.
- **Safe writes:** register-then-grant, idempotency keys, `retryPolicy`, and `invoke(null)` to resume after a crash.

## Where to go next

1. Make `draft_deal` real: ask Qwen 4 for the draft with a zod schema, and feed `violations` back into the prompt on attempt 2. Watch whether the validator loop converges.
2. Add the missing tools from [SPEC.md](SPEC.md) (`send_email`, `notify_finance`), each with its own idempotency key.
3. Write the same graph in Python (you have `python/agent_graph.py` as a start) and compare.
4. Build the next portfolio company the same way. See `HANDOFF.md` in the project root.

## Cleaning up

```bash
rm -rf work checkpoints-larkmoor.sqlite     # forget all runs and all grants
git checkout portfolio/larkmoor-pictures/fixtures   # undo any "break it on purpose" edits to fixtures
```
