// Day 2: first graph. 2 nodes, connected in a line:
//   START -> ask -> count -> END
// Prints the state after each node runs.
import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import { ChatOllama } from "@langchain/ollama";
import { mkdirSync, writeFileSync } from "node:fs";

// 1. The STATE: the shared "clipboard" every node can read and write.
const State = Annotation.Root({
  question: Annotation<string>,
  answer: Annotation<string>,
  wordCount: Annotation<number>,
});

const model = new ChatOllama({
  model: process.env.OLLAMA_MODEL ?? "qwen3.8:27b-mlx",
  baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
  temperature: 0,
});

// 2. The NODES: plain functions. Each gets the state and returns only
//    the fields it wants to change.
async function ask(state: typeof State.State) {
  const reply = await model.invoke(state.question);
  return { answer: String(reply.content).trim() };
}

function count(state: typeof State.State) {
  return { wordCount: state.answer.split(/\s+/).filter(Boolean).length };
}

// 3. The GRAPH: add the nodes, then draw arrows (edges) between them.
const graph = new StateGraph(State)
  .addNode("ask", ask)
  .addNode("count", count)
  .addEdge(START, "ask")
  .addEdge("ask", "count") // the one edge between our two nodes
  .addEdge("count", END)
  .compile();

// Save a picture of the graph (Mermaid diagram) to diagrams/first-graph.md.
mkdirSync("diagrams", { recursive: true });
const mermaid = (await graph.getGraphAsync()).drawMermaid();
writeFileSync("diagrams/first-graph.md", "# First graph\n\n```mermaid\n" + mermaid + "```\n");
console.log("diagram saved to diagrams/first-graph.md\n");

// 4. RUN it. stream() hands back each node's changes as it finishes.
let state: Partial<typeof State.State> = {
  question: "In one sentence, what does an AI orchestrator do?",
};
console.log("start:", state);

for await (const update of await graph.stream(state, { streamMode: "updates" })) {
  for (const [node, changes] of Object.entries(update)) {
    state = { ...state, ...changes };
    console.log(`\nafter "${node}":`, state);
  }
}
