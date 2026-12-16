// Lesson 2: a PROMPT TEMPLATE fills in blanks; a PARSER cleans up the reply.
// Run: npx tsx src/langchain/02-prompts-and-parsers.ts
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { StringOutputParser } from "@langchain/core/output_parsers";
import { EMAIL, model } from "./model.js";

const prompt = ChatPromptTemplate.fromMessages([
  ["system", "You are a licensing assistant at a film studio. Be brief."],
  ["human", "In {style} style, what territory and media is this buyer asking for?\n\n{email}"],
]);

// Step by step, so you can see what each piece does:
const filled = await prompt.invoke({ style: "bullet-point", email: EMAIL });
console.log("1. prompt   ->", filled.constructor.name, `(${filled.toChatMessages().length} messages)`);

const reply = await model.invoke(filled);
console.log("2. model    ->", reply.constructor.name);

const text = await new StringOutputParser().invoke(reply);
console.log("3. parser   ->", typeof text, "\n\n" + text);

// Try it: pass style: "one word". Remove a variable from the invoke() call and read the error.
