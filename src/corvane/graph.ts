// The Corvane excursion graph. Each step of LEARN-LANGGRAPH.md adds a node or an edge here.
import { END, START, StateGraph, type BaseCheckpointSaver } from "@langchain/langgraph";
import { State } from "./state.js";
import { ingest } from "./nodes/ingest.js";
import { sanitize } from "./nodes/sanitize.js";
import { extract } from "./nodes/extract.js";
import { enrich } from "./nodes/enrich.js";
import { retrieveReferences } from "./nodes/retrieve.js";
import { draftAnalysis } from "./nodes/draft.js";
import { validateAnalysis, afterValidate } from "./nodes/validate.js";
import { routeDisposition, afterRoute } from "./nodes/authority.js";
import { registerState } from "./nodes/register.js";
import { commitDisposition, afterCommit, notify, finalize } from "./nodes/commit.js";
import { buildPacket, humanGate, afterGate, awaitLab, rejectHold } from "./nodes/gate.js";
import { liabilityRoute, afterLiability, prepareClaim } from "./nodes/liability.js";

export function buildGraph(checkpointer?: BaseCheckpointSaver) {
  return new StateGraph(State)
    .addNode("ingest", ingest)
    .addNode("sanitize", sanitize)
    .addNode("extract", extract)
    .addNode("enrich", enrich)
    .addNode("retrieve_references", retrieveReferences)
    .addNode("draft_analysis", draftAnalysis)
    .addNode("validate_analysis", validateAnalysis)
    .addNode("liability_route", liabilityRoute)
    .addNode("prepare_claim", prepareClaim)
    .addNode("route_disposition", routeDisposition)
    .addNode("register_excursion_state", registerState)
    // Step 14: if commit_disposition throws (a timeout, a lost reply), LangGraph runs it again, up to 3 times.
    .addNode("commit_disposition", commitDisposition, { retryPolicy: { maxAttempts: 3, initialInterval: 200, backoffFactor: 2 } })
    .addNode("notify", notify)
    .addNode("finalize", finalize)
    .addNode("build_packet", buildPacket)
    .addNode("human_gate", humanGate)
    .addNode("await_lab", awaitLab)
    .addNode("reject_hold", rejectHold)
    .addEdge(START, "ingest")
    .addEdge("ingest", "sanitize")
    .addEdge("sanitize", "extract")
    .addEdge("extract", "enrich")
    .addEdge("enrich", "retrieve_references")
    .addEdge("retrieve_references", "draft_analysis")
    .addEdge("draft_analysis", "validate_analysis")
    .addConditionalEdges("validate_analysis", afterValidate, ["draft_analysis", "liability_route"])
    .addConditionalEdges("liability_route", afterLiability, ["prepare_claim", "route_disposition"])
    .addEdge("prepare_claim", "route_disposition")
    .addEdge("route_disposition", "register_excursion_state")
    .addConditionalEdges("register_excursion_state", afterRoute, ["commit_disposition", "build_packet"])
    .addEdge("build_packet", "human_gate")
    .addConditionalEdges("human_gate", afterGate, ["commit_disposition", "await_lab", "reject_hold"])
    .addEdge("await_lab", "human_gate")
    .addEdge("reject_hold", END)
    .addConditionalEdges("commit_disposition", afterCommit, ["notify", END])
    .addEdge("notify", "finalize")
    .addEdge("finalize", END)
    .compile({ checkpointer });
}
