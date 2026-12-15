// The last two nodes: tell a person when something needs one, then close the record.
import { verifyAudit } from "../../lib/gateway.js";
import { ops, runtime } from "../../lib/runtime.js";
import type { S } from "../state.js";

export async function escalate(state: S) {
  const refused = state.outcomes?.find((o) => o.result !== "ok" && o.result !== "replayed");
  const status = state.securityFlags?.length ? "QUARANTINED" : refused || state.status === "BLOCKED" ? "BLOCKED" : "ESCALATED";
  const why = state.securityFlags?.length ? `possible prompt injection (${state.securityFlags.join(", ")})` : state.status === "BLOCKED" && !refused ? "the gateway refused the first reads, so the alert may not belong to this customer" : refused ? `the gateway refused ${refused.tool}: ${refused.result}` : "the change did not show on the cluster";
  // Notes are W1: allowed even on a locked run, and they change nothing about the infrastructure.
  await ops("register", "open_incident", { serviceId: state.alert.serviceId, title: `Needs a person: ${why}` });
  return { status, log: [`escalate: ${status}, ${why}`] };
}

export async function finalize(state: S) {
  const status = state.status ?? (state.approval?.decision === "reject" ? "REJECTED" : "RESOLVED");
  await ops("register", "post_note", { serviceId: state.alert.serviceId, text: `Run ${runtime.session.runId} ended ${status}.` });
  const broken = await verifyAudit(runtime.gateway.pool, runtime.session.tenantId);
  return { status, log: [`finalize: ${status}; audit chain ${broken === null ? "intact" : `BROKEN at row ${broken}`}`] };
}
