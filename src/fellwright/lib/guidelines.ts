// Step 5b/5c: search the guideline PDFs. The PDFs were cut into clause chunks by scripts/assets/ingest_ocg.py (step 5b),
// and each clause was turned into a vector by embed-ocg.ts (step 5c). Filter FIRST, then rank by meaning (cosine similarity).
// If the question has no vector and the embedding server is down, it falls back to keyword ranking (BM25) and says so.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import type Database from "better-sqlite3";

export type Passage = {
  chunkId: string; ocgId: string; clause: string; heading: string; page: number; pdf: string; text: string;
  score: number; via: "meaning" | "keyword";
};
type Chunk = Omit<Passage, "score" | "via"> & { clientId: string; status: string; sha256: string };

const DIR = "portfolio/fellwright-quist/fixtures/ocg/index";
// All 682 chunks from all 62 PDFs, including the two SUPERSEDED guidelines. The index keeps history on purpose;
// the search below decides what is allowed to come back.
const index: Chunk[] = readFileSync(`${DIR}/chunks.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l));

// Saved by embed-ocg.ts: one vector per clause (keyed by the sha256 of its text) and one per fixed question.
const saved = existsSync(`${DIR}/embeddings.json`) ? JSON.parse(readFileSync(`${DIR}/embeddings.json`, "utf8")) : { model: "", chunks: {}, queries: {} };
const unpack = (b64: string) => { const b = Buffer.from(b64, "base64"); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const sha1 = (t: string) => createHash("sha1").update(t).digest("hex");
const cosine = (a: Float32Array, b: Float32Array) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / Math.sqrt(x * y); };

// Measured in portfolio/rag-lab/eval-ocg.mjs: the right clause scored 0.70 or more; the best clause for an off-topic question scored 0.60 or less.
export const MIN_SIMILARITY = 0.65;

// Free-text questions are embedded live. The six fixed questions below were embedded ahead of time, so the graph and the tests need no server.
async function questionVector(query: string): Promise<Float32Array | null> {
  if (saved.queries[sha1(query)]) return unpack(saved.queries[sha1(query)]);
  try {
    const res = await fetch(process.env.EMBED_URL ?? "http://127.0.0.1:11235/v1/embeddings", {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ model: saved.model, input: [`task: search result | query: ${query}`] }),
    });
    return Float32Array.from(((await res.json()) as { data: { embedding: number[] }[] }).data[0].embedding);
  } catch { return null; }
}

const tok = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
function keywordRank(pool: Chunk[], query: string) {
  const toks = pool.map((c) => tok(c.text));
  const avg = toks.reduce((s, t) => s + t.length, 0) / Math.max(1, pool.length);
  const df = new Map<string, number>();
  for (const ts of toks) for (const t of new Set(ts)) df.set(t, (df.get(t) ?? 0) + 1);
  const terms = [...new Set(tok(query))].sort();
  return pool.map((c, i) => {
    const tf = new Map<string, number>();
    for (const t of toks[i]) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const t of terms) {
      const f = tf.get(t);
      if (!f) continue;
      const d = df.get(t)!;
      score += (Math.log(1 + (pool.length - d + 0.5) / (d + 0.5)) * f * 2.4) / (f + 1.4 * (0.25 + (0.75 * toks[i].length) / avg));
    }
    return { score, c };
  }).filter((s) => s.score > 0);                 // a chunk that shares no word with the question is not evidence
}

export async function searchGuidelines(database: Database.Database, clientId: string, query: string, k = 3): Promise<Passage[]> {
  // Note what is NOT a parameter: the OCG version or status. The ONE verified guideline comes from the database
  // (the same row get_verified_ocg uses), so a stale 2024 PDF, or an email claiming "v2027", can't be searched.
  const row = database.prepare("SELECT ocg_id FROM ocgs WHERE client_id = ? AND status = 'VERIFIED'").get(clientId) as { ocg_id: string } | undefined;
  if (!row) throw new Error(`No verified OCG for ${clientId}`);
  const pool = index.filter((c) => c.ocgId === row.ocg_id && c.clientId === clientId && c.status === "VERIFIED");

  const q = await questionVector(query);
  let ranked: { score: number; c: Chunk }[]; let via: Passage["via"];
  if (q) {
    via = "meaning";
    ranked = pool.map((c) => ({ score: cosine(q, unpack(saved.chunks[c.sha256])), c })).filter((s) => s.score >= MIN_SIMILARITY);   // too far in meaning is not evidence either
  } else {
    via = "keyword";                                  // no vector and no server: say so, and keep working
    ranked = keywordRank(pool, query);
  }
  ranked.sort((a, b) => b.score - a.score || (a.c.chunkId < b.c.chunkId ? -1 : 1));
  return ranked.slice(0, k).map(({ c, score }) => ({
    chunkId: c.chunkId, ocgId: c.ocgId, clause: c.clause, heading: c.heading, page: c.page, pdf: c.pdf, text: c.text, score: Math.round(score * 1000) / 1000, via,
  }));
}

// The fixed questions the node asks. They come from the typed rules the drafter must follow, never from the client's email.
export const TOPICS: Record<string, string> = {
  blockBilling: "block billing prohibited each task separately own time entry",
  internal: "internal conferences between firm personnel not billable no-charge",
  rates: "hourly rate cap partner associate paralegal per hour",
  increment: "record time in increments of hour tenths",
  daily: "more than hours per day per timekeeper",
  expenses: "expense over requires pre-approval receipt",
};
