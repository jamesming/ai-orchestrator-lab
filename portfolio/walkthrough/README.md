# Portfolio walkthroughs (source)

Videos and a click-through page for Brackwater, Wrenfield and Larkmoor, built with [Remotion](https://www.remotion.dev). All data is fictitious. The finished files sit in each company's folder:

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
npm run studio               # preview and scrub through the videos
```

**Step page panels:** In real life (who, what's happening, why it matters, and the evidence: a real line or record with a link to its file; over http, `.jsonl` and `.eml` links download instead of opening), plus a line on where that file would come from in a real company (`src/origin.ts`), Diagram, Graph code and the node's script. ⤢ (or double-clicking a panel's title bar) fills the window; ⤡ or Esc shrinks it. Click any box in the diagram, or an `.addNode` line, to jump to that node's step: all four panels follow. For a node visited more than once, it goes to the next visit from where you are.

**Strip columns:** each has its own ⤢. "Where it comes from" names the real tool call a node makes (recorded by `npm run capture`) and what it stands for in a real company; expanded, it shows the call's arguments and result. "What comes out" gives the node's output in plain words and, expanded, a before and after table of the shared state. That table is captured by really running each lesson's graph: `npm run capture` (kept apart from `build:steps`; see `capture/`).

**Script panel (right):** "Where it lives" is the folder tree with the current file marked. "Scripts it uses" has a tab for each of your own files that it imports, with the imported names marked. Below them is the script. The top two collapse, and each section has its own ⤢ to fill the window. Click any file in the tree to show it in the bottom section ("← This step's script", or the next step, returns). Drag the bar between two sections to resize them, or double-click it to reset. The tree and files come from each lesson (Larkmoor's lesson never shows its final `buildGraph`, so that file is assembled in `src/larkmoor/graph.final.ts.txt`), and the build fails if a script imports a file the lesson never writes.

**Step page keys:** forward with →, ↓, Page Down, Space or Enter; back with ←, ↑, Page Up or Backspace; Home and End jump to the first and last step.

**Layout:** `src/` holds the shared drawing and page code. `src/<company>/path.ts` is the route and the everyday-language text for each step; `scenes.tsx` and `approval.ts` are that company's approval video. `sync-data.mjs` copies figures and code from the company's own files, and generates the Mermaid diagram from the final `buildGraph` in its lesson. The build fails if a route uses an arrow the code doesn't have.
