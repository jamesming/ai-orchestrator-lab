# Creating the graph step-through page and videos for a portfolio company

This is a playbook. Give it to an AI coding session along with one company name. The session should come back with a clickable page and two videos that explain that company's LangGraph agent, built the same way as the finished ones.

**Finished examples (open both before you start):**

- [brackwater-specialty/graph-steps.html](brackwater-specialty/graph-steps.html)
- [wrenfield-health/graph-steps.html](wrenfield-health/graph-steps.html)

**Status (2026-12-11)**

| Company | Lesson (`LEARN-LANGGRAPH.md`) | Page and videos |
|---|---|---|
| brackwater-specialty | done | done |
| wrenfield-health | done | done |
| larkmoor-pictures | done | done |
| fellwright-quist | done | done (page, two videos, `DATA-FLOW.md`, `STATE-DIAGRAM.md`, plus `desk.html` and `cheat-sheet.pdf`) |
| corvane-cold-chain | done | done (page, two videos, `DATA-FLOW.md`, `STATE-DIAGRAM.md`, plus `desk.html` and `cheat-sheet.pdf`) |
| kestrel-dubworks | not yet | not yet |
| tallowmere-property | not yet | not yet |
| thistlecombe-bank | not yet | not yet |

Update this table when you finish one.

---

## 1. Paste this into a new AI session

> Read `portfolio/CreateWalkthroughs.md` and follow it to create the step-through page and videos for **`<company-folder-name>`**. The finished examples are Brackwater and Wrenfield. Don't commit, don't change the fixtures, and don't change the root `package.json`. Check everything in a real browser before you tell me it's done.

---

## 2. Before you start

The company needs these. If one is missing, stop and say so.

| Needed | Made by |
|---|---|
| `fixtures/` and `expected-outputs/` | [CreateDemoAssets.md](../CreateDemoAssets.md) |
| `LEARN-LANGGRAPH.md`, built from code that was actually run | [CreateBabySteps.md](../CreateBabySteps.md) |
| `DATA-FLOW.md` and `STATE-DIAGRAM.md` | Section 8 below, if missing |

---

## 3. What to deliver

All in the company's own folder:

| File | What it is |
|---|---|
| `graph-steps.html` | One self-contained page. Opens by double-click, with no server |
| `graph-walkthrough.mp4` | The diagram and graph code as a video, about 60 seconds |
| `approval-walkthrough.mp4` | One case's human-approval flow as a video, about 50 seconds |

Pick the case that stops for a person (normally `case-03-hitl-escalation`).

### The page: what I asked for

