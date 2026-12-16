// Step 28: a long-running agent fills its own context. Two ways to stop that. No network.
//   npm run wren:context
import { createDeepAgent } from "deepagents";
import { AIMessage, createAgent, fakeModel, summarizationMiddleware, tool } from "langchain";
import { z } from "zod";

// SPEC variant 1b: 400 extra notes come back from one search.
const notes = Array.from({ length: 400 }, (_, i) =>
  `[extra-${i}] Follow-up visit. Blood pressure and medicines reviewed. Patient reports no new symptoms. Plan unchanged, return in three months. `.repeat(3)).join("\n");
const search = tool(async () => notes, { name: "search_chart", description: "Search the chart.", schema: z.object({}) });
const ask = () => new AIMessage({ content: "", tool_calls: [{ name: "search_chart", args: {}, id: "s1" }] });
const go = { messages: [{ role: "user" as const, content: "Check the chart." }] };
const size = (messages: { content: unknown }[]) => messages.reduce((n, m) => n + String(m.content).length, 0);

// ---------- 1. one huge tool result ----------
const plain = await createAgent({ model: fakeModel().respond(ask()).respond(new AIMessage("done")), tools: [search] }).invoke(go);
const deep = await createDeepAgent({ model: fakeModel().respond(ask()).respond(new AIMessage("done")), tools: [search] }).invoke(go);
console.log(`the search returned          ${notes.length} characters`);
console.log(`createAgent keeps            ${size(plain.messages)} characters in its messages`);
console.log(`createDeepAgent keeps        ${size(deep.messages)} characters in its messages`);
console.log(`and saved the rest to        ${Object.keys((deep as { files?: object }).files ?? {}).join(", ")}`);

// ---------- 2. a long conversation ----------
const summarizer = fakeModel().respond(new AIMessage("SUMMARY: visits 1 to 4 showed no change."));
const short = createAgent({
  model: fakeModel().respond(new AIMessage("Noted.")),
  tools: [],
  middleware: [summarizationMiddleware({ model: summarizer, trigger: { messages: 6 }, keep: { messages: 2 } })],
});
const history = [1, 2, 3, 4].flatMap((v) => [
  { role: "user" as const, content: `Visit ${v}: anything new?` },
  { role: "assistant" as const, content: `Visit ${v}: no change.` },
]);
const out = await short.invoke({ messages: [...history, { role: "user" as const, content: "And today?" }] });
console.log(`\nsent in ${history.length + 1} messages, the state now holds ${out.messages.length}:`);
for (const m of out.messages) console.log(`  ${m.getType().padEnd(6)} ${String(m.content).replace(/\s+/g, " ").slice(0, 90)}`);
