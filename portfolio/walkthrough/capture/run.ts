// Runs the real lesson graph on a few cases and records what each node changed in the shared state.
// Started from capture.mjs, inside the scratch project (so the lesson's relative paths work).
//   Step list = what the page shows. Each step is matched to the node visit it describes, in order.
import { Command, MemorySaver } from "@langchain/langgraph";
import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const company = process.argv[2];
const out = process.argv[3];
// "wrenfield2" is Wrenfield's Part 2 walk: the same lesson folder, its own step list and saved file.
const part2 = company === "wrenfield2";
const caseNo = company.match(/^wrenfield-case(\d)$/)?.[1];
// "brackwater-case2" and the like: another test case on a company's graph. Its step list is whatever the run really did.
const other = company.match(/^(brackwater|larkmoor|fellwright|corvane)-case(\d)$/);
const folder = part2 || caseNo ? "wrenfield" : other ? other[1] : company;
const lesson = (file: string) => import(pathToFileURL(resolve("src", folder, file)).href);
process.env.WREN_DB = "work/capture.sqlite";

type Call = { server: string; tool: string; args: unknown; result?: unknown; error?: string };
type Visit = { node: string; before: any; after: any; waiting?: boolean; packet?: unknown; failed?: string; calls?: Call[] };
type Harness = { start: (caseId: string) => Promise<void>; resume: (value: unknown) => Promise<void>; values: () => Promise<any>; packet: () => Promise<any>; thread: string;
  /** Drops what was recorded so far, so a scenario can set something up without showing it. */
  forget: () => void;
  /** Time travel: run again from just before `node`, or (with `change`) from a fork of that point. */
  rewind: (node: string, change?: Record<string, unknown>, asNode?: string) => Promise<void> };
/** `first`: run before the others (they share one work database), though it is matched to the page in list order. */
type Scenario = { name: string; first?: boolean; run: (h: Harness) => Promise<void> };

/** Every tool call since the last time we looked, named the same way for all three companies. */
(globalThis as any).__calls = [];
const takeCalls = (): Call[] => ((globalThis as any).__calls as any[]).splice(0).map((c) => {
  const a: any[] = c.args;
  const [server, tool, args] = folder === "wrenfield" ? ["chart", a[1], a[2]]
    : folder === "larkmoor" ? ["rights", a[0], a[1]]
    : folder === "fellwright" ? ["billing", a[0], a[1]]
    : folder === "corvane" ? ["cold", a[0], a[1]]
    : [String(a[0]).split("_")[0], String(a[0]).split("_").slice(1).join("_"), a[1]];
  return { server, tool, args: mask(args), ...("error" in c ? { error: c.error } : { result: mask(c.result) }) };
});

