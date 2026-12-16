// Step 12 version (Step 5b called searchGuidelines directly; now the search lives in billing-mcp):
// Step 5b: find the guideline clauses behind the rules. Retrieval is a tool call (no LLM), so it is deterministic.
// Runs after enrich: enrich fetched the typed rules, this fetches the PDF wording that backs each one.
import { callTool } from "../lib/mcp.js";
import { TOPICS, type Passage } from "../lib/guidelines.js";
import type { S } from "../state.js";

export async function retrieveGuidelines(state: S) {
  const seen = new Map<string, Passage>();
  for (const q of Object.values(TOPICS)) for (const p of (await callTool("search_guidelines", { clientId: state.clientId, query: q, k: 1 })) as Passage[]) if (!seen.has(p.chunkId)) seen.set(p.chunkId, p);
  const guidelines = [...seen.values()].sort((a, b) => (a.chunkId < b.chunkId ? -1 : 1));
  return {
    guidelines,
    log: [`retrieve_guidelines (mcp): ${guidelines.length} clauses by ${guidelines[0]?.via ?? "nothing"} from ${state.ocg.ocgId}.pdf -> ${guidelines.map((p) => p.clause).join(", ")}`],
  };
}
