# Creating the "baby steps" LangGraph guide for a portfolio company

This is a playbook. Give it to an AI coding session along with one company name. The session should come back with `portfolio/<company>/LEARN-LANGGRAPH.md`: a step-by-step guide that teaches LangGraph by building that company's agent, one small piece at a time.

**The finished example:** [portfolio/larkmoor-pictures/LEARN-LANGGRAPH.md](portfolio/larkmoor-pictures/LEARN-LANGGRAPH.md). Read it before anything else. The new guide should feel like the same course with a different company.

**Status (2026-12-10)**

| Company | Demo assets ([CreateDemoAssets.md](CreateDemoAssets.md)) | Baby-steps guide |
|---|---|---|
| larkmoor-pictures | done | done |
| kestrel-dubworks | not yet | not yet |
| brackwater-specialty | done | done |
| tallowmere-property | not yet | not yet |
| fellwright-quist | done | done |
| corvane-cold-chain | done | done |
| thistlecombe-bank | not yet | not yet |
| wrenfield-health | done | done |

Update this table when you finish one.

---

## 1. Paste this into a new AI session

> Read `CreateBabySteps.md` in the project root and follow it to create the baby-steps guide for **`<company-folder-name>`**. The finished example is `portfolio/larkmoor-pictures/LEARN-LANGGRAPH.md`. Build and run all the code before you write the guide. Every "Expect" block must be real output. Don't commit, and don't change `package.json` or the fixtures; leave those changes to me as steps in the guide. My local model is `qwen4:35b-a3b` on Ollama.

---

## 2. What the guide is (and who it's for)

- **The reader** is the project owner, learning LangGraph. They've done Days 1–6 in `src/`:
  - `first-graph.ts`: nodes, edges, state
  - `retry-graph.ts`: branching and a retry loop
  - `approval-graph.ts`: checkpoints and `interrupt()`
  - `time-server.ts`: an MCP server
  - `agent-graph.ts`: a graph that calls MCP tools
- **The reader types the code themselves.** The guide gives them every file in full, in the order they need it. It's not a tour of finished code.
- **Every step leaves a graph that runs.** They run it, compare with the **Expect** block, and answer the **Check yourself** questions.
- **Every Expect block is real output** from code you ran. Never write an output from what you think the code will print.

---

## 3. Rules (keep these, they're why Larkmoor worked)

1. **Build first, write second.** Write all the code and run it in a scratch folder. Only then write the guide, and copy code *from* the scratch folder *into* the guide. Never the other way round.
2. **One new idea per step.** A step adds one node, one edge type, or one concept. If a step needs two new ideas, split it.
3. **Runnable at every step.** When a node's next node doesn't exist yet, use a **path map** that sends that answer to `END`, e.g. `addConditionalEdges("x", afterX, { real_node: "real_node", future_node: END })`. Later steps replace it with the plain list.
4. **Mocks first, real model later.** Every fixture `case.json` has `mockLlm` replies. Build the whole graph on mocks (`MOCK` on by default), and switch one node to the real model in a single late step. Default model: `qwen4:35b-a3b`, overridable with `OLLAMA_MODEL`.
5. **Show the hole before the fix.** For the guardrail and the safe-write steps, first let the learner watch the attack succeed (Larkmoor: approving case 4 "grants" it). Then add the fix and run the same command again.
6. **Decisions come from code and records, never from LLM text.** Validators, routers and authority checks are plain code. The model extracts and drafts; it never decides.
7. **Don't touch the company's frozen files.** Fixtures, `SPEC.md` and the demo assets are read-only. "Break it on purpose" exercises that edit a fixture must say how to undo it (`git checkout portfolio/<company>/fixtures`).
8. **Leave project setup to the learner.** Don't edit `package.json`, `.gitignore` or `node_modules` yourself. The guide tells the learner to add the `npm` script, the dependencies and the `.gitignore` lines.
9. **Tag every step with how to practice it.** Under each **Goal**, add a `**How to practice:**` line using one of four tags: 🖐️ **Type it yourself** (core LangGraph: state, nodes, conditional edges, `interrupt()`, retry policy), 🔀 **Mixed** (type the graph wiring, paste helper code), 📋 **Paste is fine** (plain business logic, search math, tests) or 👀 **Just read**. Put the legend table above "Rules for every step". Copy the wording from Larkmoor's guide and change it only where the step differs.
10. **If a later step shows a file as a `diff`, name the file in the sentence before it** (for example "In `graph.ts`, add the retry policy:"), and show whole files with "Create `src/<co>/...ts`:" or "Replace `src/<co>/...ts`:". The walkthrough's `replay-lesson.mjs` rebuilds every file by replaying the lesson in order and fails on a block it can't place. Generate the guide from the real scratch files (Corvane's did: code blocks and diffs are copied by a script, so they can't drift), then run the replay against the scratch folder and fix any file that differs.
11. **Clean up and don't commit.** Delete every scratch folder and run file when you're done. Commit only if the owner asks.

