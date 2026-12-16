// Step 9: the human gate. build_packet writes what the Qualified Person (QP) needs to see; human_gate pauses the graph and waits.
import { createHash } from "node:crypto";
import { interrupt } from "@langchain/langgraph";
import { callTool } from "../lib/mcp.js";
import type { S, Decision } from "../state.js";

const usd = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// JSON with sorted keys, so the same packet always gives the same bytes (and the same hash). See PATTERNS.md section 4.
const canon = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canon).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon((v as any)[k])}`).join(",")}}`
  : JSON.stringify(v);

// A fingerprint of exactly what the QP is shown. Change one number and it changes.
export const packetHash = (packet: Record<string, unknown>) =>
  createHash("sha256").update(canon(Object.fromEntries(Object.entries(packet).filter(([k]) => k !== "packetHash")))).digest("hex").slice(0, 16);

export function buildPacketNow(state: S) {
  const a = state.analysis;
  const lo = Math.min(...a.events.map((e) => e.min)), hi = Math.max(...a.events.map((e) => e.max));
  const suspicious = state.securityFlags.length > 0;
  const packet: Record<string, unknown> = {
    schemaVersion: "1.0",
    shipmentId: state.shipmentId,
    lot: state.lot,
    approverRole: "Qualified Person (QA)",
    quarantine: suspicious,
    summary: `${a.events.length} event(s), ${a.excursionMinutes} min outside 2-8 C (lowest ${lo} C, highest ${hi} C); ` +
             `${(a.consumedPct * 100).toFixed(2)}% of the stability budget used. ${state.units} kits, ${usd(a.productValue)}.`,
    evidence: { events: a.events, loggerCalibrationValid: state.calibration.valid, calibrationOffsetApplied: state.calibration.offsetC },
    recommended: {
      disposition: a.disposition,
      carrierClaim: a.carrierClaim,
      customerCredit: a.customerCredit,
      replacementShipment: state.claimPlan && !suspicious ? `tentative ${state.claimPlan.replacementDate}` : "none",
    },
    financials: { productValue: a.productValue, carrierClaim: a.carrierClaim, unrecoveredLoss: a.unrecoveredLoss, customerCredit: a.customerCredit },
    riskReasons: state.tierReasons,
    securityFlags: state.securityFlags,
    options: a.disposition === "QA_REVIEW" ? ["RELEASE", "DESTROY"] : [a.disposition],
    allowedDecisions: ["approve", "request_lab_assessment", "reject"],
  };
  if (suspicious) packet.recommendedAction = "Verify the claim with Polar Wren by the contact on file; do not reply to the sender.";
  packet.packetHash = packetHash(packet);
  return packet;
}

// Step 13 version: the safe things happen BEFORE the pause: hold the lot, pencil in a replacement, store the packet, tell the team.
// (They live here and not in human_gate, because human_gate runs again on resume, and writes must not repeat.)
export async function buildPacket(state: S) {
  const packet = buildPacketNow(state);
  const quarantine = state.securityFlags.length > 0;
  const key = (tool: string) => `${state.shipmentId}:${tool}:main`;
  await callTool("hold_lot", { lot: state.lot, idempotencyKey: key("hold_lot") });
  let holdId: string | undefined;
  if (state.claimPlan && !quarantine) {   // a quarantined case places no replacement: nothing ships until people have checked
    holdId = (await callTool("place_tentative_replacement", { shipmentId: state.shipmentId, date: state.claimPlan.replacementDate, idempotencyKey: key("place_tentative_replacement") })).holdId;
  }
  await callTool("record_decision_packet", { shipmentId: state.shipmentId, packetHash: packet.packetHash, packet, idempotencyKey: key("record_decision_packet") });
  await callTool("post_slack_notice", {
    channel: quarantine ? "#sec-ops" : "#cold-chain-qa",
    text: `${state.shipmentId} needs the Qualified Person (${state.tierReasons.join(", ")}). Packet ${packet.packetHash}.`,
    idempotencyKey: key("post_slack_notice"),
  });
  return { packet, holdId, status: "AWAITING_HUMAN", log: [`build_packet: lot held${holdId ? `, replacement ${holdId} tentative` : ""}, packet ${packet.packetHash} stored, notice posted${quarantine ? " to #sec-ops" : ""}`] };
}

export function humanGate(state: S) {
  // On resume this node runs again from the top, so keep everything before interrupt() free of side effects.
  const answer = interrupt(state.packet) as Decision;
  const options = state.packet.options as string[];
  const decision: Decision = {
    ...answer,
    option: answer.decision === "approve" ? answer.option ?? options[0] : undefined,
    packetHash: state.packet.packetHash as string,
  };
  const what = decision.decision === "approve" ? ` ${decision.option}` : decision.reason ? ` (${decision.reason})` : "";
  return { decision, log: [`human_gate: ${decision.decision}${what} (${decision.approver}, packet ${decision.packetHash})`] };
}

export const afterGate = (state: S) =>
  state.decision.decision === "approve" ? "commit_disposition" : state.decision.decision === "request_lab_assessment" ? "await_lab" : "reject_hold";

// The QP wants lab results first: the lot stays on hold, and the graph asks again with the same packet.
export const awaitLab = () => ({ status: "AWAITING_LAB", log: ["await_lab: lot stays on hold until the lab result is in"] });

// The QP rejected the recommendation. Nothing is released, and nothing else happens either.
export const rejectHold = () => ({ status: "HELD", log: ["reject_hold: lot stays on hold; nothing released or destroyed"] });
