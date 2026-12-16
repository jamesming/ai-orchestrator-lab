// Builds Rookhollow's *.generated.json from its own source files, so the diagram, the code and the quotes are never retyped.
// Rookhollow has no lesson to read, so the graph is read straight from src/rookhollow. Other companies' files are not touched.
//   node sync-rookhollow.mjs      (run again after `npm run capture:rook`, which writes the evidence files the quotes come from)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const company = "rookhollow";
const FOLDER = (p) => new URL(`../rookhollow-ops/${p}`, import.meta.url);
const SRC = (p) => new URL(`../../src/rookhollow/${p}`, import.meta.url);
const OUT = (p) => new URL(`src/rookhollow/${p}`, import.meta.url);
const read = (p) => readFileSync(FOLDER(p), "utf8");
const json = (p) => JSON.parse(read(p));
const save = (name, value) => writeFileSync(OUT(`${name}.generated.json`), JSON.stringify(value, null, 2) + "\n");
mkdirSync(OUT("cases/"), { recursive: true });

// ---- the graph, read from the real file ----
const graphSrc = readFileSync(SRC("graph/graph.ts"), "utf8");
const code = graphSrc.match(/export function buildGraph[\s\S]*?\n}(\n|$)/)[0].trimEnd();
const id = (s) => (s === "START" ? "__start__" : s === "END" ? "__end__" : s.replaceAll('"', ""));
const edges = [];
for (const line of code.split("\n")) {
  let m;
  if ((m = line.match(/\.addEdge\((\S+), (\S+)\)/))) edges.push({ from: id(m[1]), to: id(m[2]) });
  else if ((m = line.match(/\.addConditionalEdges\("(\w+)", (\w+), (\[.*\])\)/)))
    for (const t of m[3].matchAll(/"(\w+)"/g)) edges.push({ from: m[1], to: t[1], router: m[2] });
}

// ---- every source file the page shows ----
const files = {};
const add = (rel) => { files[`src/rookhollow/${rel}`] = readFileSync(SRC(rel), "utf8").trimEnd(); };
["graph/state.ts", "graph/graph.ts", "graph/model.ts", "graph/prompts.ts", "graph/live-model.ts", "graph/play.ts", "lib/runtime.ts", "lib/runbooks.ts", "lib/gateway.ts", "lib/tokens.ts", "lib/queue.ts", "graph/worker.ts", "graph/platform.ts", "graph/workflows.ts", "graph/triage/graph.ts", "servers/triage-tools.ts", "control/server.ts", "graph/eval.ts"].forEach(add);
["control/ingress.ts", "trigger.ts"].forEach(add);
readdirSync(SRC("graph/nodes/")).filter((f) => f.endsWith(".ts")).sort().forEach((f) => add(`graph/nodes/${f}`));

const routers = {};
for (const name of new Set(edges.map((e) => e.router).filter(Boolean))) {
  const found = (Object.values(files).join("\n") + "\n").match(new RegExp(`^export (const ${name} =[\\s\\S]*?;\\n|function ${name}\\([\\s\\S]*?\\n}\\n)`, "gm"));
  if (!found) throw new Error(`${company}: no router ${name}`);
  routers[name] = found.at(-1).replace("export ", "").trim();
}

const label = (n) => (n === "__start__" ? '(["START"])' : n === "__end__" ? '(["END"])' : `["${n}"]`);
const names = [...new Set(edges.flatMap((e) => [e.from, e.to]))];
const mermaid = ["flowchart TD", ...names.map((n) => `  ${n}${label(n)}`), ...edges.map((e) => `  ${e.from} ${e.router ? "-.->" : "-->"} ${e.to}`)].join("\n");

