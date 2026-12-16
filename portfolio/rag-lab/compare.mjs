// Run:  node compare.mjs            (a few hand-picked queries, three searches side by side)
//       node compare.mjs "your own query" pt-1002
import { poolFor, STRICT, bm25, semantic, rrf, short, MODEL } from "./lib.mjs";

const T = "t-jvfm";
const demo = [
  ["worsening renal impairment", "pt-1002", "Same idea as 'Kidney function lower', with no word in common."],
  ["heart pumping weakly", "pt-1003", "The echo says 'ejection fraction 30 percent'. Nothing here says 'heart' or 'weak'."],
  ["ejection fraction 30", "pt-1003", "An exact phrase: keyword search should be perfect here."],
  ["I12.9", null, "A code. Embeddings blur numbers and codes; keyword search matches them exactly."],
  ["can an inhaler alone prove COPD", null, "A question, answered by a guideline sentence worded differently."],
];

const args = process.argv.slice(2).filter((a) => a !== "--strict");
const runs = args[0] ? [[args[0], args[1] ?? null, ""]] : demo;
console.log(`Embedding model: ${MODEL}`);
console.log(STRICT ? "Filter first, as the real graph does: this practice, this patient, verified senders, readable scans.\n"
  : "Lab haystack: every verified chart chunk of the practice (guidelines searched separately), so ranking has something to rank. (Use --strict for the real one-patient filter.)\n");

for (const [query, patient, why] of runs) {
  const pool = poolFor(T, patient, !patient);
  const kw = bm25(pool, query), sem = await semantic(pool, query), mix = rrf(kw, sem);
  console.log(`QUERY: "${query}"   (searching ${pool.length} chunks)${why ? `\n  ${why}` : ""}`);
  const row = (name, list, scored) => console.log(`  ${name.padEnd(9)} ` + list.slice(0, 3).map((r) => `${short(r.chunk.chunkId)}${scored ? ` (${r.score.toFixed(2)})` : ""}`).join("  |  "));
  row("keyword", kw, true);
  if (kw[0].score === 0) console.log("            ^ no keyword matched at all: these are just the first chunks in ID order, returned with a straight face");
  row("meaning", sem, true);
  row("hybrid", mix, false);
  console.log();
}
