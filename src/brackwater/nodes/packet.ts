// Step 13: record the packet's hash (so a token can be tied to exactly these numbers) and tell the underwriter.
import { hashOf } from "../lib/approval.js";
import { callTool } from "../lib/mcp.js";
import { buildPacket } from "./gate.js";
import type { S } from "../state.js";

export async function buildDecisionPacket(state: S) {
  const packetHash = hashOf(buildPacket(state));
  const short = packetHash.slice(0, 12);
  const channel = state.securityFlags.length ? "#sec-ops" : "#senior-uw";
  await callTool("rating_record_decision_packet", {
    submissionId: state.submissionId, packetHash, idempotencyKey: `${state.submissionId}:record_decision_packet:${short}`,
  });
  await callTool("comms_post_slack_notice", {
    channel, text: `${state.submissionId} ${state.spec.insured} needs a person: ${state.tierReasons.join(", ")}`,
    idempotencyKey: `${state.submissionId}:post_slack_notice:referral`,
  });
  return { packetHash, log: [`build_decision_packet: packet ${short} recorded, notice to ${channel}`] };
}
