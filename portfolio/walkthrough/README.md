# Portfolio walkthroughs (source)

Videos and a click-through page for Brackwater, Wrenfield, Larkmoor, Fellwright and Corvane, built with [Remotion](https://www.remotion.dev). All data is fictitious. The finished files sit in each company's folder:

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

**Step page panels:** In real life (who, what's happening, why it matters, and the evidence: a real line or record with a link to its file; on most web servers `.jsonl` and `.eml` links download instead of opening; the chat server shows them as text), plus a line on where that file would come from in a real company (`src/origin.ts`), Diagram, Graph code and the node's script. ⤢ (or double-clicking a panel's title bar) fills the window; ⤡ or Esc shrinks it. Click any box in the diagram, or an `.addNode` line, to jump to that node's step: all four panels follow. For a node visited more than once, it goes to the next visit from where you are.

**Strip columns:** each has its own ⤢. "Where it comes from" names the real tool call a node makes (recorded by `npm run capture`) and what it stands for in a real company; expanded, it shows the call's arguments and result. "What comes out" gives the node's output in plain words and, expanded, a before and after table of the shared state. That table is captured by really running each lesson's graph: `npm run capture` (kept apart from `build:steps`; see `capture/`).

**Script panel (right):** "Where it lives" is the folder tree with the current file marked. "Scripts it uses" has a tab for each of your own files that it imports, with the imported names marked. Below them is the script. The top two collapse, and each section has its own ⤢ to fill the window. Click any file in the tree to show it in the bottom section ("← This step's script", or the next step, returns). Drag the bar between two sections to resize them, or double-click it to reset. The tree and files come from each lesson (Larkmoor's lesson never shows its final `buildGraph`, so that file is assembled in `src/larkmoor/graph.final.ts.txt`). Corvane's lesson shows most files as diffs, so `replay-lesson.mjs` replays it in order and rebuilds every file (`node replay-lesson.mjs <lesson.md> corvane <folder>` lists any file that differs from a folder of verified code), and the build fails if a script imports a file the lesson never writes.

**Chat panel (far right):** choose **Claude** or **Qwen 4** at the top of the panel. Run `npm run chat`, then open one of the `http://127.0.0.1:4600/…/graph-steps.html` links it prints. Whichever you pick is told which step and node you are on with every question, and the panel suggests questions for that step. Claude runs your own `claude` command (so it uses your Claude Code plan, not a separate API (application programming interface) key), with read-only tools limited to that company's folder. Qwen 4 runs on your computer through [Ollama](https://ollama.com), which must be running; it can't open files, so it is sent the graph and the current node's scripts. `QWEN_MODEL` picks the tag (default `qwen4-64k`). The history is kept in the browser, per company; click the "step N" label on a question to go back there. It also works from the pages your gallery app serves on port 5001 (`GALLERY_PORT`), as long as `npm run chat` is running. Opened by double-click, the page works as before but the chat cannot answer. `PORT` and `CHAT_MODEL` can be set as environment variables.

**Wrenfield's two walks:** the buttons beside Play switch between the core build (lesson Steps 0–17) and Part 2 (Steps 18–22: parallel searches, the subgraph with its supervisor, replay and fork, long-term memory). Part 2 is `src/wrenfield/path2.ts`; its data is in `src/wrenfield2/`, built from the core files plus the lesson's Part 2 instructions (`capture/part2.mjs`) and recorded with `npm run capture -- wrenfield2`. The videos show the core build only.

**Wrenfield's choices, comparison and cases** (click-through page only, not the videos):

- At a pause, **Approve**, **Edit** and **Reject** follow a recorded run. A button is greyed out when no run was recorded for it. A step lists its buttons in `choices`, and the page refuses to load if one points at a step whose recorded state doesn't hold that answer.
- Switching case or walk keeps you on the same node (and the same visit to it). If the new one never reaches that node, it opens the closest step before it and says so (`landing` in `StepsApp.tsx`).
- Every company now has all five cases (`?case=1`, `2`, `4`, `5`). For Brackwater, Larkmoor, Corvane and Fellwright, `src/<company>/cases.ts` holds only the words: the steps are the route the recorded run took (`tell` in `src/cases.ts`). A case is run once, approving at any pause; case 5 runs with `FAULT=lost-reply`. Record one with `npm run capture -- brackwater-case4`.
- On the Part 2 "what if" steps the two runs are shown side by side (`compare` on a step, drawn by `src/Compare.tsx` from the two paused packets).
- `?case=1`, `2`, `4` or `5` shows another test case on the core graph. Case 3 is the main walk. The words are in `src/wrenfield/cases.ts`; record a case again with `npm run capture -- wrenfield-case4`, then `node sync-data.mjs && node build-page.mjs wrenfield`.

**Step page keys:** forward with →, ↓, Page Down, Space or Enter; back with ←, ↑, Page Up or Backspace; Home and End jump to the first and last step.

**Layout:** `src/` holds the shared drawing and page code. `src/<company>/path.ts` is the route and the everyday-language text for each step; `scenes.tsx` and `approval.ts` are that company's approval video. `sync-data.mjs` copies figures and code from the company's own files, and generates the Mermaid diagram from the final `buildGraph` in its lesson. The build fails if a route uses an arrow the code doesn't have.
- Every step of every walk has an "Explain it like I'm five" line. The main Wrenfield walk's are in `src/wrenfield/path.ts`; all the others are in `src/<company>/kid.ts`. The build of a page stops with an error if a walk that has them is missing one, or has the wrong number.
- Every step also has a "Your job as the developer" panel: what to build, where the data comes from, which state to update and how, the graph wiring, rules, a test, and a prompt to copy into an AI model. It is written once per node in `src/<company>/dev.ts` (a node's code is the same in every case). Field types, append or replace, the signature, wiring and files to paste are read from the lesson's code by `src/dev.ts`; a node with no entry, or a field that isn't in `state.ts`, stops the page.

## Documents in the evidence column

When a step names a document (a note, contract, pre-bill, certificate or attachment), `documents.mjs` finds its PDF under that company's `fixtures/`, and the evidence column shows it. `build-page.mjs` runs it on every build. The first two show as pages; any more show as links.

## The "asks the AI model" picture

Every step that calls a model shows `src/asks-model.jpg` in "Where it comes from". It was painted with Krea 2 Turbo on the local image server, with no lettering; the words under it are page text.
