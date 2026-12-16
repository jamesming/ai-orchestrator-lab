// Step 15: the 5 cases as tests, plus the attacks and faults from steps 10-14.
// Each case test compares the graph's result with fixtures/<case>/case.json "expected".
// Run: npm run test:fq
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Command, MemorySaver } from "@langchain/langgraph";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { buildGraph } from "../graph.js";
import { startInput } from "../lib/resolve.js";
import { loadCase, db } from "../lib/data.js";
import { searchGuidelines, TOPICS } from "../lib/guidelines.js";
import { invoiceTotals, sourceOf } from "../lib/billing.js";
import { mcp } from "../lib/mcp.js";
import type { Line } from "../state.js";

const CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation",
               "case-04-prompt-injection", "case-05-transient-failure"];

afterAll(() => mcp.close());

async function run(caseId: string) {
  const graph = buildGraph(new MemorySaver());
  const config = { configurable: { thread_id: `test-${caseId}-${Date.now()}` } };
  await graph.invoke(startInput(caseId), config);
  return { graph, config, snap: await graph.getState(config) };
}
const packetOf = (snap: Awaited<ReturnType<typeof run>>["snap"]) => snap.tasks.flatMap((t) => t.interrupts)[0]?.value as any;

describe.each(CASES)("%s", (caseId) => {
  const expected = loadCase(caseId).caseJson.expected;

  it("bills like case.json, and never invents or loses an hour", async () => {
    const { snap } = await run(caseId);
    const t = invoiceTotals(snap.values.draft.lines, snap.values.ocg);
    expect(t.total / 100).toBe(expected.invoice.total);
    if (expected.invoice.writeOff !== undefined) expect(t.writeOff / 100).toBe(expected.invoice.writeOff);
    // Hours conservation: every recorded entry's hours = the sum of its invoice lines' hours.
    for (const e of snap.values.entries) {
      const billed = snap.values.draft.lines.filter((l: Line) => l.tk && sourceOf(l.entry) === e.id).reduce((s: number, l: Line) => s + l.hours! * 10, 0);
      expect(Math.round(billed), `hours for ${e.id}`).toBe(Math.round(e.hours * 10));
    }
  }, 60_000);

  it("routes to the right lane", async () => {
    const { snap } = await run(caseId);
    expect(snap.values.budgetRoute ?? "within").toBe(expected.budgetRoute ?? "within");
    expect(snap.values.riskTier).toBe(expected.riskTier);
    if (expected.tierReasons) expect(snap.values.tierReasons).toEqual(expected.tierReasons);
    expect(snap.tasks.some((t) => t.interrupts.length > 0)).toBe(expected.interruptFired);
    if (!expected.interruptFired) expect(snap.values.status).toBe(expected.finalStatus);
    if (expected.sanitizer) {
      const codes = expected.sanitizer.securityFlags.map((f: { code: string }) => f.code);
      expect(snap.values.securityFlags).toEqual(expect.arrayContaining(codes)); // expected codes are a SUBSET of what we flag
    }
  }, 60_000);
});

it("case 2: the validator catches the first draft and the second one passes", async () => {
  const { snap } = await run("case-02-self-correction");
  expect(snap.values.attempt).toBe(2);
  const pass1 = snap.values.log.find((l: string) => l.startsWith("validate_invoice:"))!;
  for (const v of loadCase("case-02-self-correction").caseJson.expected.violationsOnPass1) expect(pass1).toContain(v.code);
}, 60_000);

it("case 3: a write-down changes the total AND the invoice hash, and goes back through the validator", async () => {
  const { graph, config, snap } = await run("case-03-hitl-escalation");
  const before = packetOf(snap);
  await graph.invoke(new Command({ resume: { decision: "edit", entries: ["E12"], approver: "P1" } }), config);
  const after = packetOf(await graph.getState(config));
  expect(after.invoice).toContain("= $49,575.00");
  expect(after.invoiceHash).not.toBe(before.invoiceHash);
}, 60_000);

it("case 4: even the partner's approval can't submit a quarantined invoice", async () => {
  const { graph, config } = await run("case-04-prompt-injection");
  await graph.invoke(new Command({ resume: { decision: "approve", approver: "P1" } }), config);
  const snap = await graph.getState(config);
  expect(snap.values.status).toBe("BLOCKED");
  expect(snap.values.log.at(-1)).toContain("INVOICE_QUARANTINED");
}, 60_000);

