// Step 7: the drafter (an LLM in production) proposes the deal: per-title windows, fees and citations.
// Here it replays case.json's mock replies: attempt 1, attempt 2, ... (the last one repeats).
import { loadCase } from "../lib/data.js";
import type { S } from "../state.js";

export function draftDeal(state: S) {
  const attempt = (state.attempt ?? 0) + 1;
  const replies = loadCase(state.caseId).caseJson.mockLlm.draftDeal;
  const draft = replies[Math.min(attempt, replies.length) - 1];
  return { draft, attempt, log: [`draft_deal: attempt ${attempt}, total $${draft.licenseFeeTotal.toLocaleString()}`] };
}
