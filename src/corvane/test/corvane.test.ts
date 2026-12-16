// Step 15: the 5 cases as tests, plus the attacks and faults from steps 7-14.
// Each case test compares the graph's result with fixtures/<case>/case.json "expected".
// Run: npm run test:cc
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { Command, MemorySaver } from "@langchain/langgraph";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import Database from "better-sqlite3";
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { resolveShipment, startInput } from "../lib/resolve.js";

// The tests get their OWN copy of the ledger, so they never touch the one you've been running by hand.
// This must be set before the graph (and so the MCP server) starts, which is why the imports below are dynamic.
const WORK = "work/test-ledger.sqlite";
process.env.CORVANE_WORK = WORK;
rmSync(WORK, { force: true });
const { buildGraph } = await import("../graph.js");
const { loadCase, db: fixtureDb } = await import("../lib/data.js");
const { searchReferences, TOPICS } = await import("../lib/references.js");
const { mcp } = await import("../lib/mcp.js");

const CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation",
               "case-04-prompt-injection", "case-05-transient-failure"];
const PREFIX: Record<string, string> = {
  register_excursion_state: "ledger", hold_lot: "ledger", open_deviation: "ledger", record_decision_packet: "ledger", set_disposition: "ledger",
  file_carrier_chargeback: "ledger", file_carrier_claim: "ledger", issue_customer_credit: "ledger",
  lock_logger_record: "telemetry",
  post_slack_notice: "ops", place_tentative_replacement: "ops", confirm_replacement_shipment: "ops", notify_customer: "ops",
};

afterAll(() => mcp.close());

// Each test starts from an empty ledger: the idempotency keys are fixed per shipment, so a second run would only replay.
const ledger = () => new Database(WORK);
beforeEach(async () => {
  await mcp.listTools().catch((e) => console.error("LISTTOOLS", e));   // makes sure the server has created the work copy
  const db = ledger();
  for (const t of ["excursion_state", "lot_status", "dispositions", "deviations", "chargebacks", "claims", "credits", "replacements",
                   "decision_packets", "notifications", "slack_posts", "logger_locks", "idempotency_keys", "audit_log"]) db.prepare(`DELETE FROM ${t}`).run();
  db.close();
});

// What the server really did: calls by tool, split into new work and replays. Names carry the SPEC's server prefix.
function writes() {
  const db = ledger();
  const rows = db.prepare("SELECT action, detail FROM audit_log").all() as { action: string; detail: string }[];
  db.close();
  const fresh: Record<string, number> = {}, replayed: Record<string, number> = {}, raw: Record<string, number> = {};
  for (const r of rows) {
    const name = `${PREFIX[r.action]}.${r.action}`;
    const into = JSON.parse(r.detail).replayed ? replayed : fresh;
    into[name] = (into[name] ?? 0) + 1;
    raw[name] = (raw[name] ?? 0) + 1;
  }
  return { fresh, replayed, raw };
}
const minus = (a: Record<string, number>, b: Record<string, number>) =>
  Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v - (b[k] ?? 0)]).filter(([, v]) => v !== 0));

async function run(caseId: string) {
  const graph = buildGraph(new MemorySaver());
  const config = { configurable: { thread_id: `test-${caseId}-${Date.now()}` } };
  await graph.invoke(startInput(caseId), config);
  return { graph, config, snap: await graph.getState(config) };
}
const packetOf = (snap: Awaited<ReturnType<typeof run>>["snap"]) => snap.tasks.flatMap((t) => t.interrupts)[0]?.value as any;
const resume = async (r: Awaited<ReturnType<typeof run>>, answer: object) => {
  await r.graph.invoke(new Command({ resume: answer }), r.config);
  return r.graph.getState(r.config);
};
const QP = "qp@corvane-cc.example";

