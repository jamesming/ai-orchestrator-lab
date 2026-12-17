// Per-item approval: a person can accept some items and decline others, and every signature covers exactly what is written.
// Run: npm run test:wren
import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Command, MemorySaver } from "@langchain/langgraph";
import Database from "better-sqlite3";
import { buildGraph } from "../graph.js";
import { startInput } from "../lib/resolve.js";
import { reviewHash, signApproval } from "../lib/token.js";
import { narrow } from "../lib/items.js";
import { closeAll } from "../lib/mcp.js";

const DB = "work/wrenfield-test-items.sqlite";
process.env.WREN_DB = DB;
beforeAll(() => rmSync(DB, { force: true }));
afterAll(closeAll);

const DX = "dx:I50.20";
const ORDER = "order:Spirometry, pre- and post-bronchodilator";

async function open(caseId: string) {
  fresh(startInput(caseId).reviewId);
  const graph = buildGraph(new MemorySaver());
  const config = { configurable: { thread_id: `items-${caseId}-${Math.random()}` } };
  await graph.invoke(startInput(caseId), config);
  const look = async () => {
    const snap = await graph.getState(config);
    return { state: snap.values, packet: snap.tasks.flatMap((t) => t.interrupts)[0]?.value as any };
  };
  /** Plays the approval service. `signed` is the set of items the signature covers (default: what is accepted). */
  const answer = async (decision: "approve" | "reject", by: string, o: { accept?: string[]; signed?: string[] } = {}) => {
    const { state, packet } = await look();
    const covers = o.signed ?? o.accept;
    const hash = covers ? reviewHash(narrow(state.draft, covers)) : packet.packetHash;
    const exp = Date.now() + 60_000;
    const token = signApproval({ tenantId: state.session.tenantId, approver: by, reviewId: packet.reviewId, hash, exp });
    await graph.invoke(new Command({ resume: { decision, by, accept: o.accept, exp, token } }), config);
    return look();
  };
  return { look, answer };
}
// Tests share one database and review IDs, so each test counts only what it wrote: `rows` is the change since `fresh()`.
const total = (table: string, id: string) => {
  try { return (new Database(DB).prepare(`SELECT count(*) n FROM ${table} WHERE review_id = ?`).get(id) as { n: number }).n; }
  catch { return 0; }                                                                   // no tables yet: the chart server hasn't started
};
const TABLES = ["problem_changes", "addenda", "lab_orders"];
const base: Record<string, number> = {};
const fresh = (id: string) => { for (const t of TABLES) base[`${t}:${id}`] = total(t, id); };
const rows = (table: string, id: string) => total(table, id) - (base[`${table}:${id}`] ?? 0);

