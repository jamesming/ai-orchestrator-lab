// Step 12 version: the same node, but the lookups now happen inside rating-mcp.
import { callTool } from "../lib/mcp.js";
import type { Loss } from "../lib/data.js";
import type { S } from "../state.js";

const money = (n: number) => "$" + n.toLocaleString("en-US");
const total = (list: { incurred: number }[]) => list.reduce((sum, l) => sum + l.incurred, 0);

export async function enrich(state: S) {
  const claims: Loss[] = await callTool("rating_get_prior_claims", { fein: state.spec.fein });
  const { lastVisit } = await callTool("rating_get_inspection_history", { fein: state.spec.fein });
  const broker = total(state.spec.brokerLossRun), ledger = total(claims);
  return {
    claims,
    lastVisit,
    log: [`enrich (mcp): broker loss run ${money(broker)}, ClaimLedger ${money(ledger)}${broker === ledger ? "" : " (THEY DISAGREE)"}, ` +
          `last inspection ${lastVisit ?? "never"}`],
  };
}
