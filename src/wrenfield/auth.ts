// Step 29: who are you (authentication), and what may you touch (authorization).
import { Auth, HTTPException } from "@langchain/langgraph-sdk/auth";
import { findPatient } from "./lib/data.js";
import { stamp, whoIs } from "./lib/resolve.js";

/** Who is asking? The same check the server runs on every request. A signed token from a login service in real life. */
export function authenticateToken(authorization: string | null | undefined) {
  const user = whoIs(authorization?.replace("Bearer ", ""));
  if (!user) throw new HTTPException(401, { message: "Unknown token" });
  return { identity: user.identity, permissions: [], tenant: user.tenant };
}

/** May this person start (or resume) this run? Throws a 403 with the reason when not; returns the practice to stamp on it. */
export function checkRun({ input, command }: { input?: Record<string, any>; command?: Record<string, any> }, user: { identity: string; tenant: string }) {
  const tenant = String(user.tenant);
  const forbid = (message: string): never => { throw new HTTPException(403, { message }); };
  if (command) {
    // A "command" can also JUMP to a node (goto) or rewrite state (update). Only "resume" is allowed.
    if (Object.keys(command).some((key) => key !== "resume" && command[key] != null)) forbid("Only resume is allowed");
    if (command.resume?.by !== user.identity) forbid("You can't sign as someone else");
    return { tenant };
  }
  // The chart screen sends two things: the case name and which chart is open. Anything else is a caller handing the graph its own answers.
  if (Object.keys(input ?? {}).some((key) => key !== "caseId" && key !== "patientId")) forbid("Only caseId and patientId are accepted");
  if (input?.caseId) {
    if (!input.patientId) forbid("Say which chart is open (patientId)");
    try { findPatient({ tenantId: tenant, patientId: input.patientId }); } catch { forbid("Not your practice's patient"); }
  }
  // What the server adds from the verified token. The caller never sends these.
  return { tenant, stamped: input?.caseId ? stamp(user, input.patientId) : undefined };
}

export const auth = new Auth()
  // AUTHENTICATION: runs on every request.
  .authenticate((request: Request) => authenticateToken(request.headers.get("authorization")))
  // AUTHORIZATION. Anything with no rule of its own is refused.
  .on("*", () => false)
  // Threads: stamp the practice on a new one, and only ever show a practice its own.
  .on("threads", ({ value, user }) => {
    const tenant = String((user as any).tenant);
    const v = value as { metadata?: Record<string, unknown> };
    v.metadata ??= {};
    v.metadata.tenant = tenant;   // written into what is being created
    return { tenant };               // and a filter on what can be read
  })
  // Nobody edits or deletes a saved review.
  .on("threads:update", () => false)
  .on("threads:delete", () => false)
  // Runs: a clinician may only start a review for their own practice's case.
  .on("threads:create_run", ({ value, user }) => {
    const kwargs = (value as any).kwargs ?? {};
    const { tenant, stamped } = checkRun(kwargs, user as any);
    if (stamped) Object.assign(kwargs.input, stamped);  // the clinician, the practice and the review ID, from the token
    return { tenant };
  })
  .on("assistants", () => true)
  .on("store", () => false);
