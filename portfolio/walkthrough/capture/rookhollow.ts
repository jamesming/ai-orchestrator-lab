// Runs Rookhollow's real graph (src/rookhollow) on each case and saves what every node changed, for the "What comes out" view.
// Unlike the lesson companies there is no scratch copy: the graph is run where it lives. Needs local Postgres.
//   npx tsx portfolio/walkthrough/capture/rookhollow.ts          (from the repo root; `npm run capture:rook` does it)
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { playGraph, type Answer, type Visit } from "../../../src/rookhollow/graph/play.js";
import { PATH } from "../src/rookhollow/path.js";
import { investigatePrompt, planPrompt } from "../../../src/rookhollow/graph/prompts.js";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const evidenceDir = here("../../rookhollow-ops/evidence/graph-runs/");
mkdirSync(evidenceDir, { recursive: true });

const priya = (over: Partial<Answer> = {}) => ({ decision: "approve", by: "u-priya", ...over }) as Answer;
type Scenario = { name: string; caseId: string; answers: Answer[]; lose?: string };

// The main walk is case 3: a person approves, then two roads not taken from the same pause.
const MAIN: Scenario[] = [
  { name: "approved", caseId: "case-03-hitl-escalation", answers: [priya()] },
  { name: "rejected", caseId: "case-03-hitl-escalation", answers: [{ decision: "reject", by: "u-priya" }] },
  { name: "expired", caseId: "case-03-hitl-escalation", answers: [priya({ expired: true } as any)] },
];
const OTHERS: Record<number, Scenario> = {
  1: { name: "usual", caseId: "case-01-clean-auto", answers: [] },
  2: { name: "usual", caseId: "case-02-self-correction", answers: [] },
  4: { name: "usual", caseId: "case-04-prompt-injection", answers: [] },
  5: { name: "usual", caseId: "case-05-transient-failure", answers: [priya()], lose: "rollback_deploy" },
};

// ---------- turning two states into what a reader needs ----------
const SECRET = new Set(["token", "exp"]);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Hides signed tokens (they change on every run and mean nothing to a reader). Everything else is kept whole. */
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
      ? { added: mask(a.slice(b.length)) }
      : { before: b === undefined ? undefined : mask(b, key), after: mask(a, key) };
  }
  return changed;
}
const maskCalls = (calls: Visit["calls"]) => calls.map((c) => ({ ...c, args: mask(c.args) }));

async function record(s: Scenario) {
  const r = await playGraph(s.caseId, structuredClone(s.answers), { loseReplyOnce: s.lose, viaQueue: true });
  return { r, visits: r.visits };
}

/** Saves a walk: each distinct whole state once, and each step points to its state by number. */
function save(file: string, steps: any[]) {
  const states: unknown[] = [];
  const slot = (w: unknown) => { const key = JSON.stringify(w); let i = states.findIndex((x) => JSON.stringify(x) === key); if (i < 0) i = states.push(w) - 1; return i; };
  writeFileSync(file, JSON.stringify({ steps: steps.map((st) => (st?.whole ? { ...st, whole: slot(st.whole) } : st)), states }) + "\n");
}
const stepOf = (name: string, v: Visit) => ({
  node: v.node, run: name, waiting: v.waiting, packet: v.packet ? mask(v.packet) : undefined, calls: v.calls.length ? maskCalls(v.calls) : undefined,
  changed: v.waiting ? {} : diff(v.before, v.after), whole: mask(v.after),
});
const endOf = (name: string, v: Visit[]) => ({ node: "__end__", run: name, ended: true, whole: mask(v.at(-1)?.after ?? {}) });

/** The evidence file for one run: what a reader can open and check the page against. */
function evidence(name: string, r: Awaited<ReturnType<typeof playGraph>>) {
  const file = `${evidenceDir}${r.caseId}${name === "usual" || name === "approved" ? "" : "-" + name}.json`;
  writeFileSync(file, JSON.stringify({
    caseId: r.caseId, run: name, finalStatus: r.state.status, tier: r.state.tier, tierReasons: r.state.tierReasons,
    road: r.visits.filter((v) => !v.waiting).map((v) => v.node),
    findings: r.state.findings, plan: r.state.plan,
    violationsSeen: r.visits.filter((v) => v.node === "validate_plan").map((v) => v.after.violations),
    log: r.state.log, outcomes: r.state.outcomes ?? [], securityFlags: r.state.securityFlags,
    gatewayCalls: maskCalls(r.calls).map((c) => ({ tool: c.tool, args: c.args, result: c.result, ...(c.error ? { error: c.error } : {}) })),
    world: r.world, otherCustomerRestarts: r.otherRestarts, auditChainIntact: r.auditIntact,
  }, null, 2) + "\n");
}

// ---------- main walk: match the page's steps to the visits, in order ----------
{
  const runs = [];
  for (const s of MAIN) runs.push({ s, ...(await record(s)) });
  runs.forEach(({ s, r }) => evidence(s.name, r));
  let run = 0, at = 0, fresh = true;
  const steps = PATH.map((p, i) => {
    if (p.node === "__start__") { run = 0; at = 0; fresh = true; return null; }
    if (p.node === "__end__") { const here = run; run++; at = 0; fresh = true; return endOf(runs[here].s.name, runs[here].visits); }
    if (p.jump && !fresh) { run++; at = 0; }
    fresh = false;
    for (;;) {
      const found = runs[run]?.visits.findIndex((v, j) => j >= at && v.node === p.node) ?? -1;
      if (found >= 0) { at = found + 1; return stepOf(runs[run].s.name, runs[run].visits[found]); }
      if (++run >= runs.length) throw new Error(`step ${i + 1} (${p.node}) matches no node visit in any run`);
      at = 0;
    }
  });
  save(here("../src/rookhollow/state.generated.json"), steps);
  console.log(`main walk: ${steps.length} steps`);
}

// ---------- the other cases: the steps are the road the run really took ----------
for (const [n, s] of Object.entries(OTHERS)) {
  const { r, visits } = await record(s);
  evidence(s.name, r);
  // A resume runs the gate again. It is not a step of its own.
  const road = visits.filter((v, i) => !(!v.waiting && visits[i - 1]?.waiting && visits[i - 1].node === v.node));
  save(here(`../src/rookhollow/cases/state-${n}.generated.json`), [null, ...road.map((v) => stepOf(s.name, v)), endOf(s.name, visits)]);
  console.log(`case ${n}: ${road.length + 2} steps (${road.map((v) => v.node).join(" > ")})`);
}
// The prompts the model steps really send, from the real functions, with stand-ins for the run's data.
const file = "src/rookhollow/graph/prompts.ts";
writeFileSync(here("../src/rookhollow/prompts.generated.json"), JSON.stringify({
  investigate: { ask: "investigatePrompt", file, extra: "Sent with it: the shape the reply must fit (TurnSchema): one read tool for one service, or a list of findings.",
    text: investigatePrompt({ caseId: "", turn: 0, seen: ["‹the cleaned log lines›", "‹what each read returned so far›"] }) },
  plan_actions: { ask: "planPrompt", file, extra: "Sent with it: the shape the reply must fit (PlanSchema): one to six typed actions, each with its evidence.",
    text: planPrompt({ findings: ["‹the findings›"], violations: ["‹on a retry only: the checker's complaints›"], serviceId: "‹the alert's service›", pods: ["‹its pods›"] }) },
}, null, 2) + "\n");
process.exit(0);
