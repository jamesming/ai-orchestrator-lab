// Steps 12-13: rating-mcp, the rating and policy-admin system's MCP server.
// Same shape as your Day 5 time server. Remember: never console.log here (stdout is the MCP channel).
//
// It works on a COPY of the demo database (work/brackwater-work.sqlite), so the fixture stays clean.
// Delete work/brackwater-work.sqlite to start from an empty policy-admin system.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { seed } from "../lib/data.js";
import { authorityReasons } from "../lib/authority.js";
import { approved, fail, once, openWorkDb, reply, submission } from "../lib/work.js";
import { searchReferences } from "../lib/references.js";

const db = openWorkDb();
const server = new McpServer({ name: "rating", version: "1.0.0" });

const claimsFor = (fein: string) =>
  db.prepare("SELECT loss_date AS date, type, incurred_cents / 100.0 AS incurred, status FROM claim_ledger WHERE fein = ?").all(fein) as any[];
const lastVisitFor = (fein: string) =>
  (db.prepare("SELECT last_visit FROM inspection_history WHERE fein = ?").get(fein) as { last_visit: string } | undefined)?.last_visit ?? null;

// ---------- R tools (read only) ----------
server.registerTool("get_prior_claims", {
  description: "R. ClaimLedger: claims on file for one FEIN, independent of the broker's loss run.",
  inputSchema: { fein: z.string() },
}, async ({ fein }) => reply(claimsFor(fein)));

server.registerTool("get_inspection_history", {
  description: "R. Date of the last loss-control visit for one FEIN, or null.",
  inputSchema: { fein: z.string() },
}, async ({ fein }) => reply({ lastVisit: lastVisitFor(fein) }));

server.registerTool("search_references", {
  description: "R. Search the rating manual and the binding authority grant that are active in the database. Returns section text, page and PDF.",
  // No document id or version here: the search reads which manual and grant are active from the database.
  inputSchema: { query: z.string().min(3).max(200), k: z.number().int().min(1).max(5) },
}, async ({ query, k }) => reply(searchReferences(db, query, k)));

// ---------- W1 tools (internal records). Same key = same answer, no second write ----------
server.registerTool("register_submission_state", {
  description: "W1. Store the validated rating and its facts. Later write tools read THIS record, never their own arguments.",
  inputSchema: {
    submissionId: z.string(), threadId: z.string(), receivedAt: z.string(), brokerEmail: z.string(),
    spec: z.any(), premium: z.number(), totalDue: z.number(), scheduleMod: z.number(),
    violations: z.number(), securityFlags: z.array(z.string()), quarantine: z.boolean(), idempotencyKey: z.string(),
  },
}, async (a) => reply(once(db, a.idempotencyKey, "register_submission_state", () => {
  const { idempotencyKey, securityFlags, quarantine, submissionId, threadId, ...facts } = a;
  db.prepare(`INSERT INTO submissions (submission_id, thread_id, fein, quarantined, rating_json, security_flags_json, status, created_at)
              VALUES (?, ?, ?, ?, ?, ?, 'REGISTERED', datetime('now'))
              ON CONFLICT (submission_id) DO UPDATE SET rating_json = excluded.rating_json,
                quarantined = MAX(quarantined, excluded.quarantined), security_flags_json = excluded.security_flags_json`)
    .run(submissionId, threadId, a.spec.fein, quarantine ? 1 : 0, JSON.stringify(facts), JSON.stringify(securityFlags));
  return { ok: true };
})));

server.registerTool("record_decision_packet", {
  description: "W1. Remember which decision packet the senior underwriter is being shown.",
  inputSchema: { submissionId: z.string(), packetHash: z.string(), idempotencyKey: z.string() },
}, async (a) => reply(once(db, a.idempotencyKey, "record_decision_packet", () => {
  db.prepare("INSERT OR REPLACE INTO decision_packets VALUES (?, ?, '{}', datetime('now'))").run(a.packetHash, a.submissionId);
  return { ok: true };
})));

// ---------- W2 / W3 tools (commitments) ----------
const Authorization = z.object({ kind: z.enum(["delegation", "approval"]), policyId: z.string().optional(), token: z.string().optional() });

// The server decides, not the graph. It re-checks the authority grant against ITS OWN records.
function refusal(id: string, auth: z.infer<typeof Authorization>): string | null {
  const row = submission(db, id);
  if (!row) return "SUBMISSION_NOT_REGISTERED";
  if (auth.kind === "approval" && !approved(db, row, auth.token)) return "INVALID_APPROVAL_TOKEN";
  if (row.quarantined) return "SUBMISSION_QUARANTINED";
  const f = JSON.parse(row.rating_json);
  if (f.violations) return "UNRESOLVED_VIOLATIONS"; // not even a human may bind numbers the validator refused
  if (auth.kind === "delegation") {
    const reasons = authorityReasons({
      spec: f.spec, claims: claimsFor(f.spec.fein), lastVisit: lastVisitFor(f.spec.fein), asOf: f.receivedAt,
      premium: f.premium, mod: f.scheduleMod, flags: [], violations: f.violations,
    });
    if (auth.policyId !== seed.authorityGrant.id || reasons.length) return "OUTSIDE_AUTHORITY";
  } else {
    const max = seed.authorityGrant.seniorUwMayBindUpTo;
    if (f.premium > max.maxPremium || f.spec.locations.some((l: any) => l.tiv > max.maxTivPerLocation)) return "CARRIER_REFERRAL_REQUIRED";
  }
  return null;
}

const commitInput = { submissionId: z.string(), idempotencyKey: z.string(), authorization: Authorization };

server.registerTool("issue_quote", {
  description: "W2/W3. Issue the quote for the REGISTERED rating. Takes no prices or terms.", inputSchema: commitInput,
}, async ({ submissionId, idempotencyKey, authorization }) => {
  const no = refusal(submissionId, authorization);
  if (no) return fail(no);
  return reply(once(db, idempotencyKey, "issue_quote", () => {
    const f = JSON.parse(submission(db, submissionId).rating_json);
    db.prepare("INSERT INTO quotes VALUES (?, ?, ?, ?, ?, datetime('now'))")
      .run(`Q-${submissionId}`, submissionId, Math.round(f.totalDue * 100), authorization.kind, idempotencyKey);
    return { quoteId: `Q-${submissionId}` };
  }));
});

server.registerTool("issue_binder", {
  description: "W2/W3. THE irreversible commitment. Issue the binder for the REGISTERED rating.", inputSchema: commitInput,
}, async ({ submissionId, idempotencyKey, authorization }) => {
  const no = refusal(submissionId, authorization);
  if (no) return fail(no);
  return reply(once(db, idempotencyKey, "issue_binder", () => {
    const f = JSON.parse(submission(db, submissionId).rating_json);
    db.prepare("INSERT INTO binders VALUES (?, ?, ?, ?, ?, ?, datetime('now'))")
      .run(`B-${submissionId}`, submissionId, f.spec.effectiveDate, Math.round(f.premium * 100), authorization.kind, idempotencyKey);
    return { binderId: `B-${submissionId}` };
  }));
});

await server.connect(new StdioServerTransport());
console.error("rating MCP server running on stdio");
