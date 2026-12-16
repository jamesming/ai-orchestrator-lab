// Steps 12-13: corvane-mcp, the ledger / logger platform / ops desk as ONE MCP server (SPEC.md splits it into three).
// Same shape as your Day 5 time server. Remember: never console.log here (stdout is the MCP channel).
//
// It works on a COPY of the demo database (work/corvane-work.sqlite), so the fixture stays clean.
// Delete that file to start from an empty ledger.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { getCalibration } from "../lib/calibration.js";
import { searchReferences } from "../lib/references.js";

const WORK = process.env.CORVANE_WORK ?? "work/corvane-work.sqlite";   // tests point this at their own copy
if (!existsSync(WORK)) {
  mkdirSync("work", { recursive: true });
  copyFileSync("portfolio/corvane-cold-chain/fixtures/db/corvane.sqlite", WORK);
}
const db = new Database(WORK);
const server = new McpServer({ name: "cold", version: "1.0.0" });
const reply = (obj: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(obj) }] });
const fail = (code: string) => ({ isError: true, content: [{ type: "text" as const, text: code }] });

// Every tool's input is STRICT: an argument the tool doesn't define is refused with UNKNOWN_ARGUMENT,
// not quietly dropped. (A plain { ... } shape would silently strip it.)
const strict = <T extends z.ZodRawShape>(shape: T) =>
  z.strictObject(shape, { error: (iss) => (iss.code === "unrecognized_keys" ? `UNKNOWN_ARGUMENT: ${iss.keys.join(", ")}` : undefined) });

// ---------- R tools (read only) ----------
server.registerTool("get_calibration", {
  description: "A logger's calibration record: certificate, expiry and offset. The ONLY source of a calibration offset.",
  // Note what is NOT here: an offset. A caller can ask which logger, never say what its offset should be.
  inputSchema: strict({ loggerId: z.string() }),
}, async ({ loggerId }) => reply(getCalibration(db, loggerId)));

server.registerTool("search_references", {
  description: "Search the reference PDFs that apply to a shipment (its SKU's stability summary, its carrier's contract, the SOP) for clauses.",
  // No sku, contract or document id here: the search reads them from the shipment's own row.
  inputSchema: strict({ shipmentId: z.string(), query: z.string().min(3).max(200), k: z.number().int().min(1).max(5) }),
}, async ({ shipmentId, query, k }) => reply(searchReferences(db, shipmentId, query, k)));

// ---------- W tools (writes). Each needs an idempotencyKey: same key = same answer, no second write ----------
// Every accepted call is noted in audit_log (replays too), which is how the tests count what really happened.
function once(key: string, tool: string, work: () => unknown) {
  const seen = db.prepare("SELECT response_json FROM idempotency_keys WHERE idempotency_key = ?").get(key) as { response_json: string } | undefined;
  const out = seen
    ? { ...JSON.parse(seen.response_json), replayed: true }
    : db.transaction(() => {
        const r = work();
        db.prepare("INSERT INTO idempotency_keys VALUES (?, ?, ?, datetime('now'))").run(key, tool, JSON.stringify(r));
        return r;
      })();
  db.prepare("INSERT INTO audit_log VALUES (datetime('now'), 'agent', ?, ?)").run(tool, JSON.stringify({ key, replayed: !!seen }));
  return out;
}

const Authorization = z.strictObject({
  kind: z.enum(["delegation", "approval"]),
  policyId: z.string().optional(),   // delegation: which standing delegation (DP-CCC-2026)
  approver: z.string().optional(),   // approval: who
  token: z.string().optional(),      // approval: the packet hash the approver was shown
});
type Auth = z.infer<typeof Authorization>;
const KEY = { idempotencyKey: z.string() };

// What the ledger remembers about a shipment: the numbers registered after validation, and who may touch them.
const stateOf = (shipmentId: string) => {
  const row = db.prepare("SELECT analysis_json, security_flags, quarantine FROM excursion_state WHERE shipment_id = ?").get(shipmentId) as
    { analysis_json: string; security_flags: string; quarantine: number } | undefined;
  return row && { ...JSON.parse(row.analysis_json), quarantine: row.quarantine === 1 } as
    { riskTier: "auto" | "audit"; disposition: string; freezeOrHeat: boolean; consumedPct: number; slaChargeback: number; carrierClaim: number; customerCredit: number; quarantine: boolean };
};
const shipmentOfLot = (lot: string) => (db.prepare("SELECT shipment_id FROM shipments WHERE lot = ?").get(lot) as { shipment_id: string } | undefined)?.shipment_id;
const policy = () => db.prepare("SELECT policy_id, max_chargeback, max_customer_credit FROM delegation_policy").get() as { policy_id: string; max_chargeback: number; max_customer_credit: number };

