// The control panel's server: the queue, the workers, the approval service and the kill switches behind a small JSON API.
// It is the control plane, so it never calls a model itself; the workers it runs may.  npm run rook:panel
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { startPlatform } from "../graph/platform.js";
import { workOnce } from "../graph/worker.js";
import { verifyAudit } from "../lib/gateway.js";
import { asTenant } from "../lib/db.js";

const PANEL = new URL("../../../portfolio/rookhollow-ops/control-panel.html", import.meta.url);

/** Demo alerts the panel can raise, one per case plus the nightly triage. */
export const SCENARIOS: Record<string, { label: string; alert: { serviceId: string; name: string }; payload: any }> = {
  oom: { label: "Pod out of memory (case 1)", alert: { serviceId: "alf-pay", name: "PodOOMKilled" }, payload: { caseId: "case-01-clean-auto" } },
  bad: { label: "Plan too big (case 2)", alert: { serviceId: "alf-pay", name: "HighErrorRate" }, payload: { caseId: "case-02-self-correction" } },
  release: { label: "Bad release, needs approval (case 3)", alert: { serviceId: "alf-pay", name: "PaymentFailures" }, payload: { caseId: "case-03-hitl-escalation" } },
  attack: { label: "Attack hidden in a log (case 4)", alert: { serviceId: "alf-pay", name: "ErrorBurstWithOddLog" }, payload: { caseId: "case-04-prompt-injection" } },
  triage: { label: "Nightly vulnerability triage (second workflow)", alert: { serviceId: "alf-pay", name: "nightly-triage" }, payload: { workflow: "triage", input: {} } },
};

export async function startPanel(options: { port?: number; autoWork?: boolean; model?: any } = {}) {
  const p = await startPlatform({ model: options.model });
  const { platform, clock } = p;
  const began = Date.now(), base = clock.ms;
  let nextWorker = 1;
  const work = async () => workOnce(platform, `worker-${(nextWorker++ % 2) + 1}`).catch((e) => ({ outcome: `FAILED: ${e.message}` }));
  const timer = options.autoWork === false ? undefined : setInterval(async () => { clock.ms = base + (Date.now() - began); await work(); }, 700);

  const approvers = platform.seed.approvers.map((a: any) => ({ id: a.approverId, name: a.name, tenant: a.tenantId, services: a.serviceIds }));
  const state = async () => ({
    runs: await platform.queue.list(), controls: await platform.queue.controls(), approvers, tenants: platform.seed.tenants,
    scenarios: Object.entries(SCENARIOS).map(([id, s]) => ({ id, label: s.label })),
    audit: await Promise.all(platform.seed.tenants.map(async (t: any) => ({
      tenant: t.tenantId, intact: (await verifyAudit(platform.gateway.pool, t.tenantId)) === null,
      rows: await asTenant(platform.gateway.pool, t.tenantId, async (db) => (await db.query("SELECT seq, run_id, entry FROM audit ORDER BY seq DESC LIMIT 12")).rows.map((r: any) => ({ seq: Number(r.seq), run: r.run_id, ...JSON.parse(r.entry) }))),
    }))),
  });

  const act: Record<string, (b: any) => Promise<unknown>> = {
    ingest: async (b) => { const s = SCENARIOS[b.scenario]; if (!s) throw new Error("unknown scenario"); return platform.queue.ingest(s.alert, s.payload); },
    work: async () => work(),
    approve: async (b) => platform.queue.approve(b.runId, b.approverId, platform.now()),
    reject: async (b) => platform.queue.answer(b.runId, { decision: "reject", by: b.approverId }),
    kill: async (b) => platform.queue.kill(b.runId),
    pause: async (b) => platform.queue.pause(b.tenantId, b.paused !== false),
  };

  const text = (res: any, code: number, body: string, type = "text/plain; charset=utf-8") => res.writeHead(code, { "content-type": type, "cache-control": "no-store" }).end(body);
  const server: Server = createServer(async (req, res) => {
    const host = req.headers.host ?? "";
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) return text(res, 403, "Forbidden");
    try {
      if (req.method === "GET" && req.url === "/") return text(res, 200, readFileSync(PANEL, "utf8"), "text/html; charset=utf-8");
      if (req.method === "GET" && req.url === "/api/state") return text(res, 200, JSON.stringify(await state()), "application/json");
      const name = req.url?.match(/^\/api\/(\w+)$/)?.[1];
      if (req.method === "POST" && name && act[name]) {
        if (req.headers.origin !== `http://${host}` || req.headers["content-type"] !== "application/json") return text(res, 403, "Forbidden");
        let body = ""; for await (const c of req) body += c;
        return text(res, 200, JSON.stringify(await act[name](JSON.parse(body || "{}")) ?? null), "application/json");
      }
      text(res, 404, "Not found");
    } catch (e: any) { text(res, 400, String(e.message ?? e)); }
  });
  await new Promise<void>((ok) => server.listen(options.port ?? 0, "127.0.0.1", ok));
  const port = (server.address() as any).port as number;
  return { url: `http://127.0.0.1:${port}`, platform, clock, work, close: async () => { clearInterval(timer); server.close(); await p.close(); } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const panel = await startPanel({ port: Number(process.env.PORT ?? 4700) });
  console.log(`Rookhollow control panel: ${panel.url}`);
}
