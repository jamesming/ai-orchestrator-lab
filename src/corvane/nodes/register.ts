// Step 13: store the validated numbers in the ledger BEFORE anything irreversible can happen.
// From here on, the server trusts this record, not whatever a later caller passes in.
import { callTool } from "../lib/mcp.js";
import type { S } from "../state.js";

export async function registerState(state: S) {
  const quarantine = state.securityFlags.length > 0;   // any injection signal quarantines the lot's disposition lane
  await callTool("register_excursion_state", {
    shipmentId: state.shipmentId,
    analysis: state.analysis,
    riskTier: state.riskTier,
    securityFlags: state.securityFlags,
    quarantine,
    idempotencyKey: `${state.shipmentId}:register_excursion_state:main`,
  });
  // Evidence preservation: fingerprint the logger file now, so a later "the file was edited" claim can be checked.
  const lock = await callTool("lock_logger_record", {
    loggerId: state.loggerId,
    shipmentId: state.shipmentId,
    idempotencyKey: `${state.shipmentId}:lock_logger_record:main`,
  });
  return {
    log: [`register_excursion_state: tier ${state.riskTier}${quarantine ? ", QUARANTINED" : ""}; logger ${state.loggerId} locked (sha256 ${lock.sha256}...)`],
  };
}
