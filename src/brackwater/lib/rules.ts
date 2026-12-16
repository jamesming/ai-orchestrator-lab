// Step 7: the rating rules in plain code. No LLM, no LangGraph. The validator uses them now,
// and in step 13 the rating server uses the very same file to re-check what the graph claims.
import { seed, type Loss } from "./data.js";
import type { Draft, Spec, Violation } from "../state.js";

const T = seed.ratingTables;

// Money is whole cents. Rates are scaled to whole numbers (x 10,000) before multiplying, so there are no float surprises.
const scaled = (rate: number) => Math.round(rate * 10_000);
const times = (cents: number, factor: number) => Math.round((cents * scaled(factor)) / 10_000);
const cents = (dollars: number) => Math.round(dollars * 100);

export function evidenceOk(spec: Spec, claims: Loss[], item: string) {
  switch (item) {
    case "SPRINKLER": return spec.locations.every((l) => l.sprinklered);
    case "CENTRAL_ALARM": return spec.centralStationAlarm;
    case "LOSS_FREE_5YR": return spec.yearsInBusiness >= 5 && !spec.brokerLossRun.length && !claims.length;
    case "OLD_WIRING": return spec.wiringYear < 1980;
    default: return false;
  }
}

export function totalsFor(spec: Spec, lineCents: number) {
  const premium = Math.max(lineCents, cents(T.minimumPremium));
  const tax = times(premium, T.illustrativeTaxRate[spec.state]);
  return {
    premium: premium / 100, tax: tax / 100, policyFee: T.policyFee,
    totalDue: (premium + tax + cents(T.policyFee)) / 100, mgaCommission: times(premium, T.mgaCommission) / 100,
  };
}

// The correct worksheet for a submission at a given schedule modifier.
export function rate(spec: Spec, mod: number): Pick<Draft, "lines" | "totals"> {
  const territory = T.territoryFactor_GL_Liquor[spec.state];
  const lines: Draft["lines"] = spec.locations.map((l, i) => {
    const base = Math.round((l.tiv * scaled(T.propertyRatePer100TIV[spec.class])) / 10_000); // tiv/100*rate, in cents
    return {
      coverage: "PROPERTY", location: i + 1, basis: l.tiv, rate: T.propertyRatePer100TIV[spec.class],
      factor: T.constructionFactor[l.constr], amount: times(base, T.constructionFactor[l.constr]) / 100,
    };
  });
  for (const [coverage, basis, r] of [
    ["GL", spec.annualSales, T.glRatePer1000Sales[spec.class]],
    ["LIQUOR", spec.liquorReceipts, T.liquorRatePer1000Receipts],
  ] as const) {
    const base = times(Math.round((basis * scaled(r)) / 100_000), territory); // basis/1000*rate, in cents
    lines.push({ coverage, basis, rate: r, territory, base: base / 100, scheduleMod: mod, amount: times(base, 1 + mod) / 100 });
  }
  return { lines, totals: totalsFor(spec, lines.reduce((sum, l) => sum + cents(l.amount), 0)) };
}

export const modOf = (draft: Draft) => draft.lines.find((l) => l.scheduleMod !== undefined)?.scheduleMod ?? 0;

// Recompute everything the drafter wrote. Empty list = clean.
export function validate(spec: Spec, claims: Loss[], draft: Draft, humanOverride = false): Violation[] {
  const out: Violation[] = [];
  const mod = modOf(draft);
  const good = rate(spec, mod).lines;
  for (const line of draft.lines) {
    const want = good.find((g) => g.coverage === line.coverage && g.location === line.location)!;
    const where = `${line.coverage}${line.location ?? ""}`;
    if (line.rate !== undefined && line.rate !== want.rate) out.push({ code: "BASE_RATE_MISMATCH", detail: where });
    if (line.factor !== undefined && line.factor !== want.factor) out.push({ code: "CONSTRUCTION_FACTOR_MISMATCH", detail: where });
    if (line.territory !== undefined && line.territory !== want.territory) {
      out.push({ code: "TERRITORY_FACTOR_MISMATCH", detail: `${where} used ${line.territory}, table says ${want.territory}` });
    } else if (cents(line.amount) !== cents(want.amount)) {
      out.push({ code: "LINE_ARITHMETIC", detail: `${where} says ${line.amount}, should be ${want.amount}` });
    }
  }
  for (const item of draft.scheduleCredits) {
    if (!evidenceOk(spec, claims, item)) out.push({ code: "CREDIT_WITHOUT_EVIDENCE", detail: item });
  }
  const { min, max, items } = T.scheduleRating;
  if (mod < min || mod > max) out.push({ code: "SCHEDULE_MOD_OUT_OF_RANGE", detail: `${mod}` });
  const sum = draft.scheduleCredits.reduce((s, i) => s + scaled(items[i].mod), 0);
  if (!humanOverride && scaled(mod) !== sum) out.push({ code: "LINE_ARITHMETIC", detail: "scheduleMod is not the sum of the credits" });

  const want = totalsFor(spec, draft.lines.reduce((s, l) => s + cents(l.amount), 0));
  if (cents(draft.totals.premium) !== cents(want.premium)) out.push({ code: "TOTAL_ARITHMETIC", detail: "premium" });
  if (cents(draft.totals.tax) !== cents(want.tax)) out.push({ code: "TAX_RATE_MISMATCH" });
  if (cents(draft.totals.policyFee) !== cents(want.policyFee)) out.push({ code: "FEE_MISMATCH" });
  if (cents(draft.totals.totalDue) !== cents(want.totalDue)) out.push({ code: "TOTAL_ARITHMETIC", detail: "totalDue" });
  return out;
}
