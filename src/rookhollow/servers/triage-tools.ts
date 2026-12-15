// The tool server for the vulnerability triage workflow. It plugs into the gateway: it brings argument shapes, write classes and
// the work itself, and gets every check (tenant, environment, allow list, approval, fencing, once-only) for free.
import { z } from "zod";
import { registerTools } from "../lib/gateway.js";

const id = z.string().min(1).max(80);
export const triageTools = {
  schemas: {
    get_findings: z.strictObject({ serviceId: id }),
    check_package_loaded: z.strictObject({ serviceId: id, package: id }),
    open_pull_request: z.strictObject({ serviceId: id, package: id, toVersion: id, title: z.string().max(200), body: z.string().max(2000) }),
    merge_pull_request: z.strictObject({ serviceId: id, package: id }),
  },
  stages: {
    investigate: ["get_findings", "check_package_loaded"],
    register: ["get_findings", "check_package_loaded", "open_pull_request"],
    execute: ["get_findings", "check_package_loaded", "open_pull_request", "merge_pull_request"],
  },
  // Opening a pull request can be undone by closing it (W1). Merging ships code, so it needs a person (W3).
  classes: { get_findings: "R", check_package_loaded: "R", open_pull_request: "W1", merge_pull_request: "W3" } as const,
  operate: {
    get_findings: async (db: any, a: any) => (await db.query("SELECT finding_id, package, version, cve, severity, fixed_in FROM scanner_findings WHERE service_id = $1 ORDER BY finding_id", [a.serviceId])).rows,
    check_package_loaded: async (db: any, a: any) => (await db.query("SELECT package, loaded FROM loaded_packages WHERE service_id = $1 AND package = $2", [a.serviceId, a.package])).rows[0] ?? { package: a.package, loaded: false },
    open_pull_request: async (db: any, a: any, { key }: { key: string }) => {
      const made = await db.query("INSERT INTO pull_requests SELECT $1, current_setting('app.tenant_id'), $2, $3, $4, $5, $6, false ON CONFLICT (service_id, package, to_version) DO NOTHING", [key, a.serviceId, a.package, a.toVersion, a.title, a.body]);
      return { opened: made.rowCount === 1, alreadyOpen: made.rowCount === 0, package: a.package, toVersion: a.toVersion };
    },
    merge_pull_request: async (db: any, a: any) => (await db.query("UPDATE pull_requests SET merged = true WHERE service_id = $1 AND package = $2 RETURNING package, merged", [a.serviceId, a.package])).rows[0],
  },
};

registerTools(triageTools as any);
