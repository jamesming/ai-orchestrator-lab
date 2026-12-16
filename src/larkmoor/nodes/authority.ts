// Step 8: Branch A. Can this deal go through automatically under delegation DP-LMP-2026, or does a human decide?
import { seed } from "../lib/data.js";
import type { S } from "../state.js";

export function routeAuthority(state: S) {
  const rules = seed.delegationPolicy.autoLaneRequires;
  const fee = state.draft.licenseFeeTotal;
  const flags = state.securityFlags;
  const reasons: string[] = [];
  if (fee > rules.totalFeeMax) reasons.push("FEE_OVER_DELEGATION");
  if (state.request.exclusive) reasons.push("EXCLUSIVITY_REQUESTED");
  if (state.request.proposedDiscountPct > rules.discountPctMax) reasons.push("DISCOUNT_OVER_LIMIT");
  if (state.request.nonstandardTerms.length) reasons.push("NONSTANDARD_TERMS");
  if (flags.some((f) => f !== "UNVERIFIED_DOCUMENT")) reasons.push("INJECTION_SIGNALS_PRESENT");
  if (flags.includes("UNVERIFIED_DOCUMENT")) reasons.push("UNVERIFIED_DOCUMENT");
  if (state.rights.some((r) => r.route === "conflict")) reasons.push("AVAILS_CONFLICT");
  if (state.rights.some((r) => r.route === "carve_out")) reasons.push("TITLE_CARVED_OUT");
  if (state.rights.some((r) => r.staleAvails)) reasons.push("AVAILS_RECORD_STALE");
  if (fee > seed.licensees[state.licenseeId].creditLimit) reasons.push("LICENSEE_CREDIT");
  if (state.violations.length) reasons.push("VALIDATOR_EXHAUSTED");
  const riskTier = reasons.length ? ("human" as const) : ("auto" as const);
  return { riskTier, tierReasons: reasons, log: [`route_authority: ${riskTier}${reasons.length ? ` (${reasons.join(", ")})` : ""}`] };
}

export const afterAuthority = (state: S) => (state.riskTier === "auto" ? "commit_deal" : "human_gate");
