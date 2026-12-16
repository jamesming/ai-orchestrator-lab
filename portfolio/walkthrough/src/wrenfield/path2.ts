// Part 2 (lesson Steps 18–22): case 3 again on the bigger graph, then time travel and memory.
import type { Step } from "../company";
import data from "./data.generated.json";
import { PATH as CORE } from "./path";
import { FORK, REPLAY, REPLAY_END } from "./dev";

const { patient, clinician, coder } = data;
const doctor = clinician.name;
/** The core walk's step for a node, to reuse where Part 2 changes nothing. */
const same = (node: string, proof?: string) => CORE.find((s) => s.node === node && (!proof || s.proof === proof))!;

export const PATH: Step[] = [
  { ...same("__start__"), say: "Part 2: case 3 again, on the graph after Steps 18–22." },
  same("load_context"),
  same("sanitize"),
  same("rules_scan"),
  { proof: "echo", node: "retrieve_evidence", out: "The lines from both searches, added to the evidence list. The reducer drops any line found twice.", frames: 75, say: "Step 18, Send: each search is its own task, and they run at the same time.",
    who: "agent", what: "Searches the patient's notes and the guidelines at once.", why: "Neither search needs the other's answer, so neither should wait." },
  { proof: "passes", node: "supervisor", out: "A line in the log naming who looks next.", frames: 60, say: "Steps 19 and 22: inside a subgraph, a supervisor picks a specialist.",
    who: "agent", what: "A supervisor decides that the chart specialist should look first.", why: "It only routes: it reads no chart and calls no tool." },
  { proof: "history", node: "chart_agent", out: "The chart search ran. The turn count and the tool-call count go up, and both are shared by the whole team.", frames: 60, say: "The chart specialist can only use chart tools.",
    who: "agent", what: "Searches this patient's notes.", why: "A specialist with fewer tools can do less damage." },
  { proof: "passes", node: "supervisor", out: "Another line in the log naming who looks next.", frames: 45, say: "Back to the supervisor.", who: "agent", what: "Sends the guideline specialist next.", why: "One search may raise another question." },
  { proof: "guideline", node: "guideline_agent", out: "One new line, the guideline for coding high blood pressure with kidney disease, joins the evidence list.", frames: 60, say: "The guideline specialist can only search guidelines.",
    who: "agent", what: "Looks up the medical guidance that applies.", why: "Rules about diagnosis come from published guidance, not memory." },
  { proof: "passes", node: "supervisor", out: "The supervisor says done. The subgraph ends, and only its new log lines go back to the big graph.", frames: 45, say: "Done. The big graph only ever saw one box: investigation.",
    who: "agent", what: "Has enough to move on.", why: "The whole team shares one budget, so it can't search forever." },
  same("check_evidence"),
  same("record_abstentions"),
  same("draft_review"),
  same("validate_review", "passes"),
  same("route_authority", "reasons"),
  same("register_review", "stored"),
  same("prepare_packet", "approvers"),
  { ...same("human_gate", "nothing"), choices: { approve: "approve", reject: "reject" } },
  same("human_gate", "firstYes"),
  same("commit_review", "committed"),
  same("__end__", "signed"),

  { dev: REPLAY, proof: "committed", node: "commit_review", jump: true, out: "The same writes are sent again, and every one comes back REPLAYED: nothing is written twice.", frames: 105, say: "Step 20, replay: go back to just before the writes and run them again.",
    who: "agent", what: "Runs the last part of the finished review a second time.", why: "Going back in time runs real steps, so each write must be safe to repeat." },
  { dev: REPLAY_END, proof: "signed", node: "__end__", out: "Nothing more. The records are the same as before the replay.", frames: 45, say: "Same records as before.", who: "system", what: "Nothing in the chart has changed.", why: "The write's key was already used." },
  { dev: FORK, proof: "whatif", node: "validate_review", compare: "paused", jump: true, out: "A copy of the earlier checkpoint with one change: a security flag, written as if this node had raised it.", frames: 105, say: "Step 20, fork: what if a security flag had been raised?",
    who: "agent", what: "Goes back to before routing and changes one fact.", why: "It answers a what-if question by running the real graph." },
  { proof: "whatif", node: "route_authority", compare: "paused", out: "The tier changes from 'clinician and coding' to 'audit'.", frames: 75, say: "The same graph takes a different road: audit.",
    who: "agent", what: "Sends the review to a human audit.", why: "A security flag outranks everything else." },
  { proof: "whatif", node: "register_review", compare: "paused", out: "The stored record is overwritten as quarantined. A what-if really writes, so run it on its own database.", frames: 90, say: "Careful: this write is real.",
    who: "agent", what: "Files the what-if version with the records system.", why: "On the real database, a curious question would change a patient's review." },
  { proof: "whatif", node: "prepare_packet", compare: "paused", out: "A status of QUARANTINED, and an alert to the security channel.", frames: 45, say: "An alert goes out, also for real.",
    who: "agent", what: "Alerts the privacy and security team.", why: "Flagged reviews need a different kind of person." },
  { proof: "nothing", node: "human_gate", compare: "paused", out: "Nothing yet. The forked review is paused.", frames: 60, say: "The fork is paused, waiting.", who: "clinician", what: "The screen now carries the security warning.", why: "Nothing can be written to the chart for a quarantined review." },

  { proof: "nothing", node: "human_gate", choices: { reject: "reject" }, jump: true, out: "Nothing yet. The graph is paused.", frames: 60, say: "Step 21, memory: a visit where the doctor says no.",
    who: "clinician", what: `${doctor} has read the summary and doubts the diagnosis.`, why: "The reason is worth keeping for next time." },
  { proof: "rejected", node: "reject_review", id: "reject", out: "The status becomes REJECTED. The rejected code, who said no and why are put in the store, filed under this practice and this patient.", frames: 105, say: "Reject, with a reason. It goes into long-term memory.",
    who: "clinician", what: `${doctor} rejects it: waiting for a cardiology opinion.`, why: "A checkpoint belongs to one review. The store outlives it." },
  { proof: "rejected", node: "__end__", out: "Nothing more. The review ends; the memory stays.", frames: 45, say: "This review is over.", who: "system", what: "The chart is unchanged.", why: "Saying no is always safe." },
  { proof: "nothing", node: "human_gate", jump: true, out: "Nothing new in the shared state. The packet now includes the earlier rejection, read from the store.", frames: 150, say: "Next visit, a new review: the earlier no is shown.",
    who: "clinician", what: `The agent suggests it again, and ${doctor} and ${coder.name} can see it was rejected before, and why.`,
    why: "Memory informs the person. It doesn't decide, because the chart may have changed." },
];
