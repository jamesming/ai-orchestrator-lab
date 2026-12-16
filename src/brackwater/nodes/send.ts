// Step 13: the outside world. Email the broker, then post in Slack.
import { callTool } from "../lib/mcp.js";
import { authorizationFor } from "./commit.js";
import type { S } from "../state.js";

const send = (state: S, docType: "binder" | "declination") => callTool("comms_send_to_broker", {
  submissionId: state.submissionId, docType, authorization: authorizationFor(state),
  idempotencyKey: `${state.submissionId}:send_to_broker:${docType}`,
});

export async function sendDocuments(state: S) {
  const sent = await send(state, "binder");
  if (process.env.FAULT === "crash") { // step 14 fault (case 5)
    console.error("  !! FAULT: worker crashed right after emailing the binder. Run the same command again (without FAULT) to resume.");
    process.exit(1);
  }
  return { log: [`send_documents: binder to ${sent.sentTo}${sent.replayed ? " (REPLAYED: not sent twice)" : ""}`] };
}

export async function decline(state: S) {
  const sent = await send(state, "declination");
  return { status: "DECLINED", log: [`decline: declination to ${sent.sentTo} (releasing the inspector hold is still pretend)`] };
}

export async function finalize(state: S) {
  await callTool("comms_post_slack_notice", {
    channel: "#underwriting", text: `${state.submissionId} ${state.spec.insured}: ${state.status}`,
    idempotencyKey: `${state.submissionId}:post_slack_notice:${state.status}`,
  });
  return { log: [`finalize: ${state.status}, notice to #underwriting`] };
}
