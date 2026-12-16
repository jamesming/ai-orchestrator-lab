// Shared by the MCP servers: the working database, replies, idempotency, and the approval check.
import Database from "better-sqlite3";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { tokenValid } from "./approval.js";

const WORK = "work/brackwater-work.sqlite";

export function openWorkDb() {
  if (!existsSync(WORK)) {
    mkdirSync("work", { recursive: true });
    copyFileSync("portfolio/brackwater-specialty/fixtures/db/brackwater.sqlite", WORK);
  }
  return new Database(WORK);
}

export const reply = (obj: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(obj) }] });
export const fail = (code: string) => ({ isError: true, content: [{ type: "text" as const, text: code }] });

// Same key = same answer, and nothing is written twice.
export function once(db: Database.Database, key: string, tool: string, work: () => object) {
  const seen = db.prepare("SELECT response_json FROM idempotency_keys WHERE idempotency_key = ?").get(key) as { response_json: string } | undefined;
  if (seen) return { ...JSON.parse(seen.response_json), replayed: true };
  return db.transaction(() => {
    const result = work();
    db.prepare("INSERT INTO idempotency_keys VALUES (?, ?, ?, datetime('now'))").run(key, tool, JSON.stringify(result));
    return result;
  })();
}

export const submission = (db: Database.Database, id: string) =>
  db.prepare("SELECT * FROM submissions WHERE submission_id = ?").get(id) as any;

// Is this token good for the LATEST packet recorded for this submission?
export function approved(db: Database.Database, row: any, token: string | undefined) {
  const packet = db.prepare("SELECT packet_hash FROM decision_packets WHERE submission_id = ? ORDER BY rowid DESC LIMIT 1")
    .get(row.submission_id) as { packet_hash: string } | undefined;
  return !!packet && !!token && tokenValid(token, row.thread_id, row.submission_id, packet.packet_hash);
}
