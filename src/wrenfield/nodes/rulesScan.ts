// Step 4: run the rules over the structured chart. This runs on EVERY review, model or no model.
import { derive } from "../lib/rules.js";
import type { S } from "../state.js";

export function rulesScan(state: S) {
  const findings = derive(state.patient);
  const codes = findings.suggestions.map((s) => s.code).join(", ") || "none";
  const gaps = findings.careGaps.map((g) => `${g.name} (${g.daysSince === null ? "never" : `${g.daysSince} days`})`).join(", ") || "none";
  return {
    findings,
    log: [`rules_scan: suggest ${codes}; overdue ${gaps}; ${findings.abstentions.length} abstention(s)`],
  };
}
