// Step 13: comms-mcp, the broker email and Slack server. Here "sending" is a row in the work database.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { approved, fail, once, openWorkDb, reply, submission } from "../lib/work.js";

const db = openWorkDb();
const server = new McpServer({ name: "comms", version: "1.0.0" });

server.registerTool("send_to_broker", {
  description: "W2/W3. Email a binder or declination to the broker on the registered submission.",
  inputSchema: {
    submissionId: z.string(), docType: z.enum(["binder", "declination"]), idempotencyKey: z.string(),
    authorization: z.object({ kind: z.enum(["delegation", "approval"]), policyId: z.string().optional(), token: z.string().optional() }),
  },
}, async ({ submissionId, docType, idempotencyKey, authorization }) => {
  const row = submission(db, submissionId);
  if (!row) return fail("SUBMISSION_NOT_REGISTERED");
  if (authorization.kind === "approval" && !approved(db, row, authorization.token)) return fail("INVALID_APPROVAL_TOKEN");
  if (docType === "binder" && !db.prepare("SELECT 1 FROM binders WHERE submission_id = ?").get(submissionId)) return fail("NO_BINDER_TO_SEND");
  const to = JSON.parse(row.rating_json).brokerEmail;
  if (!db.prepare("SELECT 1 FROM brokers WHERE domain = ?").get(to.split("@")[1])) return fail("UNKNOWN_BROKER_DOMAIN");
  return reply(once(db, idempotencyKey, "send_to_broker", () => {
    db.prepare("INSERT INTO broker_messages VALUES (?, ?, ?, ?, ?, datetime('now'))")
      .run(`${submissionId}-${docType}`, submissionId, docType, to, idempotencyKey);
    return { sentTo: to };
  }));
});

server.registerTool("post_slack_notice", {
  description: "W1. Post an internal Slack notice.",
  inputSchema: { channel: z.string(), text: z.string(), idempotencyKey: z.string() },
}, async (a) => reply(once(db, a.idempotencyKey, "post_slack_notice", () => {
  db.prepare("INSERT INTO slack_posts VALUES (?, ?, ?, ?, datetime('now'))").run(a.idempotencyKey, a.channel, a.text, a.idempotencyKey);
  return { channel: a.channel };
})));

await server.connect(new StdioServerTransport());
console.error("comms MCP server running on stdio");
