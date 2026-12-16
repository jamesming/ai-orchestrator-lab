// Step 5c: embed the guideline clauses once, offline, and save the vectors next to the index.
// Run: npx tsx src/fellwright/embed-ocg.ts      (needs the local embedding server: mlx-serve on port 11235)
// The graph, the tests and the capture never call the server: they read fixtures/ocg/index/embeddings.json. A clause is looked up by the
// sha256 of its text, so unchanged text is never embedded twice and changed text is always re-embedded.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { TOPICS } from "./lib/guidelines.js";

const URL_ = process.env.EMBED_URL ?? "http://127.0.0.1:11235/v1/embeddings";
export const MODEL = process.env.EMBED_MODEL ?? "mlx-community/embeddinggemma-2-8bit";
const OUT = "portfolio/fellwright-quist/fixtures/ocg/index/embeddings.json";

// This model was trained with one prefix for what you search with and another for what you search in.
export const asQuery = (q: string) => `task: search result | query: ${q}`;
export const asDoc = (t: string) => `title: none | text: ${t}`;
const sha = (t: string, algo = "sha256") => createHash(algo).update(t).digest("hex");
const pack = (v: number[]) => Buffer.from(new Float32Array(v).buffer).toString("base64");

async function embed(texts: string[]) {
  const res = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: MODEL, input: texts }) });
  if (!res.ok) throw new Error(`embedding server answered ${res.status}`);
  return ((await res.json()) as { data: { embedding: number[] }[] }).data.map((d) => d.embedding);
}

const chunks = readFileSync("portfolio/fellwright-quist/fixtures/ocg/index/chunks.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l) as { sha256: string; text: string });
const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : { model: "", chunks: {}, queries: {} };
const keep = old.model === MODEL ? old : { model: MODEL, chunks: {}, queries: {} };
const todo = [...new Map(chunks.filter((c) => !keep.chunks[c.sha256]).map((c) => [c.sha256, c])).values()];
for (let i = 0; i < todo.length; i += 32) {
  const batch = todo.slice(i, i + 32);
  (await embed(batch.map((c) => asDoc(c.text)))).forEach((v, j) => (keep.chunks[batch[j].sha256] = pack(v)));
  console.log(`embedded ${Math.min(i + 32, todo.length)} / ${todo.length} clauses`);
}
// The six fixed questions the retrieve node asks, so the graph never has to call the server.
const asked = Object.values(TOPICS), have = keep.queries;
keep.queries = Object.fromEntries(asked.filter((q) => have[sha(q, "sha1")]).map((q) => [sha(q, "sha1"), have[sha(q, "sha1")]]));   // drop vectors of questions no longer asked
const qs = asked.filter((q) => !keep.queries[sha(q, "sha1")]);
if (qs.length) (await embed(qs.map(asQuery))).forEach((v, i) => (keep.queries[sha(qs[i], "sha1")] = pack(v)));
writeFileSync(OUT, JSON.stringify({ ...keep, dims: 768 }));
console.log(`saved ${Object.keys(keep.chunks).length} clause vectors and ${Object.keys(keep.queries).length} question vectors to ${OUT}`);
