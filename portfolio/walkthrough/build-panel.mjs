// Bundles Rookhollow's control panel into one HTML file: portfolio/rookhollow-ops/control-panel.html
import { buildSync } from "esbuild";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const js = buildSync({ entryPoints: [here("src/rookhollow-panel/panel.tsx")], bundle: true, minify: true, format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, write: false }).outputFiles[0].text;
writeFileSync(here("../rookhollow-ops/control-panel.html"), `<!doctype html><html><head><meta charset="utf-8"><title>Rookhollow control panel</title></head><body><div id="root"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`);
console.log("control-panel.html built");
