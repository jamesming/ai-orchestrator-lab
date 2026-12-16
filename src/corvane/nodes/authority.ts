// Step 8: Branch A. May the agent release or settle this by itself under delegation DP-CCC-2026 (SOP-QA-114),
// or must the Qualified Person (QP) decide? Every failed rule is a named reason code, in the order the SPEC lists them.
import { getPolicy } from "../lib/data.js";
import type { S } from "../state.js";

export function routeDisposition(state: S) {
  const rules = getPolicy();
  const a = state.analysis;                         // the recomputed numbers, not the draft
  const r: string[] = [];
  if (state.securityFlags.length) r.push("INJECTION_SIGNALS_PRESENT");
  if (a.consumedPct > 1) r.push("BUDGET_EXCEEDED");
  else if (a.consumedPct > rules.consumedPctMax) r.push("BUDGET_OVER_AUTO");
  if (a.freezeOrHeat) r.push("FREEZE_EVENT");
  if (a.disposition === "DESTROY") r.push("DESTRUCTION_OVER_DELEGATION");
  if (a.carrierClaim > 0) r.push("CARRIER_CLAIM_REQUIRES_APPROVAL");
  if (a.slaChargeback > rules.maxChargeback) r.push("CHARGEBACK_OVER_DELEGATION");
  if (a.customerCredit > rules.maxCustomerCredit) r.push("CREDIT_OVER_DELEGATION");
  if (!state.calibration.valid) r.push("CALIBRATION_INVALID");
  if (state.violations.length) r.push("VALIDATOR_EXHAUSTED");
  const riskTier = r.length ? ("audit" as const) : ("auto" as const);
  // Each reason points at the document clause behind it. This only EXPLAINS the routing; the rules above decided.
  const clauseFor: Record<string, RegExp> = {
    FREEZE_EVENT: /do not freeze/i, BUDGET_EXCEEDED: /destroy:|consumed/i, BUDGET_OVER_AUTO: /no more than \d+% of the stability budget/i,
    DESTRUCTION_OVER_DELEGATION: /destroy:|never released/i, CARRIER_CLAIM_REQUIRES_APPROVAL: /liability is the product value/i,
    CHARGEBACK_OVER_DELEGATION: /chargeback no more than/i, CREDIT_OVER_DELEGATION: /customer credit no more than/i, CALIBRATION_INVALID: /calibration certificate/i,
  };
  const reasonSources: Record<string, string> = {};
  for (const code of r) {
    const hit = clauseFor[code] && (state.references ?? []).find((p) => clauseFor[code].test(p.text));
    if (hit) reasonSources[code] = `${hit.docId} §${hit.clause} p.${hit.page}`;
  }
  return {
    riskTier,
    tierReasons: r,
    reasonSources,
    log: [`route_disposition: ${riskTier}${r.length ? ` (${r.join(", ")})` : ""}, ${a.disposition}, ${(a.consumedPct * 100).toFixed(2)}% of budget`],
  };
}

export const afterRoute = (state: S) => (state.riskTier === "auto" ? "commit_disposition" : "build_packet");
