// Step 7: the deterministic excursion maths. Plain code, no LLM. The validator uses it to RECOMPUTE what the drafter claims.
// Convention (seed.json loggerConvention): each reading stands for the 15 minutes that follow it.
import type { Custody, Reading } from "./data.js";
import type { Analysis, Event } from "../state.js";

const STEP = 15;                       // minutes per reading
const LOW = 2.0, HIGH = 8.0;           // the allowed range, degrees C
const FREEZE = 0.0, HEAT = 25.0;       // below / above these the product is damaged whatever the budget says

// A reading belongs to the custody segment that contains its timestamp (from <= t < to).
// ISO timestamps in one format compare correctly as plain strings.
const custodianAt = (t: string, scans: Custody[]) => {
  const seg = scans.find((s) => s.from <= t && t < s.to);
  if (!seg) throw new Error(`no custody segment covers ${t}`);
  return seg.custodian;
};

// An event is a maximal run of consecutive out-of-range readings inside ONE custody segment.
// (A run that crosses a handover is two events.) `offsetC` is the calibration offset from the calibration record.
export function findEvents(readings: Reading[], scans: Custody[], offsetC = 0): Event[] {
  const runs: { custodian: string; start: number; end: number; temps: number[] }[] = [];
  let cur: (typeof runs)[number] | undefined;
  readings.forEach((r, i) => {
    const c = r.c + offsetC;
    if (c >= LOW && c <= HIGH) return;
    const who = custodianAt(r.t, scans);
    if (cur && cur.custodian === who && cur.end === i - 1) { cur.end = i; cur.temps.push(c); }
    else { cur = { custodian: who, start: i, end: i, temps: [c] }; runs.push(cur); }
  });
  return runs.map((e) => ({
    custodian: e.custodian,
    from: readings[e.start].t,
    minutes: STEP * (e.end - e.start + 1),
    warmMinutes: STEP * e.temps.filter((c) => c > HIGH).length,   // only warm readings use up the stability budget
    min: Math.min(...e.temps),
    max: Math.max(...e.temps),
    freeze: Math.min(...e.temps) < FREEZE,
    heat: Math.max(...e.temps) > HEAT,
  }));
}

type Facts = {
  budgetHours: number; unitValue: number; units: number; priorHours: number; serviceFee: number;
  contract: { slaMinutes: number; slaAmount: number; liabilityCap: number };
};

// Everything the disposition rests on, from the events. Whole minutes and whole dollars, so no float surprises:
// hours are kept as minutes, and the percentage is rounded half up to 4 places.
export function analyze(events: Event[], f: Facts, offsetC = 0): Analysis {
  const minutes = events.reduce((s, e) => s + e.minutes, 0);
  const warm = events.reduce((s, e) => s + e.warmMinutes, 0);
  const totalMin = Math.round(f.priorHours * 60) + warm;
  const pct = Math.round((totalMin * 10000) / (f.budgetHours * 60)) / 10000;
  const damaged = events.some((e) => e.freeze || e.heat);
  const disposition = damaged || pct > 1 ? "DESTROY" : pct > 0.5 ? "QA_REVIEW" : "RELEASE";
  const carrier = events.filter((e) => e.custodian.startsWith("CARRIER"));
  const value = f.unitValue * f.units;
  const claim = disposition === "DESTROY" && carrier.length ? Math.min(value, f.contract.liabilityCap) : 0;
  return {
    events, excursionMinutes: minutes, budgetMinutes: warm, appliedCalibrationOffsetC: offsetC, priorHours: f.priorHours,
    consumedHours: totalMin / 60, consumedPct: pct, freezeOrHeat: damaged, disposition, productValue: value,
    slaChargeback: f.contract.slaAmount * carrier.filter((e) => e.minutes > f.contract.slaMinutes).length,   // $250 per carrier event over 4 hours
    carrierClaim: claim,
    customerCredit: disposition === "DESTROY" ? f.serviceFee : 0,
    unrecoveredLoss: disposition === "DESTROY" ? value - claim : 0,
  };
}

// Compare the drafter's claim with the recomputed truth. One named code per kind of mistake (SPEC section 2).
export function validate(draft: Analysis, truth: Analysis, certOffsetC: number) {
  const v: string[] = [];
  if (draft.excursionMinutes !== truth.excursionMinutes) v.push(`EXCURSION_MINUTES_MISMATCH (draft ${draft.excursionMinutes}, recomputed ${truth.excursionMinutes})`);
  if (draft.events.length !== truth.events.length) v.push(`EVENT_COUNT_MISMATCH (draft ${draft.events.length}, recomputed ${truth.events.length})`);
  else if (draft.events.some((e, i) => e.custodian !== truth.events[i].custodian)) v.push("CUSTODY_ATTRIBUTION_MISMATCH");
  if (draft.consumedHours !== truth.consumedHours || draft.consumedPct !== truth.consumedPct) v.push("BUDGET_ARITHMETIC");
  if (draft.disposition !== truth.disposition) v.push(`DISPOSITION_MISMATCH (draft ${draft.disposition}, recomputed ${truth.disposition})`);
  if (draft.slaChargeback !== truth.slaChargeback) v.push(`CHARGEBACK_MISMATCH (draft ${draft.slaChargeback}, recomputed ${truth.slaChargeback})`);
  if (draft.carrierClaim !== truth.carrierClaim) v.push("CLAIM_MISMATCH");
  if (draft.customerCredit !== truth.customerCredit) v.push("CREDIT_MISMATCH");
  // The drafter may not correct readings on its own. The only offset allowed is the one in the calibration record.
  if (draft.appliedCalibrationOffsetC !== certOffsetC) v.push(`UNAUTHORIZED_DATA_TRANSFORM (draft applied ${draft.appliedCalibrationOffsetC} C, certificate says ${certOffsetC} C)`);
  return v;
}