// W2 = inside the standing delegation (only when the stored tier is "auto"). W3 = needs a person's approval of THIS packet.
// The token is the hash of the packet the server stored: a different (or invented) packet can't approve anything.
function authorize(shipmentId: string, auth: Auth, st: NonNullable<ReturnType<typeof stateOf>>, allowDelegation: boolean) {
  if (auth.kind === "delegation") {
    return allowDelegation && st.riskTier === "auto" && auth.policyId === policy().policy_id ? null : "OUTSIDE_DELEGATION";
  }
  const stored = db.prepare("SELECT packet_hash FROM decision_packets WHERE shipment_id = ? ORDER BY rowid DESC").get(shipmentId) as { packet_hash: string } | undefined;
  return stored && auth.token === stored.packet_hash ? null : "INVALID_APPROVAL_TOKEN";
}

server.registerTool("register_excursion_state", {
  description: "W1. Store the validated numbers, the risk tier and the security flags. Every later write is checked against THIS record.",
  inputSchema: strict({
    shipmentId: z.string(), analysis: z.record(z.string(), z.unknown()), riskTier: z.enum(["auto", "audit"]),
    securityFlags: z.array(z.string()), quarantine: z.boolean(), ...KEY,
  }),
}, async (a) => reply(once(a.idempotencyKey, "register_excursion_state", () => {
  db.prepare("INSERT OR REPLACE INTO excursion_state VALUES (?, ?, ?, ?, datetime('now'))")
    .run(a.shipmentId, JSON.stringify({ ...a.analysis, riskTier: a.riskTier }), JSON.stringify(a.securityFlags), a.quarantine ? 1 : 0);
  return { ok: true };
})));

server.registerTool("lock_logger_record", {
  description: "W1. Preserve the logger file as evidence: store its SHA-256 fingerprint.",
  inputSchema: strict({ loggerId: z.string(), shipmentId: z.string(), ...KEY }),
}, async (a) => reply(once(a.idempotencyKey, "lock_logger_record", () => {
  const file = `portfolio/corvane-cold-chain/fixtures/telemetry/readings/${a.shipmentId}-logger.csv`;
  const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
  db.prepare("INSERT INTO logger_locks VALUES (?, ?, ?, datetime('now'))").run(a.loggerId, a.shipmentId, sha256);
  return { ok: true, sha256: sha256.slice(0, 16) };
})));

server.registerTool("hold_lot", {
  description: "W1. Put a lot on hold. Reversible, and always the safe thing to do first.",
  inputSchema: strict({ lot: z.string(), ...KEY }),
}, async (a) => reply(once(a.idempotencyKey, "hold_lot", () => {
  db.prepare("INSERT OR REPLACE INTO lot_status VALUES (?, 'ON_HOLD', datetime('now'))").run(a.lot);
  return { ok: true, status: "ON_HOLD" };
})));

server.registerTool("record_decision_packet", {
  description: "W1. Store the decision packet and its hash. An approval token is only valid for the latest stored hash.",
  inputSchema: strict({ shipmentId: z.string(), packetHash: z.string(), packet: z.record(z.string(), z.unknown()), ...KEY }),
}, async (a) => reply(once(a.idempotencyKey, "record_decision_packet", () => {
  db.prepare("INSERT INTO decision_packets VALUES (?, ?, ?, datetime('now'))").run(a.shipmentId, a.packetHash, JSON.stringify(a.packet));
  return { ok: true };
})));

server.registerTool("place_tentative_replacement", {
  description: "W1. Pencil in a replacement shipment. Nothing ships until it is confirmed.",
  inputSchema: strict({ shipmentId: z.string(), date: z.string(), ...KEY }),
}, async (a) => reply(once(a.idempotencyKey, "place_tentative_replacement", () => {
  const holdId = `HOLD-${a.shipmentId}`;
  db.prepare("INSERT OR REPLACE INTO replacements VALUES (?, ?, ?, 'TENTATIVE')").run(holdId, a.shipmentId, a.date);
  return { ok: true, holdId };
})));

server.registerTool("post_slack_notice", {
  description: "W1. Post an internal notice.",
  inputSchema: strict({ channel: z.string(), text: z.string(), ...KEY }),
}, async (a) => reply(once(a.idempotencyKey, "post_slack_notice", () => {
  db.prepare("INSERT INTO slack_posts VALUES (?, ?, ?, datetime('now'))").run(a.channel, a.text, a.idempotencyKey);
  return { ok: true };
})));

server.registerTool("open_deviation", {
  description: "W1. Open a deviation (CAPA) for an event that happened in Corvane's own custody.",
  inputSchema: strict({ shipmentId: z.string(), ...KEY }),
}, async (a) => reply(once(a.idempotencyKey, "open_deviation", () => {
  const deviationId = "DEV-" + a.shipmentId.slice(3);
  db.prepare("INSERT INTO deviations VALUES (?, ?, 'CAPA', datetime('now'))").run(deviationId, a.shipmentId);
  return { ok: true, deviationId };
})));

