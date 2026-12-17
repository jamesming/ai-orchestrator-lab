// Runs case 5 in a process of its own, so a real crash (process.exit) cannot take the recorder down with it.
// The checkpoint file survives the crash, and the next process resumes from it.
//   start    pause at the human gate           approve    the doctor signs and the graph commits           resume    carry on after a crash
// Environment: WREN_DB (chart database), CKPT (checkpoint file), FAULT (lost-reply | crash | unset). Prints one JSON line per event.
import { Command } from "@langchain/langgraph";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { writeSync } from "node:fs";
import { buildGraph } from "../../../src/wrenfield/graph.js";
import { startInput } from "../../../src/wrenfield/lib/resolve.js";
import { signApproval } from "../../../src/wrenfield/lib/token.js";
import { closeAll } from "../../../src/wrenfield/lib/mcp.js";

const CASE = "case-05-transient-failure";
const emit = (o: object) => writeSync(1, JSON.stringify(o) + "\n"); // synchronous, so a crash right after cannot lose it
const graph = buildGraph(SqliteSaver.fromConnString(process.env.CKPT!));
const config = { configurable: { thread_id: CASE } };

async function play(input: unknown) {
  for await (const update of await graph.stream(input as any, { ...config, streamMode: "updates" })) emit({ nodes: Object.keys(update) });
}

const cmd = process.argv[2];
if (cmd === "start") await play(startInput(CASE));
else if (cmd === "approve") {
  const snap = await graph.getState(config);
  const packet = snap.tasks.flatMap((t) => t.interrupts)[0].value as { reviewId: string; packetHash: string };
  const by = snap.values.session.clinicianId, exp = Date.now() + 60_000;
  const token = signApproval({ tenantId: snap.values.session.tenantId, approver: by, reviewId: packet.reviewId, hash: packet.packetHash, exp });
  await play(new Command({ resume: { decision: "approve", by, exp, token } }));
} else if (cmd === "resume") await play(null); // null: carry on from the last checkpoint
else throw new Error(`unknown command ${cmd}`);

const snap = await graph.getState(config);
emit({ done: true, status: snap.values.status, log: snap.values.log, next: snap.next });
await closeAll();
