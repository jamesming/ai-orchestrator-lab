// Step 12 version (Step 5b called searchReferences directly; now the search lives in corvane-mcp):
// Step 5b: find the reference clauses behind the numbers. Retrieval is a tool call (no LLM), so it is deterministic.
// Runs after enrich: enrich fetched the typed facts (budget, custody, calibration); this fetches the document wording behind them.
import { callTool } from "../lib/mcp.js";
import { TOPICS, type Passage } from "../lib/references.js";
import type { S } from "../state.js";

export async function retrieveReferences(state: S) {
  const seen = new Map<string, Passage>();
  for (const q of Object.values(TOPICS)) for (const p of (await callTool("search_references", { shipmentId: state.shipmentId, query: q, k: 1 })) as Passage[]) if (!seen.has(p.chunkId)) seen.set(p.chunkId, p);
  const references = [...seen.values()].sort((a, b) => (a.chunkId < b.chunkId ? -1 : 1));
  return {
    references,
    log: [`retrieve_references (mcp): ${references.length} clauses -> ${references.map((p) => `${p.docId} §${p.clause}`).join(", ")}`],
  };
}
