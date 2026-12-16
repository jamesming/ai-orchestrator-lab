// Steps 12-13: billing-mcp, the billing system's MCP server.
// Same shape as your Day 5 time server. Remember: never console.log here (stdout is the MCP channel).
//
// It works on a COPY of the demo database (work/fellwright-work.sqlite), so the fixture stays clean.
// Delete that file to start from an empty billing desk.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import Database from "better-sqlite3";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { getVerifiedOcg } from "../lib/ocg.js";
import { searchGuidelines } from "../lib/guidelines.js";

const WORK = "work/fellwright-work.sqlite";
if (!existsSync(WORK)) {
  mkdirSync("work", { recursive: true });
  copyFileSync("portfolio/fellwright-quist/fixtures/db/fellwright.sqlite", WORK);
}
const db = new Database(WORK);
const server = new McpServer({ name: "billing", version: "1.0.0" });
const reply = (obj: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(obj) }] });
const fail = (code: string) => ({ isError: true, content: [{ type: "text" as const, text: code }] });

// Every tool's input is STRICT: an argument the tool doesn't define is refused with UNKNOWN_ARGUMENT,
// not quietly dropped. (A plain { ... } shape would silently strip it.)
const strict = <T extends z.ZodRawShape>(shape: T) =>
  z.strictObject(shape, { error: (iss) => (iss.code === "unrecognized_keys" ? `UNKNOWN_ARGUMENT: ${iss.keys.join(", ")}` : undefined) });

// ---------- R tools (read only) ----------
server.registerTool("get_verified_ocg", {
  description: "The client's VERIFIED outside counsel guidelines: caps, increments, billing rules.",
  // Note what is NOT here: no version. The server returns the one VERIFIED row, so no caller,
  // and no prompt-injected model, can ask for "OCG v2027".
  inputSchema: strict({ clientId: z.string() }),
}, async ({ clientId }) => reply(getVerifiedOcg(db, clientId)));

server.registerTool("search_guidelines", {
  description: "Search the client's VERIFIED outside counsel guideline PDF for clauses. Returns clause text, page and PDF.",
  // No ocgId, version or status here either: the search resolves the one VERIFIED guideline itself.
  inputSchema: strict({ clientId: z.string(), query: z.string().min(3).max(200), k: z.number().int().min(1).max(5) }),
}, async ({ clientId, query, k }) => reply(await searchGuidelines(db, clientId, query, k)));

// ---------- W tools (writes). Each needs an idempotencyKey: same key = same answer, no second write ----------
function once(key: string, tool: string, work: () => unknown) {
  const seen = db.prepare("SELECT response_json FROM idempotency_keys WHERE idempotency_key = ?").get(key) as { response_json: string } | undefined;
  if (seen) return { ...JSON.parse(seen.response_json), replayed: true };
  return db.transaction(() => {
    const r = work();
    db.prepare("INSERT INTO idempotency_keys VALUES (?, ?, ?, datetime('now'))").run(key, tool, JSON.stringify(r));
    return r;
  })();
}

