// Lesson 3: STRUCTURED OUTPUT. Instead of prose, get an object that matches a zod schema.
// This is exactly what Larkmoor's "extract" node does in LEARN-LANGGRAPH.md.
// Run: npx tsx src/langchain/03-structured-output.ts
import { z } from "zod";
import { EMAIL, model } from "./model.js";

const Request = z.object({
  licensee: z.string().describe("Buyer company name"),
  territory: z.string().describe("e.g. NORDICS, WORLDWIDE"),
  media: z.string().describe("e.g. SVOD, TVOD, FREE_TV"),
  exclusive: z.boolean(),
  windowStart: z.string().describe("ISO date YYYY-MM-DD"),
  windowEnd: z.string().describe("ISO date YYYY-MM-DD"),
});

// withStructuredOutput() wraps the model: same invoke(), but returns a validated object.
const extractor = model.withStructuredOutput(Request);
const result = await extractor.invoke(`Extract the license request from this email:\n\n${EMAIL}`);

console.log(result);
console.log("exclusive is a real boolean:", typeof result.exclusive === "boolean");

// Try it: add `titleCount: z.number()` to the schema and re-run.
// Then make a field required that the email doesn't contain, and see what the model does.
