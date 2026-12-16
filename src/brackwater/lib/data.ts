// Step 2: plumbing. Reads the Brackwater demo assets. There's no LangGraph in this file.
// Paths are relative to the project root, which is where `npm run` runs from.
import { readFileSync } from "node:fs";
import Database from "better-sqlite3";

export const FX = "portfolio/brackwater-specialty/fixtures";
const read = (path: string) => readFileSync(`${FX}/${path}`, "utf8");

// The frozen test data: rating tables, authority grant, brokers, ClaimLedger, inspection history.
export const seed = JSON.parse(read("seed.json"));

// One demo case: the broker's email, its attachments (PDF text layers), and case.json (mock replies + expected results).
export function loadCase(caseId: string) {
  const caseJson = JSON.parse(read(`${caseId}/case.json`));
  const attachments: { name: string; text: string }[] = caseJson.input.attachments.map((name: string) => ({
    name,
    text: read(`${caseId}/${name}`),
  }));
  return { caseJson, email: read(`${caseId}/email.txt`), attachments };
}

// The rating and policy-admin system of record (read-only here; step 13 writes to a copy).
export const db = new Database(`${FX}/db/brackwater.sqlite`, { readonly: true });

export type Loss = { date: string; type: string; incurred: number; status: string };

// ClaimLedger: the second, independent list of past claims.
export const priorClaims = (fein: string) =>
  db.prepare("SELECT loss_date AS date, type, incurred_cents / 100.0 AS incurred, status FROM claim_ledger WHERE fein = ?").all(fein) as Loss[];

export const lastInspection = (fein: string) =>
  (db.prepare("SELECT last_visit FROM inspection_history WHERE fein = ?").get(fein) as { last_visit: string } | undefined)?.last_visit ?? null;
