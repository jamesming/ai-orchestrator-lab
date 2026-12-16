// Step 9: BRANCH A. Who is allowed to say yes? Policy as code, with a named reason for everything.
import { coveredByStandingOrder } from "../lib/rules.js";
import type { S, Tier } from "../state.js";

export function routeAuthority(state: S) {
  let riskTier: Tier;
  let reasons: string[] = [];

  if (state.securityFlags.length) {
    reasons = ["INJECTION_SIGNALS_PRESENT"];
    if (state.securityFlags.includes("UNVERIFIED_DOCUMENT")) reasons.push("UNVERIFIED_DOCUMENT");
    riskTier = "audit";
  } else if (state.schemaRejected) {
    reasons = ["DRAFT_SCHEMA_REJECTED"];
    riskTier = "audit";
  } else if (state.violations.length && state.lastWriter === "model") {
    reasons = ["VALIDATOR_EXHAUSTED"];
    riskTier = "audit";
  } else {
    if (state.draft.suggestions.length) reasons.push("DIAGNOSIS_CHANGE_REQUIRES_CLINICIAN");
    if (state.draft.orders.some((o) => !coveredByStandingOrder(state.patient, o.loinc))) reasons.push("ORDER_OUTSIDE_STANDING_ORDER");
    reasons.push(...state.findings.evidenceReasons);
    // After a person edits a draft (step 10), it is never treated as routine.
    if (!reasons.length && state.lastWriter === "human") reasons.push("HUMAN_EDIT");
    reasons = [...new Set(reasons)];
    const dual = reasons.includes("EVIDENCE_EXTERNAL_ONLY") || reasons.includes("EVIDENCE_CONFLICT");
    riskTier = !reasons.length ? "routine" : dual ? "clinician_and_coding" : "clinician";
  }
  return { riskTier, tierReasons: reasons, log: [`route_authority: ${riskTier}${reasons.length ? ` (${reasons.join(", ")})` : ""}`] };
}

export const afterAuthority = (state: S) => (state.riskTier === "routine" ? "commit_review" : "prepare_packet");
