// Step 25: the same job as "investigation", done by LangChain's ready-made agent plus middleware.
//   AGENT=prebuilt npm run wren -- case-02-self-correction
import { ChatOllama } from "@langchain/ollama";
import { AIMessage, createAgent, createMiddleware, fakeModel, modelCallLimitMiddleware, tool, toolCallLimitMiddleware, ToolMessage } from "langchain";
import { seed, type Chunk } from "../lib/data.js";
import { mockToolCall } from "../lib/mock.js";
import { facts, settings } from "../lib/model.js";
import { runTool, TOOLS } from "../lib/tools.js";
import type { S } from "../state.js";

const MOCK = process.env.MOCK !== "0";
const { maxInvestigateTurns, maxToolCalls } = seed.rules.limits;

// Tool names sent to a model can't contain dots. A name we don't know is passed through, to be refused.
const short = (name: string) => name.split(".")[1];
const full = (name: string) => Object.keys(TOOLS).find((n) => short(n) === name) ?? name;

// The mock model plays the script in case.json, one reply per turn.
function scripted(caseId: string) {
  const model = fakeModel();
  for (let turn = 0; turn <= maxInvestigateTurns; turn++) {
    const call = mockToolCall(caseId, turn);
    const name = call && (TOOLS[call.tool] ? short(call.tool) : call.tool);
    model.respond(new AIMessage({ content: "", tool_calls: call ? [{ name: name!, args: call.args, id: `call-${turn}` }] : [] }));
  }
  return model;
}

export async function investigationAgent(state: S) {
  const found: Chunk[] = [];
  const log: string[] = [];
  let turns = 0;
  let used = 0;
  let wanted = false; // did the last reply ask for another tool?

  // Our fence, as middleware: every tool call goes through runTool, never straight to the tool.
  // It keeps the allowlist, the strict schemas, and the patient taken from the session.
  const fence = createMiddleware({
    name: "WrenfieldFence",
    wrapToolCall: async (request) => {
      const call = { tool: full(request.toolCall.name), args: request.toolCall.args };
      const result = await runTool(state, call);
      used++;
      found.push(...result.found);
      log.push(`agent: ${call.tool} ${JSON.stringify(call.args)} -> ${result.note}`);
      const lines = result.found.map((c) => `[${c.chunkId}] ${c.text}`).join("\n");
      return new ToolMessage({ content: lines || result.note, tool_call_id: request.toolCall.id! });
    },
    wrapModelCall: async (request, handler) => {
      turns++;
      const reply = await handler(request);
      wanted = !!(reply as AIMessage).tool_calls?.length;
      return reply;
    },
  });

  const agent = createAgent({
    model: MOCK ? scripted(state.caseId) : new ChatOllama(settings),
    // The model sees each tool's name and shape. The fence above is what actually runs.
    tools: Object.entries(TOOLS).map(([name, t]) =>
      tool(async () => "handled by the fence", { name: short(name), description: t.description, schema: t.schema as never })),
    systemPrompt: "You are gathering chart evidence for a chronic condition review. If the EVIDENCE is enough, " +
      "answer DONE without calling a tool. Otherwise call one tool.",
    middleware: [
      modelCallLimitMiddleware({ runLimit: maxInvestigateTurns, exitBehavior: "end" }),
      toolCallLimitMiddleware({ runLimit: maxToolCalls, exitBehavior: "continue" }),
      fence,
    ],
  });
  await agent.invoke({ messages: [{ role: "user", content: `RULE FINDINGS: ${JSON.stringify(state.findings)}\n${facts(state)}` }] });

  const exhausted = turns >= maxInvestigateTurns && wanted;
  if (exhausted) log.push(`agent: stopped after ${turns} turns (TOOL_BUDGET_EXHAUSTED)`);
  return { evidence: found, turns, toolCalls: used, limits: exhausted ? ["TOOL_BUDGET_EXHAUSTED"] : [], log };
}
