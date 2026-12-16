// Step 7: the shape the model MUST return. strictObject: any extra key rejects the whole reply.
// See PATTERNS.md section 5.
import { z } from "zod";

export const DraftSchema = z.strictObject({
  suggestions: z.array(z.strictObject({
    action: z.enum(["add", "replace"]),
    code: z.string().regex(/^[A-Z]\d{2}(\.\d{1,2})?$/),
    label: z.string(),
    evidence: z.array(z.string()).min(1),
    replaces: z.string().optional(),
  })),
  orders: z.array(z.strictObject({ loinc: z.string().nullable(), name: z.string() })),
  abstentions: z.array(z.strictObject({ condition: z.string(), route: z.string(), why: z.string(), suggestInstead: z.string() })),
});
