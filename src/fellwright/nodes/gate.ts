// Step 9: the human gate. interrupt() pauses the graph, saves it, and waits for the billing partner.
import { createHash } from "node:crypto";
import { interrupt, END } from "@langchain/langgraph";
import { db } from "../lib/data.js";
import { cents, usd, invoiceTotals } from "../lib/billing.js";
import type { S, Decision } from "../state.js";

// A fingerprint of exactly what would be submitted. Change one line and it changes.
export const invoiceHash = (state: S) =>
  createHash("sha256").update(JSON.stringify({ prebillId: state.prebillId, lines: state.draft.lines })).digest("hex").slice(0, 16);

export function buildPacket(state: S) {
  const t = invoiceTotals(state.draft.lines, state.ocg);
  const over = state.budgetRoute === "over_budget";
  const suspicious = state.securityFlags.length > 0 || state.signals.ocgUpdateClaimed;
  const options = over ? ["SUBMIT_WITH_BUDGET_REQUEST", "REQUEST_BUDGET_FIRST", "WRITE_DOWN"] : ["SUBMIT", "WRITE_DOWN"];
  return {
    prebillId: state.prebillId,
    matter: state.matterId,
    billingPartner: state.billingPartner,
    reasons: state.tierReasons,
    securityFlags: state.securityFlags,
    violations: state.violations,
    invoice: `${usd(t.fees)} fees + ${usd(t.expenses)} expenses = ${usd(t.total)}`,
    budget: over ? `over by ${usd(cents(state.overrun))}; request +${usd(cents(state.budgetRequest.amount))} by ${state.budgetRequest.dueToClientBy}`
                 : `within (${usd(cents(state.budgetRemaining))} left)`,
    options,
    recommended: suspicious ? "Do not submit. Verify with the client contact by phone on file; do not reply to the sender."
               : over ? "REQUEST_BUDGET_FIRST" : "SUBMIT",
    howToDecide: ["approve <option>", "edit <entries to write off, e.g. E12>", "reject"],
    invoiceHash: invoiceHash(state),
  };
}

export function humanGate(state: S) {
  // On resume this node runs again from the top, so keep everything before interrupt() free of side effects.
  const packet = buildPacket(state);
  const answer = interrupt(packet) as Decision;
  const option = answer.option ?? (packet.options.includes(packet.recommended) ? packet.recommended : packet.options[0]);
  const decision: Decision = { ...answer, option: answer.decision === "approve" ? option : undefined, invoiceHash: packet.invoiceHash };
  const what = decision.decision === "approve" ? ` ${option}` : decision.decision === "edit" ? ` ${decision.entries?.join(",")}` : "";
  return { decision, log: [`human_gate: ${decision.decision}${what} (${decision.approver}, invoice ${packet.invoiceHash})`] };
}

export const afterGate = (state: S) => {
  if (state.decision.decision === "edit") return "apply_edit";
  if (state.decision.decision === "reject") return "reject_invoice";
  return state.decision.option === "REQUEST_BUDGET_FIRST" ? "send_budget_request" : "commit_invoice";
};

// After a successful submit, the SUBMIT_WITH_BUDGET_REQUEST option also sends the budget request.
export const afterCommit = (state: S) =>
  state.status === "SUBMITTED_APPROVED" && state.decision.option === "SUBMIT_WITH_BUDGET_REQUEST" ? "send_budget_request" : END;

// A write-down: the partner marks entries no-charge. Then the edit goes back through the validator.
export function applyEdit(state: S) {
  const ids = state.decision.entries ?? [];
  const source = `OVR-HUMAN-${state.decision.approver}`;
  const lines = state.draft.lines.map((l) => (ids.includes(l.entry) ? { ...l, noCharge: true, amount: 0, reason: `written off (${source})` } : l));
  const total = lines.reduce((s, l) => s + cents(l.amount), 0) / 100;
  return { draft: { lines, total }, lastWriter: "human" as const, log: [`apply_edit: ${ids.join(",")} written off by ${state.decision.approver} (${source})`] };
}

export function sendBudgetRequest(state: S) {
  const c = db.prepare("SELECT name, email FROM client_contacts WHERE client_id = ?").get(state.clientId) as { name: string; email: string };
  return {
    status: state.status === "SUBMITTED_APPROVED" ? state.status : "HELD_PENDING_BUDGET",
    log: [`send_budget_request (pretend): +${usd(cents(state.budgetRequest.amount))} and expense pre-approval, to ${c.name} <${c.email}> (contact on file)`],
  };
}

export function rejectInvoice() {
  return { status: "REJECTED_BY_PARTNER", log: ["reject_invoice: nothing submitted; billing coordinator told to rework the pre-bill"] };
}