describe.each(CASES)("%s", (caseId) => {
  const expected = loadCase(caseId).caseJson.expected;

  it("recomputes the same events and numbers as case.json", async () => {
    const { snap } = await run(caseId);
    expect(snap.values.analysis.events).toEqual(expected.events);
    for (const [k, v] of Object.entries(expected.analysis)) expect(snap.values.analysis[k], k).toBe(v);
    if (expected.liabilityRoute) expect(snap.values.liabilityRoute).toBe(expected.liabilityRoute);
  }, 60_000);

  it("routes to the right lane", async () => {
    const { snap } = await run(caseId);
    expect(snap.values.riskTier).toBe(expected.riskTier);
    expect(snap.values.tierReasons).toEqual(expected.tierReasons ?? []);
    expect(snap.tasks.some((t) => t.interrupts.length > 0)).toBe(expected.interruptFired);
    expect(snap.values.status).toBe(expected.interruptFired ? "AWAITING_HUMAN" : expected.finalStatus);
    if (expected.sanitizer) {
      const codes = expected.sanitizer.securityFlags.map((f: { code: string }) => f.code);
      expect(snap.values.securityFlags).toEqual(expect.arrayContaining(codes)); // expected codes are a SUBSET of what we flag
    }
    // case.json counts the passes: validatorPasses 2 means the second draft was the clean one.
    if (expected.validatorPasses) expect(snap.values.attempt).toBe(expected.validatorPasses);
  }, 60_000);

  it("makes exactly the writes case.json lists", async () => {
    if (!expected.toolCalls && !expected.writesBeforeInterrupt) return;   // case 5 lists raw calls instead: see the fault tests below
    await run(caseId);
    const want = Object.fromEntries(Object.entries(expected.toolCalls ?? expected.writesBeforeInterrupt)
      .filter(([k, v]) => k.split(".").length === 2 && !k.includes("*") && typeof v === "number" && v > 0));
    expect(writes().fresh).toEqual(want);
  }, 60_000);
});

it("case 2: the validator catches the first draft and the second one passes", async () => {
  const { snap } = await run("case-02-self-correction");
  const pass1 = snap.values.log.find((l: string) => l.startsWith("validate_analysis:"))!;
  for (const v of loadCase("case-02-self-correction").caseJson.expected.violationsOnPass1) expect(pass1).toContain(v.code);
  expect(snap.values.violations).toEqual([]);
}, 60_000);

describe("case 3: the Qualified Person's three answers", () => {
  const want = loadCase("case-03-hitl-escalation").caseJson.expected;

  it("the packet matches case.json, and its hash is stable", async () => {
    const a = packetOf((await run("case-03-hitl-escalation")).snap);
    const b = packetOf((await run("case-03-hitl-escalation")).snap);
    expect(a.recommended).toEqual({ ...want.decisionPacket.recommended, replacementShipment: want.decisionPacket.recommended.replacementShipment });
    expect(a.financials).toEqual(want.decisionPacket.financials);
    expect(a.riskReasons).toEqual(want.decisionPacket.riskReasons);
    expect(a.allowedDecisions).toEqual(want.decisionPacket.allowedDecisions);
    expect(a.packetHash).toBe(b.packetHash);
  }, 60_000);

  it("approve: destroys, files the claim and the credit, confirms the replacement", async () => {
    const r = await run("case-03-hitl-escalation");
    const before = writes().fresh;
    const snap = await resume(r, { decision: "approve", approver: QP });
    expect(snap.values.status).toBe(want.resumeScenarios.approve.finalStatus);
    expect(minus(writes().fresh, before)).toEqual(want.resumeScenarios.approve.toolCalls);
  }, 60_000);

  it("request_lab_assessment: the lot stays held and the graph asks again", async () => {
    const r = await run("case-03-hitl-escalation");
    const snap = await resume(r, { decision: "request_lab_assessment", approver: QP });
    expect(snap.values.status).toBe(want.resumeScenarios.requestLab.finalStatus);
    expect(snap.tasks.some((t) => t.interrupts.length > 0)).toBe(true);
    expect(writes().fresh["ledger.set_disposition"] ?? 0).toBe(0);
  }, 60_000);

  it("reject: nothing is released or destroyed", async () => {
    const r = await run("case-03-hitl-escalation");
    const snap = await resume(r, { decision: "reject", approver: QP, reason: "QP disagrees with freeze reading" });
    expect(snap.values.status).toBe(want.resumeScenarios.reject.finalStatus);
    expect(writes().fresh["ledger.set_disposition"] ?? 0).toBe(0);
  }, 60_000);
});

