// Day 4: memory (checkpointer) + pause for human approval (interrupt).
//
//   START -> write -> review (PAUSES for you) -> router decides:
//                       |- "approve"      -> publish -> END
//                       |- "reject"       -> cancel  -> END
//                       |- anything else  -> back to write (as feedback)
//
// Saves progress to checkpoints-ts.sqlite after every step, so you can quit
// while it is waiting (Ctrl+D or Ctrl+C) and run it again to pick up where you left off.
// Try the forgetful version with: CHECKPOINT=memory npm run approval
import { Annotation, Command, END, MemorySaver, START, StateGraph, interrupt } from "@langchain/langgraph";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { ChatOllama } from "@langchain/ollama";
import { mkdirSync, writeFileSync } from "node:fs";
import * as readline from "node:readline";

// 1. STATE
const State = Annotation.Root({
  topic: Annotation<string>,
  draft: Annotation<string>,
  feedback: Annotation<string>,
  status: Annotation<string>,
});
type S = typeof State.State;

const model = new ChatOllama({
  model: process.env.OLLAMA_MODEL ?? "qwen3.8:27b-mlx",
  baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
  temperature: 0,
});

// 2. NODES
async function write(state: S) {
  const prompt = state.feedback
    ? `Revise this LinkedIn post.\n\nPost:\n${state.draft}\n\nReviewer feedback: ${state.feedback}\n\n` +
      `Reply with only the revised post, 2 to 3 sentences, no hashtags.`
    : `Write a LinkedIn post about: ${state.topic}\n\nReply with only the post, 2 to 3 sentences, no hashtags.`;
  const reply = await model.invoke(prompt);
  return { draft: String(reply.content).trim() };
}

function review(state: S) {
  // interrupt() PAUSES the whole graph right here and saves it.
  // When you answer, the graph resumes and interrupt() returns your answer.
  // Note: on resume this node runs again from its first line, so never put
  // anything before interrupt() that should only happen once.
  const answer = interrupt({ draft: state.draft });
  return { feedback: String(answer).trim() };
}

function publish(state: S) {
  // Pretend only. A real app would post to LinkedIn here.
  return { status: "published (pretend)" };
}

function cancel() {
  return { status: "cancelled" };
}

// 3. ROUTER: reads your answer and picks the next node.
function route(state: S) {
  const answer = state.feedback.toLowerCase();
  if (answer === "approve") return "publish";
  if (answer === "reject") return "cancel";
  return "write"; // anything else is feedback: rewrite
}

// 4. CHECKPOINTER: where the graph saves its progress.
//    MemorySaver forgets everything when the program ends.
//    SqliteSaver writes to a file, so a paused run survives a restart.
const useMemory = process.env.CHECKPOINT === "memory";
const checkpointer = useMemory ? new MemorySaver() : SqliteSaver.fromConnString("checkpoints-ts.sqlite");

// 5. GRAPH
const graph = new StateGraph(State)
  .addNode("write", write)
  .addNode("review", review)
  .addNode("publish", publish)
  .addNode("cancel", cancel)
  .addEdge(START, "write")
  .addEdge("write", "review")
  .addConditionalEdges("review", route, ["publish", "cancel", "write"])
  .addEdge("publish", END)
  .addEdge("cancel", END)
  .compile({ checkpointer });

mkdirSync("diagrams", { recursive: true });
const mermaid = (await graph.getGraphAsync()).drawMermaid();
writeFileSync("diagrams/approval-graph.md", "# Approval graph\n\n```mermaid\n" + mermaid + "```\n");

// Reads one line you type. Returns null if input ends (Ctrl+D or Ctrl+C).
const rl = readline.createInterface({ input: process.stdin });
const lines = rl[Symbol.asyncIterator]();
rl.on("SIGINT", () => rl.close());
async function askHuman(question: string): Promise<string | null> {
  process.stdout.write(question);
  const { value, done } = await lines.next();
  return done ? null : value;
}

// 6. RUN
// A "thread" is one saved conversation. Same thread id = same saved progress.
const config = { configurable: { thread_id: process.env.THREAD ?? "demo" } };
console.log(`checkpointer: ${useMemory ? "memory (forgets on exit)" : "sqlite (checkpoints-ts.sqlite)"}\n`);

let snapshot = await graph.getState(config);
if (snapshot.next.length > 0) {
  console.log("Found a paused run. Picking up where you left off.");
} else {
  console.log("Starting a new run. Writing a draft...");
  await graph.invoke(
    { topic: "Week 1 of learning to build AI agent workflows with LangGraph", draft: "", feedback: "", status: "" },
    config,
  );
  snapshot = await graph.getState(config);
}

// While the graph is paused (it has a "next" node waiting), show the draft and ask you.
while (snapshot.next.length > 0) {
  console.log(`\n--- DRAFT ---\n${snapshot.values.draft}\n-------------`);
  const answer = await askHuman('Type "approve", "reject", or feedback to revise: ');
  if (answer === null) {
    console.log(useMemory
      ? "\n\nStopped. Memory mode: this paused run is lost now that the program ends."
      : "\n\nPaused and saved. Run the same command again to continue.");
    process.exit(0);
  }
  if (!answer.trim()) continue; // ignore empty lines
  if (!["approve", "reject"].includes(answer.trim().toLowerCase())) console.log("Revising...");
  // Command({ resume }) wakes the graph up and hands your answer to interrupt().
  await graph.invoke(new Command({ resume: answer }), config);
  snapshot = await graph.getState(config);
}

console.log(`\nfinal status: ${snapshot.values.status}`);
rl.close();
