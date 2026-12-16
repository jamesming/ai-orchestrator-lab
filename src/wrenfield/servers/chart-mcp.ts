// Steps 12 and 15: chart-mcp, the patient chart's MCP server.
// Same shape as your Day 5 time server. Remember: never console.log here (stdout is the MCP channel).
//
// WHO is asking comes from the environment, set when the app starts this server for a signed-in
// session. No tool has a patient or practice argument, so no model can ask for someone else's.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { chunks, findPatient, seed } from "../lib/data.js";
import { coveredByStandingOrder } from "../lib/rules.js";
import { DraftSchema } from "../lib/schema.js";
import { reviewHash, validApproval } from "../lib/token.js";
import { validate } from "../lib/validate.js";
import type { Draft } from "../state.js";
import { searchChart, searchGuidelines, visibleToSession } from "../lib/search.js";

const session = { tenantId: process.env.WREN_TENANT ?? "", patientId: process.env.WREN_PATIENT ?? "" };
if (!session.tenantId || !session.patientId) throw new Error("chart-mcp needs WREN_TENANT and WREN_PATIENT");

const server = new McpServer({ name: "chart", version: "1.0.0" });
const reply = (obj: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(obj) }] });
const fail = (code: string) => ({ isError: true, content: [{ type: "text" as const, text: code }] });

// ---------- R tools (read only) ----------
// z.strictObject matters. With a plain { query: z.string() } shape, the SDK silently DROPS an extra
// "patientId" and answers anyway. strictObject rejects the call.
const Query = z.strictObject({ query: z.string(), k: z.number().int().min(1).max(10).default(8) });

server.registerTool("search_chart", {
  description: "Search the open patient's verified chart notes.",
  inputSchema: Query,
}, async ({ query, k }) => reply(await searchChart(chunks, session, query, k)));

server.registerTool("search_guidelines", {
  description: "Search the shared guideline library.",
  inputSchema: Query,
}, async ({ query, k }) => reply(await searchGuidelines(chunks, query, k)));

server.registerTool("get_chunk", {
  description: "Fetch one note line or guideline line by ID.",
  inputSchema: z.strictObject({ chunkId: z.string() }),
}, async ({ chunkId }) => {
  const found = chunks.find((c) => c.chunkId === chunkId && (c.docType === "guideline" || visibleToSession(c, session)));
  // Another patient's chunk gets the same answer as a made-up one: it doesn't confirm it exists.
  return found ? reply([found]) : fail("NOT_FOUND");
});

// ---------- W tools (writes) ----------
// The work database holds what was written. Delete work/ to start from an empty one.
const dbFile = process.env.WREN_DB ?? "work/wrenfield-work.sqlite";
mkdirSync(dirname(dbFile), { recursive: true });
const db = new Database(dbFile);
db.exec(`
  CREATE TABLE IF NOT EXISTS reviews (review_id TEXT PRIMARY KEY, tenant_id TEXT, patient_id TEXT, tier TEXT, quarantined INTEGER, draft TEXT);
  CREATE TABLE IF NOT EXISTS lab_orders (review_id TEXT, name TEXT);
  CREATE TABLE IF NOT EXISTS problem_changes (review_id TEXT, action TEXT, code TEXT);
  CREATE TABLE IF NOT EXISTS addenda (review_id TEXT, codes TEXT);
  CREATE TABLE IF NOT EXISTS alerts (channel TEXT, text TEXT);
  CREATE TABLE IF NOT EXISTS idempotency_keys (key TEXT PRIMARY KEY, response TEXT);
`);

// Same key = same answer, and nothing is written a second time.
function once(key: string, work: () => object) {
  const seen = db.prepare("SELECT response FROM idempotency_keys WHERE key = ?").get(key) as { response: string } | undefined;
  if (seen) return { ...JSON.parse(seen.response), replayed: true };
  return db.transaction(() => {
    const result = work();
    db.prepare("INSERT INTO idempotency_keys VALUES (?, ?)").run(key, JSON.stringify(result));
    return result;
  })();
}

