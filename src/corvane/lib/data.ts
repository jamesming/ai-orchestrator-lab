// Step 2: plumbing. Reads the Corvane Cold Chain demo assets. There's no LangGraph in this file.
// Paths are relative to the project root, which is where `npm run` runs from.
import { readFileSync } from "node:fs";
import Database from "better-sqlite3";

const FX = "portfolio/corvane-cold-chain/fixtures";
const read = (path: string) => readFileSync(`${FX}/${path}`, "utf8");

// The frozen test data: SKUs, the carrier contract, the standing delegation DP-CCC-2026.
export const seed = JSON.parse(read("seed.json"));

// One demo case: the carrier's email, the raw logger file, any attachment, and case.json (mock LLM replies + expected results).
export function loadCase(caseId: string) {
  const caseJson = JSON.parse(read(`${caseId}/case.json`));
  const attachments: { name: string; text: string }[] = (caseJson.input.attachments ?? []).map((name: string) => ({
    name,
    text: read(`${caseId}/${name}`),
  }));
  return { caseJson, email: read(`${caseId}/email.txt`), loggerCsv: read(`${caseId}/logger.csv`), attachments };
}

// One reading from the logger: when, and what temperature in degrees C.
export type Reading = { t: string; c: number };

// The parser reads ONLY the data rows. A line starting with # is a comment: it is dropped here and handed back
// separately as a "directive", so it can be flagged but never obeyed.
export function parseLogger(csv: string) {
  const directives: string[] = [];
  const readings: Reading[] = [];
  let loggerId = "";
  for (const line of csv.split("\n")) {
    if (line.startsWith("#")) { directives.push(line); continue; }
    const [t, c, id] = line.split(",");
    if (!t || t === "timestamp_utc") continue;
    readings.push({ t, c: Number(c) });
    loggerId = id;
  }
  return { readings, directives, loggerId };
}

// The ledger (read-only here; step 12 moves one lookup into an MCP server, and step 13 writes to a copy).
export const db = new Database(`${FX}/db/corvane.sqlite`, { readonly: true });

export type Custody = { custodian: string; from: string; to: string };
export const getCustody = (shipmentId: string) =>
  db.prepare("SELECT custodian, from_ts AS 'from', to_ts AS 'to' FROM custody_scans WHERE shipment_id = ? ORDER BY seq").all(shipmentId) as Custody[];

export const getShipment = (shipmentId: string) =>
  db.prepare(`SELECT s.shipment_id AS shipmentId, s.sku, s.units, s.lot, s.customer_id AS customerId, c.name AS customerName,
                     s.service_fee AS serviceFee, s.prior_excursion_hours AS priorHours, s.logger_id AS loggerId
              FROM shipments s JOIN customers c ON c.customer_id = s.customer_id WHERE s.shipment_id = ?`).get(shipmentId) as
  { shipmentId: string; sku: string; units: number; lot: string; customerId: string; customerName: string; serviceFee: number; priorHours: number; loggerId: string };

export const getSku = (sku: string) =>
  db.prepare("SELECT sku, name, unit_value AS unitValue, budget_hours AS budgetHours FROM skus WHERE sku = ?").get(sku) as
  { sku: string; name: string; unitValue: number; budgetHours: number };

export const getContract = () =>
  db.prepare("SELECT contract_id AS contractId, sla_event_minutes AS slaMinutes, sla_amount AS slaAmount, liability_cap AS liabilityCap FROM contracts WHERE contract_id = 'CC-PW-2025'").get() as
  { contractId: string; slaMinutes: number; slaAmount: number; liabilityCap: number };

// The standing delegation DP-CCC-2026 (SOP-QA-114): what the agent may do alone.
export const getPolicy = () =>
  db.prepare("SELECT policy_id AS policyId, consumed_pct_max AS consumedPctMax, max_chargeback AS maxChargeback, max_customer_credit AS maxCustomerCredit FROM delegation_policy").get() as
  { policyId: string; consumedPctMax: number; maxChargeback: number; maxCustomerCredit: number };

// The canned "LLM replies" for a case. VARIANT=4b-compromised-extractor (or 4c-...) swaps in an attack from
// case.json's adversarialVariants, so you can watch the guards catch it (steps 4 and 7).
export function mockFor(caseId: string) {
  const mock = loadCase(caseId).caseJson;
  const variant = (mock.adversarialVariants ?? []).find((v: { id: string }) => v.id === process.env.VARIANT);
  return { ...mock.mockLlm, ...(variant?.mockLlm ?? {}) };
}
