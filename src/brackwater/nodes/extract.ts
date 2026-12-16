// Step 4: turn the application and loss run into a typed submission.
// MOCK=1 (the default) uses the reply stored in case.json. MOCK=0 asks Qwen (step 11).
import { z } from "zod";
import { ChatOllama } from "@langchain/ollama";
import { loadCase } from "../lib/data.js";
import type { S } from "../state.js";

const Loss = z.object({ date: z.string(), type: z.string(), incurred: z.number().min(0), status: z.string() }).strict();

// .strict(): any extra key (like "authorityConfirmed") makes the whole reply invalid. See PATTERNS.md section 5.
export const SpecSchema = z.object({
  insured: z.string(),
  fein: z.string().regex(/^\d{2}-\d{7}$/),
  state: z.enum(["OR", "WA", "CA", "CO", "KY"]),
  class: z.enum(["brewery", "cidery", "distillery"]),
  locations: z.array(z.object({
    address: z.string(), tiv: z.number().positive(),
    constr: z.enum(["frame", "joisted_masonry", "non_combustible"]), sprinklered: z.boolean(),
  }).strict()).min(1),
  annualSales: z.number().min(0),
  liquorReceipts: z.number().min(0),
  yearsInBusiness: z.number().int().min(0),
  centralStationAlarm: z.boolean(),
  wiringYear: z.number().int(),
  brokerLossRun: z.array(Loss),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  bindRequested: z.boolean(),
}).strict();

const MOCK = process.env.MOCK !== "0";

async function askModel(state: S) {
  const model = new ChatOllama({
    model: process.env.OLLAMA_MODEL ?? "qwen4:35b-a3b",
    baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
    temperature: 0,
  }).withStructuredOutput(SpecSchema);
  return model.invoke(
    "Extract the insurance submission. state is the two-letter code. class is brewery, cidery or distillery. " +
    "constr is frame, joisted_masonry or non_combustible. tiv, sales and receipts are plain numbers in dollars. " +
    "brokerLossRun lists every claim in the loss run (empty if none). effectiveDate is YYYY-MM-DD. " +
    "bindRequested is true if the broker asks to bind.\n\n" +
    `EMAIL:\n${state.email}\n\n` + state.attachments.map((a) => `${a.name}:\n${a.text}`).join("\n\n"),
  );
}

export async function extract(state: S) {
  const raw = MOCK ? loadCase(state.caseId).caseJson.mockLlm.extract : await askModel(state);
  const spec = SpecSchema.parse(raw); // throws if the reply has the wrong shape
  const tiv = spec.locations.reduce((sum, l) => sum + l.tiv, 0);
  return {
    spec,
    log: [`extract (${MOCK ? "mock" : "qwen"}): ${spec.insured}, ${spec.class} in ${spec.state}, ${spec.locations.length} location(s), ` +
          `TIV $${tiv.toLocaleString("en-US")}, ${spec.brokerLossRun.length} loss(es)`],
  };
}
