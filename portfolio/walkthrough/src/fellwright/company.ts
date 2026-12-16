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

export const fellwright: Company = checked(withFront({
  id: "fellwright",
  cases: caseLinks(LABELS, 3),
  title: "Fellwright graph, step by step",
  brand: "Fellwright & Quist · FICTITIOUS law firm, clients and invoices",
  pictures: [{ src: "matter-cards/M-5140.svg", name: "Matter M-5140", mentioned: ["M-5140", "matter", "Harborline", "pre-bill", "prebill", "PB-2026-11-5140"] }],
  dev: DEV,
  rag: RAG,
  search: searchPanelFor("fellwright", 3, "# and have mlx-serve running (port 11235)"),
  path: withKid(PATH, KID.MAIN),
  graph,
  scripts,
  files,
  evidence,
  intake,
  state: resolveState(state),
  who: {
    client: { label: "🏢 Client", color: "#60a5fa" },
    partner: { label: "🧑‍⚖️ Billing partner", color: "#34d399" },
    agent: { label: "🤖 Agent", color: "#fbbf24" },
    system: { label: "🔒 Billing system", color: "#f87171" },
    scheduler: { label: "⏰ Scheduler", color: "#c084fc" },
    starter: { label: "⚙️ Run starter", color: "#2dd4bf" },
  },
}, FRONT));

const EVIDENCE = { 1: evidence1, 2: evidence2, 4: evidence4, 5: evidence5 };
const PICTURES = {
  1: [{"src": "matter-cards/M-4410.svg", "name": "Matter M-4410", "mentioned": ["M-4410", "Juniper Crest Foods", "matter", "pre-bill", "prebill", "PB-2026-11-4410"]}],
  2: [{"src": "matter-cards/M-5102.svg", "name": "Matter M-5102", "mentioned": ["M-5102", "Harborline Mutual", "matter", "pre-bill", "prebill", "PB-2026-11-5102"]}],
  4: [{"src": "matter-cards/M-4488.svg", "name": "Matter M-4488", "mentioned": ["M-4488", "Juniper Crest Foods", "matter", "pre-bill", "prebill", "PB-2026-11-4488"]}],
  5: [{"src": "matter-cards/M-4471.svg", "name": "Matter M-4471", "mentioned": ["M-4471", "Juniper Crest Foods", "matter", "pre-bill", "prebill", "PB-2026-11-4471"]}],
};

/** One of the other four cases. */
export const caseWalk = (n: 1 | 2 | 4 | 5): Company =>
  checked({ ...otherCase(fellwright, n, LABELS, { ...frontIn(FRONT, kidByNode(PATHS[n], KID.CASES.usual, KID.CASES[n]), resolveState(STATES[n])), evidence: { ...frontEvidence(FRONT, n), ...EVIDENCE[n] }, pictures: PICTURES[n] }), search: searchPanelFor("fellwright", n, "# and have mlx-serve running (port 11235)") });
