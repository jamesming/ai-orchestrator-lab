// Start to finish, the way production starts: an email reaches the excursions mailbox, the mail door decides it counts,
// one run is started for it, and the graph runs until it needs a person (or finishes).  npm run cc:trigger [case-id]
// Saves what really happened to evidence/trigger/ingress-<case>.json, which the step page quotes.
// The demo's mailbox is the fixtures/inbox folder. The shipment ID is looked up here (lib/resolve.ts), never read from case.json.
import { execFileSync } from "node:child_process";
import { CASES, mailTrigger } from "../lib/mailTrigger.js";
import { buildGraph } from "./graph.js";
import { mcp } from "./lib/mcp.js";
import { resolveShipment } from "./lib/resolve.js";

// Corvane numbers its files: 001-case-01-clean-auto.eml, and so on.
const CORVANE: Record<string, string> = Object.fromEntries(CASES.map((id, i) => [id, `00${i + 1}-${id}.eml`]));

export const trigger = (caseId: string) => mailTrigger({
  folder: "portfolio/corvane-cold-chain",
  door: { mailbox: "qa-excursions@corvane-cc.example", maxBytes: 10_000_000, allowTypes: ["text/plain", "text/html", "application/pdf"] },
  emlFile: (id) => `fixtures/inbox/${CORVANE[id]}`,
  resolve: (raw) => {
    const r = resolveShipment(raw);
    if (!r.ok) return { lines: [`who is this: no run (${r.reason}: ${r.detail})`], input: null };
    return {
      lines: [
        `which shipment: the subject quotes ${r.shipmentId}; looked up the shipment ledger: ${r.shipmentId} is ${r.customerName}'s, logger ${r.ledgerLogger}`,
        r.claimedLogger ? `logger check: the subject quotes ${r.claimedLogger}, and ${r.loggerAgrees ? "the ledger agrees" : "the ledger says otherwise"}` : "logger check: the subject quotes no logger, so there is nothing to compare",
        `sender domain ${r.senderDomain} ${r.senderKnown ? "is" : "is NOT"} a carrier domain on contract or Corvane's own${r.senderKnown ? "" : " (the run still starts; the graph's screening step flags it)"}`,
      ],
      input: { shipmentId: r.shipmentId },
    };
  },
  buildGraph,
  close: () => mcp.close(),
}, caseId);

// One case per process, so each starts clean. With no argument, run them all in turn.
if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2]) await trigger(process.argv[2]);
  else for (const id of CASES) { console.log(`\n== ${id}`); execFileSync("npx", ["tsx", "src/corvane/trigger.ts", id], { stdio: "inherit" }); }
}