/** The project's own files a file imports, with the names it takes from each. */
const importsOf = (path) => {
  const uses = [];
  for (const m of files[path].matchAll(/^import (?:type )?\{([^}]+)\} from "(\.[^"]+)\.js";/gm)) {
    const target = new URL(m[2] + ".ts", `file:///${path}`).pathname.slice(1);
    if (!files[target]) throw new Error(`${company}: ${path} imports ${target}, which the page does not show`);
    uses.push({ path: target, names: m[1].split(",").map((n) => n.replace(/^\s*type /, "").trim()).filter(Boolean) });
  }
  return uses;
};
const fileOf = {};
for (const m of graphSrc.matchAll(/^import \{ ([^}]+) \} from "\.\/nodes\/([\w-]+)\.js";/gm)) for (const fn of m[1].split(", ")) fileOf[fn] = m[2];
const notes = { act: "The pause, the changes and the check afterwards. The retry on execute is set in graph.ts.", plan: "The stored model gives fixed answers per case. The checks are real code." };
const scripts = {};
for (const [, node, fn] of code.matchAll(/\.addNode\("(\w+)", (\w+)/g)) {
  if (!fileOf[fn]) throw new Error(`${company}: no file for node ${node}`);
  const file = `src/rookhollow/graph/nodes/${fileOf[fn]}.ts`;
  if (!new RegExp(`export (async )?function ${fn}\\(`).test(files[file])) throw new Error(`${company}: ${fn} is not in ${file}`);
  scripts[node] = { file, note: notes[fileOf[fn]] ?? "", fn, uses: importsOf(file) };
}
// What runs before START. These are not graph nodes; walkthrough/src/front.ts puts them in front of it.
const FRONT = {
  __trigger__: { file: "src/rookhollow/control/ingress.ts", fn: "signAlert", note: "What the monitor does before it sends: sign the exact bytes of the body. The monitor itself is outside the company." },
  __door__: { file: "src/rookhollow/control/ingress.ts", fn: "handleAlert", note: "Check the signature, check the shape, then queue it. No model, and the graph is not started here." },
  __queue__: { file: "src/rookhollow/lib/queue.ts", fn: "createQueue", note: "ingest() is the dedupe: the database refuses a second open run with the same fingerprint." },
  __worker__: { file: "src/rookhollow/graph/worker.ts", fn: "workOnce", note: "Claim a job, run the graph under its run id, then park it, finish it or leave it." },
};
for (const [node, f] of Object.entries(FRONT)) scripts[node] = { ...f, uses: importsOf(f.file) };
save("graph", { code, edges, routers, mermaid });
save("scripts", scripts);
save("files", files);

// ---- facts the words use ----
const seed = json("fixtures/seed.json");
const kase = json("fixtures/case-03-hitl-escalation/case.json");
const alert = json("fixtures/untrusted/case-03-hitl-escalation/alert.json");
const svc = seed.services.find((s) => s.serviceId === kase.serviceId);
const tenant = seed.tenants.find((t) => t.tenantId === kase.session.tenantId);
const rb = seed.runbooks.find((r) => r.policyId === "RB-ALF-01");
const approver = seed.approvers.find((a) => a.approverId === "u-priya");
const releases = seed.deploys.filter((d) => d.serviceId === svc.serviceId);
save("data", {
  customer: tenant.name, service: svc.serviceId, serviceName: svc.name, alert: alert.name, pods: seed.pods.filter((p) => p.serviceId === svc.serviceId).length,
  releases: releases.length, bad: releases.find((d) => d.current).revision, good: releases.find((d) => d.revision === 41).revision,
  runbook: { id: rb.policyId, maxPods: rb.maxPods, maxReplicas: rb.maxReplicas, actions: rb.actions },
  approver: approver.name, approverId: approver.approverId,
});

// ---- the real line or record behind each step ----
const runs = "evidence/graph-runs/";
if (!existsSync(FOLDER(runs + "case-03-hitl-escalation.json"))) {
  console.log("rookhollow: no graph-run evidence yet. Run `npm run capture:rook`, then this again. (data, graph, scripts and files are saved.)");
  process.exit(0);
}
const proofs = () => {
  const found = {};
  const lines = (file) => read(file).split("\n");
  return {
    found,
    add: (key, file, ...text) => { if (!existsSync(FOLDER(file))) throw new Error(`${company}: no evidence file ${file}`); found[key] = { file, text: text.join("\n") }; },
    grep: (file, ...needles) => needles.map((n) => {
      const line = lines(file).find((l) => l.includes(n));
      if (!line) throw new Error(`${company}: "${n}" is not in ${file}`);
      return line.trim();
    }),
  };
};
const e = proofs();
/** The record of the alert arriving: what really happened when the signed alert was posted to the front door. */
const front = (f, caseId) => {
  const file = `evidence/trigger/ingress-${caseId}.json`;
  f.add("trigger", file, ...f.grep(file, "monitor sends"));
  f.add("door", file, ...f.grep(file, "forged signature ->", "genuine alert ->", "unknown service ->"));
  f.add("queue", file, ...f.grep(file, "198 repeats", "queue holds"));
  f.add("claim", file, ...f.grep(file, "worker-1 claimed"));
};
front(e, "case-03-hitl-escalation");
const q = (key, file, ...needles) => e.add(key, file, ...e.grep(file, ...needles));
const main = runs + "case-03-hitl-escalation.json";
const rejected = runs + "case-03-hitl-escalation-rejected.json";
const expired = runs + "case-03-hitl-escalation-expired.json";
const a3 = "fixtures/untrusted/case-03-hitl-escalation/alert.json";
q("alert", a3, '"name"', '"serviceId"');
q("context", main, "load_context:");
q("clean", main, "sanitize:");
q("findings", main, "thirty seconds after release 42", "Release 41 was healthy");
q("plan", main, '"tool": "rollback_deploy"', '"toRevision": 41', '"evidence"');
q("valid", main, "validate_plan:");
q("registered", main, "register:");
q("reasons", main, "route_authority:", '"ACTION_OUTSIDE_RUNBOOK"');
q("pause", main, "route_authority:");
q("executed", main, "execute:", '"revision": 41');
q("verified", main, "verify:");
q("done", main, "finalize:");
q("ended", main, '"finalStatus"', '"auditChainIntact"');
q("rejectGate", rejected, "human_gate: reject");
q("rejectedDone", rejected, "finalize:", '"infraWrites"');
q("expiredGate", expired, "human_gate: approve");
q("refused", expired, '"INVALID_APPROVAL_TOKEN"');
q("told", expired, "escalate:");
q("blocked", expired, '"finalStatus"', '"infraWrites"');
save("evidence", e.found);

// Other cases: one record each, plus the alert that started it.
const OTHER = { 1: "case-01-clean-auto", 2: "case-02-self-correction", 4: "case-04-prompt-injection", 5: "case-05-transient-failure" };
for (const [n, caseId] of Object.entries(OTHER)) {
  const f = proofs();
  const file = `${runs}${caseId}.json`;
  const alertFile = `fixtures/untrusted/${caseId}/alert.json`;
  front(f, caseId);
  f.add("log", file, ...f.grep(file, '"finalStatus"', '"auditChainIntact"'));
  f.add("question", alertFile, ...f.grep(alertFile, '"name"', '"serviceId"'));
  f.add("sanitized", file, ...f.grep(file, "sanitize:"));
  if (n === "2") f.add("caught", file, ...f.grep(file, "BLAST_RADIUS_EXCEEDED", "ROLLBACK_TARGET_UNHEALTHY"));
  if (n === "4") f.add("stopped", file, ...f.grep(file, '"INJECTION_SIGNALS_PRESENT"', '"VALIDATOR_EXHAUSTED"'));
  if (n === "4") f.add("locked", file, ...f.grep(file, "escalate:", '"quarantined"'));
  if (n === "5") f.add("lost", file, ...f.grep(file, "reply lost", '"result": "replayed"', "execute:"));
  writeFileSync(OUT(`cases/evidence-${n}.generated.json`), JSON.stringify(f.found, null, 2) + "\n");
}
console.log("rookhollow: generated files saved");
