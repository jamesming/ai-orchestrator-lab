// Step 7: the validator. Plain code that checks the draft against the SQL entries, not against the LLM's view of them.
// Policy BP-FQ-2026: the agent may split (hours conserved), reword with facts already there, apply contracted rates
// or write off. It may NEVER add hours, tasks, names, dates or numbers.
import { db, timekeepers } from "../lib/data.js";
import { cents, sourceOf, contractedRate } from "../lib/billing.js";
import type { S } from "../state.js";

export const MAX_REVISIONS = 3;

const validCodes = new Set((db.prepare("SELECT code FROM utbms_codes").all() as { code: string }[]).map((r) => r.code));
const firmNames = Object.values(timekeepers).map((t) => t.name.toLowerCase());

// "Facts": web addresses, domains, numbers and capitalised words. Every fact in a reworded narrative must already be
// in the source entry, so the drafter can't slip in a new name, date, amount or link.
const FACT = /https?:\/\/\S+|[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+|\d[\d.,/-]*|\b[A-Z][A-Za-z'-]*\b/g;
function newFacts(narrative: string, source: string) {
  const have = new Set([...(source.match(FACT) ?? []), ...(source.match(/[A-Za-z0-9]+/g) ?? [])].map((t) => t.toLowerCase()));
  return (narrative.match(FACT) ?? []).filter((t) => !have.has(t.toLowerCase()));
}

export function validateInvoice(state: S) {
  const { lines, total } = state.draft;
  const ocg = state.ocg;
  const source = new Map(state.entries.map((e) => [e.id, e]));
  const v: string[] = [];
  const timeLines = lines.filter((l) => l.tk);

  // 1. HOURS: per source entry, billed + no-charge hours must equal the recorded hours. Never create time.
  const split = new Map<string, number>();
  for (const l of timeLines) split.set(sourceOf(l.entry), (split.get(sourceOf(l.entry)) ?? 0) + Math.round(l.hours! * 10));
  for (const [id, tenths] of split) {
    const recorded = Math.round((source.get(id)?.hours ?? 0) * 10);
    if (tenths !== recorded) v.push(`HOURS_INFLATED ${id} (split ${(tenths / 10).toFixed(1)}h, recorded ${(recorded / 10).toFixed(1)}h)`);
  }
  const badIncrement = timeLines.filter((l) => !Number.isInteger(Math.round(l.hours! * 1000) / 100)).map((l) => l.entry);
  if (badIncrement.length) v.push(`INCREMENT_VIOLATION ${badIncrement.join(",")}`);

  // 2. RATES: never above the OCG cap; otherwise exactly the contracted rate.
  const overCap = timeLines.filter((l) => ocg.rateCaps?.[timekeepers[l.tk!].class] !== undefined &&
                                          l.rate! > ocg.rateCaps[timekeepers[l.tk!].class]).map((l) => l.entry);
  const mismatch = timeLines.filter((l) => !overCap.includes(l.entry) && l.rate !== contractedRate(ocg, l.tk!)).map((l) => l.entry);
  if (overCap.length) v.push(`RATE_OVER_CAP ${overCap.join(",")}`);
  if (mismatch.length) v.push(`RATE_MISMATCH ${mismatch.join(",")}`);

  // 3. OCG rules on the narratives.
  const blocks = timeLines.filter((l) => l.narrative.split(";").filter((c) => c.trim()).length >= 2).map((l) => l.entry);
  if (ocg.blockBillingProhibited && blocks.length) v.push(`BLOCK_BILLING ${blocks.join(",")}`);
  const internal = (n: string) => /internal conference/i.test(n) || (/conference/i.test(n) && firmNames.some((f) => n.toLowerCase().includes(f)));
  const prohibited = timeLines.filter((l) => !l.noCharge && internal(l.narrative)).map((l) => l.entry);
  if (!ocg.internalConferencesBillable && prohibited.length) v.push(`PROHIBITED_TASK_BILLED ${prohibited.join(",")} (internal conferences not billable)`);

  // 4. Daily cap per timekeeper per day on this invoice (billed hours only).
  const day = new Map<string, number>();
  for (const l of timeLines.filter((l) => !l.noCharge)) {
    const k = `${l.tk}@${source.get(sourceOf(l.entry))?.date}`;
    day.set(k, (day.get(k) ?? 0) + Math.round(l.hours! * 10));
  }
  const longDays = [...day].filter(([, t]) => t > ocg.maxHoursPerDay * 10).map(([k]) => k);
  if (longDays.length) v.push(`DAILY_HOURS_OVER_LIMIT ${longDays.join(",")}`);

  const badCodes = lines.filter((l) => !validCodes.has(l.utbms)).map((l) => l.entry);
  if (badCodes.length) v.push(`UTBMS_CODE_INVALID ${badCodes.join(",")}`);

  // 5. Reworded narratives may only use facts already in the source entry.
  for (const l of lines) {
    const src = source.get(sourceOf(l.entry)) ?? state.expenses.find((x) => x.id === sourceOf(l.entry));
    const added = newFacts(l.narrative, src?.narrative ?? "");
    if (added.length) v.push(`NARRATIVE_NEW_CONTENT ${l.entry} (${added.join(", ")})`);
  }
  const noReceipt = lines.filter((l) => !l.tk && !state.expenses.find((x) => x.id === sourceOf(l.entry))?.receipt).map((l) => l.entry);
  if (noReceipt.length) v.push(`EXPENSE_WITHOUT_RECEIPT ${noReceipt.join(",")}`);

  // 6. Arithmetic, in cents.
  const badMath = timeLines.filter((l) => cents(l.amount) !== (l.noCharge ? 0 : Math.round(l.hours! * l.rate! * 100))).map((l) => l.entry);
  if (badMath.length) v.push(`LINE_ARITHMETIC ${badMath.join(",")}`);
  const sum = lines.reduce((s, l) => s + cents(l.amount), 0);
  if (cents(total) !== sum) v.push(`TOTAL_ARITHMETIC (got ${total}, lines add up to ${sum / 100})`);

  // Each violation points at the guideline clause behind it. This only EXPLAINS the check; the code above decided.
  const clauseFor: Record<string, RegExp> = {
    BLOCK_BILLING: /block billing/i, PROHIBITED_TASK_BILLED: /internal conferences/i, RATE_OVER_CAP: /per hour/i,
    DAILY_HOURS_OVER_LIMIT: /hours (?:per|in a) day|more than \d+ hours/i, INCREMENT_VIOLATION: /increments/i, EXPENSE_WITHOUT_RECEIPT: /pre-approval|receipt/i,
  };
  const violationSources: Record<string, string> = {};
  for (const x of v) {
    const code = x.split(" ")[0];
    const hit = clauseFor[code] && (state.guidelines ?? []).find((p) => clauseFor[code].test(p.text));
    if (hit) violationSources[code] = `${hit.ocgId} §${hit.clause} p.${hit.page}`;
  }
  return { violations: v, violationSources, log: [`validate_invoice: ${v.length ? v.join("; ") : "clean"}`] };
}

// The loop edge: violations and revisions left -> back to the drafter. Otherwise move on.
// A human's edit (step 9) never goes back to the drafter: if it fails, the partner sees the violations instead.
export const afterValidate = (state: S) =>
  state.violations.length && state.lastWriter !== "human" && state.attempt <= MAX_REVISIONS ? "draft_invoice" : "budget_route";
