// Step 16: an assistant that reads for the VP of Distribution. It sits BESIDE the graph, not in it:
// it has read-only tools, and nothing it writes can change a decision.
import { ChatOllama } from "@langchain/ollama";
import { CompositeBackend, createDeepAgent, FilesystemBackend, StateBackend } from "deepagents";
import {
  AIMessage, createAgent, createMiddleware, fakeModel, modelCallLimitMiddleware, todoListMiddleware, tool, ToolMessage, type BaseMessage,
} from "langchain";
import { z } from "zod";
import { searchContracts } from "./bm25.js";
import { index, seed } from "./data.js";
import type { S } from "../state.js";

const MOCK = process.env.MOCK !== "0";
const DEEP = process.env.AGENT === "deep";
const SKILL = "/brief/skills/rights-check/SKILL.md";
// The tools deepagents brings. They only touch the agent's own notes and files.
const BUILT_IN = new Set(["write_todos", "task", "ls", "read_file", "write_file", "edit_file", "glob", "grep"]);

// Read-only tools. The model may pick only among this deal's titles.
const tools = (state: S) => [
  tool(async () => JSON.stringify(state.rights), { name: "rights_summary", description: "What the rules decided for each title, and why.", schema: z.strictObject({}) }),
  tool(async ({ titleId, query }) => searchContracts(index, query, titleId, 4).map((c) => `[${c.chunkId}] ${c.text}`).join("\n"), {
    name: "search_contracts", description: "Search the executed contracts for one title of this deal.",
    schema: z.strictObject({ titleId: z.enum(state.titleIds as [string, ...string[]]), query: z.string() }),
  }),
  tool(async () => JSON.stringify(seed.delegationPolicy), { name: "delegation_policy", description: "Which deals need a person.", schema: z.strictObject({}) }),
];

const ASK = "Write a note for the VP of Distribution about this paused deal: what is unusual and what to check, " +
  "in at most six short sentences. Never recommend a decision. " +
  "Before writing, check the records with your tools: the packet is only a summary. " +
  "Call each tool once (search_contracts once per title; contracts hold licence terms only, not Larkmoor's rules), then write the note, even if something is still unknown.";

// The mock model looks up two things and writes a fixed note.
const say = (name: string, args: Record<string, unknown>, id: string) => new AIMessage({ content: "", tool_calls: [{ name, args, id }] });
function scripted(state: S) {
  const model = fakeModel();
  if (DEEP) model.respond(say("write_todos", { todos: [{ content: "Check the packet", status: "in_progress" }] }, "plan"))
    .respond(say("read_file", { file_path: SKILL }, "skill"));
  return model
    .respond(say("rights_summary", {}, "a"))
    .respond(say("search_contracts", { titleId: state.titleIds[0], query: "exclusive license territory" }, "b"))
    .respond(new AIMessage("MOCK NOTE (a script wrote this, not a model)."));
}

// deepagents' file tools answer with a list of text blocks. Ollama only takes plain text.
const asText = (m: BaseMessage) => ToolMessage.isInstance(m) && Array.isArray(m.content)
  ? new ToolMessage({ content: m.text, tool_call_id: m.tool_call_id, name: m.name, id: m.id })
  : m;

export async function brief(state: S, packet: unknown) {
  const calls: string[] = [];
  const sources: string[] = [`decision packet: ${JSON.stringify(packet)}`];
  const own = tools(state);
  const allowed = new Set<string>(own.map((t) => t.name));

  // The fence: our tools and the library's note-keeping tools. Anything else is refused.
  const fence = createMiddleware({
    name: "BriefingFence",
    wrapToolCall: async (request, handler) => {
      const { name, args } = request.toolCall;
      if (!allowed.has(name) && !BUILT_IN.has(name)) {
        calls.push(`${name} -> TOOL_NOT_ALLOWED`);
        return new ToolMessage({ content: "TOOL_NOT_ALLOWED", tool_call_id: request.toolCall.id! });
      }
      calls.push(allowed.has(name) && Object.keys(args).length ? `${name} ${JSON.stringify(args)}` : name);
      const result = await handler(request);
      if (allowed.has(name) && ToolMessage.isInstance(result)) sources.push(`${name}: ${result.text}`);
      return result;
    },
    wrapModelCall: (request, handler) => handler({ ...request, messages: request.messages.map(asText) }),
  });

  const model = MOCK ? scripted(state) : new ChatOllama({
    model: process.env.OLLAMA_MODEL ?? "qwen4:35b-a3b",
    baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
    temperature: 0,
    think: false,
  });
  // A model that keeps searching stops here. recursionLimit (below) is LangGraph's own net, and must be higher.
  const limit = modelCallLimitMiddleware({ runLimit: 8, exitBehavior: "end" });

  const agent = DEEP
    ? createDeepAgent({
        model,
        tools: own,
        systemPrompt: ASK,
        backend: new CompositeBackend(new StateBackend(), {
          "/brief/": new FilesystemBackend({ rootDir: "src/larkmoor/brief", virtualMode: true }),
        }),
        memory: ["/brief/AGENTS.md"],      // always in the prompt
        skills: ["/brief/skills/"],        // only name and description, until the agent reads one
        permissions: [{ operations: ["write"], paths: ["/brief/**"], mode: "deny" }],
        // The library adds a "general-purpose" helper that would not wear the fence. This one replaces it.
        subagents: [{ name: "general-purpose", description: "Looks up facts.", systemPrompt: "Look it up.", tools: own, middleware: [fence] }],
        middleware: [todoListMiddleware(), limit, fence],
      })
    : createAgent({ model, tools: own, systemPrompt: ASK, middleware: [limit, fence] });

  const out = await agent.invoke(
    { messages: [{ role: "user", content: `DECISION PACKET:\n${JSON.stringify(packet)}` }] },
    { recursionLimit: 100 },
  );
  const replies = out.messages.filter((m: BaseMessage) => AIMessage.isInstance(m)) as AIMessage[];
  // Code, not the model, says whether anything was looked up. A model can claim it "checked the records".
  const unchecked = sources.length === 1 ? "[UNCHECKED: the model called none of your tools]\n" : "";
  return {
    note: unchecked + (replies.at(-1)?.text ?? ""),
    sources,
    calls,
    modelCalls: replies.length,
    inputTokens: replies.reduce((n, m) => n + (m.usage_metadata?.input_tokens ?? 0), 0),
  };
}
