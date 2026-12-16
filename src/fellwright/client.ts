// Step 18: talk to the graph over HTTP, as a front end would.
//   npm run fq:client
import { Client } from "@langchain/langgraph-sdk";

const url = process.env.SERVER_URL ?? "http://localhost:2024";
const as = (token: string) => new Client({ apiUrl: url, apiKey: null, defaultHeaders: { authorization: `Bearer ${token}` } });
const starter = as("dev-billing");   // billing-coordinator
const approver = as("dev-partner"); // billing-partner
const tried = async (label: string, work: () => Promise<unknown>) => {
  try { await work(); console.log(`${label}: ALLOWED`); }
  catch (e) { console.log(`${label}: refused (${(e as Error).message.match(/HTTP (\d+)/)?.[1] ?? (e as Error).message.slice(0, 60)})`); }
};

await tried("no token, list threads", () => as("nope").threads.search());

const thread = await starter.threads.create();
const id = thread.thread_id;
await starter.runs.wait(id, "fellwright", { input: { caseId: "case-03-hitl-escalation" } });
let state = await starter.threads.getState<any>(id);
console.log("run 1:", state.values.status ?? "(paused)", "| waiting at", state.next.join());
const values = state.values;

await tried("billing-coordinator approves", () => starter.runs.wait(id, "fellwright", { command: { resume: { decision: "approve" } } }));
await tried("approver signs as someone else", () => approver.runs.wait(id, "fellwright", { command: { resume: { decision: "approve", approver: "somebody-else" } } }));
await tried("approver jumps past the gate (goto)", () => approver.runs.wait(id, "fellwright", { command: { goto: "commit_invoice" } }));
await tried("approver edits the saved state", () => approver.threads.updateState(id, { values: { riskTier: "auto" } }));

const approverId = "P1"; // the signed-in billing partner
const resume = { decision: "approve", approver: approverId };
await approver.runs.wait(id, "fellwright", { command: { resume } });
state = await approver.threads.getState<any>(id);
console.log("run 2:", state.values.status, "| waiting at", state.next.join() || "nothing");
console.log("  last log:", state.values.log.at(-1));
