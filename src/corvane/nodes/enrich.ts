// Step 12 version: the same node, but the calibration lookup now happens inside corvane-mcp.
import { getCustody, getSku } from "../lib/data.js";
import { callTool } from "../lib/mcp.js";
import type { Calibration } from "../lib/calibration.js";
import type { S } from "../state.js";

export async function enrich(state: S) {
  const cal: Calibration = await callTool("get_calibration", { loggerId: state.loggerId });
  const sku = getSku(state.sku);
  const custody = getCustody(state.shipmentId);       // who held the cargo, from scan events: never from the email
  // A certificate is valid if it hadn't expired on the day of the first reading.
  const valid = cal.certValidThrough >= state.readings[0].t.slice(0, 10);
  return {
    custody,
    budgetHours: sku.budgetHours,
    unitValue: sku.unitValue,
    calibration: { offsetC: cal.offsetC, certValidThrough: cal.certValidThrough, valid },
    log: [`enrich (mcp): ${sku.sku} budget ${sku.budgetHours} h, $${sku.unitValue.toLocaleString()} a kit; ${custody.length} custody segments ` +
          `(${custody.map((c) => c.custodian.split(":")[0]).join(" > ")}); ${cal.certId} ${valid ? "valid" : "EXPIRED"}, offset ${cal.offsetC} C`],
  };
}
