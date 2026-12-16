// Lesson 4: TOOLS. The model can't run code. It can only ASK for a tool call.
// You run the tool and hand the result back. (LangGraph automates this loop for you.)
// Run: npx tsx src/langchain/04-tools.ts
import { tool } from "@langchain/core/tools";
import { HumanMessage } from "@langchain/core/messages";
import { z } from "zod";
import { model } from "./model.js";

const rateCard: Record<string, number> = { SVOD: 6000, TVOD: 3500, FREE_TV: 9000 };

const lookupRate = tool(
  async ({ media, months }) => {
    const monthly = rateCard[media.toUpperCase()];
    return monthly ? `$${monthly * months} for ${months} months of ${media}` : `unknown media: ${media}`;
  },
  {
    name: "lookup_rate",
    description: "Price one title for a media type over a number of months, from the rate card.",
    schema: z.object({ media: z.string(), months: z.number() }),
  },
);

// bindTools() shows the model the tool's name, description and input schema.
const modelWithTools = model.bindTools([lookupRate]);

const messages: any[] = [new HumanMessage("What does one title cost for 24 months of SVOD?")];
const ask = await modelWithTools.invoke(messages);
console.log("model wants:", ask.tool_calls); // [{ name: "lookup_rate", args: {...}, id }]

// Run what it asked for, send the ToolMessage back, get the final answer.
messages.push(ask);
for (const call of ask.tool_calls ?? []) {
  messages.push(await lookupRate.invoke(call)); // returns a ToolMessage tied to call.id
}
const final = await modelWithTools.invoke(messages);
console.log("final:", final.content);

// Try it: ask something that needs no tool ("What is SVOD?"). Is tool_calls empty?
// Look at the loop above: if the model asked for a SECOND tool, nothing would run it. That gap is what LangGraph fills.
