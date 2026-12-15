// Write the plan down, then decide who may let it run. Plain code decides; the model has no say.
import { covering, runbooksFor } from "../../lib/runbooks.js";
import { hashOf } from "../../lib/tokens.js";
import { ops, runtime } from "../../lib/runtime.js";
import type { S } from "../state.js";

export async function register(state: S) {
  // A run that carries security flags is locked first. Only the control plane can do this; the graph just asks.
  if (state.securityFlags.length) await runtime.quarantine(runtime.session.runId);
  // A plan that still fails the checks is never written down as something that could run.
  if (state.violations.length) return { log: [`register: plan not recorded (${state.violations.length} violation(s))${state.securityFlags.length ? "; run locked" : ""}`] };
  const actions = state.plan.map(({ tool, args }) => ({ tool, args }));
  const result = await ops("register", "record_plan", { actions });
  const planHash = result.ok ? (result.data as any).planHash : hashOf(actions);
  return { planHash, log: [`register: plan ${planHash.slice(0, 12)} recorded`] };
}

export function routeAuthority(state: S) {
  const reasons: string[] = [];
  if (state.securityFlags.length) reasons.push("INJECTION_SIGNALS_PRESENT");
  if (state.violations.some((v) => v.startsWith("PLAN_SCHEMA_REJECTED"))) reasons.push("PLAN_SCHEMA_REJECTED");
  else if (state.violations.length) reasons.push("VALIDATOR_EXHAUSTED");
  if (reasons.length) return { tier: "audit" as const, tierReasons: reasons, log: [`route_authority: audit, a person is told and nothing runs (${reasons.join(", ")})`] };

  const runbook = covering(runbooksFor(runtime.seed, runtime.session.tenantId, state.alert.serviceId, runtime.now()), state.plan);
  if (runbook) return { tier: "standing_runbook" as const, runbookId: runbook.policyId, tierReasons: ["RUNBOOK_DELEGATION"], log: [`route_authority: covered by ${runbook.policyId}, no person needed`] };
  return { tier: "approver" as const, tierReasons: ["ACTION_OUTSIDE_RUNBOOK"], log: ["route_authority: outside every standing runbook, an approver must say yes"] };
}

/** Three roads: nothing runs (audit), run now (standing runbook), or wait for a person. */
export const afterRoute = (state: S) => (state.tier === "audit" ? "escalate" : state.tier === "standing_runbook" ? "execute" : "human_gate");
