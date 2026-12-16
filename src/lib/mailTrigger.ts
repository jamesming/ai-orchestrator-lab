// Plays one email through a company's front: the mail server delivers it, the door decides, one run is started, the graph runs.
// Shared by the email companies; each passes its own mailbox, inbox folder and graph.
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openSeen, parseEml, receive, type Door } from "./mailbox.js";

export type MailCompany = {
  /** For example "portfolio/larkmoor-pictures". */
  folder: string;
  door: Door;
  /** Where the demo's mailbox keeps this case's message. */
  emlFile: (caseId: string) => string;
  buildGraph: (checkpointer: SqliteSaver) => any;
  /** Who is this? Looks the sender up from the raw message. Says what it did, and what to start the graph with, or why it can't. */
  resolve: (raw: string, caseId: string) => { lines: string[]; input: Record<string, string> | null };
  /** Stops anything the graph started, such as the rights server. */
  close: () => Promise<void>;
};

export async function mailTrigger(co: MailCompany, caseId: string) {
  const raw = readFileSync(`${co.folder}/${co.emlFile(caseId)}`, "utf8");
  const m = parseEml(raw);
  const scratch = mkdtempSync(join(tmpdir(), "mail-trigger-"));
  const seen = openSeen(join(scratch, "seen.sqlite"));
  const lines: string[] = [];
  const say = (line: string) => { lines.push(line); console.log(line); };

  say(`mail server delivers ${m.messageId} from ${m.from} to ${m.to}, ${Buffer.byteLength(raw)} bytes`);
  say(`subject: ${m.subject}`);
  const first = receive(raw, co.door, seen, caseId);
  say(`door: ${first.status}${first.status === "accepted" ? `, addressed to ${co.door.mailbox}, parts ${first.parts.map((p) => p.type).join(", ")}, within ${co.door.maxBytes} bytes, new Message-ID` : ""}`);
  const retry = receive(raw, co.door, seen, `${caseId}-again`);
  say(`mail server retries the same message: door ${retry.status}${retry.status === "duplicate" ? `, attached to thread ${retry.threadId}` : ""}`);
  const wrong = receive(raw, { ...co.door, mailbox: "nobody@elsewhere.example" }, seen, "x");
  say(`the same message sent to the wrong mailbox: ${wrong.status}${wrong.status === "rejected" ? ` (${wrong.reason})` : ""}`);
  if (first.status !== "accepted") throw new Error(`${caseId}: the door did not accept it`);
  const who = co.resolve(raw, caseId);
  who.lines.forEach(say);
  if (!who.input) throw new Error(`${caseId}: nobody to run this for`);
  say(`run started: thread ${first.threadId}`);

  const graph = co.buildGraph(SqliteSaver.fromConnString(join(scratch, "checkpoints.sqlite")));
  const config = { configurable: { thread_id: first.threadId } };
  await graph.invoke({ caseId, ...who.input }, config);
  const snap = await graph.getState(config);
  const waiting = snap.tasks.some((t: any) => t.interrupts.length);
  say(`graph ${waiting ? `paused at ${snap.next.join(", ")} for a person` : `finished: ${snap.values.status}`}`);

  const out = `${co.folder}/evidence/trigger`;
  mkdirSync(out, { recursive: true });
  writeFileSync(`${out}/ingress-${caseId}.json`, JSON.stringify({ caseId, messageId: m.messageId, from: m.from, to: m.to, subject: m.subject, lines }, null, 2) + "\n");
  seen.close();
  await co.close();
}

export const CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation", "case-04-prompt-injection", "case-05-transient-failure"];
