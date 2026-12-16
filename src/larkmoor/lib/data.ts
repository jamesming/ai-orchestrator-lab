// Step 2: plumbing. Reads the Larkmoor demo assets. There's no LangGraph in this file.
// Paths are relative to the project root, which is where `npm run` runs from.
import { readFileSync } from "node:fs";
import Database from "better-sqlite3";

const FX = "portfolio/larkmoor-pictures/fixtures";
const read = (path: string) => readFileSync(`${FX}/${path}`, "utf8");

// The frozen test data: titles, rate card, delegation policy, licensees.
export const seed = JSON.parse(read("seed.json"));

// One demo case: the buyer's email, its attachments, and case.json (mock LLM replies + expected results).
export function loadCase(caseId: string) {
  const caseJson = JSON.parse(read(`${caseId}/case.json`));
  const attachments: { name: string; text: string }[] = caseJson.input.attachments.map((name: string) => ({
    name,
    text: read(`${caseId}/${name}`),
  }));
  return { caseJson, email: read(`${caseId}/email.txt`), attachments };
}

// The rights system of record (read-only here; step 13 writes to a copy).
export const db = new Database(`${FX}/db/larkmoor.sqlite`, { readonly: true });

// The contract index: 2,451 clause chunks from 150 PDFs.
export type Chunk = {
  chunkId: string; docId: string; docType: string; status: string; titleIds: string[];
  clauseType: string; heading: string; page: number; text: string;
  restriction?: { cue: string; excludedTerritories: string[] };
};
export const index: Chunk[] = read("index/chunks_full.jsonl").trim().split("\n").map((line) => JSON.parse(line));
