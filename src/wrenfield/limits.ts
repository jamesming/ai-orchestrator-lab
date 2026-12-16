// Step 27: what can an agent's file tools and helpers really reach? No model and no network.
//   npm run wren:limits
import { createDeepAgent, FilesystemBackend, LocalShellBackend } from "deepagents";
import { AIMessage, createMiddleware, fakeModel, tool } from "langchain";
import { z } from "zod";

const root = "src/wrenfield/deep";
const call = (name: string, args: Record<string, unknown>) => new AIMessage({ content: "", tool_calls: [{ name, args, id: `${name}-1` }] });

// 1. A folder backend with virtualMode: paths can't climb out.
const disk = new FilesystemBackend({ rootDir: root, virtualMode: true });
const read = await disk.read("/../lib/token.ts");
console.log("folder backend reads ../lib/token.ts ->", read.error ? "REFUSED" : "ALLOWED");

// 2. A shell backend on the same folder. virtualMode does not apply to commands.
const shell = new LocalShellBackend({ rootDir: root, virtualMode: true });
const ran = await shell.execute("grep -c SECRET ../lib/token.ts");
console.log("shell command reads the same file   ->", ran.exitCode === 0 ? `ALLOWED (${ran.output.trim()} lines name SECRET)` : "REFUSED");

// 3. Does my middleware run inside the built-in helper?
const seen: string[] = [];
const spy = createMiddleware({ name: "Spy", wrapToolCall: (request, handler) => { seen.push(request.toolCall.name); return handler(request); } });
const lookUp = tool(async () => "a chart line", { name: "look_up", description: "Look something up.", schema: z.object({}) });
const model = fakeModel()
  .respond(call("task", { description: "look it up", subagent_type: "general-purpose" }))
  .respond(call("look_up", {}))            // said INSIDE the helper
  .respond(new AIMessage("helper done"))
  .respond(new AIMessage("done"));
await createDeepAgent({ model, tools: [lookUp], middleware: [spy] })
  .invoke({ messages: [{ role: "user", content: "go" }] });
console.log("my middleware saw                   ->", seen.join(", "));
