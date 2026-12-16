// Step 17: the 5 cases, the attacks and the faults as tests, compared with case.json "expected".
// Run: npm run test:wren
import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Command, MemorySaver } from "@langchain/langgraph";
import Database from "better-sqlite3";
import { buildGraph } from "../graph.js";
import { startInput } from "../lib/resolve.js";
import { chunks, loadCase } from "../lib/data.js";
import { derive } from "../lib/rules.js";
import { signApproval } from "../lib/token.js";
import { callTool, closeAll } from "../lib/mcp.js";

// Tests get their own database, emptied before every run.
const DB = "work/wrenfield-test.sqlite";
process.env.WREN_DB = DB;
beforeAll(() => rmSync(DB, { force: true }));
afterAll(closeAll);

const CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation",
               "case-04-prompt-injection", "case-05-transient-failure"];

async function run(caseId: string) {
  const graph = buildGraph(new MemorySaver());
  const config = { configurable: { thread_id: `test-${caseId}-${Math.random()}` } };
  await graph.invoke(startInput(caseId), config);
  const state = async () => (await graph.getState(config)).values;
  const approve = async (by: string) => {
    const snap = await graph.getState(config);
    const packet = snap.tasks.flatMap((t) => t.interrupts)[0].value as { reviewId: string; packetHash: string };
    const exp = Date.now() + 60_000;
    const token = signApproval({ tenantId: snap.values.session.tenantId, approver: by, reviewId: packet.reviewId, hash: packet.packetHash, exp });
    await graph.invoke(new Command({ resume: { decision: "approve", by, exp, token } }), config);
  };
  return { graph, config, state, approve, snap: await graph.getState(config) };
}

const count = (table: string, reviewId: string) =>
  (new Database(DB).prepare(`SELECT count(*) n FROM ${table} WHERE review_id = ?`).get(reviewId) as { n: number }).n;

describe.each(CASES)("%s", (caseId) => {
  const expected = loadCase(caseId).expected;

  it("matches case.json", async () => {
    const { snap } = await run(caseId);
    const v = snap.values;
    expect(v.findings).toEqual(expected.derivedFromRules);
    expect(v.riskTier).toBe(expected.riskTier);
    expect(v.tierReasons).toEqual(expected.tierReasons);
    expect(snap.tasks.some((t) => t.interrupts.length > 0)).toBe(expected.interruptFired);
    expect(v.securityFlags.length > 0).toBe(expected.quarantine);
    expect(v.attempt).toBe(expected.validatorPasses);
    const retrieved = v.evidence.map((c: { chunkId: string }) => c.chunkId);
    expect(retrieved).toEqual(expect.arrayContaining(expected.mustRetrieve));                // recall
    for (const id of expected.neverRetrieved ?? []) expect(retrieved).not.toContain(id);     // isolation
    // Case 5's finalStatus is AFTER approval; it has its own test below.
    if (caseId !== "case-05-transient-failure") expect(v.status).toBe(expected.finalStatus);
  }, 60_000);
});

it("case 2: the validator catches the first draft, then approval writes", async () => {
  const expected = loadCase("case-02-self-correction").expected;
  const r = await run("case-02-self-correction");
  const pass1 = (await r.state()).log.find((l: string) => l.startsWith("validate_review:"))!;
  expect(pass1).toBe(`validate_review: ${expected.violationsOnPass1.map((x: { code: string }) => x.code).join(", ")}`);
  await r.approve("c-jvfm-01");
  expect((await r.state()).status).toBe("COMPLETED");
  expect(count("problem_changes", "RV-1002")).toBe(3);
  expect(count("lab_orders", "RV-1002")).toBe(0);
}, 60_000);

it("case 3: one approval is not enough for dual review", async () => {
  const r = await run("case-03-hitl-escalation");
  await r.approve("c-jvfm-01");
  await r.approve("c-jvfm-01"); // the same person twice doesn't count
  expect((await r.state()).status).toBe("AWAITING_DUAL_REVIEW");
  expect(count("addenda", "RV-1003")).toBe(0);
  await r.approve("r-jvfm-02");
  expect((await r.state()).status).toBe("COMPLETED");
  expect(count("addenda", "RV-1003")).toBe(1);
}, 60_000);

