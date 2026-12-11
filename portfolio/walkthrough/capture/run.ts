// Runs the real lesson graph on a few cases and records what each node changed in the shared state.
// Started from capture.mjs, inside the scratch project (so the lesson's relative paths work).
//   Step list = what the page shows. Each step is matched to the node visit it describes, in order.
import { Command, MemorySaver } from "@langchain/langgraph";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const company = process.argv[2];
const out = process.argv[3];
const lesson = (file: string) => import(pathToFileURL(resolve("src", company, file)).href);
process.env.WREN_DB = "work/capture.sqlite";

type Call = { server: string; tool: string; args: unknown; result?: unknown; error?: string };
type Visit = { node: string; before: any; after: any; waiting?: boolean; packet?: unknown; failed?: string; calls?: Call[] };
type Harness = { start: (caseId: string) => Promise<void>; resume: (value: unknown) => Promise<void>; values: () => Promise<any>; packet: () => Promise<any>; thread: string };
/** `first`: run before the others (they share one work database), though it is matched to the page in list order. */
type Scenario = { name: string; first?: boolean; run: (h: Harness) => Promise<void> };

/** Every tool call since the last time we looked, named the same way for all three companies. */
(globalThis as any).__calls = [];
const takeCalls = (): Call[] => ((globalThis as any).__calls as any[]).splice(0).map((c) => {
  const a: any[] = c.args;
  const [server, tool, args] = company === "wrenfield" ? ["chart", a[1], a[2]]
    : company === "larkmoor" ? ["rights", a[0], a[1]]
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
  const drain = async (input: unknown) => {
    try {
      for await (const [mode, chunk] of await graph.stream(input, { ...config, streamMode: ["updates", "values"] })) {
        if (mode === "updates") { pending = Object.keys(chunk).filter((k) => k !== "__interrupt__"); calls = takeCalls(); }
        else { for (const node of pending) push({ node, after: JSON.parse(JSON.stringify(chunk)), calls }); pending = []; calls = []; }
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
    start: (caseId) => { config.configurable.thread_id = caseId; return drain({ caseId }); },
    resume: (value) => drain(new Command({ resume: value })),
    values: async () => (await graph.getState(config)).values,
    packet: async () => (await graph.getState(config)).tasks.flatMap((t: any) => t.interrupts)[0]?.value,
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
};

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
const { PATH } = await import(pathToFileURL(resolve(process.env.WALK!, "src", company, "path.ts")).href);
const scenarios = await SCENARIOS[company]();
const runs: Visit[][] = [];
for (const s of [...scenarios].sort((a, b) => Number(!!b.first) - Number(!!a.first)))
  runs[scenarios.indexOf(s)] = await record(() => buildGraph(new MemorySaver()), s);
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
