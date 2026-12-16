// Step 15: approval tokens. See PATTERNS.md section 2.
// The APPROVAL SERVICE signs them (run.ts plays that part). The server verifies them.
// The graph and the model never see the secret, so they can't make one up.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Draft } from "../state.js";

const SECRET = process.env.APPROVAL_SECRET ?? "dev-only-secret";

// JSON with sorted keys, so the same content always gives the same hash.
const canonical = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canonical).join(",")}]`
  : v && typeof v === "object" ? `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(",")}}`
  : JSON.stringify(v);

// A fingerprint of WHAT would be written. Change one code and the hash changes.
export const reviewHash = (d: Pick<Draft, "suggestions" | "orders">) =>
  createHash("sha256").update(canonical({ suggestions: d.suggestions, orders: d.orders })).digest("hex");

type Claim = { tenantId: string; approver: string; reviewId: string; hash: string; exp: number };

export const signApproval = (c: Claim) =>
  createHmac("sha256", SECRET).update([c.tenantId, c.approver, c.reviewId, c.hash, c.exp].join("|")).digest("hex");

export function validApproval(c: Claim, token: string) {
  const want = Buffer.from(signApproval(c));
  const got = Buffer.from(token);
  return c.exp > Date.now() && got.length === want.length && timingSafeEqual(got, want);
}
