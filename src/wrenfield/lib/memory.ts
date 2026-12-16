// Step 21: what Wrenfield remembers about a patient from one visit to the next.
import type { BaseStore } from "@langchain/langgraph";
import { seed, type Session } from "./data.js";
import type { S } from "../state.js";

// The namespace is the privacy boundary: practice first, then patient. Both come from the session.
const rejections = (s: Session) => ["wrenfield", s.tenantId, s.patientId, "rejections"];

export async function rememberRejection(store: BaseStore | undefined, state: S) {
  const codes = state.draft.suggestions.map((s) => s.code);
  if (!codes.length) return;
  const { by, reason } = state.decision!;
  await store?.put(rejections(state.session), state.reviewId, { codes, by, reason: reason ?? "no reason given", date: seed.asOf });
}

export async function recallRejections(store: BaseStore | undefined, state: S) {
  const items = (await store?.search(rejections(state.session))) ?? [];
  return items.map(({ value: v }) => `${v.codes.join(", ")} was rejected by ${v.by} on ${v.date}: ${v.reason}`);
}
