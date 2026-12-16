// Step 5b: search Brackwater's own reference PDFs. scripts/assets/ingest_reference.py cut them into sections.
// Same shape as the other companies' searches: filter FIRST, then rank with BM25 (a keyword ranking). No embeddings, no LLM.
import { readFileSync } from "node:fs";
import type Database from "better-sqlite3";

export type Passage = { chunkId: string; docId: string; clause: string; heading: string; page: number; pdf: string; text: string; score: number };
type Chunk = Omit<Passage, "score"> & { docType: "manual" | "grant" };

// 10 sections from 2 PDFs: the rating manual and the binding authority grant. Broker-submitted PDFs are never in here.
const index: Chunk[] = readFileSync("portfolio/brackwater-specialty/fixtures/reference/index/chunks.jsonl", "utf8")
  .trim().split("\n").map((l) => JSON.parse(l));

const tok = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];

export function searchReferences(database: Database.Database, query: string, k = 3): Passage[] {
  // Note what is NOT a parameter: a document id or a version. The database says which manual and which grant are active.
  // Today there is one of each, so this filter excludes nothing. It is here so the day a second manual is indexed, only the active one is searchable.
  const manual = (database.prepare("SELECT value FROM rating_constants WHERE name = 'table_id'").get() as { value: string } | undefined)?.value;
  const grants = (database.prepare("SELECT grant_id FROM authority_grants").all() as { grant_id: string }[]).map((g) => g.grant_id);
  const active = new Set([manual, ...grants]);
  const pool = index.filter((c) => active.has(c.docId));
  const toks = pool.map((c) => tok(c.text));
  const avg = toks.reduce((s, t) => s + t.length, 0) / Math.max(1, pool.length);
  const df = new Map<string, number>();
  for (const ts of toks) for (const t of new Set(ts)) df.set(t, (df.get(t) ?? 0) + 1);
  const terms = [...new Set(tok(query))].sort();
  const scored = pool.map((c, i) => {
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
  }).filter((s) => s.score > 0);                 // a section that shares no word with the question is not evidence
  scored.sort((a, b) => b.score - a.score || (a.c.chunkId < b.c.chunkId ? -1 : 1));
  return scored.slice(0, k).map(({ c, score }) => ({
    chunkId: c.chunkId, docId: c.docId, clause: c.clause, heading: c.heading, page: c.page, pdf: c.pdf, text: c.text, score: Math.round(score * 100) / 100,
  }));
}

// The fixed questions the node asks. They come from what the rating and the authority check must respect, never from the broker's email.
export const TOPICS: Record<string, string> = {
  property: "property rate per 100 total insured value class construction factor",
  liability: "general liability rate per 1000 annual sales liquor receipts",
  territory: "state territory factor tax rate",
  schedule: "schedule rating modifier cap sprinkler alarm wiring",
  minimums: "minimum premium policy fee commission rounding",
  authority: "risks bound without referral premium limit loss inspection states",
  referral: "senior underwriter approve premium TIV referral carrier",
};
