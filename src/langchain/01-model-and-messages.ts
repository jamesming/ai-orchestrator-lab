// Lesson 1: a chat model takes MESSAGES and returns a MESSAGE.
// Run: npx tsx src/langchain/01-model-and-messages.ts
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { EMAIL, model } from "./model.js";

// A conversation is just an array of messages. Each has a role (system / human / ai).
const messages = [
  new SystemMessage("You are a licensing assistant at a film studio. Be brief."),
  new HumanMessage(`Summarize this buyer email in one sentence:\n\n${EMAIL}`),
];

// invoke() = send the messages, wait for the full reply.
const reply = await model.invoke(messages);
console.log("type:   ", reply.constructor.name); // AIMessage
console.log("content:", reply.content);
console.log("tokens: ", reply.usage_metadata); // input/output token counts

// stream() = same call, but you get the reply in pieces as it is written.
process.stdout.write("\nstreamed: ");
for await (const chunk of await model.stream(messages)) {
  process.stdout.write(String(chunk.content));
}
console.log();

// Try it: change the SystemMessage to "Answer only in French". Add an AIMessage
// and a second HumanMessage to make a 2-turn conversation. What does the model "remember"?