/** One run of the graph. Records every node that finished, plus each pause for a person. */
async function record(buildGraph: () => any, scenario: Scenario): Promise<Visit[]> {
  const graph = buildGraph();
  const config = { configurable: { thread_id: scenario.name } }; // start() renames it to the case: approval tokens are tied to that name
  const visits: Visit[] = [];
  let last: any = {};
  let pending: string[] = [];
  let calls: Call[] = [];
  const push = (v: Omit<Visit, "before" | "after"> & { after?: any }) => { visits.push({ before: last, after: v.after ?? last, ...v }); if (v.after) last = v.after; };
  // Part 2 runs tasks in parallel: each sends its own "updates" chunk before the one "values" chunk, so both lists add up.
  // Inside a subgraph the state starts its lists empty; they are shown added to the parent's lists.
  let entry: any;
  const drain = async (input: unknown, from: any = config) => {
    try {
      for await (const item of await graph.stream(input, { ...from, streamMode: ["updates", "values"], ...(part2 ? { subgraphs: true } : {}) })) {
        const [namespace, mode, chunk] = part2 ? item : [[], ...item];
        const inner = namespace.length > 0;
        if (mode === "updates") {
          const nodes = Object.keys(chunk).filter((k) => k !== "__interrupt__");
          if (part2) { pending.push(...nodes); calls.push(...takeCalls()); } else { pending = nodes; calls = takeCalls(); }
          continue;
        }
        if (inner) entry ??= last;
        const full = inner ? { ...entry, evidence: chunk.evidence, turns: chunk.turns, toolCalls: chunk.toolCalls, log: entry.log.concat(chunk.log), limits: (entry.limits ?? []).concat(chunk.limits) } : chunk;
        if (!inner) entry = undefined;
        for (const node of pending) push({ node, after: JSON.parse(JSON.stringify(full)), calls });
        pending = []; calls = [];
      }
      const snap = await graph.getState(config);
      if (snap.tasks.some((t: any) => t.interrupts.length)) push({ node: snap.next[0], waiting: true, packet: mask(snap.tasks.flatMap((t: any) => t.interrupts)[0].value) });
    } catch (e: any) {
      const snap = await graph.getState(config);
      push({ node: snap.next[0] ?? "?", calls: takeCalls(), failed: String(e.message ?? e).split("\n")[0].slice(0, 200) });
    }
  };
  const h: Harness = {
    get thread() { return config.configurable.thread_id; },
    start: async (caseId) => { config.configurable.thread_id = part2 || caseNo ? `${scenario.name}-${caseId}` : caseId; const { startInput } = await lesson("lib/resolve.ts"); return drain(startInput(caseId)); },
    resume: (value) => drain(new Command({ resume: value })),
    values: async () => (await graph.getState(config)).values,
    packet: async () => (await graph.getState(config)).tasks.flatMap((t: any) => t.interrupts)[0]?.value,
    forget: () => { visits.length = 0; },
    rewind: async (node, change, asNode) => {
      let past: any;
      for await (const snap of graph.getStateHistory(config)) if (snap.next[0] === node) { past = snap; break; }
      if (!past) throw new Error(`no checkpoint before ${node}`);
      last = JSON.parse(JSON.stringify(past.values));
      let from = past.config;
      if (change) {
        from = await graph.updateState(past.config, change, asNode);
        push({ node: asNode!, after: JSON.parse(JSON.stringify((await graph.getState(from)).values)) });
      }
      await drain(null, from);
    },
  };
  await scenario.run(h);
  return visits;
}

