// Step 6: Branch B. Whose problem is this? Plain code reads the custody of each event.
//   warehouse_internal: only Corvane's own events. Corvane's deviation, no carrier money.
//   carrier_sla:        carrier events, but the product survives. SLA chargeback only.
//   carrier_claim:      carrier events and the product must be destroyed. Product claim + replacement.
import type { S } from "../state.js";

export function liabilityRoute(state: S) {
  const a = state.analysis;                           // the numbers recomputed by the validator, never the draft
  const carrier = a.events.some((e) => e.custodian.startsWith("CARRIER"));
  const route = !carrier ? "warehouse_internal" as const : a.disposition === "DESTROY" ? "carrier_claim" as const : "carrier_sla" as const;
  return { liabilityRoute: route, log: [`liability_route: ${route}`] };
}

// The edge after liability_route: a product claim needs a plan (claim, credit, replacement) before the router runs.
export const afterLiability = (state: S) => (state.liabilityRoute === "carrier_claim" ? "prepare_claim" : "route_disposition");

// The day after the alert email arrived: when a tentative replacement would ship. Code decides, not the model.
const nextDay = (email: string) => {
  const d = new Date(email.match(/^Date: \w+, (\d+ \w+ \d+)/m)![1] + " UTC");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

export function prepareClaim(state: S) {
  const a = state.analysis;
  const plan = { claim: a.carrierClaim, credit: a.customerCredit, replacementDate: nextDay(state.email) };
  return { claimPlan: plan, log: [`prepare_claim: claim $${plan.claim.toLocaleString()}, customer credit $${plan.credit.toLocaleString()}, replacement ${plan.replacementDate} (tentative)`] };
}
