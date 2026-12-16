// Lesson 5: EMBEDDINGS and a RETRIEVER. Turn text into vectors, find the closest chunks.
// Needs an embedding model:  ollama pull nomic-embed-text
// Run: npx tsx src/langchain/05-retriever.ts
import { Document } from "@langchain/core/documents";
import { BaseRetriever } from "@langchain/core/retrievers";
import { readFileSync } from "node:fs";
import { embeddings } from "./model.js";

// Real Larkmoor contract chunks (17 of them).
const rows = readFileSync("portfolio/larkmoor-pictures/fixtures/corpus/chunks.jsonl", "utf8")
  .trim().split("\n").map((l) => JSON.parse(l));
const docs = rows.map((r) => new Document({ pageContent: r.text, metadata: { chunkId: r.chunkId } }));

const cosine = (a: number[], b: number[]) => {
  const dot = a.reduce((s, x, i) => s + x * b[i], 0);
  return dot / (Math.hypot(...a) * Math.hypot(...b));
};

// A retriever is anything with invoke(query) -> Document[]. Ours is ~10 lines.
class TopK extends BaseRetriever {
  lc_namespace = ["lessons", "topk"];
  constructor(private vectors: number[][], private k: number) { super(); }
  async _getRelevantDocuments(query: string) {
    const q = await embeddings.embedQuery(query);
    return this.vectors
      .map((v, i) => ({ i, score: cosine(q, v) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, this.k)
      .map(({ i, score }) => new Document({ pageContent: docs[i].pageContent, metadata: { ...docs[i].metadata, score } }));
  }
}

const retriever = new TopK(await embeddings.embedDocuments(docs.map((d) => d.pageContent)), 3);

for (const d of await retriever.invoke("Who owns The Copper Lanterns?")) {
  console.log(d.metadata.chunkId, d.metadata.score.toFixed(3), "\n  ", d.pageContent.slice(0, 120), "\n");
}

// Try it: search "music clearance restrictions" or "exclusive window". Try k = 1 and k = 10.
// Where would a wrong answer come from? (Hint: the top chunk isn't always the right one. That's why Larkmoor verifies citations.)
