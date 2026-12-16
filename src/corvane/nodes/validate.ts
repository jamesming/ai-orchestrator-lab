// Step 7: the validator. Recomputes everything from the RAW readings, the ledger's custody scans and the SKU rules,
// then compares with what the drafter claimed. Whatever it finds, the recomputed numbers (state.analysis) are the ones we use.
import { getContract } from "../lib/data.js";
import { analyze, findEvents, validate } from "../lib/rules.js";
import type { S } from "../state.js";

export const MAX_REVISIONS = 3;

export function validateAnalysis(state: S) {
  const offset = state.calibration.offsetC;                      // from the calibration record, never from the draft or the email
  const events = findEvents(state.readings, state.custody, offset);
  const truth = analyze(events, {
    budgetHours: state.budgetHours, unitValue: state.unitValue, units: state.units,
    priorHours: state.priorHours, serviceFee: state.serviceFee, contract: getContract(),
  }, offset);
  const violations = validate(state.draft, truth, offset);
  return { analysis: truth, violations, log: [`validate_analysis: ${violations.length ? violations.join("; ") : "clean"}`] };
}

// The loop edge: violations and revisions left -> back to the drafter. Otherwise move on.
export const afterValidate = (state: S) => (state.violations.length && state.attempt <= MAX_REVISIONS ? "draft_analysis" : "liability_route");
