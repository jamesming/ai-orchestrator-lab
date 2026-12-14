import type { Approval } from "../ApprovalWalk";
import * as S from "./scenes";

export const approval: Approval = {
  header: "Fellwright & Quist · PB-2026-11-5140 · FICTITIOUS law firm, clients and invoices",
  nodes: ["ingest", "sanitize", "extract", "enrich", "draft_invoice", "validate_invoice", "budget_route", "draft_budget_request",
    "route_submission", "register_invoice", "human_gate", "apply_edit", "send_budget_request", "reject_invoice", "commit_invoice"],
  indented: ["apply_edit", "send_budget_request", "reject_invoice"],
  scenes: [
    { title: "A big invoice is ready", frames: 150, Body: S.Ask, steps: [[0, "ingest"], [80, "sanitize"], [115, "extract"]] },
    { title: "Rules and a draft", frames: 165, Body: S.Rules, steps: [[0, "enrich"], [50, "draft_invoice"], [110, "validate_invoice"]] },
    { title: "Over budget", frames: 150, Body: S.Budget, steps: [[0, "budget_route"], [60, "draft_budget_request"]] },
    { title: "Why a person must decide", frames: 165, Body: S.Authority, steps: [[0, "route_submission"], [125, "register_invoice"]] },
    { title: "Stop and ask", frames: 135, Body: S.Pause, steps: [[0, "human_gate"]] },
    { title: "Answer 1: approve", frames: 150, Body: S.Approve, steps: [[0, "human_gate"], [40, "commit_invoice"], [90, "send_budget_request"]] },
    { title: "Answer 2: edit (write off)", frames: 180, Body: S.Edit, steps: [[0, "human_gate"], [35, "apply_edit"], [75, "validate_invoice"], [110, "budget_route"], [140, "draft_budget_request"]] },
    { title: "Answer 3: reject", frames: 105, Body: S.Reject, steps: [[0, "human_gate"], [30, "reject_invoice"]] },
    { title: "The last safeguard (another invoice)", frames: 150, Body: S.Refused, steps: [[0, "human_gate"], [45, "commit_invoice", true]] },
    { title: "Fellwright approval flow", frames: 165, Body: S.Recap, steps: [[0, "human_gate"]] },
  ],
};
