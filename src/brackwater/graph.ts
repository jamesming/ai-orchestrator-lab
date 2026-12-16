// The map. Nodes are the stops; edges are the arrows.
import { END, START, StateGraph, type BaseCheckpointSaver } from "@langchain/langgraph";
import { State } from "./state.js";
import { ingest } from "./nodes/ingest.js";
import { sanitize } from "./nodes/sanitize.js";
import { extract } from "./nodes/extract.js";
import { enrich } from "./nodes/enrich.js";
import { retrieveReferences } from "./nodes/retrieve.js";
import { inspectionRoute, placeTentativeSlot } from "./nodes/inspection.js";
import { draftRating } from "./nodes/draft.js";
import { afterValidate, validateRating } from "./nodes/validate.js";
import { afterRoute, routeAuthority } from "./nodes/route.js";
import { registerSubmissionState } from "./nodes/register.js";
import { buildDecisionPacket } from "./nodes/packet.js";
import { afterGate, applyHumanEdit, humanGate } from "./nodes/gate.js";
import { afterCommit, commitPolicy } from "./nodes/commit.js";
import { decline, finalize, sendDocuments } from "./nodes/send.js";

export function buildGraph(checkpointer?: BaseCheckpointSaver) {
  return new StateGraph(State)
    .addNode("ingest", ingest)
    .addNode("sanitize", sanitize)
    .addNode("extract", extract)
    .addNode("enrich", enrich)
    .addNode("retrieve_references", retrieveReferences)
    .addNode("place_tentative_slot", placeTentativeSlot)
    .addNode("draft_rating", draftRating)
    .addNode("validate_rating", validateRating)
    .addNode("register_submission_state", registerSubmissionState)
    .addNode("route_authority", routeAuthority)
    .addNode("build_decision_packet", buildDecisionPacket)
    .addNode("human_gate", humanGate)
    .addNode("apply_human_edit", applyHumanEdit)
    // Step 14: if commit_policy throws, LangGraph re-runs it (up to 3 tries). Safe only because the writes are idempotent.
    .addNode("commit_policy", commitPolicy, { retryPolicy: { maxAttempts: 3, initialInterval: 200 } })
    .addNode("send_documents", sendDocuments)
    .addNode("decline", decline)
    .addNode("finalize", finalize)
    .addEdge(START, "ingest")
    .addEdge("ingest", "sanitize")
    .addEdge("sanitize", "extract")
    .addEdge("extract", "enrich")
    .addEdge("enrich", "retrieve_references")
    .addConditionalEdges("retrieve_references", inspectionRoute, ["place_tentative_slot", "draft_rating"])
    .addEdge("place_tentative_slot", "draft_rating")
    .addEdge("draft_rating", "validate_rating")
    // The validator edge still answers "route_authority"; the path map now sends that through the register step.
    .addConditionalEdges("validate_rating", afterValidate, { draft_rating: "draft_rating", route_authority: "register_submission_state" })
    .addEdge("register_submission_state", "route_authority")
    .addConditionalEdges("route_authority", afterRoute, ["commit_policy", "build_decision_packet"])
    .addEdge("build_decision_packet", "human_gate")
    .addConditionalEdges("human_gate", afterGate, ["commit_policy", "apply_human_edit", "decline", "build_decision_packet"])
    .addEdge("apply_human_edit", "validate_rating")
    .addConditionalEdges("commit_policy", afterCommit, ["send_documents", "finalize"])
    .addEdge("send_documents", "finalize")
    .addEdge("decline", "finalize")
    .addEdge("finalize", END)
    .compile({ checkpointer });
}
