// Two signed strings. A session says who is calling; an approval says a named person agreed to one exact plan.
// The control plane and the approval service sign them. The graph and the model never hold the secret.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const SECRET = process.env.ROOK_SECRET ?? "demo-only-not-a-secret";

export const canonical = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canonical).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as any)[k])}`).join(",")}}`
  : JSON.stringify(v ?? null);

export const hashOf = (value: unknown) => createHash("sha256").update(canonical(value)).digest("hex");
const sign = (msg: string) => createHmac("sha256", SECRET).update(msg).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export type Node = "investigate" | "register" | "execute";
export type Session = { tenantId: string; environment: "prod" | "staging"; runId: string; node: Node; fencingToken: number };

export function mintSession(session: Session) {
  const body = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${body}.${sign(`session|${body}`)}`;
}

export function readSession(token: string): Session | null {
  const [body, mac] = token.split(".");
  if (!body || !mac || !same(mac, sign(`session|${body}`))) return null;
  return JSON.parse(Buffer.from(body, "base64url").toString());
}

const approvalMac = (tenantId: string, approverId: string, runId: string, planHash: string, exp: number) =>
  sign(`approval|${tenantId}|${approverId}|${runId}|${planHash}|${exp}`);

export function mintApproval(a: { tenantId: string; approverId: string; runId: string; planHash: string; expiresAt: number }) {
  return `${a.approverId}.${a.expiresAt}.${approvalMac(a.tenantId, a.approverId, a.runId, a.planHash, a.expiresAt)}`;
}

// Returns the approver's id if the token is genuine, unexpired and for this tenant, run and plan.
export function checkApproval(token: string, tenantId: string, runId: string, planHash: string, now: number): string | null {
  const [approverId, exp, mac] = token.split(".");
  if (!approverId || !exp || !mac || !(Number(exp) > now)) return null;
  return same(mac, approvalMac(tenantId, approverId, runId, planHash, Number(exp))) ? approverId : null;
}
