// Step 7: the validator node, and the edge that makes the loop.
import { validate } from "../lib/rules.js";
import type { S } from "../state.js";

export const MAX_REVISIONS = 3;

export function validateRating(state: S) {
  // A human override names its source (OVR-HUMAN-...), so its modifier doesn't have to equal a list of credits.
  const override = state.lastWriter === "human" && !!state.patch?.source;
  const violations = validate(state.spec, state.claims, state.draft, override);
  const list = violations.map((v) => (v.detail ? `${v.code} (${v.detail})` : v.code)).join("; ");
  return { violations, log: [`validate_rating: ${list || "clean"}`] };
}

// Violations and revisions left -> back to the drafter. A human's edit never goes back to the drafter.
export const afterValidate = (state: S) =>
  state.violations.length && state.lastWriter === "llm" && state.attempt <= MAX_REVISIONS ? "draft_rating" : "route_authority";
