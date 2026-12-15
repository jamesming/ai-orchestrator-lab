// The Rookhollow remediation graph: alert in, fix or a person out.
import { END, START, StateGraph, type BaseCheckpointSaver } from "@langchain/langgraph";
import { LostReply } from "../lib/runtime.js";
import { State } from "./state.js";
import { afterLoad, loadContext, sanitize } from "./nodes/context.js";
import { afterValidate, investigate, planActions, validatePlan } from "./nodes/plan.js";
import { afterRoute, register, routeAuthority } from "./nodes/route.js";
import { afterExecute, afterGate, afterVerify, execute, humanGate, verify } from "./nodes/act.js";
import { escalate, finalize } from "./nodes/close.js";

export function buildGraph(checkpointer?: BaseCheckpointSaver) {
  return new StateGraph(State)
    .addNode("load_context", loadContext)
    .addNode("sanitize", sanitize)
    .addNode("investigate", investigate)
    .addNode("plan_actions", planActions)
    .addNode("validate_plan", validatePlan)
    .addNode("register", register)
    .addNode("route_authority", routeAuthority)
    .addNode("human_gate", humanGate)
    // If the reply to a change is lost, run the node again. Safe only because the gateway replays a repeat instead of repeating it.
    .addNode("execute", execute, { retryPolicy: { maxAttempts: 3, initialInterval: 50, retryOn: (e) => e instanceof LostReply } })
    .addNode("verify", verify)
    .addNode("escalate", escalate)
    .addNode("finalize", finalize)
    .addEdge(START, "load_context")
    .addConditionalEdges("load_context", afterLoad, ["sanitize", "escalate"])
    .addEdge("sanitize", "investigate")
    .addEdge("investigate", "plan_actions")
    .addEdge("plan_actions", "validate_plan")
    .addConditionalEdges("validate_plan", afterValidate, ["plan_actions", "human_gate", "register"])
    .addEdge("register", "route_authority")
    .addConditionalEdges("route_authority", afterRoute, ["escalate", "execute", "human_gate"])
    .addConditionalEdges("human_gate", afterGate, ["execute", "validate_plan", "finalize"])
    .addConditionalEdges("execute", afterExecute, ["escalate", "verify"])
    .addConditionalEdges("verify", afterVerify, ["finalize", "escalate"])
    .addEdge("escalate", "finalize")
    .addEdge("finalize", END)
    .compile({ checkpointer });
}
