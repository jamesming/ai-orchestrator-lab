import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startPanel } from "../control/server.js";

let panel: Awaited<ReturnType<typeof startPanel>>;
const api = (name: string, body: object = {}, headers: Record<string, string> = {}) =>
  fetch(`${panel.url}/api/${name}`, { method: "POST", headers: { "content-type": "application/json", origin: panel.url, ...headers }, body: JSON.stringify(body) });
const state = async () => (await fetch(`${panel.url}/api/state`)).json() as Promise<any>;

beforeAll(async () => { panel = await startPanel({ autoWork: false }); }, 60_000);
afterAll(async () => { await panel?.close(); });

describe("control panel", () => {
  it("serves the page and the state", async () => {
    expect((await fetch(panel.url)).status).toBe(200);
    const s = await state();
    expect(s.scenarios.length).toBe(5);
    expect(s.audit.every((a: any) => a.intact)).toBe(true);
  });

  it("refuses a post from another origin, and one that is not JSON", async () => {
    expect((await api("ingest", { scenario: "oom" }, { origin: "http://evil.example" })).status).toBe(403);
    const r = await fetch(`${panel.url}/api/ingest`, { method: "POST", headers: { "content-type": "text/plain", origin: panel.url }, body: "{}" });
    expect(r.status).toBe(403);
  });

  it("runs an alert that needs a person: parks, approves, finishes", async () => {
    await api("ingest", { scenario: "release" });
    await panel.work();
    let s = await state();
    const run = s.runs.find((r: any) => r.status === "waiting_approval");
    expect(run).toBeTruthy();
    const ok = s.approvers.find((a: any) => a.tenant === run.tenant_id && a.services.includes(run.service_id));
    expect((await api("approve", { runId: run.run_id, approverId: ok.id })).status).toBe(200);
    await panel.work();
    s = await state();
    expect(s.runs.find((r: any) => r.run_id === run.run_id).status).toBe("done");
    expect(s.audit.every((a: any) => a.intact)).toBe(true);
  }, 60_000);

  it("kill, pause and drain work from the panel", async () => {
    await api("ingest", { scenario: "oom" });
    const id = (await state()).runs.find((r: any) => r.status === "queued").run_id;
    await api("kill", { runId: id });
    expect((await state()).runs.find((r: any) => r.run_id === id).status).toBe("killed");
    await api("pause", { tenantId: "*", paused: true });
    await api("ingest", { scenario: "oom" });
    await panel.work();
    expect((await state()).runs.filter((r: any) => r.status === "queued").length).toBe(1);
    await api("pause", { tenantId: "*", paused: false });
  }, 60_000);
});

describe("every scenario the panel offers", () => {
  it("runs to an end without a worker error", async () => {
    for (const id of ["bad", "attack", "triage"]) {
      await api("ingest", { scenario: id });
    }
    for (let i = 0; i < 8; i++) { // older queued jobs from the tests above go first
      const r: any = await panel.work();
      expect(String(r?.outcome)).not.toMatch(/FAILED/);
    }
    const s = await state();
    const final = (fp: string) => s.runs.find((r: any) => r.fingerprint.endsWith(fp));
    expect(final("ErrorBurstWithOddLog")).toMatchObject({ status: "escalated", final_status: "QUARANTINED" });
    expect(final("nightly-triage")).toMatchObject({ status: "done", final_status: "PRS_OPENED" });
  }, 60_000);
});
