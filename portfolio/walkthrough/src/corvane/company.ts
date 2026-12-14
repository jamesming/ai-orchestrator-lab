import { checked, resolveState, type Company } from "../company";
import { caseLinks, kidByNode, otherCase, withKid } from "../cases";
import { LABELS, PATHS, STATES } from "./cases";
import * as KID from "./kid";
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
import scripts from "./scripts.generated.json";
import state from "./state.generated.json";

export const corvane: Company = checked({
  id: "corvane",
  cases: caseLinks(LABELS, 3),
  title: "Corvane graph, step by step",
  brand: "Corvane Cold Chain · FICTITIOUS cold-chain company",
  pictures: [{ src: "shipment-cards/SH-90103.svg", name: "Shipment SH-90103", mentioned: ["SH-90103", "shipment", "lot", "kits", "truck", "reefer", "LOT-BX-220-2603"] }],
  dev: DEV,
  path: withKid(PATH, KID.MAIN),
  graph,
  scripts,
  files,
  evidence,
  intake,
  state: resolveState(state),
  who: {
    carrier: { label: "🚚 Carrier", color: "#60a5fa" },
    qp: { label: "🧑‍🔬 Qualified Person", color: "#34d399" },
    agent: { label: "🤖 Agent", color: "#fbbf24" },
    system: { label: "🔒 Ledger", color: "#f87171" },
  },
});

const EVIDENCE = { 1: evidence1, 2: evidence2, 4: evidence4, 5: evidence5 };
const PICTURES = {
  1: [{"src": "shipment-cards/SH-90101.svg", "name": "Shipment SH-90101", "mentioned": ["SH-90101", "shipment", "lot", "kits", "LOT-BX-220-2601"]}],
  2: [{"src": "shipment-cards/SH-90102.svg", "name": "Shipment SH-90102", "mentioned": ["SH-90102", "shipment", "lot", "kits", "LOT-CT-9-2602"]}],
  4: [{"src": "shipment-cards/SH-90104.svg", "name": "Shipment SH-90104", "mentioned": ["SH-90104", "shipment", "lot", "kits", "LOT-CT-9-2604"]}],
  5: [{"src": "shipment-cards/SH-90105.svg", "name": "Shipment SH-90105", "mentioned": ["SH-90105", "shipment", "lot", "kits", "LOT-CT-9-2605"]}],
};

/** One of the other four cases. */
export const caseWalk = (n: 1 | 2 | 4 | 5): Company =>
  checked(otherCase(corvane, n, LABELS, { path: kidByNode(PATHS[n], KID.CASES.usual, KID.CASES[n]), evidence: EVIDENCE[n], state: resolveState(STATES[n]), pictures: PICTURES[n] }));