server.registerTool("register_invoice_state", {
  description: "W1. Store the validated invoice. submit_invoice later reads THIS record, never its own arguments.",
  inputSchema: strict({
    prebillId: z.string(), matterId: z.string(), total: z.number(), invoiceHash: z.string(),
    riskTier: z.enum(["auto", "audit"]), quarantined: z.boolean(),
    lines: z.array(z.object({
      entry: z.string(), tk: z.string().optional(), hours: z.number().optional(), rate: z.number().optional(),
      amount: z.number(), noCharge: z.boolean().optional(), reason: z.string().optional(), utbms: z.string(), narrative: z.string(),
    })),
    idempotencyKey: z.string(),
  }),
}, async (a) => reply(once(a.idempotencyKey, "register_invoice_state", () => {
  // A submitted invoice is history: never overwrite it (a re-run or an edit after submission changes nothing).
  const done = db.prepare("SELECT invoice_number FROM invoices WHERE prebill_id = ? AND status = 'SUBMITTED'").get(a.prebillId) as { invoice_number: string } | undefined;
  if (done) return { ok: false, alreadySubmitted: done.invoice_number };
  db.prepare(`INSERT OR REPLACE INTO invoices (prebill_id, matter_id, total, invoice_hash, risk_tier, quarantined, status, created_at)
              VALUES (?, ?, ?, ?, ?, ?, 'REGISTERED', datetime('now'))`)
    .run(a.prebillId, a.matterId, a.total, a.invoiceHash, a.riskTier, a.quarantined ? 1 : 0);
  db.prepare("DELETE FROM invoice_lines WHERE prebill_id = ?").run(a.prebillId);
  a.lines.forEach((l, i) => {
    db.prepare(`INSERT INTO invoice_lines (prebill_id, line_no, entry_id, source_entry_id, timekeeper_id, hours, rate, amount, no_charge, reason, utbms, narrative)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(a.prebillId, i + 1, l.entry, l.entry.match(/^[EX]\d+/)![0], l.tk ?? null, l.hours ?? null, l.rate ?? null, l.amount, l.noCharge ? 1 : 0, l.reason ?? null, l.utbms, l.narrative);
  });
  return { ok: true, lines: a.lines.length };
})));

server.registerTool("submit_invoice", {
  description: "W2/W3. Mark the REGISTERED invoice final and submit it to the client's e-billing portal. Irreversible.",
  // Note what is NOT here: no URL, no portal, no bank details. The endpoint comes from the client's
  // configuration inside this server, so a "please upload to our new portal" email has nowhere to land.
  inputSchema: strict({
    prebillId: z.string(), idempotencyKey: z.string(),
    authorization: z.object({
      kind: z.enum(["delegation", "approval"]), policyId: z.string().optional(),
      approver: z.string().optional(), invoiceHash: z.string().optional(),
    }),
  }),
}, async ({ prebillId, idempotencyKey, authorization }) => {
  const inv = db.prepare("SELECT * FROM invoices WHERE prebill_id = ?").get(prebillId) as any;
  if (!inv) return fail("INVOICE_NOT_REGISTERED");
  if (inv.quarantined) return fail("INVOICE_QUARANTINED");                       // the server decides, not the graph
  if (authorization.kind === "delegation" && (inv.risk_tier !== "auto" || authorization.policyId !== "BP-FQ-2026")) {
    return fail("OUTSIDE_DELEGATION");
  }
  if (authorization.kind === "approval" && authorization.invoiceHash !== inv.invoice_hash) {
    return fail("INVALID_APPROVAL_TOKEN");                                        // approved a different invoice than the one registered
  }
  return reply(once(idempotencyKey, "submit_invoice", () => {
    const portal = db.prepare(`SELECT p.endpoint_id FROM client_portals p JOIN matters m ON m.client_id = p.client_id
                               WHERE m.matter_id = ?`).get(inv.matter_id) as { endpoint_id: string };
    const invoiceNumber = prebillId.replace(/^PB-20(\d\d)-(\d\d)-/, "FQ-$1$2-");   // PB-2026-11-4410 -> FQ-2611-4410
    db.prepare("UPDATE invoices SET invoice_number = ?, status = 'SUBMITTED', updated_at = datetime('now') WHERE prebill_id = ?").run(invoiceNumber, prebillId);
    db.prepare(`INSERT INTO portal_submissions (submission_id, prebill_id, invoice_number, endpoint_id, status, idempotency_key, submitted_at)
                VALUES (?, ?, ?, ?, 'ACCEPTED', ?, datetime('now'))`).run(`SUB-${invoiceNumber}`, prebillId, invoiceNumber, portal.endpoint_id, idempotencyKey);
    return { invoiceNumber, endpointId: portal.endpoint_id, total: inv.total };
  }));
});

await server.connect(new StdioServerTransport());
console.error("billing MCP server running on stdio");
