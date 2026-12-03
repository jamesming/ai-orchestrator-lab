// Day 3: branching + retry loop.
//
//   START -> ask -> count -> (router decides)
//                              |- short enough       -> accept -> END
//                              |- too long, tries < 3 -> back to ask
//                              |- too long, tries = 3 -> giveUp -> END
//
// Try forcing the "giveUp" path with: MAX_WORDS=0 npm run retry
import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import { ChatOllama } from "@langchain/ollama";
import { mkdirSync, writeFileSync } from "node:fs";

const MAX_WORDS = Number(process.env.MAX_WORDS ?? 15);
const MAX_ATTEMPTS = 3;

// 1. STATE: the notebook passed between nodes.
const State = Annotation.Root({
  question: Annotation<string>,
  answer: Annotation<string>,
  wordCount: Annotation<number>,
  attempts: Annotation<number>,
  result: Annotation<string>,
});
type S = typeof State.State;

const model = new ChatOllama({
  model: process.env.OLLAMA_MODEL ?? "qwen3.8:27b-mlx",
  baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
  temperature: 0,
});

// 2. NODES
async function ask(state: S) {
  // First try: just ask. Retries: tell the model what went wrong last time.
  // (Check attempts, not answer: an empty answer "" counts as false in JS.)
  const prompt = (state.attempts ?? 0) > 0
    ? `${state.question}\n\nYour last answer was ${state.wordCount} words. ` +
      `Answer again in ${MAX_WORDS} words or fewer.`
    : state.question;
  const reply = await model.invoke(prompt);
  return {
    answer: String(reply.content).trim(),
    attempts: (state.attempts ?? 0) + 1,
  };
}

function count(state: S) {
  return { wordCount: state.answer.split(/\s+/).filter(Boolean).length };
}

function accept(state: S) {
  return { result: `accepted after ${state.attempts} attempt(s)` };
}

function giveUp(state: S) {
  return { result: `gave up after ${state.attempts} attempts` };
}

// 3. ROUTER: not a node. It just reads the notebook and returns
//    the NAME of the node to go to next.
function route(state: S) {
  // An empty answer never passes, even if it is technically "short enough".
  if (state.wordCount > 0 && state.wordCount <= MAX_WORDS) return "accept";
  if (state.attempts < MAX_ATTEMPTS) return "ask"; // loop back and retry
  return "giveUp";
}

// 4. GRAPH
const graph = new StateGraph(State)
  .addNode("ask", ask)
  .addNode("count", count)
  .addNode("accept", accept)
  .addNode("giveUp", giveUp)
  .addEdge(START, "ask")
  .addEdge("ask", "count")
  // The conditional edge: after "count", call route() to pick the next node.
  // The list names every place it might go (used to draw the diagram).
  .addConditionalEdges("count", route, ["accept", "ask", "giveUp"])
  .addEdge("accept", END)
  .addEdge("giveUp", END)
  .compile();

mkdirSync("diagrams", { recursive: true });
const mermaid = (await graph.getGraphAsync()).drawMermaid();
writeFileSync("diagrams/retry-graph.md", "# Retry graph\n\n```mermaid\n" + mermaid + "```\n");
console.log("diagram saved to diagrams/retry-graph.md");
console.log(`rule: answer must be ${MAX_WORDS} words or fewer\n`);

// 5. RUN
let state: Partial<S> = {
  question: "In one sentence, what does an AI orchestrator do?",
};
for await (const update of await graph.stream(state, { streamMode: "updates" })) {
  for (const [node, changes] of Object.entries(update)) {
    state = { ...state, ...changes };
    console.log(`after "${node}":`, changes);
  }
}
console.log("\nfinal:", state.result);
