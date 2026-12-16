// Step 8: the checker. Plain code that re-checks everything the model proposed.
// A port of validate() in scripts/generate_fixtures.py. It proves evidence EXISTS and is the right
// kind. It can't prove the model READ it correctly. That is what the clinician is for.
import type { Chunk, Patient } from "./data.js";
import { derive } from "./rules.js";
import type { Draft, Violation } from "../state.js";

export function validate(patient: Patient, draft: Draft, retrieved: Chunk[]): Violation[] {
  const v: Violation[] = [];
  const truth = derive(patient);
  const labIds = new Set(patient.labs.map((l) => l.id));
  const byId = new Map(retrieved.map((c) => [c.chunkId, c]));

  for (const s of draft.suggestions) {
    const code = s.code;
    for (const e of s.evidence) {
      if (labIds.has(e)) continue;                      // this patient's own lab
      const chunk = byId.get(e);
      if (!chunk) v.push({ code: "CITATION_NOT_RETRIEVED", suggestion: code, evidence: e });
      else if (chunk.docType === "guideline") v.push({ code: "CITATION_NOT_PATIENT_EVIDENCE", suggestion: code, evidence: e });
    }
    if (code.startsWith("N18")) {
      const want = truth.suggestions.find((t) => t.code.startsWith("N18"));
      if (!want) v.push({ code: "INSUFFICIENT_EVIDENCE", suggestion: code });
      else if (code !== want.code) v.push({ code: "STAGE_MISMATCH", suggestion: code, expected: want.code });
    } else if (code.startsWith("J44")) {
      v.push({ code: "INSUFFICIENT_EVIDENCE", suggestion: code });
    } else if (![...truth.suggestions, ...patient.problems].some((t) => t.code === code)) {
      v.push({ code: "INSUFFICIENT_EVIDENCE", suggestion: code });
    }
  }
  const drafted = new Set(draft.suggestions.map((s) => s.code));
  for (const t of truth.suggestions) {
    if ((t.code === "E11.22" || t.code === "I12.9") && !drafted.has(t.code)) {
      v.push({ code: "COMBINATION_CODE_REQUIRED", expected: t.code, replaces: t.replaces });
    }
  }
  return v;
}
