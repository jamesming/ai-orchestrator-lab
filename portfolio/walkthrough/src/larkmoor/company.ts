import { checked, resolveState, type Company } from "../company";
import evidence from "./evidence.generated.json";
import files from "./files.generated.json";
import graph from "./graph.generated.json";
import { PATH } from "./path";
import scripts from "./scripts.generated.json";
import state from "./state.generated.json";

export const larkmoor: Company = checked({
  id: "larkmoor",
  title: "Larkmoor graph, step by step",
  brand: "Larkmoor Pictures · FICTITIOUS studio, buyers and deals",
  path: PATH,
  graph,
  scripts,
  files,
  evidence,
  state: resolveState(state),
  who: {
    buyer: { label: "🎬 Buyer", color: "#60a5fa" },
    approver: { label: "🧑‍⚖️ Approver", color: "#34d399" },
    agent: { label: "🤖 Agent", color: "#fbbf24" },
    system: { label: "🔒 Rights system", color: "#f87171" },
  },
});
