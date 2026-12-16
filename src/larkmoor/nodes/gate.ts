// Step 9: the human gate. interrupt() pauses the graph, saves it, and waits for a person.
import { interrupt } from "@langchain/langgraph";
import { seed } from "../lib/data.js";
import type { S } from "../state.js";

const DUAL = ["EXCLUSIVITY_REQUESTED", "AVAILS_CONFLICT", "AVAILS_RECORD_STALE"];

export function buildPacket(state: S) {
  const offered = state.draft.lines.filter((l: any) => l.status === "OFFERED");
  const roles = seed.delegationPolicy.approverRoles;
  return {
    dealId: `DL-${state.caseId}`,
    approver: state.tierReasons.some((r) => DUAL.includes(r)) ? roles.dualControl : roles.standard,
    reasons: state.tierReasons,
    securityFlags: state.securityFlags,
    offered: offered.map((l: any) => `${l.title}: $${l.fee.toLocaleString()}`),
    notOffered: state.rights.filter((r) => r.route !== "clear").map((r) => `${r.title}: ${r.reason}`),
    licenseFee: state.draft.licenseFeeTotal,
    counterAt10Pct: Math.round(state.draft.rateCardTotal * 90) / 100,
    allowed: ["approve", "counter_offer", "reject"],
  };
}

export function humanGate(state: S) {
  // On resume this node runs again from the top, so keep everything before interrupt() free of side effects.
  const answer = interrupt(buildPacket(state)) as { decision: string };
  return { decision: answer.decision, log: [`human_gate: ${answer.decision}`] };
}

export const afterGate = (state: S) =>
  state.decision === "approve" ? "commit_deal" : state.decision === "counter_offer" ? "send_counter" : "decline";

export function sendCounter(state: S) {
  const p = buildPacket(state);
  return { status: "COUNTER_SENT", log: [`send_counter: offered ${p.offered.length} titles at 10% off = $${p.counterAt10Pct.toLocaleString()}; waiting again`] };
}

export function decline() {
  return { status: "DEAL_DECLINED", log: ["decline: buyer told no, avails hold released"] };
}
