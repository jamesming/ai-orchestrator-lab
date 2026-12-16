// Step 22: a SUPERVISOR picks which specialist goes next. Each specialist has its own, smaller set of tools.
import { Command, END, START, StateGraph, type LangGraphRunnableConfig } from "@langchain/langgraph";
import { State, type S } from "../state.js";
import { seed } from "../lib/data.js";
import { mockToolCall } from "../lib/mock.js";
import { askSupervisor, askTool } from "../lib/model.js";
import { runToolNode } from "./investigate.js";

const MOCK = process.env.MOCK !== "0";
const { maxInvestigateTurns } = seed.rules.limits;

// Which tools each specialist may use, by the first part of the tool's name.
const AGENTS = { chart_agent: "chart.", guideline_agent: "knowledge." } as const;
export type Agent = keyof typeof AGENTS;

// The mock supervisor looks at what the scripted model wants next, and sends it to the right specialist.
function mockRoute(caseId: string, turn: number): Agent | null {
  const call = mockToolCall(caseId, turn);
  if (!call) return null;
  return call.tool.startsWith(AGENTS.guideline_agent) ? "guideline_agent" : "chart_agent";
}

// The supervisor only routes. It reads no chart and calls no tool.
async function supervisor(state: S, config: LangGraphRunnableConfig) {
  const turns = state.turns ?? 0;
  if (turns >= maxInvestigateTurns) { // ONE budget, shared by everyone
    return new Command({ goto: END, update: { limits: ["TOOL_BUDGET_EXHAUSTED"], log: [`supervisor: stopped after ${turns} turns (TOOL_BUDGET_EXHAUSTED)`] } });
  }
  // A specialist with nothing to add ends the job. Without this, a real model can send it again and again.
  if (state.log.at(-1)?.endsWith(": nothing to look up")) return new Command({ goto: END, update: { log: ["supervisor: -> done"] } });
  const next = MOCK ? mockRoute(state.caseId, turns) : await askSupervisor(state);
  if (next) config.writer?.({ status: `${next} is looking` }); // step 24
  return new Command({ goto: next ?? END, update: { log: [`supervisor: -> ${next ?? "done"}`] } });
}

const specialist = (name: Agent) => async (state: S) => {
  const turns = (state.turns ?? 0) + 1;
  const call = MOCK ? mockToolCall(state.caseId, turns - 1) : await askTool(state, AGENTS[name]);
  if (!call) return { turns, log: [`${name}: nothing to look up`] };

  // A tool that belongs to the OTHER specialist is refused. It still costs a call.
  const other = Object.values(AGENTS).some((prefix) => prefix !== AGENTS[name] && call.tool.startsWith(prefix));
  if (other) {
    return { turns, toolCalls: (state.toolCalls ?? 0) + 1, log: [`${name}: ${call.tool} -> TOOL_NOT_ALLOWED`] };
  }
  return { turns, ...(await runToolNode({ ...state, pending: call })) };
};

export const team = new StateGraph(State)
  .addNode("supervisor", supervisor, { ends: ["chart_agent", "guideline_agent", END] })
  .addNode("chart_agent", specialist("chart_agent"))
  .addNode("guideline_agent", specialist("guideline_agent"))
  .addEdge(START, "supervisor")
  .addEdge("chart_agent", "supervisor")
  .addEdge("guideline_agent", "supervisor")
  .compile();

export async function investigation(state: S) {
  const out = await team.invoke({ ...state, log: [], limits: [] });
  return { evidence: out.evidence, turns: out.turns, toolCalls: out.toolCalls, limits: out.limits, log: out.log };
}
