# Portfolio walkthroughs (source)

Videos and a click-through page for Brackwater, Wrenfield, Larkmoor, Fellwright and Corvane (plus a click-through page for Rookhollow, below), built with [Remotion](https://www.remotion.dev). All data is fictitious. The finished files sit in each company's folder:

| File | What it is |
|---|---|
| `graph-steps.html` | Four panels, one click per step. Open it directly |
| `graph-walkthrough.mp4` | Diagram and graph code as a video |
| `approval-walkthrough.mp4` | Case 3 as a video |

```bash
npm install
npm run build:steps          # every company's graph-steps.html
npm run render:brackwater    # Brackwater's two videos
npm run render:wrenfield     # Wrenfield's two videos
npm run render:larkmoor      # Larkmoor's two videos
npm run render:fellwright    # Fellwright's two videos
npm run render:corvane       # Corvane's two videos
npm run studio               # preview and scrub through the videos
```

**Step page panels:** In real life (who, what's happening, why it matters, and the evidence: a real line or record with a link to its file; on most web servers `.jsonl` and `.eml` links download instead of opening; the chat server shows them as text), plus a line on where that file would come from in a real company (`src/origin.ts`), Diagram, Graph code and the node's script. ⤢ (or double-clicking a panel's title bar) fills the window; ⤡ or Esc shrinks it. Click any box in the diagram, or an `.addNode` line, to jump to that node's step: all four panels follow. For a node visited more than once, it goes to the next visit from where you are. **Zoom in** in the diagram's title bar keeps the current node in the centre of the panel; **Whole graph** switches back. The choice is remembered.

**Strip columns:** each has its own ⤢. "Where it comes from" names the real tool call a node makes (recorded by `npm run capture`) and what it stands for in a real company; expanded, it shows the call's arguments and result. "What comes out" gives the node's output in plain words and, expanded, a before and after table of the shared state. That table is captured by really running each lesson's graph: `npm run capture` (kept apart from `build:steps`; see `capture/`).

**Script panel (right):** "Where it lives" is the folder tree with the current file marked. "Scripts it uses" has a tab for each of your own files that it imports, with the imported names marked. Below them is the script. The top two collapse, and each section has its own ⤢ to fill the window. Click any file in the tree to show it in the bottom section ("← This step's script", or the next step, returns). Drag the bar between two sections to resize them, or double-click it to reset. The tree and files come from each lesson (Larkmoor's lesson never shows its final `buildGraph`, so that file is assembled in `src/larkmoor/graph.final.ts.txt`). Corvane's lesson shows most files as diffs, so `replay-lesson.mjs` replays it in order and rebuilds every file (`node replay-lesson.mjs <lesson.md> corvane <folder>` lists any file that differs from a folder of verified code), and the build fails if a script imports a file the lesson never writes.

**Chat panel (far right):** choose **Claude** or **Qwen 4** at the top of the panel. Run `npm run chat`, then open one of the `http://127.0.0.1:4600/…/graph-steps.html` links it prints. Whichever you pick is told which step and node you are on with every question, and the panel suggests questions for that step. Claude runs your own `claude` command (so it uses your Claude Code plan, not a separate API (application programming interface) key), with read-only tools limited to that company's folder. Qwen 4 runs on your computer through mlx-serve (MLX, Apple's machine-learning library) at `http://127.0.0.1:11235`, which must be running; it can't open files, so it is sent the graph and the current node's scripts. `QWEN_MODEL` picks the model (default `mlx-community/Qwen4-35B-A3B-4bit`) and `MLX_URL` the endpoint. The history is kept in the browser, per company; click the "step N" label on a question to go back there. It also works from the pages your gallery app serves on port 5001 (`GALLERY_PORT`), as long as `npm run chat` is running. Opened by double-click, the page works as before but the chat cannot answer. `PORT` and `CHAT_MODEL` can be set as environment variables.

**Try the search:** on the five companies whose agents retrieve (Wrenfield, Larkmoor, Brackwater, Corvane, Fellwright), the button beside Play opens a live panel over the page: keyword search and vector search side by side, and a button that runs the company's real graph. It opens on the case being viewed. All five share one local server at `http://127.0.0.1:4710` (`npm run search:panel` from the project root); the page says how to start it if it isn't running. It needs Qdrant (`docker start rag-lab-qdrant`) and Ollama; Fellwright's vector column needs mlx-serve instead, because that is what its agent searches with. Only Wrenfield's and Fellwright's agents use vector search themselves. For the other three the vector column is a comparison, and the panel says so. Runs happen in a throwaway folder, so they don't touch the lesson databases in `work/`. Rookhollow has no button: its agent doesn't retrieve. Page side: `src/SearchPanel.tsx`, switched on by `search` in a company; panel page: `src/search-panel/app.tsx`; server: `src/search-panel/` in the project root.

**Recording Wrenfield needs its vector database.** Before `npm run capture -- wrenfield` (or any `wrenfield-…`), start Qdrant (`docker start rag-lab-qdrant`) and Ollama, and run `npm run wren:index` from the project root.

**Wrenfield's two walks:** the buttons beside Play switch between the core build (lesson Steps 0–17) and Part 2 (Steps 18–22: parallel searches, the subgraph with its supervisor, replay and fork, long-term memory). Part 2 is `src/wrenfield/path2.ts`; its data is in `src/wrenfield2/`, built from the core files plus the lesson's Part 2 instructions (`capture/part2.mjs`) and recorded with `npm run capture -- wrenfield2`. The videos show the core build only.

**Wrenfield's choices, comparison and cases** (click-through page only, not the videos):

- At a pause, **Approve**, **Edit** and **Reject** follow a recorded run. A button is greyed out when no run was recorded for it. A step lists its buttons in `choices`, and the page refuses to load if one points at a step whose recorded state doesn't hold that answer.
- Switching case or walk keeps you on the same node (and the same visit to it). If the new one never reaches that node, it opens the closest step before it and says so (`landing` in `StepsApp.tsx`).
- Every company now has all five cases (`?case=1`, `2`, `4`, `5`). For Brackwater, Larkmoor, Corvane and Fellwright, `src/<company>/cases.ts` holds only the words: the steps are the route the recorded run took (`tell` in `src/cases.ts`). A case is run once, approving at any pause; case 5 runs with `FAULT=lost-reply`. Record one with `npm run capture -- brackwater-case4`.
- On the Part 2 "what if" steps the two runs are shown side by side (`compare` on a step, drawn by `src/Compare.tsx` from the two paused packets).
- `?case=1`, `2`, `4` or `5` shows another test case on the core graph. Case 3 is the main walk. The words are in `src/wrenfield/cases.ts`; record a case again with `npm run capture -- wrenfield-case4`, then `node sync-data.mjs && node build-page.mjs wrenfield`.

**Steps before START (the trigger):** a graph never starts itself, so every page opens with the steps that wake it, in front of START (Wrenfield's Part 2 walk does not; it continues the core walk). Each step shows a real script and a quote from a real run of it.

| Company | What wakes the graph | Command |
|---|---|---|
| Rookhollow | A monitor's signed alert hits a webhook; the front door checks the signature, the queue makes one run per fault, a worker claims it | `npm run rook:trigger` |
| Larkmoor, Brackwater, Corvane | An email reaches the mailbox; the mail door checks it; one run per Message-ID | `npm run lark:trigger`, `bw:trigger`, `cc:trigger` |
| Fellwright | The billing system's month-end close writes pre-bills as PENDING_REVIEW; a scheduler tick starts one run per new pre-bill. The client email is not the trigger; the first node loads it as context | `npm run fq:trigger` |
| Wrenfield | A clinician presses a button; the server checks the token and what it may ask for (`auth.ts`) | `npm run wren:trigger` |

Code: `src/front.ts` adds the steps, a chain of dashed boxes into START in the diagram, and one empty state per step; `src/emailFront.ts`, `src/schedulerFront.ts` and `src/requestFront.ts` write the words for each kind; the mail door is `src/lib/mailbox.ts` and `src/lib/mailTrigger.ts`. After a trigger changes: run it, then `node sync-front.mjs <company>` (Rookhollow: `npm run capture:rook`), then `node build-page.mjs <company>`. The Rookhollow trigger and capture use their own database (`ROOK_DB=rookhollow_walk`), so a control panel left running on the main one cannot claim their runs. The graph videos read the same steps, so re-render them (`npm run render:<company>`) to include the new ones; the approval videos are unchanged.

**Where each ID comes from:** no ID enters a graph without a step that retrieves it. Larkmoor looks the licensee up from the request number in the subject; Brackwater looks the broker up from the sender's domain, takes the time from the Date header and mints the submission ID; Corvane looks the shipment up in the ledger from the subject; Fellwright takes the pre-bill ID from the billing system's row; Wrenfield takes the practice and clinician from the token, checks the open chart's patient, and mints the review ID. Each is `src/<company>/lib/resolve.ts` (`startInput(caseId)`), shown as the "who is this?" step (`__who__` in `emailFront.ts` and `requestFront.ts`; Fellwright's is in its scheduler step). `case.json` only checks the lookup in a test.

**Step page keys:** forward with →, ↓, Page Down, Space or Enter; back with ←, ↑, Page Up or Backspace; Home and End jump to the first and last step.

**Layout:** `src/` holds the shared drawing and page code. `src/<company>/path.ts` is the route and the everyday-language text for each step; `scenes.tsx` and `approval.ts` are that company's approval video. `sync-data.mjs` copies figures and code from the company's own files, and generates the Mermaid diagram from the final `buildGraph` in its lesson. The build fails if a route uses an arrow the code doesn't have.
- Every step of every walk has an "Explain it like I'm five" line. The main Wrenfield walk's are in `src/wrenfield/path.ts`; all the others are in `src/<company>/kid.ts`. The build of a page stops with an error if a walk that has them is missing one, or has the wrong number.
- Every step also has a "Your job as the developer" panel: what to build, where the data comes from, which state to update and how, the graph wiring, rules, a test, and a prompt to copy into an AI model. It is written once per node in `src/<company>/dev.ts` (a node's code is the same in every case). Field types, append or replace, the signature, wiring and files to paste are read from the lesson's code by `src/dev.ts`; a node with no entry, or a field that isn't in `state.ts`, stops the page.

## "How it decides" (the purple column)

On every step, a column between "Where it comes from" and "What comes out" says what the node reads and what it decided (code, an AI model, or a person). A node that decides nothing is titled "Before and after". **See full state** opens the whole state before and after the node, side by side, with the conditions in the middle.

The words are in `src/decides.ts`, keyed by company and node, so every case picks them up. Every node needs an entry (`by: "none"` if it decides nothing), or its steps get no column; START, END and the trigger steps get one automatically. "Before" is rebuilt from the recorded run (the state after, with that node's changes undone), and a condition lights up only if the recorded state shows it fired; the page never re-runs a rule. After changing a node's code, change its entry.

The middle of that view also says **Where the data comes from**: SQL (Structured Query Language) database, keyword search, vector search, file, AI model, person or long-term memory, in the order the node uses them. The entries are in `src/comesFrom.ts`. What each call asked and got back is read from the recorded run, so list a tool in the source's `tools` and don't write examples by hand.

On nodes where code decides, the conditions are a replay: ▶ Play, ◀ ▶, a slider and ticks. It shows the **real source code**, sliced from `src/` by `code.mjs` into `src/code.generated.json` every build. `codeMap.mjs` says which functions to show per node and, per rule in `decides.ts` (same order), which line lights up. The build throws if a function or line can't be found, so a refactor can't leave it stale. The English question stays above the code as "In plain words". The ✓ and ✗ come from what the run wrote, not from running the code.

## "Where RAG fits" (the teal band)

Under "Your job as the developer", every step has a band that says where RAG (Retrieval-Augmented Generation) is at that node. **Built here** means the lesson really does it, **Would fit here** means it's a design and not code, **Not RAG** means code and records decide on purpose. Open it with ⤢ for the pipeline (the stages this node is, highlighted), what to watch, a line to say in an interview, and a button that opens the RAG infographic.

The words are in `src/<company>/rag.ts`, keyed by node name like `dev.ts`, so every case and Wrenfield's Part 2 pick them up. A node with no entry gets the company's `rest` note. `src/rag.ts` holds the types and the pipeline stages, and `checkRag` stops the page if a note is for a node the graph doesn't have, or is "built" or "fit" with no stage. Wrenfield's Part 2 uses `RAG2`: the core notes without `investigate` and `run_tool` (its graph has a supervisor instead), plus its own nodes. The page loads fine without the check running at build time, so open every company and case after changing a note.

The picture is `src/what-is-rag.jpg`, made by `scripts/rag_art.py` (Krea-2 Turbo, no text) and `scripts/rag_compose.py` (words and flowchart in Pillow) from the portfolio folder. Run `~/mflux-venv/bin/python scripts/rag_compose.py` to rebuild it, then copy `images/rag/what-is-rag.jpg` here.

## Documents in the evidence column

When a step names a document (a note, contract, pre-bill, certificate or attachment), `documents.mjs` finds its PDF under that company's `fixtures/`, and the evidence column shows it. `build-page.mjs` runs it on every build. The first two show as pages; any more show as links.

## The "asks the AI model" picture

Every step that can call a real model shows `src/asks-model.jpg` in "Where it comes from", with the prompt under ⤢. `prompts.mjs` reads the prompt out of the lesson; list a new model step there. A step that only replays a stored reply uses `stored()` in `src/source.ts` and shows neither. It was painted with Krea 2 Turbo on the local image server, with no lettering; the words under it are page text.

## Rookhollow (no lesson, no videos)

Rookhollow has no `LEARN-LANGGRAPH.md`. Its page is built from the real source in `src/rookhollow/` instead of from a lesson, so nothing is copied by hand.

| File | What it does |
|---|---|
| `sync-rookhollow.mjs` | Reads `src/rookhollow/graph/` and writes the diagram, code, scripts and file tree. It also writes the quotes the evidence column shows, read from the run records. Other companies' files are not touched. |
| `capture/rookhollow.ts` | Runs the real graph on each case against local Postgres, and writes each node's before and after state, plus a JSON record of each run in `rookhollow-ops/evidence/graph-runs/`. |
| `src/rookhollow/` | The hand-written words: `path.ts` (case 3's route), `cases.ts` (the other four cases), `kid.ts`, `dev.ts`. The same checks apply as for the other companies. |

```bash
npm run capture:rook                 # needs local Postgres; records the runs, then reads them back
node build-page.mjs rookhollow       # builds rookhollow-ops/graph-steps.html only
```

The model in these runs is a stored recording, so every run is the same. The prompts shown on the page are the real ones: `capture/rookhollow.ts` fills in `src/rookhollow/graph/prompts.ts` and `prompts.mjs` picks the result up. Chat for Rookhollow also lets Claude read `src/rookhollow/`, because the code lives there and not in the company's folder.
