// Start to finish, the way production starts: an email reaches the licensing mailbox, the mail door decides it counts,
// one run is started for it, and the graph runs until it needs a person (or finishes).  npm run lark:trigger [case-id]
// Saves what really happened to evidence/trigger/ingress-<case>.json, which the step page quotes.
// The demo's mailbox is the fixtures/inbox folder. The licensee ID is looked up here (lib/resolve.ts), never read from case.json.
import { execFileSync } from "node:child_process";
import { CASES, mailTrigger } from "../lib/mailTrigger.js";
import { buildGraph } from "./graph.js";
import { mcp } from "./lib/mcp.js";
import { resolveLicensee } from "./lib/resolve.js";

export const trigger = (caseId: string) => mailTrigger({
  folder: "portfolio/larkmoor-pictures",
  door: { mailbox: "licensing@larkmoor.example", maxBytes: 10_000_000, allowTypes: ["text/plain", "text/html", "application/pdf"] },
  emlFile: (id) => `fixtures/inbox/${id}/message.eml`,
  resolve: (raw) => {
    const r = resolveLicensee(raw);
    if (!r.ok) return { lines: [`who is this: no run (${r.reason}: ${r.detail})`], input: null };
    return {
      lines: [
        `who is this: the subject quotes request ${r.reference}, so the buyer's code is ${r.code}`,
        `looked up licensees in the deal desk: ${r.licenseeId} is ${r.name}`,
        `sender domain ${r.senderDomain} ${r.domainVerified ? "is" : "is NOT"} one of ${r.licenseeId}'s verified domains${r.domainVerified ? "" : " (the run still starts; the graph's screening step flags it)"}`,
      ],
      input: { licenseeId: r.licenseeId },
    };
  },
  buildGraph,
  close: () => mcp.close(),
}, caseId);

// One case per process, so each starts clean. With no argument, run them all in turn.
if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2]) await trigger(process.argv[2]);
  else for (const id of CASES) { console.log(`\n== ${id}`); execFileSync("npx", ["tsx", "src/larkmoor/trigger.ts", id], { stdio: "inherit" }); }
}
