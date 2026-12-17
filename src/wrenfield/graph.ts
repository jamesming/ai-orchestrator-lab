// The Wrenfield review graph. Each step of LEARN-LANGGRAPH.md adds a node or an edge here.
import { END, START, StateGraph, type BaseCheckpointSaver, type BaseStore } from "@langchain/langgraph";
import { State } from "./state.js";
import { loadContext } from "./nodes/loadContext.js";
import { sanitize } from "./nodes/sanitize.js";
import { rulesScan } from "./nodes/rulesScan.js";
import { planSearches, retrieveEvidence } from "./nodes/retrieve.js";
import { investigation } from "./nodes/investigation.js";
import { investigationAgent } from "./nodes/investigationAgent.js";
import { investigationDeep } from "./nodes/investigationDeep.js";
import { afterEvidence, checkEvidence, recordAbstentions } from "./nodes/evidence.js";
import { draftReview } from "./nodes/draft.js";
import { afterValidate, validateReview } from "./nodes/validate.js";
import { afterAuthority, routeAuthority } from "./nodes/authority.js";
import { registerReview } from "./nodes/register.js";
import { commitReview } from "./nodes/commit.js";
import { afterGate, afterPrepare, applyEdit, humanGate, preparePacket, rejectReview } from "./nodes/gate.js";

export function buildGraph(checkpointer?: BaseCheckpointSaver, store?: BaseStore) {
  return new StateGraph(State)
    .addNode("load_context", loadContext)
    .addNode("sanitize", sanitize)
    .addNode("rules_scan", rulesScan)
    .addNode("retrieve_evidence", retrieveEvidence)
    .addNode("investigation", process.env.AGENT === "deep" ? investigationDeep
      : process.env.AGENT === "prebuilt" ? investigationAgent : investigation) // steps 25 and 26
    .addNode("check_evidence", checkEvidence)
    .addNode("record_abstentions", recordAbstentions)
    .addNode("draft_review", draftReview)
    .addNode("validate_review", validateReview)
    .addNode("route_authority", routeAuthority)
    .addNode("register_review", registerReview)
    .addNode("prepare_packet", preparePacket)
    .addNode("human_gate", humanGate)
    .addNode("apply_edit", applyEdit)
    .addNode("reject_review", rejectReview)
    .addNode("commit_review", commitReview, { retryPolicy: { maxAttempts: 3, initialInterval: 200 } })
    .addEdge(START, "load_context")
    .addEdge("load_context", "sanitize")
    .addEdge("sanitize", "rules_scan")
    .addConditionalEdges("rules_scan", planSearches, ["retrieve_evidence"])
    .addEdge("retrieve_evidence", "investigation")
    .addEdge("investigation", "check_evidence")
    .addConditionalEdges("check_evidence", afterEvidence, ["record_abstentions", "draft_review"])
    .addEdge("record_abstentions", "draft_review")
    .addEdge("draft_review", "validate_review")
    .addConditionalEdges("validate_review", afterValidate, ["draft_review", "route_authority"])
    .addEdge("route_authority", "register_review")
    .addConditionalEdges("register_review", afterAuthority, ["commit_review", "prepare_packet"])
    .addConditionalEdges("prepare_packet", afterPrepare, ["commit_review", "human_gate"])
    .addConditionalEdges("human_gate", afterGate, ["commit_review", "human_gate", "apply_edit", "reject_review"])
    .addEdge("apply_edit", "validate_review")
    .addEdge("reject_review", END)
    .addEdge("commit_review", END)
    .compile({ checkpointer, store });
}
