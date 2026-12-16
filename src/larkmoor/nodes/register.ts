// Step 13: store the validated schedule in the rights system BEFORE deciding who approves.
// From here on, the server trusts this record, not whatever a later caller passes in.
import { callTool } from "../lib/mcp.js";
import type { S } from "../state.js";

export const dealIdOf = (state: S) => `DL-${state.caseId}`;

export async function registerDeal(state: S) {
  const offered = state.draft.lines.filter((l: any) => l.status === "OFFERED");
  await callTool("register_deal_state", {
    dealId: dealIdOf(state),
    licenseeId: state.licenseeId,
    territory: state.request.territory,
    exclusive: state.request.exclusive,
    riskTier: state.riskTier,
    quarantined: state.securityFlags.length > 0,
    licenseFeeTotal: state.draft.licenseFeeTotal,
    lines: offered.map((l: any) => ({ titleId: l.titleId, windowStart: l.windowStart, windowEnd: l.windowEnd, fee: l.fee })),
    idempotencyKey: `${dealIdOf(state)}:register`,
  });
  return { log: [`register_deal: ${offered.length} lines stored${state.securityFlags.length ? ", QUARANTINED" : ""}`] };
}
