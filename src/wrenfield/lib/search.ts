// Steps 5 and 12b: search over chart notes and guidelines, on a vector database (Qdrant).
// The important part is not the ranking. It's that we FILTER FIRST, then rank.
import { seed, type Chunk } from "./data.js";
import { nearest, type Condition } from "./vector.js";

const tok = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];

export const rank = (pool: Chunk[], query: string, k: number): Chunk[] => rankScored(pool, query, k).map((s) => s.chunk);

// The same ranking with the scores kept, for the search panel. A score of 0 means no word matched.
export function rankScored(pool: Chunk[], query: string, k: number): { score: number; chunk: Chunk }[] {
  const toks = pool.map((c) => tok(c.text));
  const avg = toks.reduce((sum, t) => sum + t.length, 0) / Math.max(1, pool.length);
  const df = new Map<string, number>();
  for (const ts of toks) for (const t of new Set(ts)) df.set(t, (df.get(t) ?? 0) + 1);
  const terms = [...new Set(tok(query))].sort();
  const scored = pool.map((chunk, i) => {
    let score = 0;
    for (const t of terms) {
      const f = toks[i].filter((x) => x === t).length;
      if (!f) continue;
      const d = df.get(t)!;
      const idf = Math.log(1 + (pool.length - d + 0.5) / (d + 0.5));
      score += (idf * f * 2.4) / (f + 1.4 * (0.25 + (0.75 * toks[i].length) / avg));
    }
    return { score, chunk };
  });
  scored.sort((a, b) => b.score - a.score || (a.chunk.chunkId < b.chunk.chunkId ? -1 : 1));
  return scored.slice(0, k);
}

// What this session is allowed to see: this practice, this patient, verified senders, readable scans.
export const visibleToSession = (c: Chunk, s: { tenantId: string; patientId: string }) =>
  c.tenantId === s.tenantId && c.patientId === s.patientId && c.verifiedSource && c.ocrConfidence >= seed.rules.ocrMinConfidence;

// Which search runs. The vector database is the default. WREN_SEARCH=bm25 gives you the old keyword search, to compare.
// There is no automatic fallback: if Qdrant is down, the search fails and says so.
export const BACKEND = process.env.WREN_SEARCH === "bm25" ? "bm25" : "qdrant";

type Who = { tenantId: string; patientId: string };

// The same rule as visibleToSession, written for the database, so it is applied INSIDE Qdrant, before ranking.
export const sessionFilter = (s: Who): Condition[] => [
  { key: "tenantId", match: { value: s.tenantId } },
  { key: "patientId", match: { value: s.patientId } },
  { key: "verifiedSource", match: { value: true } },
  { key: "ocrConfidence", range: { gte: seed.rules.ocrMinConfidence } },
];

// Qdrant answers with IDs. The text comes from our own records, and every line is checked again on the way out.
function load(all: Chunk[], ids: string[], allowed: (c: Chunk) => boolean): Chunk[] {
  return ids.map((id) => {
    const chunk = all.find((c) => c.chunkId === id);
    if (!chunk) throw new Error("INDEX_OUT_OF_DATE: Qdrant returned a chunk we don't have. Run npm run wren:index");
    if (!allowed(chunk)) throw new Error("FILTER_BREACH: Qdrant returned a chunk this search is not allowed to see");
    return chunk;
  });
}

export async function searchChart(all: Chunk[], session: Who, query: string, k = 8): Promise<Chunk[]> {
  const allowed = (c: Chunk) => visibleToSession(c, session);
  if (BACKEND === "bm25") return rank(all.filter(allowed), query, k);
  return load(all, await nearest(query, sessionFilter(session), k), allowed);
}

// Guidelines are shared by every practice and contain no patient data.
export async function searchGuidelines(all: Chunk[], query: string, k = 3): Promise<Chunk[]> {
  const allowed = (c: Chunk) => c.docType === "guideline";
  if (BACKEND === "bm25") return rank(all.filter(allowed), query, k);
  return load(all, await nearest(query, [{ key: "docType", match: { value: "guideline" } }], k), allowed);
}
