// Step 15: store the validated draft in the chart system BEFORE anyone writes anything.
// From here on, the server trusts this record, not whatever a later caller passes in.
import { callTool } from "../lib/mcp.js";
import { reviewHash } from "../lib/token.js";
import type { S } from "../state.js";

export async function registerReview(state: S) {
  const quarantined = state.securityFlags.length > 0;
  await callTool(state.session, "register_review", {
    reviewId: state.reviewId, riskTier: state.riskTier, quarantined, draft: state.draft,
    idempotencyKey: `${state.session.tenantId}:${state.reviewId}:register:${reviewHash(state.draft)}`,
  });
  return { log: [`register_review: stored${quarantined ? ", QUARANTINED" : ""}`] };
}