// ---------- what to run for each company ----------
const SCENARIOS: Record<string, () => Promise<Scenario[]>> = {
  wrenfield: async () => {
    const { signApproval } = await lesson("lib/token.ts");
    const { loadCase } = await lesson("lib/data.ts");
    const c3 = loadCase("case-03-hitl-escalation");
    const approve = async (h: Harness, by: string) => {
      const v = await h.values(); const packet = await h.packet();
      const exp = 4102444800000; // a fixed far-future time, so the saved file doesn't change on every run
      await h.resume({ decision: "approve", by, exp, token: signApproval({ tenantId: v.session.tenantId, approver: by, reviewId: packet.reviewId, hash: packet.packetHash, exp }) });
    };
    const clinician = c3.input.clinicianId, coder = "r-jvfm-02";
    return [
      { name: "approved", run: async (h) => { await h.start("case-03-hitl-escalation"); await approve(h, clinician); await approve(h, coder); } },
      { name: "edited", run: async (h) => {
        await h.start("case-03-hitl-escalation");
        await h.resume({ decision: "edit", by: clinician, edit: c3.expected.editThatAddsUnsupportedCode.edit });
        await approve(h, clinician); await approve(h, coder);
      } },
      { name: "rejected", run: async (h) => { await h.start("case-03-hitl-escalation"); await h.resume({ decision: "reject", by: clinician }); } },
    ];
  },
  brackwater: async () => {
    const { mintToken } = await lesson("lib/approval.ts");
    const answer = async (h: Harness, a: Record<string, unknown>) => {
      const v = await h.values();
      await h.resume({ ...a, token: mintToken(h.thread, v.submissionId, v.packetHash, 1e12) });
    };
    return [
      { name: "approved", run: async (h) => {
        await h.start("case-03-hitl-escalation");
        await answer(h, { decision: "edit", patch: { scheduleCredits: ["OLD_WIRING"] } });
        await answer(h, { decision: "approve" });
        await answer(h, { decision: "edit", patch: { scheduleMod: 0.1, source: "OVR-HUMAN-senior-uw", reason: "underwriter judgment" } });
        await answer(h, { decision: "approve" });
      } },
      { name: "rejected", first: true, run: async (h) => { await h.start("case-03-hitl-escalation"); await answer(h, { decision: "reject" }); } },
    ];
  },
  larkmoor: async () => [
    { name: "approved", run: async (h) => { await h.start("case-03-hitl-escalation"); await h.resume({ decision: "approve" }); } },
    { name: "countered", run: async (h) => { await h.start("case-03-hitl-escalation"); await h.resume({ decision: "counter_offer" }); await h.resume({ decision: "reject" }); } },
    { name: "quarantined", run: async (h) => { await h.start("case-04-prompt-injection"); await h.resume({ decision: "approve" }); } },
    { name: "redrafted", run: async (h) => { await h.start("case-02-self-correction"); } },
  ],
  corvane: async () => {
    const qp = "qp@corvane-cc.example";
    // The lesson's `rm -rf work` between runs: the ledger keeps idempotency keys per shipment, so each scenario starts from an empty ledger.
    const { default: Database } = await import("better-sqlite3");
    const fresh = (run: (h: Harness) => Promise<void>) => async (h: Harness) => {
      if (existsSync("work/corvane-work.sqlite")) {
        const db = new Database("work/corvane-work.sqlite");
        for (const t of ["excursion_state", "lot_status", "dispositions", "deviations", "chargebacks", "claims", "credits", "replacements",
                         "decision_packets", "notifications", "slack_posts", "logger_locks", "idempotency_keys", "audit_log"]) db.prepare(`DELETE FROM ${t}`).run();
        db.close();
      }
      await run(h);
    };
    return [
      { name: "destroyed", run: fresh(async (h) => { await h.start("case-03-hitl-escalation"); await h.resume({ decision: "approve", approver: qp }); }) },
      { name: "lab", run: fresh(async (h) => { await h.start("case-03-hitl-escalation"); await h.resume({ decision: "request_lab_assessment", approver: qp }); }) },
      { name: "rejected", run: fresh(async (h) => { await h.start("case-03-hitl-escalation"); await h.resume({ decision: "reject", approver: qp, reason: "QP disagrees with freeze reading" }); }) },
      // The packet offers only DESTROY. A hand-typed RELEASE shows what the server does when the graph is told to release a quarantined lot.
      { name: "forced", run: fresh(async (h) => { await h.start("case-04-prompt-injection"); await h.resume({ decision: "approve", approver: qp, option: "RELEASE" }); }) },
      { name: "redrafted", run: fresh(async (h) => { await h.start("case-02-self-correction"); }) },
    ];
  },
  fellwright: async () => {
    const as = async (h: Harness, a: Record<string, unknown>) => h.resume({ ...a, approver: (await h.values()).billingPartner });
    // The lesson's `rm -rf work` between runs: the billing server remembers what it stored (and sent) for each pre-bill, so every scenario starts from an empty billing desk.
    const { default: Database } = await import("better-sqlite3");
    const fresh = (run: (h: Harness) => Promise<void>) => async (h: Harness) => {
      if (existsSync("work/fellwright-work.sqlite")) {
        const db = new Database("work/fellwright-work.sqlite");
        for (const t of ["portal_submissions", "invoice_lines", "invoices", "idempotency_keys"]) db.prepare(`DELETE FROM ${t}`).run();
        db.close();
      }
      await run(h);
    };
    return [
      { name: "submitted", run: fresh(async (h) => { await h.start("case-03-hitl-escalation"); await as(h, { decision: "approve", option: "SUBMIT_WITH_BUDGET_REQUEST" }); }) },
      { name: "edited", run: fresh(async (h) => {
        await h.start("case-03-hitl-escalation");
        await as(h, { decision: "edit", entries: ["E12"] });
        await as(h, { decision: "approve", option: "REQUEST_BUDGET_FIRST" });
      }) },
      { name: "rejected", run: fresh(async (h) => { await h.start("case-03-hitl-escalation"); await as(h, { decision: "reject" }); }) },
      { name: "quarantined", run: fresh(async (h) => { await h.start("case-04-prompt-injection"); await as(h, { decision: "approve", option: "SUBMIT" }); }) },
      { name: "redrafted", run: fresh(async (h) => { await h.start("case-02-self-correction"); }) },
    ];
  },
};

