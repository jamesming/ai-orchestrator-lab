// Step 12b: the vector database. Qdrant stores one vector per chunk; Ollama turns text into vectors.
// Plain fetch against both REST APIs, so there is no SDK to learn and nothing hidden.
import { createHash } from "node:crypto";
import { chunks } from "./data.js";

const QDRANT = process.env.QDRANT_URL ?? "http://127.0.0.1:6333";
const OLLAMA = process.env.OLLAMA_URL ?? "http://127.0.0.1:11434";
const MODEL = "nomic-embed-text";
export const COLLECTION = "wrenfield-chunks";

async function send(method: string, url: string, body?: unknown): Promise<any> {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000) })
    .catch(() => { throw new Error(`VECTOR_SEARCH_UNAVAILABLE: nothing answered at ${new URL(url).origin}. Start Qdrant (docker start rag-lab-qdrant) and Ollama.`); });
  if (!res.ok) throw new Error(`VECTOR_SEARCH_FAILED: ${res.status} from ${url}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

// This model was trained with one prefix for what you search IN and another for what you search WITH.
async function embed(kind: "search_document" | "search_query", texts: string[]): Promise<number[][]> {
  const out = await send("POST", `${OLLAMA}/api/embed`, { model: MODEL, input: texts.map((t) => `${kind}: ${t}`) });
  return out.embeddings;
}

// Qdrant only takes UUIDs or integers as IDs, so make a UUID from the chunk's ID. The same chunk always gets the same one.
const pointId = (chunkId: string) => {
  const h = createHash("sha1").update(chunkId).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

/** Before any question: embed every chunk and store it with the fields we will filter on. Safe to run again. */
export async function buildIndex(): Promise<number> {
  const vectors = await embed("search_document", chunks.map((c) => c.text));
  const url = `${QDRANT}/collections/${COLLECTION}`;
  if ((await send("GET", `${url}/exists`)).result.exists) await send("DELETE", url);
  await send("PUT", url, { vectors: { size: vectors[0].length, distance: "Cosine" } });
  const points = chunks.map(({ text: _text, ...meta }, i) => ({ id: pointId(meta.chunkId), vector: vectors[i], payload: meta }));
  await send("PUT", `${url}/points?wait=true`, { points });
  return (await send("POST", `${url}/points/count`, { exact: true })).result.count;
}

export type Condition = { key: string; match: { value: string | boolean } } | { key: string; range: { gte: number } };

/** For every question: Qdrant drops everything that fails `must`, THEN ranks what is left by meaning. Returns chunk IDs, best first. */
export const nearest = async (query: string, must: Condition[], k: number): Promise<string[]> => (await nearestScored(query, must, k)).map((p) => p.chunkId);

/** The same search with Qdrant's similarity scores kept, for the search panel. */
export async function nearestScored(query: string, must: Condition[], k: number): Promise<{ chunkId: string; score: number }[]> {
  const [vector] = await embed("search_query", [query]);
  const out = await send("POST", `${QDRANT}/collections/${COLLECTION}/points/query`, { query: vector, filter: { must }, limit: k, with_payload: ["chunkId"] });
  return out.result.points.map((p: any) => ({ chunkId: p.payload.chunkId, score: p.score }));
}
