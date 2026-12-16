// The shipment ID is not read from the case file. The run was started with it (lib/resolve.ts found it from the email).
// Step 3: the first node. Loads the shipment (from the ledger), the logger file and the carrier's email into the state.
import { getShipment, loadCase, parseLogger } from "../lib/data.js";
import type { S } from "../state.js";

export function ingest(state: S) {
  if (!state.shipmentId) throw new Error("ingest: the run was started without a shipment ID. Start it with startInput(caseId).");
  const { email, loggerCsv, attachments } = loadCase(state.caseId);
  const sh = getShipment(state.shipmentId);
  const { readings, directives } = parseLogger(loggerCsv);
  return {
    shipmentId: sh.shipmentId,
    lot: sh.lot,
    sku: sh.sku,
    units: sh.units,
    loggerId: sh.loggerId,
    customerName: sh.customerName,
    serviceFee: sh.serviceFee,
    priorHours: sh.priorHours,
    email,
    attachments,
    readings,
    directives,
    log: [`ingest: ${sh.shipmentId} (${sh.units} x ${sh.sku}, lot ${sh.lot}), logger ${sh.loggerId}: ${readings.length} readings, ` +
          `${directives.length} comment line(s), ${attachments.length} attachment(s)`],
  };
}