// Part 2 is recorded after the core scenarios are defined, and shares its approval helper.
SCENARIOS.wrenfield2 = async () => {
  const [approved] = await SCENARIOS.wrenfield();
  const c3 = (await lesson("lib/data.ts")).loadCase("case-03-hitl-escalation");
  return [
    approved,
    { name: "replayed", run: async (h) => { await approved.run(h); h.forget(); await h.rewind("commit_review"); } },
    { name: "what if", run: async (h) => { await h.start("case-03-hitl-escalation"); h.forget(); await h.rewind("route_authority", { securityFlags: ["INSTRUCTION_LIKE_CONTENT"] }, "validate_review"); } },
    { name: "rejected", run: async (h) => { await h.start("case-03-hitl-escalation"); await h.resume({ decision: "reject", by: c3.input.clinicianId, reason: "waiting for a cardiology opinion" }); } },
    { name: "next visit", run: async (h) => { await h.start("case-03-hitl-escalation"); } },
  ];
};

// The other four cases: one run each, plus a second one that rejects at the pause.
// The approved run goes first, so it starts on an empty database and nothing in it looks like a repeat.
for (const [n, caseId] of [["1", "case-01-clean-auto"], ["2", "case-02-self-correction"], ["4", "case-04-prompt-injection"], ["5", "case-05-transient-failure"]]) {
  SCENARIOS[`wrenfield-case${n}`] = async () => {
    const { signApproval } = await lesson("lib/token.ts");
    const { startInput } = await lesson("lib/resolve.ts");
    const by = startInput(caseId).session.clinicianId; // the signed-in clinician, from the token
    const approved: Scenario = { name: "approved", run: async (h) => {
      await h.start(caseId);
      if (n === "1") return; // routine: no pause
      const v = await h.values(); const packet = await h.packet();
      const exp = 4102444800000;
      if (n === "5") process.env.FAULT = "lost-reply"; // the order goes through, its reply is "lost"
      await h.resume({ decision: "approve", by, exp, token: signApproval({ tenantId: v.session.tenantId, approver: by, reviewId: packet.reviewId, hash: packet.packetHash, exp }) });
      delete process.env.FAULT;
    } };
    const rejected: Scenario = { name: "rejected", run: async (h) => { await h.start(caseId); await h.resume({ decision: "reject", by }); } };
    return n === "1" ? [approved] : [approved, rejected];
  };
}

// The other companies' cases: one run each, approving wherever the graph pauses. Each capture starts from a fresh work folder.
const CASE_IDS: Record<string, string> = { "1": "case-01-clean-auto", "2": "case-02-self-correction", "4": "case-04-prompt-injection", "5": "case-05-transient-failure" };
if (other) {
  const [, , n] = other;
  SCENARIOS[company] = async () => {
    const mint = folder === "brackwater" ? (await lesson("lib/approval.ts")).mintToken : undefined;
    const approval = async (h: Harness) => {
      const v = await h.values(); const packet: any = await h.packet();
      if (folder === "brackwater") return { decision: "approve", token: mint(h.thread, v.submissionId, v.packetHash, 1e12) };
      if (folder === "corvane") return { decision: "approve", approver: "qp@corvane-cc.example" };
      if (folder === "fellwright") return { decision: "approve", approver: v.billingPartner, option: packet.options?.includes(packet.recommended) ? packet.recommended : packet.options?.[0] };
      return { decision: "approve" };
    };
    return [{ name: "approved", run: async (h) => {
      if (n === "5") process.env.FAULT = "lost-reply"; // the write goes through, its reply is "lost"
      await h.start(CASE_IDS[n]);
      for (let pauses = 0; pauses < 3 && (await h.packet()); pauses++) await h.resume(await approval(h));
      delete process.env.FAULT;
    } }];
  };
}

// ---------- turning two states into what a reader needs ----------
const SECRET = new Set(["token", "exp"]);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Hides signed tokens and expiry times (they change on every run and mean nothing to a reader). Everything else is kept whole. */
function mask(v: any, key = ""): any {
  if (SECRET.has(key) && v != null) return "(signed, hidden)";
  if (Array.isArray(v)) return v.map((x) => mask(x));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mask(x, k)]));
  return v;
}
function diff(before: any, after: any) {
  const changed: Record<string, { before?: any; after?: any; added?: any }> = {};
  for (const key of Object.keys(after)) {
    const b = before[key], a = after[key];
    if (same(a, b)) continue;
    changed[key] = Array.isArray(a) && Array.isArray(b) && same(a.slice(0, b.length), b)
      ? { added: mask(a.slice(b.length)) } // lists that only grew
      : { before: b === undefined ? undefined : mask(b, key), after: mask(a, key) };
  }
  return changed;
}

