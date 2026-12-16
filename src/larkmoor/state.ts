// Step 3: the STATE. Think of it as the deal folder that travels from node to node.
// Each node reads what it needs and returns only the fields it changes.
import { Annotation } from "@langchain/langgraph";
import type { Chunk } from "./lib/data.js";

// What extract pulls out of the buyer's email + term sheet (step 4).
export type LicenseRequest = {
  territory: string; media: string; windowStart: string; windowEnd: string; exclusive: boolean;
  titleNames: string[]; proposedDiscountPct: number; nonstandardTerms: string[];
  claimsRightsAmendment: boolean; requestedAction: string;
};

// One requested title after rights_route (step 6) decides what Larkmoor can offer.
export type TitleRights = {
  titleId: string; title: string; tier: string;
  route: "clear" | "carve_out" | "conflict";
  reason?: string; windowEnd: string; staleAvails: boolean;
};

// Appends instead of replacing: every node can add to these lists.
const appendList = <T>() => Annotation<T[]>({ reducer: (old, add) => old.concat(add), default: () => [] });

export const State = Annotation.Root({
  caseId: Annotation<string>,
  licenseeId: Annotation<string>,
  email: Annotation<string>,
  attachments: Annotation<{ name: string; text: string }[]>,
  request: Annotation<LicenseRequest>,                       // step 4
  titleIds: Annotation<string[]>,                            // step 5
  evidence: Annotation<Record<string, Chunk[]>>,             // step 5: retrieved chunks per title
  rights: Annotation<TitleRights[]>,                         // step 6
  draft: Annotation<any>,                                    // step 7: the LLM's proposed deal
  attempt: Annotation<number>,                               // step 7
  violations: Annotation<string[]>,                          // step 7
  riskTier: Annotation<"auto" | "human">,                    // step 8
  tierReasons: Annotation<string[]>,                         // step 8
  decision: Annotation<string>,                              // step 9
  securityFlags: appendList<string>(),                       // step 10
  status: Annotation<string>,
  log: appendList<string>(),                                 // every node: one line about what it did
});
export type S = typeof State.State;
