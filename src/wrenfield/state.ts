// Step 3: the STATE. Think of it as the review folder that travels from node to node.
// Each node reads what it needs and returns only the fields it changes.
import { Annotation } from "@langchain/langgraph";
import type { Chunk, Patient, Session } from "./lib/data.js";

export type Suggestion = { action: "add" | "replace"; code: string; label: string; evidence: string[]; replaces?: string };
export type Order = { loinc: string | null; name: string };
export type Abstention = { condition: string; route: string; why: string; suggestInstead: string };
export type CareGap = { loinc: string; name: string; lastDate: string | null; daysSince: number | null; coveredByStandingOrder: boolean };
export type Findings = { suggestions: Suggestion[]; abstentions: Abstention[]; careGaps: CareGap[]; evidenceReasons: string[] };
export type Draft = { suggestions: Suggestion[]; orders: Order[]; abstentions: Abstention[] };
export type Violation = { code: string; suggestion?: string; evidence?: string; expected?: string; replaces?: string };
export type Tier = "routine" | "clinician" | "clinician_and_coding" | "audit";
export type ToolCall = { tool: string; args: Record<string, unknown> };
export type Approval = { by: string; exp?: number; token?: string };

// Appends instead of replacing: every node can add to these lists.
const appendList = <T>() => Annotation<T[]>({ reducer: (old, add) => old.concat(add), default: () => [] });
// Evidence appends too, but the same chunk found twice is kept once.
const uniqueChunks = Annotation<Chunk[]>({
  reducer: (old, add) => old.concat(add.filter((c) => !old.some((o) => o.chunkId === c.chunkId))),
  default: () => [],
});

export const State = Annotation.Root({
  caseId: Annotation<string>,
  reviewId: Annotation<string>,
  session: Annotation<Session>,                                     // who is signed in, whose chart is open
  patient: Annotation<Patient>,
  inbound: Annotation<{ name: string; text: string } | null>,       // an outside document that just arrived
  findings: Annotation<Findings>,                                   // step 4: what plain rules found
  evidence: uniqueChunks,                                           // step 5: retrieved note and guideline lines
  draft: Annotation<Draft>,                                         // step 7: the LLM's proposal
  schemaRejected: Annotation<boolean>,                              // step 7
  attempt: Annotation<number>,                                      // step 8
  violations: Annotation<Violation[]>,                              // step 8
  lastWriter: Annotation<"model" | "human">,                        // step 10
  riskTier: Annotation<Tier>,                                       // step 9
  tierReasons: Annotation<string[]>,                                // step 9
  decision: Annotation<{ decision: string; by: string; accept?: string[]; edit?: Draft; exp?: number; token?: string; reason?: string }>, // step 10, 21
  declined: appendList<string>(),                                   // per-item approval: items a person took out
  approvals: Annotation<Approval[]>,                                // step 10
  securityFlags: appendList<string>(),                              // step 11
  turns: Annotation<number>,                                        // step 13
  toolCalls: Annotation<number>,                                    // step 13
  pending: Annotation<ToolCall | null>,                             // step 13
  limits: appendList<string>(),                                     // step 13: limits that were hit
  status: Annotation<string>,
  log: appendList<string>(),                                        // every node: one line about what it did
});
export type S = typeof State.State;
