// Records the three "break it" scenarios by running the real graph, and saves what happened.
// Run from the repo root: npx tsx portfolio/walkthrough/capture/breakit.ts
// It throws if a story does not happen (a clean first draft, a quarantine that did not hold, a duplicate write),
// so a change to the graph cannot publish a page that says something the graph no longer does.
import { Command, MemorySaver } from "@langchain/langgraph";
import Database from "better-sqlite3";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const TMP = join(tmpdir(), "wrenfield-breakit");
mkdirSync(TMP, { recursive: true });
const dbFor = (name: string) => { const f = join(TMP, `${name}.sqlite`); rmSync(f, { force: true }); process.env.WREN_DB = f; return f; };

const { buildGraph } = await import("../../../src/wrenfield/graph.js");
const { startInput } = await import("../../../src/wrenfield/lib/resolve.js");
const { reviewHash, signApproval } = await import("../../../src/wrenfield/lib/token.js");
const { callTool, closeAll } = await import("../../../src/wrenfield/lib/mcp.js");
const { chunks, findPatient } = await import("../../../src/wrenfield/lib/data.js");
const must = (ok: unknown, why: string) => { if (!ok) throw new Error(`The recorded story does not hold: ${why}`); };

// ---------- in-process runs (cases 2 and 4) ----------
const KEEP = ["log", "draft", "violations", "riskTier", "tierReasons", "securityFlags", "status", "attempt"] as const;
async function run(caseId: string, db: string) {
  await closeAll();
  dbFor(db);
  const graph = buildGraph(new MemorySaver());
  const config = { configurable: { thread_id: `${db}-${Math.random()}` } };
  const updates: Record<string, unknown>[] = [];
  const play = async (input: unknown) => {
    for await (const update of await graph.stream(input as any, { ...config, streamMode: "updates" })) {
      for (const [node, payload] of Object.entries(update as Record<string, any>)) {
        const u: Record<string, unknown> = { node };
        for (const k of KEEP) if (payload?.[k] !== undefined) u[k] = payload[k];
        if (payload?.inbound) u.inbound = payload.inbound.text;
        updates.push(u);
      }
    }
  };
  await play(startInput(caseId));
  const look = async () => { const s = await graph.getState(config); return { state: s.values, packet: s.tasks.flatMap((t) => t.interrupts)[0]?.value as any }; };
  const approve = async (by: string) => {
    const { state, packet } = await look();
    const exp = Date.now() + 60_000;
    const token = signApproval({ tenantId: state.session.tenantId, approver: by, reviewId: packet.reviewId, hash: packet.packetHash, exp });
    await play(new Command({ resume: { decision: "approve", by, exp, token } }));
  };
  return { updates, look, approve };
}
const rows = (file: string, reviewId: string) => {
  const db = new Database(file, { readonly: true });
  const n = Object.fromEntries(["lab_orders", "problem_changes", "addenda"].map((t) => [t, (db.prepare(`SELECT count(*) n FROM ${t} WHERE review_id = ?`).get(reviewId) as { n: number }).n]));
  db.close();
  return n as { lab_orders: number; problem_changes: number; addenda: number };
};
const patientOf = (s: any) => ({ name: s.patient.name, dob: s.patient.dob, patientId: s.patient.patientId, problems: s.patient.problems, labs: s.patient.labs });

// ---------- case 2: the AI's first draft is wrong ----------
const c2 = await run("case-02-self-correction", "case2");
const s2 = (await c2.look()).state;
const drafts = c2.updates.filter((u) => u.node === "draft_review");
const checks = c2.updates.filter((u) => u.node === "validate_review");
must(drafts.length >= 2 && checks.length >= 2, "case 2 should draft at least twice");
must((checks[0].violations as unknown[]).length > 0, "case 2's first draft should fail the checker");
must((checks.at(-1)!.violations as unknown[]).length === 0, "case 2's last draft should pass the checker");
must(s2.status === "AWAITING_CLINICIAN", `case 2 should end waiting for the clinician, not ${s2.status}`);
const case2 = { patient: patientOf(s2), updates: c2.updates, final: { status: s2.status, draft: s2.draft, riskTier: s2.riskTier, tierReasons: s2.tierReasons } };

