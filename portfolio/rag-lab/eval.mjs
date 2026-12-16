// Run:  node eval.mjs
// Scores RETRIEVAL on its own, before any model writes an answer. A small labelled set: query -> the chunk that should come back.
// hit@1: right chunk first.  hit@3: right chunk in the top 3.  MRR (Mean Reciprocal Rank): average of 1/rank of the right chunk.
import { readFileSync } from "node:fs";
import { poolFor, STRICT, bm25, semantic, rrf, MODEL } from "./lib.mjs";

const T = "t-jvfm";
// The questions live in labels.json, so the LlamaIndex eval (llamaindex/eval.py) is scored on exactly the same ones.
// Each row: [query, patient (null = guidelines), the chunk that should come back, kind of query]
const labelled = JSON.parse(readFileSync(new URL("./labels.json", import.meta.url), "utf8"));

const methods = { keyword: (p, q) => bm25(p, q), meaning: (p, q) => semantic(p, q), hybrid: async (p, q) => rrf(bm25(p, q), await semantic(p, q)) };
const tally = Object.fromEntries(Object.keys(methods).map((m) => [m, { h1: 0, h3: 0, rr: 0, byKind: {} }]));
console.log(`Embedding model: ${MODEL}\n${STRICT ? "Strict: one patient at a time, as in the graph." : "Lab haystack: the whole practice's chart, guidelines searched separately. A toy corpus (15 chunks): the method is the point, not the numbers."}\n`);
console.log("query".padEnd(58) + "kind".padEnd(13) + Object.keys(methods).map((m) => m.padEnd(9)).join(""));
for (const [query, patient, want, kind] of labelled) {
  const pool = poolFor(T, patient, !patient);
  let line = query.padEnd(58) + kind.padEnd(13);
  for (const [m, run] of Object.entries(methods)) {
    const list = (await run(pool, query)).filter((r) => r.score > 0); // a zero score is a tie broken by ID order, not a retrieval
    const rank = list.findIndex((r) => r.chunk.chunkId === want) + 1;
    const t = tally[m]; t.h1 += rank === 1; t.h3 += rank > 0 && rank <= 3; t.rr += rank ? 1 / rank : 0;
    t.byKind[kind] = (t.byKind[kind] ?? 0) + (rank === 1);
    line += (rank === 1 ? "1st" : rank ? `#${rank}` : "miss").padEnd(9);
  }
  console.log(line);
}
const n = labelled.length;
console.log("\n" + "".padEnd(71) + "—".repeat(27));
for (const [label, f] of [["hit@1", (t) => t.h1 / n], ["hit@3", (t) => t.h3 / n], ["MRR", (t) => t.rr / n]])
  console.log(label.padEnd(71) + Object.keys(methods).map((m) => f(tally[m]).toFixed(2).padEnd(9)).join(""));
const kinds = [...new Set(labelled.map((l) => l[3]))];
console.log("\nHit@1 by kind of query:");
for (const k of kinds) console.log("  " + k.padEnd(13) + Object.keys(methods).map((m) => `${m} ${tally[m].byKind[k] ?? 0}/${labelled.filter((l) => l[3] === k).length}`.padEnd(16)).join(""));
