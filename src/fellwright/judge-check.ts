// Step 20: before trusting the judge, compare it with a person, category by category. Needs Ollama only.
//   npm run fq:judge
import { judge } from "./lib/judge.js";

const SOURCES = "billing_guidelines: billing increment 0.1 hours; block billing prohibited.\nexpenses: X1 expert fee 30000, not pre-approved.\ndecision packet: over budget by 22500.";
// The "human" column. Replace these with YOUR labels, and add real notes from step 16.
const LABELLED = [
  { category: "restates a rule", note: "The client's guidelines prohibit block billing.", human: true },
  { category: "restates a rule", note: "The client allows block billing under two hours.", human: false },
  { category: "points at a record", note: "Expense X1 was not pre-approved.", human: true },
  { category: "invents a fact", note: "The client has already agreed to the higher budget.", human: false },
];

const score = new Map<string, { agree: number; total: number }>();
for (const item of LABELLED) {
  const verdict = await judge(item.note, SOURCES);
  const row = score.get(item.category) ?? { agree: 0, total: 0 };
  row.total++;
  if (verdict.supported === item.human) row.agree++;
  else console.log(`DISAGREE [${item.category}] "${item.note}" person=${item.human} judge=${verdict.supported}: ${verdict.unsupported.join("; ")}`);
  score.set(item.category, row);
}
console.table([...score].map(([category, r]) => ({ category, agreement: `${r.agree}/${r.total}` })));
