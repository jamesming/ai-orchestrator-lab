// Builds a scratch project for one company from its lesson's files, so the real graph can run.
// Nothing is written into the repo's own src/. The folder is .capture/<company>/ (git-ignored).
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const folder = { brackwater: "brackwater-specialty", wrenfield: "wrenfield-health", larkmoor: "larkmoor-pictures", fellwright: "fellwright-quist", corvane: "corvane-cold-chain" };

/** The fenced block right after a sentence in the lesson. */
const blockAfter = (md, marker) => {
  const i = md.indexOf(marker);
  if (i < 0) throw new Error(`lesson has no "${marker}"`);
  const open = md.indexOf("```ts\n", i) + 6;
  return md.slice(open, md.indexOf("\n```", open));
};

/** Places the lesson leaves as "step N adds this here", filled in from the lesson's own text. */
const patches = {
  wrenfield: (files, md) => {
    const server = "src/wrenfield/servers/chart-mcp.ts";
    files[server] = files[server]
      .replace('import { chunks } from "../lib/data.js";', () => blockAfter(md, 'replace the line `import { chunks } from "../lib/data.js";` with:'))
      .replace("// ---------- step 15 adds the W tools here ----------", () => blockAfter(md, "and replace the line `// ---------- step 15 adds the W tools here ----------` with:"));
  },
  brackwater: () => {},
  corvane: () => {}, // the replayed lesson already has the final server, with its guards
  fellwright: (files, md) => {
    const server = "src/fellwright/servers/billing-mcp.ts";
    files[server] = files[server].replace("// ---------- step 13 adds the W tools here ----------", () =>
      blockAfter(md, "replace the line `// ---------- step 13 adds the W tools here ----------` with:"));
  },
  larkmoor: (files, md) => {
    const server = "src/larkmoor/servers/rights-mcp.ts";
    files[server] = files[server].replace("// ---------- step 13 adds the W tools here ----------", () =>
      blockAfter(md, "replace the `// ---------- step 13 adds the W tools here ----------` line with:"));
  },
};

/** Wraps the lesson's one tool-calling function, so the capture can list every call a node makes. */
const recordCalls = (files, company) => {
  const path = `src/${company}/lib/mcp.ts`;
  const text = files[path];
  if (!text.includes("export async function callTool(")) throw new Error(`${path}: callTool not found`);
  files[path] = text.replace("export async function callTool(", "async function callToolInner(") + `
export async function callTool(...a: any[]) {
  const log = (globalThis as any).__calls as any[] | undefined;
  try {
    const result = await (callToolInner as any)(...a);
    log?.push({ args: a, result });
    return result;
  } catch (e: any) {
    log?.push({ args: a, error: String(e.message ?? e).slice(0, 300) });
    throw e;
  }
}
`;
};

export function assemble(company) {
  const root = here(`.capture/${company}`);
  rmSync(root, { recursive: true, force: true });
  const files = JSON.parse(readFileSync(here(`src/${company}/files.generated.json`), "utf8"));
  patches[company](files, readFileSync(here(`../${folder[company]}/LEARN-LANGGRAPH.md`), "utf8"));
  recordCalls(files, company);
  for (const [path, text] of Object.entries(files)) {
    if (path.includes("/test/")) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  mkdirSync(join(root, "work"), { recursive: true });
  symlinkSync(here("../../node_modules"), join(root, "node_modules"));
  symlinkSync(here(".."), join(root, "portfolio")); // the lessons read "portfolio/<company>/fixtures/..." from the project root
  writeFileSync(join(root, "package.json"), JSON.stringify({ type: "module" }));
  writeFileSync(join(root, "tsconfig.json"), readFileSync(here("../../tsconfig.json"), "utf8"));
  return root;
}
