// Step 13: the tool loop. The one place the model chooses what to do next, inside hard limits.
import { seed } from "../lib/data.js";
import { mockToolCall } from "../lib/mock.js";
import { askTool } from "../lib/model.js";
import { runTool } from "../lib/tools.js";
import type { S } from "../state.js";

const { maxInvestigateTurns, maxToolCalls } = seed.rules.limits;
const MOCK = process.env.MOCK !== "0";

// One model turn: pick a tool call, or say "done".
export async function investigate(state: S) {
  const turns = state.turns ?? 0;
  if (turns >= maxInvestigateTurns) {
    return { pending: null, limits: ["TOOL_BUDGET_EXHAUSTED"], log: [`investigate: stopped after ${turns} turns (TOOL_BUDGET_EXHAUSTED)`] };
  }
  const call = MOCK ? mockToolCall(state.caseId, turns) : await askTool(state);
  return { turns: turns + 1, pending: call, log: [`investigate turn ${turns + 1} (${MOCK ? "mock" : "qwen"}): ${call ? call.tool : "done"}`] };
}

export const afterInvestigate = (state: S) => (state.pending ? "run_tool" : "check_evidence");

// Run the requested call. A refused call still counts against the budget.
export async function runToolNode(state: S) {
  const used = state.toolCalls ?? 0;
  if (used >= maxToolCalls) return { pending: null, limits: ["TOOL_BUDGET_EXHAUSTED"], log: ["run_tool: no calls left"] };
  const call = state.pending!;
  const { found, note } = await runTool(state, call);
  return { toolCalls: used + 1, evidence: found, log: [`run_tool: ${call.tool} ${JSON.stringify(call.args)} -> ${note}`] };
}
