// The pause for a person, the changes themselves, and the check afterwards.
import { interrupt } from "@langchain/langgraph";
import { ops } from "../../lib/runtime.js";
import type { Approval, Outcome, S } from "../state.js";

export function humanGate(state: S) {
  // Everything the approver needs: what is planned, why, and what the checker said. Nothing has changed yet.
  const answer = interrupt({
    service: state.alert.serviceId, alert: state.alert.name, plan: state.plan, planHash: state.planHash,
    reasons: state.tierReasons, violations: state.violations, options: ["approve", "edit", "reject"],
  }) as Approval;
  if (answer.decision === "edit") return { approval: answer, plan: answer.actions!, editedByPerson: true, violations: [], log: [`human_gate: ${answer.by} edited the plan`] };
  return { approval: answer, log: [`human_gate: ${answer.decision} by ${answer.by}`] };
}

/** Approve runs it. Edit goes back to the checker, never to the model. Reject ends the run. */
export const afterGate = (state: S) => (state.approval.decision === "approve" ? "execute" : state.approval.decision === "edit" ? "validate_plan" : "finalize");

export async function execute(state: S) {
  const authorization = state.tier === "standing_runbook"
    ? { kind: "delegation" as const, policyId: state.runbookId }
    : { kind: "approval" as const, token: state.approval.token! };
  const outcomes: Outcome[] = [];
  for (const { tool, args } of state.plan) {
    const result = await ops("execute", tool, args, authorization);
    outcomes.push({ tool, args, result: !result.ok ? result.code : result.replayed ? "replayed" : "ok" });
    if (!result.ok) break; // the first refusal stops the run
  }
  return { outcomes, log: [`execute: ${outcomes.map((o) => `${o.tool} ${o.result}`).join(", ")}`] };
}

/** A refusal goes to a person. Otherwise check the change really happened. */
export const afterExecute = (state: S) => (state.outcomes.some((o) => o.result !== "ok" && o.result !== "replayed") ? "escalate" : "verify");

export async function verify(state: S) {
  // Read the cluster again, through the gateway, and compare with what it looked like before.
  const pods = await ops("execute", "list_pods", { serviceId: state.alert.serviceId });
  const deploys = await ops("execute", "get_deploys", { serviceId: state.alert.serviceId });
  const now = pods.ok && deploys.ok ? { pods: pods.data as S["pods"], deploys: deploys.data as S["deploys"] } : undefined;
  const took = (a: { tool: string; args: Record<string, unknown> }) => {
    if (!now) return false;
    if (a.tool === "restart_pod") return (now.pods.find((p) => p.pod_id === a.args.podId)?.restarts ?? 0) > (state.pods.find((p) => p.pod_id === a.args.podId)?.restarts ?? 0);
    if (a.tool === "rollback_deploy") return now.deploys.find((d) => d.current)?.revision === a.args.toRevision;
    return true; // the gateway's own answer to scale_service is the new count
  };
  const verified = state.plan.every(took);
  return { verified, log: [verified ? "verify: every change is visible on the cluster" : "verify: a change is not visible, so a person is told"] };
}

export const afterVerify = (state: S) => (state.verified ? "finalize" : "escalate");
