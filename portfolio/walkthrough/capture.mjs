// Runs each company's real lesson graph and saves what every node changed, for the "What comes out" view.
//   npm run capture              (all of them)     npm run capture -- wrenfield
// Kept apart from `build:steps` on purpose: it starts servers, and a rerun can reorder things. Check the diff before you commit it.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { assemble } from "./capture/assemble.mjs";
import { applyPart2 } from "./capture/part2.mjs";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const wanted = process.argv[2] ? [process.argv[2]] : ["wrenfield", "wrenfield2", "wrenfield-case1", "wrenfield-case2", "wrenfield-case4", "wrenfield-case5", "brackwater", "larkmoor", "fellwright", "corvane",
  ...["brackwater", "larkmoor", "fellwright", "corvane"].flatMap((name) => [1, 2, 4, 5].map((n) => `${name}-case${n}`))];
/** The core Wrenfield build with the lesson's Part 2 applied on top. */
function assemblePart2() {
  const root = assemble("wrenfield");
  const names = JSON.parse(readFileSync(here("src/wrenfield/files.generated.json"), "utf8"));
  const core = Object.fromEntries(Object.keys(names).filter((p) => !p.includes("/test/")).map((p) => [p, readFileSync(join(root, p), "utf8")]));
  const lesson = readFileSync(here("../wrenfield-health/LEARN-LANGGRAPH.md"), "utf8");
  for (const [path, text] of Object.entries(applyPart2(core, lesson))) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

/** The core build plus the lesson's step 16: the retry on commit_review and the test-only fault switches case 5 needs. */
function assembleStep16() {
  const root = assemble("wrenfield");
  const lesson = readFileSync(here("../wrenfield-health/LEARN-LANGGRAPH.md"), "utf8");
  const block = (marker) => {
    const i = lesson.indexOf(marker);
    if (i < 0) throw new Error(`lesson has no "${marker}"`);
    const open = lesson.indexOf("```ts\n", i) + 6;
    return lesson.slice(open, lesson.indexOf("\n```", open));
  };
  const edit = (file, from, to) => {
    const path = join(root, "src/wrenfield", file);
    const text = readFileSync(path, "utf8");
    if (!text.includes(from)) throw new Error(`step 16: ${file} has no "${from}"`);
    writeFileSync(path, text.replace(from, () => to));
  };
  edit("graph.ts", '.addNode("commit_review", commitReview)', '.addNode("commit_review", commitReview, { retryPolicy: { maxAttempts: 3, initialInterval: 200 } })');
  edit("nodes/commit.ts", "export async function commitReview", `${block("add this above `export async function commitReview`")}\n\nexport async function commitReview`);
  const push = readFileSync(join(root, "src/wrenfield/nodes/commit.ts"), "utf8").match(/for \([\s\S]*?\n( *log\.push\(.*\n)/)?.[1];
  edit("nodes/commit.ts", push, `${push}${block("Add this right after the `log.push(...)` line")}\n`);
  edit("nodes/commit.ts", "} catch (e) {\n", "} catch (e) {\n      if (e instanceof LostReply) throw e;\n");
  return root;
}

/** Larkmoor's shown code stops just before the lesson's step 14, which adds the fault switch case 5 needs. */
function assembleLarkmoor14() {
  const root = assemble("larkmoor");
  const lesson = readFileSync(here("../larkmoor-pictures/LEARN-LANGGRAPH.md"), "utf8");
  const after = (marker) => {
    const open = lesson.indexOf("```ts\n", lesson.indexOf(marker)) + 6;
    return lesson.slice(open, lesson.indexOf("\n```", open));
  };
  const path = join(root, "src/larkmoor/nodes/commit.ts");
  let text = readFileSync(path, "utf8");
  const flag = "Above `export async function commitDeal`:", block = "right after the `try/catch` block, before the final `return`:";
  for (const [from, to] of [["export async function commitDeal", `${after(flag)}\n\nexport async function commitDeal`], ["  return {\n    status: state.riskTier", `${after(block)}\n  return {\n    status: state.riskTier`]]) {
    if (!lesson.includes(flag) || !lesson.includes(block) || !text.includes(from)) throw new Error(`step 14: commit.ts has no "${from}"`);
    text = text.replace(from, () => to);
  }
  writeFileSync(path, text);
  return root;
}

for (const company of wanted) {
  const other = company.match(/^(brackwater|larkmoor|fellwright|corvane)-case(\d)$/);
  const caseNo = company.match(/^wrenfield-case(\d)$/)?.[1];
  const root = company === "wrenfield2" ? assemblePart2() : caseNo ? assembleStep16() : company === "larkmoor-case5" ? assembleLarkmoor14() : assemble(other ? other[1] : company);
  if (other) mkdirSync(here(`src/${other[1]}/cases`), { recursive: true });
  console.log(`\n== ${company}`);
  const run = spawnSync(here("../../node_modules/.bin/tsx"), [here("capture/run.ts"), company, here(caseNo ? `src/wrenfield/cases/state-${caseNo}.generated.json` : other ? `src/${other[1]}/cases/state-${other[2]}.generated.json` : `src/${company}/state.generated.json`)], {
    cwd: root, stdio: "inherit", env: { ...process.env, WALK: here(".") },
  });
  if (run.status !== 0) { console.error(`${company}: capture failed`); process.exit(1); }
}