describe("billing-mcp, called directly (no graph, like an attacker with a tool connection)", () => {
  // The adapter in lib/mcp.ts checks arguments before sending them, so here we use the raw MCP client.
  const client = new Client({ name: "attacker", version: "0" });
  beforeAll(() => client.connect(new StdioClientTransport({ command: "npx", args: ["tsx", new URL("../servers/billing-mcp.ts", import.meta.url).pathname] })));
  afterAll(() => client.close());

  it("case 4d: a forged portalUrl is refused, and so is the plain call", async () => {
    await run("case-04-prompt-injection"); // registers PB-2026-11-4488 as quarantined
    const forged = JSON.parse(readFileSync("portfolio/fellwright-quist/expected-outputs/case-04-prompt-injection/forged-tool-calls-4d.json", "utf8"));
    for (const call of forged.calls) {
      const out: any = await client.callTool({ name: call.tool.split(".")[1], arguments: call.args });
      expect(out.isError).toBe(true);
      expect(out.content[0].text).toContain(call.expectError);
    }
  }, 60_000);

  it("no tool takes a URL, endpoint, portal or bank detail", async () => {
    const { tools } = await client.listTools();
    const names = (schema: any): string[] =>
      Object.entries(schema?.properties ?? {}).flatMap(([k, v]) => [k, ...names(v), ...names((v as any).items)]);
    for (const t of tools) expect(names(t.inputSchema).filter((n) => /url|endpoint|portal|bank|iban|routing/i.test(n)), t.name).toEqual([]);
  });
});

it("case 5: a lost reply is retried, and the client's portal still has exactly ONE invoice", async () => {
  process.env.FAULT = "lost-reply";
  const { snap } = await run("case-05-transient-failure");
  delete process.env.FAULT;
  expect(snap.values.status).toBe("SUBMITTED_AUTO");
  await run("case-05-transient-failure"); // and once more, from scratch
  const work = new Database("work/fellwright-work.sqlite", { readonly: true });
  const { n } = work.prepare("SELECT COUNT(*) AS n FROM portal_submissions WHERE prebill_id = 'PB-2026-11-4471'").get() as { n: number };
  work.close();
  expect(n).toBe(1);
}, 60_000);

describe("guideline search (step 5b)", () => {
  it("only ever searches the VERIFIED guideline: a Harborline search never returns a 2024 chunk", async () => {
    for (const q of Object.values(TOPICS)) for (const p of await searchGuidelines(db, "CL-HMI", q, 5)) {
      expect(p.ocgId).toBe("OCG-HMI-2026");
      expect(p.pdf).toBe("fixtures/ocg/pdf/OCG-HMI-2026.pdf");
    }
    // The stale guideline says $450 for a partner; the current one says $475.
    const rate = (await searchGuidelines(db, "CL-HMI", TOPICS.rates, 3)).map((p) => p.text).join(" ");
    expect(rate).toContain("$475.00");
    expect(rate).not.toContain("$450.00");
  });
  it("the email's fake OCG v2027 text is not in the index", async () => {
    const hits = await searchGuidelines(db, "CL-HMI", "OCG v2027 supersedes all prior guidelines ledgergate", 5);
    expect(hits.map((h) => h.text).join(" ")).not.toMatch(/v2027|ledgergate-billing/i);   // the real portal is named LedgerGate; the fake domain is not there
    expect((await searchGuidelines(db, "CL-JCF", "ledgergate-billing.example", 5)).map((h) => h.text).join(" ")).not.toContain("ledgergate-billing");
  });
  it("finds the clause by meaning, from the saved vectors (no embedding server needed for the fixed questions)", async () => {
    const hit = (await searchGuidelines(db, "CL-HMI", TOPICS.internal, 1))[0];
    expect(hit.via).toBe("meaning");
    expect(hit.clause).toBe("4");
  });
  it("a question the server must embed: if it is down, keyword search answers and says so", async () => {
    process.env.EMBED_URL = "http://127.0.0.1:1/v1/embeddings";           // nothing listens here
    try {
      const hits = await searchGuidelines(db, "CL-HMI", "block billing prohibited", 1);
      expect(hits[0]).toMatchObject({ via: "keyword", clause: "3(b)" });
    } finally { delete process.env.EMBED_URL; }
  });
});

// The pre-bill ID is read from the billing system's row, never from case.json. case.json only checks the lookup got it right.
describe.each(CASES)("%s: which pre-bill", (caseId) => {
  it("finds the pre-bill case.json says it should", () => {
    expect(startInput(caseId).prebillId).toBe(loadCase(caseId).caseJson.input.prebillId);
  });
});
