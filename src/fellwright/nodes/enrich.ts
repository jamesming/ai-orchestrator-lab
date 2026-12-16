// Step 12 version: the same node, but the OCG lookup now happens inside billing-mcp.
import { db } from "../lib/data.js";
import { callTool } from "../lib/mcp.js";
import type { Ocg, S } from "../state.js";

export async function enrich(state: S) {
  const ocg: Ocg = await callTool("get_verified_ocg", { clientId: state.clientId });
  const budget = db.prepare("SELECT budget_remaining FROM matter_budgets WHERE matter_id = ?").get(state.matterId) as { budget_remaining: number };
  const caps = ocg.rateCaps ? Object.entries(ocg.rateCaps).map(([cls, cap]) => `${cls} $${cap}`).join(" / ") : "no rate caps";
  return {
    ocg,
    budgetRemaining: budget.budget_remaining,
    log: [`enrich (mcp): ${ocg.ocgId} (verified; ${caps}; internal conferences ${ocg.internalConferencesBillable ? "billable" : "NOT billable"}), ` +
          `budget left $${budget.budget_remaining.toLocaleString()}`],
  };
}
