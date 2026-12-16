// Start to finish, the way production starts: a clinician presses "Review chronic conditions" on a patient's chart,
// the server checks who is asking and what they may ask for, one review is started, and the graph runs until it needs a person.
//   npm run wren:trigger [case-id]
// The two checks are the same functions the Agent Server runs on every request (auth.ts). Saves what really happened to
// evidence/trigger/ingress-<case>.json, which the step page quotes.
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { authenticateToken, checkRun } from "./auth.js";
import { buildGraph } from "./graph.js";
import { screenRequest } from "./lib/resolve.js";
import { closeAll } from "./lib/mcp.js";

const FOLDER = "portfolio/wrenfield-health";
export const TRIGGER_CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation", "case-04-prompt-injection", "case-05-transient-failure"];

/** What the server would answer: the practice to stamp on the run, or the refusal. */
const ask = (token: string | null, input: Record<string, any>) => {
  try {
    const user = authenticateToken(token ? `Bearer ${token}` : null);
    return { ok: true as const, user, ...checkRun({ input }, user as any) };
  } catch (e: any) {
    return { ok: false as const, status: e.status as number, message: e.message as string };
  }
};
const show = (r: ReturnType<typeof ask>) => (r.ok ? `allowed, run stamped with practice ${r.tenant}` : `${r.status} ${r.message}`);

export async function trigger(caseId: string) {
  const screen = screenRequest(caseId); // what the chart screen sends: the case's name and which chart is open
  const scratch = mkdtempSync(join(tmpdir(), "wren-trigger-"));
  const lines: string[] = [];
  const say = (line: string) => { lines.push(line); console.log(line); };

  const { caseId: _, patientId } = screen;
  say(`clinician presses "Review chronic conditions" on the chart they have open, patient ${patientId}; the chart screen sends ${JSON.stringify(screen)} with the clinician's sign-in token dev-penhollow`);
  say(`no token -> ${show(ask(null, screen))}`);
  say(`unknown token -> ${show(ask("dev-guess", screen))}`);
  say(`caller adds its own answers to the input -> ${show(ask("dev-penhollow", { ...screen, conditions: ["I10"] }))}`);
  say(`caller names a clinician and practice of its own -> ${show(ask("dev-penhollow", { ...screen, session: { tenantId: "t-smim", clinicianId: "c-smim-01" } }))}`);
  say(`Dr. Teasel (practice t-smim) opens the same chart -> ${show(ask("dev-teasel", screen))}`);
  const real = ask("dev-penhollow", screen);
  say(`genuine request -> ${show(real)}`);
  if (!real.ok || !real.stamped) throw new Error(`${caseId}: the genuine request was refused`);
  say(`who is asking: the token is ${real.user.identity} in practice ${real.user.tenant}, answered by the login service, not by the request`);
  say(`which chart: ${patientId}, checked against practice ${real.user.tenant}'s own patients`);
  say(`review ID minted by the review desk's numbering (RV-<chart number>): ${real.stamped.reviewId}`);
  say(`run started: thread ${caseId}`);

  const graph = buildGraph(SqliteSaver.fromConnString(join(scratch, "checkpoints.sqlite")));
  const config = { configurable: { thread_id: caseId } };
  await graph.invoke({ caseId, ...real.stamped }, config);
  const snap = await graph.getState(config);
  const waiting = snap.tasks.some((t: any) => t.interrupts.length);
  say(`graph ${waiting ? `paused at ${snap.next.join(", ")} for a person` : `finished: ${snap.values.status}`}`);

  mkdirSync(`${FOLDER}/evidence/trigger`, { recursive: true });
  writeFileSync(`${FOLDER}/evidence/trigger/ingress-${caseId}.json`, JSON.stringify({ caseId, lines }, null, 2) + "\n");
  await closeAll();
}

// One case per process, so each starts clean. With no argument, run them all in turn.
if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2]) await trigger(process.argv[2]);
  else for (const id of TRIGGER_CASES) { console.log(`\n== ${id}`); execFileSync("npx", ["tsx", "src/wrenfield/trigger.ts", id], { stdio: "inherit" }); }
}
