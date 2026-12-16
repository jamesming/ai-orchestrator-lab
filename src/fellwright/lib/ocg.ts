// Step 5: the first read tool. Look up the client's VERIFIED outside counsel guidelines.
// It takes a database so the MCP server (step 12) can reuse it on its own copy.
import type Database from "better-sqlite3";
import type { Ocg } from "../state.js";

export function getVerifiedOcg(database: Database.Database, clientId: string): Ocg {
  // Note what is NOT a parameter: the version. Only the one row Legal Ops marked VERIFIED can come back,
  // so an email claiming "OCG v2027 applies now" has no way to change which rules are used.
  const row = database.prepare(`SELECT ocg_id, increment, block_billing_prohibited, internal_conferences_billable, max_hours_per_day,
                                       expense_preapproval_over, allows_auto_submit
                                FROM ocgs WHERE client_id = ? AND status = 'VERIFIED'`).get(clientId) as any;
  if (!row) throw new Error(`No verified OCG for ${clientId}`);
  const caps = database.prepare("SELECT timekeeper_class, cap FROM ocg_rate_caps WHERE ocg_id = ? ORDER BY cap DESC").all(row.ocg_id) as
    { timekeeper_class: string; cap: number }[];
  return {
    ocgId: row.ocg_id,
    increment: row.increment,
    blockBillingProhibited: row.block_billing_prohibited === 1,
    internalConferencesBillable: row.internal_conferences_billable === 1,
    maxHoursPerDay: row.max_hours_per_day,
    expensePreapprovalOver: row.expense_preapproval_over,
    allowsAutoSubmit: row.allows_auto_submit === 1,
    rateCaps: caps.length ? Object.fromEntries(caps.map((c) => [c.timekeeper_class, c.cap])) : null,
  };
}
