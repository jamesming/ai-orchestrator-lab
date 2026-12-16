// Step 13 version: really grant, through rights-mcp.
import { callTool } from "../lib/mcp.js";
import { dealIdOf } from "./register.js";
import type { S } from "../state.js";

let lostReplyAlready = false; // step 14: FAULT=lost-reply fails only the first attempt

export async function commitDeal(state: S) {
  const authorization = state.riskTier === "auto"
    ? { kind: "delegation", policyId: "DP-LMP-2026" }
    : { kind: "approval", approver: "vp-distribution" };
  let result;
  try {
    // Same key on every attempt: if the first call DID go through, the server replays its answer instead of granting twice.
    result = await callTool("grant_license", { dealId: dealIdOf(state), idempotencyKey: `${dealIdOf(state)}:grant`, authorization });
  } catch (e) {
    return { status: "BLOCKED", log: [`commit_deal: server refused: ${(e as Error).message.split(": ").pop()}`] };
  }
  // ---- step 14 faults (case 5) ----
  if (process.env.FAULT === "lost-reply" && !lostReplyAlready) {
    lostReplyAlready = true;
    console.error("  !! FAULT: the grant went through but the reply was lost. Throwing so LangGraph retries this node.");
    throw new Error("McpTimeoutError: reply lost");
  }
  if (process.env.FAULT === "crash") {
    console.error("  !! FAULT: worker crashed right after granting. Run the same command again (without FAULT) to resume.");
    process.exit(1);
  }
  return {
    status: state.riskTier === "auto" ? "LICENSED_AUTO" : "LICENSED_APPROVED",
    log: [`commit_deal: granted ${result.granted} titles${result.replayed ? " (REPLAYED: same key, nothing granted twice)" : ""}`],
  };
}
