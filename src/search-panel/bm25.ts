// BM25 (a keyword ranking) with its scores kept, for the searches that don't return them.
// Same formula and tie-break as each company's own search.
const tok = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];

export function bm25(pool: { chunkId: string; text: string }[], query: string, k: number) {
  const toks = pool.map((c) => tok(c.text));
  const avg = toks.reduce((s, t) => s + t.length, 0) / Math.max(1, pool.length);
  const df = new Map<string, number>();
  for (const ts of toks) for (const t of new Set(ts)) df.set(t, (df.get(t) ?? 0) + 1);
  const terms = [...new Set(tok(query))].sort();
  return pool.map((c, i) => {
    let score = 0;
    for (const t of terms) {
      const f = toks[i].filter((w) => w === t).length;
      if (!f) continue;
      const d = df.get(t)!;
      score += (Math.log(1 + (pool.length - d + 0.5) / (d + 0.5)) * f * 2.4) / (f + 1.4 * (0.25 + (0.75 * toks[i].length) / avg));
    }
    return { chunkId: c.chunkId, text: c.text, score };
  }).filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || (a.chunkId < b.chunkId ? -1 : 1))
    .slice(0, k);
}
