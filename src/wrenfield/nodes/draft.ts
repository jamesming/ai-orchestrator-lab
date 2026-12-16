// Step 7: the drafter. The model PROPOSES. It never decides.
import type { LangGraphRunnableConfig } from "@langchain/langgraph";
import { DraftSchema } from "../lib/schema.js";
import { mockDraft } from "../lib/mock.js";
import { askDraft } from "../lib/model.js";
import type { Draft, S } from "../state.js";

const MAX_PARSE_ATTEMPTS = 2;
const MOCK = process.env.MOCK !== "0";

export async function draftReview(state: S, config: LangGraphRunnableConfig) {
  const attempt = (state.attempt ?? 0) + 1;
  const log: string[] = [];
  let problem = "";
  config.writer?.({ status: `writing draft #${attempt}` }); // step 24
  for (let retry = 0; retry < MAX_PARSE_ATTEMPTS; retry++) {
    const raw = MOCK ? mockDraft(state.caseId, attempt, retry) : await askDraft(state);
    const parsed = DraftSchema.safeParse(raw);
    if (parsed.success) {
      const draft: Draft = parsed.data;
      log.push(`draft_review #${attempt} (${MOCK ? "mock" : "qwen"}): ${draft.suggestions.map((s) => s.code).join(", ") || "no codes"}; ` +
               `${draft.orders.length} order(s)`);
      return { draft, attempt, schemaRejected: false, lastWriter: "model" as const, log };
    }
    problem = parsed.error.issues.map((i) => i.message).join("; ");
    log.push(`draft_review #${attempt}: reply rejected (${problem})`);
  }
  // Two bad replies in a row: give up safely with an empty draft.
  return { draft: { suggestions: [], orders: [], abstentions: [] }, attempt, schemaRejected: true, lastWriter: "model" as const, log };
}