---

## 4. The process

### Phase A: read (no code)

Read these, in this order:

1. `portfolio/larkmoor-pictures/LEARN-LANGGRAPH.md`: the target shape.
2. `portfolio/<company>/KIDS.md`, then `SPEC.md` (all of it). Note:
   - the nodes;
   - the two conditional branches;
   - the self-correction loop and its cap;
   - the `interrupt()` gate;
   - the MCP servers and their read/write tools;
   - the irreversible action.
3. `portfolio/PATTERNS.md`: write classes, idempotency, approval tokens, the fault harness.
4. All five `portfolio/<company>/fixtures/case-0X/case.json` files. In each one, `mockLlm` shows what each LLM node returns, and `expected` is what your graph must produce. Also read `fixtures/seed.json`.
5. The Day 1–6 files in `src/`, `package.json` and `tsconfig.json`, so the guide matches the reader's style and setup.
6. [CreateDemoAssets.md](CreateDemoAssets.md) and the company's `ASSETS.md`, if it exists.

**Check: are the demo assets built?** Look for `fixtures/db/*.sqlite` and similar. Larkmoor's guide reads a SQLite database and a chunk index.
- **If the assets exist,** use them the way Larkmoor did, and link them from the guide: open them in Step 0, and in each step that uses a document add a short **See it in the files** box (see Wrenfield's guide). Say which files the code reads and which are only for the reader.
- **If not,** either build them first by following CreateDemoAssets.md (better), or read `seed.json` directly. If you read `seed.json`, say so at the top of the guide, and keep the data access in one `lib/data.ts` file so it's easy to switch later.

### Phase B: plan the steps

Map the company's graph onto the standard course in section 5. Write the plan as a short table (step → node or concept → which case shows it best) and check it against `SPEC.md` before you write code.

**Simplify for learning, and say so in the guide.**
- Larkmoor's SPEC has three MCP servers. The guide uses one server with one read tool and two write tools.
- Larkmoor's SPEC registers the deal before `route_authority`. The guide registers it after, because the server checks the stored risk tier. The guide has a note saying so.

Every simplification gets a one-line note in the guide.

### Phase C: build the final code in a scratch folder

- Write the code in `.verify-<company>/`, laid out exactly like the guide's `src/<company>/`: `lib/`, `nodes/`, `servers/`, `state.ts`, `graph.ts`, `run.ts`, `test/`. Run it with `npx tsx .verify-<company>/run.ts <case>` from the project root.
- Before you add MCP, copy the mock-only version (pretend commit, direct tool calls) to `.verify-<company>-phase1/`. The guide's early steps use that version.
- Run every case and compare it with `expected`: tier and reasons, interrupt fired, final status, amounts, flags, violations on pass 1. Fix the **code** until it matches. The fixtures are the truth; if one looks wrong, stop and tell the owner instead of changing it.

### Phase D: verify the steps the way the learner will meet them

The final code passing is not enough. Larkmoor's guide had a bug that only showed up on a fresh checkout.

- **Build each in-between step** the way the guide describes it: path maps to `END`, the simple `run.ts`, no sanitize node yet, and so on. Run it, and save the output for its Expect block.
- **Run the human-gate paths:** pause, run again with no decision, `counter_offer`, `reject`, "already finished", and `RESET=1`.
- **Run `RESET=1` on a brand-new checkpoint file** (delete it first). See gotcha 1.
- **Run the faults:** `FAULT=lost-reply` and `FAULT=crash` followed by a resume. Then count the irreversible writes in the work database. Each must happen exactly once.
- **Run the tests** with Vitest. Run them twice, because the second run must also pass.
- **Run the real model** (`MOCK=0`) on at least the clean case and the injection case.
- **Typecheck the app code:** `npx tsc` with a temporary tsconfig that includes `.verify-<company>/`, then delete that tsconfig.

### Phase E: write the guide

Use the skeleton in section 5 and the step template in section 6. Copy code from the scratch folder, and outputs from your runs. After you write it, scan every code block in the guide against the scratch files. A step that says "change X to Y" must match exactly what you ran.

### Phase F: clean up and report

- Delete `.verify-*`, `work/`, `checkpoints-<company>.sqlite`, `diagrams/<company>-graph.md`, temporary tsconfigs, and anything the runs wrote to the project root.
- Run `git status` and make sure the only new file is the guide (plus whatever was already untracked before you started).
- Update the status table at the top of this file.
- Tell the owner:
  - where the guide is;
  - what they'll change while following it (scripts, dependencies, `.gitignore`);
  - any bugs you found and fixed along the way;
  - anything you couldn't verify.

---

## 5. The standard course (Larkmoor's 16 steps, made general)

Keep this order. Rename the nodes to the company's. Every company in `portfolio/` has the same mechanics (see `portfolio/README.md`), so every row applies. Only the details change.

| Step | Builds | LangGraph idea it teaches | Larkmoor example |
|---|---|---|---|
| 0 | Nothing. Read `KIDS.md`, open the demo assets, table of the 5 cases | Know the right answers first | explorer.html, `case.json` `expected` |
| 1 | Nothing. Draw the graph on paper | The whole shape before the parts | ASCII diagram |
| 2 | `lib/data.ts` | Plumbing, no LangGraph | seed, `loadCase`, SQLite, chunk index |
| 3 | `state.ts`, first node, `graph.ts`, simple `run.ts`, `npm` script | State, reducers (`log` appends), START/END | `ingest` |
| 4 | Extract node with a strict zod schema, mock reply | Structured output; never trust the shape | `extract` |
| 5 | The first read tool, called directly | Deterministic tools; filter first | BM25 `retrieve_rights` (RAG). For non-RAG companies: the lookup the SPEC calls first |

At Step 5, add a short **RAG note** under the heading (a blockquote, no code fence). If the step retrieves, say what it filters on, that BM25 is keyword-only if so, and link `portfolio/LEARN-RAG.md` and `portfolio/rag-lab/`. If it is a lookup by key, say that it isn't RAG on purpose, name the company's prose documents that RAG would search, and say where it would plug in. Don't claim embeddings, a vector store or a reranker the code doesn't have.
| 6 | First conditional branch | `addConditionalEdges`, path map to `END` | `rights_route` → `record_carveouts` |
| 7 | Drafter (mock) + validator loop with a cap | Loops are back-edges with a counter; generator + checker | `draft_deal` ⇄ `validate_deal` |
| 8 | Authority router + pretend commit | Policy as code; named reasons | `route_authority` |
| 9 | Human gate, SQLite checkpointer, full `run.ts` | `interrupt()`, `Command({ resume })`, thread ID, node re-runs on resume | `human_gate`, counter-offer loop |
| 10 | Sanitizer before the LLM. Show the hole first | Guardrails in code | `sanitize` (case 4) |
| 11 | Real model for extract (`MOCK=0`) | Swap the model behind the schema | Qwen 4 |
| 12 | MCP server with the read tool; client `lib/mcp.ts` | MCP; the server owns the rules | `rights-mcp` `search_contracts` |
| 13 | Register, then write tools with idempotency keys; the server refuses | Register-then-commit; server-side enforcement | `register_deal_state`, `grant_license`, `DEAL_QUARANTINED` |
| 14 | `retryPolicy`, `FAULT=lost-reply`, `FAULT=crash` + resume | Retries are safe only with idempotency; `invoke(null)` resumes | case 5, grant count check |
| 15 | Vitest tests for all 5 cases against `expected` | Lock it in | 12 tests |
| — | "You're done" list, "Where to go next", "Cleaning up" | | |

### Part 2: the platform steps (after Step 15)

Brackwater, Corvane, Fellwright and Larkmoor have these as Steps 16–21. Wrenfield teaches the same ideas as Steps 26–32 and explains them in more depth. The graph doesn't change.

| Step | Builds | Idea it teaches |
|---|---|---|
| 16 | `brief/AGENTS.md`, one `SKILL.md`, `lib/briefing.ts`, `brief.ts` | A read-only review assistant beside the graph: `createAgent`, middleware, then `createDeepAgent` |
| 17 | Nothing (read) | What the agent can reach; sandboxes; long context |
| 18 | `serve.ts`, `auth.ts`, `<company>.langgraph.json`, `client.ts` | Agent Server, authentication, authorization |
| 19 | `lib/tracing.ts`, `trace.ts` | Traces, threads, feedback, default-deny scrubbing |
| 20 | `lib/judge.ts`, `judge-check.ts`, `experiment.ts` | Dataset, experiment, code evaluators, a checked judge |
| 21 | Nothing (screens) | Online evaluators and alerts |

Rules for Part 2:
- **Free plan only.** Label anything paid as "just read". Never ask for a payment card.
- **The agent never decides.** Its tools are read-only, take no record IDs (or only this case's), and its note never goes into the graph's state.
- **Code labels a note written without any tool** as `[UNCHECKED]`.
- **`auth.ts` must allow only `resume` inside `command`.** `goto` and `update` skip the human gate. Also: only the approver resumes, a new run accepts only `caseId`, and saved state can't be edited.
- **Sign with the signed-in identity** where the resume carries an approver name.
- **Server thread IDs are random.** Check that no tool or token assumes the thread ID is the case ID.
- **Traces:** hide every string unless its field is on a short list, then search what was sent for the fixtures' names and emails. Online evaluators may read only fields on that list, numbers or array lengths.
- **Say what wasn't run.** If there is no LangSmith key, test against a local stand-in server and say so in the step.

**Which case shows what.** In every company:
- case 1: the clean auto path;
- case 2: the validator loop;
- case 3: the human gate;
- case 4: the guardrails and the server refusing;
- case 5: retry and resume.

Each step's **Run** should use the case that shows its idea best.

---

## 6. The step template

Every step uses these parts, in this order. Leave out any that don't apply.

```markdown
## Step N. <Short name>: <what it does in plain words>

**Goal:** one or two sentences.

**How to practice:** one tag from rule 9 plus a sentence on what to type and what to paste.

**The idea:** the LangGraph or safety concept, in 2–4 short bullets or sentences. Link PATTERNS.md sections where relevant.

**Do:** create `src/<company>/...` (full file in a code block, with comments written for a learner),
or the exact lines to add or remove in `graph.ts`. Say what to delete, too.

**Run:** the exact command.

**Expect:** real output, trimmed to the new lines. Say what to notice.

**Break it on purpose:** (optional) one small edit that shows why the code is there, and how to undo it.

**Check yourself:** 1–3 questions whose answers are in the step.
```

**Writing style.** Short sentences. Explain each new word the first time it appears. Code comments say *why*, not *what*. Use numbered steps and one `npm run` command per action, like the Day 1–6 files. Tie each step back to the Day it builds on ("same as your Day 4 lesson").

---

## 7. Technical gotchas (all hit while building Larkmoor)

1. **`RESET=1` on a new checkpoint file crashes** with `no such table: checkpoints`. `SqliteSaver` creates its tables on first use, so `deleteThread` must come after a `getState`:

   ```ts
   let snap = await graph.getState(config);       // the first read also creates the checkpoint tables
   if (process.env.RESET) {
     await checkpointer.deleteThread(caseId);
     snap = await graph.getState(config);
   }
   ```

2. **Imports end in `.js`** (`"module": "NodeNext"`), even for `.ts` files. `tsx` runs without type-checking.
3. **`better-sqlite3`** is installed only as a dependency of `@langchain/langgraph-checkpoint-sqlite`, and it has no types. The guide's step 2 tells the learner to run `npm i better-sqlite3` and `npm i -D @types/better-sqlite3`.
4. **npm 10.8 `edgesOut` crash.** It happens when installing Vitest into an empty folder, or via `npx vitest` in this repo. Inside the repo, `npm i -D vitest` works. Fallback: `npm i -D --legacy-peer-deps vitest vite` (name `vite` yourself, because that flag skips peer dependencies). To run tests in your scratch folder without touching `package.json`:
   - install Vitest and Vite in the session scratchpad;
   - symlink `<scratch>/node_modules/vitest` into `node_modules/vitest` for the run;
   - remove the symlink afterwards.
5. **Regexes with the `g` flag remember their position** between `.test()` calls. Use patterns without `g` for `.test()`, and a `cut()` helper that adds `g` for `.replace()`.
6. **Sort ties by `<`, not `localeCompare`,** so the order matches the Python and JS versions of the same code.
7. **An MCP server must never `console.log`.** stdout is the protocol channel; use `console.error`. Call `await mcp.close()` at the end of `run.ts`, or the program never exits.
8. **`@langchain/mcp-adapters` prefixes tool names** with the server name (`rights_search_contracts`). A tool that returns `isError` throws in the client; put the server's error code in the message.
9. **A node that throws saves nothing.** Under `retryPolicy`, the failed attempt's log line disappears. Mention this in the retry step, so the learner isn't surprised.
10. **Fixed idempotency keys outlive `RESET=1`.** The server remembers them in `work/<company>-work.sqlite`. After changing code, the learner must `rm -rf work` to see a fresh registration. Put this note in the write-tools step.
11. **Write tools take IDs, not terms.** `grant_license` takes a deal ID and grants what was registered. Register after `route_authority` if the server's checks need the risk tier.
12. **The work database is a copy.** The MCP server copies the fixture database to `work/` on first start, so runs never change the fixtures.
13. **Qwen 4's first call takes about 2 minutes** (model load). Say so in the real-model step. A `ZodError` there means the prompt needs work, not the schema.
14. **Your harness can leave stray files.** After a run, check `git status` for files in the project root (Larkmoor left a stray `graph.ts` and a `.playwright-mcp/` folder).

---

## 8. Done checklist

- [ ] `portfolio/<company>/LEARN-LANGGRAPH.md` exists and follows sections 5 and 6.
- [ ] Every step has a **How to practice** tag and the legend sits above the rules.
- [ ] Every code block matches the scratch code that was run, including the in-between versions of `graph.ts` and `run.ts`.
- [ ] Every Expect block is real output.
- [ ] All 5 cases match `case.json` `expected`, and the tests pass twice in a row.
- [ ] Human-gate resume paths, `RESET=1` on a fresh file, both faults and the exactly-once write count were all checked.
- [ ] `MOCK=0` with `qwen4:35b-a3b` was tried on the clean and injection cases, or the guide says it wasn't.
- [ ] Each simplification from `SPEC.md` has a one-line note in the guide.
- [ ] Scratch folders, work databases, checkpoint files and stray files are deleted. `git status` shows only the new guide.
- [ ] The status table at the top of this file is updated.
- [ ] Nothing was committed (unless the owner asked).
