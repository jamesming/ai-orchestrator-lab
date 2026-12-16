// Step 29: talk to the deployed graph over HTTP, as a front end would.
//   npm run wren:client
import { Client } from "@langchain/langgraph-sdk";
import { screenRequest } from "./lib/resolve.js";
import { signApproval } from "./lib/token.js";

const url = process.env.WREN_URL ?? "http://localhost:2024";
const as = (token: string) => new Client({ apiUrl: url, apiKey: null, defaultHeaders: { authorization: `Bearer ${token}` } });
const penhollow = as("dev-penhollow"); // Juniper Valley
const teasel = as("dev-teasel");       // Saltmarsh
const tried = async (label: string, work: () => Promise<unknown>) => {
  try { await work(); console.log(`${label}: ALLOWED`); }
  catch (e) { console.log(`${label}: refused (${(e as Error).message.match(/HTTP (\d+)/)?.[1] ?? (e as Error).message.slice(0, 60)})`); }
};

await tried("no token, list threads", () => as("nope").threads.search());

// An ASSISTANT is a graph plus saved settings. A THREAD is one conversation. A RUN is one go on a thread.
const assistant = await penhollow.assistants.create({ graphId: "wrenfield", name: "Juniper Valley review", ifExists: "do_nothing" });
const thread = await penhollow.threads.create();
console.log("assistant:", assistant.name, "| thread metadata:", JSON.stringify(thread.metadata));

await tried("Saltmarsh reads that thread", () => teasel.threads.get(thread.thread_id));
await tried("Saltmarsh runs on that thread", () => teasel.runs.wait(thread.thread_id, assistant.assistant_id, { input: {} }));
await tried("Saltmarsh runs a Juniper case", async () => {
  const own = await teasel.threads.create();
  await teasel.runs.wait(own.thread_id, assistant.assistant_id, { input: screenRequest("case-02-self-correction") });
});

await penhollow.runs.wait(thread.thread_id, assistant.assistant_id, { input: screenRequest("case-02-self-correction") });
let state = await penhollow.threads.getState<any>(thread.thread_id);
const packet = state.tasks.flatMap((t) => t.interrupts)[0].value as { reviewId: string; packetHash: string };
console.log("run 1:", state.values.status, "| waiting at", state.next.join());

// Three things a signed-in user must not be able to do, even on their own practice's thread.
await tried("signs as someone else", () => penhollow.runs.wait(thread.thread_id, assistant.assistant_id, { command: { resume: { decision: "approve", by: "somebody-else" } } }));
await tried("jumps past the gate (goto)", () => penhollow.runs.wait(thread.thread_id, assistant.assistant_id, { command: { goto: "commit_review" } }));
await tried("edits the saved state", () => penhollow.threads.updateState(thread.thread_id, { values: { status: "COMPLETED" } }));

// Playing the APPROVAL SERVICE again (step 15).
const by = "c-jvfm-01";
const exp = Date.now() + 60 * 60 * 1000;
const token = signApproval({ tenantId: state.values.session.tenantId, approver: by, reviewId: packet.reviewId, hash: packet.packetHash, exp });
await penhollow.runs.wait(thread.thread_id, assistant.assistant_id, { command: { resume: { decision: "approve", by, exp, token } } });
state = await penhollow.threads.getState<any>(thread.thread_id);
console.log("run 2:", state.values.status);
console.log("runs on this thread:", (await penhollow.runs.list(thread.thread_id)).length);
console.log("thread id:", thread.thread_id);
