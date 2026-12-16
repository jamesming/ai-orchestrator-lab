// Step 8: the authority grant AG-2026-BRK as code. Every failed rule gets a named reason code.
import { seed, type Loss } from "./data.js";
import { inspectionCurrent } from "../nodes/inspection.js";
import type { Spec } from "../state.js";

const A = seed.authorityGrant.autoBindRequires;
const sum = (list: Loss[]) => list.reduce((s, l) => s + l.incurred, 0);

export function authorityReasons(x: {
  spec: Spec; claims: Loss[]; lastVisit: string | null; asOf: string;
  premium: number; mod: number; flags: string[]; violations: number;
}) {
  const reasons: string[] = [];
  const both = [x.spec.brokerLossRun, x.claims]; // loss rules use the WORSE of the two lists
  if (!A.classIn.includes(x.spec.class)) reasons.push("CLASS_REFER");
  if (x.premium > A.maxPremium) reasons.push("PREMIUM_OVER_AUTHORITY");
  if (x.spec.locations.some((l) => l.tiv > A.maxTivPerLocation)) reasons.push("TIV_OVER_LOCATION_LIMIT");
  if (both.flat().some((l) => l.incurred > A.maxSingleLoss5yr)) reasons.push("LOSS_OVER_THRESHOLD");
  if (Math.max(...both.map(sum)) > A.maxTotalIncurred5yr) reasons.push("TOTAL_INCURRED_OVER_THRESHOLD");
  if (sum(x.spec.brokerLossRun) !== sum(x.claims)) reasons.push("LOSS_DATA_CONFLICT");
  if (!inspectionCurrent(x.lastVisit, x.asOf)) reasons.push("INSPECTION_STALE");
  if (Math.abs(x.mod) > A.maxAbsScheduleMod) reasons.push("SCHEDULE_MOD_OVER_AUTO");
  if (!A.statesLicensed.includes(x.spec.state)) reasons.push("STATE_NOT_LICENSED");
  if (x.flags.length) reasons.push("INJECTION_SIGNALS_PRESENT");
  if (x.violations) reasons.push("VALIDATOR_EXHAUSTED");
  return reasons;
}
