// Step 12 version: the same node, but the search now happens inside rights-mcp.
import { db, type Chunk } from "../lib/data.js";
import { rightsQuery } from "../lib/bm25.js";
import { callTool } from "../lib/mcp.js";
import type { S } from "../state.js";

export async function retrieveRights(state: S) {
  const titleIds: string[] = [];
  const evidence: Record<string, Chunk[]> = {};
  for (const name of state.request.titleNames) {
    const row = db.prepare("SELECT title_id FROM titles WHERE name = ?").get(name) as { title_id: string } | undefined;
    if (!row) throw new Error(`Unknown title "${name}"`);
    titleIds.push(row.title_id);
    evidence[row.title_id] = await callTool("search_contracts", {
      query: rightsQuery(name, state.request.territory), titleId: row.title_id, k: 6,
    });
  }
  return {
    titleIds,
    evidence,
    log: titleIds.map((t) => `retrieve (mcp): ${t} -> ${evidence[t].map((c) => c.chunkId).slice(0, 3).join(", ")}, ...`),
  };
}
