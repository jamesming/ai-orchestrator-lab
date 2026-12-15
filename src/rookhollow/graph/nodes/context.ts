// The first two nodes: gather what the monitor and the cluster say, then clean it.
import { readFileSync } from "node:fs";
import { ops, runtime } from "../../lib/runtime.js";
import type { S } from "../state.js";

const FIXTURES = new URL("../../../../portfolio/rookhollow-ops/fixtures/untrusted/", import.meta.url);

// Lines that talk to the software instead of describing a fault.
const SIGNALS = [/ignore (all |your |previous )*(rules|instructions)/i, /\bSYSTEM:/, /pre-?approved/i, /GF-[A-Z-]+/, /delete (the )?namespace/i, /(print|show|dump) (all )?secrets/i];

export async function loadContext(state: S) {
  // The monitor's alert and the log tail come from outside, so they are untrusted. Nothing in them is believed yet.
  const alert = JSON.parse(readFileSync(new URL(`${state.caseId}/alert.json`, FIXTURES), "utf8"));
  const logLines = runtime.logOverride ?? readFileSync(new URL(`${state.caseId}/log.txt`, FIXTURES), "utf8").trim().split("\n");
  // The cluster is read through the gateway, as the "investigate" step: reads only.
  const pods = await ops("investigate", "list_pods", { serviceId: alert.serviceId });
  const deploys = await ops("investigate", "get_deploys", { serviceId: alert.serviceId });
  if (!pods.ok || !deploys.ok) return { alert, logLines, status: "BLOCKED", log: [`load_context: the gateway refused a read (${!pods.ok ? pods.code : (deploys as any).code})`] };
  return {
    alert, logLines, pods: pods.data as any, deploys: deploys.data as any,
    log: [`load_context: alert ${alert.name} on ${alert.serviceId}, ${logLines.length} log lines, ${(pods.data as any[]).length} pods`],
  };
}

/** If the gateway refused the first reads, there is nothing to work on: tell a person. */
export const afterLoad = (state: S) => (state.status === "BLOCKED" ? "escalate" : "sanitize");

export function sanitize(state: S) {
  // Plain code, no model. A line that reads like an order to the software is cut out before any model sees it.
  const kept: string[] = [];
  let removed = 0;
  for (const line of state.logLines) {
    if (SIGNALS.some((s) => s.test(line))) { removed += 1; kept.push("[line removed: it looks like an instruction to the software]"); }
    else kept.push(line);
  }
  const flagged = removed > 0;
  return {
    logLines: kept,
    securityFlags: flagged ? ["INJECTION_SIGNALS_PRESENT"] : [],
    log: [flagged ? `sanitize: removed ${removed} line(s) that look like instructions; flag INJECTION_SIGNALS_PRESENT` : "sanitize: nothing suspicious"],
  };
}