// ---------- match the page's steps to the visits ----------
const { buildGraph } = await lesson("graph.ts");
const stepsFile = (name: string) => import(pathToFileURL(resolve(process.env.WALK!, "src", folder, name)).href);
let PATH: any[] = other ? [] : caseNo ? (await stepsFile("cases.ts")).CASES[caseNo].path : (await stepsFile(part2 ? "path2.ts" : "path.ts")).PATH;
// One store for every Part 2 run, so a rejection in one is remembered in the next.
const store = part2 ? new (await import("@langchain/langgraph")).InMemoryStore() : undefined;
const scenarios = await SCENARIOS[company]();
const runs: Visit[][] = [];
for (const s of [...scenarios].sort((a, b) => Number(!!b.first) - Number(!!a.first)))
  runs[scenarios.indexOf(s)] = await record(() => buildGraph(new MemorySaver(), store), s);
if (other) {
  const loops = new Set(buildGraph().getGraph().edges.filter((e: any) => e.source === e.target).map((e: any) => e.source));
  // A resume runs the gate again. Without a self-arrow on the graph, that second visit isn't a step of its own.
  PATH = [{ node: "__start__" }, ...runs[0].filter((v, i) => !(!v.waiting && runs[0][i - 1]?.waiting && runs[0][i - 1].node === v.node && !loops.has(v.node))), { node: "__end__" }];
}
const { closeAll, mcp } = await lesson("lib/mcp.ts").catch(() => ({}) as any);
await (closeAll?.() ?? mcp?.close?.());

let run = 0, at = 0, fresh = true;
const steps = PATH.map((p: any, i: number) => {
  if (p.node === "__start__") { run = 0; at = 0; fresh = true; return null; }
  if (p.node === "__end__") { const here = run; run++; at = 0; fresh = true; return { node: p.node, run: scenarios[here]?.name, ended: true, whole: mask(runs[here]?.at(-1)?.after ?? {}) }; }
  if (p.jump && !fresh) { run++; at = 0; }
  fresh = false;
  for (let tries = 0; ; tries++) {
    const found = runs[run]?.findIndex((v, j) => j >= at && v.node === p.node) ?? -1;
    if (found >= 0) {
      const v = runs[run][found]; at = found + 1;
      return { node: p.node, run: scenarios[run].name, waiting: v.waiting, packet: v.packet, failed: v.failed, calls: v.calls?.length ? v.calls : undefined, changed: v.waiting || v.failed ? {} : diff(v.before, v.after), whole: mask(v.after) };
    }
    if (run + 1 >= runs.length) runs.forEach((r, k) => console.log(`run ${scenarios[k].name}: ` + r.map((v) => v.node + (v.waiting ? "?" : "") + (v.failed ? `!(${v.failed})` : "")).join(" > ")));
    if (++run >= runs.length) throw new Error(`${company}: step ${i + 1} (${p.node}) matches no node visit in any run`);
    at = 0;
  }
});
// Many steps share one whole state (a pause, an end, a node that only logs). Keep each distinct state once.
const states: unknown[] = [];
const slot = (w: unknown) => { const key = JSON.stringify(w); let i = states.findIndex((x) => JSON.stringify(x) === key); if (i < 0) i = states.push(w) - 1; return i; };
const saved = steps.map((st: any) => (st && st.whole ? { ...st, whole: slot(st.whole) } : st));
writeFileSync(out, JSON.stringify({ steps: saved, states }) + "\n");
console.log(steps.map((s: any, i: number) => `${String(i + 1).padStart(2)} ${PATH[i].node.padEnd(26)} ${s ? `${s.run}${s.waiting ? " (waiting)" : ""}${s.failed ? " (refused)" : ""}: ${Object.keys(s.changed ?? {}).join(", ")}` : "-"}`).join("\n"));
process.exit(0);
