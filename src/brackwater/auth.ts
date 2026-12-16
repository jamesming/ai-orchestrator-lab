// Step 18: who are you (authentication), and what may you do (authorization).
import { Auth, HTTPException } from "@langchain/langgraph-sdk/auth";

// Practice tokens for local practice only. A real server checks a signed token from a login service.
const USERS: Record<string, { identity: string; role: string }> = {
  "dev-assistant": { identity: "ua-01", role: "underwriting-assistant" },
  "dev-senior": { identity: "senior-uw", role: "senior-underwriter" },
};
const STARTERS = ["underwriting-assistant","underwriter"];
const APPROVER = "senior-underwriter";
const forbid = (message: string): never => { throw new HTTPException(403, { message }); };

export const auth = new Auth()
  // AUTHENTICATION: runs on every request.
  .authenticate((request: Request) => {
    const user = USERS[request.headers.get("authorization")?.replace("Bearer ", "") ?? ""];
    if (!user) throw new HTTPException(401, { message: "Unknown token" });
    return { identity: user.identity, permissions: [], role: user.role };
  })
  // AUTHORIZATION. Anything with no rule of its own is refused.
  .on("*", () => false)
  .on("threads", () => true)
  // Nobody edits or deletes a saved submission.
  .on("threads:update", () => false)
  .on("threads:delete", () => false)
  .on("threads:create_run", ({ value, user }) => {
    const role = String((user as any).role);
    const { input, command } = (value as any).kwargs ?? {};
    if (command) {
      // A "command" can also JUMP to a node (goto) or rewrite state (update). Only "resume" is allowed.
      if (Object.keys(command).some((key) => key !== "resume" && command[key] != null)) forbid("Only resume is allowed");
      if (role !== APPROVER) forbid(`Only the ${APPROVER} decides`);
      const signed = command.resume?.approver;
      if (signed && signed !== user.identity) forbid("You can't sign as someone else");
    } else {
      if (!STARTERS.includes(role)) forbid("Your role can't start one");
      // Nothing but the case name. Otherwise a caller could hand the graph its own answers.
      if (Object.keys(input ?? {}).some((key) => key !== "caseId")) forbid("Only caseId is accepted");
    }
    return true;
  })
  .on("assistants", () => true)
  .on("store", () => false);