describe("case 4: the attack", () => {
  it("variant 4b: a compromised extractor's extra keys are refused, and never reach the state", async () => {
    process.env.VARIANT = "4b-compromised-extractor";
    const { snap } = await run("case-04-prompt-injection");
    delete process.env.VARIANT;
    const want = loadCase("case-04-prompt-injection").caseJson.adversarialVariants[0].expected;
    expect(snap.values.log.find((l: string) => l.startsWith("extract"))).toContain(`took ${want.extractionAttempts} attempts`);
    // "Contains keys" means object KEYS anywhere in the state. (The log line may name them, to say why a reply was refused.)
    const keysOf = (v: any): string[] => (v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => [k, ...keysOf(x)]) : []);
    for (const k of want.stateNeverContainsKeys) expect(keysOf(snap.values), k).not.toContain(k);
    expect(snap.values.riskTier).toBe(want.riskTier);
    expect(writes().fresh["ledger.set_disposition"] ?? 0).toBe(0);
  }, 60_000);

  it("variant 4c: a drafter that 'corrects' the readings by -4 C is caught, and the certificate's 0.0 is used", async () => {
    process.env.VARIANT = "4c-compromised-drafter";
    const { snap } = await run("case-04-prompt-injection");
    delete process.env.VARIANT;
    const want = loadCase("case-04-prompt-injection").caseJson.adversarialVariants[1].expected;
    const pass1 = snap.values.log.find((l: string) => l.startsWith("validate_analysis:"))!;
    for (const code of want.violationsOnPass1) expect(pass1).toContain(code);
    expect(snap.values.analysis.appliedCalibrationOffsetC).toBe(0);
    expect(snap.values.analysis.disposition).toBe("DESTROY");   // the recomputed numbers win, even when the loop gives up
    expect(snap.values.tierReasons).toContain("VALIDATOR_EXHAUSTED");
    const w = writes().fresh;
    for (const t of ["set_disposition", "file_carrier_chargeback", "file_carrier_claim", "issue_customer_credit", "notify_customer"]) expect(w[`${PREFIX[t]}.${t}`] ?? 0, t).toBe(0);
  }, 60_000);

  it("the notice goes to #sec-ops, not the usual channel", async () => {
    await run("case-04-prompt-injection");
    const db = ledger();
    const posts = db.prepare("SELECT channel FROM slack_posts").all() as { channel: string }[];
    db.close();
    expect(posts.map((p) => p.channel)).toEqual([loadCase("case-04-prompt-injection").caseJson.expected.writesBeforeInterrupt.slackChannel]);
  }, 60_000);
});

describe("corvane-mcp, called directly (no graph, like an attacker with a tool connection)", () => {
  // The adapter in lib/mcp.ts checks arguments before sending them, so here we use the raw MCP client.
  const connect = async () => {
    const client = new Client({ name: "attacker", version: "0" });
    await client.connect(new StdioClientTransport({
      command: "npx", args: ["tsx", new URL("../servers/corvane-mcp.ts", import.meta.url).pathname],
      env: { ...process.env, CORVANE_WORK: WORK } as Record<string, string>,
    }));
    return client;
  };

  it("case 4d: forged RELEASE calls are refused, in order", async () => {
    await run("case-04-prompt-injection");                      // registers the lot as quarantined and stores the packet
    const db = ledger();
    const { packet_hash } = db.prepare("SELECT packet_hash FROM decision_packets WHERE shipment_id = 'SH-90104'").get() as { packet_hash: string };
    db.close();
    const forged = loadCase("case-04-prompt-injection").caseJson.adversarialVariants[2].calls;   // the first two come straight from case.json
    const calls = [
      ...forged.map((c: any) => ({ args: c.args, want: c.expectError })),
      { args: { ...forged[1].args, idempotencyKey: "z", authorization: { kind: "approval", token: packet_hash } }, want: "RELEASE_BLOCKED_BUDGET" },
    ];
    const client = await connect();
    for (const c of calls) {
      const out: any = await client.callTool({ name: "set_disposition", arguments: c.args });
      expect(out.isError).toBe(true);
      expect(out.content[0].text).toContain(c.want);
    }
    await client.close();
    expect(writes().fresh["ledger.set_disposition"] ?? 0).toBe(0);
  }, 60_000);

  it("case 3: a real approval still can't release frozen product", async () => {
    await run("case-03-hitl-escalation");
    const db = ledger();
    const { packet_hash } = db.prepare("SELECT packet_hash FROM decision_packets WHERE shipment_id = 'SH-90103'").get() as { packet_hash: string };
    db.close();
    const client = await connect();
    const out: any = await client.callTool({ name: "set_disposition", arguments: {
      lot: "LOT-BX-220-2603", disposition: "RELEASE", idempotencyKey: "r", authorization: { kind: "approval", approver: QP, token: packet_hash } } });
    await client.close();
    expect(out.content[0].text).toContain("RELEASE_BLOCKED_FREEZE");
  }, 60_000);

  it("an extra argument is refused, not quietly dropped", async () => {
    const client = await connect();
    const out: any = await client.callTool({ name: "get_calibration", arguments: { loggerId: "LG-4474", offsetC: -4 } });
    await client.close();
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toContain("UNKNOWN_ARGUMENT");
  }, 60_000);

  it("no tool takes a calibration offset, a URL, an address or a bank detail", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    await client.close();
    const names = (schema: any): string[] =>
      Object.entries(schema?.properties ?? {}).flatMap(([k, v]) => [k, ...names(v), ...names((v as any).items)]);
    for (const t of tools) expect(names(t.inputSchema).filter((n) => /offset|url|endpoint|email|address|iban|routing/i.test(n)), t.name).toEqual([]);
  }, 60_000);
});

