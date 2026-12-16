// Bundles the search panel (all five companies) into one HTML file: portfolio/walkthrough/search-panel.html
import { buildSync } from "esbuild";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const js = buildSync({ entryPoints: [here("src/search-panel/app.tsx")], bundle: true, minify: true, format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, write: false }).outputFiles[0].text;
writeFileSync(here("search-panel.html"), `<!doctype html><html><head><meta charset="utf-8"><title>Try the search</title></head><body><div id="root"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`);
console.log("search-panel.html built");
