// Step 2: plumbing. Reads the Wrenfield fixtures. There's no LangGraph in this file.
// Paths are relative to the project root, which is where `npm run` runs from.
// This is the ONLY file that knows where data lives, so a real database can replace it later.
import { readFileSync } from "node:fs";

const FX = "portfolio/wrenfield-health/fixtures";
const read = (path: string) => readFileSync(`${FX}/${path}`, "utf8");

export type Lab = { id: string; loinc: string; name: string; value: number; unit: string; date: string };
export type Patient = {
  tenantId: string; patientId: string; name: string; dob: string;
  problems: { code: string; label: string }[]; meds: string[]; labs: Lab[];
  claims: { id: string; code: string; label: string; date: string }[];
};
export type Chunk = {
  chunkId: string; tenantId: string | null; patientId: string | null; docType: string; date: string;
  source: string; ocrConfidence: number; verifiedSource: boolean; text: string;
};
// Who is signed in, and which patient's chart is open. Never chosen by a model.
export type Session = { tenantId: string; patientId: string; clinicianId: string };

// Rules, practices (tenants), standing orders and synthetic patients.
export const seed = JSON.parse(read("seed.json"));
export const chunks: Chunk[] = read("corpus/chunks.jsonl").trim().split("\n").map((line) => JSON.parse(line));

// One demo case: the request, and case.json (mock LLM replies + expected results).
export const loadCase = (caseId: string) => JSON.parse(read(`${caseId}/case.json`));
export const readCaseFile = (caseId: string, name: string) => read(`${caseId}/${name}`);

// A patient is looked up by BOTH practice and patient id. Never by name or date of birth.
export function findPatient(session: { tenantId: string; patientId: string }): Patient {
  const p = seed.patients.find((x: Patient) => x.tenantId === session.tenantId && x.patientId === session.patientId);
  if (!p) throw new Error(`No patient ${session.patientId} in practice ${session.tenantId}`);
  return p;
}
