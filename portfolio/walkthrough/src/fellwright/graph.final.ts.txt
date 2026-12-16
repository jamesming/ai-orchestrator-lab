// The Fellwright pre-bill graph. Each step of LEARN-LANGGRAPH.md adds a node or an edge here.
import { END, START, StateGraph, type BaseCheckpointSaver } from "@langchain/langgraph";
import { State } from "./state.js";
import { ingest } from "./nodes/ingest.js";
import { sanitize } from "./nodes/sanitize.js";
import { extract } from "./nodes/extract.js";
import { enrich } from "./nodes/enrich.js";
import { retrieveGuidelines } from "./nodes/retrieve.js";
import { draftInvoice } from "./nodes/draft.js";
import { validateInvoice, afterValidate } from "./nodes/validate.js";
import { budgetRoute, afterBudget, draftBudgetRequest } from "./nodes/budget.js";
import { routeSubmission, afterRoute } from "./nodes/authority.js";
import { registerInvoice } from "./nodes/register.js";
import { commitInvoice } from "./nodes/commit.js";
import { humanGate, afterGate, afterCommit, applyEdit, sendBudgetRequest, rejectInvoice } from "./nodes/gate.js";

export function buildGraph(checkpointer?: BaseCheckpointSaver) {
  return new StateGraph(State)
    .addNode("ingest", ingest)
    .addNode("sanitize", sanitize)
    .addNode("extract", extract)
    .addNode("enrich", enrich)
    .addNode("retrieve_guidelines", retrieveGuidelines)
    .addNode("draft_invoice", draftInvoice)
    .addNode("validate_invoice", validateInvoice)
    .addNode("budget_route", budgetRoute)
    .addNode("draft_budget_request", draftBudgetRequest)
    .addNode("route_submission", routeSubmission)
    .addNode("register_invoice", registerInvoice)
    // Step 14: if commit_invoice throws (a timeout, a lost reply), LangGraph runs it again, up to 3 times.
    .addNode("commit_invoice", commitInvoice, { retryPolicy: { maxAttempts: 3, initialInterval: 200, backoffFactor: 2 } })
    .addNode("human_gate", humanGate)
    .addNode("apply_edit", applyEdit)
    .addNode("send_budget_request", sendBudgetRequest)
    .addNode("reject_invoice", rejectInvoice)
    .addEdge(START, "ingest")
    .addEdge("ingest", "sanitize")
    .addEdge("sanitize", "extract")
    .addEdge("extract", "enrich")
    .addEdge("enrich", "retrieve_guidelines")
    .addEdge("retrieve_guidelines", "draft_invoice")
    .addEdge("draft_invoice", "validate_invoice")
    .addConditionalEdges("validate_invoice", afterValidate, ["draft_invoice", "budget_route"])
    .addConditionalEdges("budget_route", afterBudget, ["draft_budget_request", "route_submission"])
    .addEdge("draft_budget_request", "route_submission")
    .addEdge("route_submission", "register_invoice")
    .addConditionalEdges("register_invoice", afterRoute, ["commit_invoice", "human_gate"])
    .addConditionalEdges("human_gate", afterGate, ["commit_invoice", "send_budget_request", "apply_edit", "reject_invoice"])
    .addConditionalEdges("commit_invoice", afterCommit, ["send_budget_request", END])
    .addEdge("apply_edit", "validate_invoice")
    .addEdge("send_budget_request", END)
    .addEdge("reject_invoice", END)
    .compile({ checkpointer });
}
