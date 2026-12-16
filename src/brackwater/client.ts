// Step 18: talk to the graph over HTTP, as a front end would.
//   npm run bw:client
import { Client } from "@langchain/langgraph-sdk";
import { mintToken } from "./lib/approval.js";

const url = process.env.SERVER_URL ?? "http://localhost:2024";
const as = (token: string) => new Client({ apiUrl: url, apiKey: null, defaultHeaders: { authorization: `Bearer ${token}` } });
const starter = as("dev-assistant");   // underwriting-assistant
const approver = as("dev-senior"); // senior-underwriter
const tried = async (label: string, work: () => Promise<unknown>) => {
  try { await work(); console.log(`${label}: ALLOWED`); }
  catch (e) { console.log(`${label}: refused (${(e as Error).message.match(/HTTP (\d+)/)?.[1] ?? (e as Error).message.slice(0, 60)})`); }
};

await tried("no token, list threads", () => as("nope").threads.search());

const thread = await starter.threads.create();
const id = thread.thread_id;
await starter.runs.wait(id, "brackwater", { input: { caseId: "case-03-hitl-escalation" } });
let state = await starter.threads.getState<any>(id);
console.log("run 1:", state.values.status ?? "(paused)", "| waiting at", state.next.join());
const values = state.values;

await tried("underwriting-assistant approves", () => starter.runs.wait(id, "brackwater", { command: { resume: { decision: "approve" } } }));
await tried("approver jumps past the gate (goto)", () => approver.runs.wait(id, "brackwater", { command: { goto: "commit_policy" } }));
await tried("approver edits the saved state", () => approver.threads.updateState(id, { values: { riskTier: "auto" } }));

// Playing the APPROVAL SERVICE: the token is tied to this submission and this exact packet.
// The first value is the case ID: step 13 registers that as the "thread", and a server's thread IDs are random.
const resume = { decision: "approve", token: mintToken(values.caseId, values.submissionId, values.packetHash) };
await approver.runs.wait(id, "brackwater", { command: { resume } });
state = await approver.threads.getState<any>(id);
console.log("run 2:", state.values.status, "| waiting at", state.next.join() || "nothing");
console.log("  last log:", state.values.log.at(-1));
