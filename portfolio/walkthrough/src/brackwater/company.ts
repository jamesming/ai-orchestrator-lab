import { checked, resolveState, type Company } from "../company";
import evidence from "./evidence.generated.json";
import files from "./files.generated.json";
import graph from "./graph.generated.json";
import { PATH } from "./path";
import scripts from "./scripts.generated.json";
import state from "./state.generated.json";

export const brackwater: Company = checked({
  id: "brackwater",
  title: "Brackwater graph, step by step",
  brand: "Brackwater · LangGraph · fictitious demo data",
  path: PATH,
  graph,
  scripts,
  files,
  evidence,
  state: resolveState(state),
  who: {
    broker: { label: "📨 Broker", color: "#60a5fa" },
    agent: { label: "🤖 Agent", color: "#fbbf24" },
    underwriter: { label: "👤 Senior underwriter", color: "#34d399" },
  },
});
