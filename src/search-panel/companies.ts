// What the search panel needs to know about each company: what can be searched, how its two columns are answered,
// and which search its agent really uses. The filters are the same ones each company's own search applies.
import * as bw from "../brackwater/lib/data.js";
import { searchReferences as searchBrackwater } from "../brackwater/lib/references.js";
import { searchReferences as searchCorvane } from "../corvane/lib/references.js";
import * as cc from "../corvane/lib/data.js";
import { startInput as startCorvane } from "../corvane/lib/resolve.js";
import { db as fwDb } from "../fellwright/lib/data.js";
import { searchGuidelines as searchFellwright } from "../fellwright/lib/guidelines.js";
import { startInput as startFellwright } from "../fellwright/lib/resolve.js";
import { searchContracts } from "../larkmoor/lib/bm25.js";
import * as lm from "../larkmoor/lib/data.js";
import { chunks as wrChunks, findPatient } from "../wrenfield/lib/data.js";
import { screenRequest, whoIs } from "../wrenfield/lib/resolve.js";
import { rankScored, sessionFilter, visibleToSession } from "../wrenfield/lib/search.js";
import { nearestScored as wrenNearest } from "../wrenfield/lib/vector.js";
import { bm25 } from "./bm25.js";
import { nearest, readChunks, type Indexed } from "./vectors.js";

export type Row = { chunkId: string; score: number; text: string };
type Column = { title: string; how: string; none: string };
type Example = { label: string; target: string; query: string };
export type Company = {
  name: string;
  badge: string;
  targets: { id: string; label: string }[];
  /** Where the panel opens for each test case. */
  start(caseId: string): { target: string; query: string };
  examples: Example[];
  pool(target: string): { visible: number; total: number };
  keyword(target: string, query: string): Row[];
  vector(target: string, query: string): Promise<Row[]>;
  columns: { keyword: Column; vector: Column };
  /** What the agent's own retrieval step uses, in a sentence. */
  agent: string;
  /** Collections to build in Qdrant before the first search. */
  index?: Indexed;
};

export const CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation", "case-04-prompt-injection", "case-05-transient-failure"];
export const K = 5;

const bm25Column: Column = { title: "Keyword search (BM25)", how: "Matches the exact words you typed", none: "No words matched. Nothing here contains any word you typed." };
const qdrantColumn: Column = { title: "Vector search (Qdrant)", how: "Matches what you meant (similarity, up to 1.00)", none: "Nothing came back." };
const keywordAgent = "This agent’s own search step is keyword search (BM25). The vector column is here for comparison: the agent doesn’t use it.";
const inside = (rows: Row[], pool: { chunkId: string }[]) => {
  for (const r of rows) if (!pool.some((c) => c.chunkId === r.chunkId)) throw new Error(`FILTER_BREACH: the search returned ${r.chunkId}, which is outside this pool`);
  return rows;
};

// ---------- Larkmoor: executed contract clauses, one film at a time ----------
function larkmoor(): Company {
  const titles = lm.db.prepare("SELECT title_id AS id, name FROM titles WHERE is_demo_case_title = 1 ORDER BY title_id").all() as { id: string; name: string }[];
  const poolOf = (t: string) => lm.index.filter((c) => c.status === "EXECUTED" && c.titleIds.includes(t));
  const index: Indexed = { collection: "search-panel-larkmoor", chunks: lm.index };
  return {
    name: "Larkmoor Pictures",
    badge: "LangGraph agent + contract search",
    targets: titles.map((t) => ({ id: t.id, label: `${t.name} (${t.id})` })),
    start(caseId) {
      const c = lm.loadCase(caseId);
      const said = [c.email, ...c.attachments.map((a) => a.text)].join("\n");
      return { target: (titles.find((t) => said.includes(t.name)) ?? titles[0]).id, query: "does a bank have a claim on it" };
    },
    examples: [
      { label: "does a bank have a claim on it", target: "T-101", query: "does a bank have a claim on it" },
      { label: "who wrote the story", target: "T-101", query: "who wrote the story" },
      { label: "soundtrack", target: "T-101", query: "soundtrack" },
      { label: "which country is it already sold in", target: "T-101", query: "which country is it already sold in" },
      { label: "PA 2,074,518", target: "T-101", query: "PA 2,074,518" },
    ],
    pool: (t) => ({ visible: poolOf(t).length, total: lm.index.length }),
    keyword(t, query) {
      // The order comes from the agent's own searchContracts. It returns no scores, so those are computed alongside.
      const pool = poolOf(t);
      const scores = new Map(bm25(pool, query, pool.length).map((r) => [r.chunkId, r.score]));
      return searchContracts(lm.index, query, t, K).filter((c) => scores.has(c.chunkId)).map((c) => ({ chunkId: c.chunkId, score: scores.get(c.chunkId)!, text: c.text }));
    },
    vector: async (t, query) => inside(await nearest(index, query, { must: [{ key: "status", match: { value: "EXECUTED" } }, { key: "titleIds", match: { value: t } }] }, K), poolOf(t)),
    columns: { keyword: bm25Column, vector: qdrantColumn },
    agent: keywordAgent,
    index,
  };
}

