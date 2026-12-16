// Does meaning search help on Fellwright's guideline PDFs? Keyword (BM25) vs meaning (embeddings) vs hybrid (both, merged with RRF),
// on 18 labelled questions asked of two clients' guidelines (36 trials), plus off-topic questions that should find nothing.
// Run: node eval-ocg.mjs        (needs the embedding server for the questions; the clause vectors come from the saved file)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";

const dir = new URL("../fellwright-quist/fixtures/ocg/index/", import.meta.url);
const chunks = readFileSync(new URL("chunks.jsonl", dir), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const saved = JSON.parse(readFileSync(new URL("embeddings.json", dir), "utf8"));
const unpack = (b64) => { const b = Buffer.from(b64, "base64"); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const vec = new Map(Object.entries(saved.chunks).map(([k, v]) => [k, unpack(v)]));
const cos = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / Math.sqrt(x * y); };
const tok = (s) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];

const QUESTIONS = [
  ["paraphrase", "Is it okay to charge the client for a chat between two of our own lawyers?", "s4"],
  ["paraphrase", "Can one person put in a whole day, like twelve hours, on a single invoice?", "s3c"],
  ["paraphrase", "May I lump several different tasks into a single line on the bill?", "s3b"],
  ["paraphrase", "What is the most we can charge for a senior lawyer's time?", "s2"],
  ["paraphrase", "Do I need the client's blessing before buying something expensive for the case?", "s5"],
  ["paraphrase", "How finely should work durations be tracked?", "s3a"],
  ["paraphrase", "What do I do if the work will cost more than we agreed?", "s6"],
  ["paraphrase", "Where do I send the finished bill, and can that address change by email?", "s7"],
  ["keywords", "block billing prohibited", "s3b"],
  ["keywords", "increments of 0.1 hour recorded", "s3a"],
  ["keywords", "internal conferences not billable", "s4"],
  ["keywords", "expense over $1,000 pre-approval receipt", "s5"],
  // The six fixed questions src/fellwright/lib/guidelines.ts TOPICS asks (written in the guideline's own words).
  ["node", "block billing prohibited each task separately own time entry", "s3b"],
  ["node", "internal conferences between firm personnel not billable no-charge", "s4"],
  ["node", "hourly rate cap partner associate paralegal per hour", "s2"],
  ["node", "record time in increments of hour tenths", "s3a"],
  ["node", "more than hours per day per timekeeper", "s3c"],
  ["node", "expense over requires pre-approval receipt", "s5"],
];
const OFF = ["What is the capital of France?", "How do I bake sourdough bread?", "Which pizza toppings are the best?"];

const URL_ = process.env.EMBED_URL ?? "http://127.0.0.1:11235/v1/embeddings", MODEL = saved.model;
const cacheFile = new URL("./.ocg-queries-cache.json", import.meta.url);
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};
async function qvec(q) {
  const k = createHash("sha1").update(MODEL + q).digest("hex");
  if (!cache[k]) {
    const r = await (await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: MODEL, input: [`task: search result | query: ${q}`] }) })).json();
    cache[k] = Array.from(r.data[0].embedding);
  }
  return Float32Array.from(cache[k]);
}

function bm25(pool, query) {
  const toks = pool.map((c) => tok(c.text)), avg = toks.reduce((s, t) => s + t.length, 0) / pool.length, df = new Map();
  for (const ts of toks) for (const t of new Set(ts)) df.set(t, (df.get(t) ?? 0) + 1);
  const terms = [...new Set(tok(query))].sort();
  return pool.map((c, i) => {
    let score = 0;
    for (const t of terms) { const f = toks[i].filter((x) => x === t).length; if (!f) continue; const d = df.get(t); score += (Math.log(1 + (pool.length - d + 0.5) / (d + 0.5)) * f * 2.4) / (f + 1.4 * (0.25 + (0.75 * toks[i].length) / avg)); }
    return { c, score };
  }).filter((s) => s.score > 0).sort((a, b) => b.score - a.score || (a.c.chunkId < b.c.chunkId ? -1 : 1));
}
const rrf = (lists, w = lists.map(() => 1)) => { const s = new Map(); lists.forEach((l, j) => l.forEach((x, r) => s.set(x.c.chunkId, (s.get(x.c.chunkId) ?? 0) + w[j] / (60 + r + 1)))); return [...s].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([id]) => id); };

