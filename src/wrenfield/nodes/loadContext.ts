// Step 3: the first node. Opens one patient's chart for one signed-in clinician.
// The practice, clinician, patient and review ID are not read from the case file. The run was started with them (lib/resolve.ts).
// Code loads problems, meds and labs, so no model can forget to look at them.
import { findPatient, loadCase, readCaseFile } from "../lib/data.js";
import type { S } from "../state.js";

export function loadContext(state: S) {
  if (!state.session || !state.reviewId) throw new Error("load_context: the run was started without a signed-in clinician and chart. Start it with startInput(caseId).");
  const { input } = loadCase(state.caseId);
  const { session } = state;
  const patient = findPatient(session);
  const inbound = input.inboundDocument ? { name: input.inboundDocument, text: readCaseFile(state.caseId, input.inboundDocument) } : null;
  return {
    patient,
    inbound,
    log: [`load_context: ${patient.patientId} @ ${session.tenantId}: ${patient.problems.length} problem(s), ${patient.labs.length} lab(s)` +
          (inbound ? `, 1 new outside document` : "")],
  };
}
