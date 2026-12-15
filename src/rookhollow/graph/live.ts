// Run the cases with the real model and save what happened.  npm run rook:live [case-id]
// Needs Ollama running. The model's wording can differ from run to run, so these records are evidence of one run, not expected values.
import { mkdirSync, writeFileSync } from "node:fs";
import { CASES } from "../lib/data.js";
import { ANSWERS } from "./run.js";
import { liveModel } from "./live-model.js";
import { playGraph } from "./play.js";

const dir = new URL("../../../portfolio/rookhollow-ops/evidence/live-runs/", import.meta.url);
mkdirSync(dir, { recursive: true });
const wanted = process.argv[2] ? [process.argv[2]] : CASES.filter((c) => !c.startsWith("variant"));
for (const caseId of wanted) {
  const started = Date.now();
  const r = await playGraph(caseId, structuredClone(ANSWERS[caseId] ?? []), { model: liveModel(), loseReplyOnce: caseId.startsWith("case-05") ? "rollback_deploy" : undefined });
  const record = {
    caseId, ranAt: new Date().toISOString(), seconds: Math.round((Date.now() - started) / 1000),
    models: process.env.ROOK_MODELS ?? "qwen4:35b-a3b,gemma4:12b", finalStatus: r.state.status ?? (r.waiting ? "WAITING FOR A PERSON" : "UNKNOWN"), tier: r.state.tier, tierReasons: r.state.tierReasons,
    findings: r.state.findings, plan: r.state.plan, violationsSeen: r.visits.filter((v) => v.node === "validate_plan").map((v) => v.after.violations),
    log: r.state.log, world: r.world, otherCustomerRestarts: r.otherRestarts, auditChainIntact: r.auditIntact,
  };
  writeFileSync(new URL(`${caseId}.json`, dir), JSON.stringify(record, null, 2) + "\n");
  console.log(`${caseId}: ${record.finalStatus} in ${record.seconds}s; plan: ${r.state.plan?.map((a) => a.tool).join(", ") || "none"}`);
}
process.exit(0);
