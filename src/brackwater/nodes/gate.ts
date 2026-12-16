// Step 9: the decision packet, the human gate, and what happens after each decision.
import { interrupt } from "@langchain/langgraph";
import { modOf, rate } from "../lib/rules.js";
import type { S } from "../state.js";

export function buildPacket(state: S) {
  return {
    submissionId: state.submissionId,
    insured: state.spec.insured,
    reasons: state.tierReasons,
    securityFlags: state.securityFlags,
    premium: state.draft.totals.premium,
    totalDue: state.draft.totals.totalDue,
    scheduleMod: modOf(state.draft),
    losses: { broker: state.spec.brokerLossRun, claimLedger: state.claims },
    violations: state.violations,
    allowed: ["approve", "reject", "edit"],
  };
}

export function humanGate(state: S) {
  // On resume this node runs again from the top, so keep everything before interrupt() free of side effects.
  const answer = interrupt(buildPacket(state)) as { decision: "approve" | "reject" | "edit"; patch?: S["patch"]; token?: string };
  return { decision: answer.decision, patch: answer.patch, token: answer.token, log: [`human_gate: ${answer.decision}`] };
}

// Approving numbers the validator refused is not possible: show the packet (with the violations) again.
export const afterGate = (state: S) =>
  state.decision === "approve" ? (state.violations.length ? "build_decision_packet" : "commit_policy") : state.decision === "edit" ? "apply_human_edit" : "decline";

// An edit never goes back to the drafter. Code re-rates it, and the validator checks it like any other draft.
export function applyHumanEdit(state: S) {
  const patch = state.patch!;
  const credits = patch.scheduleCredits ?? state.draft.scheduleCredits;
  const items: Record<string, number> = { SPRINKLER: -0.1, CENTRAL_ALARM: -0.05, LOSS_FREE_5YR: -0.15, OLD_WIRING: 0.1 };
  const mod = patch.scheduleMod ?? Math.round(credits.reduce((s, i) => s + (items[i] ?? 0), 0) * 100) / 100;
  const draft = { scheduleCredits: patch.scheduleMod === undefined ? credits : [], ...rate(state.spec, mod) };
  return { draft, lastWriter: "human" as const, log: [`apply_human_edit: mod ${mod}, premium $${draft.totals.premium.toLocaleString("en-US")}`] };
}
