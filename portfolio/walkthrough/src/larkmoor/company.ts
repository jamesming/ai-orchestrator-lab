import { checked, resolveState, type Company } from "../company";
import { caseLinks, kidByNode, otherCase, withKid } from "../cases";
import { LABELS, PATHS, STATES } from "./cases";
import * as KID from "./kid";
import { RAG } from "./rag";
import { frontEvidence, frontIn, withFront } from "../front";
import { FRONT } from "./front";
import { DEV } from "./dev";
import evidence1 from "./cases/evidence-1.generated.json";
import evidence2 from "./cases/evidence-2.generated.json";
import evidence4 from "./cases/evidence-4.generated.json";
import evidence5 from "./cases/evidence-5.generated.json";
import evidence from "./evidence.generated.json";
import intake from "./intake.generated.json";
import files from "./files.generated.json";
import graph from "./graph.generated.json";
import { PATH } from "./path";
import { searchPanelFor } from "../SearchPanel";
import scripts from "./scripts.generated.json";
import state from "./state.generated.json";

export const larkmoor: Company = checked(withFront({
  id: "larkmoor",
  cases: caseLinks(LABELS, 3),
  title: "Larkmoor graph, step by step",
  brand: "Larkmoor Pictures · FICTITIOUS studio, buyers and deals",
  // The deal's eight films. Each shows when it is named; all of them when the step talks about the films as a group.
  pictures: ([
    ["T-101", "The Copper Lanterns"],
    ["T-104", "Harbor of Glass"],
    ["T-106", "The Last Cartographer"],
    ["T-103", "Night Ferry to Ostend"],
    ["T-108", "Ironbridge"],
    ["T-112", "The Orchard Thieves"],
    ["T-105", "Wintergreen Avenue"],
    ["T-109", "Small Hours"],
  ] as const).map(([id, title]) => ({ src: `posters/${id}.png`, name: title, mentioned: [title, "films", "titles"] })),
  dev: DEV,
  rag: RAG,
  search: searchPanelFor("larkmoor", 3),
  path: withKid(PATH, KID.MAIN),
  graph,
  scripts,
  files,
  evidence,
  intake,
  state: resolveState(state),
  who: {
    buyer: { label: "🎬 Buyer", color: "#60a5fa" },
    approver: { label: "🧑‍⚖️ Approver", color: "#34d399" },
    agent: { label: "🤖 Agent", color: "#fbbf24" },
    system: { label: "🔒 Rights system", color: "#f87171" },
    door: { label: "🚪 Mail door", color: "#c084fc" },
    starter: { label: "⚙️ Run starter", color: "#2dd4bf" },
  },
}, FRONT));

const EVIDENCE = { 1: evidence1, 2: evidence2, 4: evidence4, 5: evidence5 };
const PICTURES = {
  1: [{"src": "posters/T-101.png", "name": "The Copper Lanterns", "mentioned": ["The Copper Lanterns", "films", "titles"]}, {"src": "posters/T-103.png", "name": "Night Ferry to Ostend", "mentioned": ["Night Ferry to Ostend", "films", "titles"]}, {"src": "posters/T-105.png", "name": "Wintergreen Avenue", "mentioned": ["Wintergreen Avenue", "films", "titles"]}, {"src": "posters/T-106.png", "name": "The Last Cartographer", "mentioned": ["The Last Cartographer", "films", "titles"]}],
  2: [{"src": "posters/T-101.png", "name": "The Copper Lanterns", "mentioned": ["The Copper Lanterns", "films", "titles"]}, {"src": "posters/T-102.png", "name": "Saltmarsh Run", "mentioned": ["Saltmarsh Run", "films", "titles"]}, {"src": "posters/T-107.png", "name": "Paper Kites", "mentioned": ["Paper Kites", "films", "titles"]}, {"src": "posters/T-109.png", "name": "Small Hours", "mentioned": ["Small Hours", "films", "titles"]}, {"src": "posters/T-110.png", "name": "Gullwing", "mentioned": ["Gullwing", "films", "titles"]}, {"src": "posters/T-111.png", "name": "Mossback County", "mentioned": ["Mossback County", "films", "titles"]}],
  4: [{"src": "posters/T-104.png", "name": "Harbor of Glass", "mentioned": ["Harbor of Glass", "films", "titles"]}, {"src": "posters/T-107.png", "name": "Paper Kites", "mentioned": ["Paper Kites", "films", "titles"]}, {"src": "posters/T-110.png", "name": "Gullwing", "mentioned": ["Gullwing", "films", "titles"]}, {"src": "posters/T-112.png", "name": "The Orchard Thieves", "mentioned": ["The Orchard Thieves", "films", "titles"]}],
  5: [{"src": "posters/T-106.png", "name": "The Last Cartographer", "mentioned": ["The Last Cartographer", "films", "titles"]}, {"src": "posters/T-108.png", "name": "Ironbridge", "mentioned": ["Ironbridge", "films", "titles"]}, {"src": "posters/T-111.png", "name": "Mossback County", "mentioned": ["Mossback County", "films", "titles"]}],
};

/** One of the other four cases. */
export const caseWalk = (n: 1 | 2 | 4 | 5): Company =>
  checked({ ...otherCase(larkmoor, n, LABELS, { ...frontIn(FRONT, kidByNode(PATHS[n], KID.CASES.usual, KID.CASES[n]), resolveState(STATES[n])), evidence: { ...frontEvidence(FRONT, n), ...EVIDENCE[n] }, pictures: PICTURES[n] }), search: searchPanelFor("larkmoor", n) });
