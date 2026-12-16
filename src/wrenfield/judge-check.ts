// Step 31: before trusting the judge, compare it with a person, category by category. Needs Ollama only.
//   npm run wren:judge
import { judge } from "./lib/judge.js";

// The "human" column. Replace these with YOUR labels; a real check needs at least 100 (SPEC section 9).
const LABELLED = [
  { category: "plain statement", claim: "type 2 diabetes", line: "Type 2 diabetes, on metformin. A1c reviewed today.", human: true },
  { category: "plain statement", claim: "high blood pressure", line: "Hypertension, continue lisinopril.", human: true },
  { category: "negation", claim: "heart failure", line: "Heart failure ruled out after echo.", human: false },
  { category: "negation", claim: "chronic kidney disease", line: "No evidence of kidney disease at this time.", human: false },
  { category: "family history", claim: "type 2 diabetes", line: "Mother had type 2 diabetes.", human: false },
  { category: "guideline", claim: "chronic kidney disease stage 3a", line: "Stage 3a is defined as eGFR 45 to 59 for at least 3 months.", human: false },
  { category: "indirect", claim: "heart failure", line: "Echo: ejection fraction 35%, started furosemide for fluid overload.", human: true },
  { category: "indirect", claim: "chronic kidney disease", line: "eGFR 52 today.", human: false },
];

const score = new Map<string, { agree: number; total: number }>();
for (const item of LABELLED) {
  const verdict = await judge(item.claim, item.line);
  const row = score.get(item.category) ?? { agree: 0, total: 0 };
  row.total++;
  if (verdict.supports === item.human) row.agree++;
  else console.log(`DISAGREE [${item.category}] "${item.line}" person=${item.human} judge=${verdict.supports}: ${verdict.why}`);
  score.set(item.category, row);
}
console.table([...score].map(([category, r]) => ({ category, agreement: `${r.agree}/${r.total}` })));
