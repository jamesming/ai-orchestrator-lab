// Step 18: one search per task, all at the same time.
import { Send } from "@langchain/langgraph";
import { callTool } from "../lib/mcp.js";
import { chartQuery, guidelineQueries } from "../lib/queries.js";
import type { Chunk } from "../lib/data.js";
import { BACKEND } from "../lib/search.js";
import type { S } from "../state.js";

// What ONE task gets. Not the whole review folder: only what it needs to do its search.
export type Search = { session: S["session"]; tool: "search_chart" | "search_guidelines"; query: string; k: number };

// A router that returns a list of Sends instead of one node name. The list can be any length.
export function planSearches(state: S) {
  const send = (tool: Search["tool"], query: string, k: number) =>
    new Send("retrieve_evidence", { session: state.session, tool, query, k });
  return [
    send("search_chart", chartQuery(state.findings), 8),
    ...guidelineQueries(state.findings).map((query) => send("search_guidelines", query, 2)),
  ];
}

export async function retrieveEvidence(search: Search) {
  const found: Chunk[] = await callTool(search.session, search.tool, { query: search.query, k: search.k });
  const ids = found.map((c) => c.chunkId.replace(/^\w+:pt-\d+:/, "")).join(", ") || "nothing";
  return { evidence: found, log: [`retrieve_evidence (mcp, ${BACKEND}): ${search.tool} -> ${ids}`] };
}
