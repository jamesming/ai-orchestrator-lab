import type { Approval } from "../ApprovalWalk";
import * as S from "./scenes";

export const approval: Approval = {
  header: "Brackwater Specialty Underwriters · SUB-2026-4103 · fictitious demo data",
  // Node names as the lesson's final graph uses them.
  nodes: ["ingest", "sanitize", "extract", "enrich", "place_tentative_slot", "draft_rating", "validate_rating",
    "register_submission_state", "route_authority", "build_decision_packet", "human_gate",
    "apply_human_edit", "commit_policy", "send_documents"],
  indented: ["apply_human_edit"],
  scenes: [
    { title: "A broker asks to bind a distillery", frames: 150, Body: S.Email, steps: [[0, "ingest"]] },
    { title: "The agent gathers the facts", frames: 165, Body: S.LookUp,
      steps: [[0, "sanitize"], [22, "extract"], [36, "enrich"], [96, "place_tentative_slot"]] },
    { title: "It drafts a price, and code checks it", frames: 165, Body: S.Rating,
      steps: [[0, "draft_rating"], [96, "validate_rating"], [140, "register_submission_state"]] },
    { title: "Too big to decide alone", frames: 165, Body: S.Referral, steps: [[0, "route_authority"]] },
    { title: "Stop and ask", frames: 165, Body: S.Pause, steps: [[0, "build_decision_packet"], [45, "human_gate"]] },
    { title: "A surcharge with no evidence", frames: 195, Body: S.BadEdit,
      steps: [[0, "human_gate"], [30, "apply_human_edit"], [55, "validate_rating", true], [90, "register_submission_state"],
        [100, "route_authority"], [110, "build_decision_packet"], [135, "human_gate"]] },
    { title: "A valid override", frames: 195, Body: S.Override,
      steps: [[0, "human_gate"], [30, "apply_human_edit"], [80, "validate_rating"], [95, "register_submission_state"],
        [105, "route_authority"], [115, "build_decision_packet"], [145, "human_gate"]] },
    { title: "Approved: now it can commit", frames: 195, Body: S.Approve,
      steps: [[0, "human_gate"], [36, "commit_policy"], [114, "send_documents"]] },
    { title: "Brackwater approval flow", frames: 180, Body: S.Recap, steps: [[0, "human_gate"]] },
  ],
};
