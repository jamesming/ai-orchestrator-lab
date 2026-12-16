// The pre-bill ID is not read from the case file. The run was started with it (lib/resolve.ts took it from the billing system's row).
// Step 3: the first node. Loads the pre-bill (from the billing DB) and the matter's email thread into the state.
import { getPrebill, loadCase } from "../lib/data.js";
import type { S } from "../state.js";

export function ingest(state: S) {
  if (!state.prebillId) throw new Error("ingest: the run was started without a pre-bill ID. Start it with startInput(caseId).");
  const { email, attachments } = loadCase(state.caseId);
  const prebillId = state.prebillId;
  const pb = getPrebill(prebillId);
  return {
    matterId: pb.matterId,
    clientId: pb.clientId,
    billingPartner: pb.billingPartner,
    entries: pb.entries,
    expenses: pb.expenses,
    email,
    attachments,
    log: [`ingest: ${prebillId} (${pb.matterId}, ${pb.clientId}), ${pb.entries.length} time entries, ` +
          `${pb.expenses.length} expense(s), ${attachments.length} attachment(s)`],
  };
}
