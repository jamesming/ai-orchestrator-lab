// Play the cases and print what the gateway allowed and refused.  npm run rook [case-id]
import { CASES } from "./lib/data.js";
import { playCase } from "./lib/scenario.js";

for (const caseId of process.argv[2] ? [process.argv[2]] : CASES) {
  const r = await playCase(caseId);
  console.log(`\n${caseId}: ${r.title}`);
  for (const s of r.steps)
    console.log(`  ${s.got === "ok" || s.got === "replayed" ? "ALLOWED " : "REFUSED "} ${s.label.padEnd(52)} ${s.got}${s.check ? ` (check ${s.check})` : ""}`);
}
