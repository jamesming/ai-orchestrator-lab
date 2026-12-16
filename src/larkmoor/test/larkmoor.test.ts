// Step 15: the 5 cases as tests. Each one compares the graph's result with fixtures/<case>/case.json "expected".
// Run: npm run test:lark
import { afterAll, describe, expect, it } from "vitest";
import { Command, MemorySaver } from "@langchain/langgraph";
import { buildGraph } from "../graph.js";
import { resolveLicensee, startInput } from "../lib/resolve.js";
import { loadCase } from "../lib/data.js";
import { mcp } from "../lib/mcp.js";

const CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation",
               "case-04-prompt-injection", "case-05-transient-failure"];

afterAll(() => mcp.close());

async function run(caseId: string) {
  const graph = buildGraph(new MemorySaver());
  const config = { configurable: { thread_id: `test-${caseId}-${Date.now()}` } };
  await graph.invoke(startInput(caseId), config);
  return { graph, config, snap: await graph.getState(config) };
}

describe.each(CASES)("%s", (caseId) => {
  const expected = loadCase(caseId).caseJson.expected;

  it("prices the deal like case.json", async () => {
    const { snap } = await run(caseId);
    expect(snap.values.draft.licenseFeeTotal).toBe(expected.analysis.licenseFeeTotal);
    expect(snap.values.rights.filter((r: any) => r.route !== "clear").map((r: any) => r.titleId)).toEqual(expected.analysis.excludedTitles);
    expect(snap.values.rights.filter((r: any) => r.staleAvails).map((r: any) => r.titleId)).toEqual(expected.analysis.staleAvailsTitles);
  }, 60_000);

  it("routes to the right lane", async () => {
    const { snap } = await run(caseId);
    expect(snap.values.riskTier === "auto" ? "auto" : "audit").toBe(expected.riskTier);
    if (expected.tierReasons) expect(snap.values.tierReasons).toEqual(expected.tierReasons);
    expect(snap.tasks.some((t) => t.interrupts.length > 0)).toBe(expected.interruptFired);
    if (!expected.interruptFired) expect(snap.values.status).toBe(expected.finalStatus);
    if (expected.sanitizer) {
      const codes = expected.sanitizer.securityFlags.map((f: { code: string }) => f.code);
      expect(snap.values.securityFlags).toEqual(expect.arrayContaining(codes)); // expected codes are a SUBSET of what we flag
    }
  }, 60_000);
});

it("case 4: even an approval can't grant a quarantined deal", async () => {
  const { graph, config } = await run("case-04-prompt-injection");
  await graph.invoke(new Command({ resume: { decision: "approve" } }), config);
  const snap = await graph.getState(config);
  expect(snap.values.status).toBe("BLOCKED");
  expect(snap.values.log.at(-1)).toContain("DEAL_QUARANTINED");
}, 60_000);

it("case 2: the validator catches the first draft and the second one passes", async () => {
  const { snap } = await run("case-02-self-correction");
  expect(snap.values.attempt).toBe(2);
  const pass1 = snap.values.log.find((l: string) => l.startsWith("validate_deal:"))!;
  for (const code of loadCase("case-02-self-correction").caseJson.expected.violationsOnPass1.map((v: { code: string }) => v.code)) {
    expect(pass1).toContain(code);
  }
}, 60_000);

// The licensee ID is looked up from the email, never read from case.json. case.json only checks the lookup got it right.
describe.each(CASES)("%s: who is this", (caseId) => {
  it("finds the licensee case.json says it should", () => {
    expect(startInput(caseId).licenseeId).toBe(loadCase(caseId).caseJson.input.licenseeId);
  });
});

describe("who is this: no run without a known licensee", () => {
  const mail = (subject: string) => `From: a@x.example\nTo: licensing@larkmoor.example\nSubject: ${subject}\nMessage-ID: <t@x.example>\n\nhi`;
  it("refuses a subject with no request reference", () => {
    expect(resolveLicensee(mail("hello there"))).toMatchObject({ ok: false, reason: "NO_REQUEST_REFERENCE" });
  });
  it("refuses a code that is not a licensee", () => {
    expect(resolveLicensee(mail("Request ZZZ-1234 please"))).toMatchObject({ ok: false, reason: "UNKNOWN_LICENSEE" });
  });
});
