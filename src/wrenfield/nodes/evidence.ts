// Step 6: BRANCH B. Is the evidence enough, missing, or contradictory?
import type { S } from "../state.js";

// A crude, honest pattern. Reading "no known cardiac history" reliably is exactly where a real
// system needs a model plus an eval (SPEC section 9). It's code here so the route is repeatable.
const DENIES: Record<string, RegExp> = { I50: /no known cardiac history|no history of heart failure/i };

export function checkEvidence(state: S) {
  const reasons = [...state.findings.evidenceReasons];
  const conflicts: string[] = [];
  for (const s of state.findings.suggestions) {
    const pattern = DENIES[s.code.slice(0, 3)];
    const denial = pattern && state.evidence.find((c) => c.patientId === state.session.patientId && c.source === "ehr" && pattern.test(c.text));
    if (denial) {
      conflicts.push(`${s.code} vs ${denial.chunkId}`);
      reasons.push("EVIDENCE_CONFLICT");
    }
  }
  return {
    findings: { ...state.findings, evidenceReasons: reasons },
    log: [`check_evidence: ${conflicts.length ? `CONFLICT ${conflicts.join(", ")}` : "no conflicts"}; ${state.findings.abstentions.length} abstention(s)`],
  };
}

// The router: returns the NAME of the next node.
export const afterEvidence = (state: S) => (state.findings.abstentions.length ? "record_abstentions" : "draft_review");

export function recordAbstentions(state: S) {
  return { log: state.findings.abstentions.map((a) => `abstain: ${a.condition} is ${a.route} (${a.why}) -> ${a.suggestInstead}`) };
}
