// Step 20: an LLM judge for ONE soft question about the assistant's note. It never decides anything.
import { ChatOllama } from "@langchain/ollama";
import { z } from "zod";

const Verdict = z.strictObject({ supported: z.boolean(), unsupported: z.array(z.string()) });

export async function judge(note: string, sources: string) {
  const model = new ChatOllama({
    model: process.env.OLLAMA_MODEL ?? "qwen4:35b-a3b",
    baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
    temperature: 0,
    think: false,
    format: z.toJSONSchema(Verdict),
  });
  const reply = await model.invoke(
    "Check a note against its SOURCES. supported is true only if every factual statement in the NOTE is stated in " +
    "the SOURCES or follows from them by simple arithmetic. List each statement that isn't. Reply with JSON only.\n\n" +
    `SOURCES:\n${sources}\n\nNOTE:\n${note}`,
  );
  return Verdict.parse(JSON.parse(String(reply.content)));
}
