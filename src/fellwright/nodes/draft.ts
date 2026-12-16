// Step 6: the drafter (an LLM in production) splits block-billed entries, applies contracted rates and writes off.
// Here it replays case.json's mock replies: attempt 1, attempt 2, ... (the last one repeats).
import { loadCase } from "../lib/data.js";
import { usd, cents } from "../lib/billing.js";
import type { S } from "../state.js";

export function draftInvoice(state: S) {
  const attempt = (state.attempt ?? 0) + 1;
  const replies = loadCase(state.caseId).caseJson.mockLlm.draftInvoice;
  const draft = replies[Math.min(attempt, replies.length) - 1];
  return {
    draft: { lines: draft.lines, total: draft.total },
    attempt,
    lastWriter: "llm" as const,
    log: [`draft_invoice: attempt ${attempt}, ${draft.lines.length} lines, total ${usd(cents(draft.total))}`],
  };
}
