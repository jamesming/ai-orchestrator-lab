// Step 13 version: really commit, through corvane-mcp.
// Step 14 adds two pretend faults, switched on with FAULT=lost-reply or FAULT=crash.
import { END } from "@langchain/langgraph";
import { callTool } from "../lib/mcp.js";
import type { S } from "../state.js";

const usd = (n: number) => "$" + n.toLocaleString("en-US");
let firstCall = true; // the lost-reply fault fires once per process, like a real network blip
const fault = (name: string) => (process.env.FAULT ?? "").split(",").includes(name);   // FAULT=lost-reply,crash switches on both
const key = (state: S, tool: string) => `${state.shipmentId}:${tool}:main`;

// Auto lane: the standing delegation DP-CCC-2026. Human lane: the QP's approval, carrying the hash of the packet they saw.
const authorization = (state: S) => state.riskTier === "auto"
  ? { kind: "delegation", policyId: "DP-CCC-2026" }
  : { kind: "approval", approver: state.decision.approver, token: state.decision.packetHash };

export async function commitDisposition(state: S) {
  const a = state.analysis;
  const auth = authorization(state);
  const disposition = state.riskTier === "auto" ? a.disposition : state.decision.option!;
  const done: string[] = [];
  // Call a write tool and note what happened. A replay means the server had already done it and wrote nothing new.
  const write = async (tool: string, args: Record<string, unknown>, what: string) => {
    const r = await callTool(tool, { ...args, authorization: auth, idempotencyKey: key(state, tool) });
    done.push(what + (r.replayed ? " (REPLAYED: same key, nothing done twice)" : ""));
  };
  try {
    // Every write carries the same key on every attempt: if the first call DID go through, the server replays instead of doing it twice.
    await write("set_disposition", { lot: state.lot, disposition }, `${disposition} ${state.lot}`);
    if (a.slaChargeback > 0) {
      await write("file_carrier_chargeback", { shipmentId: state.shipmentId, amount: a.slaChargeback }, `chargeback ${usd(a.slaChargeback)}`);
      if (firstCall && fault("lost-reply")) {
        firstCall = false;
        // The ledger DID record the chargeback, but the answer never reached us. To the graph this is just an error.
        console.log("  !! FAULT lost-reply: chargeback recorded, but the reply was lost (timeout)");
        throw new Error("ledger timeout: reply lost");
      }
    }
    if (disposition === "DESTROY") {   // only a human-approved destruction reaches here: the auto lane never destroys
      if (a.carrierClaim > 0) {
        await write("file_carrier_claim", { shipmentId: state.shipmentId, amount: a.carrierClaim }, `claim ${usd(a.carrierClaim)}`);
      }
      if (a.customerCredit > 0) {
        await write("issue_customer_credit", { shipmentId: state.shipmentId, amount: a.customerCredit }, `credit ${usd(a.customerCredit)}`);
      }
      if (state.holdId) {
        await write("confirm_replacement_shipment", { holdId: state.holdId }, "replacement confirmed");
      }
    }
  } catch (e) {
    // A refusal is an ALL_CAPS code from the server: final, no retry. Anything else (a timeout) is thrown on, so retryPolicy can retry it.
    const code = (e as Error).message.split(": ").pop()!;
    if (!/^[A-Z_]+$/.test(code)) throw e;
    return { status: "BLOCKED", log: [`commit_disposition: server refused: ${code}`] };
  }
  const status = state.riskTier === "auto" ? "RELEASED_AUTO" : disposition === "RELEASE" ? "RELEASED_APPROVED" : "DESTROYED_APPROVED";
  return { status, log: [`commit_disposition: ${done.join(", ")}`] };
}

// After a refusal there is nothing to tell the customer.
export const afterCommit = (state: S) => (state.status === "BLOCKED" ? END : "notify");

export async function notify(state: S) {
  const template = state.status === "DESTROYED_APPROVED" ? "destroyed" : "released";
  const r = await callTool("notify_customer", { shipmentId: state.shipmentId, template, authorization: authorization(state), idempotencyKey: key(state, "notify_customer") });
  if (fault("crash")) {
    // The worker dies AFTER the customer was told and BEFORE LangGraph saves this node's result.
    console.log("  !! FAULT crash: worker died right after the customer notice went out");
    process.exit(1);
  }
  return { log: [`notify: ${template} notice sent to ${state.customerName}${r.replayed ? " (REPLAYED: same key, nothing sent twice)" : ""}`] };
}

// Closing the loop: a deviation for anything that happened in Corvane's own custody, and (auto lane) a Slack line.
// The human lane already posted its Slack notice at the gate.
export async function finalize(state: S) {
  const lines: string[] = [];
  if (state.analysis.events.some((e) => !e.custodian.startsWith("CARRIER"))) {
    const d = await callTool("open_deviation", { shipmentId: state.shipmentId, idempotencyKey: key(state, "open_deviation") });
    lines.push(`deviation ${d.deviationId} opened`);
  }
  if (state.riskTier === "auto") {
    const a = state.analysis;
    await callTool("post_slack_notice", {
      channel: "#cold-chain-qa",
      text: `${state.shipmentId} ${state.sku} ${a.disposition} (auto lane): ${a.excursionMinutes} min excursion, ${(a.consumedPct * 100).toFixed(2)}% of budget.`,
      idempotencyKey: key(state, "post_slack_notice"),
    });
    lines.push("slack notice posted");
  }
  return { log: [`finalize: ${lines.join("; ") || "nothing more to do"}`] };
}
