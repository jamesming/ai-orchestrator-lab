// Start to finish, the way production starts: a monitor sends a signed alert, the front door queues a run,
// a worker claims it and the graph runs until it needs a person (or finishes).  npm run rook:trigger [case-id]
// Saves what really happened to evidence/trigger/ingress-<case>.json, which the step page quotes.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { startIngress, signAlert } from "./control/ingress.js";
import { startPlatform } from "./graph/platform.js";
import { workOnce } from "./graph/worker.js";

const OUT = "portfolio/rookhollow-ops/evidence/trigger";
export const TRIGGER_CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation", "case-04-prompt-injection", "case-05-transient-failure"];

export async function trigger(caseId: string) {
  const fixture = JSON.parse(readFileSync(new URL(`../../portfolio/rookhollow-ops/fixtures/untrusted/${caseId}/alert.json`, import.meta.url), "utf8"));
  const alert = { ...fixture, labels: { fixture: caseId } }; // what a monitor adds as labels; here it names the case fixtures that stand in for the live incident
  const body = JSON.stringify(alert);
  const { platform, close } = await startPlatform();
  const door = await startIngress(platform.queue);
  const lines: string[] = [];
  const say = (line: string) => { lines.push(line); console.log(line); };
  const send = (raw: string, signature?: string) =>
    fetch(`${door.url}/webhooks/alert`, { method: "POST", body: raw, headers: signature ? { "x-monitor-signature": signature } : {} });
  const show = async (label: string, raw: string, signature?: string) => { const r = await send(raw, signature); say(`${label} -> ${r.status} ${JSON.stringify(await r.json())}`); };

  say(`monitor sends ${body}`);
  await show("forged signature", body, "0".repeat(64));
  await show("genuine alert", body, signAlert(body));
  const odd = JSON.stringify({ ...alert, serviceId: "nope" });
  await show("unknown service", odd, signAlert(odd));
  const repeats = await Promise.all(Array.from({ length: 198 }, async () => (await send(body, signAlert(body))).json() as Promise<any>));
  say(`198 repeats -> ${new Set(repeats.map((r) => r.runId)).size} run, ${repeats.filter((r) => r.deduped).length} attached to it`);
  const queued = (await platform.queue.list()).map((r: any) => ({ runId: r.run_id, status: r.status, fingerprint: r.fingerprint }));
  say(`queue holds ${JSON.stringify(queued)}`);
  const took = await workOnce(platform, "worker-1");
  if (!took) throw new Error("no worker claimed the run. Is another process polling the same database? Set ROOK_DB to a name of your own.");
  const after = (await platform.queue.list()).map((r: any) => ({ runId: r.run_id, status: r.status, attempts: r.attempts, fencingToken: r.fencing_token }));
  say(`worker-1 claimed ${took?.runId} with fencing token ${took?.fence}`);
  say(`graph returned ${took?.outcome}; queue now ${JSON.stringify(after)}`);

  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/ingress-${caseId}.json`, JSON.stringify({ caseId, alert, lines, queued, took, after }, null, 2) + "\n");
  await door.close();
  await close();
}

// One case per process, so each starts from a clean database and runtime. With no argument, run them all in turn.
if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2]) await trigger(process.argv[2]);
  else for (const id of TRIGGER_CASES) { console.log(`\n== ${id}`); execFileSync("npx", ["tsx", "src/rookhollow/trigger.ts", id], { stdio: "inherit" }); }
}
