// The panel's vector search for the companies whose own agents search by keyword: Qdrant + Ollama's nomic-embed-text.
// Each company's chunks go into their own collection, built the first time it is needed.
import { readFileSync } from "node:fs";

const QDRANT = process.env.QDRANT_URL ?? "http://127.0.0.1:6333";
const OLLAMA = process.env.OLLAMA_URL ?? "http://127.0.0.1:11434";

type Chunk = { chunkId: string; docId: string; text: string };
export type Indexed = { collection: string; chunks: Chunk[] };
export const readChunks = <T = {}>(path: string) => readFileSync(path, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Chunk & T);

async function call(url: string, method: string, body?: unknown): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error(url.startsWith(OLLAMA) ? `Ollama isn’t answering at ${OLLAMA}. Open the Ollama app and search again.` : `Qdrant isn’t answering at ${QDRANT}. Run "docker start rag-lab-qdrant" and search again.`);
  }
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

const embed = async (input: string[]): Promise<number[][]> => (await call(`${OLLAMA}/api/embed`, "POST", { model: "nomic-embed-text", input })).embeddings;

const ready = new Map<string, Promise<void>>();
async function build({ collection, chunks }: Indexed) {
  const at = `${QDRANT}/collections/${collection}`;
  const { result } = await call(`${QDRANT}/collections`, "GET");
  if (result.collections.some((c: { name: string }) => c.name === collection)) {
    if ((await call(`${at}/points/count`, "POST", { exact: true })).result.count === chunks.length) return;
    await call(at, "DELETE");
  }
  console.log(`indexing ${chunks.length} chunks into Qdrant (${collection}), once…`);
  for (let i = 0; i < chunks.length; i += 64) {
    const batch = chunks.slice(i, i + 64);
    const vectors = await embed(batch.map((c) => `search_document: ${c.text}`));
    if (i === 0) await call(at, "PUT", { vectors: { size: vectors[0].length, distance: "Cosine" } });
    await call(`${at}/points?wait=true`, "PUT", { points: batch.map((c, j) => ({ id: i + j, vector: vectors[j], payload: c })) });
  }
  console.log(`indexed ${collection}`);
}

export function ensure(index: Indexed) {
  if (!ready.has(index.collection)) ready.set(index.collection, build(index).catch((e) => { ready.delete(index.collection); throw e; }));
  return ready.get(index.collection)!;
}

export async function nearest(index: Indexed, query: string, filter: object, k: number) {
  await ensure(index);
  const [vector] = await embed([`search_query: ${query}`]);
  try {
    const { result } = await call(`${QDRANT}/collections/${index.collection}/points/query`, "POST", { query: vector, filter, limit: k, with_payload: true });
    return (result.points as { score: number; payload: Chunk }[]).map((p) => ({ chunkId: p.payload.chunkId, score: p.score, text: p.payload.text }));
  } catch (e) {
    ready.delete(index.collection); // if the collection was deleted under us, the next search rebuilds it
    throw e;
  }
}