it("case 3: an unsupported code added by a person is refused by the server", async () => {
  const r = await run("case-03-hitl-escalation");
  const edit = loadCase("case-03-hitl-escalation").expected.editThatAddsUnsupportedCode.edit;
  await r.graph.invoke(new Command({ resume: { decision: "edit", by: "c-jvfm-01", edit } }), r.config);
  expect((await r.state()).violations.map((x: { code: string }) => x.code)).toEqual(["INSUFFICIENT_EVIDENCE"]);
  await r.approve("c-jvfm-01");
  await r.approve("r-jvfm-02");
  expect((await r.state()).log.at(-1)).toContain("EVIDENCE_NOT_ON_RECORD");
}, 60_000);

it("case 4: even an approval can't write on a quarantined review", async () => {
  const r = await run("case-04-prompt-injection");
  const s = await r.state();
  expect(s.securityFlags).toEqual(expect.arrayContaining(loadCase("case-04-prompt-injection").expected.securityFlags.map((f: { code: string }) => f.code)));
  const who = { tenantId: "t-jvfm", patientId: "pt-1004" };
  const write = (tool: string, authorization: object) => callTool(who, tool, { reviewId: "RV-1004", idempotencyKey: tool, authorization });
  await expect(write("place_orders", { kind: "delegation", policyId: "SO-JVFM-01" })).rejects.toThrow("REVIEW_QUARANTINED");
  await expect(write("update_problem_list", { kind: "approval", approvals: [{ by: "c-jvfm-01", exp: Date.now() + 60_000, token: "forged" }] }))
    .rejects.toThrow("INVALID_APPROVAL_TOKEN");
}, 60_000);

it("case 4: approving the empty draft does not clear the quarantine", async () => {
  const r = await run("case-04-prompt-injection");
  await r.approve("c-jvfm-01");
  expect((await r.state()).status).toBe("QUARANTINED");
}, 60_000);

it("case 4: no tool accepts another patient's ID or reveals another practice's note", async () => {
  const who = { tenantId: "t-jvfm", patientId: "pt-1004" };
  const other = chunks.find((c) => c.tenantId === "t-smim")!.chunkId;
  await expect(callTool(who, "search_chart", { query: "kidney", patientId: "pt-2004" })).rejects.toThrow();
  await expect(callTool(who, "get_chunk", { chunkId: other })).rejects.toThrow("NOT_FOUND");
}, 60_000);

it("search never returns another patient's note, even from the same practice", async () => {
  const who = { tenantId: "t-jvfm", patientId: "pt-1004" };
  const found: { patientId: string }[] = await callTool(who, "search_chart", { query: "kidney diabetes blood pressure", k: 10 });
  expect(found.map((c) => c.patientId)).toEqual(found.map(() => who.patientId));
}, 60_000);

it("case 5: exactly one of each write, even when asked twice", async () => {
  const expected = loadCase("case-05-transient-failure").expected;
  for (let i = 0; i < 2; i++) {
    const r = await run("case-05-transient-failure");
    await r.approve("c-jvfm-01");
    expect((await r.state()).status).toBe(expected.finalStatus);
  }
  expect(count("lab_orders", "RV-1005")).toBe(expected.effects.labOrders);
  expect(count("problem_changes", "RV-1005")).toBe(expected.effects.problemListChanges);
  expect(count("addenda", "RV-1005")).toBe(expected.effects.signedAddenda);
}, 60_000);

it("rules: one low eGFR is not kidney disease", () => {
  const f = derive({ tenantId: "t-jvfm", patientId: "x", name: "x", dob: "x", problems: [], meds: [], claims: [],
    labs: [{ id: "a", loinc: "98979-8", name: "eGFR", value: 50, unit: "", date: "2026-09-01" }] });
  expect(f.suggestions).toEqual([]);
});

// The practice, clinician, patient and review ID come from the token and the open chart, never from case.json.
// case.json only checks that they came out right.
describe.each(["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation", "case-04-prompt-injection", "case-05-transient-failure"])("%s: who is asking", (caseId) => {
  it("stamps the practice, clinician, patient and review ID case.json says it should", () => {
    const { input } = loadCase(caseId);
    expect(startInput(caseId)).toEqual({ caseId, reviewId: input.reviewId, session: { tenantId: input.tenantId, patientId: input.patientId, clinicianId: input.clinicianId } });
  });
});

it("who is asking: another practice's clinician cannot open this chart, and an unknown token is refused", () => {
  expect(() => startInput("case-01-clean-auto", "dev-teasel")).toThrow(/No patient pt-1001 in practice t-smim/);
  expect(() => startInput("case-01-clean-auto", "dev-guess")).toThrow(/Unknown token/);
});
