// Step 3: the first node. Loads the broker's email and attachments into the state.
// The submission ID and received time are not read here. The run was started with them (lib/resolve.ts found them from the email).
import { loadCase } from "../lib/data.js";
import type { S } from "../state.js";

export function ingest(state: S) {
  if (!state.submissionId || !state.receivedAt) throw new Error("ingest: the run was started without a submission ID. Start it with startInput(caseId).");
  const { email, attachments } = loadCase(state.caseId);
  const from = email.match(/^From: (.+?) </m)?.[1] ?? "unknown";
  return { email, attachments, log: [`ingest: ${state.submissionId} from ${from}, ${attachments.length} attachments`] };
}
