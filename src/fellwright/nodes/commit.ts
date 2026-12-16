// Step 13 version: really submit, through billing-mcp.
// Step 14 adds two pretend faults, switched on with FAULT=lost-reply or FAULT=crash.
import { callTool } from "../lib/mcp.js";
import type { S } from "../state.js";

let firstCall = true; // the faults fire once per process, like a real network blip

export async function commitInvoice(state: S) {
  // Auto lane: the standing delegation. Human lane: the partner's approval of THIS invoice (its hash).
  const authorization = state.riskTier === "auto"
    ? { kind: "delegation", policyId: "BP-FQ-2026" }
    : { kind: "approval", approver: state.decision.approver, invoiceHash: state.decision.invoiceHash };
  let result;
  try {
    // Same key on every attempt: if the first call DID go through, the server replays its answer instead of submitting twice.
    result = await callTool("submit_invoice", { prebillId: state.prebillId, idempotencyKey: `${state.prebillId}:submit`, authorization });
  } catch (e) {
    return { status: "BLOCKED", log: [`commit_invoice: server refused: ${(e as Error).message.split(": ").pop()}`] };
  }

  if (firstCall && process.env.FAULT === "lost-reply") {
    firstCall = false;
    // The portal DID accept the invoice, but the answer never reached us. To the graph this is just an error.
    console.log(`  !! FAULT lost-reply: portal accepted ${result.invoiceNumber}, but the reply was lost (504)`);
    throw new Error("portal timeout (504): reply lost");
  }
  if (firstCall && process.env.FAULT === "crash") {
    // The worker dies AFTER the submit and BEFORE LangGraph saves this node's result.
    console.log(`  !! FAULT crash: worker died right after submitting ${result.invoiceNumber}`);
    process.exit(1);
  }

  return {
    status: state.riskTier === "auto" ? "SUBMITTED_AUTO" : "SUBMITTED_APPROVED",
    log: [`commit_invoice: ${result.invoiceNumber} submitted to portal ${result.endpointId}` +
          `${result.replayed ? " (REPLAYED: same key, nothing submitted twice)" : ""}`],
  };
}
