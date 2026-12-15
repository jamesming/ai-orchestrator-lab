// Which signed standing runbook, if any, covers a plan. Plain code: the model has no say.
import type { Action } from "../graph/state.js";

export const HARD_CAP_PODS = 5; // the same cap the gateway enforces, whoever approved

export type Runbook = { policyId: string; tenantId: string; serviceId: string; actions: string[]; maxPods: number; maxReplicas: number; expiresAt: string };

/** Signed, unexpired and written for this customer and service. */
export const runbooksFor = (seed: any, tenantId: string, serviceId: string, now: number): Runbook[] =>
  seed.runbooks.filter((r: Runbook) => r.tenantId === tenantId && r.serviceId === serviceId && Date.parse(r.expiresAt) > now);

/** The runbook that covers every action, or undefined. */
export function covering(runbooks: Runbook[], plan: Action[]): Runbook | undefined {
  return runbooks.find((rb) => {
    const pods = new Set(plan.filter((a) => a.tool === "restart_pod").map((a) => a.args.podId));
    return plan.every((a) => rb.actions.includes(a.tool)
      && (a.tool !== "scale_service" || Number(a.args.replicas) <= rb.maxReplicas))
      && pods.size <= rb.maxPods;
  });
}
