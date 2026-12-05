/* BM25 retriever: a line-for-line port of scripts/assets/retrieval.py, so the browser ranks exactly like the tests.
   build_explorer.py runs both on the same queries and fails the build if they disagree.
   Rules applied BEFORE ranking, as rights.search_contracts does server-side:
     1. status === "EXECUTED"   2. titleId filter                                                                 */
(function (root) {
  "use strict";
  const TOKEN = /[a-z0-9]+/g;
  const TERR_WORDS = { US: "United States", UK: "United Kingdom", DE: "Germany", FR: "France",
                       NORDICS: "Nordic Denmark Finland Iceland Norway Sweden" };

  function tok(s) { return s.toLowerCase().match(TOKEN) || []; }

  function standardQuery(titleName, territory) {
    return `"${titleName}" rights grant owner ${TERR_WORDS[territory] || territory} SVOD territory excluding music license holdback exclusive`;
  }

  /* chunks: [{chunkId, status, titleIds, text, ...}]. Returns hits with a per-term score breakdown, plus the
     size of the candidate pool after each filter so the UI can show the pipeline. */
  function search(chunks, query, opts) {
    const o = Object.assign({ titleId: null, k: 6, executedOnly: true, k1: 1.4, b: 0.75 }, opts || {});
    const afterStatus = o.executedOnly ? chunks.filter(c => c.status === "EXECUTED") : chunks;
    const pool = o.titleId ? afterStatus.filter(c => c.titleIds.includes(o.titleId)) : afterStatus;
    const stages = { total: chunks.length, afterStatus: afterStatus.length, afterTitle: pool.length,
                     droppedNonExecuted: chunks.length - afterStatus.length };
    const qterms = [...new Set(tok(query))].sort();
    if (!pool.length) return { hits: [], stages, qterms };
    const toks = pool.map(c => tok(c.text));
    const avg = toks.reduce((a, t) => a + t.length, 0) / Math.max(1, pool.length);
    const df = new Map();
    for (const ts of toks) for (const t of new Set(ts)) df.set(t, (df.get(t) || 0) + 1);
    const n = pool.length;
    const scored = pool.map((c, i) => {
      const tf = new Map(); for (const t of toks[i]) tf.set(t, (tf.get(t) || 0) + 1);
      const L = toks[i].length; let s = 0.0; const terms = [];
      for (const t of qterms) {
        const f = tf.get(t);
        if (f) {
          const d = df.get(t);
          const idf = Math.log(1 + (n - d + 0.5) / (d + 0.5));
          const contrib = idf * f * (o.k1 + 1) / (f + o.k1 * (1 - o.b + o.b * L / avg));
          s += contrib; terms.push({ term: t, tf: f, df: d, idf, contrib });
        }
      }
      return { score: s, chunk: c, terms, length: L };
    });
    scored.sort((a, b) => (b.score - a.score) || (a.chunk.chunkId < b.chunk.chunkId ? -1 : a.chunk.chunkId > b.chunk.chunkId ? 1 : 0));
    stages.avgLength = avg;
    return { hits: scored.slice(0, o.k), stages, qterms };
  }

  const api = { tok, search, standardQuery, TERR_WORDS };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.LMP_BM25 = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
