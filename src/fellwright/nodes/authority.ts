// Step 8: Branch A. May the agent submit this invoice by itself under billing policy BP-FQ-2026, or must the
// billing partner decide? Every failed rule is a named reason code, in the order the SPEC lists them.
import { seed } from "../lib/data.js";
import { cents, usd, invoiceTotals } from "../lib/billing.js";
import type { S } from "../state.js";

export function routeSubmission(state: S) {
  const rules = seed.billingPolicy.autoSubmitRequires;
  const t = invoiceTotals(state.draft.lines, state.ocg);
  const reasons: string[] = [];
  if (!state.ocg.allowsAutoSubmit) reasons.push("CLIENT_REQUIRES_REVIEW");
  if (t.total > cents(rules.maxInvoice)) reasons.push("INVOICE_OVER_AUTO_LIMIT");
  if (t.writeOffPct > rules.maxWriteOffPctOfContracted) reasons.push("WRITE_OFF_OVER_LIMIT");
  if (state.budgetRoute === "over_budget") reasons.push("OVER_BUDGET");
  if (state.expenses.some((x) => x.amount > state.ocg.expensePreapprovalOver && !x.preapproved)) reasons.push("EXPENSE_NEEDS_PREAPPROVAL");
  if (state.securityFlags.length) reasons.push("INJECTION_SIGNALS_PRESENT");
  if (state.signals.ocgUpdateClaimed) reasons.push("OCG_CHANGE_CLAIMED_UNVERIFIED");
  if (state.violations.length) reasons.push("VALIDATOR_EXHAUSTED");
  const riskTier = reasons.length ? ("audit" as const) : ("auto" as const);
  return {
    riskTier,
    tierReasons: reasons,
    log: [`route_submission: ${riskTier}${reasons.length ? ` (${reasons.join(", ")})` : ""}, total ${usd(t.total)}, ` +
          `write-off ${usd(t.writeOff)} (${(t.writeOffPct * 100).toFixed(1)}%)`],
  };
}

export const afterRoute = (state: S) => (state.riskTier === "auto" ? "commit_invoice" : "human_gate");