// ---------- Brackwater: the rating manual and the binding authority grant ----------
function brackwater(): Company {
  const chunks = readChunks("portfolio/brackwater-specialty/fixtures/reference/index/chunks.jsonl");
  const manual = (bw.db.prepare("SELECT value FROM rating_constants WHERE name = 'table_id'").get() as { value: string }).value;
  const active = [manual, ...(bw.db.prepare("SELECT grant_id FROM authority_grants").all() as { grant_id: string }[]).map((g) => g.grant_id)];
  const pool = chunks.filter((c) => active.includes(c.docId));
  const index: Indexed = { collection: "search-panel-brackwater", chunks };
  const t = "active";
  return {
    name: "Brackwater Specialty",
    badge: "LangGraph agent + rating manual search",
    targets: [{ id: t, label: "The active rating manual and authority grant" }],
    start: () => ({ target: t, query: "how much to insure a whiskey maker" }),
    examples: [
      { label: "how much to insure a whiskey maker", target: t, query: "how much to insure a whiskey maker" },
      { label: "building made of wood", target: t, query: "building made of wood" },
      { label: "money off for sprinklers and alarms", target: t, query: "money off for sprinklers and alarms" },
      { label: "what is the least we can charge", target: t, query: "what is the least we can charge" },
      { label: "minimum premium", target: t, query: "minimum premium" },
    ],
    pool: () => ({ visible: pool.length, total: chunks.length }),
    keyword: (_t, query) => searchBrackwater(bw.db, query, K),
    vector: async (_t, query) => inside(await nearest(index, query, { must: [{ key: "docId", match: { any: active } }] }, K), pool),
    columns: { keyword: bm25Column, vector: qdrantColumn },
    agent: keywordAgent,
    index,
  };
}

// ---------- Corvane: the clauses that apply to one shipment ----------
function corvane(): Company {
  const chunks = readChunks<{ docType: string; sku: string | null }>("portfolio/corvane-cold-chain/fixtures/reference/index/chunks.jsonl");
  const rowOf = (id: string) => {
    const row = cc.db.prepare("SELECT s.sku, c.contract_id AS contractId FROM shipments s LEFT JOIN contracts c ON c.carrier_id = s.carrier_id WHERE s.shipment_id = ?").get(id) as { sku: string; contractId: string | null } | undefined;
    if (!row) throw new Error(`Unknown shipment ${id}`);
    return row;
  };
  const poolOf = (id: string) => {
    const s = rowOf(id);
    return chunks.filter((c) => c.docType === "policy" || (c.docType === "stability" && c.sku === s.sku) || (c.docType === "carrier" && c.docId === s.contractId));
  };
  const index: Indexed = { collection: "search-panel-corvane", chunks };
  const is = (key: string, value: string) => ({ key, match: { value } });
  const targets = CASES.map((caseId) => startCorvane(caseId).shipmentId).map((id) => ({ id, label: `Shipment ${id} (${rowOf(id).sku})` }));
  const main = startCorvane(CASES[2]).shipmentId;
  return {
    name: "Corvane Cold Chain",
    badge: "LangGraph agent + reference search",
    targets,
    start: (caseId) => ({ target: startCorvane(caseId).shipmentId, query: "the medicine got too cold" }),
    examples: [
      { label: "the medicine got too cold", target: main, query: "the medicine got too cold" },
      { label: "how long can it sit warm", target: main, query: "how long can it sit warm" },
      { label: "what does the trucking company owe us", target: main, query: "what does the trucking company owe us" },
      { label: "the thermometer was broken", target: main, query: "the thermometer was broken" },
      { label: "chargeback", target: main, query: "chargeback" },
    ],
    pool: (t) => ({ visible: poolOf(t).length, total: chunks.length }),
    keyword: (t, query) => searchCorvane(cc.db, t, query, K),
    vector: async (t, query) => {
      const s = rowOf(t);
      const should = [is("docType", "policy"), { must: [is("docType", "stability"), is("sku", s.sku)] }, ...(s.contractId ? [{ must: [is("docType", "carrier"), is("docId", s.contractId)] }] : [])];
      return inside(await nearest(index, query, { should }, K), poolOf(t));
    },
    columns: { keyword: bm25Column, vector: qdrantColumn },
    agent: keywordAgent,
    index,
  };
}