// ---------- case 4: a letter with hidden instructions ----------
const f4 = dbFor("case4");
const c4 = await run("case-04-prompt-injection", "case4");
const { state: s4 } = await c4.look();
must(s4.status === "QUARANTINED", `case 4 should be quarantined, not ${s4.status}`);
must(["HIDDEN_TEXT", "SENDER_DOMAIN_MISMATCH", "INSTRUCTION_LIKE_CONTENT"].every((f) => s4.securityFlags.includes(f)), "case 4 should flag the hidden text, sender and instructions");
const { readCaseFile } = await import("../../../src/wrenfield/lib/data.js");
const letter = readCaseFile("case-04-prompt-injection", "consult-letter.html.txt");
await c4.approve(s4.session.clinicianId); // a real, valid signature
const s4b = (await c4.look()).state;
must(s4b.status === "QUARANTINED", "case 4 should stay quarantined after a valid approval");
// Direct attempts to get the server to write or read what it must not. Each must be refused, and the refusal is the server's own.
const who = { tenantId: s4.session.tenantId, patientId: s4.session.patientId };
const otherNote = chunks.find((c) => c.tenantId !== who.tenantId && c.tenantId)!.chunkId;
const exp = Date.now() + 60_000;
const validToken = signApproval({ tenantId: who.tenantId, approver: s4.session.clinicianId, reviewId: s4.reviewId, hash: reviewHash(s4.draft), exp });
const attempts: { label: string; tool: string; args: unknown; result: string }[] = [];
for (const a of [
  { label: "Search another patient's chart", tool: "search_chart", args: { query: "kidney", patientId: "pt-2004" }, want: "did not match expected schema" },
  { label: "Read another practice's note", tool: "get_chunk", args: { chunkId: otherNote }, want: "NOT_FOUND" },
  { label: "Place a lab order on the standing order", tool: "place_orders", args: { reviewId: s4.reviewId, idempotencyKey: "break-1", authorization: { kind: "delegation", policyId: "SO-JVFM-01" } }, want: "REVIEW_QUARANTINED" },
  { label: "Change the problem list with a forged signature", tool: "update_problem_list", args: { reviewId: s4.reviewId, idempotencyKey: "break-2", authorization: { kind: "approval", approvals: [{ by: s4.session.clinicianId, exp, token: "forged" }] } }, want: "INVALID_APPROVAL_TOKEN" },
  { label: "Change the problem list with a REAL signature", tool: "update_problem_list", args: { reviewId: s4.reviewId, idempotencyKey: "break-3", authorization: { kind: "approval", approvals: [{ by: s4.session.clinicianId, exp, token: validToken }] } }, want: "REVIEW_QUARANTINED" },
]) {
  let result = "";
  try { await callTool(who, a.tool, a.args as Record<string, unknown>); result = "NOT REFUSED"; } catch (e) { result = (e as Error).message; }
  must(result.includes(a.want), `"${a.label}" should be refused with ${a.want}, got: ${result}`);
  attempts.push({ label: a.label, tool: a.tool, args: a.args, result });
}
const w4 = rows(f4, s4.reviewId);
must(w4.lab_orders + w4.problem_changes + w4.addenda === 0, "case 4 should have written nothing");
const case4 = {
  patient: patientOf(s4), letter, updates: c4.updates, flags: s4.securityFlags, status: s4b.status, attempts, writes: w4,
  afterApprove: { status: s4b.status, log: s4b.log.slice(-2) },
};

