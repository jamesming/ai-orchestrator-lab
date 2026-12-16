// Steps 12-13: the graph's connection to the MCP servers. Like Day 6, but we call tools directly
// from code instead of letting a model choose them (LLM nodes never get write tools; see PATTERNS.md section 1).
import { MCPAdapter } from "@langchain/mcp-adapters";

const server = (file: string) => ({
  transport: "stdio" as const, command: "npx", args: ["tsx", new URL(`../servers/${file}`, import.meta.url).pathname],
});

export const mcp = new MCPAdapter({ servers: { rating: server("rating-mcp.ts"), comms: server("comms-mcp.ts") } });

let tools: Awaited<ReturnType<typeof mcp.listTools>> | undefined;

// callTool("rating_issue_binder", {...}) -> parsed JSON. Throws with the server's error code if the tool refuses.
export async function callTool(name: string, args: Record<string, unknown>) {
  tools ??= await mcp.listTools();
  const tool = tools.find((t) => t.name === name); // the adapter names each tool <server>_<tool>
  if (!tool) throw new Error(`no MCP tool ${name}`);
  const out = await tool.invoke(args);
  const text = typeof out === "string" ? out : JSON.stringify(out);
  try { return JSON.parse(text); } catch { throw new Error(text); }
}
