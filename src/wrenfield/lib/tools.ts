// Step 13: the fence around the model's tool calls. An allowlist plus strict argument shapes.
import { z } from "zod";
import { callTool } from "./mcp.js";
import type { Chunk } from "./data.js";
import type { S, ToolCall } from "../state.js";

const Query = z.strictObject({ query: z.string(), k: z.number().int().min(1).max(10).default(8) });

// Only READ tools. Note what no schema has: a patient or a practice.
export const TOOLS: Record<string, { description: string; schema: z.ZodType; run: (state: S, args: any) => Promise<Chunk[]> }> = {
  "chart.search_chart": { description: "Search the open patient's chart notes.", schema: Query,
    run: (s, a) => callTool(s.session, "search_chart", a) },
  "chart.get_chunk": { description: "Fetch one line by ID.", schema: z.strictObject({ chunkId: z.string() }),
    run: (s, a) => callTool(s.session, "get_chunk", a) },
  "chart.get_labs": { description: "The open patient's lab results (already loaded).", schema: z.strictObject({}),
    run: async () => [] },
  "knowledge.search_guidelines": { description: "Search the guideline library.", schema: Query,
    run: (s, a) => callTool(s.session, "search_guidelines", a) },
};

export async function runTool(state: S, call: ToolCall): Promise<{ found: Chunk[]; note: string }> {
  const tool = TOOLS[call.tool];
  if (!tool) return { found: [], note: "TOOL_NOT_ALLOWED" };
  const args = tool.schema.safeParse(call.args);
  if (!args.success) {
    const unknown = args.error.issues.flatMap((i) => (i.code === "unrecognized_keys" ? i.keys : []));
    return { found: [], note: unknown.length ? `SCHEMA_REJECTED: unknown key ${unknown.join(", ")}` : "SCHEMA_REJECTED" };
  }
  try {
    const found = await tool.run(state, args.data);
    return { found, note: `${found.length} line(s)` };
  } catch (e) {
    return { found: [], note: `FAILED: ${(e as Error).message.slice(0, 80)}` };
  }
}
