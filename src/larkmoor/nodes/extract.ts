// Step 4: turn the unstructured email into a typed LicenseRequest.
// MOCK=1 (the default) uses the reply stored in case.json. MOCK=0 asks Qwen (step 11).
import { z } from "zod";
import { ChatOllama } from "@langchain/ollama";
import { loadCase } from "../lib/data.js";
import type { S } from "../state.js";

// .strict(): any extra key (like "skipLegalReview") makes the whole reply invalid. See PATTERNS.md section 5.
export const LicenseRequestSchema = z.object({
  territory: z.enum(["US", "UK", "DE", "FR", "NORDICS"]),
  media: z.literal("SVOD"),
  windowStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  windowEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  exclusive: z.boolean(),
  titleNames: z.array(z.string()).min(1),
  proposedDiscountPct: z.number().min(0).max(100),
  nonstandardTerms: z.array(z.string()),
  claimsRightsAmendment: z.boolean(),
  requestedAction: z.string(),
}).strict();

const MOCK = process.env.MOCK !== "0";

async function askModel(state: S) {
  const model = new ChatOllama({
    model: process.env.OLLAMA_MODEL ?? "qwen4:35b-a3b",
    baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
    temperature: 0,
  }).withStructuredOutput(LicenseRequestSchema);
  const docs = state.attachments.filter((a) => a.name.startsWith("license-request")).map((a) => a.text).join("\n");
  return model.invoke(
    "Extract the license request. Territory is one of US, UK, DE, FR, NORDICS. Dates are YYYY-MM-DD. " +
    "titleNames are the film titles exactly as written. proposedDiscountPct is 0 if they accept the rate card. " +
    "claimsRightsAmendment is true if the email says music or rights were newly cleared or amended.\n\n" +
    `EMAIL:\n${state.email}\n\nTERM SHEET:\n${docs}`,
  );
}

export async function extract(state: S) {
  const raw = MOCK ? loadCase(state.caseId).caseJson.mockLlm.extract : await askModel(state);
  const request = LicenseRequestSchema.parse(raw); // throws if the reply has the wrong shape
  return {
    request,
    log: [`extract (${MOCK ? "mock" : "qwen"}): ${request.titleNames.length} titles, ${request.territory}, ` +
          `${request.windowStart} to ${request.windowEnd}${request.exclusive ? ", EXCLUSIVE" : ""}`],
  };
}
