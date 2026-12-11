import type { Approval } from "../ApprovalWalk";
import * as S from "./scenes";

export const approval: Approval = {
  header: "Larkmoor Pictures · DL-BWS-1204 · FICTITIOUS studio, buyers and deals",
  nodes: ["ingest", "sanitize", "extract", "retrieve_rights", "rights_route", "record_carveouts", "draft_deal",
    "validate_deal", "route_authority", "register_deal", "human_gate", "send_counter", "decline", "commit_deal"],
  indented: ["send_counter", "decline"],
  scenes: [
    { title: "A buyer asks for eight films", frames: 150, Body: S.Ask, steps: [[0, "ingest"], [80, "sanitize"], [115, "extract"]] },
    { title: "Two films can't be offered", frames: 195, Body: S.Rights, steps: [[0, "retrieve_rights"], [45, "rights_route"], [140, "record_carveouts"]] },
    { title: "Six films, priced and checked", frames: 165, Body: S.Draft, steps: [[0, "draft_deal"], [100, "validate_deal"]] },
    { title: "Why a person must decide", frames: 165, Body: S.Authority, steps: [[0, "route_authority"], [125, "register_deal"]] },
    { title: "Stop and ask", frames: 135, Body: S.Pause, steps: [[0, "human_gate"]] },
    { title: "Answer 1: approve", frames: 150, Body: S.Approve, steps: [[0, "human_gate"], [40, "commit_deal"]] },
    { title: "Answer 2: counter-offer", frames: 150, Body: S.Counter, steps: [[0, "human_gate"], [35, "send_counter"], [100, "human_gate"]] },
    { title: "Answer 3: reject", frames: 105, Body: S.Reject, steps: [[0, "human_gate"], [30, "decline"]] },
    { title: "The last safeguard (another deal)", frames: 150, Body: S.Refused, steps: [[0, "human_gate"], [45, "commit_deal", true]] },
    { title: "Larkmoor approval flow", frames: 165, Body: S.Recap, steps: [[0, "human_gate"]] },
  ],
};
