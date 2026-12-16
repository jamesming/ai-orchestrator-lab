// Step 13 version: really bind, through rating-mcp.
import { callTool } from "../lib/mcp.js";
import type { S } from "../state.js";

export const authorizationFor = (state: S) =>
  state.riskTier === "auto" && !state.decision
    ? { kind: "delegation", policyId: "AG-2026-BRK" }
    : { kind: "approval", token: state.token ?? "none" };

// A refusal is a final answer. Anything else (a timeout, a dead server) is thrown, so it can be retried.
const REFUSALS = /SUBMISSION_QUARANTINED|OUTSIDE_AUTHORITY|INVALID_APPROVAL_TOKEN|CARRIER_REFERRAL_REQUIRED|SUBMISSION_NOT_REGISTERED|UNRESOLVED_VIOLATIONS/;

let lostReplyAlready = false; // step 14: FAULT=lost-reply fails only the first attempt

export async function commitPolicy(state: S) {
  const authorization = authorizationFor(state);
  const call = (tool: string) => callTool(`rating_${tool}`, {
    submissionId: state.submissionId, authorization,
    // Same key on every attempt: if a call DID go through, the server replays its answer instead of binding twice.
    idempotencyKey: `${state.submissionId}:${tool}:v1`,
  });
  try {
    const quote = await call("issue_quote");
    const binder = await call("issue_binder");
    if (process.env.FAULT === "lost-reply" && !lostReplyAlready) { // step 14 fault (case 5)
      lostReplyAlready = true;
      console.error("  !! FAULT: the binder was issued but the reply was lost. Throwing so LangGraph retries this node.");
      throw new Error("McpTimeoutError: reply lost");
    }
    return {
      status: state.riskTier === "auto" ? "BOUND_AUTO" : "BOUND_APPROVED",
      log: [`commit_policy: ${quote.quoteId} and ${binder.binderId} issued${binder.replayed ? " (REPLAYED: same key, nothing issued twice)" : ""}`],
    };
  } catch (e) {
    const code = (e as Error).message.match(REFUSALS)?.[0];
    if (!code) throw e;
    return { status: "BLOCKED", log: [`commit_policy: server refused: ${code}`] };
  }
}

export const afterCommit = (state: S) => (state.status === "BLOCKED" ? "finalize" : "send_documents");
