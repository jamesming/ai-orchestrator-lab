// Step 13: the approval token (PATTERNS.md section 2). In production a separate, authenticated approval service
// holds the secret and mints tokens. Here the runner plays that service. The graph and the LLM never mint one.
import { createHash, createHmac } from "node:crypto";

const SECRET = process.env.APPROVAL_SECRET ?? "demo-only-not-a-secret";

const canonical = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canonical).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as any)[k])}`).join(",")}}`
  : JSON.stringify(v ?? null);

export const hashOf = (value: unknown) => createHash("sha256").update(canonical(value)).digest("hex");

const sign = (msg: string) => createHmac("sha256", SECRET).update(msg).digest("hex");

export function mintToken(threadId: string, submissionId: string, packetHash: string, ttlMs = 72 * 3600_000) {
  const exp = Date.now() + ttlMs;
  return `${exp}.${sign(`${threadId}|${submissionId}|${packetHash}|${exp}`)}`;
}

export function tokenValid(token: string, threadId: string, submissionId: string, packetHash: string) {
  const [exp, mac] = token.split(".");
  return Number(exp) > Date.now() && mac === sign(`${threadId}|${submissionId}|${packetHash}|${exp}`);
}
