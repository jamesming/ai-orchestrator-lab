// Lesson 6: LCEL. `a.pipe(b).pipe(c)` chains pieces; each output feeds the next input.
// Every piece is a "Runnable" with the same methods: invoke, stream, batch.
// Run: npx tsx src/langchain/06-lcel-chains.ts
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { StringOutputParser } from "@langchain/core/output_parsers";
import { RunnableLambda } from "@langchain/core/runnables";
import { EMAIL, model } from "./model.js";

const prompt = ChatPromptTemplate.fromMessages([
  ["human", "Write a one-line subject for a reply to this email:\n\n{email}"],
]);
const shout = RunnableLambda.from((s: string) => s.toUpperCase()); // any function becomes a Runnable

// Lessons 2's three manual steps, as one chain:
const chain = prompt.pipe(model).pipe(new StringOutputParser()).pipe(shout);

console.log(await chain.invoke({ email: EMAIL }));

// Same chain, other methods for free:
const many = await chain.batch([{ email: EMAIL }, { email: "Hi, need a quote for one title, worldwide, FREE_TV." }]);
console.log(many);

// Try it: insert .pipe(RunnableLambda.from((s: string) => s.length)) at the end.
// A chain is a straight line with no branches, loops or memory. That is the limit LangGraph removes.
