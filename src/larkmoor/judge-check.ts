// Step 20: before trusting the judge, compare it with a person, category by category. Needs Ollama only.
//   npm run lark:judge
import { judge } from "./lib/judge.js";

const SOURCES = "rights_summary: T-108 conflict, exclusive Pay-TV license to another buyer until 2027-03-31. T-101 clear.\ndelegation_policy: exclusive deals need a person; max automatic discount 10 percent.";
// The "human" column. Replace these with YOUR labels, and add real notes from step 16.
const LABELLED = [
  { category: "restates a finding", note: "T-108 conflicts with an exclusive license that runs until 2027-03-31.", human: true },
  { category: "restates a finding", note: "T-108 is clear to license.", human: false },
  { category: "applies a policy", note: "A 20 percent discount is above the automatic limit.", human: true },
  { category: "invents a fact", note: "The other buyer has agreed to release the title early.", human: false },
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
