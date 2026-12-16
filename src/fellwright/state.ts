// Step 3: the STATE. Think of it as the billing folder that travels from node to node.
// Each node reads what it needs and returns only the fields it changes.
import { Annotation } from "@langchain/langgraph";
import type { Entry, Expense } from "./lib/data.js";
import type { Passage } from "./lib/guidelines.js";

// What extract pulls out of the client's email (step 4). Signals only: the client's words never set a rule.
export type ClientBillingSignals = {
  ocgUpdateClaimed: boolean; budgetChangeMentioned: boolean; disputedEntries: string[]; deadline: string | null;
};

// The client's VERIFIED outside counsel guidelines (step 5). Caps are per timekeeper class, or null for none.
export type Ocg = {
  ocgId: string; increment: number; blockBillingProhibited: boolean; internalConferencesBillable: boolean;
  maxHoursPerDay: number; expensePreapprovalOver: number; allowsAutoSubmit: boolean; rateCaps: Record<string, number> | null;
};

// One invoice line the drafter proposes (step 6). A split keeps its source id plus a letter: E2 -> E2a, E2b, E2c.
// Expense lines (X1) have no tk, hours or rate.
export type Line = {
  entry: string; tk?: string; hours?: number; rate?: number; amount: number;
  utbms: string; narrative: string; noCharge?: boolean; reason?: string;
};

// The billing partner's answer at the human gate (step 9).
export type Decision = {
  decision: "approve" | "edit" | "reject"; option?: string; approver?: string; entries?: string[]; invoiceHash?: string;
};

// Appends instead of replacing: every node can add to these lists.
const appendList = <T>() => Annotation<T[]>({ reducer: (old, add) => old.concat(add), default: () => [] });

export const State = Annotation.Root({
  caseId: Annotation<string>,
  prebillId: Annotation<string>,
  matterId: Annotation<string>,
  clientId: Annotation<string>,
  billingPartner: Annotation<string>,
  email: Annotation<string>,
  attachments: Annotation<{ name: string; text: string }[]>,
  entries: Annotation<Entry[]>,                                   // the recorded time: the source of truth
  expenses: Annotation<Expense[]>,
  signals: Annotation<ClientBillingSignals>,                      // step 4
  ocg: Annotation<Ocg>,                                           // step 5
  budgetRemaining: Annotation<number>,                            // step 5
  guidelines: Annotation<Passage[]>,                              // step 5b: the PDF clauses behind the rules
  violationSources: Annotation<Record<string, string>>,           // step 7: violation code -> the clause it breaks
  draft: Annotation<{ lines: Line[]; total: number }>,            // step 6: the LLM's proposed invoice
  attempt: Annotation<number>,                                    // step 6
  lastWriter: Annotation<"llm" | "human">,                        // step 6: who wrote the current draft
  budgetRoute: Annotation<"within" | "over_budget">,              // step 6
  overrun: Annotation<number>,                                    // step 6
  budgetRequest: Annotation<{ amount: number; basis: string; dueToClientBy: string }>, // step 6
  violations: Annotation<string[]>,                               // step 7
  riskTier: Annotation<"auto" | "audit">,                         // step 8
  tierReasons: Annotation<string[]>,                              // step 8
  decision: Annotation<Decision>,                                 // step 9
  securityFlags: appendList<string>(),                            // step 10
  status: Annotation<string>,
  log: appendList<string>(),                                      // every node: one line about what it did
});
export type S = typeof State.State;
