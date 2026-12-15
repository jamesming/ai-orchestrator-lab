// The STATE: the incident folder that travels from node to node.
// Each node reads what it needs and returns only the fields it changes.
import { Annotation } from "@langchain/langgraph";

// One thing the model proposes to do. The model never writes a command, only this typed shape.
export type Action = { tool: string; args: Record<string, unknown>; evidence: string };

// What the monitor sent. Untrusted: it comes from outside.
export type Alert = { source: string; serviceId: string; name: string; at: string; pod?: string };

// A person's answer at the pause. The approval service signs the token; the graph only carries it.
export type Approval = { decision: "approve" | "reject" | "edit"; by: string; token?: string; actions?: Action[] };

// What one gateway call came back with.
export type Outcome = { tool: string; args: Record<string, unknown>; result: string };

// Appends instead of replacing: every node can add to these lists.
const appendList = <T>() => Annotation<T[]>({ reducer: (old, add) => old.concat(add), default: () => [] });

export const State = Annotation.Root({
  caseId: Annotation<string>,
  alert: Annotation<Alert>,                                  // load_context
  logLines: Annotation<string[]>,                            // load_context, then cleaned by sanitize
  pods: Annotation<{ pod_id: string; status: string; restarts: number }[]>, // load_context
  deploys: Annotation<{ revision: number; healthy: boolean; current: boolean }[]>, // load_context
  securityFlags: appendList<string>(),                       // sanitize
  findings: Annotation<string[]>,                            // investigate
  plan: Annotation<Action[]>,                                // plan_actions, or a person's edit
  revisions: Annotation<number>,                             // plan_actions
  violations: Annotation<string[]>,                          // validate_plan
  editedByPerson: Annotation<boolean>,                       // human_gate
  planHash: Annotation<string>,                              // register
  tier: Annotation<"standing_runbook" | "approver" | "audit">, // route_authority
  tierReasons: Annotation<string[]>,                         // route_authority
  runbookId: Annotation<string>,                             // route_authority
  approval: Annotation<Approval>,                            // human_gate
  outcomes: Annotation<Outcome[]>,                           // execute
  verified: Annotation<boolean>,                             // verify
  status: Annotation<string>,
  log: appendList<string>(),                                 // every node: one line about what it did
});
export type S = typeof State.State;
