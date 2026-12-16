// Step 5b: search the company's own reference PDFs. scripts/assets/ingest_reference.py cut them into clauses.
// Same shape as Larkmoor's and Fellwright's search: filter FIRST, then rank with BM25 (a keyword ranking). No embeddings, no LLM.
import { readFileSync } from "node:fs";
import type Database from "better-sqlite3";

export type Passage = { chunkId: string; docId: string; clause: string; heading: string; page: number; pdf: string; text: string; score: number };
type Chunk = Omit<Passage, "score"> & { docType: "stability" | "carrier" | "policy"; sku: string | null; carrierId: string | null };

// 23 clauses from 7 PDFs: five stability summaries, the carrier contract and SOP-QA-114.
// Calibration certificates are not here (get_calibration returns them as records), and nothing from an email ever is.
const index: Chunk[] = readFileSync("portfolio/corvane-cold-chain/fixtures/reference/index/chunks.jsonl", "utf8")
  .trim().split("\n").map((l) => JSON.parse(l));

const tok = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];

export function searchReferences(database: Database.Database, shipmentId: string, query: string, k = 3): Passage[] {
  // Note what is NOT a parameter: the SKU or the contract. Both come from the shipment's own database row, so an email
  // that says "this is really BX-310" (or a stability summary attached to it) cannot change which documents are searched.
  const ship = database.prepare("SELECT s.sku, c.contract_id FROM shipments s LEFT JOIN contracts c ON c.carrier_id = s.carrier_id WHERE s.shipment_id = ?").get(shipmentId) as
    { sku: string; contract_id: string | null } | undefined;
  if (!ship) throw new Error(`Unknown shipment ${shipmentId}`);
  const pool = index.filter((c) => c.docType === "policy" || (c.docType === "stability" && c.sku === ship.sku) || (c.docType === "carrier" && c.docId === ship.contract_id));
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
  }).filter((s) => s.score > 0);                 // a clause that shares no word with the question is not evidence
  scored.sort((a, b) => b.score - a.score || (a.c.chunkId < b.c.chunkId ? -1 : 1));
  return scored.slice(0, k).map(({ c, score }) => ({
    chunkId: c.chunkId, docId: c.docId, clause: c.clause, heading: c.heading, page: c.page, pdf: c.pdf, text: c.text, score: Math.round(score * 100) / 100,
  }));
}

// The fixed questions the node asks. They come from what the analysis must respect, never from the carrier's email.
export const TOPICS: Record<string, string> = {
  storage: "storage do not freeze discard exposure below 0 C",
  allowance: "cumulative allowable time hours over product life",
  disposition: "disposition rules destroy release QA review consumed budget",
  automated: "automated lane release alone chargeback customer credit",
  sla: "carrier event minutes chargeback each event",
  liability: "carrier liability destroyed product value cap per shipment",
  logger: "logger faulty calibration certificate",
};
