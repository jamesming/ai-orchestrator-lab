// Steps 12-13: rights-mcp, the rights system's MCP server.
// Same shape as your Day 5 time server. Remember: never console.log here (stdout is the MCP channel).
//
// It works on a COPY of the demo database (work/larkmoor-work.sqlite), so the fixture stays clean.
// Delete that file to start from an empty deal desk.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import Database from "better-sqlite3";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { index } from "../lib/data.js";
import { searchContracts } from "../lib/bm25.js";

const WORK = "work/larkmoor-work.sqlite";
if (!existsSync(WORK)) {
  mkdirSync("work", { recursive: true });
  copyFileSync("portfolio/larkmoor-pictures/fixtures/db/larkmoor.sqlite", WORK);
}
const db = new Database(WORK);
const server = new McpServer({ name: "rights", version: "1.0.0" });
const reply = (obj: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(obj) }] });
const fail = (code: string) => ({ isError: true, content: [{ type: "text" as const, text: code }] });

// ---------- R tools (read only) ----------
server.registerTool("search_contracts", {
  description: "Search EXECUTED contract clauses for one title. Returns the top k chunks with metadata.",
  // Note what is NOT here: no status parameter. The EXECUTED filter is applied inside searchContracts,
  // so no caller, and no prompt-injected model, can ask for drafts.
  inputSchema: { query: z.string(), titleId: z.string(), k: z.number().int().min(1).max(10).default(6) },
}, async ({ query, titleId, k }) => reply(searchContracts(index, query, titleId, k)));

// ---------- W tools (writes). Each needs an idempotencyKey: same key = same answer, no second write ----------
function once(key: string, tool: string, work: () => unknown) {
  const seen = db.prepare("SELECT response_json FROM idempotency_keys WHERE idempotency_key = ?").get(key) as { response_json: string } | undefined;
  if (seen) return { ...JSON.parse(seen.response_json), replayed: true };
  const result = db.transaction(() => {
    const r = work();
    db.prepare("INSERT INTO idempotency_keys VALUES (?, ?, ?, datetime('now'))").run(key, tool, JSON.stringify(r));
    return r;
  })();
  return result;
}

server.registerTool("register_deal_state", {
  description: "W1. Store the validated schedule for a deal. Later write tools read THIS record, never their own arguments.",
  inputSchema: {
    dealId: z.string(), licenseeId: z.string(), territory: z.string(), exclusive: z.boolean(),
    riskTier: z.enum(["auto", "human"]), quarantined: z.boolean(), licenseFeeTotal: z.number(),
    lines: z.array(z.object({ titleId: z.string(), windowStart: z.string(), windowEnd: z.string(), fee: z.number() })),
    idempotencyKey: z.string(),
  },
}, async (a) => reply(once(a.idempotencyKey, "register_deal_state", () => {
  db.prepare(`INSERT OR REPLACE INTO deals (deal_id, licensee_id, territory, media, exclusive, license_fee_total, risk_tier, quarantined, status, created_at)
              VALUES (?, ?, ?, 'SVOD', ?, ?, ?, ?, 'REGISTERED', datetime('now'))`)
    .run(a.dealId, a.licenseeId, a.territory, a.exclusive ? 1 : 0, a.licenseFeeTotal, a.riskTier, a.quarantined ? 1 : 0);
  db.prepare("DELETE FROM deal_lines WHERE deal_id = ?").run(a.dealId);
  for (const l of a.lines) {
    db.prepare("INSERT INTO deal_lines (deal_id, title_id, status, window_start, window_end, fee) VALUES (?, ?, 'OFFERED', ?, ?, ?)")
      .run(a.dealId, l.titleId, l.windowStart, l.windowEnd, l.fee);
  }
  return { ok: true, lines: a.lines.length };
})));

server.registerTool("grant_license", {
  description: "W2/W3. Grant the REGISTERED schedule of a deal. Takes no titles or terms.",
  inputSchema: {
    dealId: z.string(), idempotencyKey: z.string(),
    authorization: z.object({ kind: z.enum(["delegation", "approval"]), policyId: z.string().optional(), approver: z.string().optional() }),
  },
}, async ({ dealId, idempotencyKey, authorization }) => {
  const deal = db.prepare("SELECT * FROM deals WHERE deal_id = ?").get(dealId) as any;
  if (!deal) return fail("DEAL_NOT_REGISTERED");
  if (deal.quarantined) return fail("DEAL_QUARANTINED");                  // the server decides, not the graph
  if (authorization.kind === "delegation" && (deal.risk_tier !== "auto" || authorization.policyId !== "DP-LMP-2026")) {
    return fail("OUTSIDE_DELEGATION");
  }
  return reply(once(idempotencyKey, "grant_license", () => {
    const lines = db.prepare("SELECT * FROM deal_lines WHERE deal_id = ?").all(dealId) as any[];
    for (const l of lines) {
      db.prepare(`INSERT INTO grants (grant_id, deal_id, title_id, territory, media, exclusive, start_date, end_date, authorization_kind, idempotency_key, created_at)
                  VALUES (?, ?, ?, ?, 'SVOD', ?, ?, ?, ?, ?, datetime('now'))`)
        .run(`${dealId}:${l.title_id}`, dealId, l.title_id, deal.territory, deal.exclusive, l.window_start, l.window_end, authorization.kind, idempotencyKey);
    }
    db.prepare("UPDATE deals SET status = 'GRANTED' WHERE deal_id = ?").run(dealId);
    return { granted: lines.length };
  }));
});

await server.connect(new StdioServerTransport());
console.error("rights MCP server running on stdio");