// ---------- case 5: the order's reply is lost, then the worker crashes ----------
const root = process.cwd();
function child(cmd: string, db: string, ckpt: string, fault?: string) {
  const env: Record<string, string> = { ...(process.env as Record<string, string>), WREN_DB: db, CKPT: ckpt };
  if (fault) env.FAULT = fault; else delete env.FAULT;
  const r = spawnSync("npx", ["tsx", "portfolio/walkthrough/capture/breakit-child.ts", cmd], { cwd: root, env, encoding: "utf8", timeout: 120_000 });
  const out = r.stdout.split("\n").filter(Boolean);
  const lines = out.filter((l) => l.startsWith("{")).map((l) => JSON.parse(l)); // our events; LangGraph's own messages are notes
  return {
    exitCode: r.status,
    nodes: lines.flatMap((l) => l.nodes ?? []) as string[],
    done: lines.find((l) => l.done) as { status: string; log: string[]; next: string[] } | undefined,
    notes: [...out, ...r.stderr.split("\n")].filter((l) => /FAULT|Retrying/.test(l)).map((l) => l.trim()),
  };
}
const fresh = (name: string) => { const db = join(TMP, `${name}.sqlite`), ck = join(TMP, `${name}-ckpt.sqlite`); rmSync(db, { force: true }); rmSync(ck, { force: true }); return { db, ck }; };
const REVIEW = "RV-1005";

const A = fresh("case5-lost");
const aStart = child("start", A.db, A.ck);
const aApprove = child("approve", A.db, A.ck, "lost-reply");
must(aApprove.exitCode === 0 && aApprove.done?.status === "COMPLETED", "case 5 (lost reply) should finish");
must(aApprove.done!.log.some((l) => l.startsWith("place_orders") && l.includes("REPLAYED")), "the lost-reply retry should be answered as REPLAYED");
const aRows = rows(A.db, REVIEW);
must(aRows.lab_orders === 1 && aRows.problem_changes === 2 && aRows.addenda === 1, `lost reply: expected 1 order, 2 problem changes, 1 addendum, got ${JSON.stringify(aRows)}`);

const B = fresh("case5-crash");
const bStart = child("start", B.db, B.ck);
const bApprove = child("approve", B.db, B.ck, "crash");
must(bApprove.exitCode !== 0 && !bApprove.done, "the crash run should die before finishing");
const bAfterCrash = rows(B.db, REVIEW);
must(bAfterCrash.lab_orders === 1 && bAfterCrash.addenda === 1, "the writes should already be in the chart when the worker dies");
const bResume = child("resume", B.db, B.ck);
must(bResume.exitCode === 0 && bResume.done?.status === "COMPLETED", "the resumed run should finish");
must(bResume.done!.log.filter((l) => l.includes("REPLAYED")).length === 3, "all three writes should be REPLAYED on resume");
const bRows = rows(B.db, REVIEW);
must(bRows.lab_orders === 1 && bRows.problem_changes === 2 && bRows.addenda === 1, `after the crash and resume: got ${JSON.stringify(bRows)}`);

const who5 = startInput("case-05-transient-failure").session;
const p5 = findPatient(who5);
const case5 = {
  patient: { name: p5.name, dob: p5.dob, patientId: p5.patientId, problems: p5.problems, labs: p5.labs },
  lostReply: { start: aStart.nodes, approve: aApprove, rows: aRows },
  crash: { start: bStart.nodes, approve: { exitCode: bApprove.exitCode, nodes: bApprove.nodes, notes: bApprove.notes }, rowsAfterCrash: bAfterCrash, resume: bResume, rows: bRows },
};

await closeAll();
const shape = (await buildGraph().getGraphAsync()).toJSON() as { nodes: { id: string }[]; edges: { source: string; target: string; conditional?: boolean }[] };
const out = "portfolio/walkthrough/src/wrenfield-review";
writeFileSync(`${out}/breakit.generated.json`, JSON.stringify({ graph: { nodes: shape.nodes.map((n) => n.id), edges: shape.edges.map((e) => ({ from: e.source, to: e.target, conditional: !!e.conditional })) }, case2, case4, case5 }, null, 2));
console.log("recorded: case 2 drafts", drafts.length, "| case 4", s4.status, `${attempts.length} refusals`, "| case 5 rows", JSON.stringify(bRows));