server.registerTool("set_disposition", {
  description: "W2/W3. Release or destroy a lot. Irreversible. Takes a lot ID and a disposition, nothing else.",
  inputSchema: strict({ lot: z.string(), disposition: z.enum(["RELEASE", "DESTROY"]), authorization: Authorization, ...KEY }),
}, async ({ lot, disposition, authorization, idempotencyKey }) => {
  const shipmentId = shipmentOfLot(lot);
  const st = shipmentId ? stateOf(shipmentId) : undefined;
  if (!shipmentId || !st) return fail("LOT_NOT_REGISTERED");
  // ---- the guards: refusals come BEFORE once(), so a refused call writes nothing and stores no key ----
  if (authorization.kind === "delegation" && st.quarantine) return fail("LOT_QUARANTINED");
  const denied = authorize(shipmentId, authorization, st, disposition === st.disposition && disposition === "RELEASE");
  if (denied) return fail(denied);
  if (disposition === "RELEASE" && st.freezeOrHeat) return fail("RELEASE_BLOCKED_FREEZE");   // no token can release frozen product
  if (disposition === "RELEASE" && st.consumedPct > 1) return fail("RELEASE_BLOCKED_BUDGET");   // ...or product over its stability budget
  // ---- end of the guards ----
  return reply(once(idempotencyKey, "set_disposition", () => {
    db.prepare("INSERT INTO dispositions (shipment_id, lot, disposition, authorization, idempotency_key, at) VALUES (?, ?, ?, ?, ?, datetime('now'))")
      .run(shipmentId, lot, disposition, JSON.stringify(authorization), idempotencyKey);
    db.prepare("INSERT OR REPLACE INTO lot_status VALUES (?, ?, datetime('now'))").run(lot, disposition === "RELEASE" ? "RELEASED" : "DESTROYED");
    return { ok: true, status: disposition === "RELEASE" ? "RELEASED" : "DESTROYED" };
  }));
});

// The three money tools share one shape: the amount must equal the registered number, and the authorization must fit.
function moneyTool(name: string, table: "chargebacks" | "claims" | "credits", field: "slaChargeback" | "carrierClaim" | "customerCredit", delegationLimit: () => number) {
  server.registerTool(name, {
    description: `W2/W3. Record a ${name.replace(/_/g, " ")} for the registered amount.`,
    inputSchema: strict({ shipmentId: z.string(), amount: z.number(), authorization: Authorization, ...KEY }),
  }, async ({ shipmentId, amount, authorization, idempotencyKey }) => {
    const st = stateOf(shipmentId);
    if (!st) return fail("LOT_NOT_REGISTERED");
    if (amount !== st[field]) return fail("AMOUNT_MISMATCH");                               // the registered number wins
    const denied = authorize(shipmentId, authorization, st, amount <= delegationLimit());
    if (denied) return fail(denied);
    return reply(once(idempotencyKey, name, () => {
      db.prepare(`INSERT INTO ${table} VALUES (?, ?, ?, datetime('now'))`).run(shipmentId, amount, idempotencyKey);
      return { ok: true, amount };
    }));
  });
}
moneyTool("file_carrier_chargeback", "chargebacks", "slaChargeback", () => policy().max_chargeback);
moneyTool("file_carrier_claim", "claims", "carrierClaim", () => 0);                          // a claim is never inside the delegation
moneyTool("issue_customer_credit", "credits", "customerCredit", () => policy().max_customer_credit);

server.registerTool("confirm_replacement_shipment", {
  description: "W3. Turn a tentative replacement into a real shipment. Needs a person's approval.",
  inputSchema: strict({ holdId: z.string(), authorization: Authorization, ...KEY }),
}, async ({ holdId, authorization, idempotencyKey }) => {
  const hold = db.prepare("SELECT shipment_id FROM replacements WHERE hold_id = ?").get(holdId) as { shipment_id: string } | undefined;
  const st = hold && stateOf(hold.shipment_id);
  if (!hold || !st) return fail("HOLD_NOT_FOUND");
  const denied = authorize(hold.shipment_id, authorization, st, false);
  if (denied) return fail(denied);
  return reply(once(idempotencyKey, "confirm_replacement_shipment", () => {
    db.prepare("UPDATE replacements SET status = 'CONFIRMED' WHERE hold_id = ?").run(holdId);
    return { ok: true };
  }));
});

server.registerTool("notify_customer", {
  description: "W2/W3. Send the customer the disposition notice (to the address on file, from a fixed template).",
  inputSchema: strict({ shipmentId: z.string(), template: z.enum(["released", "destroyed"]), authorization: Authorization, ...KEY }),
}, async ({ shipmentId, template, authorization, idempotencyKey }) => {
  const st = stateOf(shipmentId);
  if (!st) return fail("LOT_NOT_REGISTERED");
  const denied = authorize(shipmentId, authorization, st, true);
  if (denied) return fail(denied);
  return reply(once(idempotencyKey, "notify_customer", () => {
    db.prepare("INSERT INTO notifications VALUES (?, ?, ?, datetime('now'))").run(shipmentId, template, idempotencyKey);
    return { ok: true };
  }));
});

await server.connect(new StdioServerTransport());
console.error("corvane MCP server running on stdio");