const pools = ["OCG-HMI-2026", "OCG-JCF-2025"].map((id) => chunks.filter((c) => c.ocgId === id));
const VARIANTS = [["hybrid 1:1", 0, [1, 1]], ["hybrid 1:1, min 0.65", 0.65, [1, 1]], ["hybrid 1:2 (meaning x2)", 0.65, [1, 2]], ["hybrid 1:3 (meaning x3)", 0.65, [1, 3]]];
const rows = { keyword: [], "meaning": [], "meaning, min 0.65": [] }; for (const [n] of VARIANTS) rows[n] = [];
const sims = { gold: [], other: [], off: [] };
for (const [kind, q, gold] of QUESTIONS) {
  const qv = await qvec(q);
  for (const pool of pools) {
    const goldId = pool[0].ocgId + "#" + gold;
    const kw = bm25(pool, q);
    const mn = pool.map((c) => ({ c, sim: cos(qv, vec.get(c.sha256)) })).sort((a, b) => b.sim - a.sim);
    for (const x of mn) (x.c.chunkId === goldId ? sims.gold : sims.other).push(x.sim);
    const rank = (ids) => { const i = ids.indexOf(goldId); return i < 0 ? 0 : i + 1; };
    rows.keyword.push([kind, rank(kw.map((x) => x.c.chunkId))]);
    rows.meaning.push([kind, rank(mn.map((x) => x.c.chunkId))]);
    rows["meaning, min 0.65"].push([kind, rank(mn.filter((x) => x.sim >= 0.65).map((x) => x.c.chunkId))]);
    for (const [n, m, w] of VARIANTS) rows[n].push([kind, rank(rrf([kw, mn.filter((x) => x.sim >= m)], w))]);
  }
}
for (const q of OFF) { const qv = await qvec(q); for (const pool of pools) sims.off.push(Math.max(...pool.map((c) => cos(qv, vec.get(c.sha256))))); }
writeFileSync(cacheFile, JSON.stringify(cache));

const pct = (n, d) => (n / d).toFixed(2);
const stat = (r) => ({ at1: r.filter(([, k]) => k === 1).length, at3: r.filter(([, k]) => k >= 1 && k <= 3).length, mrr: r.reduce((s, [, k]) => s + (k ? 1 / k : 0), 0), n: r.length });
const out = ["Fellwright OCG retrieval: 18 labelled questions x 2 clients = 36 trials (8 paraphrases, 4 keyword-style, the node's 6 fixed questions). hit@k = the right clause is in the top k.", "", "mode                      hit@1  hit@3   MRR   | paraphrase hit@3 | keywords hit@3 | node's 6 hit@1"];
for (const [name, r] of Object.entries(rows)) {
  const a = stat(r), p = stat(r.filter(([k]) => k === "paraphrase")), w = stat(r.filter(([k]) => k === "keywords")), nd = stat(r.filter(([k]) => k === "node"));
  out.push(`${name.padEnd(25)} ${pct(a.at1, a.n)}   ${pct(a.at3, a.n)}   ${(a.mrr / a.n).toFixed(2)}  |      ${p.at3}/${p.n}        |     ${w.at3}/${w.n}      |     ${nd.at1}/${nd.n}`);
}
const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))].toFixed(3);
out.push("", `cosine similarity of the right clause: min ${q(sims.gold, 0)}, median ${q(sims.gold, 0.5)}`, `cosine similarity of the wrong clauses: median ${q(sims.other, 0.5)}, 95th percentile ${q(sims.other, 0.95)}, max ${q(sims.other, 1)}`,
  `best cosine for an OFF-TOPIC question (should find nothing): ${sims.off.map((x) => x.toFixed(3)).join(", ")}`);
console.log(out.join("\n")); writeFileSync(new URL("./RESULTS-ocg.txt", import.meta.url), out.join("\n") + "\n");
