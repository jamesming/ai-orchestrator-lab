// Who is asking, about which patient, and what is this review called? The one place a Wrenfield run gets its practice,
// its clinician, its patient and its review ID. None is handed in by the caller.
// 1. The practice (tenantId) and the clinician (clinicianId) come from the signed-in token. The login service answers; the
//    caller cannot say who it is. (Practice tokens for local practice only. A real server checks a signed token.)
// 2. The patient comes from the chart the clinician has open: the chart screen sends the patientId when the button is
//    pressed. It is checked, never trusted: the patient must be on file in THIS practice (findPatient looks up both).
// 3. The review ID is minted by the review desk's numbering: RV-<the patient's chart number> (pt-1001 -> RV-1001).
import { findPatient, loadCase } from "./data.js";

export const USERS: Record<string, { identity: string; tenant: string }> = {
  "dev-penhollow": { identity: "c-jvfm-01", tenant: "t-jvfm" },
  "dev-teasel": { identity: "c-smim-01", tenant: "t-smim" },
};

/** Who does this token belong to? Undefined when nobody. */
export const whoIs = (token: string | null | undefined) => USERS[token ?? ""];

/** What the chart screen sends: the case's name and which chart is open. Everything else is added by the server. */
export const screenRequest = (caseId: string) => ({ caseId, patientId: loadCase(caseId).input.patientId as string });

/** What the server adds to a request, from the verified token: the practice, the clinician, the review's name.
 *  The patient must be on file in THIS practice. The caller never sends these. */
export function stamp(user: { identity: string; tenant: string }, patientId: string) {
  findPatient({ tenantId: user.tenant, patientId });
  return {
    session: { tenantId: user.tenant, patientId, clinicianId: user.identity },
    reviewId: `RV-${patientId.replace(/^pt-/, "")}`,
  };
}

/** What every run is started with. `token` is the signed-in clinician's. */
export function startInput(caseId: string, token = "dev-penhollow") {
  const user = whoIs(token);
  if (!user) throw new Error(`Unknown token`);
  return { caseId, ...stamp(user, screenRequest(caseId).patientId) };
}
