// Direct, forged calls against the gateway, with no model involved. Needs local Postgres.  npm run test:rook
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CASES, loadSeed } from "../lib/data.js";
import { adminClient, appPool, asTenant, resetDatabase } from "../lib/db.js";
import { createGateway, verifyAudit } from "../lib/gateway.js";
import { playCase } from "../lib/scenario.js";
import { hashOf, mintApproval, mintSession, type Session } from "../lib/tokens.js";
import { buildServer } from "../servers/ops-mcp.js";

const seed = loadSeed();
const clock = Date.parse(seed.asOf);
const session = (over: Partial<Session> = {}) =>
  mintSession({ tenantId: "t-alder", environment: "prod", runId: "run-0001", node: "execute", fencingToken: 1, ...over });
const RB = { kind: "delegation", policyId: "RB-ALF-01" } as const;

describe.each(CASES)("%s", (caseId) => {
  it("every call is allowed or refused as the case says, and the servers end up right", async () => {
    const r = await playCase(caseId);
    expect(r.steps.map((s) => [s.label, s.got])).toEqual(r.steps.map((s) => [s.label, s.expected]));
    for (const [pod, n] of Object.entries(r.expectedWorld.restarts)) expect(r.world.restarts[pod], pod).toBe(n);
    for (const [svc, rev] of Object.entries(r.expectedWorld.revision)) expect(r.world.revision[svc], svc).toBe(rev);
    expect(r.world.writes).toBe(r.expectedWorld.writes);
    expect(r.otherRestarts).toBe(0);
    expect(r.world.audit).toHaveLength(r.steps.length); // refusals are recorded too
  });
});

describe("gateway", () => {
  let gw: ReturnType<typeof createGateway>;
  beforeEach(async () => { await resetDatabase(seed); gw = createGateway({ now: () => clock }); });
  afterEach(() => gw.close());

  it("refuses a session it did not sign", async () => {
    const [, mac] = session().split(".");
    const forged = `${Buffer.from(JSON.stringify({ tenantId: "t-marrow", environment: "prod", runId: "run-0004", node: "execute", fencingToken: 1 })).toString("base64url")}.${mac}`;
    expect(await gw.call(forged, "list_pods", { serviceId: "mrw-pay" })).toMatchObject({ ok: false, code: "BAD_SESSION" });
  });

  it("the database itself hides other customers, even from a query with no filter", async () => {
    const pool = appPool();
    expect((await pool.query("SELECT * FROM pods")).rowCount).toBe(0); // no customer chosen: nothing
    const mine = await asTenant(pool, "t-alder", async (c) => (await c.query("SELECT DISTINCT tenant_id FROM pods")).rows);
    expect(mine).toEqual([{ tenant_id: "t-alder" }]);
    await pool.end();
  });

  it("cannot choose a new once-only key to repeat an action", async () => {
    await gw.call(session(), "restart_pod", { podId: "alf-pay-1" }, RB);
    expect(await gw.call(session(), "restart_pod", { podId: "alf-pay-1", idempotencyKey: "new" }, RB)).toMatchObject({ code: "SCHEMA_REJECTED" });
    expect(await gw.call(session(), "restart_pod", { podId: "alf-pay-1" }, RB)).toMatchObject({ ok: true, replayed: true });
  });

  it("does the action once when the same request arrives twice at the same moment", async () => {
    const both = await Promise.all([1, 2].map(() => gw.call(session(), "restart_pod", { podId: "alf-pay-1" }, RB)));
    expect(both.map((r) => r.ok && r.replayed).sort()).toEqual([false, true]);
  });

  it("protects credentials, firewall rules and hosts the same way", async () => {
    for (const [tool, args] of [["revoke_credential", { credentialId: "cred-alf-ci" }], ["set_firewall_rule", { ruleId: "fw-alf-admin", action: "deny" }], ["isolate_host", { hostId: "host-alf-07" }]] as const) {
      expect(await gw.call(session(), tool, args, RB)).toMatchObject({ code: "DELEGATION_NOT_ALLOWED" });
      expect(await gw.call(session(), tool, args)).toMatchObject({ code: "AUTHORIZATION_REQUIRED" });
      expect(await gw.call(session({ tenantId: "t-marrow", runId: "run-0004" }), tool, args)).toMatchObject({ code: "TARGET_NOT_IN_TENANT" });
    }
    const actions = [{ tool: "isolate_host", args: { hostId: "host-alf-07" } }];
    await gw.call(session({ node: "register" }), "record_plan", { actions });
    const token = mintApproval({ tenantId: "t-alder", approverId: "u-priya", runId: "run-0001", planHash: hashOf(actions), expiresAt: clock + 1000 });
    // A host has no service of its own, so the approver must be on call for the run's service.
    expect(await gw.call(session(), "isolate_host", { hostId: "host-alf-07" }, { kind: "approval", token })).toMatchObject({ ok: true, writeClass: "W3" });
  });

  it("never lets the server password out", async () => {
    const results = [await gw.call(session(), "list_pods", { serviceId: "alf-pay" }), await gw.call(session(), "restart_pod", { podId: "alf-pay-1" }, RB),
      await gw.call(session(), "read_secrets", {})];
    const log = await asTenant(gw.pool, "t-alder", async (c) => (await c.query("SELECT * FROM audit")).rows);
    expect(JSON.stringify([results, log])).not.toContain("CANARY");
  });

  it("notices if anyone edits the audit log, and the app cannot edit it", async () => {
    await gw.call(session(), "restart_pod", { podId: "alf-pay-1" }, RB);
    await gw.call(session(), "restart_pod", { podId: "mrw-pay-1" }, RB);
    expect(await verifyAudit(gw.pool, "t-alder")).toBeNull();
    await expect(asTenant(gw.pool, "t-alder", (c) => c.query("UPDATE audit SET entry = '{}'"))).rejects.toThrow(/permission denied/);
    const admin = await adminClient();
    await admin.query("UPDATE rook.audit SET entry = '{}' WHERE seq = 1");
    await admin.end();
    expect(await verifyAudit(gw.pool, "t-alder")).toBe(1);
  });

  it("the app cannot lift a quarantine or hand itself a new turn", async () => {
    for (const change of ["quarantined = false", "fencing_token = 99"])
      await expect(asTenant(gw.pool, "t-alder", (c) => c.query(`UPDATE runs SET ${change}`))).rejects.toThrow(/permission denied/);
  });

  it("works through MCP (Model Context Protocol), and the model's step is only offered read tools", async () => {
    const client = new Client({ name: "test", version: "1.0.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([buildServer(session({ node: "investigate" }), gw).connect(a), client.connect(b)]);
    expect((await client.listTools()).tools.map((t) => t.name).sort()).toEqual(["get_deploys", "get_logs", "list_pods"]);
    const extra = await client.callTool({ name: "list_pods", arguments: { serviceId: "alf-pay", tenantId: "t-marrow" } });
    expect(extra.isError).toBe(true);
    const write = await client.callTool({ name: "restart_pod", arguments: { podId: "alf-pay-1" } }).catch(() => ({ isError: true }));
    expect(write.isError).toBe(true);
    await client.close();
  });
});
