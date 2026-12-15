// Run every case for real and save what happened. The PDFs are drawn from this file, never from expected values.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { CASES } from "./lib/data.js";
import { CHECKS } from "./lib/gateway.js";
import { playCase } from "./lib/scenario.js";

const OUT = "portfolio/rookhollow-ops/evidence";
mkdirSync(OUT, { recursive: true });
rmSync("work/rook-tests.json", { force: true }); // never report an earlier run's results
try {
  execFileSync("npx", ["vitest", "run", "--no-file-parallelism", "src/rookhollow/test", "--reporter=json", `--outputFile=work/rook-tests.json`], { stdio: "pipe" });
} catch { /* a failing test still writes the report, and the report must show it */ }
const t = JSON.parse(readFileSync("work/rook-tests.json", "utf8"));
const tests = t.testResults.flatMap((f: any) => f.assertionResults.map((a: any) => ({ group: a.ancestorTitles.join(" / "), name: a.title, status: a.status })));
const cases = [];
for (const id of CASES) cases.push(await playCase(id));
writeFileSync(`${OUT}/decision-log.json`, JSON.stringify({ ranAt: new Date().toISOString(), checks: CHECKS,
  tests: { total: t.numTotalTests, passed: t.numPassedTests, failed: t.numFailedTests, list: tests }, cases }, null, 2) + "\n");
console.log(`tests: ${t.numPassedTests}/${t.numTotalTests} passed; cases played: ${cases.length}`);
