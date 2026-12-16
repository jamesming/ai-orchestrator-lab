// Three ways to search Wrenfield's real chunks, using the lesson's own filter-first rule.
// No packages: Node 20+ and a local embeddings server (mlx-serve) are enough.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const wren = join(here, "..", "wrenfield-health", "fixtures");

export const chunks = readFileSync(join(wren, "corpus", "chunks.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
export const seed = JSON.parse(readFileSync(join(wren, "seed.json"), "utf8"));

// 1. FILTER FIRST. Exactly the lesson's rule (wrenfield-health/LEARN-LANGGRAPH.md, step 5): the caller cannot switch it off.
export const visibleToSession = (c, s) =>
  c.tenantId === s.tenantId && c.patientId === s.patientId && c.verifiedSource && c.ocrConfidence >= seed.rules.ocrMinConfidence;
export const chartPool = (session) => chunks.filter((c) => visibleToSession(c, session));
export const guidelinePool = () => chunks.filter((c) => c.docType === "guideline");
// FOR THE LAB ONLY: a bigger haystack so a ranking test means something. Every verified, readable chart chunk of the practice, not just one patient's.
// The real graph never does this: it always uses chartPool(session). Run with --strict to see the real, narrow behaviour.
// Chart and guidelines stay separate searches, as in the graph (searchChart and searchGuidelines).
export const widePool = (tenantId, guideline) => guideline ? guidelinePool()
  : chunks.filter((c) => c.docType !== "guideline" && c.tenantId === tenantId && c.verifiedSource && c.ocrConfidence >= seed.rules.ocrMinConfidence);
export const STRICT = process.argv.includes("--strict");
export const poolFor = (tenantId, patientId, guideline) => STRICT && !guideline ? chartPool({ tenantId, patientId }) : widePool(tenantId, guideline);

// 2. KEYWORD search: BM25 (Best Matching 25), copied from the lesson. It only knows exact words.
const tok = (s) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
export function bm25(pool, query) {
  const toks = pool.map((c) => tok(c.text));
  const avg = toks.reduce((sum, t) => sum + t.length, 0) / Math.max(1, pool.length);
  const df = new Map();
  for (const ts of toks) for (const t of new Set(ts)) df.set(t, (df.get(t) ?? 0) + 1);
  const terms = [...new Set(tok(query))].sort();
  return pool.map((chunk, i) => {
    let score = 0;
    for (const t of terms) {
      const f = toks[i].filter((x) => x === t).length;
      if (!f) continue;
      const d = df.get(t);
      score += (Math.log(1 + (pool.length - d + 0.5) / (d + 0.5)) * f * 2.4) / (f + 1.4 * (0.25 + (0.75 * toks[i].length) / avg));
    }
    return { chunk, score };
  }).sort((a, b) => b.score - a.score || (a.chunk.chunkId < b.chunk.chunkId ? -1 : 1));
}

// 3. MEANING search: embeddings. Each text becomes a list of numbers; close lists mean close meaning.
const URL_ = process.env.EMBED_URL ?? "http://127.0.0.1:11235/v1/embeddings";
export const MODEL = process.env.EMBED_MODEL ?? "mlx-community/embeddinggemma-2-8bit";
const cacheFile = join(here, ".embeddings-cache.json");
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};
const key = (t) => createHash("sha1").update(MODEL + "\n" + t).digest("hex");

// This model was trained with a prefix for what you search with and one for what you search in.
export const asQuery = (q) => `task: search result | query: ${q}`;
export const asDoc = (c) => `title: none | text: ${c.text}`;

export async function embed(texts) {
  const need = [...new Set(texts.filter((t) => !cache[key(t)]))];
  if (need.length) {
    const res = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: MODEL, input: need }) })
      .catch((e) => { throw new Error(`No embeddings server at ${URL_} (${e.message}). Start mlx-serve, or set EMBED_URL.`); });
    if (!res.ok) throw new Error(`Embeddings server said ${res.status}: ${await res.text()}`);
    (await res.json()).data.forEach((d, i) => { cache[key(need[i])] = d.embedding; });
    writeFileSync(cacheFile, JSON.stringify(cache));
  }
  return texts.map((t) => cache[key(t)]);
}
const cosine = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / Math.sqrt(x * y); };

export async function semantic(pool, query) {
  const [q, ...docs] = await embed([asQuery(query), ...pool.map(asDoc)]);
  return pool.map((chunk, i) => ({ chunk, score: cosine(q, docs[i]) })).sort((a, b) => b.score - a.score);
}

// 4. HYBRID: Reciprocal Rank Fusion. Each list votes 1 / (60 + rank); the votes are added. Scores never need to be comparable.
// A search that matched nothing (every score 0) is left out: it would be voting with arbitrary chunks.
export function rrf(...lists) {
  const total = new Map(); const by = new Map();
  for (const list of lists.map((l) => l.filter((r) => r.score > 0))) list.forEach((r, i) => { by.set(r.chunk.chunkId, r.chunk); total.set(r.chunk.chunkId, (total.get(r.chunk.chunkId) ?? 0) + 1 / (60 + i + 1)); });
  return [...total].map(([id, score]) => ({ chunk: by.get(id), score })).sort((a, b) => b.score - a.score || (a.chunk.chunkId < b.chunk.chunkId ? -1 : 1));
}
export const short = (id) => id.replace(/^\w+:pt-\d+:/, "").replace(/^guideline:/, "g:");
