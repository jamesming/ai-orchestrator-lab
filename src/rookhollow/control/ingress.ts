// The front door. A monitoring tool (Datadog, Prometheus) POSTs an alert here; this checks it is genuine,
// turns it into a queued run, and answers. It never calls a model and never runs the graph: a worker does that later.
//   POST /webhooks/alert   header  x-monitor-signature: <hex HMAC-SHA256 of the raw body>
import { createHmac, timingSafeEqual } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { Queue } from "../lib/queue.js";

const MONITOR_SECRET = process.env.ROOK_MONITOR_SECRET ?? "demo-monitor-secret-not-real";
const UNTRUSTED = new URL("../../../portfolio/rookhollow-ops/fixtures/untrusted/", import.meta.url);

/** What the monitoring tool does before it sends: sign the exact bytes of the body. */
export const signAlert = (rawBody: string) => createHmac("sha256", MONITOR_SECRET).update(rawBody).digest("hex");

/** Step 1 of ingress: is this from the monitor? A forged or altered body fails here, before anything is parsed. */
export const signatureOk = (rawBody: string, header: string | undefined) => {
  if (!header) return false;
  const want = Buffer.from(signAlert(rawBody));
  const got = Buffer.from(header);
  return want.length === got.length && timingSafeEqual(want, got);
};

/**
 * In this demo the alert's text and log are fixture files, one folder per case. Find the case an alert matches,
 * so the worker knows which fixtures stand in for the live monitoring tool. A real system has no such lookup:
 * the graph's first step would fetch the alert and log from the monitor.
 */
const caseFor = (serviceId: string, name: string): string | undefined =>
  readdirSync(UNTRUSTED).find((id) => {
    try { const a = JSON.parse(readFileSync(new URL(`${id}/alert.json`, UNTRUSTED), "utf8")); return a.serviceId === serviceId && a.name === name; } catch { return false; }
  });

export type IngressReply = { status: number; body: Record<string, unknown> };

/** The whole decision, apart from the HTTP wrapper, so a test can call it directly. */
export async function handleAlert(queue: Queue, rawBody: string, signature: string | undefined): Promise<IngressReply> {
  if (!signatureOk(rawBody, signature)) return { status: 401, body: { accepted: false, reason: "BAD_SIGNATURE" } };
  let alert: any;
  try { alert = JSON.parse(rawBody); } catch { return { status: 400, body: { accepted: false, reason: "NOT_JSON" } }; }
  if (typeof alert?.serviceId !== "string" || typeof alert?.name !== "string") return { status: 422, body: { accepted: false, reason: "MISSING_FIELDS" } };
  // A real monitor's alert carries labels. The demo's labels name the fixture case that stands in for the live incident.
  const caseId = typeof alert.labels?.fixture === "string" ? alert.labels.fixture : caseFor(alert.serviceId, alert.name);
  const made = await queue.ingest({ serviceId: alert.serviceId, name: alert.name }, caseId ? { caseId } : { caseId: undefined });
  if (made.rejected) return { status: 422, body: { accepted: false, reason: made.rejected } };
  return { status: 202, body: { accepted: true, runId: made.runId, deduped: made.deduped, caseId } };
}

export function startIngress(queue: Queue, port = 0): Promise<{ server: Server; url: string; close: () => Promise<void> }> {
  const server = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/webhooks/alert") { res.writeHead(404).end(); return; }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const reply = await handleAlert(queue, Buffer.concat(chunks).toString("utf8"), req.headers["x-monitor-signature"] as string | undefined);
    res.writeHead(reply.status, { "content-type": "application/json" }).end(JSON.stringify(reply.body));
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => {
    const { port: p } = server.address() as { port: number };
    resolve({ server, url: `http://127.0.0.1:${p}`, close: () => new Promise((r) => server.close(() => r())) });
  }));
}
