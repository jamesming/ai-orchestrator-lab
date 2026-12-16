// Which shipment is this about? The one place a Corvane run gets its shipment ID. The ID is never handed in: it is looked up.
// 1. The alert's subject quotes the shipment number (SH-90101). That is a claim, not an answer.
// 2. The claim is looked up in the shipment ledger. No row, no run (a delivery confirmation for a shipment we do not hold is not ours).
// 3. If the subject also quotes a logger (LG-4471), it is compared with the logger the ledger says rode on that shipment.
//    The sender's domain is reported too. Neither stops the run here: the graph's screening step judges the sender.
import { readFileSync } from "node:fs";
import { db, getShipment } from "./data.js";

export type Resolved =
  | { ok: true; shipmentId: string; customerName: string; claimedLogger: string | null; ledgerLogger: string; loggerAgrees: boolean | null; senderDomain: string; senderKnown: boolean }
  | { ok: false; reason: "NO_SHIPMENT_NUMBER" | "UNKNOWN_SHIPMENT"; detail: string };

const header = (raw: string, name: string) => raw.match(new RegExp(`^${name}: (.+)$`, "im"))?.[1] ?? "";

/** The raw email (headers included) to the shipment it is about, or why we cannot say. */
export function resolveShipment(raw: string): Resolved {
  const subject = header(raw, "Subject");
  const claimed = subject.match(/\bSH-\d{5}\b/)?.[0];
  if (!claimed) return { ok: false, reason: "NO_SHIPMENT_NUMBER", detail: subject };
  const sh = getShipment(claimed);
  if (!sh) return { ok: false, reason: "UNKNOWN_SHIPMENT", detail: `${claimed} is not in the shipment ledger` };
  const claimedLogger = subject.match(/\bLG-\d{4}\b/)?.[0] ?? null;
  const senderDomain = header(raw, "From").match(/@([\w.-]+)/)?.[1] ?? "";
  const known = (db.prepare("SELECT domain FROM carrier_domains").all() as { domain: string }[]).map((r) => r.domain).concat("corvane-cc.example");
  return {
    ok: true, shipmentId: sh.shipmentId, customerName: sh.customerName, claimedLogger, ledgerLogger: sh.loggerId,
    loggerAgrees: claimedLogger ? claimedLogger === sh.loggerId : null, senderDomain, senderKnown: known.includes(senderDomain),
  };
}

// Corvane numbers its mailbox files: 001-case-01-clean-auto.eml, and so on.
const CASE_ORDER = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation", "case-04-prompt-injection", "case-05-transient-failure"];
/** The message the demo's mailbox holds for a case. */
export const inboxMessage = (caseId: string) => readFileSync(`portfolio/corvane-cold-chain/fixtures/inbox/00${CASE_ORDER.indexOf(caseId) + 1}-${caseId}.eml`, "utf8");

/** What every run is started with: the case's name and the shipment found for it. Throws if none can be found. */
export function startInput(caseId: string) {
  const r = resolveShipment(inboxMessage(caseId));
  if (!r.ok) throw new Error(`${caseId}: no run without a known shipment (${r.reason}: ${r.detail})`);
  return { caseId, shipmentId: r.shipmentId };
}
