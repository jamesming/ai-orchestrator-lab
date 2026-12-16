// Step 20: before trusting the judge, compare it with a person, category by category. Needs Ollama only.
//   npm run bw:judge
import { judge } from "./lib/judge.js";

const SOURCES = "authority_grant: auto-bind classes brewery and cidery; max premium 25000; max value per location 5000000.\nclaim_ledger: one water damage claim, 2024, 62000.\nbroker_loss_run: []";
// The "human" column. Replace these with YOUR labels, and add real notes from step 16.
const LABELLED = [
  { category: "restates a limit", note: "The grant allows a premium of up to 25,000.", human: true },
  { category: "restates a limit", note: "The grant allows a premium of up to 50,000.", human: false },
  { category: "compares two sources", note: "The ledger shows a claim that the broker's loss run leaves out.", human: true },
  { category: "invents a fact", note: "The insured installed new sprinklers last year.", human: false },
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
