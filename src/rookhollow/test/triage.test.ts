// The second workflow, run by the same queue, workers, gateway and audit chain as the first. Needs local Postgres.
import { afterEach, describe, expect, it } from "vitest";
import { startPlatform } from "../graph/platform.js";
import { workOnce } from "../graph/worker.js";
import { mintSession } from "../lib/tokens.js";
import { verifyAudit } from "../lib/gateway.js";

let open: Awaited<ReturnType<typeof startPlatform>> | undefined;
afterEach(async () => { await open?.close(); open = undefined; });
const boot = async () => (open = await startPlatform());
const night = (serviceId: string) => ({ serviceId, name: "nightly-triage-2026-12-14" });
const triage = { workflow: "triage", input: {} };
const prs = async () => (await open!.pool.query("SELECT tenant_id, service_id, package, to_version, title, merged FROM pull_requests ORDER BY service_id, package")).rows;

describe("vulnerability triage", () => {
  it("opens a pull request only for a severe finding whose package is really loaded", async () => {
    const { platform } = await boot();
    await platform.queue.ingest(night("alf-pay"), triage);
    expect(await workOnce(platform, "w1")).toMatchObject({ outcome: "PRS_OPENED" });
    expect(await prs()).toEqual([expect.objectContaining({ service_id: "alf-pay", package: "libssl", to_version: "1.1.2", merged: false, title: expect.stringContaining("CVE-2026-1001") })]);
  });

  it("says why each other finding was left alone", async () => {
    const { platform } = await boot();
    await platform.queue.ingest(night("alf-pay"), triage);
    await workOnce(platform, "w1");
    const { rows } = await open!.pool.query("SELECT entry FROM audit WHERE tenant_id = 't-alder' ORDER BY seq");
    const calls = rows.map((r) => JSON.parse(r.entry));
    // Only the severe findings were checked for being loaded: yaml-parse (high) yes, log-fmt (low) no.
    expect(calls.filter((c) => c.tool === "check_package_loaded").map((c) => c.args.package).sort()).toEqual(["libssl", "yaml-parse"]);
    expect(calls.filter((c) => c.tool === "open_pull_request")).toHaveLength(1);
  });

  it("never merges: merging needs a person, and the gateway says so", async () => {
    const { platform } = await boot();
    await platform.queue.ingest(night("alf-pay"), triage);
    await workOnce(platform, "w1");
    const session = mintSession({ tenantId: "t-alder", environment: "prod", runId: "run-0001", node: "execute", fencingToken: 1 });
    expect(await platform.gateway.call(session, "merge_pull_request", { serviceId: "alf-pay", package: "libssl" })).toMatchObject({ ok: false, code: "AUTHORIZATION_REQUIRED" });
    expect((await prs()).every((p) => !p.merged)).toBe(true);
  });

  it("another customer's findings are invisible, and each customer gets only its own pull request", async () => {
    const { platform } = await boot();
    await platform.queue.ingest(night("alf-pay"), triage);
    await platform.queue.ingest(night("mrw-pay"), triage);
    await Promise.all([workOnce(platform, "w1"), workOnce(platform, "w2")]);
    expect((await prs()).map((p) => `${p.tenant_id}:${p.service_id}:${p.package}`)).toEqual(["t-alder:alf-pay:libssl", "t-marrow:mrw-pay:libssl"]);
  });

  it("is deduped like any other job, and a repeat night opens no second pull request", async () => {
    const { platform } = await boot();
    const a = await platform.queue.ingest(night("alf-search"), triage);
    const b = await platform.queue.ingest(night("alf-search"), triage);
    expect(b).toEqual({ runId: a.runId, deduped: true });
    await workOnce(platform, "w1");
    await platform.queue.ingest(night("alf-search"), triage);
    await workOnce(platform, "w1");
    expect(await prs()).toHaveLength(1);
    expect(await verifyAudit(platform.gateway.pool, "t-alder")).toBeNull();
  });

  it("runs on the same workers as the first workflow, side by side", async () => {
    const { platform } = await boot();
    await platform.queue.ingest(night("alf-search"), triage);
    await platform.queue.ingest({ serviceId: "alf-pay", name: "PodOOMKilled" }, { caseId: "case-01-clean-auto" });
    const results = await Promise.all([workOnce(platform, "w1"), workOnce(platform, "w2")]);
    expect(results.map((r) => r!.outcome).sort()).toEqual(["PRS_OPENED", "RESOLVED"]);
  });
});
