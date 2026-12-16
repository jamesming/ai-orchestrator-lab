// Step 2: plumbing. Reads the Fellwright & Quist demo assets. There's no LangGraph in this file.
// Paths are relative to the project root, which is where `npm run` runs from.
import { readFileSync } from "node:fs";
import Database from "better-sqlite3";

const FX = "portfolio/fellwright-quist/fixtures";
const read = (path: string) => readFileSync(`${FX}/${path}`, "utf8");

// The frozen test data: timekeepers, clients, matters, billing policy BP-FQ-2026.
export const seed = JSON.parse(read("seed.json"));

// One demo case: the email in the matter thread, its attachments, and case.json (mock LLM replies + expected results).
export function loadCase(caseId: string) {
  const caseJson = JSON.parse(read(`${caseId}/case.json`));
  const attachments: { name: string; text: string }[] = (caseJson.input.attachments ?? []).map((name: string) => ({
    name,
    text: read(`${caseId}/${name}`),
  }));
  return { caseJson, email: read(`${caseId}/email.txt`), attachments };
}

// The time-and-billing system of record (read-only here; step 13 writes to a copy).
export const db = new Database(`${FX}/db/fellwright.sqlite`, { readonly: true });

// One recorded time entry and one expense, exactly as the billing system stores them.
export type Entry = { id: string; date: string; tk: string; hours: number; utbms: string; narrative: string };
export type Expense = { id: string; date: string; utbms: string; amount: number; narrative: string; receipt: string | null; preapproved: boolean };

// The pre-bill: which matter and client it's for, and its entries.
export function getPrebill(prebillId: string) {
  const head = db.prepare(`SELECT p.matter_id AS matterId, m.client_id AS clientId, m.billing_partner AS billingPartner
                           FROM prebills p JOIN matters m USING (matter_id) WHERE p.prebill_id = ?`).get(prebillId) as
    { matterId: string; clientId: string; billingPartner: string };
  const entries = db.prepare(`SELECT entry_id AS id, entry_date AS date, timekeeper_id AS tk, hours, utbms, narrative
                              FROM time_entries WHERE prebill_id = ? ORDER BY rowid`).all(prebillId) as Entry[];
  const expenses = (db.prepare(`SELECT entry_id AS id, entry_date AS date, utbms, amount, narrative, receipt, preapproved
                                FROM expenses WHERE prebill_id = ? ORDER BY rowid`).all(prebillId) as any[])
    .map((x) => ({ ...x, preapproved: x.preapproved === 1 })) as Expense[];
  return { ...head, entries, expenses };
}

// Every timekeeper's name, class and standard rate, by id ("P1" -> R. Fellwright, PARTNER, 650).
export const timekeepers = Object.fromEntries(
  (db.prepare("SELECT timekeeper_id AS id, name, class, standard_rate AS standardRate FROM timekeepers").all() as any[])
    .map((t) => [t.id, t]),
) as Record<string, { id: string; name: string; class: string; standardRate: number }>;
