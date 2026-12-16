// Start to finish, the way production starts: the billing system closes the month and writes pre-bills as PENDING_REVIEW,
// a scheduler asks what is waiting, starts one run per new pre-bill, and the graph runs until it needs a person.
//   npm run fq:trigger [case-id]
// The trigger is a clock and a status in a database, not a message. The client's email is not what starts a run:
// the first node loads it later, as context. The pre-bill ID is taken from the billing system's row (lib/resolve.ts), never from case.json. Saves what really happened to evidence/trigger/ingress-<case>.json.
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import Database from "better-sqlite3";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openSeen, type Seen } from "../lib/mailbox.js";
import { buildGraph } from "./graph.js";
import { mcp } from "./lib/mcp.js";
import { demoMatter, pickPrebill, readyPrebills } from "./lib/resolve.js";

const FOLDER = "portfolio/fellwright-quist";
export const TRIGGER_CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation", "case-04-prompt-injection", "case-05-transient-failure"];

/** One tick of the scheduler: what the billing system has ready for this period that no run has been started for. */
export function tick(billing: Database.Database, seen: Seen, period: string, threadFor: (prebillId: string) => string) {
  const ready = billing.prepare("SELECT prebill_id FROM prebills WHERE status = 'PENDING_REVIEW' AND period = ? ORDER BY prebill_id").all(period) as { prebill_id: string }[];
  const fresh = ready.filter((r) => !seen.find(r.prebill_id));
  for (const r of fresh) seen.add(r.prebill_id, threadFor(r.prebill_id)); // the key is the pre-bill: the same invoice is never started twice
  return { ready: ready.length, started: fresh.map((r) => r.prebill_id) };
}

export async function trigger(caseId: string) {
  const matterId = demoMatter(caseId); // the demo's choice of WHICH waiting pre-bill to run. The ID itself is read from the billing row below.
  const billing = new Database(`${FOLDER}/fixtures/db/fellwright.sqlite`, { readonly: true });
  const scratch = mkdtempSync(join(tmpdir(), "fq-trigger-"));
  const seen = openSeen(join(scratch, "seen.sqlite"));
  const lines: string[] = [];
  const say = (line: string) => { lines.push(line); console.log(line); };
  // Each pre-bill gets its own thread. The demo runs only this case's, so the other pre-bills are queued and left.
  const prebillId = pickPrebill(readyPrebills("2026-11"), matterId).prebillId; // the billing system's own prebill_id
  const threadFor = (id: string) => (id === prebillId ? caseId : `thread-${id}`);

  say("scheduler fires: month-end close for period 2026-11");
  const first = tick(billing, seen, "2026-11", threadFor);
  say(`billing system: ${first.ready} pre-bills in PENDING_REVIEW for 2026-11`);
  say(`new to the scheduler: ${first.started.length}; queued ${first.started.length} runs, one thread each`);
  say(`which pre-bill: this demo runs one, the one for matter ${matterId}; the billing system's row for it says prebill_id ${prebillId}, and that is the ID the run is started with`);
  const again = tick(billing, seen, "2026-11", threadFor);
  say(`scheduler fires again the next morning: ${again.started.length} new, ${again.started.length} runs queued`);
  const december = tick(billing, seen, "2026-12", threadFor);
  say(`a tick for period 2026-12 finds ${december.ready} ready pre-bills`);
  say(`run started: thread ${caseId} for ${prebillId}`);

  const checkpointer = SqliteSaver.fromConnString(join(scratch, "checkpoints.sqlite"));
  const graph = buildGraph(checkpointer);
  const config = { configurable: { thread_id: caseId } };
  await graph.invoke({ caseId, prebillId }, config);
  const snap = await graph.getState(config);
  const waiting = snap.tasks.some((t: any) => t.interrupts.length);
  say(`graph ${waiting ? `paused at ${snap.next.join(", ")} for a person` : `finished: ${snap.values.status}`}`);

  mkdirSync(`${FOLDER}/evidence/trigger`, { recursive: true });
  writeFileSync(`${FOLDER}/evidence/trigger/ingress-${caseId}.json`, JSON.stringify({ caseId, prebillId, lines }, null, 2) + "\n");
  seen.close();
  billing.close();
  await mcp.close();
}

// One case per process, so each starts clean. With no argument, run them all in turn.
if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2]) await trigger(process.argv[2]);
  else for (const id of TRIGGER_CASES) { console.log(`\n== ${id}`); execFileSync("npx", ["tsx", "src/fellwright/trigger.ts", id], { stdio: "inherit" }); }
}
