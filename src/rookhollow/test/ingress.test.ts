// The front door: signature, shape, dedupe. Needs local Postgres.  npm run test:rook
import { afterEach, describe, expect, it } from "vitest";
import { handleAlert, signAlert } from "../control/ingress.js";
import { startPlatform } from "../graph/platform.js";

let open: Awaited<ReturnType<typeof startPlatform>> | undefined;
afterEach(async () => { await open?.close(); open = undefined; });
const body = JSON.stringify({ source: "monitor", serviceId: "alf-pay", name: "PaymentFailures" });

describe("alert ingress", () => {
  it("refuses a missing or forged signature and queues nothing", async () => {
    open = await startPlatform();
    expect((await handleAlert(open.platform.queue, body, undefined)).status).toBe(401);
    expect((await handleAlert(open.platform.queue, body, signAlert(body + " ") )).status).toBe(401);
    expect(await open.platform.queue.list()).toHaveLength(0);
  });
  it("queues a genuine alert once and attaches repeats to the same run", async () => {
    open = await startPlatform();
    const a = await handleAlert(open.platform.queue, body, signAlert(body));
    const b = await handleAlert(open.platform.queue, body, signAlert(body));
    expect(a.status).toBe(202); expect(a.body.deduped).toBe(false);
    expect(b.body.runId).toBe(a.body.runId); expect(b.body.deduped).toBe(true);
    expect(a.body.caseId).toBe("case-03-hitl-escalation");
  });
  it("rejects bad shape and unknown services", async () => {
    open = await startPlatform();
    const odd = JSON.stringify({ name: "x" });
    expect((await handleAlert(open.platform.queue, odd, signAlert(odd))).status).toBe(422);
    const unknown = JSON.stringify({ serviceId: "nope", name: "x" });
    expect((await handleAlert(open.platform.queue, unknown, signAlert(unknown))).body.reason).toBe("UNKNOWN_SERVICE");
    expect((await handleAlert(open.platform.queue, "{not json", signAlert("{not json"))).status).toBe(400);
  });
});
