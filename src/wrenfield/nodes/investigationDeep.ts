// Step 26: the same job again, done by a DEEP agent: a plan, instruction files and a helper agent.
//   AGENT=deep npm run wren -- case-02-self-correction
import { ChatOllama } from "@langchain/ollama";
import { CompositeBackend, createDeepAgent, FilesystemBackend, StateBackend } from "deepagents";
import { AIMessage, createMiddleware, fakeModel, modelCallLimitMiddleware, todoListMiddleware, tool, ToolMessage, type BaseMessage } from "langchain";
import { seed, type Chunk } from "../lib/data.js";
import { mockToolCall } from "../lib/mock.js";
import { facts, settings } from "../lib/model.js";
import { runTool, TOOLS } from "../lib/tools.js";
import type { S, ToolCall } from "../state.js";

const MOCK = process.env.MOCK !== "0";
const { maxInvestigateTurns, maxToolCalls } = seed.rules.limits;
const SKILL = "/wrenfield/skills/ckd-coding/SKILL.md";
// The tools the library brings. They only touch the agent's own notes and files.
const BUILT_IN = new Set(["write_todos", "task", "ls", "read_file", "write_file", "edit_file", "glob", "grep"]);

// The library's file tools answer with a list of text blocks. Ollama only takes plain text.
const asText = (m: BaseMessage) => ToolMessage.isInstance(m) && Array.isArray(m.content)
  ? new ToolMessage({ content: m.text, tool_call_id: m.tool_call_id, name: m.name, id: m.id })
  : m;

const short = (name: string) => name.split(".")[1];
const full = (name: string) => Object.keys(TOOLS).find((n) => short(n) === name) ?? name;
const chartTools = (prefix: string) => Object.entries(TOOLS)
  .filter(([name]) => name.startsWith(prefix))
  .map(([name, t]) => tool(async () => "handled by the fence", { name: short(name), description: t.description, schema: t.schema as never }));

const say = (name: string, args: Record<string, unknown>, id: string) => new AIMessage({ content: "", tool_calls: [{ name, args, id }] });

// Mock models. The main one plans, reads the skill, asks the helper, then searches. The helper reads guidelines.
function scripted(caseId: string) {
  const calls: ToolCall[] = [];
  for (let turn = 0; turn <= maxToolCalls; turn++) {
    const call = mockToolCall(caseId, turn);
    if (call) calls.push(call);
  }
  const forHelper = calls.filter((c) => c.tool.startsWith("knowledge."));
  const forMain = calls.filter((c) => !c.tool.startsWith("knowledge."));
  const turn = (c: ToolCall, id: string) => say(TOOLS[c.tool] ? short(c.tool) : c.tool, c.args, id);

  const main = fakeModel()
    .respond(say("write_todos", { todos: [{ content: "Find evidence for each finding", status: "in_progress" }] }, "plan"))
    .respond(say("read_file", { file_path: SKILL }, "skill"));
  if (forHelper.length) main.respond(say("task", { description: "Find the coding rules for these findings.", subagent_type: "guideline_reader" }, "helper"));
  forMain.forEach((c, i) => main.respond(turn(c, `main-${i}`)));
  main.respond(new AIMessage("DONE"));

  const helper = fakeModel();
  forHelper.forEach((c, i) => helper.respond(turn(c, `helper-${i}`)));
  helper.respond(new AIMessage("Found the rules."));
  return { main, helper };
}

export async function investigationDeep(state: S) {
  const found: Chunk[] = [];
  const log: string[] = [];
  let turns = 0;
  let used = 0;
  let outOfBudget = false;

  // The same fence as step 25, plus one job: it enforces ONE tool budget for every agent that wears it.
  const fence = createMiddleware({
    name: "WrenfieldFence",
    wrapToolCall: async (request, handler) => {
      const name = request.toolCall.name;
      const args = request.toolCall.args;
      if (BUILT_IN.has(name)) {
        const detail = name === "read_file" ? ` ${args.file_path}` : name === "task" ? ` ${args.subagent_type}` : "";
        log.push(`deep: ${name}${detail}`);
        return handler(request);
      }
      const reply = (content: string) => new ToolMessage({ content, tool_call_id: request.toolCall.id! });
      if (used >= maxToolCalls) {
        outOfBudget = true;
        return reply("No tool calls left. Answer DONE.");
      }
      used++;
      const call = { tool: full(name), args };
      const result = await runTool(state, call);
      found.push(...result.found);
      log.push(`deep: ${call.tool} ${JSON.stringify(call.args)} -> ${result.note}`);
      return reply(result.found.map((c) => `[${c.chunkId}] ${c.text}`).join("\n") || result.note);
    },
    wrapModelCall: async (request, handler) => {
      turns++;
      return handler({ ...request, messages: request.messages.map(asText) });
    },
  });

  const mock = MOCK ? scripted(state.caseId) : null;
  const limits = () => modelCallLimitMiddleware({ runLimit: maxToolCalls + 4, exitBehavior: "end" });
  const helper = (name: string, description: string) => ({
    name, description,
    systemPrompt: "Search the guidelines, then report the rule in two sentences.",
    tools: chartTools("knowledge."),
    model: mock ? mock.helper : new ChatOllama(settings),
    middleware: [limits(), fence], // a helper wears ONLY the middleware you give it here
  });

  const agent = createDeepAgent({
    model: mock ? mock.main : new ChatOllama(settings),
    tools: chartTools("chart."),
    systemPrompt: "Gather the chart evidence for this review.",
    backend: new CompositeBackend(new StateBackend(), {
      "/wrenfield/": new FilesystemBackend({ rootDir: "src/wrenfield/deep", virtualMode: true }),
    }),
    memory: ["/wrenfield/AGENTS.md"],          // always in the prompt
    skills: ["/wrenfield/skills/"],            // only name and description, until the agent reads one
    permissions: [{ operations: ["write"], paths: ["/wrenfield/**"], mode: "deny" }],
    subagents: [
      helper("guideline_reader", "Reads coding guidelines. Cannot see the patient's chart."),
      // The library adds a "general-purpose" helper that would NOT wear the fence. Ours replaces it.
      helper("general-purpose", "Reads coding guidelines. Cannot see the patient's chart."),
    ],
    middleware: [todoListMiddleware(), limits(), fence], // the planning tool is opt-in
  });

  await agent.invoke({ messages: [{ role: "user", content: `RULE FINDINGS: ${JSON.stringify(state.findings)}\n${facts(state)}` }] });

  if (outOfBudget) log.push("deep: stopped searching (TOOL_BUDGET_EXHAUSTED)");
  return { evidence: found, turns, toolCalls: used, limits: outOfBudget ? ["TOOL_BUDGET_EXHAUSTED"] : [], log };
}
