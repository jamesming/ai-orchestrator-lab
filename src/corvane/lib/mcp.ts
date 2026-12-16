// Step 12: the graph's connection to corvane-mcp. Like Day 6, but we call tools directly
// from code instead of letting a model choose them (LLM nodes get read tools only; see PATTERNS.md section 1).
import { MCPAdapter } from "@langchain/mcp-adapters";

// The server inherits our environment, so CORVANE_WORK (step 15) reaches it. (Without env, the SDK passes it only PATH, HOME and a few more.)
const env = Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined));
const serverFile = new URL("../servers/corvane-mcp.ts", import.meta.url).pathname;
export const mcp = new MCPAdapter({
  servers: { cold: { transport: "stdio", command: "npx", args: ["tsx", serverFile], env } },
});

let tools: Awaited<ReturnType<typeof mcp.listTools>> | undefined;

// callTool("get_calibration", {...}) -> parsed JSON. Throws with the server's error code if the tool refuses.
export async function callTool(name: string, args: Record<string, unknown>) {
  tools ??= await mcp.listTools();
  const tool = tools.find((t) => t.name === `cold_${name}`);
  if (!tool) throw new Error(`corvane-mcp has no tool ${name}`);
  const out = await tool.invoke(args);
  const text = typeof out === "string" ? out : JSON.stringify(out);
  try { return JSON.parse(text); } catch { throw new Error(text); }
}
