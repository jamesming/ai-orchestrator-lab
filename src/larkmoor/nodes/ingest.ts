// Step 3: the first node. Loads the buyer's email and attachments into the state.
import { loadCase, seed } from "../lib/data.js";
import type { S } from "../state.js";

// The licensee ID is not read here. The run was started with it (lib/resolve.ts looked it up from the email), and this node
// only checks it is a licensee we know.
export function ingest(state: S) {
  if (!state.licenseeId) throw new Error("ingest: the run was started without a licensee ID. Start it with startInput(caseId).");
  const { email, attachments } = loadCase(state.caseId);
  return {
    email,
    attachments,
    log: [`ingest: ${seed.licensees[state.licenseeId].name}, ${attachments.length} attachment(s)`],
  };
}
