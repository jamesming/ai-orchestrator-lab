// Step 10: the human gate. interrupt() pauses the graph, saves it, and waits for a person.
import { interrupt, type LangGraphRunnableConfig } from "@langchain/langgraph";
import { recallRejections, rememberRejection } from "../lib/memory.js";
import { seed } from "../lib/data.js";
import { DraftSchema } from "../lib/schema.js";
import { callTool } from "../lib/mcp.js";
import { reviewHash } from "../lib/token.js";
import type { S } from "../state.js";

// Who must say yes. Dual review needs two DIFFERENT people.
export function requiredApprovers(state: S): string[] {
  const practice = seed.tenants[state.session.tenantId];
  return state.riskTier === "clinician_and_coding"
    ? [state.session.clinicianId, practice.codingReviewer.id]
    : [state.session.clinicianId];
}

// Turn an evidence ID into the line a clinician would click through to.
function show(state: S, id: string) {
  const lab = state.patient.labs.find((l) => l.id === id);
  if (lab) return `${lab.date} ${lab.name}: ${lab.value} ${lab.unit}`;
  const chunk = state.evidence.find((c) => c.chunkId === id);
  return chunk ? `${chunk.date} ${chunk.source}: "${chunk.text}"` : `${id} (NOT FOUND in this run)`;
}

export function buildPacket(state: S) {
  return {
    reviewId: state.reviewId,
    packetHash: reviewHash(state.draft),
    tier: state.riskTier,
    reasons: state.tierReasons,
    securityFlags: state.securityFlags,
    suggestions: state.draft.suggestions.map((s) => ({ code: s.code, label: s.label, evidence: s.evidence.map((e) => show(state, e)) })),
    orders: state.draft.orders.map((o) => o.name),
    notSuggested: state.findings.abstentions.map((a) => `${a.condition}: ${a.why}`),
    violations: state.violations.map((v) => `${v.code} ${v.suggestion ?? v.expected}`),
    limitsHit: state.limits,
    approversRequired: requiredApprovers(state),
    approvedBy: (state.approvals ?? []).map((a) => a.by),
    allowed: ["approve", "edit", "reject"],
  };
}

const WAITING: Record<string, string> = { clinician: "AWAITING_CLINICIAN", clinician_and_coding: "AWAITING_DUAL_REVIEW", audit: "AWAITING_AUDIT" };

// Everything that should happen ONCE before waiting goes here, not inside the gate node.
export async function preparePacket(state: S) {
  const quarantined = state.securityFlags.length > 0;
  if (quarantined) {
    await callTool(state.session, "post_alert", {
      channel: "#privacy-security",
      text: `Security flags on review ${state.reviewId}: ${state.securityFlags.join(", ")}`,
      idempotencyKey: `${state.session.tenantId}:${state.reviewId}:alert`,
    });
  }
  return {
    status: quarantined ? "QUARANTINED" : WAITING[state.riskTier],
    log: [`prepare_packet: waiting for ${requiredApprovers(state).join(" + ")}`,
          ...(quarantined ? ["post_alert: #privacy-security"] : [])],
  };
}

export async function humanGate(state: S, config: LangGraphRunnableConfig) {
  // On resume this node runs again from the top, so keep everything before interrupt() free of side effects.
  const previously = await recallRejections(config.store, state); // step 21: a read, so safe to repeat
  const packet = { ...buildPacket(state), ...(previously.length ? { previouslyRejected: previously } : {}) };
  const answer = interrupt(packet) as NonNullable<S["decision"]>;
  const approvals = state.approvals ?? [];
  if (answer.decision !== "approve") return { decision: answer, log: [`human_gate: ${answer.decision} by ${answer.by}`] };

  const required = requiredApprovers(state);
  if (!required.includes(answer.by) || approvals.some((a) => a.by === answer.by)) {
    return { decision: answer, log: [`human_gate: approval by ${answer.by} ignored (not required, or already given)`] };
  }
  return {
    decision: answer,
    approvals: [...approvals, { by: answer.by, exp: answer.exp, token: answer.token }],
    log: [`human_gate: approve by ${answer.by}`],
  };
}

export function afterGate(state: S) {
  const { decision } = state.decision!;
  if (decision === "reject") return "reject_review";
  if (decision === "edit") return "apply_edit";
  const given = (state.approvals ?? []).map((a) => a.by);
  return requiredApprovers(state).every((who) => given.includes(who)) ? "commit_review" : "human_gate";
}

// A person's edit is checked like the model's output, and cancels earlier approvals.
export function applyEdit(state: S) {
  const draft = DraftSchema.parse(state.decision!.edit);
  return {
    draft,
    lastWriter: "human" as const,
    approvals: [],
    log: [`apply_edit: ${draft.suggestions.map((s) => s.code).join(", ") || "no codes"}`],
  };
}

export async function rejectReview(state: S, config: LangGraphRunnableConfig) {
  await rememberRejection(config.store, state);
  return { status: "REJECTED", log: ["reject_review: nothing written"] };
}
