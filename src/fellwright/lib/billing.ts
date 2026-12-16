// Step 6: money helpers. Money is in integer CENTS, so 0.1 + 0.2 problems can't happen.
import { timekeepers } from "./data.js";
import type { Line, Ocg } from "../state.js";

export const cents = (dollars: number) => Math.round(dollars * 100);
export const usd = (c: number) => "$" + (c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// "E2a" -> "E2". A split line keeps its source entry's id plus a letter.
export const sourceOf = (entryId: string) => entryId.match(/^[EX]\d+/)![0];

// The rate the client agreed to: the OCG cap for the timekeeper's class, or their standard rate if there's no cap.
export function contractedRate(ocg: Ocg, tk: string) {
  const t = timekeepers[tk];
  return ocg.rateCaps?.[t.class] ?? t.standardRate;
}

// Totals computed by CODE from the lines. Nobody trusts the drafter's own "total" field.
export function invoiceTotals(lines: Line[], ocg: Ocg) {
  let fees = 0, expenses = 0, contracted = 0;
  for (const l of lines) {
    if (l.tk) {
      fees += cents(l.amount);
      contracted += Math.round(l.hours! * contractedRate(ocg, l.tk) * 100);
    } else {
      expenses += cents(l.amount);
    }
  }
  const writeOff = contracted - fees;
  return { fees, expenses, total: fees + expenses, contracted, writeOff, writeOffPct: contracted ? writeOff / contracted : 0 };
}