server.registerTool("register_review", {
  description: "W1. Store the validated draft. Write tools read THIS record, never their own arguments.",
  inputSchema: z.strictObject({
    reviewId: z.string(), riskTier: z.enum(["routine", "clinician", "clinician_and_coding", "audit"]),
    quarantined: z.boolean(), draft: DraftSchema, idempotencyKey: z.string(),
  }),
}, async (a) => {
  // An upsert is safe to repeat. Quarantine is sticky: registering again can't lift it.
  db.prepare(`INSERT INTO reviews VALUES (?, ?, ?, ?, ?, ?)
              ON CONFLICT(review_id) DO UPDATE SET tier = excluded.tier, draft = excluded.draft,
                quarantined = MAX(quarantined, excluded.quarantined)`)
    .run(a.reviewId, session.tenantId, session.patientId, a.riskTier, a.quarantined ? 1 : 0, JSON.stringify(a.draft));
  return reply({ ok: true });
});

server.registerTool("post_alert", {
  description: "W1. Alert a team. No patient names or birth dates in the text.",
  inputSchema: z.strictObject({ channel: z.string(), text: z.string(), idempotencyKey: z.string() }),
}, async (a) => reply(once(a.idempotencyKey, () => {
  db.prepare("INSERT INTO alerts VALUES (?, ?)").run(a.channel, a.text);
  return { written: 1 };
})));

const Authorization = z.union([
  z.strictObject({ kind: z.literal("delegation"), policyId: z.string() }),
  z.strictObject({ kind: z.literal("approval"), approvals: z.array(z.strictObject({ by: z.string(), exp: z.number(), token: z.string() })) }),
]);
const WriteArgs = z.strictObject({ reviewId: z.string(), idempotencyKey: z.string(), authorization: Authorization });

// Every rule lives HERE. The graph can have bugs; the server is the last line.
function refusal(tool: string, reviewId: string, auth: z.infer<typeof Authorization>) {
  const row = db.prepare("SELECT * FROM reviews WHERE review_id = ? AND tenant_id = ? AND patient_id = ?")
    .get(reviewId, session.tenantId, session.patientId) as any;
  if (!row) return { code: "REVIEW_NOT_FOUND" };
  const draft: Draft = JSON.parse(row.draft);
  const practice = seed.tenants[session.tenantId];
  const patient = findPatient(session);

  if (auth.kind === "approval") {
    const required = row.tier === "clinician_and_coding" ? [practice.clinician.id, practice.codingReviewer.id] : [practice.clinician.id];
    const hash = reviewHash(draft);
    const good = (who: string) => auth.approvals.some((a) =>
      a.by === who && validApproval({ tenantId: session.tenantId, approver: who, reviewId, hash, exp: a.exp }, a.token));
    if (!required.every(good)) return { code: "INVALID_APPROVAL_TOKEN" };
  }
  if (row.quarantined) return { code: "REVIEW_QUARANTINED" };
  if (auth.kind === "delegation") {
    if (tool !== "place_orders") return { code: "CLINICIAN_TOKEN_REQUIRED" };
    const allowed = auth.policyId === practice.standingOrder?.id && row.tier === "routine" &&
      draft.orders.every((o) => coveredByStandingOrder(patient, o.loinc));
    if (!allowed) return { code: "NOT_IN_STANDING_ORDER" };
  }
  const citable = chunks.filter((c) => c.docType === "guideline" || visibleToSession(c, session));
  if (validate(patient, draft, citable).length) return { code: "EVIDENCE_NOT_ON_RECORD" };
  return { draft };
}

function writeTool(name: string, description: string, write: (reviewId: string, draft: Draft) => number) {
  server.registerTool(name, { description, inputSchema: WriteArgs }, async ({ reviewId, idempotencyKey, authorization }) => {
    const check = refusal(name, reviewId, authorization);
    if (!check.draft) return fail(check.code!);
    return reply(once(idempotencyKey, () => ({ written: write(reviewId, check.draft!) })));
  });
}

writeTool("place_orders", "W2/W3. Place the REGISTERED orders. Takes no order list.", (id, d) => {
  for (const o of d.orders) db.prepare("INSERT INTO lab_orders VALUES (?, ?)").run(id, o.name);
  return d.orders.length;
});
writeTool("update_problem_list", "W3. Apply the REGISTERED codes. Takes no codes.", (id, d) => {
  for (const s of d.suggestions) db.prepare("INSERT INTO problem_changes VALUES (?, ?, ?)").run(id, s.action, s.code);
  return d.suggestions.length;
});
writeTool("sign_addendum", "W3. Sign the note addendum for the REGISTERED review.", (id, d) => {
  db.prepare("INSERT INTO addenda VALUES (?, ?)").run(id, d.suggestions.map((s) => s.code).join(","));
  return 1;
});

await server.connect(new StdioServerTransport());
console.error("chart MCP server running on stdio");
