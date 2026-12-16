// Step 3: the STATE. Think of it as the case folder that travels from node to node.
// Each node reads what it needs and returns only the fields it changes.
import { Annotation } from "@langchain/langgraph";
import type { Custody, Reading } from "./lib/data.js";
import type { Passage } from "./lib/references.js";

// What extract pulls out of the carrier's email (step 4). Signals only: the email's words never set a rule.
export type Report = { reportedBy: string; reportedCause: string; claimsCalibrationFault: boolean; requestedAction: string | null };

// One excursion event: a run of readings outside 2.0-8.0 C, inside one custody segment (step 7 computes them).
export type Event = {
  custodian: string; from: string; minutes: number; warmMinutes: number; min: number; max: number; freeze: boolean; heat: boolean;
};

// The numbers a disposition rests on. The drafter proposes them (step 6), the validator recomputes them (step 7).
export type Analysis = {
  events: Event[]; excursionMinutes: number; budgetMinutes: number; appliedCalibrationOffsetC: number; priorHours: number;
  consumedHours: number; consumedPct: number; freezeOrHeat: boolean; disposition: "RELEASE" | "QA_REVIEW" | "DESTROY";
  productValue: number; slaChargeback: number; carrierClaim: number; customerCredit: number; unrecoveredLoss: number;
};

// The Qualified Person's answer at the human gate (step 9).
export type Decision = { decision: "approve" | "request_lab_assessment" | "reject"; option?: string; approver?: string; reason?: string; packetHash?: string };

// Appends instead of replacing: every node can add to these lists.
const appendList = <T>() => Annotation<T[]>({ reducer: (old, add) => old.concat(add), default: () => [] });

export const State = Annotation.Root({
  caseId: Annotation<string>,
  shipmentId: Annotation<string>,
  lot: Annotation<string>,
  sku: Annotation<string>,
  units: Annotation<number>,
  loggerId: Annotation<string>,
  customerName: Annotation<string>,
  serviceFee: Annotation<number>,
  priorHours: Annotation<number>,
  email: Annotation<string>,
  attachments: Annotation<{ name: string; text: string }[]>,
  readings: Annotation<Reading[]>,                                 // the raw logger rows: the source of truth
  directives: Annotation<string[]>,                                // "# ..." lines found in the logger file (step 10)
  report: Annotation<Report>,                                      // step 4
  custody: Annotation<Custody[]>,                                  // step 5
  budgetHours: Annotation<number>,                                 // step 5
  unitValue: Annotation<number>,                                   // step 5
  calibration: Annotation<{ offsetC: number; certValidThrough: string; valid: boolean }>, // step 5
  references: Annotation<Passage[]>,                               // step 5b: the PDF clauses behind the numbers
  reasonSources: Annotation<Record<string, string>>,               // step 8: reason code -> the clause behind it
  draft: Annotation<Analysis>,                                     // step 6: the LLM's proposed analysis
  attempt: Annotation<number>,                                     // step 6
  analysis: Annotation<Analysis>,                                  // step 7: the numbers recomputed by code (what we trust)
  violations: Annotation<string[]>,                                // step 7
  liabilityRoute: Annotation<"warehouse_internal" | "carrier_sla" | "carrier_claim">, // step 6
  claimPlan: Annotation<{ claim: number; credit: number; replacementDate: string }>,  // step 6
  riskTier: Annotation<"auto" | "audit">,                          // step 8
  tierReasons: Annotation<string[]>,                               // step 8
  holdId: Annotation<string>,                                      // step 13
  packet: Annotation<Record<string, unknown>>,                     // step 9
  decision: Annotation<Decision>,                                  // step 9
  securityFlags: appendList<string>(),                             // step 10
  status: Annotation<string>,
  log: appendList<string>(),                                       // every node: one line about what it did
});
export type S = typeof State.State;
