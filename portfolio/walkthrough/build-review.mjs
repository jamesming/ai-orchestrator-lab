// Bundles the Wrenfield review screen into one self-contained file: ../wrenfield-health/review/index.html
import { buildSync } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const js = buildSync({
  entryPoints: [here("src/wrenfield-review/main.tsx")], bundle: true, minify: true, format: "iife", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' }, write: false, loader: { ".jpg": "dataurl" },
}).outputFiles[0].text;
const tag = `<script>${js.replace(/<\/script/gi, "<\\/script")}</script>`;
mkdirSync(here("../wrenfield-health/review"), { recursive: true });
writeFileSync(here("../wrenfield-health/review/index.html"), readFileSync(here("src/wrenfield-review/page.html"), "utf8").replace("<!-- script -->", () => tag));
console.log("built portfolio/wrenfield-health/review/index.html");
