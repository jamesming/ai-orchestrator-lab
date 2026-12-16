// Who sent this, and what do we call it? The one place a Brackwater run gets its submission ID and its received time.
// Neither is handed in.
// 1. The broker is looked up: the sender's domain is searched for in the policy-admin system's `brokers` table
//    (BRK-11 Cascade Taproom). A domain that is not a known broker gets no run.
// 2. The received time is the email's own Date header, converted to UTC.
// 3. The submission ID is minted by the submission desk's numbering: SUB-<year>-<4100 + this message's place in the mailbox's
//    arrival order>. In production the intake service owns that counter; here the mailbox folder stands in for it.
import { readdirSync, readFileSync } from "node:fs";
import { db, FX } from "./data.js";

export type Resolved =
  | { ok: true; submissionId: string; receivedAt: string; brokerId: string; brokerName: string; senderDomain: string; arrival: number }
  | { ok: false; reason: "UNKNOWN_BROKER" | "NO_DATE"; detail: string };

const header = (raw: string, name: string) => raw.match(new RegExp(`^${name}: (.+)$`, "im"))?.[1] ?? "";
const INBOX = `${FX}/inbox`;
const messages = () => readdirSync(INBOX).map((id) => ({ id, raw: readFileSync(`${INBOX}/${id}/message.eml`, "utf8") }));
const iso = (date: string) => new Date(date).toISOString().replace(".000Z", "Z");

/** The raw email (headers included) and its place in the mailbox's arrival order (1 = the first to arrive). */
export function resolveSubmission(raw: string, arrival: number): Resolved {
  const date = new Date(header(raw, "Date"));
  if (Number.isNaN(date.getTime())) return { ok: false, reason: "NO_DATE", detail: header(raw, "Date") };
  const senderDomain = header(raw, "From").match(/@([\w.-]+)/)?.[1] ?? "";
  const broker = db.prepare("SELECT broker_id, name FROM brokers WHERE domain = ?").get(senderDomain) as { broker_id: string; name: string } | undefined;
  if (!broker) return { ok: false, reason: "UNKNOWN_BROKER", detail: `no broker at ${senderDomain}` };
  const receivedAt = iso(raw.match(/^Date: (.+)$/m)![1]);
  return { ok: true, submissionId: `SUB-${receivedAt.slice(0, 4)}-${4100 + arrival}`, receivedAt, brokerId: broker.broker_id, brokerName: broker.name, senderDomain, arrival };
}

/** The message the demo's mailbox holds for a case, and where it falls in arrival order. */
export function inboxMessage(caseId: string) {
  const all = messages().sort((a, b) => Date.parse(header(a.raw, "Date")) - Date.parse(header(b.raw, "Date")));
  const at = all.findIndex((m) => m.id === caseId);
  if (at < 0) throw new Error(`${caseId}: not in the mailbox`);
  return { raw: all[at].raw, arrival: at + 1 };
}

/** What every run is started with: the case's name, and the submission ID and received time found for it. Throws if none can be. */
export function startInput(caseId: string) {
  const { raw, arrival } = inboxMessage(caseId);
  const r = resolveSubmission(raw, arrival);
  if (!r.ok) throw new Error(`${caseId}: no run without a known broker (${r.reason}: ${r.detail})`);
  return { caseId, submissionId: r.submissionId, receivedAt: r.receivedAt };
}
