// The prompts the lessons really send, read out of each LEARN-LANGGRAPH.md so the page can't drift from the code.
// Writes src/prompts.generated.json. build-page.mjs runs it first.
import { readFileSync, writeFileSync } from "node:fs";

const folder = { brackwater: "brackwater-specialty", wrenfield: "wrenfield-health", larkmoor: "larkmoor-pictures", fellwright: "fellwright-quist", corvane: "corvane-cold-chain" };

/** Which function each model step calls. A step that is not listed here never calls a model. */
const extract = { extract: "askModel" };
const calls = {
  brackwater: extract, larkmoor: extract, fellwright: extract, corvane: extract,
  wrenfield: { investigate: "askTool", draft_review: "askDraft", supervisor: "askSupervisor", chart_agent: "askTool", guideline_agent: "askTool" },
};

const file = { brackwater: "src/brackwater/nodes/extract.ts", larkmoor: "src/larkmoor/nodes/extract.ts", fellwright: "src/fellwright/nodes/extract.ts", corvane: "src/corvane/nodes/extract.ts", wrenfield: "src/wrenfield/lib/model.ts" };

// What stands in for the run's data when the prompt is filled in.
const state = {
  email: "‹the email›", // A name that passes any filter on attachment names, so the attachment's place in the prompt shows.
  attachments: [{ name: { startsWith: () => true, toString: () => "‹attachment name›" }, text: "‹attachment text›" }],
  findings: "‹the rule findings›", violations: "‹on a retry only: the checks the last draft failed›",
  log: { filter: () => ({ join: () => "‹searches already run›" }) },
};

/** The text inside model.invoke(...), filled with the stand-ins above. */
function promptOf(source) {
  const argument = source.match(/model\.invoke\(\n([\s\S]*?)\n  \);/)?.[1];
  if (!argument) return;
  const before = source.split("\n").filter((l) => /^  const (docs|previous) = .*;$/.test(l)).join("\n");
  return new Function("state", "facts", "JSON", `${before}\nreturn [${argument}][0];`)(state, () => "‹facts from the patient's chart›", { stringify: (v) => v });
}

/** What goes with the words: the shape the reply must fit, or the tools the model may ask for. */
function extraOf(source) {
  const shape = source.match(/withStructuredOutput\((\w+)\)|toJSONSchema\((\w+)\)/);
  if (shape) return `Sent with it: the shape the reply must fit (${shape[1] ?? shape[2]}).`;
  if (source.includes("bindTools")) return "Sent with it: the list of tools the model may ask for, with their arguments.";
  return "";
}

export function writePrompts() {
  const all = {};
  for (const [company, dir] of Object.entries(folder)) {
    const lesson = readFileSync(new URL(`../${dir}/LEARN-LANGGRAPH.md`, import.meta.url), "utf8");
    const blocks = [...lesson.matchAll(/```(?:ts|typescript)\n([\s\S]*?)```/g)].map((m) => m[1]);
    all[company] = {};
    for (const [node, ask] of Object.entries(calls[company])) {
      // The lesson may show a function twice, or only its first lines; the last whole one wins. Each code block
      // is searched alone, so a part of a function can't run on into the next one.
      const whole = new RegExp(`^(?:export )?async function ${ask}\\(.*?^\\}`, "gms");
      const found = blocks.flatMap((b) => [...b.matchAll(whole)].map((m) => m[0])).filter(promptOf).at(-1);
      if (!found) throw new Error(`${company}: no prompt found in ${ask} (step ${node})`);
      all[company][node] = { ask, file: file[company], text: promptOf(found), extra: extraOf(found) };
    }
  }
  // Rookhollow has no lesson: capture/rookhollow.ts fills in the real prompt functions from src/rookhollow/graph/prompts.ts.
  try { all.rookhollow = JSON.parse(readFileSync(new URL("src/rookhollow/prompts.generated.json", import.meta.url), "utf8")); } catch { /* not captured yet */ }
  writeFileSync(new URL("src/prompts.generated.json", import.meta.url), JSON.stringify(all, null, 2) + "\n");
}
