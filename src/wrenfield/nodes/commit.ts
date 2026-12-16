// Step 15: the real writes, through chart-mcp, in a fixed order.
import { callTool } from "../lib/mcp.js";
import { reviewHash } from "../lib/token.js";
import { seed } from "../lib/data.js";
import type { S } from "../state.js";

class LostReply extends Error {}
let lostReplyAlready = false; // FAULT=lost-reply fails only the first attempt
export async function commitReview(state: S) {
  const routine = state.riskTier === "routine";
  const authorization = routine
    ? { kind: "delegation", policyId: seed.tenants[state.session.tenantId].standingOrder?.id ?? "none" }
    : { kind: "approval", approvals: state.approvals };
  const hash = reviewHash(state.draft);

  const writes = [
    ...(state.draft.orders.length ? ["place_orders"] : []),
    ...(state.draft.suggestions.length ? ["update_problem_list", "sign_addendum"] : []),
  ];
  // Nothing to write is not the same as "all clear": a quarantined review stays quarantined.
  if (!writes.length && state.securityFlags.length) {
    return { status: "QUARANTINED", log: ["commit_review: nothing to write; the review stays quarantined"] };
  }
  const log: string[] = [];
  for (const tool of writes) {
    // Same key on every attempt: if an earlier call DID go through, the server replays its answer.
    const idempotencyKey = `${state.session.tenantId}:${state.reviewId}:${tool}:${hash}`;
    try {
      const result = await callTool(state.session, tool, { reviewId: state.reviewId, idempotencyKey, authorization });
      log.push(`${tool}: ${result.written} written${result.replayed ? " (REPLAYED: same key, nothing written twice)" : ""}`);
      // ---- step 16 faults (case 5) ----
      if (process.env.FAULT === "lost-reply" && tool === "place_orders" && !lostReplyAlready) {
        lostReplyAlready = true;
        console.error("  !! FAULT: the order went through but the reply was lost. Throwing so LangGraph retries this node.");
        throw new LostReply("McpTimeoutError: reply lost");
      }
      if (process.env.FAULT === "crash" && tool === "sign_addendum") {
        console.error("  !! FAULT: worker crashed right after signing. Run the same command again (without FAULT) to resume.");
        process.exit(1);
      }
    } catch (e) {
      if (e instanceof LostReply) throw e; // not a refusal: let retryPolicy handle it
      return { status: "BLOCKED", log: [...log, `${tool}: server refused: ${(e as Error).message.split(": ").pop()}`] };
    }
  }
  return { status: routine ? "COMPLETED_ROUTINE" : "COMPLETED", log };
}
