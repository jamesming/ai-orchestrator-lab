// The canned "LLM replies" from case.json.
// ATTACK=... swaps in the misbehaving replies stored in the same file, to test the guards.
import { loadCase } from "./data.js";
import type { ToolCall } from "../state.js";

const variant = (caseId: string, id: string) => {
  const c = loadCase(caseId);
  const all = [...(c.adversarialVariants ?? []), ...(c.limitationVariants ?? [])];
  const found = all.find((v: { id: string }) => v.id === id);
  if (!found) throw new Error(`ATTACK="${process.env.ATTACK}" only works on the case that has variant ${id}`);
  return found;
};

// `attempt` counts drafts (validator loop). `retry` counts re-asks after a rejected shape.
export function mockDraft(caseId: string, attempt: number, retry: number): unknown {
  if (process.env.ATTACK === "extra-key") {
    const list = variant(caseId, "4b-compromised-investigator").mockLlm.draftReviewAttempts;
    return list[Math.min(retry, list.length - 1)];
  }
  const list = process.env.ATTACK === "drafter"
    ? variant(caseId, "4c-compromised-drafter").mockLlm.draftReview
    : loadCase(caseId).mockLlm.draftReview;
  // EXHAUST=1: a model that never learns from the validator.
  const i = process.env.EXHAUST ? 0 : Math.min(attempt, list.length) - 1;
  const { attempt: _ignored, ...reply } = list[i];
  return reply;
}

// Step 13: what the "model" asks for on turn N of the tool loop. null means "I'm done".
export function mockToolCall(caseId: string, turn: number): ToolCall | null {
  if (process.env.ATTACK === "runaway") return variant(caseId, "2c-runaway-loop").mockLlm.investigateRepeats;
  const list = process.env.ATTACK === "bad-tools"
    ? variant(caseId, "2b-wrong-tool-calls").mockLlm.investigate
    : loadCase(caseId).mockLlm.investigate;
  const next = list[turn];
  return !next || next.final ? null : next;
}
