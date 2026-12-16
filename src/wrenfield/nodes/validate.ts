// Step 8: run the checker, then decide: back to the drafter, or move on.
import { validate } from "../lib/validate.js";
import type { S } from "../state.js";

const MAX_REVISIONS = 3; // so at most 4 drafts

export function validateReview(state: S) {
  const violations = state.schemaRejected ? [] : validate(state.patient, state.draft, state.evidence);
  const codes = violations.map((x) => x.code).join(", ");
  return { violations, log: [`validate_review: ${violations.length ? codes : "clean"}`] };
}

export function afterValidate(state: S) {
  // Step 10: a person's edit never goes back to the drafter. It goes on, with the violations showing.
  if (state.violations.length && state.lastWriter === "model" && state.attempt <= MAX_REVISIONS) return "draft_review";
  return "route_authority";
}
