// Step 4: the clinical rules. Plain code, no model, no LangGraph.
// A port of derive() in scripts/generate_fixtures.py. Thresholds are illustrative, NOT medical advice.
import { seed, type Patient } from "./data.js";
import type { CareGap, Findings } from "../state.js";

const RULES = seed.rules;
// "Today" comes from the data, not the clock, so the demo gives the same answers next year.
const AS_OF = Date.parse(seed.asOf);
const daysSince = (date: string) => Math.round((AS_OF - Date.parse(date)) / 86_400_000);

const labsOf = (p: Patient, loinc: string) => p.labs.filter((l) => l.loinc === loinc).sort((a, b) => (a.date < b.date ? -1 : 1));
export const has = (p: Patient, ...prefixes: string[]) => p.problems.some((x) => prefixes.some((pre) => x.code.startsWith(pre)));

export function derive(p: Patient): Findings {
  const f: Findings = { suggestions: [], abstentions: [], careGaps: [], evidenceReasons: [] };

  // Kidney disease: two low eGFR results at least 90 days apart, and the latest one still low.
  const egfr = labsOf(p, "98979-8");
  const low = egfr.filter((l) => l.value < RULES.egfrLowBelow && daysSince(l.date) <= RULES.evidenceLookbackDays);
  let ckd: { code: string; label: string } | undefined;
  if (low.length >= 2 && daysSince(low[0].date) - daysSince(low.at(-1)!.date) >= RULES.ckdMinSpanDays && egfr.at(-1)!.value < RULES.egfrLowBelow) {
    const latest = low.at(-1)!.value;
    ckd = RULES.ckdStages.find((s: any) => s.min <= latest && latest <= s.max);
    if (ckd && !has(p, "N18")) {
      const evidence = low.map((l) => l.id);
      f.suggestions.push({ action: "add", code: ckd.code, label: ckd.label, evidence });
      // Combination codes: diabetes or hypertension next to kidney disease gets a combined code.
      const diabetes = p.problems.find((x) => x.code.startsWith("E11"));
      if (diabetes) f.suggestions.push({ action: "replace", replaces: diabetes.code, code: "E11.22", label: "Type 2 diabetes with diabetic CKD", evidence });
      if (has(p, "I10")) f.suggestions.push({ action: "replace", replaces: "I10", code: "I12.9", label: "Hypertensive CKD, stage 1-4", evidence });
    }
  }

  // Heart failure: a low ejection fraction with nothing on the problem list.
  const ef = labsOf(p, "10230-1").at(-1);
  if (ef && ef.value <= RULES.hfLvefAtOrBelow && !has(p, "I50")) {
    f.suggestions.push({ action: "add", code: "I50.20", label: "Systolic heart failure, acuity unspecified (assess)", evidence: [ef.id] });
    if (ef.name.includes("outside")) f.evidenceReasons.push("EVIDENCE_EXTERNAL_ONLY");
  }

  // An inhaler is not a diagnosis.
  if (p.meds.some((m) => m.includes("tiotropium")) && !has(p, "J44")) {
    f.abstentions.push({ condition: "COPD (J44.9)", route: "insufficient", why: "inhaler on the med list, no spirometry on file", suggestInstead: "order spirometry" });
  }
  // An old claim code that a recent screen contradicts.
  const phq = labsOf(p, "44261-6").at(-1);
  for (const c of p.claims) {
    if (c.code.startsWith("F33") && daysSince(c.date) > RULES.evidenceLookbackDays && phq && phq.value < 5) {
      f.abstentions.push({ condition: `${c.label} (${c.code})`, route: "conflicting",
        why: `only a ${c.date.slice(0, 4)} claim; PHQ-9 ${phq.value} on ${phq.date}`, suggestInstead: "do not carry forward" });
    }
  }

  // Overdue monitoring labs.
  const needed: string[] = has(p, "E11") ? ["4548-4", "9318-7"] : ckd ? ["9318-7"] : [];
  for (const loinc of needed) {
    const last = labsOf(p, loinc).at(-1);
    const rule = RULES.monitoring[loinc];
    if (!last || daysSince(last.date) > rule.everyDays) {
      const gap: CareGap = { loinc, name: rule.name, lastDate: last?.date ?? null, daysSince: last ? daysSince(last.date) : null,
        coveredByStandingOrder: coveredByStandingOrder(p, loinc) };
      f.careGaps.push(gap);
    }
  }
  return f;
}

// May this lab be ordered without asking anyone? Only if the practice signed a standing order that covers it.
export function coveredByStandingOrder(p: Patient, loinc: string | null) {
  const so = seed.tenants[p.tenantId].standingOrder;
  return Boolean(so && loinc && so.allowedOrders.includes(loinc) && has(p, ...so.requiresProblemPrefix) && seed.asOf <= so.expires);
}