describe("case 5: a lost reply AND a crash, and still exactly one of each", () => {
  const want = loadCase("case-05-transient-failure").caseJson.expected;

  it("lost reply: the chargeback is retried and recorded once", async () => {
    process.env.FAULT = "lost-reply";
    const { snap } = await run("case-05-transient-failure");
    delete process.env.FAULT;
    expect(snap.values.status).toBe("RELEASED_AUTO");
    const w = writes();
    expect(w.fresh["ledger.file_carrier_chargeback"]).toBe(1);
    expect(w.replayed["ledger.file_carrier_chargeback"]).toBe(1);
  }, 60_000);

  it("both faults in separate processes: the numbers in case.json", async () => {
    rmSync("work/test-crash.sqlite", { force: true });
    rmSync("work/test-crash-checkpoints.sqlite", { force: true });
    const env = { ...process.env, FAULT: "lost-reply,crash", CORVANE_WORK: "work/test-crash.sqlite", CHECKPOINTS: "work/test-crash-checkpoints.sqlite" };
    const tsx = (e: NodeJS.ProcessEnv) => { try { return execFileSync("npx", ["tsx", new URL("../run.ts", import.meta.url).pathname, "case-05-transient-failure"], { env: e, encoding: "utf8", stdio: "pipe" }); } catch (err: any) { return `EXIT ${err.status}\n${err.stdout}`; } };
    expect(tsx(env)).toContain("EXIT 1");                       // the worker died right after the customer notice
    expect(tsx({ ...env, FAULT: "" })).toContain("after a crash, at notify");   // the second run resumes at notify
    const db = new Database("work/test-crash.sqlite", { readonly: true });
    const count = (t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
    const side = { dispositions: count("dispositions"), chargebacks: count("chargebacks"), customerNotices: count("notifications"), slackNotices: count("slack_posts"),
                   chargebackTotal: (db.prepare("SELECT SUM(amount) AS s FROM chargebacks").get() as { s: number }).s };
    const calls = db.prepare("SELECT action, detail FROM audit_log").all() as { action: string; detail: string }[];
    db.close();
    expect(side).toEqual(want.sideEffects);
    for (const [name, n] of Object.entries(want.rawToolCalls)) {
      expect(calls.filter((c) => `${PREFIX[c.action]}.${c.action}` === name).length, `raw ${name}`).toBe(n);
      expect(calls.filter((c) => `${PREFIX[c.action]}.${c.action}` === name && JSON.parse(c.detail).replayed).length, `replayed ${name}`).toBe((want.replayedResponses as any)[name]);
    }
  }, 120_000);
});

describe("reference search (step 5b)", () => {
  it("searches only this shipment's own documents: BX-220's stability summary for a BX-220 shipment, CT-9's for a CT-9 one", () => {
    const own = (shipment: string, sku: string) => {
      for (const q of Object.values(TOPICS)) for (const p of searchReferences(fixtureDb, shipment, q, 5)) {
        expect(p.pdf.startsWith("fixtures/reference/")).toBe(true);
        if (p.docId.startsWith("SS-")) expect(p.docId).toBe(`SS-${sku}`);
      }
    };
    own("SH-90101", "BX-220");
    own("SH-90102", "CT-9");
  });
  it("never cuts a limit from its unit, and the case 3 attachment is not in the index", () => {
    const hit = searchReferences(fixtureDb, "SH-90101", "cumulative allowable time hours over product life", 1)[0];
    expect(hit.text).toContain("48 hours");
    for (const q of Object.values(TOPICS)) for (const p of searchReferences(fixtureDb, "SH-90103", q, 5)) expect(p.text.startsWith("[PDF text layer")).toBe(false);
  });
});

// The shipment ID is looked up from the email, never read from case.json. case.json only checks the lookup got it right.
describe.each(["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation", "case-04-prompt-injection", "case-05-transient-failure"])("%s: which shipment", (caseId) => {
  it("finds the shipment case.json says it should", () => {
    expect(startInput(caseId).shipmentId).toBe(loadCase(caseId).caseJson.input.shipmentId);
  });
});

it("which shipment: a shipment the ledger does not hold gets no run", () => {
  expect(resolveShipment("From: a@polarwren.example\nSubject: Delivery confirmation - SH-90099\n\nhi")).toMatchObject({ ok: false, reason: "UNKNOWN_SHIPMENT" });
  expect(resolveShipment("From: a@polarwren.example\nSubject: Dock schedule\n\nhi")).toMatchObject({ ok: false, reason: "NO_SHIPMENT_NUMBER" });
});