**Start with what wakes the graph.** A graph never starts itself, so a walkthrough that opens at START skips half the story. Put the trigger in front of START as real steps (an email arrives, a server alert fires, a scheduler ticks, a request comes in): what happened in the world, what received it, what decided it counted, and what started the graph. Each of those steps needs a real script that was run, not prose, and its evidence is quoted from that run. Finished examples: Rookhollow (a signed webhook: [ingress.ts](../src/rookhollow/control/ingress.ts), `npm run rook:trigger`) and Larkmoor, Brackwater and Corvane (an email: [mailbox.ts](../src/lib/mailbox.ts), `npm run lark:trigger`). In `walkthrough/`, see `src/front.ts`, `src/emailFront.ts` and `sync-front.mjs`. Fellwright (a month-end billing event, `npm run fq:trigger`) and Wrenfield (a clinician's request, `npm run wren:trigger`) are done too.

**No ID enters the graph without a step that retrieves it.** Every primary key the graph starts with (licensee ID, submission ID, shipment ID, pre-bill ID, practice, clinician, patient, review ID) must be found by a visible step before START, with a real script and a quote from a real run. Say where each came from: a lookup in a table (name the table), a value read from a row the system returned, or an ID the company mints (show the rule). Never read one from `case.json`: that file may only be used by a test to check the lookup got it right. The first graph node checks the ID arrived and throws if not. Finished examples: Larkmoor `src/larkmoor/lib/resolve.ts`, Brackwater, Corvane, Fellwright, Wrenfield (`lib/resolve.ts`), and the "who is this?" step in `walkthrough/src/emailFront.ts`. Rookhollow's `serviceId` comes from the signed alert and is checked against the service registry by the front door.

These are requirements, not suggestions.

**Layout**

```
┌──────────────────────────────┬──────────────────────┐
│ In real life                 │ ▾ Where it lives     │
├───────────┬──────────────────┼──────────────────────┤
│  Diagram  │    Graph code    │ ▾ Scripts it uses    │
│           │                  ├──────────────────────┤
│           │                  │   The script         │
├───────────┴──────────────────┴──────────────────────┤
│  Back  Next  Play  step list  1 2 3 … N (full width) │
└─────────────────────────────────────────────────────┘
```

1. **Click through the steps.** Back and Next buttons, one number button per step, a step list and Play. Keep the number buttons full size; don't shrink them to make room.
2. **Diagram (left):** the Mermaid graph. The current node and the arrow just taken light up.
3. **Graph code (middle):** the LangGraph `buildGraph` script, with the matching `.addNode` and edge lines lit.
4. **In real life (strip above):** for every step, **who** is acting, **what's happening** and **why it matters**, in everyday language for someone who doesn't write code.
   - A fourth column, **The evidence**: the actual line, figure or record behind the step, with a link to the file it came from (a PDF is shown in the column itself instead, and ⤢ enlarges it). It is labelled **Case file** (input data), **Expected result** (`expected-outputs/`), **The agent's run log** (the line the real code logged), **What the person is shown** (the packet at a pause) or **Where the run ends** (the final status), so nobody mistakes one for another. Evidence never points at the tutorial: where a step's `proof` in `sync-data.mjs` quotes `LEARN-LANGGRAPH.md`, the page swaps in the real captured run (`realRun` in `StepsApp.tsx`) and drops the link. Rerun `npm run capture` after changing a lesson.
   - What each evidence file stands for in a real company is worded in `src/origin.ts` (path patterns per company, first match wins; spell out acronyms; no warnings or disclaimers: this is a tutorial; every evidence file must match a rule). It shows in the **Where it comes from** column, expanded, as "The evidence file: …".
   - Each step names its evidence with `proof` in `path.ts`. `sync-data.mjs` builds the entries by reading the company's files (never retype a quote) and stops if a file or line is missing. For program output use `exact()`, so a line of code containing the same words can't pass as output. If a quote is read from one file but linked to another (a search chunk linked to its PDF), open the linked file and check the words are really there.
   - **Pictures of the subject** show under the who label on any step that mentions it: `pictures` in `company.ts` (file, name, and the words that count as a mention). Click one to enlarge it. Use what the company already has (Wrenfield's patient photos, Brackwater's site drawings, Larkmoor's posters); Corvane and Fellwright have a small drawing each in `shipment-cards/` and `matter-cards/`.
   - A sixth column, **What comes out** (shown after "Where it comes from", just before the evidence that proves it): one or two plain sentences on what the node hands back, written per step as `out` in `path.ts` (spell out acronyms). The strip shows only the sentence. The state itself is in the next bullet.
   - A fifth column, **Where it comes from** (shown before "What comes out"): the tool call the node makes, with the tool's real name (for example `chart.search_chart`), and in plain words what it stands for in a real company ("Searches this one patient's notes in the clinic's electronic health record (EHR)"). Nodes that call no tool say what they do instead: plain code, ask the AI model, wait for a person, read the case data directly. Expanded (⤢), it also names the MCP (Model Context Protocol) server each call goes through and shows each call's arguments and what came back, as trees. The wording is per tool and per node in `src/source.ts` (one sentence each, acronyms spelled out); the calls themselves are recorded by `npm run capture`, never typed.
     - **Tell the intake story on the ingest step.** A node that loads data from outside the graph (an email, a logger file, a billing record) never just says "the mail system delivers it". Give it a `story` (the third argument of `code(...)` in `src/source.ts`): a short numbered list, shown under ⤢, that follows the data from the real system to the shape `ingest` takes. Cover: who sends it or what triggers it; what stores it (the mail server holds a standard email file, no AI); what opens it and extracts text (the connector the company's `SPEC.md` names, for example `comms-mcp`, said as "in the design" if it isn't built); how the buyer, shipment or pre-bill is identified (a lookup on the sender or the triggering system, never the email's words); what `ingest` receives. End with one line saying what the demo does instead (reads fixture files, and `case.json` supplies the reference number). The strip's one sentence says the same in short and points to ⤢. Check each claim against the company's own `ingest.ts` and `SPEC.md`: Corvane and Fellwright also read a real SQLite database, so their story says so. A company whose first node reads a record system (Wrenfield: the electronic health record) gets a story about that system instead, naming each kind of outside file (fax, patient forms, lab messages) and saying which the node reads and which are searched later.
     - **Show the real files in the same view.** The story is followed by the actual files, so nobody has to open another window. `sync-data.mjs` builds `src/<company>/intake.generated.json` from the company's own fixtures and `company.ts` passes it as `intake`: `intake(company, emlFile, extraTextFiles)` for a company whose step starts from a `.eml` (headers, body, PDF attachments), or `intakeFiles(company, [[path, label], ...])` for one with no email (PDFs embedded, everything else as text, each with a plain-words label). Use the case the page follows (normally case 3). PDFs open in the browser's viewer from an in-memory copy, so the page still works by double-click. Keep every file in the story's own order of arrival, and add nothing the lesson's code doesn't read or the SPEC doesn't name.
   - **Before and after:** ⤢ on "What comes out" opens a table of the shared-state fields the node changed (before and after), with every value shown in full as a tree you open and close. A second button, **Whole state**, shows every field after the node, with the ones it changed highlighted.
   - **Every column of the strip has its own ⤢** (what's happening, why it matters, what comes out, the evidence). It fills the window; ⤡ or Esc shrinks it, and the stepper stays in the header.
5. **Right-hand panel, three sections:**
   - **Where it lives** (top, collapsible): a folder tree with the current file marked.
   - **Scripts it uses** (middle, collapsible): the code of your own files that the script imports.
   - **The script** (bottom): the node's file, with its function highlighted.
   - Each section has a visible scroll bar when it needs one.
   - A drag handle between sections resizes them; double-clicking it resets.
   - Each section has its own ⤢ that fills the whole window (⤡ or Esc shrinks it). A section's CSS cap (e.g. `max-height` on "Where it lives") must be cleared when it is expanded, or it stays small.
   - **Clicking a file in the tree** shows it, unhighlighted, in the bottom section, whose title becomes the file's path. "← This step's script" (or clicking the current file again) goes back. Stepping to another node also resets it.
6. **Clicking a node** in the diagram shows that node's script without changing the step.
7. **Every panel can expand** to fill the window and shrink back (⤢, ⤡ or Esc). Stepping still works while expanded.
8. **The bottom navigation spans the full window width.**
9. **A presentation clicker works** (Page Down and Page Up).

### The videos

Built with [Remotion](https://www.remotion.dev) in React and TypeScript. All motion comes from `useCurrentFrame()`, never CSS (Cascading Style Sheets) transitions.

- **Graph video:** diagram on the left, graph code on the right, following the same route as the page.
- **Approval video:** a column of node names on the left and one scene at a time on the right: the request, what the agent gathers, what it drafts, why it needs a person, the pause, each answer a person can give, and a recap.

---

## 4. How the project is put together

There is **one** project, [walkthrough/](walkthrough/), shared by every company. Don't create another: `node_modules` is about 1 GB (gigabyte). Add a folder to it.

| File | Shared or per company | What it does |
|---|---|---|
| `src/company.ts` | shared | The shape a company supplies (`Company`, `Step`) |
| `src/graph-view.tsx` | shared | Diagram and code drawing, used by page and videos |
| `src/StepsApp.tsx`, `src/ScriptPanel.tsx`, `page.html` | shared | The page |
| `src/GraphWalk.tsx`, `src/ApprovalWalk.tsx` | shared | The two video layouts |
| `sync-data.mjs` | shared, one block per company | Copies figures and code from the company's own files into `*.generated.json` |
| `src/<co>/path.ts` | per company | The route: each step's node, length, caption, `who`, `what`, `why` |
| `src/<co>/company.ts` | per company | Brand line, page title, who's who (labels and colors) |
| `src/<co>/scenes.tsx`, `approval.ts` | per company | The approval video |
| `src/<co>/steps.tsx` | per company | Three lines that mount the page |

`<co>` is the short name used by the lesson's code (`brackwater`, `wrenfield`, `larkmoor`, `fellwright`).

Companies whose lesson shows `buildGraph` in pieces (Larkmoor, Fellwright) keep the assembled final graph in `src/<co>/graph.final.ts.txt`. Fellwright's capture clears the billing server's tables before each scenario (see `fresh` in `capture/run.ts`), because scenarios that share a pre-bill would otherwise find it already submitted.

---

## 5. Add a company

1. `cd portfolio/walkthrough`. Run `npm install` if `node_modules/` is missing.
2. **Read the company's lesson**: the final graph, every router, and the real output of the case you'll follow.
3. **`sync-data.mjs`:** add the company to the `folder` map, then add its block. Read figures from `seed.json`, `case.json` and `expected-outputs/`. Don't retype them.
4. **Create `src/<co>/`** by copying Wrenfield's five hand-written files and rewriting the content.
   Write `src/<co>/kid.ts` too: an "Explain it like I'm five" line for every step of every walk, short, in the same plain "robot and grown-up" voice. Read each line beside its step's text before you finish.
   Write `src/<co>/dev.ts` as well: the developer's task for every node, taken from that node's real code. Don't guess field or tool names; compare them with `state.ts` and the recorded run's changed fields and calls.
   Write `src/<co>/rag.ts` too, and set `rag: RAG` on the company: where RAG (Retrieval-Augmented Generation) fits at each node. Say honestly whether the lesson's code retrieves (**built**), would retrieve (**fit**, a design only) or shouldn't (**not**). Read the real node code before you write a note, and don't claim embeddings, a vector store or a reranker the graph doesn't have. Wrenfield's and Larkmoor's are the models for "built", Fellwright's for "fit". The page checks the notes only when it loads, so open every case after you edit one.
5. **Register it** in three more places: `src/Root.tsx`, the `pages` map in `build-page.mjs`, and a `render:<co>` script in `walkthrough/package.json`.
6. Build:
   ```bash
   npm run typecheck
   npm run build:steps       # every company's graph-steps.html
   npm run render:<co>       # this company's two videos
   ```
7. Add a "See the agent step by step" table to the company's `ASSETS.md` (copy Wrenfield's), and update the status table above.

Run `npm run data` before `typecheck` on a fresh copy, because the generated files must exist.

### Writing `path.ts`

- Consecutive steps must be joined by a real arrow in the code. The build fails otherwise.
- `jump: true` starts a second run ("what if they had edited instead?").
- `alt: [...]` shows a road not taken, lit in red.
- Take the route from what the lesson's run **actually did**. Don't reuse another company's story.
- A node that loops back to itself is allowed (Wrenfield waits for a second approver).

---

## 6. Check this first: how the lesson writes its code

`sync-data.mjs` builds the page from the lesson's code blocks. It expects what the Brackwater and Wrenfield lessons do:

| Expected | Why it matters |
|---|---|
| A later block contains the **whole final** `export function buildGraph`, one `.addNode`/`.addEdge`/`.addConditionalEdges` per line | The middle panel and the diagram come from it |
| Whole files, introduced by a line such as "create `src/<co>/lib/rules.ts`:" or "Replace `gate.ts`:" | The right-hand panel and the tree come from these |
| Node functions written as `function name(` | Used to find and highlight them |
| Routers written as `export const name =` or `export function name(` | Shown under the graph code |
| Imports written as `import { a, b } from "./file.js"` | Used for "Scripts it uses" |

**Larkmoor, Fellwright and Corvane don't match.** Their lessons show the full `buildGraph` only once, at step 3, and then show changes to it. As written, the script would pick up that first three-line stub.

For these two, work out the final graph and files by following the lesson's changes in order, in a scratch folder. Run the result and compare it with the lesson's "Expect" blocks. Then teach `sync-data.mjs` to build from that. Don't rewrite the lesson, and don't guess the final code.

If a lesson changes one line after the last full block, use the `patches` option (see Wrenfield's `retryPolicy` line).

**Corvane's lesson shows most files as `diff` blocks.** `replay-lesson.mjs` replays it: each ```ts block sets or extends a file, each ```diff block is applied to the file named in the sentence before it (a block with no `.ts` file named in that sentence fails the build). `sync-data.mjs` uses it through `graph("corvane", { replay: true })`, so the page's code is re-derived from the lesson on every run. To prove the lesson is the verified code, run `node replay-lesson.mjs <lesson.md> corvane <folder of verified code>` while the scratch folder still exists; it lists every file that differs.

---

## 7. Content rules

- **Each node's text must match what that node does.** Check it against the node's own log line. A real mistake: Wrenfield's strip first said `check_evidence` set two ideas aside, when `rules_scan` does that and `check_evidence` finds a conflict.
- **Don't present pretend features as real.** If the lesson marks something "pretend", say so or leave it out.
- **Say where code comes from.** It's the lesson's code. The learner may not have created those files yet. Only say it was tested if you ran it.
- **Label fictitious data** on every view. For medical companies add "SYNTHETIC - NOT A REAL PATIENT · not medical advice".
- **Spell out acronyms** on first use, with the acronym first and the full words in parentheses.
- Use "they" for anyone whose pronouns aren't stated.

---

## 8. `DATA-FLOW.md` and `STATE-DIAGRAM.md`

Copy the shape of [Wrenfield's DATA-FLOW.md](wrenfield-health/DATA-FLOW.md) and [STATE-DIAGRAM.md](wrenfield-health/STATE-DIAGRAM.md).

- Copy file excerpts with a script, straight from the real files.
- Take the "which node fills which field" table from what each function returns.
- Render the Mermaid diagrams to confirm they parse.
- Link `STATE-DIAGRAM.md` from the state step of the lesson with one sentence.

---

## 9. Check before you say it's done

Open the page in headless Chrome and check it by script, at **1920×1080 and 1366×768**:

- [ ] Every step lights a node, and the lit graph-code line is visible
- [ ] Clicking every node shows that node's function and marks its file in the tree
- [ ] Every "Scripts it uses" tab shows highlighted names
- [ ] The strip text fits on every step, including the evidence, at 1366×768 and 1920×1080
- [ ] Each origin line spells out its acronyms
- [ ] Every step's evidence supports what its text says, and every link opens
- [ ] Footer is the full window width, with nothing off screen
- [ ] The top two right-hand sections collapse, and stay collapsed after a step
- [ ] The ingest step has an intake `story` that is true to this company's `ingest.ts` and `SPEC.md`, says what the demo stands in for, and shows the real email, PDFs and outside files under ⤢
- [ ] "Where it comes from" names a real recorded tool call on every step that makes one, and a plain description on every step that makes none
- [ ] Each strip column expands, and "What comes out" shows its before and after table (Changed fields, Whole state)
- [ ] Every step has an `out` sentence that matches what the captured state shows (waiting steps say nothing changes yet)
- [ ] Each right-hand section expands to the whole window (including "Where it lives")
- [ ] Clicking any tree file shows its code, and stepping resets to that step's script
- [ ] Each of the four panels expands, steps with Page Down and shrinks with Esc
- [ ] Play advances
- [ ] The console is clean. Remotion's license notice is fine in video renders

For the videos, render a still for each scene with `npx remotion still` and **look at it** before rendering the whole video.

To drive Chrome without extra packages: start it with `--headless=new --remote-debugging-port=<port>` and a throwaway `--user-data-dir`, then talk to it from Node with `--experimental-websocket`.

---

## 10. Traps already hit

- **Mermaid draws asynchronously.** In a video it must be wrapped in `delayRender`/`continueRender`, or frames come out blank.
- **Remotion turns composition default props into JSON**, which silently drops components. Wrap each composition instead.
- **Keep the Remotion packages on exactly the same version**, with no `^`.
- **Python's simple web server can't seek in a video.** Double-clicking the MP4 (video file) is fine.
- **Long graphs need smaller type** in the 1920×1080 video, or the code runs off the bottom.
- **In zsh, an unquoted variable isn't split into words.** Pass test-script arguments separately.
- **Strip text has a budget.** The "In real life" strip is 238 px tall and its columns are narrow at 1366×768. Keep `what` under about 130 characters, `why` under about 75 and `out` under about 170, or a scrollbar appears. Long unbroken words (status codes) need `overflow-wrap: anywhere`. A step with two or more tool calls shows only the tool names in "Where it comes from" (the rest is under ⤢).
- **A scripted overflow check can lie.** React re-creates the strip on every step, so re-query `.story` after each click, and confirm with screenshots (`chrome --headless=new --screenshot=… --window-size=1366,768 'page.html#step=N'`).

---

- **A developer note's `in:` is a list of real state field names, or `""`.** Free prose such as "nothing from the submission" is read as a field and throws when the page loads. The build does not catch it, so open every company after editing a `dev.ts`.
- **Adding a node to a lesson that replays diffs** (Corvane): after inserting lines, run `node walkthrough/renumber-diffs.mjs <lesson.md> <company>` to fix the hunk start lines, then `node replay-lesson.mjs` to confirm 0 files differ. Context lines that name the new node still need editing by hand.

## 11. How to hand it over

- Give `http://127.0.0.1:<port>/...` links, not file paths. Serve each company folder with `python3 -m http.server <port> --bind 127.0.0.1`. Brackwater uses 8791 and Wrenfield 8792; pick the next free port.
- Say what you tested, what you didn't, and anything you wrote yourself that I should read (all the `what` and `why` text).
- If I ask you to restate a request before building, restate it and wait.
- **Don't commit.** The videos and pages add about 10 MB (megabytes) per company and git doesn't ignore them, so say so.
- **License:** Remotion is free for an individual and for companies with up to 3 employees. Anyone larger needs a [paid license](https://www.remotion.dev/license).

## Capturing the state (the before and after)

`npm run capture` (in `portfolio/walkthrough/`) runs each company's real lesson graph and saves what every node changed to `src/<company>/state.generated.json`.

- `capture/assemble.mjs` builds a scratch project in `.capture/<company>/` (git-ignored) from the lesson's files. Nothing is written into the repo's own `src/`. Where the lesson says "replace this line with…" (Wrenfield's and Larkmoor's MCP servers), the block is read from the lesson text itself.
- `capture/run.ts` runs a few scenarios per company (for example approved, edited, rejected), records the state after every node and every pause for a person, and diffs it. Approval tokens use a fixed far-future expiry, so reruns give identical files.
- Each page step is matched, in order, to the node visit it describes. The capture fails if a step has no match, and the page build fails if `state.generated.json` and `path.ts` disagree on length or node order. After changing a path or a lesson, run `npm run capture` and look at the diff before committing.
- The assembled lesson's `callTool` is wrapped so every tool call (server, tool, arguments, result or refusal) is recorded per node. Add a rule for any new tool in `src/source.ts`.
- It is separate from `build:steps` on purpose: it starts servers and runs the graph.
- A new scenario goes in `SCENARIOS` in `capture/run.ts`. Scenarios that share a work database may need `first: true`.
