// Step 12: the graph's connection to billing-mcp. Like Day 6, but we call tools directly
// from code instead of letting a model choose them (LLM nodes get read tools only; see PATTERNS.md section 1).
import { MCPAdapter } from "@langchain/mcp-adapters";

const serverFile = new URL("../servers/billing-mcp.ts", import.meta.url).pathname;
export const mcp = new MCPAdapter({
  servers: { billing: { transport: "stdio", command: "npx", args: ["tsx", serverFile] } },
});

let tools: Awaited<ReturnType<typeof mcp.listTools>> | undefined;

// callTool("get_verified_ocg", {...}) -> parsed JSON. Throws with the server's error code if the tool refuses.
export async function callTool(name: string, args: Record<string, unknown>) {
  tools ??= await mcp.listTools();
  const tool = tools.find((t) => t.name === `billing_${name}`);
  if (!tool) throw new Error(`billing-mcp has no tool ${name}`);
  const out = await tool.invoke(args);
  const text = typeof out === "string" ? out : JSON.stringify(out);
  try { return JSON.parse(text); } catch { throw new Error(text); }
}
