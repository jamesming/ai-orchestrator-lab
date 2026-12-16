import { checked, resolveState, type Company } from "../company";
import { caseLinks, kidByNode, otherCase, withKid } from "../cases";
import { LABELS, PATHS, STATES } from "./cases";
import * as KID from "./kid";
import { RAG } from "./rag";
import { frontIn, withFront } from "../front";
import { FRONT } from "./front";
import { DEV } from "./dev";
import evidence1 from "./cases/evidence-1.generated.json";
import evidence2 from "./cases/evidence-2.generated.json";
import evidence4 from "./cases/evidence-4.generated.json";
import evidence5 from "./cases/evidence-5.generated.json";
import evidence from "./evidence.generated.json";
import files from "./files.generated.json";
import graph from "./graph.generated.json";
import { PATH } from "./path";
import scripts from "./scripts.generated.json";
import state from "./state.generated.json";

export const WHO: Company["who"] = {
  monitor: { label: "📟 Monitor", color: "#60a5fa" },
  door: { label: "🚪 Front door", color: "#c084fc" },
  worker: { label: "⚙️ Worker", color: "#2dd4bf" },
  approver: { label: "🧑‍🔧 On-call approver", color: "#34d399" },
  agent: { label: "🤖 Agent", color: "#fbbf24" },
  gateway: { label: "🔒 Tool gateway", color: "#f87171" },
};

export const rookhollow: Company = checked(withFront({
  id: "rookhollow",
  cases: caseLinks(LABELS, 3),
  title: "Rookhollow graph, step by step",
  brand: "Rookhollow · FICTITIOUS agent runtime, customers and incidents",
  dev: DEV,
  rag: RAG,
  path: withKid(PATH, KID.MAIN),
  graph,
  scripts,
  files,
  evidence,
  state: resolveState(state),
  who: WHO,
}, FRONT));

const EVIDENCE = { 1: evidence1, 2: evidence2, 4: evidence4, 5: evidence5 } as const;

/** One of the other four cases. */
export const caseWalk = (n: 1 | 2 | 4 | 5): Company =>
  checked(otherCase(rookhollow, n, LABELS, { ...frontIn(FRONT, kidByNode(PATHS[n], KID.CASES.usual, { ...KID.CASES[n] }), resolveState(STATES[n])), evidence: EVIDENCE[n], pictures: undefined }));
