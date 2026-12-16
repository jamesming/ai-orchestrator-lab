// The Larkmoor licensing graph. Each step of LEARN-LANGGRAPH.md adds a node or an edge here.
import { END, START, StateGraph, type BaseCheckpointSaver } from "@langchain/langgraph";
import { State } from "./state.js";
import { ingest } from "./nodes/ingest.js";
import { sanitize } from "./nodes/sanitize.js";
import { extract } from "./nodes/extract.js";
import { retrieveRights } from "./nodes/retrieve.js";
import { rightsRoute, afterRights, recordCarveouts } from "./nodes/rightsRoute.js";
import { draftDeal } from "./nodes/draft.js";
import { validateDeal, afterValidate } from "./nodes/validate.js";
import { routeAuthority, afterAuthority } from "./nodes/authority.js";
import { registerDeal } from "./nodes/register.js";
import { commitDeal } from "./nodes/commit.js";
import { humanGate, afterGate, sendCounter, decline } from "./nodes/gate.js";

export function buildGraph(checkpointer?: BaseCheckpointSaver) {
  return new StateGraph(State)
    .addNode("ingest", ingest)
    .addNode("sanitize", sanitize)
    .addNode("extract", extract)
    .addNode("retrieve_rights", retrieveRights)
    .addNode("rights_route", rightsRoute)
    .addNode("record_carveouts", recordCarveouts)
    .addNode("draft_deal", draftDeal)
    .addNode("validate_deal", validateDeal)
    .addNode("route_authority", routeAuthority)
    .addNode("register_deal", registerDeal)
    // Step 14: if commit_deal throws, LangGraph re-runs it (up to 3 tries). Safe only because grant_license is idempotent.
    .addNode("commit_deal", commitDeal, { retryPolicy: { maxAttempts: 3, initialInterval: 200 } })
    .addNode("human_gate", humanGate)
    .addNode("send_counter", sendCounter)
    .addNode("decline", decline)
    .addEdge(START, "ingest")
    .addEdge("ingest", "sanitize")
    .addEdge("sanitize", "extract")
    .addEdge("extract", "retrieve_rights")
    .addEdge("retrieve_rights", "rights_route")
    .addConditionalEdges("rights_route", afterRights, ["record_carveouts", "draft_deal"])
    .addEdge("record_carveouts", "draft_deal")
    .addEdge("draft_deal", "validate_deal")
    .addConditionalEdges("validate_deal", afterValidate, ["draft_deal", "route_authority"])
    .addEdge("route_authority", "register_deal")
    .addConditionalEdges("register_deal", afterAuthority, ["commit_deal", "human_gate"])
    .addConditionalEdges("human_gate", afterGate, ["commit_deal", "send_counter", "decline"])
    .addEdge("send_counter", "human_gate")
    .addEdge("commit_deal", END)
    .addEdge("decline", END)
    .compile({ checkpointer });
}
