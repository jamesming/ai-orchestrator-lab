// Step 13: store the validated invoice in the billing system BEFORE anyone can submit it.
// From here on, the server trusts this record, not whatever a later caller passes in.
import { callTool } from "../lib/mcp.js";
import { usd, invoiceTotals } from "../lib/billing.js";
import { invoiceHash } from "./gate.js";
import type { S } from "../state.js";

export async function registerInvoice(state: S) {
  const hash = invoiceHash(state);
  const total = invoiceTotals(state.draft.lines, state.ocg).total;
  const quarantined = state.securityFlags.length > 0;
  const r = await callTool("register_invoice_state", {
    prebillId: state.prebillId,
    matterId: state.matterId,
    total: total / 100,
    invoiceHash: hash,
    riskTier: state.riskTier,
    quarantined,
    lines: state.draft.lines,
    // The key includes the hash: an edited invoice is a NEW registration; the same invoice again is a replay.
    idempotencyKey: `${state.prebillId}:register:${hash}`,
  });
  if (r.alreadySubmitted) return { log: [`register_invoice: already submitted as ${r.alreadySubmitted}; the server left it unchanged`] };
  return { log: [`register_invoice: ${state.draft.lines.length} lines, ${usd(total)}, invoice ${hash}${quarantined ? ", QUARANTINED" : ""}${r.replayed ? " (replayed)" : ""}`] };
}
