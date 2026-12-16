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

export const brackwater: Company = checked(withFront({
  id: "brackwater",
  cases: caseLinks(LABELS, 3),
  title: "Brackwater graph, step by step",
  brand: "Brackwater · LangGraph · fictitious demo data",
  pictures: [{ src: "site-cards/SUB-2026-4103.png", name: "Copperhollow Distilling", mentioned: ["Copperhollow", "distillery", "SUB-2026-4103", "rickhouse", "still house", "buildings"] }],
  dev: DEV,
  rag: RAG,
  search: searchPanelFor("brackwater", 3),
  path: withKid(PATH, KID.MAIN),
  graph,
  scripts,
  files,
  evidence,
  intake,
  state: resolveState(state),
  who: {
    broker: { label: "📨 Broker", color: "#60a5fa" },
    agent: { label: "🤖 Agent", color: "#fbbf24" },
    underwriter: { label: "👤 Senior underwriter", color: "#34d399" },
    system: { label: "🔒 Rating system", color: "#f87171" },
    door: { label: "🚪 Mail door", color: "#c084fc" },
    starter: { label: "⚙️ Run starter", color: "#2dd4bf" },
  },
}, FRONT));

const EVIDENCE = { 1: evidence1, 2: evidence2, 4: evidence4, 5: evidence5 };
const PICTURES = {
  1: [{"src": "site-cards/SUB-2026-4101.png", "name": "Hollow Pine Brewing", "mentioned": ["Hollow Pine Brewing", "Hollow Pine", "brewery", "SUB-2026-4101"]}],
  2: [{"src": "site-cards/SUB-2026-4102.png", "name": "Ridgeback Cider", "mentioned": ["Ridgeback Cider", "Ridgeback", "cidery", "SUB-2026-4102"]}],
  4: [{"src": "site-cards/SUB-2026-4104.png", "name": "Tamarack Hollow Brewing", "mentioned": ["Tamarack Hollow Brewing", "Tamarack Hollow", "brewery", "SUB-2026-4104"]}],
  5: [{"src": "site-cards/SUB-2026-4105.png", "name": "Fenland Brewing", "mentioned": ["Fenland Brewing", "Fenland", "brewery", "SUB-2026-4105"]}],
};

/** One of the other four cases. */
export const caseWalk = (n: 1 | 2 | 4 | 5): Company =>
  checked({ ...otherCase(brackwater, n, LABELS, { ...frontIn(FRONT, kidByNode(PATHS[n], KID.CASES.usual, KID.CASES[n]), resolveState(STATES[n])), evidence: { ...frontEvidence(FRONT, n), ...EVIDENCE[n] }, pictures: PICTURES[n] }), search: searchPanelFor("brackwater", n) });