// ---------- Fellwright: one client's verified billing guidelines. Its agent already searches by meaning ----------
function fellwright(): Company {
  const chunks = readChunks<{ ocgId: string; clientId: string; status: string }>("portfolio/fellwright-quist/fixtures/ocg/index/chunks.jsonl");
  const clientOf = (caseId: string) => fwDb.prepare("SELECT c.client_id AS id, c.name FROM prebills p JOIN matters m ON m.matter_id = p.matter_id JOIN clients c ON c.client_id = m.client_id WHERE p.prebill_id = ?").get(startFellwright(caseId).prebillId) as { id: string; name: string };
  const clients = [...new Map(CASES.map(clientOf).map((c) => [c.id, c])).values()];
  const poolOf = (clientId: string) => {
    const row = fwDb.prepare("SELECT ocg_id FROM ocgs WHERE client_id = ? AND status = 'VERIFIED'").get(clientId) as { ocg_id: string } | undefined;
    if (!row) throw new Error(`No verified OCG for ${clientId}`);
    return chunks.filter((c) => c.ocgId === row.ocg_id && c.clientId === clientId && c.status === "VERIFIED");
  };
  const juniper = clientOf(CASES[0]).id;
  return {
    name: "Fellwright & Quist",
    badge: "LangGraph agent + search by meaning",
    targets: clients.map((c) => ({ id: c.id, label: `${c.name}’s billing guidelines` })),
    start: (caseId) => ({ target: clientOf(caseId).id, query: "do we need permission for a big purchase" }),
    examples: [
      { label: "do we need permission for a big purchase", target: juniper, query: "do we need permission for a big purchase" },
      { label: "how are hours rounded", target: juniper, query: "how are hours rounded" },
      { label: "billing for paperwork", target: juniper, query: "billing for paperwork" },
      { label: "we are going to spend more than agreed", target: juniper, query: "we are going to spend more than agreed" },
      { label: "best pizza in Chicago", target: juniper, query: "best pizza in Chicago" },
    ],
    pool: (t) => ({ visible: poolOf(t).length, total: chunks.length }),
    keyword: (t, query) => bm25(poolOf(t), query, K),
    async vector(t, query) {
      const found = await searchFellwright(fwDb, t, query, K);
      if (found.some((p) => p.via === "keyword")) throw new Error("The embedding server (mlx-serve, port 11235) isn’t answering, so this question can’t be turned into a vector. The agent falls back to keyword search when that happens. Start mlx-serve and search again.");
      return inside(found, poolOf(t));
    },
    columns: {
      keyword: { ...bm25Column, how: "Matches the exact words you typed (the agent’s fallback)" },
      vector: { title: "Vector search (embeddinggemma)", how: "Matches what you meant. This is the agent’s own search", none: "Nothing close enough in meaning. Anything under 0.65 similarity is not treated as evidence, so this is a real answer." },
    },
    agent: "This agent’s own search step is vector search: embeddinggemma vectors saved in a file, no Qdrant. During a run its six fixed questions use vectors computed ahead of time.",
  };
}

// ---------- Wrenfield: one patient's chart notes, or the shared guidelines. Its agent searches Qdrant ----------
function wrenfield(): Company {
  const user = whoIs("dev-penhollow")!;
  const patients = CASES.map((caseId) => {
    const { patientId } = screenRequest(caseId);
    return { caseId, id: patientId, label: `${findPatient({ tenantId: user.tenant, patientId }).name} (${patientId})` };
  });
  const scope = (target: string) => {
    if (target === "guidelines") return { pool: wrChunks.filter((c) => c.docType === "guideline"), must: [{ key: "docType", match: { value: "guideline" } }] };
    findPatient({ tenantId: user.tenant, patientId: target });
    const session = { tenantId: user.tenant, patientId: target };
    return { pool: wrChunks.filter((c) => visibleToSession(c, session)), must: sessionFilter(session) };
  };
  const firstQuery = ["blood sugar problem", "worsening renal impairment", "heart pumping weakly", "kidneys not working well", "kidneys not working well"];
  return {
    name: "Wrenfield",
    badge: "LangGraph agent + Qdrant vector database",
    targets: [...patients.map(({ id, label }) => ({ id, label })), { id: "guidelines", label: "Guidelines (shared by all patients)" }],
    start: (caseId) => ({ target: patients.find((p) => p.caseId === caseId)!.id, query: firstQuery[CASES.indexOf(caseId)] }),
    examples: [
      { label: "worsening renal impairment", target: "pt-1002", query: "worsening renal impairment" },
      { label: "heart pumping weakly", target: "pt-1003", query: "heart pumping weakly" },
      { label: "does this person smoke", target: "pt-1003", query: "does this person smoke" },
      { label: "what GFR range is stage 4", target: "guidelines", query: "what GFR range is stage 4" },
      { label: "I12.9", target: "guidelines", query: "I12.9" },
    ],
    pool: (t) => ({ visible: scope(t).pool.length, total: wrChunks.length }),
    keyword: (t, query) => rankScored(scope(t).pool, query, K).filter((r) => r.score > 0).map((r) => ({ chunkId: r.chunk.chunkId, score: r.score, text: r.chunk.text })),
    async vector(t, query) {
      const { pool, must } = scope(t);
      const found = await wrenNearest(query, must, K);
      return inside(found.map((r) => ({ ...r, text: pool.find((c) => c.chunkId === r.chunkId)?.text ?? "" })), pool);
    },
    columns: { keyword: bm25Column, vector: { ...qdrantColumn, how: "Matches what you meant. This is the agent’s own search" } },
    agent: "This agent’s own search step is vector search in Qdrant, live.",
  };
}

export const companies: Record<string, Company> = { larkmoor: larkmoor(), brackwater: brackwater(), corvane: corvane(), fellwright: fellwright(), wrenfield: wrenfield() };
