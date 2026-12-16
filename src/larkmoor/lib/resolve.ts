// Who is this? The one place a Larkmoor run gets its licensee ID. The ID is never handed in: it is looked up.
// 1. The buyer's subject line quotes their own request number, e.g. "NHP-2611". Its three letters are the buyer's code.
// 2. That code is looked up in the deal desk's licensee table (LIC-NHP). No row, no run.
// 3. The sender's domain is compared with that licensee's verified domains and the answer is reported, not enforced here:
//    a lookalike domain is the graph's own screening step's job to flag (SENDER_DOMAIN_MISMATCH), so the run still starts.
import { readFileSync } from "node:fs";
import { db } from "./data.js";

export type Resolved =
  | { ok: true; licenseeId: string; name: string; reference: string; code: string; senderDomain: string; domainVerified: boolean }
  | { ok: false; reason: "NO_REQUEST_REFERENCE" | "UNKNOWN_LICENSEE"; detail: string };

/** The raw email (headers included) to the licensee it is from, or why we cannot say. */
export function resolveLicensee(raw: string): Resolved {
  const header = (name: string) => raw.match(new RegExp(`^${name}: (.+)$`, "im"))?.[1] ?? "";
  const subject = header("Subject");
  const reference = subject.match(/\b([A-Z]{3})-\d{3,5}\b/);
  if (!reference) return { ok: false, reason: "NO_REQUEST_REFERENCE", detail: subject };
  const code = reference[1];
  const row = db.prepare("SELECT licensee_id, name FROM licensees WHERE licensee_id = ?").get(`LIC-${code}`) as { licensee_id: string; name: string } | undefined;
  if (!row) return { ok: false, reason: "UNKNOWN_LICENSEE", detail: `${reference[0]}: no licensee LIC-${code}` };
  const senderDomain = header("From").match(/@([\w.-]+)/)?.[1] ?? "";
  const verified = db.prepare("SELECT 1 FROM licensee_domains WHERE licensee_id = ? AND domain = ?").get(row.licensee_id, senderDomain);
  return { ok: true, licenseeId: row.licensee_id, name: row.name, reference: reference[0], code, senderDomain, domainVerified: !!verified };
}

/** The message the demo's mailbox holds for a case. */
export const inboxMessage = (caseId: string) => readFileSync(`portfolio/larkmoor-pictures/fixtures/inbox/${caseId}/message.eml`, "utf8");

/** What every run is started with: the case's name and the licensee found for it. Throws if none can be found. */
export function startInput(caseId: string) {
  const r = resolveLicensee(inboxMessage(caseId));
  if (!r.ok) throw new Error(`${caseId}: no run without a known licensee (${r.reason}: ${r.detail})`);
  return { caseId, licenseeId: r.licenseeId };
}
