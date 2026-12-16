// Step 6: the drafter (an LLM in production) reads the readings and proposes the analysis: events, minutes, budget used,
// disposition, money. Here it replays case.json's mock replies: attempt 1, attempt 2, ... (the last one repeats).
import { mockFor } from "../lib/data.js";
import type { S } from "../state.js";

export function draftAnalysis(state: S) {
  const attempt = (state.attempt ?? 0) + 1;
  const replies = mockFor(state.caseId).draftAnalysis;
  const draft = replies[Math.min(attempt, replies.length) - 1];
  return {
    draft,
    attempt,
    log: [`draft_analysis: attempt ${attempt}, ${draft.events.length} event(s), ${draft.excursionMinutes} min, ` +
          `${(draft.consumedPct * 100).toFixed(2)}% of budget, ${draft.disposition}`],
  };
}
