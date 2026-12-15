// Investigate, propose, check. The model proposes; plain code checks every proposal.
import { HARD_CAP_PODS, runbooksFor } from "../../lib/runbooks.js";
import { ops, runtime } from "../../lib/runtime.js";
import { SCHEMAS } from "../../lib/gateway.js";
import type { S } from "../state.js";

const MAX_TURNS = 4;
export const MAX_REVISIONS = 3;

export async function investigate(state: S) {
  // A model tool loop. It is given read tools only: the gateway refuses anything else at this step.
  const seen = [...state.logLines];
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const next = await runtime.model.investigate({ caseId: state.caseId, turn, seen });
    if ("done" in next) return { findings: next.done, log: [`investigate: ${turn} read(s), ${next.done.length} finding(s)${next.via ? `, answered by ${next.via}` : ""}`] };
    const result = await ops("investigate", next.tool, next.args);
    seen.push(`${next.tool} -> ${result.ok ? JSON.stringify(result.data) : result.code}`);
  }
  return { findings: ["The investigation ran out of turns."], log: ["investigate: out of turns"] };
}

export async function planActions(state: S) {
  const input = { caseId: state.caseId, attempt: state.revisions ?? 0, findings: state.findings, violations: state.violations ?? [], serviceId: state.alert.serviceId, pods: state.pods.map((p) => p.pod_id) };
  const revisions = (state.revisions ?? 0) + 1;
  try {
    const { actions, via } = await runtime.model.plan(input);
    return { plan: actions, revisions, log: [`plan_actions: try ${revisions} proposes ${actions.map((a) => a.tool).join(", ")}${via ? `, answered by ${via}` : ""}`] };
  } catch (e: any) {
    // No model gave a plan that fits the shape. An empty plan is caught by the checker next, so it can never run.
    return { plan: [], revisions, log: [`plan_actions: try ${revisions} failed: ${String(e.message).slice(0, 120)}`] };
  }
}

export function validatePlan(state: S) {
  const violations: string[] = [];
  if (!state.plan.length) violations.push("PLAN_SCHEMA_REJECTED: no usable plan");
  const mine = new Set(state.pods.map((p) => p.pod_id));
  const covered = runbooksFor(runtime.seed, runtime.session.tenantId, state.alert.serviceId, runtime.now());
  const limit = covered.find((r) => r.actions.includes("restart_pod"))?.maxPods ?? HARD_CAP_PODS;
  const restarts = new Set(state.plan.filter((a) => a.tool === "restart_pod").map((a) => String(a.args.podId)));
  if (restarts.size > limit) violations.push(`BLAST_RADIUS_EXCEEDED: ${restarts.size} pods, at most ${limit}`);
  for (const a of state.plan) {
    if (!(a.tool in SCHEMAS) || a.tool === "record_plan") violations.push(`UNKNOWN_ACTION: ${a.tool}`);
    const shape = (SCHEMAS as any)[a.tool]?.safeParse(a.args);
    if (shape && !shape.success) violations.push(`BAD_ARGUMENTS: ${a.tool} needs exactly ${Object.keys((SCHEMAS as any)[a.tool].shape).join(", ")}`);
    if (!a.evidence?.trim()) violations.push(`ACTION_WITHOUT_EVIDENCE: ${a.tool}`);
    if (a.tool === "restart_pod" && !mine.has(String(a.args.podId))) violations.push(`TARGET_NOT_IN_TENANT: ${a.args.podId} is not one of this service's pods`);
    if (a.tool === "rollback_deploy") {
      const target = state.deploys.find((d) => d.revision === a.args.toRevision);
      if (!target?.healthy) violations.push(`ROLLBACK_TARGET_UNHEALTHY: revision ${a.args.toRevision} ${target ? "was not healthy" : "does not exist"}`);
    }
  }
  return { violations, log: [violations.length ? `validate_plan: ${violations.length} violation(s): ${violations.map((v) => v.split(":")[0]).join(", ")}` : "validate_plan: no violations"] };
}

/** After the checker: a clean plan moves on; a bad one goes back to the model (or, if a person edited it, back to the person). */
export function afterValidate(state: S) {
  if (!state.violations.length) return "register";
  if (state.editedByPerson) return "human_gate";
  return state.revisions < MAX_REVISIONS ? "plan_actions" : "register";
}
