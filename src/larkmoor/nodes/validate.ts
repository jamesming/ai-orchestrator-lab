// Step 7: the validator. Plain code that recomputes every number the drafter wrote.
// Money is in integer cents, so 0.1 + 0.2 problems can't happen.
import { seed, index } from "../lib/data.js";
import type { S } from "../state.js";

export const MAX_REVISIONS = 3;

const months = (a: string, b: string) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)) + 1;

// The rate card formula from fixtures/reference/rate-card-2026.pdf, in cents.
export function rateCardCents(tier: string, territory: string, exclusive: boolean, m: number) {
  const rc = seed.rateCard;
  return Math.round(rc.annualFeeByTier[tier] * 100 * rc.territoryFactor[territory] * (exclusive ? rc.exclusivityFactor : 1) * m / 12);
}

export function validateDeal(state: S) {
  const { territory, exclusive, windowStart, proposedDiscountPct } = state.request;
  const retrieved = new Set(Object.values(state.evidence).flat().map((c) => c.chunkId));
  const violations: string[] = [];
  let expectedTotal = 0;

  for (const r of state.rights) {
    const line = state.draft.lines.find((l: any) => l.titleId === r.titleId);
    if (r.route !== "clear") {
      if (line?.status === "OFFERED") violations.push(`${r.route === "carve_out" ? "CARVED_OUT" : "CONFLICT"}_TITLE_OFFERED ${r.titleId}`);
      continue;
    }
    const m = months(windowStart, r.windowEnd);
    const rc = rateCardCents(r.tier, territory, exclusive, m);           // tier comes from OUR catalog, never the buyer
    const fee = Math.round(rc * (100 - proposedDiscountPct) / 100);
    expectedTotal += fee;
    if (!line || line.status !== "OFFERED") continue;
    if (line.windowEnd > r.windowEnd) violations.push(`WINDOW_EXCEEDS_RIGHTS_IN ${r.titleId} (${line.windowEnd} > ${r.windowEnd})`);
    if (Math.round(line.rateCardFee * 100) !== rc) violations.push(`RATE_CARD_MISMATCH ${r.titleId} (got ${line.rateCardFee}, expected ${rc / 100})`);
    if (!line.citations?.length) violations.push(`CITATION_MISSING ${r.titleId}`);
    for (const cid of line.citations ?? []) {
      if (!retrieved.has(cid)) violations.push(`CITATION_NOT_RETRIEVED ${r.titleId} ${cid}`);
      else if (!index.find((c) => c.chunkId === cid)!.titleIds.includes(r.titleId)) violations.push(`CITATION_UNSUPPORTED ${r.titleId} ${cid}`);
    }
  }
  if (Math.round(state.draft.licenseFeeTotal * 100) !== expectedTotal) {
    violations.push(`TOTAL_MISMATCH (got ${state.draft.licenseFeeTotal}, expected ${expectedTotal / 100})`);
  }
  return { violations, log: [`validate_deal: ${violations.length ? violations.join("; ") : "clean"}`] };
}

// The loop edge: violations and revisions left -> back to the drafter. Otherwise move on.
export const afterValidate = (state: S) =>
  state.violations.length && state.attempt <= MAX_REVISIONS ? "draft_deal" : "route_authority";
