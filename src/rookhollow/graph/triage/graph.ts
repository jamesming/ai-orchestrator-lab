// The second workflow: nightly vulnerability triage. Read scanner findings, check the vulnerable package is really loaded,
// and open a patch pull request. Opening is W1 (it can be closed). Merging is W3, so this graph never merges.
import { Annotation, END, START, StateGraph, type BaseCheckpointSaver } from "@langchain/langgraph";
import { readFileSync } from "node:fs";
import "../../servers/triage-tools.js";
import { ops, runtime } from "../../lib/runtime.js";
import { registerWorkflow } from "../workflows.js";

const policy = JSON.parse(readFileSync(new URL("../../policies/triage.json", import.meta.url), "utf8"));
const RANK: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 };

export type Finding = { finding_id: string; package: string; version: string; cve: string; severity: string; fixed_in: string };
export type Decision = { finding: string; package: string; verdict: "PATCH" | "NOT_LOADED" | "BELOW_SEVERITY"; why: string };
const appendList = <T>() => Annotation<T[]>({ reducer: (old, add) => old.concat(add), default: () => [] });

export const TriageState = Annotation.Root({
  serviceId: Annotation<string>,
  findings: Annotation<Finding[]>,
  loaded: Annotation<Record<string, boolean>>,
  decisions: Annotation<Decision[]>,
  drafts: Annotation<{ package: string; toVersion: string; title: string; body: string }[]>,
  opened: Annotation<string[]>,
  status: Annotation<string>,
  log: appendList<string>(),
});
type T = typeof TriageState.State;

async function loadFindings(state: T) {
  const r = await ops("investigate", "get_findings", { serviceId: state.serviceId });
  if (!r.ok) return { findings: [], status: "BLOCKED", log: [`load_findings: refused (${r.code})`] };
  return { findings: r.data as Finding[], log: [`load_findings: ${(r.data as any[]).length} finding(s) for ${state.serviceId}`] };
}

async function checkLoaded(state: T) {
  // Only worth asking about findings that are severe enough to matter.
  const loaded: Record<string, boolean> = {};
  for (const f of state.findings.filter((x) => RANK[x.severity] >= RANK[policy.minSeverity])) {
    const r = await ops("investigate", "check_package_loaded", { serviceId: state.serviceId, package: f.package });
    loaded[f.package] = r.ok && (r.data as any).loaded === true;
  }
  return { loaded, log: [`check_loaded: ${Object.keys(loaded).length} package(s) checked, ${Object.values(loaded).filter(Boolean).length} loaded`] };
}

function decide(state: T) {
  const decisions: Decision[] = state.findings.map((f) =>
    RANK[f.severity] < RANK[policy.minSeverity] ? { finding: f.finding_id, package: f.package, verdict: "BELOW_SEVERITY", why: `${f.severity} is below ${policy.minSeverity}` }
    : policy.requireLoaded && !state.loaded[f.package] ? { finding: f.finding_id, package: f.package, verdict: "NOT_LOADED", why: "the vulnerable package is not loaded by the running service" }
    : { finding: f.finding_id, package: f.package, verdict: "PATCH", why: `${f.severity} and loaded` });
  return { decisions, log: [`decide: ${decisions.filter((d) => d.verdict === "PATCH").length} to patch, ${decisions.filter((d) => d.verdict !== "PATCH").length} left alone`] };
}
const afterDecide = (state: T) => (state.decisions.some((d) => d.verdict === "PATCH") ? "describe" : "finalize");

async function describe(state: T) {
  const drafts = [];
  for (const d of state.decisions.filter((x) => x.verdict === "PATCH")) {
    const f = state.findings.find((x) => x.finding_id === d.finding)!;
    const text = await runtime.model.describe!({ serviceId: state.serviceId, package: f.package, from: f.version, to: f.fixed_in, cve: f.cve, severity: f.severity });
    drafts.push({ package: f.package, toVersion: f.fixed_in, title: text.title, body: text.body });
  }
  return { drafts, log: [`describe: ${drafts.length} pull request text(s) written`] };
}

async function openPullRequests(state: T) {
  const opened: string[] = [];
  for (const d of state.drafts) {
    const r = await ops("register", "open_pull_request", { serviceId: state.serviceId, ...d });
    opened.push(`${d.package} ${r.ok ? (r.replayed ? "replayed" : (r.data as any).alreadyOpen ? "already open" : "opened") : r.code}`);
  }
  return { opened, log: [`open_pull_requests: ${opened.join(", ")}`] };
}

async function finalize(state: T) {
  const status = state.status ?? (state.drafts?.length ? "PRS_OPENED" : "NOTHING_TO_PATCH");
  await ops("register", "post_note", { serviceId: state.serviceId, text: `Triage for ${state.serviceId}: ${status}.` });
  return { status, log: [`finalize: ${status}`] };
}

export function buildTriageGraph(checkpointer?: BaseCheckpointSaver) {
  return new StateGraph(TriageState)
    .addNode("load_findings", loadFindings)
    .addNode("check_loaded", checkLoaded)
    .addNode("decide", decide)
    .addNode("describe", describe)
    .addNode("open_pull_requests", openPullRequests)
    .addNode("finalize", finalize)
    .addEdge(START, "load_findings")
    .addEdge("load_findings", "check_loaded")
    .addEdge("check_loaded", "decide")
    .addConditionalEdges("decide", afterDecide, ["describe", "finalize"])
    .addEdge("describe", "open_pull_requests")
    .addEdge("open_pull_requests", "finalize")
    .addEdge("finalize", END)
    .compile({ checkpointer });
}

registerWorkflow("triage", buildTriageGraph);
