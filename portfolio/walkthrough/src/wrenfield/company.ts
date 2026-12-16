import { checked, resolveState, type Company } from "../company";
import evidence from "./evidence.generated.json";
import evidence2 from "../wrenfield2/evidence.generated.json";
import files2 from "../wrenfield2/files.generated.json";
import graph2 from "../wrenfield2/graph.generated.json";
import scripts2 from "../wrenfield2/scripts.generated.json";
import state2 from "../wrenfield2/state.generated.json";
import { PATH as PATH2 } from "./path2";
import { CASES } from "./cases";
import { withKid } from "../cases";
import * as KID from "./kid";
import { RAG, RAG2 } from "./rag";
import { frontEvidence, frontIn, withFront } from "../front";
import { FRONT } from "./front";
import { DEV, PART2 } from "./dev";
import data from "./data.generated.json";
import evidence1 from "./cases/evidence-1.generated.json";
import evidence2b from "./cases/evidence-2.generated.json";
import evidence4 from "./cases/evidence-4.generated.json";
import evidence5 from "./cases/evidence-5.generated.json";
import state1 from "./cases/state-1.generated.json";
import state2b from "./cases/state-2.generated.json";
import state4 from "./cases/state-4.generated.json";
import state5 from "./cases/state-5.generated.json";
import intake from "./intake.generated.json";
import files from "./files.generated.json";
import graph from "./graph.generated.json";
import { PATH } from "./path";
import { searchPanelFor } from "../SearchPanel";
import scripts from "./scripts.generated.json";
import state from "./state.generated.json";

/** The chart photo of a case's patient. It helps a person avoid opening the wrong chart; the model never sees it. */
const patient = (n: number, name: string) => [{ src: `fixtures/photos/pt-100${n}.png`, name, mentioned: [name, ...name.split(" "), "patient", "patient's", `pt-100${n}`] }];

/** The live search panel, opened on the patient this case is about. */
const search = (n: number) => searchPanelFor("wrenfield", n);

/** Case 3 is the main walk; the other four reuse its code and graph. */
function cases(on: number) {
  return [1, 2, 3, 4, 5].map((n) => ({ label: n === 3 ? "Case 3 · dual sign-off" : CASES[n as 1 | 2 | 4 | 5].label, href: n === 3 ? "?" : `?case=${n}`, on: n === on }));
}

/** Two walks on one page: the core build, and Part 2 on top of it. */
const walks = (part: number) => [
  { label: "Core (Steps 0–17)", href: "?", on: part === 1 },
  { label: "Part 2 (Steps 18–22)", href: "?part=2", on: part === 2 },
];

export const wrenfield: Company = checked(withFront({
  id: "wrenfield",
  walks: walks(1),
  decide: true,
  dev: DEV,
  rag: RAG,
  search: search(3),
  pictures: patient(3, data.patient.name),
  cases: cases(3),
  title: "Wrenfield graph, step by step",
  brand: "Wrenfield · SYNTHETIC - NOT A REAL PATIENT · not medical advice",
  path: PATH,
  graph,
  scripts,
  files,
  evidence,
  intake,
  state: resolveState(state),
  who: {
    clinician: { label: "🩺 Clinician", color: "#34d399" },
    coder: { label: "🧾 Coding reviewer", color: "#60a5fa" },
    agent: { label: "🤖 Agent", color: "#fbbf24" },
    system: { label: "🔒 Records system", color: "#f87171" },
    door: { label: "🚪 Access check", color: "#c084fc" },
    starter: { label: "⚙️ Run starter", color: "#2dd4bf" },
  },
}, FRONT));

export const wrenfield2: Company = checked({
  ...wrenfield,
  chatKey: "wrenfield-part2",
  walks: walks(2),
  cases: undefined,
  title: "Wrenfield graph, Part 2 step by step",
  brand: "Wrenfield, Part 2 · SYNTHETIC - NOT A REAL PATIENT · not medical advice",
  // Part 2 shares some steps with the main walk, and has its own lines for the rest.
  dev: PART2,
  rag: RAG2,
  path: withKid(PATH2, PATH2.map((s, i) => s.kid ?? KID.PART2[i + 1])),
  graph: graph2,
  scripts: scripts2,
  files: files2,
  evidence: { ...frontEvidence(FRONT, 3), ...evidence2 }, // Part 2 reuses the core START step, which quotes the run starter
  state: resolveState(state2),
});

const RECORDED = { 1: [evidence1, state1], 2: [evidence2b, state2b], 4: [evidence4, state4], 5: [evidence5, state5] } as const;

/** One of the other four cases. */
export const caseWalk = (n: 1 | 2 | 4 | 5): Company => checked({
  ...wrenfield,
  chatKey: `wrenfield-case${n}`,
  cases: cases(n),
  search: search(n),
  pictures: patient(n, CASES[n].patient),
  noStory: true,
  brand: `Wrenfield · ${CASES[n].label} · SYNTHETIC - NOT A REAL PATIENT · not medical advice`,
  ...frontIn(FRONT, withKid(CASES[n].path, KID.CASES[n]), resolveState(RECORDED[n][1])),
  evidence: { ...frontEvidence(FRONT, n), ...RECORDED[n][0] },
  intake: undefined,
});
