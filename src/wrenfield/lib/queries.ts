// Step 5: the fixed queries. Built by code from what the rules found, the same way every time.
import type { Findings } from "../state.js";

export const chartQuery = (f: Findings) =>
  ["assessment plan history impression screening", ...f.suggestions.map((s) => s.label), ...f.abstentions.map((a) => a.condition)].join(" ");

// One guideline query per kind of finding.
export function guidelineQueries(f: Findings): string[] {
  const codes = f.suggestions.map((s) => s.code);
  const q: string[] = [];
  if (codes.some((c) => c.startsWith("N18"))) q.push("GFR categories G3a G3b G4");
  if (codes.includes("E11.22")) q.push("diabetes chronic kidney disease code E11.22");
  if (codes.includes("I12.9")) q.push("hypertension chronic kidney disease code I12.9");
  if (f.abstentions.some((a) => a.condition.startsWith("COPD"))) q.push("COPD spirometry diagnosis");
  return q;
}
