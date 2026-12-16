// Step 6: Branch B. Does this invoice fit the matter's remaining budget? Plain code compares two numbers.
import { loadCase } from "../lib/data.js";
import { cents, usd, invoiceTotals } from "../lib/billing.js";
import type { S } from "../state.js";

export function budgetRoute(state: S) {
  const total = invoiceTotals(state.draft.lines, state.ocg).total;   // from the lines, not the drafter's "total"
  const left = cents(state.budgetRemaining);
  const over = total - left;
  return over > 0
    ? { budgetRoute: "over_budget" as const, overrun: over / 100, log: [`budget_route: over_budget by ${usd(over)} (${usd(total)} vs ${usd(left)} left)`] }
    : { budgetRoute: "within" as const, overrun: 0, log: [`budget_route: within (${usd(total)} of ${usd(left)} left)`] };
}

// The edge after budget_route: over budget -> draft a budget-increase request first.
export const afterBudget = (state: S) => (state.budgetRoute === "over_budget" ? "draft_budget_request" : "route_submission");

// The LLM drafts the request (basis, amount, deadline). Code checks the amount equals the overrun EXACTLY.
// If it doesn't, the code's number wins: the model writes words, never numbers that matter.
export function draftBudgetRequest(state: S) {
  const reply = loadCase(state.caseId).caseJson.mockLlm.draftBudgetRequest;
  const want = cents(state.overrun);
  const note = cents(reply.requestedIncrease) === want
    ? "amount matches the overrun"
    : `LLM said ${usd(cents(reply.requestedIncrease))}, overrun is ${usd(want)}: code uses ${usd(want)}`;
  return {
    budgetRequest: { amount: want / 100, basis: reply.basis, dueToClientBy: reply.dueToClientBy },
    log: [`draft_budget_request: +${usd(want)} by ${reply.dueToClientBy} (${note})`],
  };
}
