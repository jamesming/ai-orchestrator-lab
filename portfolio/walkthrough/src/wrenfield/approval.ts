import type { Approval } from "../ApprovalWalk";
import * as S from "./scenes";

export const approval: Approval = {
  header: "Wrenfield Health · RV-1003 · SYNTHETIC - NOT A REAL PATIENT · not medical advice",
  nodes: ["load_context", "sanitize", "rules_scan", "retrieve_evidence", "investigate", "run_tool", "check_evidence",
    "record_abstentions", "draft_review", "validate_review", "route_authority", "register_review", "prepare_packet",
    "human_gate", "apply_edit", "reject_review", "commit_review"],
  indented: ["run_tool", "apply_edit", "reject_review"],
  scenes: [
    { title: "Before a visit, a doctor asks", frames: 150, Body: S.Ask, steps: [[0, "load_context"], [100, "sanitize"]] },
    { title: "The agent gathers the evidence", frames: 180, Body: S.Gather,
      steps: [[0, "rules_scan"], [30, "retrieve_evidence"], [60, "investigate"], [90, "run_tool"], [110, "investigate"], [130, "run_tool"], [150, "investigate"]] },
    { title: "One suggestion, two refusals to guess", frames: 180, Body: S.Draft,
      steps: [[0, "check_evidence"], [45, "record_abstentions"], [120, "draft_review"], [150, "validate_review"]] },
    { title: "Who may decide?", frames: 150, Body: S.Authority, steps: [[0, "route_authority"], [110, "register_review"]] },
    { title: "Stop and ask", frames: 150, Body: S.Pause, steps: [[0, "prepare_packet"], [45, "human_gate"]] },
    { title: "Two approvals, then it writes", frames: 195, Body: S.TwoApprovals, steps: [[0, "human_gate"], [95, "commit_review"]] },
    { title: "An edit with no evidence", frames: 180, Body: S.BadEdit,
      steps: [[0, "human_gate"], [25, "apply_edit"], [55, "validate_review", true], [90, "route_authority"], [100, "register_review"],
        [110, "prepare_packet"], [130, "human_gate"]] },
    { title: "The last safeguard", frames: 165, Body: S.Refused, steps: [[0, "human_gate"], [45, "commit_review", true]] },
    { title: "Wrenfield approval flow", frames: 180, Body: S.Recap, steps: [[0, "human_gate"]] },
  ],
};
