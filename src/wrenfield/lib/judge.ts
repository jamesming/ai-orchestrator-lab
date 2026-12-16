// Step 31: an LLM judge for ONE soft question. It never decides a hard fail.
import { ChatOllama } from "@langchain/ollama";
import { z } from "zod";
import { settings } from "./model.js";

const Verdict = z.strictObject({ supports: z.boolean(), why: z.string() });

export async function judge(claim: string, line: string) {
  const model = new ChatOllama({ ...settings, format: z.toJSONSchema(Verdict) });
  const reply = await model.invoke(
    "You check citations in a medical record review. Do the LINES, on their own, support the CLAIM about this patient? " +
    "A line that rules the condition out, or is about someone else or about coding rules, does not. Reply with JSON only.\n\n" +
    `CLAIM: the patient has: ${claim}\nLINES: ${line}`,
  );
  return Verdict.parse(JSON.parse(String(reply.content)));
}
