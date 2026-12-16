// Step 12 version (Step 5b called searchReferences directly; now the search lives in rating-mcp):
// Step 5b: find the manual and grant sections behind the numbers. Retrieval is a tool call (no LLM), so it is deterministic.
// Runs after enrich: enrich fetched the claims and inspection date; this fetches the document wording the rating and the authority check follow.
import { callTool } from "../lib/mcp.js";
import { TOPICS, type Passage } from "../lib/references.js";
import type { S } from "../state.js";

export async function retrieveReferences(state: S) {
  const seen = new Map<string, Passage>();
  for (const q of Object.values(TOPICS)) for (const p of (await callTool("rating_search_references", { query: q, k: 1 })) as Passage[]) if (!seen.has(p.chunkId)) seen.set(p.chunkId, p);
  const references = [...seen.values()].sort((a, b) => (a.chunkId < b.chunkId ? -1 : 1));
  return {
    references,
    log: [`retrieve_references (mcp): ${references.length} sections -> ${references.map((p) => `${p.docId} §${p.clause}`).join(", ")}`],
  };
}
