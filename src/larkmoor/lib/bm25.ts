// Step 5: the contract search (BM25), same rules as portfolio/larkmoor-pictures/explorer/bm25.js.
// Filters FIRST (status = EXECUTED, then titleId), then ranks.
import type { Chunk } from "./data.js";

const tok = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];

export function searchContracts(chunks: Chunk[], query: string, titleId: string, k = 6) {
  const pool = chunks.filter((c) => c.status === "EXECUTED" && c.titleIds.includes(titleId));
  const toks = pool.map((c) => tok(c.text));
  const avg = toks.reduce((sum, t) => sum + t.length, 0) / Math.max(1, pool.length);
  const df = new Map<string, number>();
  for (const ts of toks) for (const t of new Set(ts)) df.set(t, (df.get(t) ?? 0) + 1);
  const terms = [...new Set(tok(query))].sort();
  const scored = pool.map((chunk, i) => {
    const tf = new Map<string, number>();
    for (const t of toks[i]) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const t of terms) {
      const f = tf.get(t);
      if (!f) continue;
      const d = df.get(t)!;
      const idf = Math.log(1 + (pool.length - d + 0.5) / (d + 0.5));
      score += (idf * f * 2.4) / (f + 1.4 * (0.25 + (0.75 * toks[i].length) / avg));
    }
    return { score, chunk };
  });
  scored.sort((a, b) => b.score - a.score || (a.chunk.chunkId < b.chunk.chunkId ? -1 : 1));
  return scored.slice(0, k).map((s) => s.chunk);
}

// The fixed query retrieve_rights sends for every title.
const TERRITORY_WORDS: Record<string, string> = {
  US: "United States", UK: "United Kingdom", DE: "Germany", FR: "France", NORDICS: "Nordic Denmark Finland Iceland Norway Sweden",
};
export const rightsQuery = (titleName: string, territory: string) =>
  `"${titleName}" rights grant owner ${TERRITORY_WORDS[territory] ?? territory} SVOD territory excluding music license holdback exclusive`;
