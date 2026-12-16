// Which pre-bill is this run about? The one place a Fellwright run gets its pre-bill ID. The ID is never handed in or
// read from the case file: it is the prebill_id of a row the billing system returned when the scheduler asked what is
// waiting (PENDING_REVIEW for the period).
// The one thing the demo chooses is WHICH waiting pre-bill to run, because the month has dozens and a demo runs one. It
// names the matter (case.json "input.matterId", used as a selector only), and the ID is read from that matter's row.
import { readFileSync } from "node:fs";
import { db } from "./data.js";

export type Ready = { prebillId: string; matterId: string };

/** What the billing system has ready for a period: the rows the scheduler's tick reads. */
export const readyPrebills = (period: string) =>
  (db.prepare("SELECT prebill_id AS prebillId, matter_id AS matterId FROM prebills WHERE status = 'PENDING_REVIEW' AND period = ? ORDER BY prebill_id").all(period)) as Ready[];

/** The matter the demo picks for a case. A selector only: the pre-bill ID comes from the billing row. */
export const demoMatter = (caseId: string): string =>
  JSON.parse(readFileSync(`portfolio/fellwright-quist/fixtures/${caseId}/case.json`, "utf8")).input.matterId;

/** The waiting pre-bill for the matter the demo picked, as the billing system returned it. */
export function pickPrebill(ready: Ready[], matterId: string): Ready {
  const row = ready.find((r) => r.matterId === matterId);
  if (!row) throw new Error(`no pre-bill is waiting for ${matterId}`);
  return row;
}

/** What every run is started with: the case's name and the pre-bill ID the billing system returned. */
export function startInput(caseId: string, period = "2026-11") {
  return { caseId, prebillId: pickPrebill(readyPrebills(period), demoMatter(caseId)).prebillId };
}
