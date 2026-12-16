// Step 7: the drafter (an LLM in production) proposes the worksheet and picks schedule credits.
// Here it replays case.json's mock replies: attempt 1, attempt 2, ... (the last one repeats).
import { loadCase } from "../lib/data.js";
import type { Draft, S } from "../state.js";

export function draftRating(state: S) {
  const attempt = (state.attempt ?? 0) + 1;
  const replies: Draft[] = loadCase(state.caseId).caseJson.mockLlm.draftRating;
  const draft = replies[Math.min(attempt, replies.length) - 1];
  return {
    draft, attempt, lastWriter: "llm" as const,
    log: [`draft_rating: attempt ${attempt}, premium $${draft.totals.premium.toLocaleString("en-US")}, credits [${draft.scheduleCredits.join(", ")}]`],
  };
}
