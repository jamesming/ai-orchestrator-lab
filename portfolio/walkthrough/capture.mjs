// Runs each company's real lesson graph and saves what every node changed, for the "What comes out" view.
//   npm run capture              (all three)     npm run capture -- wrenfield
// Kept apart from `build:steps` on purpose: it starts servers, and a rerun can reorder things. Check the diff before you commit it.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { assemble } from "./capture/assemble.mjs";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const wanted = process.argv[2] ? [process.argv[2]] : ["wrenfield", "brackwater", "larkmoor"];
for (const company of wanted) {
  const root = assemble(company);
  console.log(`\n== ${company}`);
  const run = spawnSync(here("../../node_modules/.bin/tsx"), [here("capture/run.ts"), company, here(`src/${company}/state.generated.json`)], {
    cwd: root, stdio: "inherit", env: { ...process.env, WALK: here(".") },
  });
  if (run.status !== 0) { console.error(`${company}: capture failed`); process.exit(1); }
}
