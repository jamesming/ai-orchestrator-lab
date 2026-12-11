import { checked, resolveState, type Company } from "../company";
import evidence from "./evidence.generated.json";
import files from "./files.generated.json";
import graph from "./graph.generated.json";
import { PATH } from "./path";
import scripts from "./scripts.generated.json";
import state from "./state.generated.json";

export const wrenfield: Company = checked({
  id: "wrenfield",
  title: "Wrenfield graph, step by step",
  brand: "Wrenfield · SYNTHETIC - NOT A REAL PATIENT · not medical advice",
  path: PATH,
  graph,
  scripts,
  files,
  evidence,
  state: resolveState(state),
  who: {
    clinician: { label: "🩺 Clinician", color: "#34d399" },
    coder: { label: "🧾 Coding reviewer", color: "#60a5fa" },
    agent: { label: "🤖 Agent", color: "#fbbf24" },
    system: { label: "🔒 Records system", color: "#f87171" },
  },
});
