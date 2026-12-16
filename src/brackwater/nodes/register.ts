// Step 13: store the validated rating in the policy-admin system BEFORE deciding who approves.
// From here on, the server trusts this record, not whatever a later caller passes in.
import { hashOf } from "../lib/approval.js";
import { callTool } from "../lib/mcp.js";
import { modOf } from "../lib/rules.js";
import type { S } from "../state.js";

export async function registerSubmissionState(state: S) {
  const record = {
    submissionId: state.submissionId,
    threadId: state.caseId,
    receivedAt: state.receivedAt,
    brokerEmail: state.email.match(/^From: .*<(.+?)>/m)?.[1] ?? "",
    spec: state.spec,
    premium: state.draft.totals.premium,
    totalDue: state.draft.totals.totalDue,
    scheduleMod: modOf(state.draft),
    violations: state.violations.length,
    securityFlags: state.securityFlags,
    quarantine: state.securityFlags.length > 0,
  };
  // The key comes from what is being stored: a replay is ignored, a human's new numbers are not.
  await callTool("rating_register_submission_state", {
    ...record, idempotencyKey: `${state.submissionId}:register_submission_state:${hashOf(record).slice(0, 12)}`,
  });
  return { log: [`register_submission_state: stored${record.quarantine ? ", QUARANTINED" : ""}`] };
}
