// Step 20: before trusting the judge, compare it with a person, category by category. Needs Ollama only.
//   npm run cc:judge
import { judge } from "./lib/judge.js";

const SOURCES = "stability_budget: 48 hours above range allowed.\ncustody_scans: Polar Wren Logistics from 08:00 to 14:00, then the clinic.\ndecision packet: 105 minutes outside 2-8 C, freeze event.";
// The "human" column. Replace these with YOUR labels, and add real notes from step 16.
const LABELLED = [
  { category: "restates a fact", note: "The shipment spent 105 minutes outside the allowed range.", human: true },
  { category: "restates a fact", note: "The shipment spent 20 minutes outside the allowed range.", human: false },
  { category: "combines sources", note: "Polar Wren Logistics held the shipment before the clinic did.", human: true },
  { category: "invents a fact", note: "The lab has confirmed the product is still potent.", human: false },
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
