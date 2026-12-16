// Step 3: the STATE. Think of it as the submission file that travels from node to node.
// Each node reads what it needs and returns only the fields it changes.
import { Annotation } from "@langchain/langgraph";
import type { Loss } from "./lib/data.js";
import type { Passage } from "./lib/references.js";

// What extract pulls out of the application and loss run (step 4).
export type Spec = {
  insured: string; fein: string; state: string; class: "brewery" | "cidery" | "distillery";
  locations: { address: string; tiv: number; constr: "frame" | "joisted_masonry" | "non_combustible"; sprinklered: boolean }[];
  annualSales: number; liquorReceipts: number; yearsInBusiness: number;
  centralStationAlarm: boolean; wiringYear: number;
  brokerLossRun: Loss[]; effectiveDate: string; bindRequested: boolean;
};

// The rating worksheet the drafter proposes (step 7).
export type Draft = {
  attempt?: number;
  scheduleCredits: string[];
  lines: { coverage: string; location?: number; basis?: number; rate?: number; factor?: number; territory?: number; base?: number; scheduleMod?: number; amount: number }[];
  totals: { premium: number; tax: number; policyFee: number; totalDue: number; mgaCommission?: number };
};

export type Violation = { code: string; detail?: string };

// Appends instead of replacing: every node can add to these lists.
const appendList = <T>() => Annotation<T[]>({ reducer: (old, add) => old.concat(add), default: () => [] });

export const State = Annotation.Root({
  caseId: Annotation<string>,
  submissionId: Annotation<string>,
  receivedAt: Annotation<string>,
  email: Annotation<string>,
  attachments: Annotation<{ name: string; text: string }[]>,
  spec: Annotation<Spec>,                                   // step 4
  claims: Annotation<Loss[]>,                               // step 5: ClaimLedger
  lastVisit: Annotation<string | null>,                     // step 5: inspection history
  references: Annotation<Passage[]>,                        // step 5b: the manual and grant sections behind the numbers
  reasonSources: Annotation<Record<string, string>>,        // step 8: reason code -> the grant row behind it
  slot: Annotation<{ inspector: string; date: string }>,    // step 6
  draft: Annotation<Draft>,                                 // step 7
  attempt: Annotation<number>,                              // step 7
  violations: Annotation<Violation[]>,                      // step 7
  riskTier: Annotation<"auto" | "audit">,                   // step 8
  tierReasons: Annotation<string[]>,                        // step 8
  decision: Annotation<"approve" | "reject" | "edit">,      // step 9
  patch: Annotation<{ scheduleCredits?: string[]; scheduleMod?: number; source?: string; reason?: string }>, // step 9
  lastWriter: Annotation<"llm" | "human">,                  // step 9
  securityFlags: appendList<string>(),                      // step 10
  packetHash: Annotation<string>,                           // step 13
  token: Annotation<string>,                                // step 13: the approval token
  status: Annotation<string>,
  log: appendList<string>(),                                // every node: one line about what it did
});
export type S = typeof State.State;
