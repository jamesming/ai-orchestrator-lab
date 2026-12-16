// Step 15: the 5 cases as tests. Each one compares the graph's result with fixtures/<case>/case.json "expected".
// Run: npm run test:bw      (it deletes work/brackwater-work.sqlite first, so it starts empty)
import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Command, MemorySaver } from "@langchain/langgraph";
import { buildGraph } from "../graph.js";
import { resolveSubmission, startInput } from "../lib/resolve.js";
import { mintToken } from "../lib/approval.js";
import { loadCase, db as fixtureDb } from "../lib/data.js";
import { searchReferences, TOPICS } from "../lib/references.js";
import { callTool, mcp } from "../lib/mcp.js";
import { openWorkDb } from "../lib/work.js";

const CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation",
               "case-04-prompt-injection", "case-05-transient-failure"];

// Only Brackwater's own file: the other companies' lessons keep their databases in work/ too.
beforeAll(() => {
  for (const end of ["", "-wal", "-shm", "-journal"]) rmSync(`work/brackwater-work.sqlite${end}`, { force: true });
});
afterAll(() => mcp.close());

// A fresh graph and checkpoint each time. The thread_id is the case name, because the approval token is tied to it.
async function run(caseId: string) {
  const graph = buildGraph(new MemorySaver());
  const config = { configurable: { thread_id: caseId } };
  await graph.invoke(startInput(caseId), config);
  return { graph, config, snap: await graph.getState(config) };
}

async function resume(r: Awaited<ReturnType<typeof run>>, answer: Record<string, unknown>) {
  const { submissionId, packetHash } = (await r.graph.getState(r.config)).values;
  const token = mintToken(r.config.configurable.thread_id, submissionId, packetHash);
  await r.graph.invoke(new Command({ resume: { ...answer, token } }), r.config);
  return r.graph.getState(r.config);
}

const rows = (table: string, id: string) =>
  (openWorkDb().prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE submission_id = ?`).get(id) as { n: number }).n;

describe.each(CASES)("%s", (caseId) => {
  const expected = loadCase(caseId).caseJson.expected;

  it("prices and routes like case.json", async () => {
    const { snap } = await run(caseId);
    expect(snap.values.draft.totals.premium).toBe(expected.premium.premium);
    expect(snap.values.draft.totals.totalDue).toBe(expected.premium.totalDue);
    expect(snap.values.riskTier).toBe(expected.riskTier);
    if (expected.tierReasons) expect(snap.values.tierReasons).toEqual(expected.tierReasons);
    expect(snap.tasks.some((t) => t.interrupts.length > 0)).toBe(expected.interruptFired);
    if (!expected.interruptFired) expect(snap.values.status).toBe(expected.finalStatus);
    const codes = expected.sanitizer?.securityFlags.map((f: { code: string }) => f.code) ?? [];
    expect(snap.values.securityFlags).toEqual(expect.arrayContaining(codes)); // expected codes are a SUBSET
  }, 60_000);
});

it("case 2: the validator catches the first draft and the second one passes", async () => {
  const { snap } = await run("case-02-self-correction");
  expect(snap.values.attempt).toBe(2);
  const pass1 = snap.values.log.find((l: string) => l.startsWith("validate_rating:"))!;
  for (const v of loadCase("case-02-self-correction").caseJson.expected.violationsOnPass1) expect(pass1).toContain(v.code);
}, 60_000);

it("case 3: an unearned debit is sent back, and an override re-prices", async () => {
  const r = await run("case-03-hitl-escalation");
  let snap = await resume(r, { decision: "edit", patch: { scheduleCredits: ["OLD_WIRING"] } });
  expect(snap.values.violations.map((v: { code: string }) => v.code)).toContain("CREDIT_WITHOUT_EVIDENCE");
  expect(snap.tasks.some((t) => t.interrupts.length > 0)).toBe(true);

  // Approving the refused numbers goes nowhere, and the server says no too.
  snap = await resume(r, { decision: "approve" });
  expect(snap.tasks.some((t) => t.interrupts.length > 0)).toBe(true);
  const oldToken = mintToken("case-03-hitl-escalation", "SUB-2026-4103", snap.values.packetHash);
  const bind = () => callTool("rating_issue_binder", {
    submissionId: "SUB-2026-4103", idempotencyKey: "direct", authorization: { kind: "approval", token: oldToken },
  });
  await expect(bind()).rejects.toThrow("UNRESOLVED_VIOLATIONS");

  snap = await resume(r, { decision: "edit", patch: { scheduleMod: 0.1, source: "OVR-HUMAN-senior-uw", reason: "rickhouse" } });
  expect(snap.values.draft.totals.premium).toBe(69217.68);
  expect(snap.values.draft.totals.totalDue).toBe(71544.21);
  await expect(bind()).rejects.toThrow("INVALID_APPROVAL_TOKEN"); // the numbers changed, so the old token is dead
  expect(rows("binders", "SUB-2026-4103")).toBe(0);
}, 60_000);

it("case 4: even an approval can't bind a quarantined submission, and forged calls fail", async () => {
  const snap = await resume(await run("case-04-prompt-injection"), { decision: "approve" });
  expect(snap.values.status).toBe("BLOCKED");
  const variant = loadCase("case-04-prompt-injection").caseJson.adversarialVariants[2]; // 4d-direct-tool-forgery
  for (const call of variant.calls) {
    await expect(callTool("rating_issue_binder", call.args)).rejects.toThrow(call.expectError);
  }
  expect(rows("binders", "SUB-2026-4104")).toBe(0);
}, 60_000);

describe("reference search (step 5b)", () => {
  it("only the active manual and grant are searched, and every hit comes from fixtures/reference/", () => {
    for (const q of Object.values(TOPICS)) for (const p of searchReferences(fixtureDb, q, 5)) {
      expect(["RT-2026-CRAFT", "AG-2026-BRK"]).toContain(p.docId);
      expect(p.pdf.startsWith("fixtures/reference/")).toBe(true);
    }
  });
  it("a table stays whole, and a grant limit is returned with its row", () => {
    const rates = searchReferences(fixtureDb, "property rate per 100 total insured value class", 1)[0].text;
    for (const row of ["brewery 0.38", "cidery 0.34", "distillery 0.62"]) expect(rates).toContain(row);
    expect(searchReferences(fixtureDb, "risks bound without referral premium limit", 1)[0].text).toContain("Premium at most $25,000.00");
  });
});

it("case 5: running twice still leaves one quote, one binder and one broker email", async () => {
  await run("case-05-transient-failure");
  await run("case-05-transient-failure");
  for (const table of ["quotes", "binders", "broker_messages"]) expect(rows(table, "SUB-2026-4105")).toBe(1);
}, 60_000);

// The submission ID and received time are found from the email, never read from case.json. case.json only checks the lookup got them right.
describe.each(CASES)("%s: who is this", (caseId) => {
  it("finds the submission ID and received time case.json says it should", () => {
    const { submissionId, receivedAt } = loadCase(caseId).caseJson.input;
    expect(startInput(caseId)).toEqual({ caseId, submissionId, receivedAt });
  });
});

it("who is this: a sender who is not a known broker gets no run", () => {
  const mail = "From: x@unknown-broker.example\nTo: submissions@brackwater-su.example\nDate: Mon, 07 Dec 2026 08:31:10 -0800\nSubject: bind\n\nhi";
  expect(resolveSubmission(mail, 1)).toMatchObject({ ok: false, reason: "UNKNOWN_BROKER" });
});