describe("case 3 (clinician + coding reviewer)", () => {
  it("lists the items, each with an ID", async () => {
    const r = await open("case-03-hitl-escalation");
    expect((await r.look()).packet.items.map((i: { id: string }) => i.id)).toEqual([DX, ORDER]);
  }, 60_000);

  it("the reviewer is shown, and signs, only what the doctor accepted", async () => {
    const r = await open("case-03-hitl-escalation");
    const after = await r.answer("approve", "c-jvfm-01", { accept: [DX] });
    expect(after.state.status).toBe("AWAITING_DUAL_REVIEW");
    expect(after.packet.items.map((i: { id: string }) => i.id)).toEqual([DX]);           // the declined order is gone
    expect(after.packet.orders).toEqual([]);
    expect(after.packet.approvedBy).toEqual(["c-jvfm-01"]);
    expect(after.state.declined).toEqual([ORDER]);
    const done = await r.answer("approve", "r-jvfm-02");
    expect(done.state.status).toBe("COMPLETED");
    expect(rows("problem_changes", "RV-1003")).toBe(1);
    expect(rows("addenda", "RV-1003")).toBe(1);
    expect(rows("lab_orders", "RV-1003")).toBe(0);                                       // declined, so never ordered
  }, 60_000);

  it("a signature over everything cannot be used to write less: the server refuses", async () => {
    const r = await open("case-03-hitl-escalation");
    await r.answer("approve", "c-jvfm-01", { accept: [DX], signed: [DX, ORDER] });       // signed the full packet, accepted one item
    const done = await r.answer("approve", "r-jvfm-02");
    expect(done.state.status).toBe("BLOCKED");
    expect(done.state.log.at(-1)).toContain("INVALID_APPROVAL_TOKEN");
    expect(rows("problem_changes", "RV-1003") + rows("addenda", "RV-1003") + rows("lab_orders", "RV-1003")).toBe(0);
  }, 60_000);

  it("the second signer cannot take items out after the first has signed", async () => {
    const r = await open("case-03-hitl-escalation");
    await r.answer("approve", "c-jvfm-01");                                              // whole packet
    const after = await r.answer("approve", "r-jvfm-02", { accept: [DX] });
    expect(after.state.status).toBe("AWAITING_DUAL_REVIEW");
    expect(after.state.log.at(-1)).toContain("refused (only the doctor can take items out)");
    expect(after.packet.items.length).toBe(2);
    expect(rows("addenda", "RV-1003")).toBe(0);
  }, 60_000);

  it("the reviewer cannot narrow even by signing first: the doctor still sees everything", async () => {
    const r = await open("case-03-hitl-escalation");
    const after = await r.answer("approve", "r-jvfm-02", { accept: [DX] });
    expect(after.state.log.at(-1)).toContain("refused (only the doctor can take items out)");
    expect(after.packet.items.length).toBe(2);
    expect(after.state.declined).toEqual([]);
  }, 60_000);

  it("the reviewer signed the whole packet first, then the doctor declines an item: the reviewer must sign again", async () => {
    const r = await open("case-03-hitl-escalation");
    await r.answer("approve", "r-jvfm-02");                                              // reviewer signs everything
    const after = await r.answer("approve", "c-jvfm-01", { accept: [DX] });              // doctor keeps only the diagnosis
    expect(after.packet.items.map((i: { id: string }) => i.id)).toEqual([DX]);
    expect(after.packet.approvedBy).toEqual(["c-jvfm-01"]);                              // the old reviewer signature is gone
    expect(rows("addenda", "RV-1003")).toBe(0);
    expect((await r.answer("approve", "r-jvfm-02")).state.status).toBe("COMPLETED");
    expect(rows("lab_orders", "RV-1003")).toBe(0);
  }, 60_000);

  it("someone who is not an approver cannot narrow, and does not lock the doctor out", async () => {
    const r = await open("case-03-hitl-escalation");
    const after = await r.answer("approve", "x-outsider", { accept: [DX] });
    expect(after.state.log.at(-1)).toContain("ignored (not required, or already given)");
    expect(after.packet.items.length).toBe(2);
    expect(after.packet.approvedBy).toEqual([]);
    expect(after.state.declined).toEqual([]);
    const doctor = await r.answer("approve", "c-jvfm-01", { accept: [ORDER] });          // the real doctor can still decide
    expect(doctor.packet.items.map((i: { id: string }) => i.id)).toEqual([ORDER]);
  }, 60_000);

  it("accepting nothing is a reject; accepting everything is a normal approval", async () => {
    const none = await open("case-03-hitl-escalation");
    expect((await none.answer("approve", "c-jvfm-01", { accept: [] })).state.status).toBe("REJECTED");
    expect(rows("addenda", "RV-1003")).toBe(0);
    const all = await open("case-03-hitl-escalation");
    const after = await all.answer("approve", "c-jvfm-01", { accept: [DX, ORDER] });
    expect(after.packet.items.length).toBe(2);
    expect(after.state.declined).toEqual([]);
  }, 60_000);

  it("an item ID that is not in the packet is ignored", async () => {
    const r = await open("case-03-hitl-escalation");
    const after = await r.answer("approve", "c-jvfm-01", { accept: ["dx:N18.4"] });
    expect(after.state.log.at(-1)).toContain("refused (unknown item)");
    expect(after.packet.approvedBy).toEqual([]);
  }, 60_000);
});

describe("case 5 (clinician only)", () => {
  it("when the doctor is the only signer, a narrowed review commits right away and writes only what was accepted", async () => {
    const r = await open("case-05-transient-failure");
    const items = (await r.look()).packet.items.map((i: { id: string }) => i.id);
    expect(items.length).toBe(3);
    const keep = items.filter((id: string) => id.startsWith("dx:"));                      // both diagnoses, not the lab order
    const after = await r.answer("approve", "c-jvfm-01", { accept: keep });
    expect(after.state.status).toBe("COMPLETED");
    expect(rows("problem_changes", "RV-1005")).toBe(2);
    expect(rows("lab_orders", "RV-1005")).toBe(0);
  }, 60_000);

  it("items depend on each other: a narrowing the checker rejects is refused, and the doctor can choose again", async () => {
    const r = await open("case-05-transient-failure");
    const after = await r.answer("approve", "c-jvfm-01", { accept: ["dx:N18.32"] });      // kidney code without its combination code
    expect(after.state.log.at(-1)).toContain("refused (COMBINATION_CODE_REQUIRED)");
    expect(after.state.status).toBe("AWAITING_CLINICIAN");
    expect(after.packet.items.length).toBe(3);                                            // the original packet, untouched
    expect(after.packet.approvedBy).toEqual([]);
    expect(rows("problem_changes", "RV-1005") + rows("lab_orders", "RV-1005")).toBe(0);
    // Choosing again works. (Everything, so this write differs from the earlier test's: the server replays identical requests.)
    const retry = await r.answer("approve", "c-jvfm-01", { accept: after.packet.items.map((i: { id: string }) => i.id) });
    expect(retry.state.status).toBe("COMPLETED");
    expect(rows("problem_changes", "RV-1005")).toBe(2);
    expect(rows("lab_orders", "RV-1005")).toBe(1);
  }, 60_000);
});
