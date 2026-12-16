// Lesson 7: the SAME extract task, first as a chain, then as a one-node LangGraph.
// The graph adds nothing for one step. Notice what it makes EASY to add next.
// Run: npx tsx src/langchain/07-bridge-to-langgraph.ts
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { z } from "zod";
import { EMAIL, model } from "./model.js";

const Request = z.object({
  territory: z.string(),
  media: z.string(),
  exclusive: z.boolean(),
});
const extractor = model.withStructuredOutput(Request);

// A) LangChain only: a function call.
const viaChain = await extractor.invoke(`Extract the license request:\n\n${EMAIL}`);
console.log("chain:", viaChain);

// B) LangGraph: the same extractor is now one NODE inside shared STATE.
const State = Annotation.Root({
  email: Annotation<string>,
  request: Annotation<z.infer<typeof Request>>,
});

const graph = new StateGraph(State)
  .addNode("extract", async (s: typeof State.State) => ({
    request: await extractor.invoke(`Extract the license request:\n\n${s.email}`),
  }))
  .addEdge(START, "extract")
  .addEdge("extract", END)
  .compile();

console.log("graph:", (await graph.invoke({ email: EMAIL })).request);

// Try it: add a second node "check" that sets request.exclusive back to false if territory is "WORLDWIDE",
// then add a conditional edge. That's Day 3. You just did it with LangChain pieces inside.
