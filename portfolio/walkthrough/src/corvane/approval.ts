import type { Approval } from "../ApprovalWalk";
import * as S from "./scenes";

export const approval: Approval = {
  header: "Corvane Cold Chain · SH-90103 · FICTITIOUS cold-chain company, shipments and products",
  nodes: ["ingest", "sanitize", "extract", "enrich", "draft_analysis", "validate_analysis", "liability_route", "prepare_claim",
    "route_disposition", "register_excursion_state", "build_packet", "human_gate", "await_lab", "reject_hold", "commit_disposition", "notify"],
  indented: ["await_lab", "reject_hold", "notify"],
  scenes: [
    { title: "A carrier reports a freeze", frames: 150, Body: S.Ask, steps: [[0, "ingest"], [80, "sanitize"], [115, "extract"]] },
    { title: "Facts and a checked draft", frames: 165, Body: S.Facts, steps: [[0, "enrich"], [50, "draft_analysis"], [110, "validate_analysis"]] },
    { title: "Who pays", frames: 150, Body: S.Money, steps: [[0, "liability_route"], [45, "prepare_claim"]] },
    { title: "Why a person must decide", frames: 165, Body: S.Authority, steps: [[0, "route_disposition"], [125, "register_excursion_state"]] },
    { title: "Stop and ask", frames: 135, Body: S.Pause, steps: [[0, "build_packet"], [40, "human_gate"]] },
    { title: "Answer 1: approve", frames: 150, Body: S.Approve, steps: [[0, "human_gate"], [40, "commit_disposition"], [100, "notify"]] },
    { title: "Answer 2: ask for a lab test", frames: 120, Body: S.Lab, steps: [[0, "human_gate"], [35, "await_lab"], [80, "human_gate"]] },
    { title: "Answer 3: reject", frames: 105, Body: S.Reject, steps: [[0, "human_gate"], [30, "reject_hold"]] },
    { title: "The last safeguard (another shipment)", frames: 150, Body: S.Refused, steps: [[0, "human_gate"], [45, "commit_disposition", true]] },
    { title: "Corvane approval flow", frames: 165, Body: S.Recap, steps: [[0, "human_gate"]] },
  ],
};
