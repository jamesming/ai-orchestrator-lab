// Bundles each step-through page into one file, so it opens by double-click with no server and no node_modules.
import { buildSync } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { writeDocuments } from "./documents.mjs";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const pages = {
  brackwater: ["brackwater-specialty", "Brackwater graph, step by step"],
  wrenfield: ["wrenfield-health", "Wrenfield graph, step by step"],
  larkmoor: ["larkmoor-pictures", "Larkmoor graph, step by step"],
  fellwright: ["fellwright-quist", "Fellwright graph, step by step"],
  corvane: ["corvane-cold-chain", "Corvane graph, step by step"],
};

// `node build-page.mjs wrenfield` builds just one page.
writeDocuments();
for (const [company, [folder, title]] of Object.entries(pages).filter(([name]) => !process.argv[2] || name === process.argv[2])) {
  const js = buildSync({
    entryPoints: [here(`src/${company}/steps.tsx`)], bundle: true, minify: true, format: "iife", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' }, write: false, loader: { ".jpg": "dataurl" },
  }).outputFiles[0].text;
  // A literal </script inside the code would end the tag early.
  const tag = `<script>${js.replace(/<\/script/gi, "<\\/script")}</script>`;
  const html = readFileSync(here("page.html"), "utf8").replace("{{title}}", () => title).replace("<!-- script -->", () => tag);
  writeFileSync(here(`../${folder}/graph-steps.html`), html);
}
