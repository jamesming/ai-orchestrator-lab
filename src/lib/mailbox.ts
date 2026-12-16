// The mail door the email companies share. A real mailbox has no shared secret to check, so it checks what a mailbox can:
// is the message addressed here, is it a sane size, are the attachments a kind we accept, and have we already seen this
// Message-ID. A mail server that can't confirm delivery sends the same message again, so the last check is what stops
// one email becoming two runs. It does not judge the sender: a lookalike domain is the graph's job to notice (its sanitize step).
import Database from "better-sqlite3";

export type Door = { mailbox: string; maxBytes: number; allowTypes: string[] };
export type Part = { type: string; bytes: number };
export type Received =
  | { status: "accepted"; messageId: string; from: string; subject: string; parts: Part[]; threadId: string }
  | { status: "duplicate"; messageId: string; threadId: string }
  | { status: "rejected"; reason: "NOT_ADDRESSED_HERE" | "NO_MESSAGE_ID" | "TOO_BIG" | "ATTACHMENT_TYPE_NOT_ALLOWED"; detail?: string };

/** Headers (unfolded) and the type and size of each top-level MIME part. Parts nested inside a multipart/alternative are not looked into. */
export function parseEml(raw: string) {
  const [head, ...rest] = raw.replace(/\r\n/g, "\n").split(/\n\n/);
  const headers: Record<string, string> = {};
  for (const line of head.replace(/\n[ \t]+/g, " ").split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) headers[line.slice(0, i).toLowerCase()] = line.slice(i + 1).trim();
  }
  const boundary = headers["content-type"]?.match(/boundary="?([^";]+)"?/i)?.[1];
  const parts: Part[] = [];
  if (boundary) {
    for (const chunk of raw.replace(/\r\n/g, "\n").split(`--${boundary}`).slice(1)) {
      if (chunk.startsWith("--")) break;
      const [ph, ...pb] = chunk.replace(/^\n/, "").split(/\n\n/);
      const type = ph.match(/content-type:\s*([^;\s]+)/i)?.[1]?.toLowerCase() ?? "text/plain";
      const body = pb.join("\n\n");
      const base64 = /content-transfer-encoding:\s*base64/i.test(ph);
      parts.push({ type, bytes: base64 ? Math.floor((body.replace(/\s/g, "").length * 3) / 4) : Buffer.byteLength(body) });
    }
  } else parts.push({ type: headers["content-type"]?.split(";")[0].toLowerCase() ?? "text/plain", bytes: Buffer.byteLength(rest.join("\n\n")) });
  return { headers, parts, messageId: headers["message-id"], from: headers["from"] ?? "", to: headers["to"] ?? "", subject: headers["subject"] ?? "" };
}

/** The Message-IDs already taken in, and the thread each started. Kept in SQLite so a restart doesn't forget them. */
export const openSeen = (file: string) => {
  const db = new Database(file);
  db.exec("CREATE TABLE IF NOT EXISTS seen (message_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, at TEXT NOT NULL)");
  return {
    find: (id: string) => db.prepare("SELECT thread_id FROM seen WHERE message_id = ?").get(id) as { thread_id: string } | undefined,
    add: (id: string, threadId: string) => db.prepare("INSERT INTO seen VALUES (?, ?, ?)").run(id, threadId, new Date().toISOString()),
    close: () => db.close(),
  };
};
export type Seen = ReturnType<typeof openSeen>;

/** Decide whether one delivered message becomes a run. `threadId` names the run it would start. */
export function receive(raw: string, door: Door, seen: Seen, threadId: string): Received {
  const m = parseEml(raw);
  if (!m.to.toLowerCase().includes(door.mailbox.toLowerCase())) return { status: "rejected", reason: "NOT_ADDRESSED_HERE", detail: m.to };
  if (!m.messageId) return { status: "rejected", reason: "NO_MESSAGE_ID" };
  const size = Buffer.byteLength(raw);
  if (size > door.maxBytes) return { status: "rejected", reason: "TOO_BIG", detail: `${size} bytes` };
  const bad = m.parts.find((p) => !p.type.startsWith("multipart/") && !door.allowTypes.includes(p.type)); // a multipart container is only a wrapper
  if (bad) return { status: "rejected", reason: "ATTACHMENT_TYPE_NOT_ALLOWED", detail: bad.type };
  const earlier = seen.find(m.messageId);
  if (earlier) return { status: "duplicate", messageId: m.messageId, threadId: earlier.thread_id };
  seen.add(m.messageId, threadId);
  return { status: "accepted", messageId: m.messageId, from: m.from, subject: m.subject, parts: m.parts, threadId };
}
