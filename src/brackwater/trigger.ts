// Start to finish, the way production starts: an email reaches the submissions mailbox, the mail door decides it counts,
// one run is started for it, and the graph runs until it needs a person (or finishes).  npm run bw:trigger [case-id]
// Saves what really happened to evidence/trigger/ingress-<case>.json, which the step page quotes.
// The demo's mailbox is the fixtures/inbox folder. The submission ID and received time are found here (lib/resolve.ts), never read from case.json.
import { execFileSync } from "node:child_process";
import { CASES, mailTrigger } from "../lib/mailTrigger.js";
import { buildGraph } from "./graph.js";
import { mcp } from "./lib/mcp.js";
import { inboxMessage, resolveSubmission } from "./lib/resolve.js";

export const trigger = (caseId: string) => mailTrigger({
  folder: "portfolio/brackwater-specialty",
  door: { mailbox: "submissions@brackwater-su.example", maxBytes: 10_000_000, allowTypes: ["text/plain", "text/html", "application/pdf"] },
  emlFile: (id) => `fixtures/inbox/${id}/message.eml`,
  resolve: (raw, caseId) => {
    const r = resolveSubmission(raw, inboxMessage(caseId).arrival);
    if (!r.ok) return { lines: [`who is this: no run (${r.reason}: ${r.detail})`], input: null };
    return {
      lines: [
        `who is this: sender domain ${r.senderDomain}; looked up brokers in the policy-admin system: ${r.brokerId} is ${r.brokerName}`,
        `received time from the email's Date header: ${r.receivedAt}`,
        `submission ID minted by the submission desk's numbering: arrival number ${r.arrival} in the mailbox, so ${r.submissionId}`,
      ],
      input: { submissionId: r.submissionId, receivedAt: r.receivedAt },
    };
  },
  buildGraph,
  close: () => mcp.close(),
}, caseId);

// One case per process, so each starts clean. With no argument, run them all in turn.
if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2]) await trigger(process.argv[2]);
  else for (const id of CASES) { console.log(`\n== ${id}`); execFileSync("npx", ["tsx", "src/brackwater/trigger.ts", id], { stdio: "inherit" }); }
}
